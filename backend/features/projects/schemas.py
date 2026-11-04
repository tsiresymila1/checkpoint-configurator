from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from backend.features.documents.schemas import DocumentRead


class Requirement(BaseModel):
    key: Literal["length", "width", "height", "target", "aisle", "levels"]
    value: float | None
    source: str
    page: int | None = Field(default=None, ge=1)
    evidence: str
    confirmed: bool = False


class ZohoSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    portal_id: str = Field(pattern=r"^\d{1,40}$")
    project_id: str = Field(pattern=r"^\d{1,40}$")


class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(
        default="Untitled project", min_length=1, max_length=120, pattern=r"\S"
    )
    zoho: ZohoSelection | None = None


class ProjectUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    brief: str = Field(max_length=20000)
    requirements: list[Requirement]


class ProjectRead(BaseModel):
    zoho_link: dict | None = None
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
            raise ValueError("Project name must not be blank.")
        return value.strip()
