from collections.abc import Sequence

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas import ErrorResponse, UserCreate, UserOut, UserUpdate
from app.services.auth import hash_password, require_role

# Every route here is admin only
router = APIRouter(prefix="/users", tags=["users"])
require_admin = require_role("admin")


def get_user_or_404(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    return user


@router.get("", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db), _: User = Depends(require_admin)
) -> Sequence[User]:
    return db.scalars(select(User).order_by(User.username)).all()


@router.post(
    "",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
    responses={status.HTTP_409_CONFLICT: {"model": ErrorResponse}},
)
def create_user(
    body: UserCreate, db: Session = Depends(get_db), _: User = Depends(require_admin)
) -> User:
    user = User(username=body.username, password_hash=hash_password(body.password), role=body.role)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That username is already taken") from None
    db.refresh(user)
    return user


@router.patch(
    "/{user_id}",
    response_model=UserOut,
    responses={status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse}},
)
def update_user(
    user_id: int,
    body: UserUpdate,
    db: Session = Depends(get_db),
    current: User = Depends(require_admin),
) -> User:
    user = get_user_or_404(db, user_id)

    # Stop admins from locking themselves out
    if user.id == current.id and (
        (body.role is not None and body.role != "admin") or body.is_active is False
    ):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "You can't remove your own admin access"
        )

    if body.role is not None:
        user.role = body.role
    if body.is_active is not None:
        user.is_active = body.is_active
    if body.password is not None:
        user.password_hash = hash_password(body.password)

    db.commit()
    db.refresh(user)
    return user


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse}},
)
def delete_user(
    user_id: int, db: Session = Depends(get_db), current: User = Depends(require_admin)
) -> Response:
    user = get_user_or_404(db, user_id)
    if user.id == current.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't delete your own account")

    db.delete(user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
