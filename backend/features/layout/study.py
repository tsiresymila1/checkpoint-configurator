"""Versioned warehouse study inputs; geometry remains a concept, not engineering approval."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Building(StrictInput):
    length: float = Field(ge=50, le=1000)
    width: float = Field(ge=50, le=1000)
    height: float = Field(ge=10, le=80)
    spacingX: float = Field(ge=10, le=1000)
    spacingY: float = Field(ge=10, le=1000)
    columnWidth: float = Field(ge=0.5, le=20)
    columnDepth: float = Field(ge=0.5, le=20)
    columnGap: float = Field(ge=0, le=50)
    front: float = Field(ge=0, le=1000)
    back: float = Field(ge=0, le=1000)
    left: float = Field(ge=0, le=1000)
    right: float = Field(ge=0, le=1000)

    @model_validator(mode="after")
    def usable_grid(self):
        if self.spacingX > self.length or self.spacingY > self.width:
            raise ValueError("Column spacing cannot exceed the building dimension.")
        return self


class Rack(StrictInput):
    configId: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=80)
    pallets: int = Field(ge=1, le=4)
    beam: float = Field(gt=0, le=600)
    post: float = Field(gt=0, le=12)
    depth: float = Field(gt=0, le=240)
    flue: float = Field(ge=0, le=120)
    heights: list[float] = Field(max_length=40)
    floor: bool


class Product(StrictInput):
    sourceSkuId: str | None = Field(default=None, min_length=1, max_length=80)
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")
    width: float = Field(gt=0, le=240)
    length: float = Field(gt=0, le=240)
    height: float = Field(gt=0, le=240)
    demand: int = Field(ge=1, le=1000000)
    # 0 = automatic: as many levels as the clear height and the truck's reach allow.
    levels: int = Field(ge=0, le=40)
    mode: Literal["single", "double", "auto"]
    pallet: Literal["CHEP GMA", "Euro", "Plastic", "Industrial", "Custom"]
    palletWidth: float = Field(gt=0, le=240)
    palletLength: float = Field(gt=0, le=240)
    weight: float | None = Field(default=None, ge=0, le=100000)
    rack: Rack | None = None


class Shift(StrictInput):
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")
    inbound: int = Field(ge=0, le=100000)
    outbound: int = Field(ge=0, le=100000)
    hours: float = Field(gt=0, le=24)
    operators: int = Field(ge=0, le=10000)


class WarehouseStudy(StrictInput):
    version: Literal[1]
    building: Building
    products: list[Product] = Field(min_length=1, max_length=30)
    shifts: list[Shift] = Field(min_length=1, max_length=24)
    days: float = Field(ge=1, le=7)
    truckCapacity: int = Field(ge=1, le=1000)
    truck: Literal["counter", "single", "double", "vna"]
    system: Literal[
        "Single Selective",
        "Double Deep",
        "Push Back",
        "Drive In",
        "Pallet Flow",
        "2 Way Shuttle",
        "4 Way Shuttle",
    ]
    # SKU Wizard products taken off the study on purpose: the link does not bring them back.
    dismissedSkuIds: list[str] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def consistent(self):
        if sum(s.hours for s in self.shifts) > 24:
            raise ValueError("Successive shifts cannot exceed 24 hours per day.")
        for rows in (self.products, self.shifts):
            if len({r.id for r in rows}) != len(rows):
                raise ValueError("Row identifiers must be unique.")
        return self


class WarehouseBudget(StrictInput):
    positionRates: dict[str, float]
    truckRates: dict[str, float]
    fleet: int | None = Field(ge=0, le=100000)
    buildingRate: float = Field(ge=0, le=10000)
    installation: float = Field(ge=0, le=100)
    freight: float = Field(ge=0, le=100)
    contingency: float = Field(ge=0, le=100)
    effectiveDate: str = Field(max_length=10)
    partPrices: dict[str, float] = Field(default_factory=dict, max_length=200)
    extras: dict[str, float] = Field(default_factory=dict, max_length=20)
    rangeLow: float = Field(default=15, ge=0, le=100)
    rangeHigh: float = Field(default=25, ge=0, le=300)

    @model_validator(mode="after")
    def valid_rates(self):
        from datetime import date

        if set(self.positionRates) != {
            "Single Selective",
            "Double Deep",
            "Push Back",
            "Drive In",
            "Pallet Flow",
            "2 Way Shuttle",
            "4 Way Shuttle",
        }:
            raise ValueError("Invalid storage rate catalogue.")
        if set(self.truckRates) != {"counter", "single", "double", "vna"}:
            raise ValueError("Invalid truck rate catalogue.")
        if any(not 0 <= v <= 1000000 for v in self.positionRates.values()) or any(
            not 0 <= v <= 10000000 for v in self.truckRates.values()
        ):
            raise ValueError("Rates exceed the supported range.")
        if any(len(k) > 200 or not 0 <= v <= 1000000 for k, v in self.partPrices.items()):
            raise ValueError("Part prices exceed the supported range.")
        if any(len(k) > 40 or not 0 <= v <= 10000000 for k, v in self.extras.items()):
            raise ValueError("Budget line prices exceed the supported range.")
        if self.effectiveDate:
            date.fromisoformat(self.effectiveDate)
        return self
