# Automatic quotation and planning tasks per project

Apply the adjacent SQL **before** deploying the backend. It widens `tasks.title` to `VARCHAR(218)` (the new
task labels "הצעת מחיר הזמנה" and "תכנית" plus a maximum-length project name no longer fit in 212) and
backfills one quotation and one planning task for every non-deleted project that lacks one. Backfilled tasks
are unassigned, have no due date, and are created by the oldest active user. The script is idempotent: the
unique index `uq_tasks_project_protected_type` counts soft-deleted rows, so a type is never created twice.

After this, project creation (including apartments created by Excel import) creates both tasks in the same
transaction. Rollback: deploy the previous backend; created tasks may be left in place.
