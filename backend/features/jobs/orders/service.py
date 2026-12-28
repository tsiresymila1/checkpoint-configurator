from collections import defaultdict

from sqlmodel import Session, col, delete, select

from backend.core.clock import today
from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.activity.service import record
from backend.features.jobs.files.models import JobFile
from backend.features.jobs.orders.models import JobOrder, JobOrderFile
from backend.features.jobs.orders.schemas import OrderRead, OrderWrite
from backend.features.jobs.parts import find_part
from backend.features.jobs.team.schemas import Person
from backend.features.users.models import User


def list_orders(session: Session, job_ids: list[str], supplier_id: str | None = None) -> list[OrderRead]:
    query = select(JobOrder, User.name).join(User).where(col(JobOrder.job_id).in_(job_ids))
    if supplier_id:
        query = query.where(JobOrder.supplier_id == supplier_id)
    rows = session.exec(query.order_by(col(JobOrder.ordered_on).desc(), JobOrder.number)).all()
    files = _files(session, [order.id for order, _ in rows])
    return [OrderRead(**order.model_dump(), supplier=name, file_ids=files[order.id]) for order, name in rows]


def _files(session: Session, order_ids: list[str]) -> dict[str, list[str]]:
    grouped = defaultdict(list)
    for link in session.exec(select(JobOrderFile).where(col(JobOrderFile.order_id).in_(order_ids))):
        grouped[link.order_id].append(link.file_id)
    return grouped


def list_suppliers(session: Session) -> list[Person]:
    query = select(User).where(User.role == "supplier", col(User.is_active)).order_by(User.name)
    return [Person(id=user.id, name=user.name) for user in session.exec(query)]


@transactional
def save_order(session: Session, job_id: str, order_id: str | None, payload: OrderWrite) -> None:
    supplier = session.get(User, payload.supplier_id)
    if supplier is None or supplier.role != "supplier":
        raise ServiceError(404, "Supplier not found.")
    order = (
        find_part(session, JobOrder, job_id, order_id, "Order")
        if order_id
        else JobOrder(job_id=job_id, ordered_on=today())
    )
    order.sqlmodel_update(payload.model_dump(exclude={"file_ids"}))
    session.add(order)
    session.flush()
    _forget_files(session, order.id)
    for file_id in set(payload.file_ids):
        find_part(session, JobFile, job_id, file_id, "File")
        session.add(JobOrderFile(order_id=order.id, file_id=file_id))


@transactional
def delete_order(session: Session, job_id: str, order_id: str) -> None:
    order = find_part(session, JobOrder, job_id, order_id, "Order")
    _forget_files(session, order.id)
    session.delete(order)


def _forget_files(session: Session, order_id: str) -> None:
    session.exec(delete(JobOrderFile).where(col(JobOrderFile.order_id) == order_id))


@transactional
def confirm_order(session: Session, supplier_id: str, order_id: str) -> None:
    """The supplier says the order is received."""
    order = session.get(JobOrder, order_id)
    if order is None or order.supplier_id != supplier_id:
        raise ServiceError(404, "Order not found.")
    if order.status == "sent":
        order.status = "confirmed"
        session.add(order)
        record(session, f"Confirmed order {order.number}")
