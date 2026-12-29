import time
from uuid import uuid4

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class User(SQLModel, table=True):
    __tablename__ = "users"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    email: str = Field(unique=True, index=True)
    name: str
    password_hash: str
    role: str = "member"
    lite_access: bool = False
    is_active: bool = True
    client_id: str | None = Field(default=None, index=True)  # the company of a client account
    company: str = ""  # the company of a Lite account, which is not a client
    tools: list[str] = Field(
        default_factory=lambda: ["configurator", "pallet"],
        sa_column=Column(JSON, nullable=False),
    )
    created_at: float = Field(default_factory=time.time)
