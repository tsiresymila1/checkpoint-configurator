from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from backend.features.catalog.fit import FitIn


def tidy(value: str) -> str:
    return " ".join((value or "").split())


def required(value: str) -> str:
    value = tidy(value)
    if not value:
        raise ValueError("This cannot be blank.")
    return value


class Attribute(BaseModel):
    """One specification: "Weight · 5.3 · lb". The shop filters are made of these."""

    label: str = Field(min_length=1, max_length=60)
    value: str = Field(min_length=1, max_length=200)
    unit: str = Field(default="", max_length=20)

    @field_validator("label", "value")
    @classmethod
    def filled(cls, value):
        return required(value)

    @field_validator("unit")
    @classmethod
    def trimmed(cls, value):
        return tidy(value)


SECTIONS = ("performance", "size", "selectivity", "product_type", "other")


class SpecIn(BaseModel):
    """A column of the specs matrix (see models.CatalogSpec)."""

    name: str = Field(min_length=1, max_length=60)
    section: Literal["performance", "size", "selectivity", "product_type", "other"] = "other"
    kind: Literal["choice", "number", "text"] = "text"
    unit: str = Field(default="", max_length=20)
    options: list[str] = Field(default_factory=list, max_length=40)
    filterable: bool = True
    position: int = Field(default=0, ge=0, le=10_000)

    @field_validator("name")
    @classmethod
    def filled(cls, value):
        return required(value)

    @field_validator("unit")
    @classmethod
    def trimmed(cls, value):
        return tidy(value)

    @field_validator("options")
    @classmethod
    def distinct_options(cls, values):
        kept: dict[str, str] = {}
        for value in values:
            text = tidy(value)[:60]
            if text:
                kept.setdefault(text.casefold(), text)
        return list(kept.values())

    @model_validator(mode="after")
    def coherent(self):
        if self.kind == "choice" and len(self.options) < 2:
            raise ValueError("A choice needs at least two options.")
        if self.kind != "choice":
            self.options = []
        if self.kind != "number":
            self.unit = ""  # only a number has a unit
        return self


class AttributesIn(BaseModel):
    attributes: list[Attribute] = Field(default_factory=list, max_length=40)


class MediaIn(BaseModel):
    id: str = Field(default="", max_length=60)
    kind: Literal["image", "video", "document", "model3d"]
    title: str = Field(default="", max_length=120)
    link: str = Field(min_length=1, max_length=600)

    @field_validator("title")
    @classmethod
    def trimmed(cls, value):
        return tidy(value)


class UseCaseIn(BaseModel):
    """A customer who uses the product: who, in which sector, what they did, and their logo (a WorkDrive image)."""

    id: str = Field(default="", max_length=60)
    client: str = Field(min_length=1, max_length=80)
    sector: str = Field(default="", max_length=60)
    title: str = Field(default="", max_length=120)
    text: str = Field(default="", max_length=1500)
    logo: str = Field(default="", max_length=600)

    @field_validator("client")
    @classmethod
    def filled(cls, value):
        return required(value)

    @field_validator("sector", "title", "logo")
    @classmethod
    def trimmed(cls, value):
        return tidy(value)

    @field_validator("text")
    @classmethod
    def paragraphs(cls, value):
        return "\n".join(line.rstrip() for line in value.strip().splitlines())


class ModelIn(BaseModel):
    id: str = Field(default="", max_length=60)
    name: str = Field(min_length=1, max_length=80)
    summary: str = Field(default="", max_length=300)
    image: str = Field(default="", max_length=60)  # the id of one of the images of the product

    @field_validator("name")
    @classmethod
    def filled(cls, value):
        return required(value)

    @field_validator("summary")
    @classmethod
    def trimmed(cls, value):
        return tidy(value)


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    kind: Literal["product", "service"] = "product"
    category_id: str | None = Field(default=None, max_length=60)
    eyebrow: str = Field(default="", max_length=80)
    tagline: str = Field(default="", max_length=240)
    overview: str = Field(default="", max_length=6000)
    highlights: list[str] = Field(default_factory=list, max_length=12)
    patent: str = Field(default="", max_length=160)
    warranty: str = Field(default="", max_length=160)
    tags: list[str] = Field(default_factory=list, max_length=12)
    attributes: list[Attribute] = Field(default_factory=list, max_length=40)
    models: list[ModelIn] = Field(default_factory=list, max_length=20)
    media: list[MediaIn] = Field(default_factory=list, max_length=60)
    use_cases: list[UseCaseIn] = Field(default_factory=list, max_length=12)
    fit: FitIn | None = None
    related: list[str] = Field(default_factory=list, max_length=12)
    status: Literal["draft", "published"] = "draft"

    @field_validator("name")
    @classmethod
    def filled(cls, value):
        return required(value)

    @field_validator("eyebrow", "tagline", "patent", "warranty")
    @classmethod
    def trimmed(cls, value):
        return tidy(value)

    @field_validator("overview")
    @classmethod
    def paragraphs(cls, value):
        return "\n".join(line.rstrip() for line in value.strip().splitlines())

    @field_validator("highlights", "tags")
    @classmethod
    def short_texts(cls, values):
        kept = [tidy(v)[:200] for v in values if tidy(v)]
        return list(dict.fromkeys(kept))


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    position: int = Field(default=0, ge=0, le=10_000)

    @field_validator("name")
    @classmethod
    def filled(cls, value):
        return required(value)


class SelectionIn(BaseModel):
    product_id: str = Field(min_length=1, max_length=60)
    model: str = Field(default="", max_length=80)
    quantity: int = Field(default=1, ge=1, le=100_000)
    project_id: str | None = Field(default=None, max_length=60)
    note: str = Field(default="", max_length=500)


class SelectionUpdate(BaseModel):
    model: str = Field(default="", max_length=80)
    quantity: int = Field(default=1, ge=1, le=100_000)
    note: str = Field(default="", max_length=500)


class FolderIn(BaseModel):
    link: str = Field(min_length=1, max_length=600)
