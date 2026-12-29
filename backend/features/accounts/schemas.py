from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, StringConstraints

from backend.core.schemas import Line, Payload
from backend.features.users.roles import ExternalRole

FullName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Token = Annotated[str, StringConstraints(min_length=20, max_length=100)]
Password = Annotated[str, StringConstraints(min_length=12, max_length=128)]


class AccountWrite(Payload):
    """`job_ids` opens projects one by one. A client administrator opens all those of the company without it."""

    name: FullName
    role: ExternalRole
    lite_access: bool = False
    is_active: bool = True
    job_ids: list[str] = []
    company: Line = ""  # of a Lite account; the other companies are the clients


class AccountCreate(AccountWrite):
    email: EmailStr
    client_id: str | None = None


class AccountOpen(AccountCreate):
    """By an administrator. Without a password, the person receives a private link to choose one."""

    password: Password | None = None


class AccountChange(AccountWrite):
    new_password: Password | None = None


class AccountRead(BaseModel):
    id: str
    name: str
    email: str
    role: ExternalRole
    lite_access: bool = False
    client_id: str | None
    company: str
    status: Literal["active", "invited", "disabled"]
    job_ids: list[str]


class LinkRead(BaseModel):
    """`token` is shown once: only its digest is kept. It is empty when the password is already set.
    `page` is where it is used."""

    user_id: str
    token: str = ""
    page: str = "/welcome"
    emailed: bool = False


class Forgotten(Payload):
    email: EmailStr


class LinkOpen(Payload):
    token: Token


class LinkUse(LinkOpen):
    password: Password


class Invited(BaseModel):
    name: str
    email: str
