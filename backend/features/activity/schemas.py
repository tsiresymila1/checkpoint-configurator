from pydantic import BaseModel

from backend.core.schemas import Record


class ActivityRead(Record):
    id: str
    at: float
    person: str
    what: str


class ActivityPage(BaseModel):
    items: list[ActivityRead]
    total: int
