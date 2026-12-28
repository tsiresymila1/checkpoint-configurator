from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobEvent(SQLModel, table=True):
    """What changed on the site one day. With their photos, the events are the history of the site."""

    __tablename__ = "job_events"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    happened_on: date
    kind: str
    title: str
    text: str = ""
    photo: str = ""  # the name of the picture. Its content is on the disk, under the id of the event
    published: bool = False
