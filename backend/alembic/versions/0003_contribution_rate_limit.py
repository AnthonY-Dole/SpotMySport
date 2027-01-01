"""contribution rate limiting

Revision ID: 0003_contribution_rate_limit
Revises: 0002_admin_contributions
Create Date: 2027-01-01
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003_contribution_rate_limit"
down_revision: str | None = "0002_admin_contributions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("contributions", sa.Column("submitter_hash", sa.Text(), nullable=True))
    op.create_index(
        "ix_contributions_submitter_created_at",
        "contributions",
        ["submitter_hash", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_contributions_submitter_created_at", table_name="contributions")
    op.drop_column("contributions", "submitter_hash")
