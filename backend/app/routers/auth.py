from fastapi import APIRouter, Depends

from app.models import User
from app.schemas import LoginResponse
from app.services.auth import authenticate_user

router = APIRouter(prefix="/login", tags=["login"])


@router.get("/login", response_model=LoginResponse)
def login(user: User = Depends(authenticate_user)) -> LoginResponse:
    """Check HTTP Basic credentials and return who signed in and their role."""
    return LoginResponse(
        message=f"Hello {user.username}, this is the login route!",
        username=user.username,
        role=user.role,
        office_id=user.office_id,
    )
