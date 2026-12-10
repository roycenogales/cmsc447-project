from collections.abc import Sequence
from dataclasses import asdict

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Office, Upload, User, WeeklyMetric
from app.schemas import UploadErrorResponse, UploadHistoryItem, UploadResponse
from app.services.auth import require_role
from app.services.ingestion import MAX_UPLOAD_BYTES, CsvValidationError, ingest_metrics_csv

router = APIRouter(prefix="/uploads", tags=["uploads"])
require_uploader = require_role("admin", "contributor")


@router.get("", response_model=list[UploadHistoryItem])
def list_uploads(
    db: Session = Depends(get_db), user: User = Depends(require_uploader)
) -> Sequence[Upload]:
    query = select(Upload).where(Upload.rows_inserted > 0)
    if user.role == "contributor":
        if user.office_id is None:
            return []
        query = query.where(Upload.office_id == user.office_id)
    return db.scalars(query.order_by(Upload.uploaded_at.desc(), Upload.id.desc())).all()


@router.post(
    "/{upload_id}/undo",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_role("admin"))],
)
def undo_upload(upload_id: int, db: Session = Depends(get_db)) -> Response:
    # Lock the batch so concurrent requests can safely retry the same undo.
    upload = db.scalar(select(Upload).where(Upload.id == upload_id).with_for_update())
    if upload is None or upload.rows_inserted == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Upload not found")
    if upload.status == "completed":
        db.execute(delete(WeeklyMetric).where(WeeklyMetric.upload_id == upload_id))
        upload.status = "undone"
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "",
    response_model=UploadResponse,
    responses={status.HTTP_400_BAD_REQUEST: {"model": UploadErrorResponse}},
)
def upload_csv(
    file: UploadFile = File(...),
    office_id: int = Form(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_uploader),
) -> UploadResponse:
    """Upload a CSV with columns week_start, demographic_group, metric, count for one department.

    All-or-nothing: if any row is invalid, nothing is inserted and every problem is
    listed in the 400 response.
    """
    if user.role == "contributor" and office_id != user.office_id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "You can only upload data for your own department"
        )
    office = db.get(Office, office_id)
    if office is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Department not found")

    # Read one byte past the limit so the service can tell the file is too large.
    content = file.file.read(MAX_UPLOAD_BYTES + 1)
    try:
        rows_inserted = ingest_metrics_csv(db, file.filename, content, office, user.username)
    except CsvValidationError as exc:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, detail=[asdict(e) for e in exc.errors]
        ) from exc
    return UploadResponse(rows_inserted=rows_inserted)
