"""When does a template suit an operation: the rules a manager writes on a template of the catalog.

A template (an entry of the catalog that stands for a type of solution: selective racking, VNA, a shuttle AS/RS...)
may carry a `fit`: where it sits (layer, automation level), how fast one of its resources works, and its gates and
scoring rules. The guided search of the Solution Browser reads them (src/features/catalog/fit/engine.ts). The rules
are data: conditions written with the grammar below, checked here so a bad one never reaches the engine.

A condition is one of
    {"all": [cond, ...]}   {"any": [cond, ...]}   {"not": cond}
    {"field": name}                                         the answer is yes (or not 0)
    {"field": name, "op": "<", "value": 3}                  compared with a fixed value
    {"field": name, "op": "<=", "other": name, "times": 1.2}  compared with another answer
`name` is a question of the guided search or a figure derived from them (FIELDS)."""

import json
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator


def tidy(value: str) -> str:
    return " ".join((value or "").split())


def required(value: str) -> str:
    value = tidy(value)
    if not value:
        raise ValueError("This cannot be blank.")
    return value


# The questions of src/features/catalog/fit/criteria.ts and the figures the engine derives from them
# (tests/test_catalog_fit.py checks this list against that file).
FIELDS = [
    "ind", "horizon", "shifts", "hPallet", "hCase", "hTote", "hEach", "pPos", "pSkus", "pIn", "pOut", "pWeight",
    "pHeight", "fifo", "cSkus", "cLines", "eSkus", "eLines", "itemSize", "H", "floor", "temp", "newBuild", "velo",
    "growth", "labor", "appetite", "budget", "ppSku", "pPosD", "pMoves", "g",
]  # fmt: skip
OPS = ("<", "<=", ">", ">=", "==", "!=")
MAX_DEPTH = 6
MAX_NODES = 24


def check_condition(cond: Any, budget: list[int], depth: int = 0) -> dict:
    """The condition as stored, or a ValueError that says what is wrong with it."""
    budget[0] += 1
    if depth > MAX_DEPTH or budget[0] > MAX_NODES:
        raise ValueError("This condition is too long: split it in several rules.")
    if not isinstance(cond, dict):
        raise ValueError("A condition is an object.")
    keys = set(cond)
    if keys == {"all"} or keys == {"any"}:
        kind = next(iter(keys))
        parts = cond[kind]
        if not isinstance(parts, list) or not 1 <= len(parts) <= 12:
            raise ValueError(f"“{kind}” needs between one and twelve conditions.")
        return {kind: [check_condition(p, budget, depth + 1) for p in parts]}
    if keys == {"not"}:
        return {"not": check_condition(cond["not"], budget, depth + 1)}
    field = cond.get("field")
    if field not in FIELDS:
        raise ValueError(f"“{field}” is not a question of the guided search.")
    if keys == {"field"}:
        return {"field": field}
    op = cond.get("op")
    if op not in OPS:
        raise ValueError(f"Compare with one of: {', '.join(OPS)}.")
    if keys == {"field", "op", "value"}:
        value = cond["value"]
        if isinstance(value, str):
            if not 0 < len(value) <= 40:
                raise ValueError("A text to compare with is 1 to 40 characters.")
        elif isinstance(value, bool):
            pass
        elif not isinstance(value, int | float) or abs(value) > 1e9:
            raise ValueError("Compare with a number, a text or yes/no.")
        return {"field": field, "op": op, "value": value}
    if keys <= {"field", "op", "other", "times"} and "other" in keys:
        if cond["other"] not in FIELDS:
            raise ValueError(f"“{cond['other']}” is not a question of the guided search.")
        times = cond.get("times", 1)
        if isinstance(times, bool) or not isinstance(times, int | float) or not 0 < times <= 1000:
            raise ValueError("The multiplier is a number above 0.")
        out = {"field": field, "op": op, "other": cond["other"]}
        if "times" in cond:
            out["times"] = times
        return out
    raise ValueError("This condition does not say what to compare with.")


class GateIn(BaseModel):
    """When it is true the template is left out, with the reason shown to the visitor."""

    when: dict
    label: str = Field(min_length=1, max_length=120)
    why: str = Field(default="", max_length=200)

    @field_validator("when")
    @classmethod
    def readable(cls, value):
        return check_condition(value, [0])

    @field_validator("label")
    @classmethod
    def filled(cls, value):
        return required(value)

    @field_validator("why")
    @classmethod
    def trimmed(cls, value):
        return tidy(value)


class RuleIn(GateIn):
    """When it is true the template gains or loses points."""

    points: int = Field(ge=-100, le=100)


class FitIn(BaseModel):
    layer: Literal["pallet", "case", "each"]
    level: Literal[0, 1, 2]
    rate: float = Field(ge=0, le=1_000_000)
    resource: str = Field(default="", max_length=80)
    density: float | None = Field(default=None, ge=0, le=5)
    max_height: float | None = Field(default=None, ge=0, le=100)
    gates: list[GateIn] = Field(default_factory=list, max_length=20)
    rules: list[RuleIn] = Field(default_factory=list, max_length=40)

    @field_validator("resource")
    @classmethod
    def trimmed(cls, value):
        return tidy(value)

    @model_validator(mode="after")
    def pallet_figures(self):
        if self.layer != "pallet":
            self.density = self.max_height = None  # only the pallet layer has them
        return self

    def stored(self) -> dict:
        return self.model_dump(exclude_none=True)


def starter() -> list[dict]:
    """The technologies of the client's Storage Solution Qualifier, as templates (scripts/convert_qualifier.mjs)."""
    return json.loads(Path(__file__).with_name("fit_starter.json").read_text(encoding="utf-8"))


def starter_fit(item: dict) -> dict:
    keys = ("layer", "level", "rate", "resource", "density", "max_height", "gates", "rules")
    return FitIn(**{k: item[k] for k in keys if k in item}).stored()
