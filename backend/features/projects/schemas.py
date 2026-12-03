from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

from backend.features.documents.schemas import DocumentRead


class Requirement(BaseModel):
    key: Literal["length", "width", "height", "target", "aisle", "levels"]
    value: float | None
    source: str
    page: int | None = Field(default=None, ge=1)
    evidence: str
    confirmed: bool = False


class ZohoSelection(BaseModel):
    """What a project is linked to in Zoho: a CRM deal (how projects are created), or, for the links made
    before that, a Zoho Projects project (portal and project)."""

    model_config = ConfigDict(extra="forbid")
    deal_id: str | None = Field(default=None, pattern=r"^\d{1,40}$")
    portal_id: str | None = Field(default=None, pattern=r"^\d{1,40}$")
    project_id: str | None = Field(default=None, pattern=r"^\d{1,40}$")

    @model_validator(mode="after")
    def one_source(self):
        project = self.portal_id is not None and self.project_id is not None
        if (self.deal_id is not None) == project or (
            self.deal_id is None and not project
        ):
            raise ValueError("Choose a CRM deal.")
        if self.deal_id is not None and (self.portal_id or self.project_id):
            raise ValueError("Choose a CRM deal, not a deal and a project.")
        return self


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

        # The widest bound of any tool (the System Configurator, with several configurations);
        # the others keep their tighter one in validate_tool_settings.
        if len(json.dumps(value, allow_nan=False)) > 200_000:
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
