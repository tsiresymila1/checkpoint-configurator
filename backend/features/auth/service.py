import secrets
import time

from sqlalchemy import delete, func, update
from sqlmodel import Session, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.activity.service import record
from backend.features.auth.models import AuthSession, LoginAttempt
from backend.features.auth.security import DUMMY_HASH, digest, passwords, verify
from backend.features.projects.models import Project
from backend.features.users.models import User
from backend.features.users.roles import is_staff
from backend.features.users.schemas import Me, UserRead


def public(user):
    return UserRead.model_validate(user.model_dump())


def setup_required(session: Session):
    return session.exec(select(func.count()).select_from(User)).one() == 0


@transactional(immediate=True)
def reserve_attempt(session: Session, email: str, ip: str):
    now = time.time()
    session.exec(delete(LoginAttempt).where(LoginAttempt.created_at < now - 900))
    scopes = [("ip:" + ip, 30), ("email:" + email.strip().lower(), 10)]
    for key, limit in scopes:
        scope = digest(key)
        count = session.exec(
            select(func.count())
            .select_from(LoginAttempt)
            .where(LoginAttempt.scope == scope)
        ).one()
        if count >= limit:
            raise ServiceError(
                429, "Too many sign-in attempts. Try again in 15 minutes."
            )
        session.add(LoginAttempt(scope=scope, created_at=now))


SIGNED_IN_FOR = 8 * 3600


def issue_session(session, user_id, lasts=SIGNED_IN_FOR, admin_id=None):
    token = secrets.token_urlsafe(32)
    session.exec(delete(AuthSession).where(AuthSession.expires_at < time.time()))
    session.add(
        AuthSession(
            digest=digest(token),
            user_id=user_id,
            expires_at=time.time() + lasts,
            admin_id=admin_id,
        )
    )
    return token


@transactional(immediate=True)
def setup(session: Session, payload, *, login_session=True):
    if not setup_required(session):
        raise ServiceError(409, "Workspace setup is already complete. Sign in instead.")
    user = User(
        email=str(payload.email).strip().lower(),
        name=payload.name.strip(),
        password_hash=passwords.hash(payload.password),
        role="admin",
    )
    session.add(user)
    session.flush()
    session.exec(
        update(Project).where(Project.owner_id == None).values(owner_id=user.id)
    )
    return public(user), issue_session(session, user.id) if login_session else None


@transactional
def login(session: Session, payload):
    user = session.exec(
        select(User).where(User.email == str(payload.email).strip().lower())
    ).first()
    valid = verify(payload.password, user.password_hash if user else DUMMY_HASH)
    if not user or not valid or not user.is_active:
        raise ServiceError(401, "Invalid email or password.")
    if not is_staff(user.role):
        record(session, "Signed in", person=user.name)
    return public(user), issue_session(session, user.id)


def authenticate(session: Session, token: str):
    current = session.get(AuthSession, digest(token)) if token else None
    user = (
        session.get(User, current.user_id)
        if current and current.expires_at > time.time()
        else None
    )
    admin = session.get(User, current.admin_id) if user and current.admin_id else None
    still_admin = admin and admin.is_active and admin.role == "admin"
    if not user or not user.is_active or (current.admin_id and not still_admin):
        raise ServiceError(401, "Your session has expired. Please sign in.")
    result = Me(**user.model_dump(), opened_by=admin.name if admin else "")
    session.rollback()
    session.info["principal"] = result
    session.info["session_digest"] = digest(token)
    return result


@transactional
def logout(session: Session, token: str):
    session.exec(delete(AuthSession).where(AuthSession.digest == digest(token)))


@transactional
def change_password(session: Session, payload):
    principal = session.info["principal"]
    user = session.get(User, principal.id)
    if not verify(payload.current_password, user.password_hash):
        raise ServiceError(400, "Current password is incorrect.")
    user.password_hash = passwords.hash(payload.new_password)
    session.add(user)
    session.exec(
        delete(AuthSession).where(
            AuthSession.opened_by([user.id]),
            AuthSession.digest != session.info["session_digest"],
        )
    )


@transactional
def update_profile(session, payload):
    user = session.get(User, session.info["principal"].id)
    user.name = payload.name
    session.add(user)
    session.flush()
    return public(user)
