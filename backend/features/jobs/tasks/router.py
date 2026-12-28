from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.jobs.access import JobId
from backend.features.jobs.tasks import service
from backend.features.jobs.tasks.schemas import TaskRead, TaskWrite
from backend.features.jobs.team.schemas import Person

router = APIRouter(prefix="/{job_id}/tasks")


@router.get("/assignees", response_model=list[Person])
def list_assignees(job_id: JobId, session: SessionDep):
    return service.list_assignees(session, job_id)


@router.post("", response_model=list[TaskRead], status_code=201)
def add_task(payload: TaskWrite, job_id: JobId, session: SessionDep):
    service.add_task(session, job_id, payload)
    return service.list_tasks(session, job_id)


@router.put("/{task_id}", response_model=list[TaskRead])
def update_task(task_id: str, payload: TaskWrite, job_id: JobId, session: SessionDep):
    service.update_task(session, job_id, task_id, payload)
    return service.list_tasks(session, job_id)


@router.delete("/{task_id}", response_model=list[TaskRead])
def delete_task(task_id: str, job_id: JobId, session: SessionDep):
    service.delete_task(session, job_id, task_id)
    return service.list_tasks(session, job_id)
