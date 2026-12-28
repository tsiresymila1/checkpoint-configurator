from collections import defaultdict

from sqlmodel import Session, col, func, select

from backend.core.clock import today
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.activity.service import record
from backend.features.jobs.files.storage import FileStore
from backend.features.jobs.issues.models import JobIssue, JobIssueMessage
from backend.features.jobs.issues.schemas import IssueCreate, IssueRead, MessageRead
from backend.features.users.roles import is_staff
from backend.features.users.schemas import UserRead


def list_issues(session: Session, job_ids: list[str], author_id: str | None = None) -> list[IssueRead]:
    """The open problems first, then the newest."""
    query = select(JobIssue).where(col(JobIssue.job_id).in_(job_ids))
    if author_id:
        query = query.where(JobIssue.author_id == author_id)
    issues = session.exec(query.order_by(col(JobIssue.resolved), col(JobIssue.reported_on).desc())).all()
    messages = _messages(session, [issue.id for issue in issues])
    return [_read(issue, messages[issue.id]) for issue in issues]


def _messages(session: Session, issue_ids: list[str]) -> dict[str, list[MessageRead]]:
    grouped = defaultdict(list)
    query = select(JobIssueMessage).where(col(JobIssueMessage.issue_id).in_(issue_ids))
    for message in session.exec(query.order_by(col(JobIssueMessage.position))):
        grouped[message.issue_id].append(MessageRead.model_validate(message))
    return grouped


def _read(issue: JobIssue, messages: list[MessageRead]) -> IssueRead:
    answered = bool(messages) and messages[-1].by_team
    waiting_for = None if issue.resolved else "client" if answered else "team"
    return IssueRead(**issue.model_dump(), messages=messages, waiting_for=waiting_for)


def get_photo(issue: JobIssue) -> JobIssue:
    if not issue.photo:
        raise ServiceError(404, "Photo not found.")
    return issue


@transactional
def report_issue(session: Session, store: FileStore, person: UserRead, job_id: str, payload: IssueCreate) -> None:
    issue = JobIssue(job_id=job_id, author_id=person.id, author=person.name, reported_on=today(), text=payload.text)
    issue.sqlmodel_update(payload.model_dump(exclude={"photo"}))
    if payload.photo:
        store.finish_photo(person.id, payload.photo, issue.id)
        issue.photo = payload.photo.name
    session.add(issue)
    record(session, f"Reported a problem: {payload.zone or payload.text[:80]}")


@transactional(immediate=True)
def answer(session: Session, person: UserRead, issue_id: str, text: str, resolved: bool = False) -> None:
    """Adds a message when there is a text. A client who writes on a resolved problem opens it again."""
    issue = session.get(JobIssue, issue_id)
    if text:
        written = select(func.count()).where(JobIssueMessage.issue_id == issue_id)
        message = JobIssueMessage(
            issue_id=issue_id,
            position=session.exec(written).one(),
            author=person.name,
            by_team=is_staff(person.role),
            text=text,
            written_on=today(),
        )
        session.add(message)
    issue.resolved = resolved
    session.add(issue)
