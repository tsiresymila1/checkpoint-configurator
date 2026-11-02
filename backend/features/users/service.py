from sqlalchemy import delete, func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.users.models import User
from backend.features.auth.models import AuthSession
from backend.features.auth.security import passwords
from backend.features.auth.service import public


def list_users(session: Session):
    return [
        public(u) for u in session.exec(select(User).order_by(User.created_at)).all()
    ]


@transactional
def create(session: Session, payload):
    email = str(payload.email).strip().lower()
    if session.exec(select(User).where(User.email == email)).first():
        raise ServiceError(409, "A user with this email already exists.")
    user = User(
        email=email,
        name=payload.name.strip(),
        password_hash=passwords.hash(payload.password),
        role=payload.role,
        tools=list(dict.fromkeys(payload.tools)),
    )
    session.add(user)
    try:
        session.flush()
    except IntegrityError:
        raise ServiceError(409, "A user with this email already exists.")
    return public(user)


@transactional(immediate=True)
def update_user(session: Session, user_id: str, payload):
    user = session.get(User, user_id)
    if not user:
        raise ServiceError(404, "User not found.")
    principal = session.info["principal"]
    if user_id == principal.id and (not payload.is_active or payload.role != "admin"):
        raise ServiceError(
            422, "You cannot deactivate or remove your own administrator access."
        )
    if (
        user.role == "admin"
        and user.is_active
        and (payload.role != "admin" or not payload.is_active)
    ):
        count = session.exec(
            select(func.count())
            .select_from(User)
            .where(User.role == "admin", User.is_active == True)
        ).one()
        if count <= 1:
            raise ServiceError(422, "At least one active administrator is required.")
    user.name, user.role, user.is_active = (
        payload.name.strip(),
        payload.role,
        payload.is_active,
    )
    user.tools = list(dict.fromkeys(payload.tools))
    if payload.new_password:
        user.password_hash = passwords.hash(payload.new_password)
    session.add(user)
    session.exec(
        delete(AuthSession).where(
            AuthSession.user_id == user_id,
            AuthSession.digest != session.info["session_digest"],
        )
    )
    return public(user)
