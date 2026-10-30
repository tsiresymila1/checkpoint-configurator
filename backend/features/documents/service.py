from sqlmodel import Session, select
from sqlalchemy import func
from backend.core.config import Settings
from backend.core.errors import ServiceError
from backend.features.projects.service import require_project, get_project
from backend.features.documents.models import Document
from backend.features.documents.parser import parse_document


def upload(
    session: Session, settings: Settings, project_id: str, filename: str, raw: bytes
):
    parsed = parse_document(filename, raw, settings.max_file_bytes)
    path = None
    try:
        # Serialize the count-and-insert check, including between Granian workers.
        if session.bind.dialect.name == "sqlite":
            session.connection().exec_driver_sql("BEGIN IMMEDIATE")
        require_project(session, project_id)
        count = session.exec(
            select(func.count())
            .select_from(Document)
            .where(Document.project_id == project_id)
        ).one()
        if count >= settings.max_project_files:
            raise ServiceError(413, "A project can contain up to 10 documents.")
        doc = Document(project_id=project_id, **parsed)
        path = settings.data_dir / doc.id
        path.write_bytes(raw)
        session.add(doc)
        session.flush()
        result = get_project(session, project_id)
        session.commit()
        return result
    except Exception:
        session.rollback()
        if path is not None:
            path.unlink(missing_ok=True)
        raise


def delete(session: Session, settings: Settings, project_id: str, doc_id: str):
    try:
        require_project(session, project_id)
        doc = session.exec(
            select(Document).where(
                Document.id == doc_id, Document.project_id == project_id
            )
        ).first()
        if doc is None:
            raise ServiceError(404, "Document not found.")
        session.delete(doc)
        session.flush()
        result = get_project(session, project_id)
        session.commit()
    except Exception:
        session.rollback()
        raise
    (settings.data_dir / doc_id).unlink(missing_ok=True)
    return result
