"""Solution Browser: the catalog everybody reads, the managers who edit it, the WorkDrive links of its media and
the selection a user builds to quote."""

import pytest
from test_auth import ADMIN, MEMBER, setup
from test_auth import workspace as workspace  # noqa: PLC0414

from backend.core.errors import ServiceError
from backend.features.catalog import media
from backend.features.catalog import router as catalog_router
from backend.features.projects import images

FILE_A = "tv77le4bb061141ee472b81ebabb848abd60b"
FILE_B = "bxn4w6fdf665a44724232bc3ecf11e70cf185"
PRODUCT = {
    "name": "  Rack   Protector ",
    "kind": "product",
    "eyebrow": "Rack Protection",
    "tagline": "Stops forklift impacts.",
    "overview": "First paragraph.\nSecond paragraph.  ",
    "highlights": ["Controlled deformation", " ", "Controlled deformation", "No loss of space"],
    "patent": "Patented USD No. 942,051",
    "warranty": "24-Month Reliability Promise",
    "tags": ["forklift", "rubber"],
    "attributes": [
        {"label": "Weight", "value": "5.3", "unit": "lb"},
        {"label": "Material", "value": "NR rubber"},
    ],
    "models": [{"name": "PR80", "summary": "80 mm"}, {"name": "PR100"}],
    "media": [
        {"kind": "image", "title": "Front", "link": f"https://workdrive.zoho.com/file/{FILE_A}"},
        {"kind": "video", "title": "Demo", "link": "https://youtu.be/dQw4w9WgXcQ"},
        {"kind": "document", "title": "Product sheet", "link": f"https://workdrive.zoho.com/file/{FILE_B}"},
    ],
    "status": "published",
}


def sign_in(client, account):
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"email": account["email"], "password": account["password"]}).status_code == 200


def member(client, tools):
    assert client.post("/api/users", json={**MEMBER, "tools": tools}).status_code == 200
    sign_in(client, MEMBER)


def test_a_link_says_where_a_media_is():
    ok = media.parse("image", f"https://workdrive.zoho.com/file/{FILE_A}?x=1")
    assert ok == {"link": f"https://workdrive.zoho.com/file/{FILE_A}", "source": "workdrive", "file_id": FILE_A, "embed": ""}
    assert media.parse("video", "https://www.youtube.com/watch?v=dQw4w9WgXcQ")["embed"].endswith("/embed/dQw4w9WgXcQ")
    assert media.parse("video", "https://youtu.be/dQw4w9WgXcQ")["source"] == "youtube"
    assert media.parse("video", "https://vimeo.com/76979871")["embed"] == "https://player.vimeo.com/video/76979871"
    assert media.parse("video", "https://example.com/film.mp4")["source"] == "url"
    assert media.parse("document", "https://workdrive.zoho.com/file/" + FILE_B)["source"] == "workdrive"
    assert media.folder_id("https://workdrive.zoho.com/folder/" + FILE_A) == FILE_A
    for kind, link in (
        ("image", "https://example.com/photo.jpg"),  # an image must be in WorkDrive
        ("image", "https://workdrive.zoho.com/folder/" + FILE_A),
        ("image", "http://workdrive.zoho.com/file/" + FILE_A),
        ("video", "https://www.youtube.com/watch?v="),
        ("video", "https://vimeo.com/channels/staff"),
        ("document", "javascript:alert(1)"),
        ("audio", "https://example.com/x"),
    ):
        with pytest.raises(ServiceError):
            media.parse(kind, link)
    with pytest.raises(ServiceError):
        media.folder_id("https://example.com/folder/" + FILE_A)


