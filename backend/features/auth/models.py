from uuid import uuid4
from sqlalchemy import or_
from sqlmodel import SQLModel, Field


class AuthSession(SQLModel, table=True):
    __tablename__ = "auth_sessions"
    digest: str = Field(primary_key=True)
    user_id: str = Field(foreign_key="users.id", index=True)
    expires_at: float = Field(index=True)
    admin_id: str | None = None  # the administrator who opened this session as someone else

    @classmethod
    def opened_by(cls, user_ids: list[str]):
        """The condition for every session of these people, those they opened as someone else included."""
        return or_(cls.user_id.in_(user_ids), cls.admin_id.in_(user_ids))


class LoginAttempt(SQLModel, table=True):
    __tablename__ = "login_attempts"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    scope: str = Field(index=True)
    created_at: float = Field(index=True)
