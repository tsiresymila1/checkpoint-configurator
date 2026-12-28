"""The QR codes placed on a site."""


def test_a_scan_opens_the_project_only_for_who_can_open_it(admin, sign_in, new_job):
    job = new_job()
    url = f"/api/jobs/{job['id']}/labels"
    label = admin.post(url, json={"place": "Aisle 4", "tab": "instructions"}).json()[0]
    scan = f"/api/scans/{label['id']}"
    user_id, partner = sign_in("subcontractor")
    assert partner.post(scan).status_code == 404
    admin.put(f"/api/accounts/{user_id}", json={"name": "Sam", "role": "subcontractor", "job_ids": [job["id"]]})
    assert partner.post(scan).json() == {"job_id": job["id"], "tab": "instructions"}
    assert admin.post(scan).status_code == 200  # a try of the team is not counted
    assert admin.get(f"/api/jobs/{job['id']}").json()["labels"][0]["scans"] == 1
    assert "Scanned the QR code Aisle 4" in [row["what"] for row in admin.get("/api/activity").json()["items"]]


def test_a_label_is_changed_and_deleted(admin, new_job):
    url = f"/api/jobs/{new_job()['id']}/labels"
    label = admin.post(url, json={"place": "Aisle 4"}).json()[0]
    changed = admin.put(f"{url}/{label['id']}", json={"place": "Aisle 5", "tab": "videos"}).json()
    assert changed == [label | {"place": "Aisle 5", "tab": "videos"}]  # the printed code stays the same
    assert admin.delete(f"{url}/{label['id']}").json() == []
    assert admin.post(f"/api/scans/{label['id']}").status_code == 404
