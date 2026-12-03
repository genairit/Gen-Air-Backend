# Engineering file work areas

Apply the accompanying SQL to each environment before deploying the backend. The engineering summary also reads the quotation customer delivery and engineering drawing tables and the task follow-up columns. Apply those companion migrations in the same rollout, then deploy the frontend after the backend.

Existing project quotation and planning tasks retain their identifiers and history. Existing general tasks default to ordinary tasks with an empty checklist. Starting the general work area creates a separate project task with a unique project index.

Verify by opening a project and an apartment, starting the general area twice and checking that both requests return one task ID. Add two checklist items and confirm each survives refresh. On application rollback, keep the additive columns and index so newly recorded checklists stay available when the feature returns.
