import json
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from backend.core.schemas import Line, Name, Payload, Record

MOST_STATE = 1_500_000  # characters


def _short_enough(value: dict) -> dict:
    if len(json.dumps(value)) > MOST_STATE:
        raise ValueError("This study is too large to be saved.")
    return value


State = Annotated[dict[str, Any], AfterValidator(_short_enough)]


class Summary(Payload):
    """What a card of the list shows, worked out by the screen that saves."""

    sqft: float = Field(default=0, ge=0, le=1e9)
    positions: int = Field(default=0, ge=0, le=100_000_000)
    asked: int = Field(default=0, ge=0, le=100_000_000)
    verdict: Literal["fit", "small", "large", "incompatible", "unknown"] = "unknown"
    width: float = Field(default=0, ge=0, le=100_000)
    length: float = Field(default=0, ge=0, le=100_000)
    zones: list[tuple[Line, float, float, float, float]] = Field(default=[], max_length=60)


class ProjectWrite(Payload):
    name: Name
    customer: Line = ""
    location: Line = ""
    state: State
    summary: Summary = Summary()


class ProjectSave(ProjectWrite):
    revision: int


class ProjectCard(Record):
    id: str
    name: str
    customer: str
    location: str
    summary: Summary
    revision: int
    created_at: float
    updated_at: float
    sent_at: float | None
    warned_at: float | None = None


class ProjectRead(ProjectCard):
    state: dict[str, Any]


class Sender(BaseModel):
    name: str
    email: str
    company: str


class ReceivedCard(BaseModel):
    """A study as it was sent, whatever its owner changed since."""

    id: str
    name: str
    customer: str
    location: str
    summary: Summary
    sent_at: float
    sender: Sender


class ReceivedRead(ReceivedCard):
    state: dict[str, Any]


class ProblemWrite(Payload):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class ProblemRead(Record):
    id: str
    at: float
    person: str
    email: str
    project_id: str
    project: str
    text: str
