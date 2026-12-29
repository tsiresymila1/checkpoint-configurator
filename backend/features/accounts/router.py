"""Two entrances: the administrators manage the accounts, and an invited person chooses a password.
The link is sent in the body, never in an address, so that it stays out of the logs."""

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response

from backend.core.database import SessionDep, SettingsDep
from backend.core.mail import send
from backend.features.accounts import links, service
from backend.features.accounts.schemas import (
    AccountChange,
    AccountOpen,
    AccountRead,
    Forgotten,
    Invited,
    LinkOpen,
    LinkRead,
    LinkUse,
)
from backend.features.auth import acting, handler
from backend.features.auth.dependencies import administrator
from backend.features.auth.service import reserve_attempt

router = APIRouter(prefix="/accounts", tags=["accounts"], dependencies=[Depends(administrator)])
invitations = APIRouter(prefix="/invitations", tags=["accounts"])


@router.get("", response_model=list[AccountRead])
def list_accounts(session: SessionDep):
    return service.list_accounts(session)


@router.post("", response_model=LinkRead, status_code=201)
def invite(payload: AccountOpen, session: SessionDep, settings: SettingsDep):
    return links.send_link(session, settings, service.invite(session, payload, password=payload.password))


@router.put("/{user_id}", response_model=list[AccountRead])
def update_account(user_id: str, payload: AccountChange, session: SessionDep):
    service.update_account(session, user_id, payload, password=payload.new_password)
    return service.list_accounts(session)


@router.post("/{user_id}/link", response_model=LinkRead)
def renew_link(user_id: str, session: SessionDep, settings: SettingsDep):
    return links.send_link(session, settings, service.renew_link(session, user_id))


@router.post("/{user_id}/open", status_code=204)
def open_as(user_id: str, response: Response, session: SessionDep, settings: SettingsDep):
    """The administrator sees the client area as this person, for two hours at most."""
    handler.set_cookie(response, acting.open_as(session, user_id), settings)


@invitations.post("/forgotten", status_code=204)
def forgotten(
    payload: Forgotten, request: Request, session: SessionDep, settings: SettingsDep, later: BackgroundTasks
):
    """The same answer, as fast, for an address without an account."""
    reserve_attempt(session, payload.email, handler.client_ip(request, settings))
    letter = links.forgotten(session, settings, payload.email)
    if letter:
        later.add_task(send, settings, letter)


@invitations.post("/open", response_model=Invited)
def read_link(payload: LinkOpen, session: SessionDep):
    return links.read_link(session, payload.token)


@invitations.post("/password", status_code=204)
def choose_password(payload: LinkUse, session: SessionDep):
    links.choose_password(session, payload.token, payload.password)
