from sqlmodel import Session, select

from backend.core.transactions import transactional
from backend.features.jobs.labels.models import JobLabel
from backend.features.jobs.labels.schemas import LabelRead, LabelWrite
from backend.features.jobs.parts import find_part


def list_labels(session: Session, job_id: str) -> list[LabelRead]:
    labels = session.exec(select(JobLabel).where(JobLabel.job_id == job_id).order_by(JobLabel.place))
    return [LabelRead.model_validate(label) for label in labels]


@transactional
def save_label(session: Session, job_id: str, label_id: str | None, payload: LabelWrite) -> None:
    label = find_part(session, JobLabel, job_id, label_id, "QR code") if label_id else JobLabel(job_id=job_id)
    label.sqlmodel_update(payload.model_dump())
    session.add(label)


@transactional
def delete_label(session: Session, job_id: str, label_id: str) -> None:
    session.delete(find_part(session, JobLabel, job_id, label_id, "QR code"))
