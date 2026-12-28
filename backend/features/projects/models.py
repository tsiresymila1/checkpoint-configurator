from uuid import uuid4

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class Project(SQLModel, table=True):
    __tablename__ = "projects"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    name: str = "Untitled warehouse"
    brief: str = ""
    requirements: list[dict] = Field(
        default_factory=list, sa_column=Column(JSON, nullable=False)
    )

    owner_id: str | None = Field(default=None, foreign_key="users.id", index=True)

    tool_settings: dict = Field(
        default_factory=dict, sa_column=Column(JSON, nullable=False)
    )
    revision: int = 0
    job_id: str | None = Field(default=None, index=True)  # the job this design is made for
    zoho_link: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))


class IntegrationSetting(SQLModel, table=True):
    __tablename__ = "integration_settings"
    key: str = Field(primary_key=True)
    value: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    updated_at: float = 0.0


class ProjectMember(SQLModel, table=True):
    __tablename__ = "project_members"
    project_id: str = Field(foreign_key="projects.id", primary_key=True)
    user_id: str = Field(foreign_key="users.id", primary_key=True)
