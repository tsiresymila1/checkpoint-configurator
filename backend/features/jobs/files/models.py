import time
from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobFile(SQLModel, table=True):
    """A document, a video or a 3D model of a job. Its content is on the disk, under its id (see storage.py)."""

    __tablename__ = "job_files"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    name: str
    category: str
    bytes: int
    status: str = "hidden"
    added_by: str
    published_on: date | None = None
    drive_id: str | None = None  # the file of WorkDrive it comes from
    drive_version: str | None = None
    created_at: float = Field(default_factory=time.time)
