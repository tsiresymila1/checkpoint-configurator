"""Solution Browser: the catalog of products and services (what the shop shows, what the managers edit) and the
selection a user builds from it (products added to a project to be quoted).

Everybody signed in reads the published products. Managing them (administrators and the users who got the
"catalog" right) is separate. The images live in WorkDrive: the server reads them (see projects/images.py)."""

import asyncio
import re
import time
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import delete
from sqlmodel import Session, select

from backend.core.database import SessionDep
from backend.core.errors import ServiceError
from backend.features.auth.dependencies import UserDep, catalog_access
from backend.features.catalog import examples
from backend.features.catalog import fit as fit_rules
from backend.features.catalog import media as media_links
from backend.features.catalog import specs as spec_rules
from backend.features.catalog.models import (
    CatalogCategory,
    CatalogProduct,
    CatalogSelection,
    CatalogSpec,
)
from backend.features.catalog.schemas import (
    AttributesIn,
    CategoryIn,
    FolderIn,
    ProductIn,
    SelectionIn,
    SelectionUpdate,
    SpecIn,
)
from backend.features.projects import images
from backend.features.projects.models import Project
from backend.features.projects.permissions import require_project
from backend.features.projects.workdrive import Scanner
from backend.features.projects.zoho import ZohoReader
from backend.features.users.schemas import UserRead

router = APIRouter(prefix="/catalog", tags=["catalog"])
Manager = Annotated[UserRead, Depends(catalog_access)]
MAX_PRODUCTS = 2000
MAX_CATEGORIES = 100
# A 3D model read from WorkDrive (an STL is often several MB); the server keeps the last ones on disk.
MAX_MODEL_BYTES = 40 * 1024 * 1024
MODEL_FILES = 60
_model_gate = asyncio.Semaphore(2)
# Where the starter templates go: by whether the technology is fully automated (level 2) or not.
STARTER_FAMILIES = {False: "Storage Systems", True: "Automated Solutions"}
OLD_STARTER_CATEGORIES = {"Pallet storage", "Case / tote picking", "Each picking"}
MAX_SPECS = 100
MAX_SELECTION = 200
WARM_IMAGES = 40
ALLOWED_SECONDS = 30
_allowed: dict = {"at": 0.0, "published": set(), "all": set()}


def can_manage(user: UserRead) -> bool:
    return user.role == "admin" or "catalog" in user.tools


def directory(request: Request) -> Path:
    return request.app.state.settings.data_dir / "catalog-images"


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")[:60] or "product"


def unique_slug(session: Session, name: str, own_id: str = "") -> str:
    base, slug, n = slugify(name), slugify(name), 1
    while True:
        other = session.exec(select(CatalogProduct.id).where(CatalogProduct.slug == slug)).first()
        if not other or other == own_id:
            return slug
        n += 1
        slug = f"{base[:55]}-{n}"


def cover_of(product: CatalogProduct) -> str:
    return next((m["file_id"] for m in product.media if m.get("kind") == "image" and m.get("file_id")), "")


def spec_view(spec: CatalogSpec) -> dict:
    return {
        "id": spec.id,
        "name": spec.name,
        "section": spec.section,
        "kind": spec.kind,
        "unit": spec.unit,
        "options": spec.options,
        "filterable": spec.filterable,
        "position": spec.position,
    }


def image_ids_of(product: CatalogProduct) -> set[str]:
    """The WorkDrive images a product shows: its pictures and the logos of its use cases."""
    ids = {m["file_id"] for m in product.media if m.get("kind") == "image" and m.get("file_id")}
    return ids | {u["logo_file_id"] for u in product.use_cases if u.get("logo_file_id")}


