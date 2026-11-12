import time
from uuid import uuid4

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class AnalysisRun(SQLModel, table=True):
    """A finished analysis, kept so the same request on the same files is not paid for twice."""

    __tablename__ = "analysis_runs"
    id: str = Field(default_factory=lambda: str(uuid4()), primary_key=True)
    project_id: str = Field(index=True, foreign_key="projects.id")
    # What the result depends on: the prompt version, the model, the request and the files' content.
    key: str = Field(index=True)
    prompt: str
    model: str = ""
    file_ids: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    files: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    report: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    usage: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    steps: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    created_at: float = Field(default_factory=time.time, index=True)
