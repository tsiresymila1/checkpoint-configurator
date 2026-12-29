from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from backend.features.users.roles import Role, StaffRole


class UserRead(BaseModel):
    id: str
    email: str
    name: str
    role: Role
    lite_access: bool = False
    is_active: bool
    tools: list[Literal["configurator", "pallet", "chat", "analysis", "catalog"]] = Field(
        default_factory=lambda: ["configurator", "pallet"]
    )


class Me(UserRead):
    """The person signed in."""

    opened_by: str = ""  # the administrator who opened the area as this person


class UserCreate(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=12, max_length=128)
    role: StaffRole = "member"
    tools: list[Literal["configurator", "pallet", "chat", "analysis", "catalog"]] = Field(
        default_factory=lambda: ["configurator", "pallet"]
    )

    @field_validator("name")
    @classmethod
    def nonempty_name(cls, value):
        if not value.strip():
            raise ValueError("Name must not be blank")
        return value.strip()


class UserUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    role: StaffRole
    is_active: bool
    tools: list[Literal["configurator", "pallet", "chat", "analysis", "catalog"]] = Field(
        default_factory=lambda: ["configurator", "pallet"]
    )
    new_password: str | None = Field(default=None, min_length=12, max_length=128)

    @field_validator("name")
    @classmethod
    def nonempty_name(cls, value):
        if not value.strip():
            raise ValueError("Name must not be blank")
        return value.strip()
