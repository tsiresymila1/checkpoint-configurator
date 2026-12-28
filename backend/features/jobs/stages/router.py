"""Every change answers the new list, so the page never has to guess the order or the state."""

from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.jobs.access import JobId
from backend.features.jobs.stages import service
from backend.features.jobs.stages.schemas import StageMove, StageRead, StageWrite

router = APIRouter(prefix="/{job_id}/stages")


@router.post("", response_model=list[StageRead], status_code=201)
def add_stage(payload: StageWrite, job_id: JobId, session: SessionDep):
    service.add_stage(session, job_id, payload)
    return service.list_stages(session, job_id)


@router.post("/standard", response_model=list[StageRead], status_code=201)
def add_standard_stages(job_id: JobId, session: SessionDep):
    service.add_standard_stages(session, job_id)
    return service.list_stages(session, job_id)


@router.put("/{stage_id}", response_model=list[StageRead])
def update_stage(stage_id: str, payload: StageWrite, job_id: JobId, session: SessionDep):
    service.update_stage(session, job_id, stage_id, payload)
    return service.list_stages(session, job_id)


@router.post("/{stage_id}/move", response_model=list[StageRead])
def move_stage(stage_id: str, payload: StageMove, job_id: JobId, session: SessionDep):
    service.move_stage(session, job_id, stage_id, payload.direction)
    return service.list_stages(session, job_id)


@router.delete("/{stage_id}", response_model=list[StageRead])
def delete_stage(stage_id: str, job_id: JobId, session: SessionDep):
    service.delete_stage(session, job_id, stage_id)
    return service.list_stages(session, job_id)
