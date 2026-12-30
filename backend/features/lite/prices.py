"""The budget of a study, as ranges. The prices stay on the server: a customer reads a range, never a unit price.
A line without a price is said to be not priced; nothing is estimated in its place."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from backend.core.schemas import Payload

Money = Annotated[float, Field(ge=0, le=10_000_000)]
Percent = Annotated[float, Field(ge=0, le=300)]
Count = Annotated[float, Field(ge=0, le=100_000_000)]
System = Literal["Single Selective", "Double Deep", "Push Back", "Drive In", "Pallet Flow", "2 Way Shuttle", "4 Way Shuttle"]
Truck = Literal["counter", "single", "double", "vna"]


class Rates(Payload):
    """Unit prices in CAD, before tax. Zero means no price yet."""

    racking: dict[System, Money] = {}  # per pallet position
    trucks: dict[Truck, Money] = {}  # per truck
    building: Money = 0  # per sqft
    slab: Money = 0  # per sqft
    dock_door: Money = 0  # per door
    installation: Percent = 0  # of the racking
    freight: Percent = 0  # of the racking
    contingency: Percent = 0
    below: Percent = Field(default=15, le=90)
    above: Percent = 25


class Quantities(Payload):
    system: System
    positions: Count
    truck: Truck
    trucks: Count
    sqft: Count
    doors: Count = 0
    new_building: bool


class Section(BaseModel):
    id: Literal["racking", "trucks", "building", "slab", "doors"]
    low: int | None = None
    high: int | None = None


class Estimate(BaseModel):
    sections: list[Section]
    low: int
    high: int
    complete: bool
    priced_at: float | None = None  # when the prices were last saved; none while there are none


def step_of(amount: float) -> int:
    """Two or three figures are kept: more would promise a precision nobody has."""
    return 1_000 if amount < 100_000 else 5_000 if amount < 1_000_000 else 50_000


def spread(amount: float, rates: Rates) -> tuple[int, int]:
    """The range around an amount, opened to round figures: down for the low end, up for the high one."""
    low, high = round(amount * (1 - rates.below / 100)), round(amount * (1 + rates.above / 100))
    return low // step_of(low) * step_of(low), -(-high // step_of(high)) * step_of(high)


def estimate(rates: Rates, asked: Quantities, priced_at: float | None = None) -> Estimate:
    racking = asked.positions * rates.racking.get(asked.system, 0)
    amounts = {
        "racking": racking * (1 + (rates.installation + rates.freight) / 100),
        "trucks": asked.trucks * rates.trucks.get(asked.truck, 0),
    }
    if asked.new_building:
        amounts |= {"building": asked.sqft * rates.building, "slab": asked.sqft * rates.slab}
    if asked.doors and asked.new_building:
        amounts["doors"] = asked.doors * rates.dock_door
    more = 1 + rates.contingency / 100
    sections = []
    for name, amount in amounts.items():
        low, high = spread(amount * more, rates) if amount else (None, None)
        sections.append(Section(id=name, low=low, high=high))
    return Estimate(
        sections=sections,
        low=sum(section.low or 0 for section in sections),
        high=sum(section.high or 0 for section in sections),
        complete=all(section.low is not None for section in sections),
        priced_at=priced_at,
    )
