from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.jobs.access import JobId
from backend.features.jobs.payments import service
from backend.features.jobs.payments.schemas import PaymentRead, PaymentWrite

router = APIRouter(prefix="/{job_id}/payments")


@router.post("", response_model=list[PaymentRead], status_code=201)
def add_payment(payload: PaymentWrite, job_id: JobId, session: SessionDep):
    service.save_payment(session, job_id, None, payload)
    return service.list_payments(session, [job_id])


@router.put("/{payment_id}", response_model=list[PaymentRead])
def update_payment(payment_id: str, payload: PaymentWrite, job_id: JobId, session: SessionDep):
    service.save_payment(session, job_id, payment_id, payload)
    return service.list_payments(session, [job_id])


@router.delete("/{payment_id}", response_model=list[PaymentRead])
def delete_payment(payment_id: str, job_id: JobId, session: SessionDep):
    service.delete_payment(session, job_id, payment_id)
    return service.list_payments(session, [job_id])
