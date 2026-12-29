"""The links with which someone chooses a password, without anybody else knowing it."""

import secrets
import time

from sqlmodel import Session, col, delete, select

from backend.core.config import Settings
from backend.core.errors import ServiceError
from backend.core.mail import Letter, send
from backend.core.transactions import transactional
from backend.features.accounts.letters import write_link
from backend.features.accounts.models import AccountLink
from backend.features.accounts.schemas import Invited, LinkRead
from backend.features.activity.service import record
from backend.features.auth.models import AuthSession
from backend.features.auth.security import digest, passwords
from backend.features.users.models import User

VALID_FOR = 14 * 24 * 3600
FORGOTTEN_VALID_FOR = 2 * 3600


def first_password_waits(session: Session) -> set[str]:
    return set(session.exec(select(AccountLink.user_id).where(col(AccountLink.first))).all())


def welcome_page(user: User) -> str:
    """A user of Wizard Lite never sees the client portal."""
    return "/wizard-lite/welcome" if user.role == "lite_user" else "/welcome"


def new_link(session: Session, user: User, first: bool, valid_for: int = VALID_FOR) -> LinkRead:
    """Replaces the link this person had. The caller owns the transaction."""
    token = secrets.token_urlsafe(32)
    link = AccountLink(user_id=user.id, digest=digest(token), expires_at=time.time() + valid_for, first=first)
    session.merge(link)
    return LinkRead(user_id=user.id, token=token, page=welcome_page(user))


def send_link(session: Session, settings: Settings, link: LinkRead) -> LinkRead:
    """Emails the link when there is a mail server. The team can copy it in any case."""
    if not link.token:
        return link
    first = link.user_id in first_password_waits(session)
    letter = write_link(settings, session.get(User, link.user_id), link.page, link.token, first)
    return link.model_copy(update={"emailed": send(settings, letter)})


@transactional(immediate=True)
def forgotten(session: Session, settings: Settings, email: str) -> Letter | None:
    """The letter to send, when this address has an account."""
    if not settings.mail_enabled:
        raise ServiceError(409, "Ask your Checkpoint contact for a new link.")
    user = session.exec(select(User).where(User.email == email.strip().lower(), col(User.is_active))).first()
    if user is None:
        return None
    first = user.id in first_password_waits(session)
    link = new_link(session, user, first, VALID_FOR if first else FORGOTTEN_VALID_FOR)
    record(session, "Asked for a new password", person=user.name)
    return write_link(settings, user, link.page, link.token, first)


def read_link(session: Session, token: str) -> Invited:
    user, _ = _find(session, token)
    return Invited(name=user.name, email=user.email)


@transactional(immediate=True)
def choose_password(session: Session, token: str, password: str) -> None:
    user, _ = _find(session, token)
    set_password(session, user, password)
    record(session, "Chose a password", person=user.name)


def set_password(session: Session, user: User, password: str) -> None:
    """The link waiting and the open sessions stop working. The caller owns the transaction."""
    user.password_hash = passwords.hash(password)
    session.add(user)
    session.exec(delete(AccountLink).where(col(AccountLink.user_id) == user.id))
    session.exec(delete(AuthSession).where(col(AuthSession.user_id) == user.id))


def _find(session: Session, token: str) -> tuple[User, AccountLink]:
    link = session.exec(select(AccountLink).where(AccountLink.digest == digest(token))).first()
    user = session.get(User, link.user_id) if link and link.expires_at > time.time() else None
    if user is None or not user.is_active:
        raise ServiceError(404, "This link is no longer valid. Ask for a new one.")
    return user, link
