from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.jobs.access import JobId
from backend.features.jobs.labels import service
from backend.features.jobs.labels.schemas import LabelRead, LabelWrite

router = APIRouter(prefix="/{job_id}/labels")


@router.post("", response_model=list[LabelRead], status_code=201)
def add_label(payload: LabelWrite, job_id: JobId, session: SessionDep):
    service.save_label(session, job_id, None, payload)
    return service.list_labels(session, job_id)


@router.put("/{label_id}", response_model=list[LabelRead])
def update_label(label_id: str, payload: LabelWrite, job_id: JobId, session: SessionDep):
    service.save_label(session, job_id, label_id, payload)
    return service.list_labels(session, job_id)


@router.delete("/{label_id}", response_model=list[LabelRead])
def delete_label(label_id: str, job_id: JobId, session: SessionDep):
    service.delete_label(session, job_id, label_id)
    return service.list_labels(session, job_id)
