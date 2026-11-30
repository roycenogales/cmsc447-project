from collections.abc import Sequence

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import exists, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Office, User, WeeklyMetric
from app.schemas import ErrorResponse, OfficeIn, OfficeOut
from app.services.auth import authenticate_user, require_role

# Departments. Anyone signed in can list them (for filters and the upload form);
# only admins can change them.
router = APIRouter(prefix="/offices", tags=["offices"])
require_admin = require_role("admin")

NAME_TAKEN = "A department with that name already exists"


def get_office_or_404(db: Session, office_id: int) -> Office:
    office = db.get(Office, office_id)
    if office is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Department not found")
    return office


@router.get("", response_model=list[OfficeOut], dependencies=[Depends(authenticate_user)])
def list_offices(db: Session = Depends(get_db)) -> Sequence[Office]:
    return db.scalars(select(Office).order_by(Office.name)).all()


@router.post(
    "",
    response_model=OfficeOut,
    status_code=status.HTTP_201_CREATED,
    responses={status.HTTP_409_CONFLICT: {"model": ErrorResponse}},
    dependencies=[Depends(require_admin)],
)
def create_office(body: OfficeIn, db: Session = Depends(get_db)) -> Office:
    office = Office(name=body.name)
    db.add(office)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, NAME_TAKEN) from None
    db.refresh(office)
    return office


@router.patch(
    "/{office_id}",
    response_model=OfficeOut,
    responses={status.HTTP_409_CONFLICT: {"model": ErrorResponse}},
    dependencies=[Depends(require_admin)],
)
def rename_office(office_id: int, body: OfficeIn, db: Session = Depends(get_db)) -> Office:
    office = get_office_or_404(db, office_id)
    office.name = body.name
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, NAME_TAKEN) from None
    db.refresh(office)
    return office


@router.delete(
    "/{office_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={status.HTTP_409_CONFLICT: {"model": ErrorResponse}},
    dependencies=[Depends(require_admin)],
)
def delete_office(office_id: int, db: Session = Depends(get_db)) -> Response:
    office = get_office_or_404(db, office_id)

    # Deleting would orphan data or leave contributors without a department
    if db.scalar(select(exists().where(WeeklyMetric.office_id == office_id))):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This department has uploaded data, so it can't be deleted"
        )
    if db.scalar(select(exists().where(User.office_id == office_id))):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Some accounts belong to this department. Move them to another department first",
        )

    db.delete(office)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
