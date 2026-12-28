def test_a_member_opens_a_job_once_added_and_no_more_once_removed(admin, sign_in, new_job):
    job = new_job()["id"]
    user_id, member = sign_in("member")
    person = {"id": user_id, "name": "member"}
    assert member.get(f"/api/jobs/{job}").status_code == 404
    assert admin.get(f"/api/jobs/{job}/team/choices").json() == [person]
    assert admin.put(f"/api/jobs/{job}/team/{user_id}").json() == [person]
    assert admin.put(f"/api/jobs/{job}/team/{user_id}").json() == [person]
    assert admin.get(f"/api/jobs/{job}/team/choices").json() == []
    assert member.get(f"/api/jobs/{job}").json()["team"] == [person]
    assert admin.delete(f"/api/jobs/{job}/team/{user_id}").json() == []
    assert member.get(f"/api/jobs/{job}").status_code == 404


def test_only_an_administrator_changes_the_team(admin, sign_in, new_job):
    job = new_job()["id"]
    user_id, member = sign_in("member")
    admin.put(f"/api/jobs/{job}/team/{user_id}")
    assert member.get(f"/api/jobs/{job}/team/choices").status_code == 403
    assert member.put(f"/api/jobs/{job}/team/{user_id}").status_code == 403


def test_a_client_account_is_never_in_the_team(admin, sign_in, new_job):
    job = new_job()["id"]
    user_id, _ = sign_in("client_admin")
    assert admin.get(f"/api/jobs/{job}/team/choices").json() == []
    assert admin.put(f"/api/jobs/{job}/team/{user_id}").status_code == 404
