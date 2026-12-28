"""The team page: the administrator of a client gives access to colleagues, never outside the company."""

from fastapi import APIRouter

from backend.core.database import SessionDep, SettingsDep
from backend.features.accounts import links, service
from backend.features.accounts.schemas import AccountCreate, AccountRead, AccountWrite, LinkRead
from backend.features.client_area.access import CompanyId

router = APIRouter(prefix="/team")


@router.get("", response_model=list[AccountRead])
def list_colleagues(company: CompanyId, session: SessionDep):
    return service.list_accounts(session, company)


@router.post("", response_model=LinkRead, status_code=201)
def invite_colleague(payload: AccountCreate, company: CompanyId, session: SessionDep, settings: SettingsDep):
    invited = service.invite(session, payload.model_copy(update={"client_id": company}), company)
    return links.send_link(session, settings, invited)


@router.put("/{user_id}", response_model=list[AccountRead])
def update_colleague(user_id: str, payload: AccountWrite, company: CompanyId, session: SessionDep):
    service.update_account(session, user_id, payload, company)
    return service.list_accounts(session, company)


@router.post("/{user_id}/link", response_model=LinkRead)
def renew_link(user_id: str, company: CompanyId, session: SessionDep, settings: SettingsDep):
    return links.send_link(session, settings, service.renew_link(session, user_id, company))