def test_the_catalog_is_read_by_everybody_and_managed_by_those_who_may(workspace):
    _, client = workspace
    setup(client)
    category = client.post("/api/catalog/categories", json={"name": " Protectors "}).json()
    assert category["name"] == "Protectors"
    assert client.post("/api/catalog/categories", json={"name": "Protectors"}).status_code == 409
    saved = client.post("/api/catalog/products", json={**PRODUCT, "category_id": category["id"]})
    assert saved.status_code == 201
    saved = saved.json()
    assert saved["slug"] == "rack-protector" and saved["name"] == "Rack Protector"
    assert saved["highlights"] == ["Controlled deformation", "No loss of space"]
    assert saved["overview"] == "First paragraph.\nSecond paragraph."
    assert saved["cover"] == FILE_A and saved["models"][0]["id"] and saved["media"][1]["embed"]
    draft = client.post("/api/catalog/products", json={**PRODUCT, "name": "Secret", "status": "draft"}).json()
    # The same name gets another address.
    twin = client.post("/api/catalog/products", json={**PRODUCT, "name": "Rack Protector"}).json()
    assert twin["slug"] == "rack-protector-2"

    assert client.put(f"/api/catalog/products/{draft['id']}/status", json={"status": "published"}).json()["status"] == "published"
    assert client.put(f"/api/catalog/products/{draft['id']}/status", json={"status": "draft"}).json()["status"] == "draft"
    assert client.put(f"/api/catalog/products/{draft['id']}/status", json={"status": "sold"}).status_code == 422
    # A member who manages nothing sees the published products only and cannot change anything.
    member(client, ["chat"])
    shop = client.get("/api/catalog").json()
    assert shop["can_manage"] is False
    assert sorted(p["slug"] for p in shop["products"]) == ["rack-protector", "rack-protector-2"]
    # The families of the client's plan are there from the start (the migration adds them), the new one with them.
    families = [c["name"] for c in shop["categories"]]
    assert {"Storage Systems", "Safety Solutions", "Shelving and Mezzanine", "Automated Solutions", "Protectors",
            "Conveyor and Sortation Solutions", "Packaging and Palletizing Systems", "Material Handling Equipment",
            "Automation – Vehicles and Robots"} == set(families)
    assert [c["count"] for c in shop["categories"] if c["id"] == category["id"]] == [1]
    assert client.get("/api/catalog?drafts=true").json()["products"] == shop["products"]
    assert client.get("/api/catalog/products/secret").status_code == 404
    assert client.get("/api/catalog/products/rack-protector").json()["media"][0]["file_id"] == FILE_A
    for call in (
        client.post("/api/catalog/products", json=PRODUCT),
        client.put(f"/api/catalog/products/{saved['id']}", json=PRODUCT),
        client.delete(f"/api/catalog/products/{saved['id']}"),
        client.post("/api/catalog/categories", json={"name": "X"}),
        client.put(f"/api/catalog/products/{saved['id']}/status", json={"status": "draft"}),
        client.post("/api/catalog/workdrive/folder", json={"link": "https://workdrive.zoho.com/folder/" + FILE_A}),
    ):
        assert call.status_code == 403

    # With the "catalog" right the same member manages, and sees the drafts.
    sign_in(client, ADMIN)
    users = client.get("/api/users").json()
    me = next(u for u in users if u["email"] == MEMBER["email"])
    assert client.patch(
        f"/api/users/{me['id']}",
        json={"name": "Member", "role": "member", "is_active": True, "tools": ["catalog"]},
    ).status_code == 200
    sign_in(client, MEMBER)
    manage = client.get("/api/catalog?drafts=true").json()
    assert manage["can_manage"] and {p["slug"] for p in manage["products"]} == {"rack-protector", "rack-protector-2", "secret"}
    assert client.get(f"/api/catalog/products/{draft['slug']}").status_code == 200
    changed = client.put(f"/api/catalog/products/{saved['id']}", json={**PRODUCT, "tagline": "New", "category_id": None})
    assert changed.status_code == 200 and changed.json()["tagline"] == "New" and changed.json()["category_id"] is None


