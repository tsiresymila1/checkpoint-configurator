"""The accounts of the clients and the partners. An administrator manages them all, a client
administrator those of the company: `company` limits every function to one client."""

from sqlmodel import Session, col, delete, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.accounts.links import first_password_waits, new_link, set_password
from backend.features.accounts.schemas import AccountCreate, AccountRead, AccountWrite, LinkRead
from backend.features.activity.service import record
from backend.features.auth.models import AuthSession
from backend.features.clients.models import Client
from backend.features.jobs.models import Job, JobAccess
from backend.features.users.models import User
from backend.features.users.roles import STAFF_ROLES

CLIENT_ROLES = ("client_admin", "client_user")
PARTNER_ROLES = ("supplier", "subcontractor")


def list_accounts(session: Session, company: str | None = None) -> list[AccountRead]:
    query = select(User, Client.name).outerjoin(Client, col(Client.id) == User.client_id)
    query = query.where(col(User.role).not_in(STAFF_ROLES))
    if company:
        query = query.where(User.client_id == company)
    rows = session.exec(query.order_by(User.name)).all()
    waiting = first_password_waits(session)
    jobs = session.exec(select(JobAccess)).all()
    return [
        AccountRead(
            **user.model_dump(include={"id", "name", "email", "role", "client_id"}),
            company=client or user.company,
            lite_access=user.lite_access or user.role == "lite_user",
            status="disabled" if not user.is_active else "invited" if user.id in waiting else "active",
            job_ids=[access.job_id for access in jobs if access.user_id == user.id],
        )
        for user, client in rows
    ]


@transactional(immediate=True)
def invite(
    session: Session, payload: AccountCreate, company: str | None = None, password: str | None = None
) -> LinkRead:
    """Answers a link to choose a password, unless an administrator gave one."""
    email = payload.email.strip().lower()
    if session.exec(select(User.id).where(User.email == email)).first():
        raise ServiceError(409, "This email already has an account.")
    user = User(email=email, name=payload.name, role=payload.role, password_hash="", client_id=payload.client_id)
    if user.role in CLIENT_ROLES and session.get(Client, user.client_id or "") is None:
        raise ServiceError(422, "Choose a company.")
    if user.role not in CLIENT_ROLES:
        user.client_id = None
    _set_lite(user, payload, company)
    _set_company(user, payload)
    _check_company(user, payload, company)
    session.add(user)
    session.flush()
    _open_jobs(session, user, payload.job_ids)
    record(session, f"Gave access to {user.name}")
    if password:
        set_password(session, user, password)
        return LinkRead(user_id=user.id)
    return new_link(session, user, first=True)


@transactional(immediate=True)
def update_account(
    session: Session, user_id: str, payload: AccountWrite, company: str | None = None, password: str | None = None
) -> None:
    user = _get(session, user_id, company)
    if any((user.role in kind) != (payload.role in kind) for kind in (CLIENT_ROLES, PARTNER_ROLES)):
        raise ServiceError(422, "The kind of an account cannot change. Create another account.")
    _check_company(user, payload, company)
    user.name, user.role, user.is_active = payload.name, payload.role, payload.is_active
    _set_lite(user, payload, company)
    _set_company(user, payload)
    session.add(user)
    _open_jobs(session, user, payload.job_ids)
    record(session, f"{'Changed' if user.is_active else 'Closed'} the access of {user.name}")
    if password:
        set_password(session, user, password)
        record(session, f"Set the password of {user.name}")
    if not user.is_active:
        session.exec(delete(AuthSession).where(col(AuthSession.user_id) == user.id))


@transactional(immediate=True)
def renew_link(session: Session, user_id: str, company: str | None = None) -> LinkRead:
    """A new link for someone who lost theirs, or for a forgotten password."""
    user = _get(session, user_id, company)
    first = user.id in first_password_waits(session)
    if company and not first:
        raise ServiceError(403, "This person already has a password. Ask Checkpoint for a new link.")
    if not user.is_active:
        raise ServiceError(409, "This account is disabled.")
    record(session, f"Made a password link for {user.name}")
    return new_link(session, user, first)


def _get(session: Session, user_id: str, company: str | None) -> User:
    user = session.get(User, user_id)
    if user is None or user.role in STAFF_ROLES or (company and user.client_id != company):
        raise ServiceError(404, "Account not found.")
    if company and user.id == session.info["principal"].id:
        raise ServiceError(422, "You cannot change your own access.")
    return user


def _check_company(user: User, payload: AccountWrite, company: str | None) -> None:
    if company and (user.client_id != company or payload.role not in CLIENT_ROLES):
        raise ServiceError(403, "You can only give access to your company.")


def _set_lite(user: User, payload: AccountWrite, company: str | None) -> None:
    """Only Checkpoint opens or closes Wizard Lite: a client administrator leaves it as it is."""
    if not company:
        user.lite_access = payload.lite_access or payload.role == "lite_user"


def _set_company(user: User, payload: AccountWrite) -> None:
    user.company = payload.company if user.role == "lite_user" else ""


def _open_jobs(session: Session, user: User, job_ids: list[str]) -> None:
    """A client only receives projects of the company. A partner works for several clients. A Lite account opens none."""
    session.exec(delete(JobAccess).where(col(JobAccess.user_id) == user.id))
    if user.role in ("client_admin", "lite_user"):
        return
    query = select(Job.id).where(col(Job.id).in_(job_ids))
    if user.role == "client_user":
        query = query.where(Job.client_id == user.client_id)
    session.add_all(JobAccess(job_id=job_id, user_id=user.id) for job_id in session.exec(query).all())
