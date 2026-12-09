# Project execution matrix

Apply the adjacent SQL before deploying the backend. It adds `project_execution_marks`
(one row per apartment and work item: `done` or `na`, who and when) and `project_execution_team`
(the employees a manager approved to tick items in a building). The stage and item list is fixed in
code (`project-execution.constant.ts`); custom per-project stages are not supported yet.
Rolling back is dropping both tables; nothing else depends on them.
