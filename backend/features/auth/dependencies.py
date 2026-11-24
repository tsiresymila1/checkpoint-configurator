from typing import Annotated

from fastapi import Depends, Request

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.auth.security import COOKIE_NAME
from backend.features.auth.service import authenticate
from backend.features.users.schemas import UserRead


def current_user(request: Request, session: SessionDep) -> UserRead:
    return authenticate(session, request.cookies.get(COOKIE_NAME, ""))


def administrator(user: Annotated[UserRead, Depends(current_user)]):
    if user.role != "admin":
        raise ServiceError(403, "Administrator access is required.")
    return user


UserDep = Annotated[UserRead, Depends(current_user)]
AdminDep = Annotated[UserRead, Depends(administrator)]


def analysis_access(user: UserDep):
    if user.role != "admin" and "analysis" not in user.tools:
        raise ServiceError(
            403, "Data & Operation Analysis access is not assigned to your account."
        )
    return user


def configurator_access(user: UserDep):
    if user.role != "admin" and "configurator" not in user.tools:
        raise ServiceError(403, "Configurator access is not assigned to your account.")
    return user


def catalog_access(user: UserDep):
    """Who manages the catalog of the Solution Browser: the administrators and who they gave the right to."""
    if user.role != "admin" and "catalog" not in user.tools:
        raise ServiceError(403, "Catalog management is not assigned to your account.")
    return user
