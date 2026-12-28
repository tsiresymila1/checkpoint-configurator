from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobSystem(SQLModel, table=True):
    """What Checkpoint delivers on a job: racking, a VLM, conveyors..."""

    __tablename__ = "job_systems"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    name: str
    quantity: str = ""
    detail: str = ""
