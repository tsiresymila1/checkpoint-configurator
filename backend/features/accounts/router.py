"""Two entrances: the administrators manage the accounts, and an invited person chooses a password.
The link is sent in the body, never in an address, so that it stays out of the logs."""

from fastapi import APIRouter, Depends

from backend.core.database import SessionDep
from backend.features.accounts import links, service
from backend.features.accounts.schemas import (
    AccountCreate,
    AccountRead,
    AccountWrite,
    Invited,
    LinkOpen,
    LinkRead,
    LinkUse,
)
from backend.features.auth.dependencies import administrator

router = APIRouter(prefix="/accounts", tags=["accounts"], dependencies=[Depends(administrator)])
invitations = APIRouter(prefix="/invitations", tags=["accounts"])


@router.get("", response_model=list[AccountRead])
def list_accounts(session: SessionDep):
    return service.list_accounts(session)


@router.post("", response_model=LinkRead, status_code=201)
def invite(payload: AccountCreate, session: SessionDep):
    return service.invite(session, payload)


@router.put("/{user_id}", response_model=list[AccountRead])
def update_account(user_id: str, payload: AccountWrite, session: SessionDep):
    service.update_account(session, user_id, payload)
    return service.list_accounts(session)


@router.post("/{user_id}/link", response_model=LinkRead)
def renew_link(user_id: str, session: SessionDep):
    return service.renew_link(session, user_id)


@invitations.post("/open", response_model=Invited)
def read_link(payload: LinkOpen, session: SessionDep):
    return links.read_link(session, payload.token)


@invitations.post("/password", status_code=204)
def choose_password(payload: LinkUse, session: SessionDep):
    links.choose_password(session, payload.token, payload.password)
