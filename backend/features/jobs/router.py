from typing import Annotated

from fastapi import APIRouter, Query

from backend.core.database import SessionDep
from backend.features.auth.dependencies import AdminDep, UserDep
from backend.features.jobs import service
from backend.features.jobs.access import JobId
from backend.features.jobs.designs.router import router as designs
from backend.features.jobs.drive.router import router as drive
from backend.features.jobs.events.router import router as events
from backend.features.jobs.files.router import router as files
from backend.features.jobs.inbox.router import router as inbox
from backend.features.jobs.issues.router import router as issues
from backend.features.jobs.labels.router import router as labels
from backend.features.jobs.notes.router import router as notes
from backend.features.jobs.orders.router import router as orders
from backend.features.jobs.payments.router import router as payments
from backend.features.jobs.schemas import JobCreate, JobPage, JobRead, JobWrite
from backend.features.jobs.stages.router import router as stages
from backend.features.jobs.systems.router import router as systems
from backend.features.jobs.tasks.router import router as tasks
from backend.features.jobs.team.router import router as team

router = APIRouter(prefix="/jobs", tags=["jobs"])
router.include_router(inbox)  # before "/{job_id}", which would take its address
router.include_router(stages)
router.include_router(systems)
router.include_router(designs)
router.include_router(team)
router.include_router(tasks)
router.include_router(files)
router.include_router(drive)
router.include_router(notes)
router.include_router(issues)
router.include_router(payments)
router.include_router(events)
router.include_router(orders)
router.include_router(labels)


@router.get("", response_model=JobPage)
def list_jobs(
    user: UserDep,
    session: SessionDep,
    search: Annotated[str, Query(max_length=100)] = "",
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
):
    return service.list_jobs(session, user, search, page, size)


@router.post("", response_model=JobRead, status_code=201)
def create_job(payload: JobCreate, user: AdminDep, session: SessionDep):
    return service.read_job(session, user, service.create_job(session, payload))


@router.get("/{job_id}", response_model=JobRead)
def read_job(job_id: JobId, user: UserDep, session: SessionDep):
    return service.read_job(session, user, job_id)


@router.put("/{job_id}", response_model=JobRead)
def update_job(payload: JobWrite, job_id: JobId, user: AdminDep, session: SessionDep):
    service.update_job(session, job_id, payload)
    return service.read_job(session, user, job_id)
