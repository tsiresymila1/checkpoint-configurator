from fastapi import APIRouter

from backend.core.database import SessionDep
from backend.features.jobs.access import JobId
from backend.features.jobs.orders import service
from backend.features.jobs.orders.schemas import OrderRead, OrderWrite
from backend.features.jobs.team.schemas import Person

router = APIRouter(prefix="/{job_id}/orders")


@router.get("/suppliers", response_model=list[Person])
def list_suppliers(job_id: JobId, session: SessionDep):
    return service.list_suppliers(session)


@router.post("", response_model=list[OrderRead], status_code=201)
def add_order(payload: OrderWrite, job_id: JobId, session: SessionDep):
    service.save_order(session, job_id, None, payload)
    return service.list_orders(session, [job_id])


@router.put("/{order_id}", response_model=list[OrderRead])
def update_order(order_id: str, payload: OrderWrite, job_id: JobId, session: SessionDep):
    service.save_order(session, job_id, order_id, payload)
    return service.list_orders(session, [job_id])


@router.delete("/{order_id}", response_model=list[OrderRead])
def delete_order(order_id: str, job_id: JobId, session: SessionDep):
    service.delete_order(session, job_id, order_id)
    return service.list_orders(session, [job_id])
