"""What the clients and the partners sent, and the team has not handled yet, on every job this person can open."""

from sqlmodel import Session, col, select

from backend.features.clients.models import Client
from backend.features.jobs.access import visible_jobs
from backend.features.jobs.files.models import JobFile
from backend.features.jobs.files.schemas import FileRead
from backend.features.jobs.inbox.schemas import InboxJob
from backend.features.jobs.issues.service import list_issues
from backend.features.jobs.models import Job
from backend.features.users.schemas import UserRead


def read_inbox(session: Session, user: UserRead) -> list[InboxJob]:
    jobs = session.exec(visible_jobs(user).order_by(Job.deal)).all()
    ids = [job.id for job in jobs]
    issues = [issue for issue in list_issues(session, ids) if issue.waiting_for == "team"]
    files = session.exec(select(JobFile).where(col(JobFile.job_id).in_(ids), JobFile.status == "pending")).all()
    names = dict(session.exec(select(Client.id, Client.name)).all())
    rows = [
        InboxJob(
            **job.model_dump(include={"id", "deal", "name"}),
            client=names[job.client_id],
            issues=[issue for issue in issues if issue.job_id == job.id],
            files=[FileRead.model_validate(file) for file in files if file.job_id == job.id],
        )
        for job in jobs
    ]
    return [row for row in rows if row.issues or row.files]
