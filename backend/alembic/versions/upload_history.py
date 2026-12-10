"""Track which metric rows belong to each CSV upload."""

import sqlalchemy as sa
from alembic import op

revision = "c4fd16aa09fb"
down_revision = "a9e4c2d17f55"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("uploads", sa.Column("office_name", sa.String(255), nullable=True))
    op.add_column("uploads", sa.Column("uploader_username", sa.String(50), nullable=True))
    op.add_column(
        "uploads", sa.Column("rows_inserted", sa.Integer(), server_default="0", nullable=False)
    )
    op.drop_constraint("uploads_office_id_fkey", "uploads", type_="foreignkey")
    op.alter_column("uploads", "office_id", existing_type=sa.Integer(), nullable=True)
    op.create_foreign_key(
        "uploads_office_id_fkey", "uploads", "offices", ["office_id"], ["id"], ondelete="SET NULL"
    )

    # Existing metric rows have no reliable batch information.
    op.add_column("weekly_metrics", sa.Column("upload_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "weekly_metrics_upload_id_fkey", "weekly_metrics", "uploads", ["upload_id"], ["id"]
    )
    op.create_index("ix_weekly_metrics_upload_id", "weekly_metrics", ["upload_id"])


def downgrade() -> None:
    # The old schema requires an office for every upload. If one was removed,
    # PostgreSQL will stop the downgrade instead of discarding its history.
    op.alter_column("uploads", "office_id", existing_type=sa.Integer(), nullable=False)
    op.drop_constraint("uploads_office_id_fkey", "uploads", type_="foreignkey")
    op.create_foreign_key(
        "uploads_office_id_fkey", "uploads", "offices", ["office_id"], ["id"]
    )
    op.drop_index("ix_weekly_metrics_upload_id", table_name="weekly_metrics")
    op.drop_constraint("weekly_metrics_upload_id_fkey", "weekly_metrics", type_="foreignkey")
    op.drop_column("weekly_metrics", "upload_id")
    op.drop_column("uploads", "rows_inserted")
    op.drop_column("uploads", "uploader_username")
    op.drop_column("uploads", "office_name")
