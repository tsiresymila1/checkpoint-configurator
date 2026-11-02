import time
from sqlalchemy import Column, JSON
from uuid import uuid4
from sqlmodel import SQLModel, Field


class User(SQLModel, table=True):
    __tablename__ = "users"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    email: str = Field(unique=True, index=True)
    name: str
    password_hash: str
    role: str = "member"
    is_active: bool = True
    tools: list[str] = Field(default_factory=lambda: ["configurator", "pallet"], sa_column=Column(JSON, nullable=False))
    created_at: float = Field(default_factory=time.time)
