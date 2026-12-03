import math

from sqlalchemy import delete
from sqlmodel import Session, select

from backend.core.errors import ServiceError
from backend.core.transactions import transactional
from backend.features.documents.models import Document
from backend.features.projects.models import Project, ProjectMember
from backend.features.projects.permissions import owner_required, require_project
from backend.features.projects.schemas import ProjectUpdate
from backend.features.users.models import User


def get_project(session: Session, project_id: str):
    project = require_project(session, project_id)
    docs = session.exec(select(Document).where(Document.project_id == project_id)).all()
    return {
        **project.model_dump(),
        "tool_settings": {
            key: value
            for key, value in project.tool_settings.items()
            if key != "warehouse_budget" or session.info["principal"].role == "admin"
        },
        "documents": [d.model_dump(exclude={"project_id", "extracted"}) for d in docs],
        "members": [
            {"id": u.id, "name": u.name, "email": u.email}
            for u in session.exec(
                select(User)
                .join(ProjectMember, ProjectMember.user_id == User.id)
                .where(ProjectMember.project_id == project_id)
            ).all()
        ],
    }


@transactional
def create_project(session: Session, name="Untitled project", zoho_link=None):
    project = Project(
        owner_id=session.info["principal"].id, name=name.strip(), zoho_link=zoho_link
    )
    session.add(project)
    session.flush()
    return get_project(session, project.id)


@transactional
def update_project(session: Session, project_id: str, payload: ProjectUpdate):
    project = require_project(session, project_id)
    if (
        payload.name != project.name
        and project.owner_id != session.info["principal"].id
    ):
        raise ServiceError(403, "Only the owner can rename this project.")
    if not payload.name.strip():
        raise ServiceError(422, "Project name must not be blank.")
    keys = [r.key for r in payload.requirements]
    if len(keys) != len(set(keys)):
        raise ServiceError(422, "Each requirement must have a unique key.")
    if any(
        r.value is not None and (not math.isfinite(r.value) or r.value <= 0)
        for r in payload.requirements
    ):
        raise ServiceError(422, "Requirement values must be positive finite numbers.")
    project.name, project.brief = payload.name.strip(), payload.brief
    project.requirements = [r.model_dump() for r in payload.requirements]
    session.add(project)
    session.flush()
    return get_project(session, project_id)


@transactional
@owner_required
def load_sample(session: Session, project_id: str):
    project = session.get(Project, project_id)
    values = [
        ("length", 48),
        ("width", 32),
        ("height", 9),
        ("target", 1500),
        ("aisle", 3.2),
        ("levels", 4),
    ]
    project.name = "North Logistics Hub"
    project.brief = "Design a pallet-racking layout for a 48 m long × 32 m wide warehouse with 9 m clear height. Target 1,500 pallet positions, 3.2 m aisles and 4 storage levels. Keep access clear at both ends. Confirm columns and doors before engineering review."
    project.requirements = [
        {
            "key": k,
            "value": v,
            "source": "Sample brief",
            "page": None,
            "evidence": f"Sample project assumption: {k} = {v}",
            "confirmed": False,
        }
        for k, v in values
    ]
    session.add(project)
    session.flush()
    return get_project(session, project_id)


def list_projects(session: Session):
    projects = session.exec(
        select(Project).where(
            (Project.owner_id == session.info["principal"].id)
            | Project.id.in_(
                select(ProjectMember.project_id).where(
                    ProjectMember.user_id == session.info["principal"].id
                )
            )
        )
    ).all()
    return [get_project(session, p.id) for p in projects]


@transactional(immediate=True)
def save_tool(session, project_id, tool, payload):
    project = require_project(session, project_id)
    if tool not in {
        "configurator",
        "pallet",
        "warehouse",
        "warehouse_budget",
        "system_configurator",
    }:
        raise ServiceError(404, "Tool not found.")
    if tool == "warehouse_budget" and session.info["principal"].role != "admin":
        raise ServiceError(403, "Internal budget requires administrator access.")
    validate_tool_settings(tool, payload.settings)
    if project.revision != payload.revision:
        raise ServiceError(
            409, "This project changed in another session. Reload it before saving."
        )
    project.tool_settings = {**project.tool_settings, tool: payload.settings}
    project.revision += 1
    session.add(project)
    session.flush()
    return get_project(session, project_id)