def card(product: CatalogProduct) -> dict:
    """What a product shows in the grid and what the filters work on."""
    return {
        "id": product.id,
        "slug": product.slug,
        "name": product.name,
        "kind": product.kind,
        "category_id": product.category_id,
        "eyebrow": product.eyebrow,
        "tagline": product.tagline,
        "cover": cover_of(product),
        "tags": product.tags,
        "attributes": product.attributes,
        "models": [m["name"] for m in product.models],
        "status": product.status,
        "is_template": bool(product.fit),
        "updated_at": product.updated_at,
    }


def detail(product: CatalogProduct, related: list[CatalogProduct]) -> dict:
    return {
        **card(product),
        "overview": product.overview,
        "highlights": product.highlights,
        "patent": product.patent,
        "warranty": product.warranty,
        "models": product.models,
        "media": product.media,
        "use_cases": product.use_cases,
        "fit": product.fit,
        "related": product.related,
        "related_cards": [card(p) for p in related],
    }


def touch_allowed():
    _allowed["at"] = 0.0


def allowed_images(session: Session, manager: bool) -> set[str]:
    """The WorkDrive files the catalog shows: only those can be asked for, so the server is not a window on WorkDrive."""
    if time.monotonic() - _allowed["at"] > ALLOWED_SECONDS:
        published, every = set(), set()
        for product in session.exec(select(CatalogProduct)).all():
            ids = image_ids_of(product)
            every |= ids
            if product.status == "published":
                published |= ids
        _allowed.update(at=time.monotonic(), published=published, all=every)
    return _allowed["all" if manager else "published"]


def product_by_slug(session: Session, slug: str, user: UserRead) -> CatalogProduct:
    product = session.exec(select(CatalogProduct).where(CatalogProduct.slug == slug)).first()
    if not product or (product.status != "published" and not can_manage(user)):
        raise ServiceError(404, "This product does not exist.")
    return product


@router.get("")
def read_catalog(user: UserDep, session: SessionDep, response: Response, drafts: bool = False):
    """The categories and the cards of the products. `drafts` (managers only) adds the products not published yet."""
    response.headers["Cache-Control"] = "no-store"
    with_drafts = drafts and can_manage(user)
    query = select(CatalogProduct).order_by(CatalogProduct.name)
    if not with_drafts:
        query = query.where(CatalogProduct.status == "published")
    products = session.exec(query).all()
    counts: dict[str, int] = {}
    for product in products:
        if product.category_id:
            counts[product.category_id] = counts.get(product.category_id, 0) + 1
    categories = session.exec(select(CatalogCategory).order_by(CatalogCategory.position, CatalogCategory.name)).all()
    return {
        "can_manage": can_manage(user),
        "categories": [{"id": c.id, "name": c.name, "position": c.position, "count": counts.get(c.id, 0)} for c in categories],
        "specs": [spec_view(s) for s in session.exec(select(CatalogSpec).order_by(CatalogSpec.position, CatalogSpec.name)).all()],
        "products": [card(p) for p in products],
    }


@router.post("/equipment/starter", status_code=201)
def load_example_equipment(manager: Manager, session: SessionDep):
    """Add examples as drafts: handling equipment (trucks, an autonomous forklift) in the equipment categories, and one
    storage system with its figures and a 3D model, so the machines that fit it show on its page. One that exists
    already (same name) is left alone."""
    names = {p.name.casefold() for p in session.exec(select(CatalogProduct)).all()}
    created, skipped = [], []
    for name, family, tagline, attributes, *model in [*examples.EQUIPMENT, examples.STORAGE]:
        if name.casefold() in names:
            skipped.append(name)
            continue
        if len(names) + len(created) >= MAX_PRODUCTS:
            raise ServiceError(409, f"The catalog keeps {MAX_PRODUCTS} products at most.")
        category = session.exec(select(CatalogCategory).where(CatalogCategory.name == family)).first()
        if not category:
            category = CatalogCategory(name=family, position=len(session.exec(select(CatalogCategory.id)).all()))
            session.add(category)
            session.flush()
        session.add(
            CatalogProduct(
                slug=unique_slug(session, name),
                name=name,
                kind="product",
                category_id=category.id,
                eyebrow="Example",
                tagline=tagline,
                overview=examples.NOTE,
                tags=["example"],
                attributes=[{"label": label, "value": value, "unit": unit} for label, value, unit in attributes],
                media=[
                    {"id": uuid4().hex[:12], "kind": "model3d", "title": "3D model", **media_links.parse("model3d", link)}
                    for link in model
                ],
                status="draft",
                updated_by=manager.name,
            )
        )
        session.flush()
        created.append(name)
    session.commit()
    return {"created": created, "skipped": skipped}


