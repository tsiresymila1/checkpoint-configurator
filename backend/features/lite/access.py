"""Who can open Warehouse Wizard Lite, and what each level of account can do there. It is not public: an administrator
gives each person an account. features.json, which the screens read too, gives the lowest level of each function:
moving one to another level is one line of it."""

import json
from pathlib import Path
from typing import Annotated

from fastapi import Depends

from backend.core.errors import ServiceError
from backend.features.auth.dependencies import configurator_access, current_person
from backend.features.users.roles import is_staff
from backend.features.users.schemas import UserRead

# From the smallest to the largest: a level has the functions of those before it. Nobody has "advanced" yet.
LEVELS = ("lite", "advanced", "full")
FEATURES: dict[str, str] = json.loads(Path(__file__).with_name("features.json").read_text(encoding="utf-8"))


def lite_person(person: Annotated[UserRead, Depends(current_person)]) -> UserRead:
    """An agent or a customer with a Lite account, or a member of the team who has the configurators."""
    if is_staff(person.role):
        return configurator_access(person)
    if not person.lite_access and person.role != "lite_user":
        raise ServiceError(403, "Warehouse Wizard Lite is not open to this account.")
    return person


LiteDep = Annotated[UserRead, Depends(lite_person)]


def level_of(person: UserRead) -> str:
    return "full" if is_staff(person.role) else "lite"


def may(person: UserRead, feature: str) -> bool:
    return LEVELS.index(level_of(person)) >= LEVELS.index(FEATURES[feature])


def needs(feature: str):
    """For a route: refuses who has Lite without this function."""

    def check(person: LiteDep) -> None:
        if not may(person, feature):
            raise ServiceError(403, "This function is not part of your access.")

    return Depends(check)