def test_a_product_keeps_only_real_references_and_bad_ones_are_refused(workspace):
    _, client = workspace
    setup(client)
    first = client.post("/api/catalog/products", json=PRODUCT).json()
    image = first["media"][0]["id"]
    second = client.post(
        "/api/catalog/products",
        json={
            **PRODUCT,
            "name": "Bollard",
            "models": [
                {"id": "keepme1", "name": "BOL1", "image": image},
                {"name": "BOL3", "image": "not-an-image-of-this-product"},
            ],
            "related": [first["id"], "no-such-product", first["id"]],
        },
    ).json()
    assert second["related"] == [first["id"]]
    assert [m["image"] for m in second["models"]] == ["", ""]  # `image` ids are those of the product's own images
    again = client.put(
        f"/api/catalog/products/{second['id']}",
        json={**PRODUCT, "name": "Bollard", "media": [{"id": "pic12345", **PRODUCT["media"][0]}], "models": [{"name": "BOL1", "image": "pic12345"}]},
    ).json()
    assert again["models"][0]["image"] == "pic12345" and again["media"][0]["id"] == "pic12345"
    assert client.get("/api/catalog/products/bollard").json()["related_cards"] == []
    detail = client.put(f"/api/catalog/products/{second['id']}", json={**PRODUCT, "name": "Bollard", "related": [first["id"]]}).json()
    assert [c["slug"] for c in detail["related_cards"]] == ["rack-protector"]
    for bad in (
        {**PRODUCT, "name": "  "},
        {**PRODUCT, "kind": "gadget"},
        {**PRODUCT, "category_id": "missing"},
        {**PRODUCT, "media": [{"kind": "image", "link": "https://example.com/p.jpg"}]},
        {**PRODUCT, "media": [{"kind": "video", "link": "http://youtu.be/dQw4w9WgXcQ"}]},
        {**PRODUCT, "attributes": [{"label": "", "value": "x"}]},
        {**PRODUCT, "tags": [str(i) for i in range(13)]},
    ):
        assert client.post("/api/catalog/products", json=bad).status_code == 422
    # Deleting a product takes it out of the products that pointed to it.
    assert client.delete(f"/api/catalog/products/{first['id']}").status_code == 204
    assert client.get("/api/catalog/products/bollard").json()["related"] == []
    assert client.get("/api/catalog/products/rack-protector").status_code == 404
    cat = client.post("/api/catalog/categories", json={"name": "Temp"}).json()
    kept = client.post("/api/catalog/products", json={**PRODUCT, "name": "Kept", "category_id": cat["id"]}).json()
    assert client.delete(f"/api/catalog/categories/{cat['id']}").status_code == 204
    assert client.get("/api/catalog/products/kept").json()["category_id"] is None and kept["id"]


class Reader:
    """Stands for the Zoho reader: the images are not really read in these tests."""


