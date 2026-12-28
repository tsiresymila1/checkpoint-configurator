from fastapi import APIRouter, Request, Response

from backend.core.database import SessionDep, SettingsDep
from backend.core.errors import ServiceError
from backend.features.auth import acting, handler, service
from backend.features.auth.dependencies import OwnPersonDep, PersonDep
from backend.features.auth.schemas import (
    LoginInput,
    PasswordChange,
    ProfileUpdate,
    SetupInput,
)
from backend.features.auth.security import COOKIE_NAME
from backend.features.users.schemas import Me, UserRead

router = APIRouter(prefix="/auth", tags=["authentication"])


@router.get("/status")
def status(session: SessionDep, settings: SettingsDep):
    return {
        "setup_required": service.setup_required(session),
        "setup_enabled": settings.setup_enabled,
        "mail_enabled": settings.mail_enabled,
    }


@router.post("/setup", response_model=UserRead)
def setup(
    payload: SetupInput,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
):
    if not settings.setup_enabled:
        raise ServiceError(
            403, "Workspace setup must be completed by the server administrator."
        )
    return handler.sign_in(
        session,
        settings,
        response,
        payload,
        handler.client_ip(request, settings),
        setup=True,
    )


@router.post("/login", response_model=UserRead)
def login(
    payload: LoginInput,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
):
    return handler.sign_in(
        session,
        settings,
        response,
        payload,
        handler.client_ip(request, settings),
    )


@router.get("/me", response_model=Me)
def me(user: PersonDep):
    return user


@router.post("/back", status_code=204)
def go_back(person: PersonDep, response: Response, session: SessionDep, settings: SettingsDep):
    """An administrator who opened the client area as someone returns to their own account."""
    handler.set_cookie(response, acting.go_back(session), settings)


@router.post("/logout")
def logout(request: Request, response: Response, session: SessionDep):
    service.logout(session, request.cookies.get(COOKIE_NAME, ""))
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.post("/password")
def password(payload: PasswordChange, user: OwnPersonDep, session: SessionDep):
    service.change_password(session, payload)
    return {"ok": True}


@router.patch("/me", response_model=UserRead)
def update_profile(payload: ProfileUpdate, user: OwnPersonDep, session: SessionDep):
    return handler.update_profile(session, payload)
