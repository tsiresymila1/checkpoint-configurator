from sqlmodel import Session, col, select

from backend.core.clock import today
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.jobs.parts import find_part
from backend.features.jobs.payments.models import JobPayment
from backend.features.jobs.payments.schemas import PaymentRead, PaymentState, PaymentWrite
from backend.features.jobs.stages.models import JobStage


def list_payments(session: Session, job_ids: list[str]) -> list[PaymentRead]:
    query = select(JobPayment).where(col(JobPayment.job_id).in_(job_ids))
    ordered = query.order_by(col(JobPayment.due_on), JobPayment.label)
    return [PaymentRead(**payment.model_dump(), state=_state(payment)) for payment in session.exec(ordered)]


def _state(payment: JobPayment) -> PaymentState:
    if payment.paid_on:
        return "paid"
    return "late" if payment.due_on < today() else "due"


@transactional
def save_payment(session: Session, job_id: str, payment_id: str | None, payload: PaymentWrite) -> None:
    payment = (
        find_part(session, JobPayment, job_id, payment_id, "Payment") if payment_id else JobPayment(job_id=job_id)
    )
    if payload.stage_id:
        find_part(session, JobStage, job_id, payload.stage_id, "Stage")
    payment.sqlmodel_update(payload.model_dump())
    session.add(payment)


@transactional
def delete_payment(session: Session, job_id: str, payment_id: str) -> None:
    session.delete(find_part(session, JobPayment, job_id, payment_id, "Payment"))


def check_stage_is_paid(session: Session, stage_id: str) -> None:
    """A stage is not finished while a payment it waits for is not received."""
    unpaid = select(JobPayment).where(JobPayment.stage_id == stage_id, col(JobPayment.paid_on).is_(None))
    payment = session.exec(unpaid).first()
    if payment:
        raise ServiceError(409, f"This stage waits for the payment “{payment.label}”.")
