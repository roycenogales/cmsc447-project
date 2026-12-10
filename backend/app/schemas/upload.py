from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class UploadResponse(BaseModel):
    rows_inserted: int


class UploadHistoryItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    office_name: str | None
    uploader_username: str | None
    uploaded_at: datetime
    rows_inserted: int
    status: Literal["completed", "undone"]


class CsvErrorOut(BaseModel):
    msg: str
    row: int | None = None
    column: str | None = None


class UploadErrorResponse(BaseModel):
    detail: list[CsvErrorOut]
