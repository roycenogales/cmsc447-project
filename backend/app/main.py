import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.database import SessionLocal
from app.routers import health, metrics, uploads, auth, users, offices
from app.services.auth import ensure_default_admin

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Make sure there's an admin to sign in with on a fresh database
    with SessionLocal() as db:
        ensure_default_admin(db)
    yield


app = FastAPI(title="Retriever Essentials Dashboard API", lifespan=lifespan)

# Registered before CORSMiddleware so CORS wraps it. Otherwise unhandled errors reach
# Starlette's outer error handler and the 500 goes out without CORS headers, which the
# browser reports as an opaque "Failed to fetch".
@app.middleware("http")
async def catch_unhandled_errors(request: Request, call_next) -> Response:
    try:
        return await call_next(request)
    except Exception:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(uploads.router)
app.include_router(metrics.router)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(offices.router)
