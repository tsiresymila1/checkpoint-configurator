from collections import defaultdict

from sqlalchemy import update
from sqlmodel import Session, col, select

from backend.core.clock import today
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.jobs.payments.models import JobPayment
from backend.features.jobs.payments.service import check_stage_is_paid
from backend.features.jobs.stages.models import JobStage
from backend.features.jobs.stages.progress import is_late, states
from backend.features.jobs.stages.schemas import StageRead, StageWrite
from backend.features.jobs.tasks.models import JobTask

STANDARD_STAGES = (
    "Design and drawings",
    "Material order",
    "Delivery to the site",
    "Installation",
    "Inspection and commissioning",
    "Handover",
)


def list_stages(session: Session, job_id: str) -> list[StageRead]:
    return stages_by_job(session, [job_id])[job_id]


def stages_by_job(session: Session, job_ids: list[str]) -> dict[str, list[StageRead]]:
    grouped = defaultdict(list)
    for stage in _ordered(session, job_ids):
        grouped[stage.job_id].append(stage)
    return {job_id: _read(grouped[job_id]) for job_id in job_ids}


def _ordered(session: Session, job_ids: list[str]) -> list[JobStage]:
    query = select(JobStage).where(col(JobStage.job_id).in_(job_ids))
    return list(session.exec(query.order_by(col(JobStage.position))).all())


def _read(stages: list[JobStage]) -> list[StageRead]:
    day = today()
    return [
        StageRead(**stage.model_dump(), state=state, late=is_late(stage, day))
        for stage, state in zip(stages, states(stages), strict=True)
    ]


@transactional(immediate=True)
def add_standard_stages(session: Session, job_id: str) -> None:
    if _ordered(session, [job_id]):
        raise ServiceError(409, "This project already has stages.")
    for position, name in enumerate(STANDARD_STAGES):
        session.add(JobStage(job_id=job_id, position=position, name=name))


@transactional(immediate=True)
def add_stage(session: Session, job_id: str, payload: StageWrite) -> None:
    stages = _ordered(session, [job_id])
    position = stages[-1].position + 1 if stages else 0
    session.add(JobStage(job_id=job_id, position=position, **payload.model_dump()))


@transactional
def update_stage(session: Session, job_id: str, stage_id: str, payload: StageWrite) -> None:
    stage = _get(session, job_id, stage_id)
    if payload.done_on and not stage.done_on:
        check_stage_is_paid(session, stage_id)
    stage.sqlmodel_update(payload.model_dump())
    session.add(stage)


@transactional(immediate=True)
def move_stage(session: Session, job_id: str, stage_id: str, direction: str) -> None:
    """Swaps the stage with its neighbour. At the end of the list, nothing changes."""
    stage, stages = _get(session, job_id, stage_id), _ordered(session, [job_id])
    index = stages.index(stage) + (-1 if direction == "up" else 1)
    if 0 <= index < len(stages):
        other = stages[index]
        stage.position, other.position = other.position, stage.position


@transactional
def delete_stage(session: Session, job_id: str, stage_id: str) -> None:
    """Its tasks and its payments are kept, without a stage."""
    stage = _get(session, job_id, stage_id)
    for table in (JobTask, JobPayment):
        session.exec(update(table).where(col(table.stage_id) == stage_id).values(stage_id=None))
    session.delete(stage)


def _get(session: Session, job_id: str, stage_id: str) -> JobStage:
    stage = session.get(JobStage, stage_id)
    if stage is None or stage.job_id != job_id:
        raise ServiceError(404, "Stage not found.")
    return stage
