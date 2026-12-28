from typing import Literal

from backend.core.schemas import Name, Payload, Record

Tab = Literal["documents", "videos", "instructions"]


class LabelWrite(Payload):
    """`tab` is the part of the project page that opens."""

    place: Name
    tab: Tab = "documents"


class LabelRead(Record):
    id: str
    place: str
    tab: Tab
    scans: int


class Scanned(Record):
    job_id: str
    tab: Tab
