from datetime import date

from sqlalchemy import Date, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class WeeklyMetric(Base):
    """Final aggregated counts the dashboard reads."""

    __tablename__ = "weekly_metrics"
    __table_args__ = (
        # One count per department, week, group, and metric; re-uploads are rejected
        UniqueConstraint(
            "office_id", "week_start", "demographic_group", "metric",
            name="uq_weekly_metrics_office_week_group_metric",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # The department this count belongs to, chosen when uploading
    office_id: Mapped[int] = mapped_column(ForeignKey("offices.id"))
    upload_id: Mapped[int | None] = mapped_column(ForeignKey("uploads.id"), index=True)
    week_start: Mapped[date] = mapped_column(Date)
    metric: Mapped[str] = mapped_column(String(100))
    demographic_group: Mapped[str] = mapped_column(String(100))
    count: Mapped[int]
