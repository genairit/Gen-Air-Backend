# Per-building execution stages

Apply the adjacent SQL before deploying the backend. It adds `project_execution_terms`
(one row per building: the stages as jsonb, who edited and when). A building without a row keeps the
default stages from `project-execution.constant.ts`. Rolling back is dropping the table; buildings
fall back to the defaults (marks of custom items stay in `project_execution_marks`, unseen).
