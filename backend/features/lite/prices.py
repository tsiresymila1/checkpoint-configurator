"""The budget of a study, as ranges. The prices stay on the server: a customer reads a range, never a unit price.
A line without a price is said to be not priced; nothing is estimated in its place."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from backend.core.schemas import Line, Payload

Money = Annotated[float, Field(ge=0, le=10_000_000)]
Percent = Annotated[float, Field(ge=0, le=300)]
Count = Annotated[float, Field(ge=0, le=100_000_000)]
System = Literal["Single Selective", "Double Deep", "Push Back", "Drive In", "Pallet Flow", "2 Way Shuttle", "4 Way Shuttle"]
Truck = Literal["counter", "single", "double", "vna"]


class Region(Payload):
    """Prices of a part of the country, known by the first letters of its postal codes. Zero: the general price is used."""

    name: Line
    postal: list[Annotated[str, StringConstraints(pattern=r"^[A-Z](\d[A-Z]?)?$")]] = Field(min_length=1, max_length=40)
    building: Money = 0
    slab: Money = 0
    dock_door: Money = 0
    freight: Percent | None = None
    source: Line = ""
    on: Annotated[str, StringConstraints(pattern=r"^(\d{4}-\d{2}-\d{2})?$")] = ""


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
    regions: list[Region] = Field(default=[], max_length=40)

    @model_validator(mode="after")
    def one_region_for_a_postal_code(self):
        starts = [start for region in self.regions for start in region.postal]
        if len(set(starts)) != len(starts):
            raise ValueError("The same start of a postal code is in two regions.")
        return self


class Quantities(Payload):
    system: System
    positions: Count
    truck: Truck
    trucks: Count
    sqft: Count
    doors: Count = 0
    new_building: bool
    postal_code: Annotated[str, StringConstraints(max_length=10)] = ""


class Section(BaseModel):
    id: Literal["racking", "trucks", "building", "slab", "doors"]
    low: int | None = None
    high: int | None = None


class RegionUsed(BaseModel):
    """Whose prices were used, for whoever reads the range: never the prices."""

    name: str
    source: str
    on: str


class Estimate(BaseModel):
    sections: list[Section]
    low: int
    high: int
    complete: bool
    region: RegionUsed | None = None
    priced_at: float | None = None  # when the prices were last saved; none while there are none


def step_of(amount: float) -> int:
    """Two or three figures are kept: more would promise a precision nobody has."""
    return 1_000 if amount < 100_000 else 5_000 if amount < 1_000_000 else 50_000


def spread(amount: float, rates: Rates) -> tuple[int, int]:
    """The range around an amount, opened to round figures: down for the low end, up for the high one."""
    low, high = round(amount * (1 - rates.below / 100)), round(amount * (1 + rates.above / 100))
    return low // step_of(low) * step_of(low), -(-high // step_of(high)) * step_of(high)


def region_of(rates: Rates, postal_code: str) -> Region | None:
    """The region whose start of postal code is the longest: a city before its province."""
    code = postal_code.upper().replace(" ", "").replace("-", "")
    found = [(len(start), region) for region in rates.regions for start in region.postal if code.startswith(start)]
    return max(found, key=lambda pair: pair[0])[1] if found else None


def in_region(rates: Rates, region: Region | None) -> Rates:
    """The same prices, with those the region has of its own."""
    if region is None:
        return rates
    own = {name: getattr(region, name) for name in ("building", "slab", "dock_door") if getattr(region, name)}
    return rates.model_copy(update=own | ({} if region.freight is None else {"freight": region.freight}))


def estimate(rates: Rates, asked: Quantities, priced_at: float | None = None) -> Estimate:
    region = region_of(rates, asked.postal_code)
    rates = in_region(rates, region)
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
        region=RegionUsed(name=region.name, source=region.source, on=region.on) if region else None,
        priced_at=priced_at,
    )
