from datetime import date
from typing import Annotated

from pydantic import StringConstraints

from backend.core.schemas import Name, Payload, Record

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class NoteWrite(Payload):
    title: Name
    text: Text
    important: bool = False
    published: bool = False


class NoteRead(Record):
    id: str
    job_id: str
    title: str
    text: str
    important: bool
    published_on: date | None
