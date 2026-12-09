# Activity log note kind

Adds `activity_logs.kind` (`event` default, or `note`). Rows on the `project` entity are backfilled as notes
(only the add-note action wrote them). Notes can be edited or deleted by their author or `settings.manage`;
events cannot. Apply before deploying the backend. Rollback: `ALTER TABLE activity_logs DROP COLUMN kind`.
