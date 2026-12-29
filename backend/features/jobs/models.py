"""A job is one contract with a client, known by its deal number.

It is not a `Project`: that older table holds a design workspace. A job can have several designs (`Project.job_id`)."""

import time
from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class Job(SQLModel, table=True):
    __tablename__ = "jobs"
    id: str = Field(default_factory=new_id, primary_key=True)
    client_id: str = Field(foreign_key="clients.id", index=True)
    deal: str = Field(unique=True, index=True)
    name: str
    description: str = ""
    city: str = ""
    picture: str = "racking"  # one of `Picture` in schemas.py
    delivered: bool = False
    delivered_on: date | None = None  # the date of an old project is not always known
    crm_id: str | None = Field(default=None, unique=True, index=True)
    created_at: float = Field(default_factory=time.time)


class JobAccess(SQLModel, table=True):
    """A person who can open a job. Administrators open them all and need no row."""

    __tablename__ = "job_access"
    job_id: str = Field(foreign_key="jobs.id", primary_key=True)
    user_id: str = Field(foreign_key="users.id", primary_key=True, index=True)