@router.get("/products/{slug}")
def read_product(slug: str, user: UserDep, session: SessionDep, response: Response):
    response.headers["Cache-Control"] = "no-store"
    product = product_by_slug(session, slug, user)
    related = []
    if product.related:
        found = session.exec(select(CatalogProduct).where(CatalogProduct.id.in_(product.related))).all()
        by_id = {p.id: p for p in found if p.status == "published" or can_manage(user)}
        related = [by_id[i] for i in product.related if i in by_id]
    return detail(product, related)


# --- Templates: what the guided search reads --------------------------------


def template_view(product: CatalogProduct) -> dict:
    return {
        "id": product.id,
        "slug": product.slug,
        "name": product.name,
        "blurb": product.tagline,
        "eyebrow": product.eyebrow,
        "category_id": product.category_id,
        "cover": cover_of(product),
        "status": product.status,
        "fit": product.fit,
    }


@router.get("/fit/templates")
def read_templates(user: UserDep, session: SessionDep, response: Response, drafts: bool = False):
    """The entries of the catalog that carry rules (the templates the guided search chooses from), with those rules.
    `drafts` (managers only) adds the ones not published yet."""
    response.headers["Cache-Control"] = "no-store"
    query = select(CatalogProduct).order_by(CatalogProduct.name)
    if not (drafts and can_manage(user)):
        query = query.where(CatalogProduct.status == "published")
    return [template_view(p) for p in session.exec(query).all() if p.fit]


# --- Media -------------------------------------------------------------------


@router.get("/media/{file_id}")
async def read_media(
    file_id: str,
    request: Request,
    user: UserDep,
    session: SessionDep,
    size: Annotated[str, Query(pattern=r"^(thumb|large)$")] = "thumb",
):
    """An image of the catalog as a JPEG. One that is not kept yet answers 202 and is read in the background:
    the page asks again in a few seconds."""
    images.check(file_id, size)
    if file_id not in allowed_images(session, can_manage(user)):
        raise ServiceError(404, "This image is not in the catalog.")
    folder = directory(request)
    data = images.kept(folder, file_id, size)
    headers = {"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"}
    if data is not None:
        return Response(data, media_type="image/jpeg", headers=headers)
    reason = images.failure(file_id)
    if not reason:
        reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
        if images.start(reader, folder, file_id) == "failed":
            reason = images.failure(file_id)
    if reason:
        raise ServiceError(415, reason)
    return JSONResponse({"status": "pending"}, status_code=202, headers={"Cache-Control": "no-store"})


def model_dir(request: Request) -> Path:
    return request.app.state.settings.data_dir / "catalog-models"


def model_ids_of(session: Session, manager: bool) -> set[str]:
    """The WorkDrive 3D models of the products a reader may see (a manager sees the drafts too)."""
    query = select(CatalogProduct)
    if not manager:
        query = query.where(CatalogProduct.status == "published")
    return {
        m["file_id"]
        for product in session.exec(query).all()
        for m in product.media
        if m.get("kind") == "model3d" and m.get("file_id")
    }


