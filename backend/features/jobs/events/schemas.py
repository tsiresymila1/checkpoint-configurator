from datetime import date
from typing import Literal

from backend.core.schemas import Name, Paragraph, Payload, Record
from backend.features.jobs.files.schemas import Upload

EventKind = Literal[
    "Installation",
    "Modification",
    "Adjustment",
    "Racking changed",
    "Racking added",
    "Expansion",
    "Inspection",
    "Repair",
]


class EventWrite(Payload):
    """Without a new photo, the one already there is kept."""

    happened_on: date
    kind: EventKind
    title: Name
    text: Paragraph = ""
    photo: Upload | None = None
    published: bool = False


class EventRead(Record):
    id: str
    job_id: str
    happened_on: date
    kind: EventKind
    title: str
    text: str
    photo: str
    published: bool
