"""The specs matrix: what a value of each specification may be, and the filters' vocabulary kept in one place.

A product keeps its specifications as attributes ({label, value, unit}). When a label is the name of a spec of the
matrix, the attribute is brought back to that spec: its exact name, its unit, and a value that fits its kind
(one of the options of a choice, a number). A label the matrix does not know stays as typed."""

import re

from backend.core.errors import ServiceError
from backend.features.catalog.models import CatalogSpec
from backend.features.catalog.schemas import Attribute

_THOUSANDS = re.compile(r",(?=\d{3}(?:\D|$))")
_NUMBER = re.compile(r"-?\d+(?:\.\d+)?")


def is_number(value: str) -> bool:
    """A number the way the shop reads it ("5.3", "6,000", "-20")."""
    return bool(_NUMBER.fullmatch(_THOUSANDS.sub("", value.strip())))


def fit(attribute: Attribute, spec: CatalogSpec) -> dict:
    """The attribute as the spec wants it, or a 422 that says what to enter."""
    value = attribute.value
    if spec.kind == "choice":
        options = {o.casefold(): o for o in spec.options}
        if value.casefold() not in options:
            raise ServiceError(422, f"“{spec.name}” must be one of: {', '.join(spec.options)}.")
        value = options[value.casefold()]
    elif spec.kind == "number" and not is_number(value):
        raise ServiceError(422, f"“{spec.name}” must be a number (for example 5.3), not “{value}”.")
    unit = "" if spec.kind == "choice" else (spec.unit or attribute.unit) if spec.kind == "number" else attribute.unit
    return {"label": spec.name, "value": value, "unit": unit}


def normalize(attributes: list[Attribute], specs: list[CatalogSpec]) -> list[dict]:
    """The specifications of a product, each brought back to its spec of the matrix when it has one."""
    by_name = {s.name.casefold(): s for s in specs}
    seen: set[str] = set()
    result = []
    for attribute in attributes:
        key = attribute.label.casefold()
        if key in seen:
            raise ServiceError(422, f"“{attribute.label}” is listed twice: keep one value.")
        seen.add(key)
        spec = by_name.get(key)
        result.append(fit(attribute, spec) if spec else attribute.model_dump())
    return result
