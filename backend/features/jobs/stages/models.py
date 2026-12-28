from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobStage(SQLModel, table=True):
    """A step of a job, in the order of `position`. The client sees it with its dates."""

    __tablename__ = "job_stages"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    position: int
    name: str
    detail: str = ""
    planned_on: date | None = None
    done_on: date | None = None
