from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from backend.features.documents.schemas import DocumentRead


class Requirement(BaseModel):
    key: Literal["length", "width", "height", "target", "aisle", "levels"]
    value: float | None
    source: str
    page: int | None = Field(default=None, ge=1)
    evidence: str
    confirmed: bool = False


class ProjectUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    brief: str = Field(max_length=20000)
    requirements: list[Requirement]


class ProjectRead(BaseModel):
    id: str
    name: str
    brief: str
    requirements: list[Requirement]
    documents: list[DocumentRead]

    owner_id: str | None
    tool_settings: dict
    revision: int
    members: list[dict]


class ToolSettingsUpdate(BaseModel):
    revision: int = Field(ge=0)
    settings: dict

    @field_validator("settings")
    @classmethod
    def bounded_settings(cls, value):
        import json

        if len(json.dumps(value, allow_nan=False)) > 20000:
            raise ValueError("Tool settings are too large.")
        return value


class ShareInput(BaseModel):
    email: EmailStr


class WorkspaceRename(BaseModel):
    name: str = Field(min_length=1, max_length=120)

    @field_validator("name")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("Workspace name must not be blank.")
        return value.strip()