@router.get("/models/{file_id}")
async def read_model(file_id: str, request: Request, user: UserDep, session: SessionDep):
    """The file of a 3D model kept in WorkDrive, for the viewer. The server reads it once and keeps it: only the
    models the catalog shows can be asked for, so this is not a window on WorkDrive."""
    if not images.ID.fullmatch(file_id):
        raise ServiceError(422, "This is not a WorkDrive file.")
    if file_id not in model_ids_of(session, can_manage(user)):
        raise ServiceError(404, "This model is not in the catalog.")
    folder = model_dir(request)
    kept = folder / f"{file_id}.bin"
    headers = {"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"}
    if kept.exists():
        kept.touch()
        return Response(kept.read_bytes(), media_type="application/octet-stream", headers=headers)
    reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    async with _model_gate:
        data = await reader.download(file_id, max_bytes=MAX_MODEL_BYTES)
    folder.mkdir(parents=True, exist_ok=True)
    kept.write_bytes(data)
    files = sorted(folder.glob("*.bin"), key=lambda p: p.stat().st_mtime)
    for old in files[: max(0, len(files) - MODEL_FILES)]:
        old.unlink(missing_ok=True)
    return Response(data, media_type="application/octet-stream", headers=headers)


async def warm(request: Request, user: UserRead, product: CatalogProduct):
    """Read the images of a product just saved, so the first visitor does not wait for WorkDrive."""
    ids = sorted(image_ids_of(product))
    if not ids:
        return
    try:
        reader = await ZohoReader.load(request.app.state.chat_mcp, user.id)
    except ServiceError:
        return  # the images are read when somebody asks for them
    for file_id in ids[:WARM_IMAGES]:
        images.start(reader, directory(request), file_id)


@router.post("/workdrive/folder")
async def import_folder(body: FolderIn, request: Request, manager: Manager):
    """The images, videos and PDF of a WorkDrive folder, to add to a product in one go."""
    folder = media_links.folder_id(body.link)
    reader = await ZohoReader.load(request.app.state.chat_mcp, manager.id)
    scanner = Scanner(reader, "", fresh=True)
    found = await asyncio.gather(*(scanner.first_page(folder, kind) for kind in ("images", "video", "pdf")))
    result = {"more": any(len(page) >= 50 for page in found)}
    for key, kind, page in zip(("images", "videos", "documents"), ("image", "video", "document"), found, strict=True):
        result[key] = [
            {
                "kind": kind,
                "title": re.sub(r"\.[A-Za-z0-9]{2,5}$", "", item["name"]),
                "link": media_links.file_link(item["id"]),
            }
            for item in page
        ]
    return result


# --- Products (managers) -----------------------------------------------------


def build_fields(session: Session, body: ProductIn, own_id: str = "") -> dict:
    """The stored fields of a product from what the editor sent: links read, ids kept, references checked."""
    if body.category_id and not session.get(CatalogCategory, body.category_id):
        raise ServiceError(422, "This category does not exist.")
    media, seen = [], set()
    for item in body.media:
        parsed = media_links.parse(item.kind, item.link)
        mid = item.id if re.fullmatch(r"[A-Za-z0-9_-]{4,60}", item.id or "") and item.id not in seen else uuid4().hex[:12]
        seen.add(mid)
        media.append({"id": mid, "kind": item.kind, "title": item.title, **parsed})
    image_ids = {m["id"] for m in media if m["kind"] == "image"}
    models, used = [], set()
    for item in body.models:
        mid = item.id if re.fullmatch(r"[A-Za-z0-9_-]{4,60}", item.id or "") and item.id not in used else uuid4().hex[:12]
        used.add(mid)
        models.append(
            {"id": mid, "name": item.name, "summary": item.summary, "image": item.image if item.image in image_ids else ""}
        )
    use_cases, taken = [], set()
    for item in body.use_cases:
        uid = item.id if re.fullmatch(r"[A-Za-z0-9_-]{4,60}", item.id or "") and item.id not in taken else uuid4().hex[:12]
        taken.add(uid)
        logo = media_links.parse("image", item.logo) if item.logo else {"link": "", "file_id": ""}
        use_cases.append(
            {
                "id": uid,
                "client": item.client,
                "sector": item.sector,
                "title": item.title,
                "text": item.text,
                "logo": logo["link"],
                "logo_file_id": logo["file_id"],
            }
        )
    related = list(dict.fromkeys(i for i in body.related if i != own_id))
    if related:
        known = set(session.exec(select(CatalogProduct.id).where(CatalogProduct.id.in_(related))).all())
        related = [i for i in related if i in known]
    return {
        "name": body.name,
        "kind": body.kind,
        "category_id": body.category_id or None,
        "eyebrow": body.eyebrow,
        "tagline": body.tagline,
        "overview": body.overview,
        "highlights": body.highlights,
        "patent": body.patent,
        "warranty": body.warranty,
        "tags": body.tags,
        "attributes": spec_rules.normalize(body.attributes, session.exec(select(CatalogSpec)).all()),
        "models": models,
        "media": media,
        "use_cases": use_cases,
        "fit": body.fit.stored() if body.fit else {},
        "related": related,
        "status": body.status,
    }


