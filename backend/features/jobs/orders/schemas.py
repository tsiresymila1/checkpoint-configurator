from datetime import date
from typing import Literal

from pydantic import BaseModel

from backend.core.schemas import Line, Name, Payload

OrderStatus = Literal["sent", "confirmed", "delivered"]


class OrderWrite(Payload):
    supplier_id: str
    number: Name
    title: Line = ""
    status: OrderStatus = "sent"
    file_ids: list[str] = []


class OrderRead(BaseModel):
    id: str
    job_id: str
    supplier_id: str
    supplier: str
    number: str
    title: str
    status: OrderStatus
    ordered_on: date
    file_ids: list[str]
