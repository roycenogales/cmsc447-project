from collections.abc import Sequence
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, WeeklyMetric
from app.schemas import ErrorResponse, WeeklyMetricOut
from app.services.auth import authenticate_user, require_role
from app.services.metrics import export_all_metrics_csv, export_metrics_csv, list_weekly_metrics

router = APIRouter(prefix="/metrics", tags=["metrics"])

# University Leadership and System Administrators can download reports
require_exporter = require_role("viewer", "admin")


@router.get(
    "",
    response_model=list[WeeklyMetricOut],
    responses={status.HTTP_404_NOT_FOUND: {"model": ErrorResponse}},
)
def list_metrics(
    db: Session = Depends(get_db), user: User = Depends(authenticate_user)
) -> Sequence[WeeklyMetric]:
    """Weekly metric rows the user may see, newest week first. 404 if there are none.

    Contributors see only their own department; admins and viewers see every department.

    Temporary: will be replaced by the aggregation endpoint.
    """
    if user.role == "contributor":
        # A contributor without a department has nothing to see
        rows = list_weekly_metrics(db, user.office_id) if user.office_id is not None else []
    else:
        rows = list_weekly_metrics(db)
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No metrics found")
    return rows


@router.get("/export", response_class=Response, dependencies=[Depends(require_exporter)])
def export_metrics(
    metric: str,
    from_week: date,
    to_week: date,
    office_id: int | None = None,
    db: Session = Depends(get_db),
) -> Response:
    content = export_metrics_csv(db, metric, from_week, to_week, office_id)
    if content is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No metrics match the selected filters")
    return Response(
        content,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="retriever-essentials-metrics.csv"'},
    )


@router.get("/export/all", response_class=Response, dependencies=[Depends(require_exporter)])
def export_all_metrics(db: Session = Depends(get_db)) -> Response:
    """Every uploaded row as CSV, one line per department, week, group, and metric."""
    content = export_all_metrics_csv(db)
    if content is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No metrics have been uploaded yet")
    return Response(
        content,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="retriever-essentials-all-metrics.csv"'},
    )
