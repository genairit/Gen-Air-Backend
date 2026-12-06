# Automatic and explicit project tasks

Every project (standalone project, building, apartment, including an apartment created through Excel import) automatically receives exactly one quotation task ("הצעת מחיר הזמנה") and one planning task ("תכנית") in the same transaction as the project. Tasks are unassigned and have no due date. This supersedes the "explicit only" behavior of task #147; the explicit entry points below remain.

Existing projects were backfilled by `migrations/20261206160000_auto_project_tasks.sql`, which also widens `tasks.title` to 218 characters for the longer labels.

An authorized user creates a task through `POST /task` with a project ID and `taskType` of `general`, `quotation`, or `planning`. If omitted, `taskType` defaults to `general`. The server requires `tasks.create`, and assignment additionally requires `tasks.assign`. A protected type (quotation or planning) occupies one lifetime slot for its project, enforced by the `uq_tasks_project_protected_type` database index, including completed and soft-deleted rows. Because both slots are filled at project creation, manual creation of a protected task for a project returns conflict. Protected tasks retain their no-delete, no-relink, and no-type-change rules. General tasks remain unrestricted.

`GET /task/project/:projectId/protected` requires `tasks.create` and returns the occupied protected slots (ID, type and availability).

Rollback: deploy the previous application revision; created tasks may remain.
