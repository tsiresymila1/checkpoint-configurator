import time
from uuid import uuid4

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


def new_id() -> str:
    return str(uuid4())


class CatalogCategory(SQLModel, table=True):
    """A family of products ("Barriers & Guardrails", "Protectors"...)."""

    __tablename__ = "catalog_categories"
    id: str = Field(default_factory=new_id, primary_key=True)
    name: str = Field(index=True)
    position: int = 0


class CatalogSpec(SQLModel, table=True):
    """One column of the specs matrix: a specification every product can fill ("Weight", "Selectivity"...).

    `section` is the heading of the filters in the shop (performance, size, selectivity, product_type, other).
    `kind` says what a value is: a `choice` among `options`, a `number` (with its `unit`) or a free `text`.
    Products keep their values as attributes named after the spec: renaming a spec renames them too."""

    __tablename__ = "catalog_specs"
    id: str = Field(default_factory=new_id, primary_key=True)
    name: str = Field(index=True, unique=True)
    section: str = "other"
    kind: str = "text"  # choice | number | text
    unit: str = ""
    options: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    filterable: bool = True
    position: int = 0


class CatalogProduct(SQLModel, table=True):
    """A product or a service of the Solution Browser, as the page of the catalog shows it.

    `attributes` are the specifications ({label, value, unit}): the shop filters are built from them.
    `media` are images, videos, documents and 3D models, which live in WorkDrive (or on a video site): {id, kind,
    title, link, source, file_id, embed}. `models` are the variants ({id, name, summary, image: media id}).
    `use_cases` are the customers who use it: {id, client, sector, title, text, logo, logo_file_id}.
    `fit` is set when the entry is a template of the guided search: when it suits an operation (see fit.py)."""

    __tablename__ = "catalog_products"
    id: str = Field(default_factory=new_id, primary_key=True)
    slug: str = Field(index=True, unique=True)
    name: str
    kind: str = "product"  # product | service
    category_id: str | None = Field(default=None, foreign_key="catalog_categories.id", index=True)
    eyebrow: str = ""
    tagline: str = ""
    overview: str = ""
    highlights: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    patent: str = ""
    warranty: str = ""
    tags: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    attributes: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    models: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    media: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    use_cases: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    fit: dict = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    related: list = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    status: str = Field(default="draft", index=True)  # draft | published
    created_at: float = Field(default_factory=time.time)
    updated_at: float = Field(default_factory=time.time)
    updated_by: str = ""


class CatalogSelection(SQLModel, table=True):
    """What a user picked in the catalog to quote: a product (and model) added to a project, or to their own list."""

    __tablename__ = "catalog_selections"
    id: str = Field(default_factory=new_id, primary_key=True)
    owner_id: str = Field(index=True, foreign_key="users.id")
    project_id: str | None = Field(default=None, foreign_key="projects.id", index=True)
    product_id: str = Field(index=True, foreign_key="catalog_products.id")
    model: str = ""
    quantity: int = 1
    note: str = ""
    created_at: float = Field(default_factory=time.time)
