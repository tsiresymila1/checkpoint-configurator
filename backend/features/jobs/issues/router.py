"""The team answers and closes. Only a client or a partner reports a problem, from the client area."""

from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.auth.dependencies import UserDep
from backend.features.jobs.access import JobId
from backend.features.jobs.files.content import Store, send_content
from backend.features.jobs.issues import service
from backend.features.jobs.issues.models import JobIssue
from backend.features.jobs.issues.schemas import IssueRead, MessageWrite, Resolution
from backend.features.jobs.parts import find_part

router = APIRouter(prefix="/{job_id}/issues")


@router.get("/{issue_id}/photo")
def open_photo(issue_id: str, job_id: JobId, session: SessionDep, store: Store):
    issue = service.get_photo(find_part(session, JobIssue, job_id, issue_id, "Problem"))
    return send_content(store, issue.id, issue.photo)


@router.post("/{issue_id}/messages", response_model=list[IssueRead], status_code=201)
def reply(issue_id: str, payload: MessageWrite, job_id: JobId, user: UserDep, session: SessionDep):
    return _answer(session, user, job_id, issue_id, payload.text)


@router.put("/{issue_id}/resolved", response_model=list[IssueRead])
def resolve(issue_id: str, payload: Resolution, job_id: JobId, user: UserDep, session: SessionDep):
    return _answer(session, user, job_id, issue_id, payload.text, payload.resolved)


def _answer(session, user, job_id: str, issue_id: str, text: str, resolved: bool = False):
    find_part(session, JobIssue, job_id, issue_id, "Problem")
    session.rollback()  # the write that follows opens its own transaction
    service.answer(session, user, issue_id, text, resolved)
    return service.list_issues(session, [job_id])
