from datetime import date

from sqlmodel import Session, col, or_, select

from backend.core.clock import today
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.jobs.models import JobAccess
from backend.features.jobs.stages.models import JobStage
from backend.features.jobs.tasks.models import JobTask
from backend.features.jobs.tasks.schemas import TaskRead, TaskWrite
from backend.features.jobs.team.schemas import Person
from backend.features.users.models import User


def list_tasks(session: Session, job_id: str) -> list[TaskRead]:
    """The open tasks first, the most urgent at the top."""
    query = select(JobTask, User.name).outerjoin(User, col(User.id) == JobTask.assignee_id)
    rows = session.exec(query.where(JobTask.job_id == job_id)).all()
    return [_read(task, name) for task, name in sorted(rows, key=lambda row: _urgency(row[0]))]


def _urgency(task: JobTask):
    return task.status == "done", task.due_on or date.max, task.created_at


def _read(task: JobTask, assignee: str | None) -> TaskRead:
    return TaskRead(
        **task.model_dump(include={"id", "title", "note", "status", "shared", "due_on", "stage_id"}),
        assignee=Person(id=task.assignee_id, name=assignee) if assignee else None,
        late=task.status != "done" and task.due_on is not None and task.due_on < today(),
    )


def list_assignees(session: Session, job_id: str) -> list[Person]:
    """Who can receive a task: the active people who can open the job."""
    query = _can_open(job_id).where(col(User.is_active)).order_by(User.name)
    return [Person(id=user.id, name=user.name) for user in session.exec(query)]


def _can_open(job_id: str):
    team = select(JobAccess.user_id).where(JobAccess.job_id == job_id)
    member = (User.role == "member") & col(User.id).in_(team)
    return select(User).where(or_(User.role == "admin", member))


@transactional(immediate=True)
def add_task(session: Session, job_id: str, payload: TaskWrite) -> None:
    task = JobTask(job_id=job_id, title=payload.title)
    _write(session, task, payload)


@transactional(immediate=True)
def update_task(session: Session, job_id: str, task_id: str, payload: TaskWrite) -> None:
    _write(session, _get(session, job_id, task_id), payload)


@transactional
def delete_task(session: Session, job_id: str, task_id: str) -> None:
    session.delete(_get(session, job_id, task_id))


def _write(session: Session, task: JobTask, payload: TaskWrite) -> None:
    if payload.stage_id != task.stage_id:
        _check_stage(session, task.job_id, payload.stage_id)
    if payload.assignee_id != task.assignee_id:
        _check_assignee(session, task.job_id, payload.assignee_id)
    task.sqlmodel_update(payload.model_dump())
    session.add(task)


def _check_stage(session: Session, job_id: str, stage_id: str | None) -> None:
    stage = session.get(JobStage, stage_id) if stage_id else None
    if stage_id and (stage is None or stage.job_id != job_id):
        raise ServiceError(404, "Stage not found.")


def _check_assignee(session: Session, job_id: str, user_id: str | None) -> None:
    if user_id and session.exec(_can_open(job_id).where(User.id == user_id)).first() is None:
        raise ServiceError(409, "This person cannot open the project. Add them to its team first.")


def _get(session: Session, job_id: str, task_id: str) -> JobTask:
    task = session.get(JobTask, task_id)
    if task is None or task.job_id != job_id:
        raise ServiceError(404, "Task not found.")
    return task
