from fastapi import APIRouter, Depends

from backend.core.database import SessionDep
from backend.features.auth.dependencies import administrator
from backend.features.clients import service
from backend.features.clients.schemas import ClientRead, ClientWrite

router = APIRouter(
    prefix="/clients", tags=["clients"], dependencies=[Depends(administrator)]
)


@router.get("", response_model=list[ClientRead])
def list_clients(session: SessionDep):
    return service.list_clients(session)


@router.post("", response_model=ClientRead, status_code=201)
def create_client(payload: ClientWrite, session: SessionDep):
    return service.get_client(session, service.create_client(session, payload))


@router.put("/{client_id}", response_model=ClientRead)
def update_client(client_id: str, payload: ClientWrite, session: SessionDep):
    service.update_client(session, client_id, payload)
    return service.get_client(session, client_id)