def related_of(session: Session, product: CatalogProduct) -> list[CatalogProduct]:
    if not product.related:
        return []
    by_id = {p.id: p for p in session.exec(select(CatalogProduct).where(CatalogProduct.id.in_(product.related))).all()}
    return [by_id[i] for i in product.related if i in by_id]


@router.post("/products", status_code=201)
async def create_product(body: ProductIn, request: Request, manager: Manager, session: SessionDep):
    if len(session.exec(select(CatalogProduct.id)).all()) >= MAX_PRODUCTS:
        raise ServiceError(409, f"The catalog keeps {MAX_PRODUCTS} products at most.")
    product = CatalogProduct(slug=unique_slug(session, body.name), updated_by=manager.name, **build_fields(session, body))
    session.add(product)
    session.commit()
    touch_allowed()
    await warm(request, manager, product)
    return detail(product, related_of(session, product))


@router.put("/products/{product_id}")
async def update_product(product_id: str, body: ProductIn, request: Request, manager: Manager, session: SessionDep):
    product = session.get(CatalogProduct, product_id)
    if not product:
        raise ServiceError(404, "This product does not exist.")
    for key, value in build_fields(session, body, product.id).items():
        setattr(product, key, value)
    product.updated_at, product.updated_by = time.time(), manager.name
    session.add(product)
    session.commit()
    touch_allowed()
    await warm(request, manager, product)
    return detail(product, related_of(session, product))


class StatusIn(BaseModel):
    status: Literal["draft", "published"]


@router.put("/products/{product_id}/status")
def set_status(product_id: str, body: StatusIn, manager: Manager, session: SessionDep):
    """Publish a product or take it back to a draft, from the list."""
    product = session.get(CatalogProduct, product_id)
    if not product:
        raise ServiceError(404, "This product does not exist.")
    product.status, product.updated_at, product.updated_by = body.status, time.time(), manager.name
    session.add(product)
    session.commit()
    touch_allowed()
    return card(product)


STARTER_PRODUCT_TYPE = {"pallet": "Pallet", "case": "Case / carton", "each": "Unit"}
STARTER_AUTOMATION = ["Manual", "Mechanized", "Automated"]


def starter_attributes(item: dict) -> list[dict]:
    """What the qualifier already says of a technology, as specifications the shop can filter on: the kind of load
    (the layer), the level of automation and, when it has one, the height it stores up to."""
    found = [
        {"label": "Product type", "value": STARTER_PRODUCT_TYPE.get(item.get("layer"), ""), "unit": ""},
        {"label": "Automation level", "value": STARTER_AUTOMATION[min(int(item.get("level", 0)), 2)], "unit": ""},
    ]
    if item.get("max_height"):
        # The qualifier gives metres; the shop shows feet.
        found.append({"label": "Max storage height", "value": f"{round(item['max_height'] * 3.28084):g}", "unit": "ft"})
    return [a for a in found if a["value"]] + examples.racking_attributes(item["name"])


