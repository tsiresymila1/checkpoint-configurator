from datetime import date

from sqlmodel import Field, SQLModel

from backend.core.ids import new_id


class JobIssue(SQLModel, table=True):
    """A problem reported on a site by a client or a partner."""

    __tablename__ = "job_issues"
    id: str = Field(default_factory=new_id, primary_key=True)
    job_id: str = Field(foreign_key="jobs.id", index=True)
    author_id: str = Field(index=True)  # not a foreign key: the problem outlives the account
    author: str
    zone: str = ""
    text: str
    photo: str = ""  # the name of the picture. Its content is on the disk, under the id of the problem
    file_id: str | None = Field(default=None, foreign_key="job_files.id", index=True)  # the drawing
    x: float | None = None  # the spot on the drawing, in percent
    y: float | None = None
    resolved: bool = False
    reported_on: date


class JobIssueMessage(SQLModel, table=True):
    __tablename__ = "job_issue_messages"
    id: str = Field(default_factory=new_id, primary_key=True)
    issue_id: str = Field(foreign_key="job_issues.id", index=True)
    position: int
    author: str
    by_team: bool
    text: str
    written_on: date
