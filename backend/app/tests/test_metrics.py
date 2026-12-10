import csv
import io
from datetime import date

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import WeeklyMetric
from app.tests.conftest import auth


def test_metrics_requires_sign_in(client: TestClient) -> None:
    assert client.get("/metrics").status_code == 401


def test_metrics_empty_table_is_404(client: TestClient, make_user) -> None:
    make_user("viewer1", role="viewer")
    response = client.get("/metrics", auth=auth("viewer1"))

    assert response.status_code == 404
    assert response.json() == {"detail": "No metrics found"}


def test_metrics_returns_all_rows_newest_week_first(
    client: TestClient, db_session: Session, make_user, make_office
) -> None:
    make_user("viewer1", role="viewer")
    office = make_office("Retriever Essentials").id
    db_session.add_all(
        [
            WeeklyMetric(office_id=office, week_start=date(2026, 9, 7), demographic_group="freshman", metric="retention", count=30),
            WeeklyMetric(office_id=office, week_start=date(2026, 9, 7), demographic_group="sophomore", metric="visits", count=8),
            WeeklyMetric(office_id=office, week_start=date(2026, 9, 14), demographic_group="freshman", metric="visits", count=12),
            WeeklyMetric(office_id=office, week_start=date(2026, 9, 21), demographic_group="sophomore", metric="visits", count=5),
        ]
    )
    db_session.flush()

    response = client.get("/metrics", auth=auth("viewer1"))

    assert response.status_code == 200
    rows = response.json()
    assert [(r["week_start"], r["demographic_group"], r["metric"], r["count"]) for r in rows] == [
        ("2026-09-21", "sophomore", "visits", 5),
        ("2026-09-14", "freshman", "visits", 12),
        ("2026-09-07", "freshman", "retention", 30),
        ("2026-09-07", "sophomore", "visits", 8),
    ]
    assert set(rows[0]) == {"id", "office_id", "week_start", "demographic_group", "metric", "count"}
    assert all(r["office_id"] == office for r in rows)


def test_only_leadership_and_admins_can_export_metrics(client: TestClient, make_user, make_office) -> None:
    office_id = make_office("Retriever Essentials").id
    make_user("admin1")
    make_user("staff", role="contributor", office_id=office_id)
    make_user("viewer1", role="viewer")
    filters = {"metric": "visits", "from_week": "2026-09-07", "to_week": "2026-09-14"}

    assert client.get("/metrics/export", params=filters).status_code == 401
    assert client.get("/metrics/export", params=filters, auth=auth("staff")).status_code == 403
    # Leadership and admins get through the permission check (404 only because there's no data)
    for username in ("viewer1", "admin1"):
        empty = client.get("/metrics/export", params=filters, auth=auth(username))
        assert empty.status_code == 404
        assert empty.json() == {"detail": "No metrics match the selected filters"}


def test_export_matches_dashboard_metric_department_and_week_filters(
    client: TestClient, db_session: Session, make_user, make_office
) -> None:
    first = make_office("Retriever, Essentials").id
    second = make_office("Career Center").id
    make_user("viewer1", role="viewer")
    db_session.add_all([
        WeeklyMetric(
            office_id=office, week_start=date(2026, 9, day),
            demographic_group=group, metric=metric, count=count,
        )
        for office, day, group, metric, count in (
            (first, 7, "graduate", "visits", 22),
            (second, 7, "graduate", "visits", 8),
            (first, 14, "=age group", "visits", 6),
            (first, 21, "graduate", "visits", 90),
            (first, 7, "graduate", "retention", 2),
        )
    ])
    db_session.flush()
    filters = {"metric": "visits", "from_week": "2026-09-14", "to_week": "2026-09-07"}
    header = ["week_start", "department", "demographic_group", "metric", "count"]

    response = client.get("/metrics/export", params=filters, auth=auth("viewer1"))
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"].startswith("attachment;")
    assert list(csv.reader(io.StringIO(response.text))) == [
        header,
        ["2026-09-07", "All departments", "graduate", "visits", "30"],
        ["2026-09-14", "All departments", "'=age group", "visits", "6"],
    ]

    response = client.get("/metrics/export", params={**filters, "office_id": first}, auth=auth("viewer1"))
    assert response.status_code == 200
    assert list(csv.reader(io.StringIO(response.text))) == [
        header,
        ["2026-09-07", "Retriever, Essentials", "graduate", "visits", "22"],
        ["2026-09-14", "Retriever, Essentials", "'=age group", "visits", "6"],
    ]


def test_only_leadership_and_admins_can_export_all_metrics(client: TestClient, make_user, make_office) -> None:
    office_id = make_office("Retriever Essentials").id
    make_user("admin1")
    make_user("staff", role="contributor", office_id=office_id)
    make_user("viewer1", role="viewer")

    assert client.get("/metrics/export/all").status_code == 401
    assert client.get("/metrics/export/all", auth=auth("staff")).status_code == 403
    for username in ("viewer1", "admin1"):
        empty = client.get("/metrics/export/all", auth=auth(username))
        assert empty.status_code == 404
        assert empty.json() == {"detail": "No metrics have been uploaded yet"}


def test_export_all_lists_every_row_with_its_own_department(
    client: TestClient, db_session: Session, make_user, make_office
) -> None:
    first = make_office("Retriever Essentials").id
    second = make_office("Career Center").id
    make_user("viewer1", role="viewer")
    db_session.add_all([
        WeeklyMetric(
            office_id=office, week_start=date(2026, 9, day),
            demographic_group=group, metric=metric, count=count,
        )
        for office, day, group, metric, count in (
            (first, 14, "graduate", "visits", 6),
            (first, 7, "graduate", "visits", 22),
            (second, 7, "graduate", "visits", 8),
            (first, 7, "=age group", "retention", 2),
        )
    ])
    db_session.flush()

    response = client.get("/metrics/export/all", auth=auth("viewer1"))

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert 'filename="retriever-essentials-all-metrics.csv"' in response.headers["content-disposition"]
    # Departments are not summed together, and every metric and week is included
    assert list(csv.reader(io.StringIO(response.text))) == [
        ["week_start", "department", "demographic_group", "metric", "count"],
        ["2026-09-07", "Career Center", "graduate", "visits", "8"],
        ["2026-09-07", "Retriever Essentials", "'=age group", "retention", "2"],
        ["2026-09-07", "Retriever Essentials", "graduate", "visits", "22"],
        ["2026-09-14", "Retriever Essentials", "graduate", "visits", "6"],
    ]
