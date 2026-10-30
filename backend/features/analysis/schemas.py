from pydantic import BaseModel, Field
from backend.features.projects.schemas import Requirement


class Extraction(BaseModel):
    summary: str
    requirements: list[Requirement]
    questions: list[str]


class AnalysisRequest(BaseModel):
    brief: str = Field(max_length=20000)
    document_ids: list[str] = Field(max_length=10)
