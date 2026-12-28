from datetime import date
from typing import Literal

from pydantic import BaseModel

from backend.core.schemas import Name, Paragraph, Payload
from backend.features.jobs.stages.progress import StageState


class StageWrite(Payload):
    name: Name
    detail: Paragraph = ""
    planned_on: date | None = None
    done_on: date | None = None


class StageMove(Payload):
    direction: Literal["up", "down"]


class StageRead(BaseModel):
    id: str
    name: str
    detail: str
    planned_on: date | None
    done_on: date | None
    state: StageState
    late: bool
