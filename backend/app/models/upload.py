from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Upload(Base):
    """Audit log of CSV uploads."""

    __tablename__ = "uploads"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Display names are stored with the upload so history survives department and account changes.
    office_id: Mapped[int | None] = mapped_column(ForeignKey("offices.id", ondelete="SET NULL"))
    office_name: Mapped[str | None] = mapped_column(String(255))
    uploader_username: Mapped[str | None] = mapped_column(String(50))
    filename: Mapped[str] = mapped_column(String(255))
    rows_inserted: Mapped[int] = mapped_column(server_default="0")
    status: Mapped[str] = mapped_column(String(50), default="pending")
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
