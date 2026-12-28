from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobNote(SQLModel, table=True):
    """An instruction for the client: a precaution or a way to use the installation."""

    __tablename__ = "job_notes"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    title: str
    text: str
    important: bool = False
    published_on: date | None = None  # empty: only the team sees it
