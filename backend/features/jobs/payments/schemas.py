from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from backend.core.schemas import Line, Name, Payload

PaymentState = Literal["paid", "late", "due"]


class PaymentWrite(Payload):
    label: Name
    number: Line = ""
    cents: Annotated[int, Field(gt=0, lt=100_000_000_000)]
    due_on: date
    paid_on: date | None = None
    stage_id: str | None = None


class PaymentRead(BaseModel):
    id: str
    job_id: str
    stage_id: str | None
    label: str
    number: str
    cents: int
    due_on: date
    paid_on: date | None
    state: PaymentState
