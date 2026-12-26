from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator


class UserRead(BaseModel):
    id: str
    email: str
    name: str
    role: Literal["admin", "member"]
    is_active: bool
    tools: list[Literal["configurator", "pallet", "chat", "analysis", "catalog", "finance"]] = Field(
        default_factory=lambda: ["configurator", "pallet"]
    )


class UserCreate(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=12, max_length=128)
    role: Literal["admin", "member"] = "member"
    tools: list[Literal["configurator", "pallet", "chat", "analysis", "catalog", "finance"]] = Field(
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
    role: Literal["admin", "member"]
    is_active: bool
    tools: list[Literal["configurator", "pallet", "chat", "analysis", "catalog", "finance"]] = Field(
        default_factory=lambda: ["configurator", "pallet"]
    )
    new_password: str | None = Field(default=None, min_length=12, max_length=128)

    @field_validator("name")
    @classmethod
    def nonempty_name(cls, value):
        if not value.strip():
            raise ValueError("Name must not be blank")
        return value.strip()
