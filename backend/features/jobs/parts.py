"""What every part of a job (a payment, an order, an instruction...) does the same way."""

from typing import TypeVar

from sqlmodel import Session, SQLModel

from backend.core.errors import ServiceError

Part = TypeVar("Part", bound=SQLModel)


def find_part(session: Session, table: type[Part], job_id: str, part_id: str, name: str) -> Part:
    part = session.get(table, part_id)
    if part is None or part.job_id != job_id:
        raise ServiceError(404, f"{name} not found.")
    return part
