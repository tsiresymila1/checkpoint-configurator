from uuid import uuid4
from sqlmodel import SQLModel, Field


class AuthSession(SQLModel, table=True):
    __tablename__ = "auth_sessions"
    digest: str = Field(primary_key=True)
    user_id: str = Field(foreign_key="users.id", index=True)
    expires_at: float = Field(index=True)


class LoginAttempt(SQLModel, table=True):
    __tablename__ = "login_attempts"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    scope: str = Field(index=True)
    created_at: float = Field(index=True)
