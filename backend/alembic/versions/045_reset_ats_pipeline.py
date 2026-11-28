"""No-op placeholder for an already-applied one-off data reset.

This revision originally reset the ATS pipeline of the 'meagle360-corp' tenant
(applications back to "Applied", stage history / activity log deleted, resume
parse and match-score data cleared). That reset has already run on the live
database, which is stamped at this revision.

The file is kept only so Alembic can locate the revision; do not delete it.
upgrade() is intentionally empty so running `alembic upgrade head` on a fresh
database does not wipe that tenant's ATS data again.

Revision ID: 045_reset_ats_pipeline
Revises: 044_application_declared_skills
Create Date: 2026-11-28
"""

revision = "045_reset_ats_pipeline"
down_revision = "044_application_declared_skills"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Intentionally empty: the one-off data reset already ran on the live DB.
    pass


def downgrade() -> None:
    pass
