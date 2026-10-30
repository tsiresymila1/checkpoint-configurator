from typing import Literal
from pydantic import BaseModel, Field


class Requirement(BaseModel):
    key: Literal["length", "width", "height", "target", "aisle", "levels"]
    value: float | None
    source: str
    page: int | None = Field(default=None, ge=1)
    evidence: str
    confirmed: bool = False


class ProjectUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    brief: str = Field(max_length=20000)
    requirements: list[Requirement]


from backend.features.documents.schemas import DocumentRead


class ProjectRead(BaseModel):
    id: str
    name: str
    brief: str
    requirements: list[Requirement]
    documents: list[DocumentRead]