@router.post("/fit/starter", status_code=201)
def load_starter_templates(manager: Manager, session: SessionDep):
    """Add the 23 technologies of the client's Storage Solution Qualifier as draft templates, with their rules. The
    manual and mechanised ones go to "Storage Systems", the fully automated ones to "Automated Solutions"; the layer
    (pallet storage, case / tote picking, each picking) is the label on the card. One that exists already (same
    name) is left alone: it is safe to run again."""
    existing = {p.name.casefold(): p for p in session.exec(select(CatalogProduct)).all()}
    names = set(existing)
    created, skipped = [], []
    for item in fit_rules.starter():
        if item["name"].casefold() in names:
            # A template loaded before the specifications existed gets them (nothing a manager typed is replaced).
            old = existing[item["name"].casefold()]
            if not old.attributes and old.fit:
                old.attributes = starter_attributes(item)
                session.add(old)
            # A template still in one of the three layer categories of the first load moves to the client's families.
            current = session.get(CatalogCategory, old.category_id) if old.category_id else None
            if old.fit and current and current.name in OLD_STARTER_CATEGORIES:
                family = STARTER_FAMILIES[item["level"] >= 2]
                target = session.exec(select(CatalogCategory).where(CatalogCategory.name == family)).first()
                if not target:
                    target = CatalogCategory(name=family, position=len(session.exec(select(CatalogCategory.id)).all()))
                    session.add(target)
                    session.flush()
                old.category_id = target.id
                session.add(old)
            skipped.append(item["name"])
            continue
        if len(names) + len(created) >= MAX_PRODUCTS:
            raise ServiceError(409, f"The catalog keeps {MAX_PRODUCTS} products at most.")
        family = STARTER_FAMILIES[item["level"] >= 2]
        category = session.exec(select(CatalogCategory).where(CatalogCategory.name == family)).first()
        if not category:
            category = CatalogCategory(name=family, position=len(session.exec(select(CatalogCategory.id)).all()))
            session.add(category)
            session.flush()
        session.add(
            CatalogProduct(
                slug=unique_slug(session, item["name"]),
                name=item["name"],
                kind="product",
                category_id=category.id,
                eyebrow=item["layer_name"],
                tagline=item["blurb"],
                tags=["template"],
                attributes=starter_attributes(item),
                fit=fit_rules.starter_fit(item),
                status="draft",
                updated_by=manager.name,
            )
        )
        session.flush()
        created.append(item["name"])
    session.commit()
    return {"created": created, "skipped": skipped}


@router.put("/products/{product_id}/specs")
def set_specs(product_id: str, body: AttributesIn, manager: Manager, session: SessionDep):
    """Only the specifications of a product, from the specs matrix."""
    product = session.get(CatalogProduct, product_id)
    if not product:
        raise ServiceError(404, "This product does not exist.")
    product.attributes = spec_rules.normalize(body.attributes, session.exec(select(CatalogSpec)).all())
    product.updated_at, product.updated_by = time.time(), manager.name
    session.add(product)
    session.commit()
    return card(product)


class DeleteManyIn(BaseModel):
    ids: list[str]


@router.post("/products/delete")
def delete_products(body: DeleteManyIn, manager: Manager, session: SessionDep):
    """Delete several products at once (the selection of the Catalog list). One that does not exist any more is skipped."""
    ids = {i for i in body.ids if isinstance(i, str) and i}
    if not ids or len(ids) > 500:
        raise ServiceError(422, "Choose between 1 and 500 products.")
    found = session.exec(select(CatalogProduct).where(CatalogProduct.id.in_(ids))).all()
    gone = {p.id for p in found}
    if gone:
        session.exec(delete(CatalogSelection).where(CatalogSelection.product_id.in_(gone)))
        for other in session.exec(select(CatalogProduct)).all():
            if other.id not in gone and any(i in gone for i in other.related):
                other.related = [i for i in other.related if i not in gone]
                session.add(other)
        for product in found:
            session.delete(product)
        session.commit()
        touch_allowed()
    return {"deleted": len(gone)}