@transactional
@owner_required
def rename(session, project_id, payload):
    project = session.get(Project, project_id)
    project.name = payload.name
    session.add(project)
    session.flush()
    return get_project(session, project_id)


@transactional(immediate=True)
@owner_required
def share(session, project_id, payload):
    project = session.get(Project, project_id)
    user = session.exec(
        select(User).where(
            User.email == str(payload.email).lower(), User.is_active == True
        )
    ).first()
    if not user:
        raise ServiceError(
            404,
            "No active user has this email address. Ask an administrator to create their account.",
        )
    if user.id != project.owner_id and not session.get(
        ProjectMember, (project_id, user.id)
    ):
        session.add(ProjectMember(project_id=project_id, user_id=user.id))
        session.flush()
    return get_project(session, project_id)


@transactional
@owner_required
def unshare(session, project_id, user_id):
    member = session.get(ProjectMember, (project_id, user_id))
    if member:
        session.delete(member)
        session.flush()
    return get_project(session, project_id)


# The pallets of the SKU Wizard (see src/pallet-types.ts).
PALLET_TYPES = {
    "chep",
    "chep-plastic",
    "block",
    "block-54",
    "industrial",
    "european",
    "none",
    "custom",
}


def validate_system_configurator(settings):
    """The configuration the System Configurator sends back, with its summary and bill of materials."""
    import json

    if not isinstance(settings, dict):
        raise ServiceError(422, "Invalid system configuration.")
    if settings.get("version") == 2:
        items = settings.get("configs")
        if (
            set(settings) - {"version", "system", "units", "activeConfigId", "configs"}
            or not isinstance(items, list)
            or not 1 <= len(items) <= 20
            or not isinstance(settings.get("activeConfigId"), str)
        ):
            raise ServiceError(422, "Invalid system configuration.")
        ids = []
        for item in items:
            if (
                not isinstance(item, dict)
                or set(item) - {"id", "name", "config", "summary"}
                or not isinstance(item.get("id"), str)
                or not item["id"].strip()
                or not isinstance(item.get("name"), str)
                or not item["name"].strip()
                or (item.get("config") is not None and not isinstance(item.get("config"), dict))
                or not isinstance(item.get("summary", {}), dict)
            ):
                raise ServiceError(422, "Invalid racking configuration.")
            ids.append(item["id"])
        if len(set(ids)) != len(ids) or settings["activeConfigId"] not in ids:
            raise ServiceError(422, "Invalid active racking configuration.")
    elif not (
        set(settings) <= {"system", "version", "units", "config", "summary"}
        and settings.get("system") == "selective-racking"
        and settings.get("version") == 1
        and isinstance(settings.get("config"), dict)
        and isinstance(settings.get("summary", {}), dict)
    ):
        raise ServiceError(422, "Invalid system configuration.")
    if len(json.dumps(settings)) > 200_000:
        raise ServiceError(422, "The system configuration is too large.")


