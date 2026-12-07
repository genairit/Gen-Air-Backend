# Developer order and billing

Apply the adjacent SQL before deploying the backend. All new `projects` columns are nullable; no row changes.

- `projects` building level: `developer_profit_pct`, `developer_payment_terms`, `developer_retention_terms`, `developer_insurance_terms`, `tenant_sheet_url`.
- `projects` apartment level: `developer_agreed_price`, `customer_building`.
- `apartment_ownership` gains `renter` (השכרה). `chk_projects_apartment_ownership` is recreated to allow it.
- New table `project_developer_orders`: the developer orders (הזמנות יזם) of a building, soft deleted. A building can have several; at most one is the main order (partial unique index). The building's developer order total is the sum of its orders.
- New table `project_bills` (partial bills of a building, soft deleted). Paid and balance are computed from it, not stored.
- Scope CHECKs keep building fields off apartments and apartment fields off buildings.

Not changed here: the unique index `uq_projects_parent_apartment` still means one apartment number per building. `customer_building` is informational until apartment naming and duplicate checks learn about buildings.

Rollback: export populated values first. Removing the `renter` enum value is not supported by Postgres; keep it and unset rows instead.
