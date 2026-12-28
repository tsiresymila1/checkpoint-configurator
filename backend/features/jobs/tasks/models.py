import time
from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobTask(SQLModel, table=True):
    """Internal work of the team on a job. Never shown to a client or a supplier."""

    __tablename__ = "job_tasks"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    stage_id: str | None = Field(default=None, foreign_key="job_stages.id", index=True)
    assignee_id: str | None = Field(default=None, foreign_key="users.id", index=True)
    title: str
    note: str = ""
    status: str = "todo"
    due_on: date | None = None
    created_at: float = Field(default_factory=time.time)
