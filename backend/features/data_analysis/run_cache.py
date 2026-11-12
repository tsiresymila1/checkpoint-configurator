"""Finished analyses, kept per project: asking the same thing about the same files is free.

The key covers everything the answer depends on: the version of the instructions, the model, the
request (as typed) and the files' content, so a changed file, prompt version or model is a new run.
"""

import hashlib
import json

from sqlmodel import Session, select

from backend.features.data_analysis.models import AnalysisRun

KEEP_PER_PROJECT = 60


def cache_key(version: str, model: str, prompt: str, files: list[tuple[str, bytes]]):
    digest = hashlib.sha256()
    body = {
        "version": version,
        "model": model,
        "prompt": " ".join(prompt.split()),
        # Order does not matter: the same files chosen in another order are the same run.
        "files": sorted(
            (name, hashlib.sha256(data).hexdigest()) for name, data in files
        ),
    }
    digest.update(json.dumps(body, sort_keys=True).encode())
    return digest.hexdigest()


def find(session: Session, project_id: str, key: str) -> AnalysisRun | None:
    return session.exec(
        select(AnalysisRun)
        .where(AnalysisRun.project_id == project_id, AnalysisRun.key == key)
        .order_by(AnalysisRun.created_at.desc())
    ).first()


def save(
    session: Session,
    project_id: str,
    key: str,
    prompt: str,
    model: str,
    file_ids: list[str],
    files: list[str],
    outcome,
) -> AnalysisRun:
    """Store a run, replacing an older one of the same key, and drop the oldest beyond the limit."""
    for old in session.exec(
        select(AnalysisRun).where(
            AnalysisRun.project_id == project_id, AnalysisRun.key == key
        )
    ).all():
        session.delete(old)
    row = AnalysisRun(
        project_id=project_id,
        key=key,
        prompt=prompt,
        model=model,
        file_ids=file_ids,
        files=files,
        report=outcome.report,
        usage=outcome.usage,
        steps=outcome.steps,
    )
    session.add(row)
    session.commit()
    stale = session.exec(
        select(AnalysisRun)
        .where(AnalysisRun.project_id == project_id)
        .order_by(AnalysisRun.created_at.desc())
        .offset(KEEP_PER_PROJECT)
    ).all()
    for old in stale:
        session.delete(old)
    if stale:
        session.commit()
    session.refresh(row)
    return row


def recent(session: Session, project_id: str, limit: int = 12) -> list[AnalysisRun]:
    return list(
        session.exec(
            select(AnalysisRun)
            .where(AnalysisRun.project_id == project_id)
            .order_by(AnalysisRun.created_at.desc())
            .limit(limit)
        ).all()
    )


def public(row: AnalysisRun, cached: bool) -> dict:
    return {
        "id": row.id,
        "prompt": row.prompt,
        "report": row.report,
        "usage": row.usage,
        "steps": row.steps,
        "files": row.files,
        "file_ids": row.file_ids,
        "model": row.model,
        "cached": cached,
        "created_at": row.created_at,
    }
