"""An administrator opens the client area exactly as a client or a partner sees it, and comes back."""

from sqlmodel import Session

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.activity.service import record
from backend.features.auth.models import AuthSession
from backend.features.auth.service import issue_session
from backend.features.users.models import User
from backend.features.users.roles import is_staff

LASTS = 2 * 3600


@transactional(immediate=True)
def open_as(session: Session, user_id: str) -> str:
    """Answers the token of the new session. It replaces the one of the administrator."""
    user = session.get(User, user_id)
    if user is None or is_staff(user.role):
        raise ServiceError(404, "Account not found.")
    if not user.is_active:
        raise ServiceError(409, "This account is disabled.")
    record(session, f"Opened the client area as {user.name}")
    admin_id = session.info["principal"].id
    _close(session)
    return issue_session(session, user.id, LASTS, admin_id)


@transactional(immediate=True)
def go_back(session: Session) -> str:
    admin_id = _close(session)
    if not admin_id:
        raise ServiceError(409, "You are already in your own account.")
    return issue_session(session, admin_id)


def _close(session: Session) -> str | None:
    current = session.get(AuthSession, session.info["session_digest"])
    session.delete(current)
    return current.admin_id
