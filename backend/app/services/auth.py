import hashlib
import hmac
import secrets
from collections.abc import Callable

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import User

security = HTTPBasic()

# scrypt settings; stored in each hash so they can change later without breaking old ones
SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1


def hash_password(password: str) -> str:
    """Salted scrypt hash, stored as scrypt$n$r$p$salt$hash."""
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, expected = stored.split("$")
        digest = hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p)
        )
    except ValueError:
        return False
    return hmac.compare_digest(digest.hex(), expected)


# Checked against when the username doesn't exist, so a wrong username takes as long
# as a wrong password and response times don't reveal which usernames are real.
_DUMMY_HASH = hash_password("not-a-real-password")


def authenticate_user(
    credentials: HTTPBasicCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """FastAPI dependency: the signed-in user, or 401 if the credentials are wrong."""
    user = db.scalar(select(User).where(User.username == credentials.username))
    password_ok = verify_password(
        credentials.password, user.password_hash if user else _DUMMY_HASH
    )

    if user is None or not password_ok or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
            headers={"WWW-Authenticate": "Basic"},
        )

    return user


def require_role(*roles: str) -> Callable[..., User]:
    """FastAPI dependency: the signed-in user if their role is allowed, otherwise 403."""

    def check(user: User = Depends(authenticate_user)) -> User:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account doesn't have permission to do this",
            )
        return user

    return check


def ensure_default_admin(db: Session) -> None:
    """Create the first admin account if there are no users yet, so someone can sign in."""
    if db.scalar(select(func.count()).select_from(User)):
        return
    db.add(
        User(
            username=settings.default_admin_username,
            password_hash=hash_password(settings.default_admin_password),
            role="admin",
        )
    )
    db.commit()
