from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import WeeklyMetric
from app.tests.conftest import auth

CSV = (
    b"week_start,demographic_group,metric,count\n"
    b"2026-09-07,graduate,visits,22\n"
    b"2026-09-07,undergraduate,visits,48\n"
)


def upload(client: TestClient, username: str, office_id: int, content: bytes = CSV):
    return client.post(
        "/uploads",
        files={"file": ("metrics.csv", content, "text/csv")},
        data={"office_id": str(office_id)},
        auth=auth(username),
    )


# Managing departments


def test_admin_creates_renames_and_lists_departments(client: TestClient, make_user) -> None:
    make_user("admin1")
    make_user("viewer1", role="viewer")

    created = client.post("/offices", json={"name": "  Career Center  "}, auth=auth("admin1"))
    assert created.status_code == 201
    assert created.json()["name"] == "Career Center"  # surrounding spaces trimmed

    office_id = created.json()["id"]
    renamed = client.patch(
        f"/offices/{office_id}", json={"name": "Career Services"}, auth=auth("admin1")
    )
    assert renamed.json()["name"] == "Career Services"

    # Every signed-in role can list them, for filters and the upload form
    listed = client.get("/offices", auth=auth("viewer1"))
    assert listed.status_code == 200
    assert listed.json() == [{"id": office_id, "name": "Career Services"}]


def test_department_names_are_unique_and_not_blank(
    client: TestClient, make_user, make_office
) -> None:
    make_user("admin1")
    make_office("Retriever Essentials")

    # Blank first: the 409 rolls back the request's transaction, which in these tests
    # also rolls back the setup above
    blank = client.post("/offices", json={"name": "   "}, auth=auth("admin1"))
    duplicate = client.post("/offices", json={"name": "Retriever Essentials"}, auth=auth("admin1"))

    assert blank.status_code == 422
    assert duplicate.status_code == 409


def test_only_admins_change_departments(client: TestClient, make_user, make_office) -> None:
    office = make_office("Retriever Essentials")
    make_user("contrib", role="contributor", office_id=office.id)
    make_user("viewer1", role="viewer")

    for username in ("contrib", "viewer1"):
        assert client.post("/offices", json={"name": "X"}, auth=auth(username)).status_code == 403
        assert client.delete(f"/offices/{office.id}", auth=auth(username)).status_code == 403
    assert client.get("/offices").status_code == 401


def test_department_in_use_cannot_be_deleted(client: TestClient, make_user, make_office) -> None:
    make_user("admin1")
    with_data = make_office("Has Data")
    with_user = make_office("Has User")
    unused = make_office("Unused")
    make_user("contrib", role="contributor", office_id=with_user.id)
    upload(client, "admin1", with_data.id)

    assert client.delete(f"/offices/{with_data.id}", auth=auth("admin1")).status_code == 409
    assert client.delete(f"/offices/{with_user.id}", auth=auth("admin1")).status_code == 409
    assert client.delete(f"/offices/{unused.id}", auth=auth("admin1")).status_code == 204


# Uploads per department


def test_upload_saves_rows_under_the_chosen_department(
    client: TestClient, db_session: Session, make_user, make_office
) -> None:
    make_user("admin1")
    office = make_office("Retriever Essentials")

    response = upload(client, "admin1", office.id)

    assert response.json() == {"rows_inserted": 2}
    offices = db_session.scalars(select(WeeklyMetric.office_id)).all()
    assert offices == [office.id, office.id]


def test_same_week_can_be_uploaded_by_two_departments_but_not_twice_by_one(
    client: TestClient, make_user, make_office
) -> None:
    make_user("admin1")
    first = make_office("Retriever Essentials")
    second = make_office("Career Center")

    assert upload(client, "admin1", first.id).status_code == 200
    assert upload(client, "admin1", second.id).status_code == 200

    again = upload(client, "admin1", first.id)
    assert again.status_code == 400
    assert "already loaded" in again.json()["detail"][0]["msg"]


