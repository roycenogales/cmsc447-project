from dataclasses import asdict

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Office, User
from app.schemas import UploadErrorResponse, UploadResponse
from app.services.auth import require_role
from app.services.ingestion import MAX_UPLOAD_BYTES, CsvValidationError, ingest_metrics_csv

router = APIRouter(prefix="/uploads", tags=["uploads"])


@router.post(
    "",
    response_model=UploadResponse,
    responses={status.HTTP_400_BAD_REQUEST: {"model": UploadErrorResponse}},
)
def upload_csv(
    file: UploadFile = File(...),
    office_id: int = Form(...),
    db: Session = Depends(get_db),
    # Viewers can't upload
    user: User = Depends(require_role("admin", "contributor")),
) -> UploadResponse:
    """Upload a CSV with columns week_start, demographic_group, metric, count for one department.

    All-or-nothing: if any row is invalid, nothing is inserted and every problem is
    listed in the 400 response.
    """
    if user.role == "contributor" and office_id != user.office_id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "You can only upload data for your own department"
        )
    if db.get(Office, office_id) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Department not found")

    # Read one byte past the limit so the service can tell the file is too large.
    content = file.file.read(MAX_UPLOAD_BYTES + 1)
    try:
        rows_inserted = ingest_metrics_csv(db, file.filename, content, office_id)
    except CsvValidationError as exc:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, detail=[asdict(e) for e in exc.errors]
        ) from exc
    return UploadResponse(rows_inserted=rows_inserted)
