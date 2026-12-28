"""Who did what: sign-ins of the clients, downloads, scans, access and publications."""

from sqlmodel import Session, col, func, or_, select

from backend.features.activity.models import Activity
from backend.features.activity.schemas import ActivityPage, ActivityRead


def record(session: Session, what: str, person: str = "") -> None:
    """Adds a line to the write in progress: both are saved, or neither."""
    session.add(Activity(person=person or _signed_in(session), what=what))


def _signed_in(session: Session) -> str:
    person = session.info["principal"]
    return f"{person.opened_by}, as {person.name}" if person.opened_by else person.name


def list_activity(session: Session, search: str, page: int, size: int) -> ActivityPage:
    query = select(Activity)
    for word in search.split():
        query = query.where(or_(*(col(f).icontains(word, autoescape=True) for f in (Activity.person, Activity.what))))
    total = session.exec(select(func.count()).select_from(query.subquery())).one()
    newest_first = query.order_by(col(Activity.at).desc(), Activity.id).offset((page - 1) * size).limit(size)
    return ActivityPage(items=[ActivityRead.model_validate(line) for line in session.exec(newest_first)], total=total)
