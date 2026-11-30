from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import WeeklyMetric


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