def test_contributor_uploads_only_to_their_own_department(
    client: TestClient, make_user, make_office
) -> None:
    own = make_office("Retriever Essentials")
    other = make_office("Career Center")
    make_user("contrib", role="contributor", office_id=own.id)

    assert upload(client, "contrib", other.id).status_code == 403
    assert upload(client, "contrib", own.id).status_code == 200


def test_upload_to_missing_department_is_rejected(client: TestClient, make_user) -> None:
    make_user("admin1")

    response = upload(client, "admin1", 999_999)

    assert response.status_code == 400
    assert response.json()["detail"] == "Department not found"


# Who sees which department's data


def test_contributors_see_only_their_department_others_see_all(
    client: TestClient, db_session: Session, make_user, make_office
) -> None:
    own = make_office("Retriever Essentials")
    other = make_office("Career Center")
    db_session.add_all(
        [
            WeeklyMetric(office_id=own.id, week_start=date(2026, 9, 7), demographic_group="graduate", metric="visits", count=1),
            WeeklyMetric(office_id=other.id, week_start=date(2026, 9, 7), demographic_group="graduate", metric="visits", count=2),
        ]
    )
    db_session.flush()
    make_user("contrib", role="contributor", office_id=own.id)
    make_user("viewer1", role="viewer")
    make_user("admin1")

    contributor_rows = client.get("/metrics", auth=auth("contrib")).json()
    viewer_rows = client.get("/metrics", auth=auth("viewer1")).json()
    admin_rows = client.get("/metrics", auth=auth("admin1")).json()

    assert {r["office_id"] for r in contributor_rows} == {own.id}
    assert {r["office_id"] for r in viewer_rows} == {own.id, other.id}
    assert {r["office_id"] for r in admin_rows} == {own.id, other.id}


# Accounts and departments


def test_contributor_accounts_need_a_real_department(
    client: TestClient, make_user, make_office
) -> None:
    make_user("admin1")
    office = make_office("Retriever Essentials")

    def create(**extra):
        body = {"username": "newuser", "password": "password1", **extra}
        return client.post("/users", json=body, auth=auth("admin1"))

    assert create(role="contributor").status_code == 400
    assert create(role="contributor", office_id=999_999).status_code == 400

    created = create(role="contributor", office_id=office.id)
    assert created.status_code == 201
    assert created.json()["office_id"] == office.id


def test_viewers_and_admins_do_not_need_a_department(client: TestClient, make_user) -> None:
    make_user("admin1")

    response = client.post(
        "/users",
        json={"username": "leader", "password": "password1", "role": "viewer"},
        auth=auth("admin1"),
    )

    assert response.status_code == 201
    assert response.json()["office_id"] is None


def test_contributor_department_cannot_be_cleared(
    client: TestClient, make_user, make_office
) -> None:
    make_user("admin1")
    office = make_office("Retriever Essentials")
    other = make_office("Career Center")
    contrib = make_user("contrib", role="contributor", office_id=office.id)

    cleared = client.patch(f"/users/{contrib.id}", json={"office_id": None}, auth=auth("admin1"))
    moved = client.patch(f"/users/{contrib.id}", json={"office_id": other.id}, auth=auth("admin1"))
    # Making them a viewer and clearing the department together is fine
    demoted = client.patch(
        f"/users/{contrib.id}", json={"role": "viewer", "office_id": None}, auth=auth("admin1")
    )

    assert cleared.status_code == 400
    assert moved.json()["office_id"] == other.id
    assert demoted.status_code == 200
    assert demoted.json()["office_id"] is None