def validate_tool_settings(tool, settings):
    import json

    if tool != "system_configurator" and len(json.dumps(settings)) > 20000:
        raise ServiceError(422, "Tool settings are too large.")
    if tool == "pallet" and "version" in settings:
        items = settings.get("products")
        if (
            type(settings.get("version")) is not int
            or settings["version"] != 2
            or set(settings) != {"version", "products", "activeProductId"}
            or not isinstance(items, list)
            or not 1 <= len(items) <= 20
        ):
            raise ServiceError(422, "Invalid SKU product catalogue.")
        ids = []
        for item in items:
            if (
                not isinstance(item, dict)
                or set(item) - {"id", "name", "sku", "settings"}
                or any(
                    not isinstance(item.get(k), str)
                    or not item[k].strip()
                    or len(item[k]) > 80
                    for k in ("id", "name", "sku")
                )
            ):
                raise ServiceError(422, "Invalid SKU product.")
            ids.append(item["id"])
            if "settings" in item:
                if (
                    not isinstance(item["settings"], dict)
                    or "version" in item["settings"]
                    or "p" not in item["settings"]
                ):
                    raise ServiceError(422, "Invalid SKU configuration.")
                validate_tool_settings("pallet", item["settings"])
        if len(set(ids)) != len(ids) or settings.get("activeProductId") not in ids:
            raise ServiceError(422, "Invalid active or duplicate SKU product.")
        return
    if tool in {"warehouse", "warehouse_budget"}:
        from pydantic import ValidationError

        from backend.features.layout.study import WarehouseBudget, WarehouseStudy

        try:
            (WarehouseStudy if tool == "warehouse" else WarehouseBudget).model_validate(
                settings
            )
        except ValidationError as exc:
            raise ServiceError(
                422, "Invalid warehouse study: " + exc.errors()[0]["msg"]
            ) from exc
        return

    if tool == "system_configurator":
        validate_system_configurator(settings)
        return

    def number(value, low, high, integer=False):
        return (
            type(value) in (int, float)
            and math.isfinite(value)
            and low <= value <= high
            and (not integer or value == int(value))
        )

    if tool == "configurator":
        limits = {
            "length": (30, 220),
            "width": (30, 220),
            "height": (10, 45),
            "inbound": (20, 2000),
            "outbound": (20, 2000),
        }
        if any(
            key not in limits or not number(value, *limits[key])
            for key, value in settings.items()
        ):
            raise ServiceError(422, "Invalid warehouse parameters.")
    else:
        allowed = {
            "p",
            "packaging",
            "alignment",
            "quantityMode",
            "quantity",
            "overhang",
            "allowance",
            "selected",
            "units",
            "heightMode",
            "fullLoad",
            "palletType",
            "fullLoadBackup",
        }
        if set(settings) - allowed:
            raise ServiceError(422, "Unknown pallet parameter.")
        for key, values in {
            "packaging": {"box", "tote", "bag"},
            "alignment": {"parallel", "mirror-x", "mirror-y", "rotate"},
            "quantityMode": {"auto", "manual"},
            "heightMode": {"layers", "height"},
        }.items():
            if key in settings and (
                not isinstance(settings[key], str) or settings[key] not in values
            ):
                raise ServiceError(422, "Invalid pallet option.")
        for key, low, high, integer in [
            ("quantity", 1, 500, True),
            ("allowance", 0, 150, False),
            ("selected", 0, 100, True),
        ]:
            if key in settings and not number(settings[key], low, high, integer):
                raise ServiceError(422, "Invalid pallet quantity or allowance.")
        if "overhang" in settings and type(settings["overhang"]) is not bool:
            raise ServiceError(422, "Invalid overhang option.")
        if "fullLoad" in settings and type(settings["fullLoad"]) is not bool:
            raise ServiceError(422, "Invalid full load option.")
        if "palletType" in settings and settings["palletType"] not in PALLET_TYPES:
            raise ServiceError(422, "Invalid pallet type.")
        backup = settings.get("fullLoadBackup")
        if backup is not None and (
            not isinstance(backup, dict)
            or set(backup) != {"layers", "quantityMode", "quantity"}
            or not number(backup["layers"], 1, 100, True)
            or backup["quantityMode"] not in {"auto", "manual"}
            or not number(backup["quantity"], 1, 500, True)
        ):
            raise ServiceError(422, "Invalid full load backup.")
        if "units" in settings and (
            not isinstance(settings["units"], dict)
            or any(
                not isinstance(v, str) or v not in {"mm", "inch", "kg", "lbs"}
                for v in settings["units"].values()
            )
        ):
            raise ServiceError(422, "Invalid measurement units.")
        if "p" in settings:
            p = settings["p"]
            keys = {
                "length",
                "width",
                "height",
                "weight",
                "palletLength",
                "palletWidth",
                "palletHeight",
                "palletWeight",
                "maxHeight",
                "maxWeight",
                "layers",
            }
            if (
                not isinstance(p, dict)
                or set(p) != keys
                or any(not number(v, 0.01, 1e9) for v in p.values())
                or not number(p["layers"], 1, 100, True)
            ):
                raise ServiceError(422, "Invalid pallet dimensions.")


@transactional(immediate=True)
@owner_required
def delete_workspace(session, project_id):
    document_ids = session.exec(
        select(Document.id).where(Document.project_id == project_id)
    ).all()
    from backend.features.catalog.models import CatalogSelection
    from backend.features.data_analysis.models import AnalysisRun

    session.exec(delete(CatalogSelection).where(CatalogSelection.project_id == project_id))
    session.exec(delete(AnalysisRun).where(AnalysisRun.project_id == project_id))
    session.exec(delete(Document).where(Document.project_id == project_id))
    session.exec(delete(ProjectMember).where(ProjectMember.project_id == project_id))
    session.delete(session.get(Project, project_id))
    session.flush()
    return document_ids
