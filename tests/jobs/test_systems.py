def test_systems_are_added_changed_and_deleted(admin, new_job):
    url = f"/api/jobs/{new_job()['id']}/systems"
    system = admin.post(url, json={"name": " Racking ", "quantity": "120 bays"}).json()[0]
    assert system["name"] == "Racking"
    changed = admin.put(f"{url}/{system['id']}", json={"name": "Selective racking"}).json()
    assert changed == [{"id": system["id"], "name": "Selective racking", "quantity": "", "detail": ""}]
    assert admin.delete(f"{url}/{system['id']}").json() == []
    assert admin.delete(f"{url}/{system['id']}").status_code == 404