def test_only_the_images_of_the_catalog_are_served_and_read_in_the_background(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    client.post("/api/catalog/products", json=PRODUCT)
    client.post("/api/catalog/products", json={**PRODUCT, "name": "Hidden", "status": "draft", "media": [
        {"kind": "image", "link": f"https://workdrive.zoho.com/file/{FILE_B}"}]})
    started = []

    async def load(gateway, user_id, fresh=False):
        return Reader()

    def start(reader, directory, file_id):
        started.append(file_id)
        return "pending"

    monkeypatch.setattr(catalog_router.ZohoReader, "load", load)
    monkeypatch.setattr(images, "start", start)
    asked = client.get(f"/api/catalog/media/{FILE_A}?size=thumb")
    assert asked.status_code == 202 and asked.json() == {"status": "pending"}
    assert FILE_A in started
    # A kept image is served as it is, with a day of private cache.
    folder = app.state.settings.data_dir / "catalog-images"
    folder.mkdir(parents=True)
    (folder / f"{FILE_A}-thumb.jpg").write_bytes(b"\xff\xd8jpeg")
    served = client.get(f"/api/catalog/media/{FILE_A}?size=thumb")
    assert served.status_code == 200 and served.content == b"\xff\xd8jpeg"
    assert served.headers["content-type"] == "image/jpeg" and "max-age=86400" in served.headers["cache-control"]
    # Other WorkDrive files, bad sizes and the images of a draft are not served to a reader.
    assert client.get("/api/catalog/media/" + "a" * 30).status_code == 404
    assert client.get(f"/api/catalog/media/{FILE_A}?size=huge").status_code == 422
    assert client.get(f"/api/catalog/media/{FILE_B}").status_code == 202  # the administrator sees drafts
    member(client, ["chat"])
    assert client.get(f"/api/catalog/media/{FILE_B}").status_code == 404
    assert client.get(f"/api/catalog/media/{FILE_A}?size=thumb").status_code == 200


def test_the_selection_is_private_and_goes_to_a_project_the_user_can_reach(workspace):
    _, client = workspace
    setup(client)
    product = client.post("/api/catalog/products", json=PRODUCT).json()
    plain = client.post("/api/catalog/products", json={**PRODUCT, "name": "Plain", "models": []}).json()
    draft = client.post("/api/catalog/products", json={**PRODUCT, "name": "Draft", "status": "draft"}).json()
    project = client.post("/api/projects").json()["id"]
    added = client.post("/api/catalog/selection", json={"product_id": product["id"], "model": "PR80", "quantity": 2, "project_id": project})
    assert added.status_code == 201
    line = added.json()[0]
    assert line["product"]["slug"] == "rack-protector" and line["model"] == "PR80" and line["project"]["id"] == project
    # The same product and model in the same place adds up.
    again = client.post("/api/catalog/selection", json={"product_id": product["id"], "model": "PR80", "quantity": 3, "project_id": project}).json()
    assert len(again) == 1 and again[0]["quantity"] == 5
    client.post("/api/catalog/selection", json={"product_id": product["id"], "model": "PR100"})
    client.post("/api/catalog/selection", json={"product_id": plain["id"]})
    assert len(client.get("/api/catalog/selection").json()) == 3
    for bad in (
        {"product_id": product["id"], "model": "PR999"},  # not a model of the product
        {"product_id": product["id"]},  # a product with models needs one
        {"product_id": plain["id"], "model": "PR80"},
        {"product_id": product["id"], "model": "PR80", "quantity": 0},
        {"product_id": "missing"},
    ):
        assert client.post("/api/catalog/selection", json=bad).status_code in (404, 422)
    updated = client.put(f"/api/catalog/selection/{line['id']}", json={"model": "PR100", "quantity": 7, "note": "for dock 4"}).json()
    assert next(i for i in updated if i["id"] == line["id"])["note"] == "for dock 4"

    # Another user sees nothing of it, cannot use the project, and cannot touch the lines.
    member(client, ["chat"])
    assert client.get("/api/catalog/selection").json() == []
    assert client.post("/api/catalog/selection", json={"product_id": product["id"], "model": "PR80", "project_id": project}).status_code == 404
    assert client.post("/api/catalog/selection", json={"product_id": draft["id"]}).status_code == 404
    assert client.put(f"/api/catalog/selection/{line['id']}", json={"quantity": 1}).status_code == 404
    assert client.delete(f"/api/catalog/selection/{line['id']}").status_code == 404

    # Deleting the project takes its lines with it; a line is removed by its owner.
    sign_in(client, ADMIN)
    assert client.delete(f"/api/projects/{project}").status_code == 204
    left = client.get("/api/catalog/selection").json()
    assert all(i["project"] is None for i in left) and len(left) == 2
    assert len(client.delete(f"/api/catalog/selection/{left[0]['id']}").json()) == 1
    # Deleting a product takes it out of the selections.
    assert client.delete(f"/api/catalog/products/{plain['id']}").status_code == 204
    assert client.get("/api/catalog/selection").json() == []


def test_the_specs_matrix_names_what_a_product_may_say(workspace):
    _, client = workspace
    setup(client)
    # The migration gives the matrix the one specification the plan names: the product type.
    kind = client.get("/api/catalog").json()["specs"][0]
    assert kind["name"] == "Product type" and kind["section"] == "product_type" and "Pallet" in kind["options"]
    assert client.put(f"/api/catalog/specs/{kind['id']}", json={**kind, "options": ["Pallet", "Case", "pallet", " "]}).json()["options"] == ["Pallet", "Case"]
    kind = client.get("/api/catalog").json()["specs"][0]
    weight = client.post("/api/catalog/specs", json={"name": "Weight", "section": "size", "kind": "number", "unit": "lb"}).json()
    assert client.post("/api/catalog/specs", json={"name": "weight", "kind": "text"}).status_code == 409
    for bad in (
        {"name": "Fit", "kind": "choice", "options": ["Only one"]},
        {"name": "Fit", "section": "colour"},
        {"name": " "},
    ):
        assert client.post("/api/catalog/specs", json=bad).status_code == 422

    # A product's values are brought back to the matrix: exact name, the unit of the spec, an option, a number.
    product = {
        **PRODUCT,
        "attributes": [
            {"label": "product TYPE", "value": "pallet"},
            {"label": "WEIGHT", "value": "6,000", "unit": "kg"},
            {"label": "Material", "value": "Steel"},
        ],
    }
    saved = client.post("/api/catalog/products", json=product)
    assert saved.status_code == 201
    assert saved.json()["attributes"] == [
        {"label": "Product type", "value": "Pallet", "unit": ""},
        {"label": "Weight", "value": "6,000", "unit": "lb"},
        {"label": "Material", "value": "Steel", "unit": ""},
    ]
    for bad, why in (
        ([{"label": "Product type", "value": "Truck"}], "must be one of"),
        ([{"label": "Weight", "value": "heavy"}], "must be a number"),
        ([{"label": "Weight", "value": "1"}, {"label": "weight", "value": "2"}], "listed twice"),
    ):
        refused = client.post("/api/catalog/products", json={**PRODUCT, "name": "Other", "attributes": bad})
        assert refused.status_code == 422 and why in refused.text

    # The matrix saves the specifications of one product on their own.
    matrix = client.put(
        f"/api/catalog/products/{saved.json()['id']}/specs",
        json={"attributes": [{"label": "Product type", "value": "Case"}]},
    )
    assert matrix.status_code == 200 and matrix.json()["attributes"] == [{"label": "Product type", "value": "Case", "unit": ""}]
    assert client.put("/api/catalog/products/missing/specs", json={"attributes": []}).status_code == 404

    # Renaming a spec renames the values of the products; deleting one leaves them as free specifications.
    renamed = client.put(f"/api/catalog/specs/{kind['id']}", json={**kind, "name": "Load type"})
    assert renamed.status_code == 200
    assert client.get("/api/catalog/products/rack-protector").json()["attributes"][0]["label"] == "Load type"
    assert client.delete(f"/api/catalog/specs/{weight['id']}").status_code == 204
    names = [s["name"] for s in client.get("/api/catalog").json()["specs"]]
    # The matrix starts with the specifications of the client's plan (the migration adds them); "Weight" is gone.
    assert names[0] == "Load type" and "Weight" not in names
    assert {"Load capacity", "Throughput", "Max storage height", "Aisle width", "Lift height", "Min aisle width", "Price"} <= set(names)
    assert client.delete(f"/api/catalog/specs/{weight['id']}").status_code == 404

    # Only the managers change the matrix.
    member(client, ["chat"])
    assert [s["name"] for s in client.get("/api/catalog").json()["specs"]] == names
    for call in (
        client.post("/api/catalog/specs", json={"name": "X"}),
        client.put(f"/api/catalog/specs/{kind['id']}", json={"name": "X"}),
        client.delete(f"/api/catalog/specs/{kind['id']}"),
        client.put(f"/api/catalog/products/{saved.json()['id']}/specs", json={"attributes": []}),
    ):
        assert call.status_code == 403


def test_a_product_tells_who_uses_it_and_links_its_3d_model(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    assert media.parse("model3d", "https://example.com/models/pr100.step")["source"] == "url"
    assert media.parse("model3d", f"https://workdrive.zoho.com/file/{FILE_B}")["file_id"] == FILE_B
    with pytest.raises(ServiceError):
        media.parse("model3d", "http://example.com/model.step")
    body = {
        **PRODUCT,
        "media": [*PRODUCT["media"], {"kind": "model3d", "title": "3D model", "link": "https://example.com/pr100.step"}],
        "use_cases": [
            {
                "client": "  Acme   Logistics ",
                "sector": "3PL",
                "title": "Dock protection",
                "text": "Line one.  \nLine two.",
                "logo": f"https://workdrive.zoho.com/file/{FILE_B}?x=1",
            },
            {"id": "keepme1", "client": "No logo Inc."},
        ],
    }
    saved = client.post("/api/catalog/products", json=body)
    assert saved.status_code == 201
    saved = saved.json()
    assert [m["kind"] for m in saved["media"]] == ["image", "video", "document", "model3d"]
    first, second = saved["use_cases"]
    assert first["client"] == "Acme Logistics" and first["text"] == "Line one.\nLine two." and first["id"]
    assert first["logo"] == f"https://workdrive.zoho.com/file/{FILE_B}" and first["logo_file_id"] == FILE_B
    assert second == {"id": "keepme1", "client": "No logo Inc.", "sector": "", "title": "", "text": "", "logo": "", "logo_file_id": ""}
    assert client.get("/api/catalog/products/rack-protector").json()["use_cases"][0]["client"] == "Acme Logistics"
    # A logo is an image of WorkDrive, a use case names its customer, and there are twelve at most.
    for bad in (
        [{"client": "X", "logo": "https://example.com/logo.png"}],
        [{"client": " "}],
        [{"client": str(i)} for i in range(13)],
    ):
        assert client.post("/api/catalog/products", json={**PRODUCT, "name": "Other", "use_cases": bad}).status_code == 422
    # The logo is served like a picture of the product, to those who may see the product.
    started = []

    async def load(gateway, user_id, fresh=False):
        return Reader()

    monkeypatch.setattr(catalog_router.ZohoReader, "load", load)
    monkeypatch.setattr(images, "start", lambda reader, directory, file_id: started.append(file_id) or "pending")
    assert client.get(f"/api/catalog/media/{FILE_B}").status_code == 202 and FILE_B in started
    client.put(f"/api/catalog/products/{saved['id']}/status", json={"status": "draft"})
    catalog_router.touch_allowed()
    member(client, ["chat"])
    assert client.get(f"/api/catalog/media/{FILE_B}").status_code == 404


def test_a_workdrive_3d_model_is_read_once_kept_and_served_only_when_the_catalog_shows_it(workspace, monkeypatch):
    app, client = workspace
    setup(client)
    model = {"kind": "model3d", "title": "3D", "link": f"https://workdrive.zoho.com/file/{FILE_A}"}
    client.post("/api/catalog/products", json={**PRODUCT, "media": [model]})
    client.post("/api/catalog/products", json={**PRODUCT, "name": "Hidden", "status": "draft", "media": [
        {**model, "link": f"https://workdrive.zoho.com/file/{FILE_B}"}]})
    reads = []

    class Fake:
        async def download(self, file_id, max_bytes):
            reads.append((file_id, max_bytes))
            return b"solid x\nendsolid x\n"

    async def load(gateway, user_id, fresh=False):
        return Fake()

    monkeypatch.setattr(catalog_router.ZohoReader, "load", load)
    first = client.get(f"/api/catalog/models/{FILE_A}")
    assert first.status_code == 200 and first.content == b"solid x\nendsolid x\n"
    assert first.headers["content-type"] == "application/octet-stream" and "max-age=86400" in first.headers["cache-control"]
    # Kept on disk: the second visit does not read WorkDrive again.
    assert client.get(f"/api/catalog/models/{FILE_A}").status_code == 200 and len(reads) == 1
    assert (app.state.settings.data_dir / "catalog-models" / f"{FILE_A}.bin").exists()
    # Files the catalog does not show, other kinds of file and the drafts of a reader are not served.
    assert client.get("/api/catalog/models/" + "a" * 30).status_code == 404
    assert client.get("/api/catalog/models/short").status_code == 422
    assert client.get(f"/api/catalog/models/{FILE_B}").status_code == 200  # the administrator sees drafts
    member(client, ["chat"])
    assert client.get(f"/api/catalog/models/{FILE_B}").status_code == 404
    assert client.get(f"/api/catalog/models/{FILE_A}").status_code == 200


def test_several_products_are_deleted_at_once_and_only_by_managers(workspace):
    _, client = workspace
    setup(client)
    ids = [client.post("/api/catalog/products", json={**PRODUCT, "name": f"Item {n}"}).json()["id"] for n in range(4)]
    keep = client.post("/api/catalog/products", json={**PRODUCT, "name": "Keeper", "related": [ids[0]]}).json()
    client.put(f"/api/catalog/products/{keep['id']}", json={**PRODUCT, "name": "Keeper", "related": [ids[0]]})
    assert client.post("/api/catalog/products/delete", json={"ids": []}).status_code == 422
    done = client.post("/api/catalog/products/delete", json={"ids": [*ids[:3], "missing"]})
    assert done.status_code == 200 and done.json() == {"deleted": 3}
    names = [p["name"] for p in client.get("/api/catalog?drafts=true").json()["products"]]
    assert sorted(names) == ["Item 3", "Keeper"]
    assert client.get("/api/catalog/products/keeper").json()["related"] == []
    assert client.post("/api/catalog/products/delete", json={"ids": ids[:3]}).json() == {"deleted": 0}
    member(client, ["chat"])
    assert client.post("/api/catalog/products/delete", json={"ids": [ids[3]]}).status_code == 403


def test_several_products_are_published_or_unpublished_at_once_and_only_by_managers(workspace):
    _, client = workspace
    setup(client)
    ids = [client.post("/api/catalog/products", json={**PRODUCT, "name": f"Batch {n}", "status": "draft"}).json()["id"] for n in range(3)]
    done = client.post("/api/catalog/products/status", json={"ids": [*ids, "missing"], "status": "published"})
    assert done.status_code == 200 and done.json() == {"changed": 3}
    assert client.post("/api/catalog/products/status", json={"ids": ids, "status": "published"}).json() == {"changed": 0}  # already
    shop = client.get("/api/catalog").json()["products"]
    assert {p["name"] for p in shop if p["name"].startswith("Batch")} == {"Batch 0", "Batch 1", "Batch 2"}
    assert client.post("/api/catalog/products/status", json={"ids": ids[:2], "status": "draft"}).json() == {"changed": 2}
    assert [p["name"] for p in client.get("/api/catalog").json()["products"] if p["name"].startswith("Batch")] == ["Batch 2"]
    assert client.post("/api/catalog/products/status", json={"ids": [], "status": "draft"}).status_code == 422
    assert client.post("/api/catalog/products/status", json={"ids": ids, "status": "sold"}).status_code == 422
    member(client, ["chat"])
    assert client.post("/api/catalog/products/status", json={"ids": ids, "status": "draft"}).status_code == 403
