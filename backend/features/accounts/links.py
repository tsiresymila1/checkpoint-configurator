"""The links with which someone chooses a password, without anybody else knowing it."""

import secrets
import time

from sqlmodel import Session, col, delete, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.accounts.models import AccountLink
from backend.features.accounts.schemas import Invited, LinkRead
from backend.features.activity.service import record
from backend.features.auth.models import AuthSession
from backend.features.auth.security import digest, passwords
from backend.features.users.models import User

VALID_FOR = 14 * 24 * 3600


def first_password_waits(session: Session) -> set[str]:
    return set(session.exec(select(AccountLink.user_id).where(col(AccountLink.first))).all())


def new_link(session: Session, user: User, first: bool) -> LinkRead:
    """Replaces the link this person had. The caller owns the transaction."""
    token = secrets.token_urlsafe(32)
    link = AccountLink(user_id=user.id, digest=digest(token), expires_at=time.time() + VALID_FOR, first=first)
    session.merge(link)
    return LinkRead(user_id=user.id, token=token)


def read_link(session: Session, token: str) -> Invited:
    user, _ = _find(session, token)
    return Invited(name=user.name, email=user.email)


@transactional(immediate=True)
def choose_password(session: Session, token: str, password: str) -> None:
    user, link = _find(session, token)
    user.password_hash = passwords.hash(password)
    session.add(user)
    session.delete(link)
    record(session, "Chose a password", person=user.name)
    session.exec(delete(AuthSession).where(col(AuthSession.user_id) == user.id))


def _find(session: Session, token: str) -> tuple[User, AccountLink]:
    link = session.exec(select(AccountLink).where(AccountLink.digest == digest(token))).first()
    user = session.get(User, link.user_id) if link and link.expires_at > time.time() else None
    if user is None or not user.is_active:
        raise ServiceError(404, "This link is no longer valid. Ask for a new one.")
    return user, link
