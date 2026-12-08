# Project questionnaire

Apply the adjacent SQL before deploying the backend. It only adds `project_questionnaires`
(one row per building: `answers` jsonb with the fixed questions, plus who and when). Rolling back
is `DROP TABLE project_questionnaires`; the app does not depend on it for anything else.
