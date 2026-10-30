import os
from datetime import datetime, timezone
from sqlmodel import Session, select
from sqlalchemy import func
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.analysis.models import Usage
from backend.features.documents.models import Document
from backend.features.projects.service import require_project


def month():
    return datetime.now(timezone.utc).strftime("%Y-%m")


def selected_documents(session: Session, project_id: str, ids: list[str]):
    require_project(session, project_id)
    docs = session.exec(
        select(Document).where(Document.project_id == project_id, Document.id.in_(ids))
    ).all()
    if len(docs) != len(set(ids)):
        raise ServiceError(
            404, "One or more selected documents do not belong to this project."
        )
    result = [doc.model_dump() for doc in docs]
    session.rollback()  # End the read transaction before the separate reservation transaction.
    return result


@transactional(immediate=True)
def reserve_attempt(session: Session):
    current = month()
    count = session.exec(
        select(func.count()).select_from(Usage).where(Usage.month == current)
    ).one()
    if count >= int(os.getenv("AI_MONTHLY_REQUEST_LIMIT", "100")):
        raise ServiceError(429, "The monthly AI request allowance has been reached.")
    usage = Usage(month=current)
    session.add(usage)
    session.flush()
    return usage.id


@transactional
def record_result(
    session: Session, request_id: str, state: str, input_tokens=0, output_tokens=0
):
    usage = session.get(Usage, request_id)
    usage.state, usage.input_tokens, usage.output_tokens = (
        state,
        input_tokens,
        output_tokens,
    )
    session.add(usage)


def usage_summary(session: Session):
    count, incoming, outgoing = session.exec(
        select(
            func.count(Usage.id),
            func.coalesce(func.sum(Usage.input_tokens), 0),
            func.coalesce(func.sum(Usage.output_tokens), 0),
        ).where(Usage.month == month())
    ).one()
    return dict(requests=count, input_tokens=incoming, output_tokens=outgoing)
