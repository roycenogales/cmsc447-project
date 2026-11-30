from collections.abc import Sequence

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, WeeklyMetric
from app.schemas import ErrorResponse, WeeklyMetricOut
from app.services.auth import authenticate_user
from app.services.metrics import list_weekly_metrics

router = APIRouter(prefix="/metrics", tags=["metrics"])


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
