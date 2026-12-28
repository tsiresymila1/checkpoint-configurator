"""Where a job stands. Plain rules on the stages, without the database."""

from datetime import date
from typing import Literal

from backend.features.jobs.stages.models import JobStage

StageState = Literal["done", "current", "next"]


def states(stages: list[JobStage]) -> list[StageState]:
    """The first stage that is not finished is the current one."""
    current = next((s.id for s in stages if s.done_on is None), None)
    return [
        "done" if s.done_on else "current" if s.id == current else "next"
        for s in stages
    ]


def is_late(stage: JobStage, today: date) -> bool:
    return stage.done_on is None and stage.planned_on is not None and stage.planned_on < today
