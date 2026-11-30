from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User
from app.services.auth import ensure_default_admin, hash_password, verify_password
from app.tests.conftest import TEST_PASSWORD, auth


def test_password_hash_is_salted_and_verifies() -> None:
    first = hash_password("hunter22")
    second = hash_password("hunter22")

    assert first != second  # different salt each time
    assert "hunter22" not in first
    assert verify_password("hunter22", first)
    assert not verify_password("wrong", first)
    assert not verify_password("hunter22", "not-a-valid-hash")


def test_login_returns_username_role_and_department(
    client: TestClient, make_user, make_office
) -> None:
    office = make_office("Career Center")
    make_user("alice", role="contributor", office_id=office.id)

    response = client.get("/login/login", auth=auth("alice"))

    assert response.status_code == 200
    assert response.json()["username"] == "alice"
    assert response.json()["role"] == "contributor"
    assert response.json()["office_id"] == office.id


def test_login_rejects_wrong_password_unknown_user_and_deactivated(
    client: TestClient, make_user
) -> None:
    make_user("alice")
    make_user("bob", is_active=False)

    assert client.get("/login/login", auth=auth("alice", "wrong")).status_code == 401
    assert client.get("/login/login", auth=auth("nobody")).status_code == 401
    assert client.get("/login/login", auth=auth("bob")).status_code == 401


def test_admin_creates_user_who_can_then_sign_in(client: TestClient, make_user) -> None:
    make_user("admin1")

    response = client.post(
        "/users",
        json={"username": "carol", "password": "carolpass", "role": "viewer"},
        auth=auth("admin1"),
    )

    assert response.status_code == 201
    body = response.json()
    assert body["username"] == "carol"
    assert body["role"] == "viewer"
    assert body["is_active"] is True
    assert "password" not in body and "password_hash" not in body

    login = client.get("/login/login", auth=auth("carol", "carolpass"))
    assert login.status_code == 200


def test_duplicate_username_is_409(client: TestClient, make_user) -> None:
    make_user("admin1")

    response = client.post(
        "/users",
        json={"username": "admin1", "password": "whatever1", "role": "viewer"},
        auth=auth("admin1"),
    )

    assert response.status_code == 409


def test_create_user_validates_input(client: TestClient, make_user) -> None:
    make_user("admin1")

    for body in (
        {"username": "ab", "password": "longenough", "role": "viewer"},  # username too short
        {"username": "has space", "password": "longenough", "role": "viewer"},
        {"username": "dave", "password": "short", "role": "viewer"},
        {"username": "dave", "password": "longenough", "role": "superuser"},
    ):
        assert client.post("/users", json=body, auth=auth("admin1")).status_code == 422


def test_only_admins_manage_users(client: TestClient, make_user) -> None:
    make_user("contrib", role="contributor")
    make_user("viewer1", role="viewer")

    for username in ("contrib", "viewer1"):
        assert client.get("/users", auth=auth(username)).status_code == 403
        response = client.post(
            "/users",
            json={"username": "eve", "password": "evepass1", "role": "admin"},
            auth=auth(username),
        )
        assert response.status_code == 403

    assert client.get("/users").status_code == 401


def test_admin_changes_role_and_deactivates(client: TestClient, make_user, make_office) -> None:
    make_user("admin1")
    target = make_user("frank", role="viewer")
    office = make_office("Retriever Essentials")

    response = client.patch(
        f"/users/{target.id}",
        json={"role": "contributor", "office_id": office.id},
        auth=auth("admin1"),
    )
    assert response.status_code == 200
    assert response.json()["role"] == "contributor"
    assert response.json()["office_id"] == office.id

    response = client.patch(f"/users/{target.id}", json={"is_active": False}, auth=auth("admin1"))
    assert response.json()["is_active"] is False
    assert client.get("/login/login", auth=auth("frank")).status_code == 401


def test_admin_resets_password(client: TestClient, make_user) -> None:
    make_user("admin1")
    target = make_user("gina", role="viewer")

    client.patch(f"/users/{target.id}", json={"password": "newpass99"}, auth=auth("admin1"))

    assert client.get("/login/login", auth=auth("gina", TEST_PASSWORD)).status_code == 401
    assert client.get("/login/login", auth=auth("gina", "newpass99")).status_code == 200


def test_admin_cannot_lock_themselves_out(client: TestClient, make_user) -> None:
    admin = make_user("admin1")

    assert client.patch(
        f"/users/{admin.id}", json={"role": "viewer"}, auth=auth("admin1")
    ).status_code == 400
    assert client.patch(
        f"/users/{admin.id}", json={"is_active": False}, auth=auth("admin1")
    ).status_code == 400
    assert client.delete(f"/users/{admin.id}", auth=auth("admin1")).status_code == 400


def test_admin_deletes_user(client: TestClient, db_session: Session, make_user) -> None:
    make_user("admin1")
    target = make_user("hank", role="viewer")

    response = client.delete(f"/users/{target.id}", auth=auth("admin1"))

    assert response.status_code == 204
    assert db_session.get(User, target.id) is None
    assert client.delete(f"/users/{target.id}", auth=auth("admin1")).status_code == 404


def test_viewer_cannot_upload_but_contributor_can(
    client: TestClient, make_user, make_office
) -> None:
    office = make_office("Retriever Essentials")
    make_user("viewer1", role="viewer")
    make_user("contrib", role="contributor", office_id=office.id)
    csv = b"week_start,demographic_group,metric,count\n2026-09-07,graduate,visits,22\n"
    form = {"office_id": str(office.id)}

    viewer = client.post(
        "/uploads", files={"file": ("m.csv", csv, "text/csv")}, data=form, auth=auth("viewer1")
    )
    contributor = client.post(
        "/uploads", files={"file": ("m.csv", csv, "text/csv")}, data=form, auth=auth("contrib")
    )

    assert viewer.status_code == 403
    assert contributor.status_code == 200
    assert contributor.json() == {"rows_inserted": 1}


def test_default_admin_created_only_when_no_users(db_session: Session) -> None:
    ensure_default_admin(db_session)
    ensure_default_admin(db_session)

    users = db_session.scalars(select(User)).all()
    assert [(u.username, u.role) for u in users] == [("admin", "admin")]
    assert verify_password("secret", users[0].password_hash)
