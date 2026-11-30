"""departments: every metric belongs to an office, users can have one

Deletes weekly_metrics rows that have no office (uploaded before departments
existed), then makes office_id required. Duplicate checks are now per office,
backed by a unique constraint. Users get an optional office_id; contributors are
required to have one, which the API enforces.

Revision ID: a9e4c2d17f55
Revises: 7d3f1a2b9c40
Create Date: 2026-11-29 16:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a9e4c2d17f55'
down_revision: Union[str, Sequence[str], None] = '7d3f1a2b9c40'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute("DELETE FROM weekly_metrics WHERE office_id IS NULL")
    op.alter_column('weekly_metrics', 'office_id', existing_type=sa.Integer(), nullable=False)
    op.create_unique_constraint(
        'uq_weekly_metrics_office_week_group_metric',
        'weekly_metrics',
        ['office_id', 'week_start', 'demographic_group', 'metric'],
    )

    op.add_column('users', sa.Column('office_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_users_office_id', 'users', 'offices', ['office_id'], ['id'])


def downgrade() -> None:
    """Downgrade schema. The deleted metrics rows are not restored."""
    op.drop_constraint('fk_users_office_id', 'users', type_='foreignkey')
    op.drop_column('users', 'office_id')

    op.drop_constraint('uq_weekly_metrics_office_week_group_metric', 'weekly_metrics', type_='unique')
    op.alter_column('weekly_metrics', 'office_id', existing_type=sa.Integer(), nullable=True)
