# Engineering drawing revisions

Apply the quotation customer delivery migration and `2026-12-03-engineering-drawings.sql` before enabling the engineering workspace. Each project or apartment starts with an empty revision history. Existing execution-plan records retain their separate lifecycle.

Each submission snapshots a project-scoped PDF (up to 20 MiB) and its Drive version. Project and revision metadata queries omit the PDF bytes. The backend uses the established project, Drive and drawing permissions; application clients have no direct table grants. Keep this table when rolling back the application so previously submitted files and decisions remain recoverable.