def test_database_refuses_metrics_without_a_department(db_session: Session) -> None:
    db_session.add(
        WeeklyMetric(week_start=date(2026, 9, 7), demographic_group="graduate", metric="visits", count=1)
    )
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_upload_history_records_successes_and_respects_department_scope(
    client: TestClient, make_user, make_office
) -> None:
    first = make_office("Retriever Essentials").id
    second = make_office("Career Center").id
    make_user("admin1")
    make_user("staff", role="contributor", office_id=first)
    make_user("viewer1", role="viewer")

    assert upload(client, "staff", first).status_code == 200
    assert upload(client, "admin1", second).status_code == 200
    assert upload(client, "staff", first, CSV.replace(b"2026-09-07", b"Sept 7")).status_code == 400
    assert upload(client, "staff", first).status_code == 400

    all_uploads = client.get("/uploads", auth=auth("admin1")).json()
    assert [(item["office_name"], item["uploader_username"]) for item in all_uploads] == [
        ("Career Center", "admin1"), ("Retriever Essentials", "staff")
    ]
    own_upload = all_uploads[1]
    assert own_upload["filename"] == "metrics.csv"
    assert own_upload["rows_inserted"] == 2
    assert own_upload["status"] == "completed"
    assert own_upload["uploaded_at"]
    assert client.get("/uploads", auth=auth("staff")).json() == [own_upload]
    assert client.get("/uploads", auth=auth("viewer1")).status_code == 403
    assert client.get("/uploads").status_code == 401


def test_only_admin_can_undo_just_one_batch_and_reupload(
    client: TestClient, db_session: Session, make_user, make_office
) -> None:
    first = make_office("Retriever Essentials").id
    second = make_office("Career Center").id
    make_user("admin1")
    make_user("staff", role="contributor", office_id=first)
    make_user("viewer1", role="viewer")
    db_session.add(WeeklyMetric(
        office_id=first, week_start=date(2026, 8, 31),
        demographic_group="graduate", metric="visits", count=9,
    ))
    db_session.flush()

    assert upload(client, "staff", first).status_code == 200
    assert upload(client, "admin1", second).status_code == 200
    batch_id = client.get("/uploads", auth=auth("staff")).json()[0]["id"]
    undo_url = f"/uploads/{batch_id}/undo"
    assert client.post(undo_url).status_code == 401
    assert client.post(undo_url, auth=auth("staff")).status_code == 403
    assert client.post(undo_url, auth=auth("viewer1")).status_code == 403
    assert len(client.get("/metrics", auth=auth("admin1")).json()) == 5

    assert client.post(undo_url, auth=auth("admin1")).status_code == 204
    remaining = client.get("/metrics", auth=auth("admin1")).json()
    assert {(row["office_id"], row["count"]) for row in remaining} == {
        (first, 9), (second, 22), (second, 48)
    }
    undone = client.get("/uploads", auth=auth("staff")).json()[0]
    assert (undone["id"], undone["status"], undone["rows_inserted"]) == (batch_id, "undone", 2)

    assert upload(client, "staff", first, CSV.replace(b",22\n", b",27\n")).status_code == 200
    assert client.post(undo_url, auth=auth("admin1")).status_code == 204
    assert {row["count"] for row in client.get("/metrics", auth=auth("staff")).json()} == {9, 27, 48}


def test_upload_history_survives_account_and_department_removal(
    client: TestClient, make_user, make_office
) -> None:
    office_id = make_office("Retriever Essentials").id
    make_user("admin1")
    staff_id = make_user("staff", role="contributor", office_id=office_id).id
    assert upload(client, "staff", office_id).status_code == 200
    admin_auth = auth("admin1")
    upload_record = client.get("/uploads", auth=admin_auth).json()[0]

    assert client.post(f"/uploads/{upload_record['id']}/undo", auth=admin_auth).status_code == 204
    assert client.delete(f"/users/{staff_id}", auth=admin_auth).status_code == 204
    assert client.delete(f"/offices/{office_id}", auth=admin_auth).status_code == 204
    assert client.get("/uploads", auth=admin_auth).json() == [{**upload_record, "status": "undone"}]
