from uuid import uuid4
from sqlalchemy import Column, JSON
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
