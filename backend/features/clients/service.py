from sqlmodel import Session, col, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.clients.models import Client
from backend.features.clients.schemas import ClientWrite


def list_clients(session: Session) -> list[Client]:
    return list(session.exec(select(Client).order_by(col(Client.name))).all())


def get_client(session: Session, client_id: str) -> Client:
    client = session.get(Client, client_id)
    if client is None:
        raise ServiceError(404, "Client not found.")
    return client


@transactional
def create_client(session: Session, payload: ClientWrite) -> str:
    client = Client(**payload.model_dump())
    session.add(client)
    return client.id


@transactional
def update_client(session: Session, client_id: str, payload: ClientWrite) -> None:
    client = get_client(session, client_id)
    client.sqlmodel_update(payload.model_dump())
    session.add(client)
