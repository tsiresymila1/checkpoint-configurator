from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from backend.core.schemas import Line, Payload, Record
from backend.features.jobs.files.schemas import Upload

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)]
Percent = Annotated[float, Field(ge=0, le=100)]


class IssueCreate(Payload):
    zone: Line = ""
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=1500)]
    photo: Upload | None = None
    file_id: str | None = None
    x: Percent | None = None
    y: Percent | None = None


class MessageWrite(Payload):
    text: Text


class Resolution(Payload):
    """`text` is a last message, when the team has something to add."""

    resolved: bool
    text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1500)] = ""


class MessageRead(Record):
    author: str
    by_team: bool
    text: str
    written_on: date


class IssueRead(BaseModel):
    id: str
    job_id: str
    author: str
    zone: str
    text: str
    photo: str
    file_id: str | None
    x: float | None
    y: float | None
    resolved: bool
    reported_on: date
    messages: list[MessageRead]
    waiting_for: Literal["client", "team"] | None  # who has to write next
