import csv
import io
from collections.abc import Sequence
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Office, WeeklyMetric


# TODO: add optional filters (metric, demographic_group, week_start range) for the final product.
def list_weekly_metrics(db: Session, office_id: int | None = None) -> Sequence[WeeklyMetric]:
    """Return weekly_metrics rows, newest week first. With office_id, only that office's rows."""
    query = select(WeeklyMetric).order_by(
        WeeklyMetric.week_start.desc(),
        WeeklyMetric.office_id,
        WeeklyMetric.demographic_group,
        WeeklyMetric.metric,
        WeeklyMetric.id,
    )
    if office_id is not None:
        query = query.where(WeeklyMetric.office_id == office_id)
    return db.scalars(query).all()


EXPORT_HEADER = ("week_start", "department", "demographic_group", "metric", "count")


def _csv_label(value: str) -> str:
    """Keep uploaded labels from being interpreted as formulas in spreadsheets."""
    if value.startswith(("\t", "\r", "\n")) or value.lstrip().startswith(
        ("=", "+", "-", "@", "＝", "＋", "－", "＠")
    ):
        return "'" + value
    return value


def export_metrics_csv(
    db: Session, metric: str, from_week: date, to_week: date, office_id: int | None
) -> str | None:
    """Export the dashboard's weekly counts by demographic group for the chosen filters."""
    start, end = sorted((from_week, to_week))
    department = "All departments"
    query = select(
        WeeklyMetric.week_start, WeeklyMetric.demographic_group, func.sum(WeeklyMetric.count)
    ).where(WeeklyMetric.metric == metric, WeeklyMetric.week_start.between(start, end))
    if office_id is not None:
        office = db.get(Office, office_id)
        if office is None:
            return None
        department = office.name
        query = query.where(WeeklyMetric.office_id == office_id)

    rows = db.execute(
        query.group_by(WeeklyMetric.week_start, WeeklyMetric.demographic_group)
        .order_by(WeeklyMetric.week_start, WeeklyMetric.demographic_group)
    ).all()
    if not rows:
        return None

    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(EXPORT_HEADER)
    department_label, metric_label = _csv_label(department), _csv_label(metric)
    writer.writerows(
        (week, department_label, _csv_label(group), metric_label, count)
        for week, group, count in rows
    )
    return output.getvalue()


def export_all_metrics_csv(db: Session) -> str | None:
    """Export every uploaded row: all departments (each listed separately), metrics, and weeks."""
    rows = db.execute(
        select(
            WeeklyMetric.week_start,
            Office.name,
            WeeklyMetric.demographic_group,
            WeeklyMetric.metric,
            WeeklyMetric.count,
        )
        .join(Office, WeeklyMetric.office_id == Office.id)
        .order_by(
            WeeklyMetric.week_start, Office.name, WeeklyMetric.metric, WeeklyMetric.demographic_group
        )
    ).all()
    if not rows:
        return None

    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(EXPORT_HEADER)
    writer.writerows(
        (week, _csv_label(office), _csv_label(group), _csv_label(metric), count)
        for week, office, group, metric, count in rows
    )
    return output.getvalue()
