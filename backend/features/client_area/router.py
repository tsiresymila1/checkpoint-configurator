"""The only addresses of a client or a partner. They read; the team decides what is there to read."""

from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.client_area import service
from backend.features.client_area.access import ExternalDep
from backend.features.client_area.schemas import MyArea, MyJob
from backend.features.jobs.files.content import Store, send_content

router = APIRouter(prefix="/my", tags=["client area"])


@router.get("", response_model=MyArea)
def read_area(person: ExternalDep, session: SessionDep):
    return service.read_area(session, person)


@router.get("/jobs/{job_id}", response_model=MyJob)
def read_job(job_id: str, person: ExternalDep, session: SessionDep):
    return service.read_my_job(session, person, job_id)


@router.get("/files/{file_id}/content")
def open_file(file_id: str, person: ExternalDep, session: SessionDep, store: Store):
    return send_content(store, service.get_my_file(session, person, file_id))
