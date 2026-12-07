# Project payment milestones

Apply the adjacent SQL before deploying the backend. It adds one table and changes no existing rows.

- `project_payment_milestones`: the collection stages of a building (position, percent of the developer order total, label, reached flag). The backend replaces a building's whole list on save, so rows are hard deleted and not soft deleted.
- Amounts are not stored: each stage amount is the order total times its percent, and the amount to collect now is computed from the reached stages.

Rollback: `DROP TABLE public.project_payment_milestones;` after exporting the rows if they matter.
