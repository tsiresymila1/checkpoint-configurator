from typing import Annotated

from fastapi import Depends, Request

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.auth.security import COOKIE_NAME
from backend.features.auth.service import authenticate
from backend.features.users.roles import is_staff
from backend.features.users.schemas import Me, UserRead


def current_person(request: Request, session: SessionDep) -> Me:
    """Anyone signed in, clients and suppliers included: only for the client area and one's own account."""
    return authenticate(session, request.cookies.get(COOKIE_NAME, ""))


def own_person(person: Annotated[Me, Depends(current_person)]) -> Me:
    """For what stays between a person and their account, even when an administrator opens the area as them."""
    if person.opened_by:
        raise ServiceError(403, "This is private to the person. Go back to your own account.")
    return person


def current_user(person: Annotated[UserRead, Depends(current_person)]) -> UserRead:
    """A member of the Checkpoint team: what every route of CPG Studio asks for."""
    if not is_staff(person.role):
        raise ServiceError(403, "This page is for the Checkpoint team.")
    return person


def administrator(user: Annotated[UserRead, Depends(current_user)]):
    if user.role != "admin":
        raise ServiceError(403, "Administrator access is required.")
    return user


PersonDep = Annotated[Me, Depends(current_person)]
OwnPersonDep = Annotated[Me, Depends(own_person)]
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
