import time

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class LiteProject(SQLModel, table=True):
    """A study of Warehouse Wizard Lite. `state` is what its screens keep, `summary` what the lists show.
    `sent` is the study as it was when its owner sent it: the only part the Checkpoint team can read."""

    __tablename__ = "lite_projects"
    id: str = Field(default_factory=new_id, primary_key=True)
    owner_id: str = Field(foreign_key="users.id", index=True)
    name: str
    customer: str = ""
    location: str = ""
    state: dict = Field(sa_column=Column(JSON, nullable=False))
    summary: dict = Field(sa_column=Column(JSON, nullable=False))
    revision: int = 1
    created_at: float = Field(default_factory=time.time)
    updated_at: float = Field(default_factory=time.time)
    # What keeping.py goes by: the last time its owner opened it, and when they were told it will be deleted.
    opened_at: float = Field(default_factory=time.time)
    warned_at: float | None = None
    sent_at: float | None = Field(default=None, index=True)
    sent: dict | None = Field(default=None, sa_column=Column(JSON, nullable=True))


class LiteRates(SQLModel, table=True):
    """The prices behind the ranges of Lite: one row, set by an administrator. No price is ever made up."""

    __tablename__ = "lite_rates"
    id: int = Field(default=1, primary_key=True)
    values: dict = Field(sa_column=Column(JSON, nullable=False))
    updated_at: float = Field(default_factory=time.time)
    updated_by: str = ""


class LiteProblem(SQLModel, table=True):
    """Something wrong in the tool, told from a project. It stays readable when the project or the account is gone."""

    __tablename__ = "lite_problems"
    id: str = Field(default_factory=new_id, primary_key=True)
    at: float = Field(default_factory=time.time, index=True)
    person: str
    email: str
    project_id: str
    project: str
    text: str
