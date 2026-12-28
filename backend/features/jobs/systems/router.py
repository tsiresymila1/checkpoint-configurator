from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.jobs.access import JobId
from backend.features.jobs.systems import service
from backend.features.jobs.systems.schemas import SystemRead, SystemWrite

router = APIRouter(prefix="/{job_id}/systems")


@router.post("", response_model=list[SystemRead], status_code=201)
def add_system(payload: SystemWrite, job_id: JobId, session: SessionDep):
    service.add_system(session, job_id, payload)
    return service.list_systems(session, job_id)


@router.put("/{system_id}", response_model=list[SystemRead])
def update_system(system_id: str, payload: SystemWrite, job_id: JobId, session: SessionDep):
    service.update_system(session, job_id, system_id, payload)
    return service.list_systems(session, job_id)


@router.delete("/{system_id}", response_model=list[SystemRead])
def delete_system(system_id: str, job_id: JobId, session: SessionDep):
    service.delete_system(session, job_id, system_id)
    return service.list_systems(session, job_id)
