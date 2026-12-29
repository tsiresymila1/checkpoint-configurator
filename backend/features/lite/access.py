"""Who can open Warehouse Wizard Lite. It is not public: an administrator gives each person an account."""

from typing import Annotated

from fastapi import Depends

from backend.core.errors import ServiceError
from backend.features.auth.dependencies import configurator_access, current_person
from backend.features.users.roles import is_staff
from backend.features.users.schemas import UserRead


def lite_person(person: Annotated[UserRead, Depends(current_person)]) -> UserRead:
    """An agent or a customer with a Lite account, or a member of the team who has the configurators."""
    if is_staff(person.role):
        return configurator_access(person)
    if not person.lite_access and person.role != "lite_user":
        raise ServiceError(403, "Warehouse Wizard Lite is not open to this account.")
    return person


LiteDep = Annotated[UserRead, Depends(lite_person)]
