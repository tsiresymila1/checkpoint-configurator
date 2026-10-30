import os

from backend.features.analysis.service import usage_summary


def health(session):
    return dict(
        status="ok",
        ai_configured=bool(os.getenv("OPENAI_API_KEY")),
        model=os.getenv("OPENAI_MODEL", "gpt-6.1-terra"),
        request_limit=int(os.getenv("AI_MONTHLY_REQUEST_LIMIT", "100")),
        **usage_summary(session),
    )


def readiness(session):
    from sqlmodel import select
    from sqlalchemy.exc import SQLAlchemyError
    from backend.core.errors import ServiceError

    try:
        session.exec(select(1)).one()
    except SQLAlchemyError as exc:
        raise ServiceError(503, "Database unavailable.") from exc
    return {"status": "ok"}