@router.delete("/products/{product_id}", status_code=204)
def delete_product(product_id: str, manager: Manager, session: SessionDep):
    product = session.get(CatalogProduct, product_id)
    if not product:
        raise ServiceError(404, "This product does not exist.")
    session.exec(delete(CatalogSelection).where(CatalogSelection.product_id == product_id))
    for other in session.exec(select(CatalogProduct)).all():
        if product_id in other.related:
            other.related = [i for i in other.related if i != product_id]
            session.add(other)
    session.delete(product)
    session.commit()
    touch_allowed()


# --- Categories (managers) ---------------------------------------------------


def category_view(category: CatalogCategory) -> dict:
    return {"id": category.id, "name": category.name, "position": category.position}


@router.post("/categories", status_code=201)
def create_category(body: CategoryIn, manager: Manager, session: SessionDep):
    if len(session.exec(select(CatalogCategory.id)).all()) >= MAX_CATEGORIES:
        raise ServiceError(409, f"The catalog keeps {MAX_CATEGORIES} categories at most.")
    if session.exec(select(CatalogCategory).where(CatalogCategory.name == body.name)).first():
        raise ServiceError(409, "A category has this name already.")
    category = CatalogCategory(**body.model_dump())
    session.add(category)
    session.commit()
    return category_view(category)


@router.put("/categories/{category_id}")
def update_category(category_id: str, body: CategoryIn, manager: Manager, session: SessionDep):
    category = session.get(CatalogCategory, category_id)
    if not category:
        raise ServiceError(404, "This category does not exist.")
    other = session.exec(select(CatalogCategory).where(CatalogCategory.name == body.name)).first()
    if other and other.id != category.id:
        raise ServiceError(409, "A category has this name already.")
    category.name, category.position = body.name, body.position
    session.add(category)
    session.commit()
    return category_view(category)


@router.delete("/categories/{category_id}", status_code=204)
def delete_category(category_id: str, manager: Manager, session: SessionDep):
    category = session.get(CatalogCategory, category_id)
    if not category:
        raise ServiceError(404, "This category does not exist.")
    for product in session.exec(select(CatalogProduct).where(CatalogProduct.category_id == category_id)).all():
        product.category_id = None  # the products stay, without a family
        session.add(product)
    session.delete(category)
    session.commit()


# --- Specs matrix (managers) -------------------------------------------------


def spec_name_taken(session: Session, name: str, own_id: str = "") -> bool:
    return any(s.id != own_id and s.name.casefold() == name.casefold() for s in session.exec(select(CatalogSpec)).all())


@router.post("/specs", status_code=201)
def create_spec(body: SpecIn, manager: Manager, session: SessionDep):
    if len(session.exec(select(CatalogSpec.id)).all()) >= MAX_SPECS:
        raise ServiceError(409, f"The matrix keeps {MAX_SPECS} specifications at most.")
    if spec_name_taken(session, body.name):
        raise ServiceError(409, "A specification has this name already.")
    spec = CatalogSpec(**body.model_dump())
    session.add(spec)
    session.commit()
    return spec_view(spec)


@router.put("/specs/{spec_id}")
def update_spec(spec_id: str, body: SpecIn, manager: Manager, session: SessionDep):
    """Change a specification. A new name is given to the values the products already have."""
    spec = session.get(CatalogSpec, spec_id)
    if not spec:
        raise ServiceError(404, "This specification does not exist.")
    if spec_name_taken(session, body.name, spec.id):
        raise ServiceError(409, "A specification has this name already.")
    old = spec.name
    for key, value in body.model_dump().items():
        setattr(spec, key, value)
    session.add(spec)
    if old != spec.name:
        for product in session.exec(select(CatalogProduct)).all():
            if any(a["label"].casefold() == old.casefold() for a in product.attributes):
                product.attributes = [
                    {**a, "label": spec.name} if a["label"].casefold() == old.casefold() else a for a in product.attributes
                ]
                session.add(product)
    session.commit()
    return spec_view(spec)


