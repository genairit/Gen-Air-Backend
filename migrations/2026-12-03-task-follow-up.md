# Task follow-up dates

Apply `2026-12-03-task-follow-up.sql` before deploying the updated backend. The transaction adds nullable respondent and follow-up fields. Existing active tasks waiting for a response receive a follow-up three days after their last update. Their respondent stays blank until an engineer records it. The script can be rerun.

Verify that an engineer can enter the waiting status, reschedule the follow-up, and leave the waiting status. The final transition clears both fields. An application rollback can retain the added columns and their data.