@router.delete("/specs/{spec_id}", status_code=204)
def delete_spec(spec_id: str, manager: Manager, session: SessionDep):
    """Take a specification out of the matrix. The products keep their values, as free specifications."""
    spec = session.get(CatalogSpec, spec_id)
    if not spec:
        raise ServiceError(404, "This specification does not exist.")
    session.delete(spec)
    session.commit()


# --- Selection: what a user picked to quote ----------------------------------


def selection_view(item: CatalogSelection, products: dict, projects: dict) -> dict:
    product = products.get(item.product_id)
    return {
        "id": item.id,
        "product": {"id": product.id, "slug": product.slug, "name": product.name, "cover": cover_of(product)}
        if product
        else None,
        "model": item.model,
        "quantity": item.quantity,
        "note": item.note,
        "project": {"id": item.project_id, "name": projects[item.project_id].name}
        if item.project_id and item.project_id in projects
        else None,
        "created_at": item.created_at,
    }


def own_selection(session: Session, user: UserRead) -> list[dict]:
    items = session.exec(
        select(CatalogSelection).where(CatalogSelection.owner_id == user.id).order_by(CatalogSelection.created_at)
    ).all()
    products = {
        p.id: p
        for p in session.exec(select(CatalogProduct).where(CatalogProduct.id.in_({i.product_id for i in items}))).all()
    }
    projects = {
        p.id: p
        for p in session.exec(select(Project).where(Project.id.in_({i.project_id for i in items if i.project_id}))).all()
    }
    return [selection_view(i, products, projects) for i in items]


@router.get("/selection")
def read_selection(user: UserDep, session: SessionDep, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return own_selection(session, user)


@router.post("/selection", status_code=201)
def add_to_selection(body: SelectionIn, user: UserDep, session: SessionDep):
    product = session.get(CatalogProduct, body.product_id)
    if not product or (product.status != "published" and not can_manage(user)):
        raise ServiceError(404, "This product does not exist.")
    session.info["principal"] = user
    if body.project_id:
        require_project(session, body.project_id)  # a project of the user, or one shared with them
    names = [m["name"] for m in product.models]
    if names and body.model not in names:
        raise ServiceError(422, "Choose one of the models of this product.")
    if not names and body.model:
        raise ServiceError(422, "This product has no models.")
    mine = session.exec(select(CatalogSelection).where(CatalogSelection.owner_id == user.id)).all()
    same = next(
        (i for i in mine if i.product_id == product.id and i.project_id == body.project_id and i.model == body.model),
        None,
    )
    if same:
        same.quantity = min(100_000, same.quantity + body.quantity)
        same.note = body.note or same.note
        session.add(same)
    else:
        if len(mine) >= MAX_SELECTION:
            raise ServiceError(409, f"Your selection keeps {MAX_SELECTION} lines at most: remove some first.")
        session.add(
            CatalogSelection(
                owner_id=user.id,
                project_id=body.project_id,
                product_id=product.id,
                model=body.model,
                quantity=body.quantity,
                note=body.note,
            )
        )
    session.commit()
    return own_selection(session, user)


def own_line(session: Session, line_id: str, user: UserRead) -> CatalogSelection:
    item = session.get(CatalogSelection, line_id)
    if not item or item.owner_id != user.id:
        raise ServiceError(404, "This line is not in your selection.")
    return item


@router.put("/selection/{line_id}")
def update_selection(line_id: str, body: SelectionUpdate, user: UserDep, session: SessionDep):
    item = own_line(session, line_id, user)
    item.model, item.quantity, item.note = body.model, body.quantity, body.note
    session.add(item)
    session.commit()
    return own_selection(session, user)


@router.delete("/selection/{line_id}")
def remove_from_selection(line_id: str, user: UserDep, session: SessionDep):
    session.delete(own_line(session, line_id, user))
    session.commit()
    return own_selection(session, user)
