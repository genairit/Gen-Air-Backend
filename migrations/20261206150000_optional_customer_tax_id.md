# Optional customer tax ID

Apply the adjacent SQL before deploying the backend; the new code writes NULL into `customers.tax_id`.
The 9-digit check and the unique index on non-deleted customers are unchanged, and both permit NULL.
Rolling the app back is safe while no customer has a NULL tax ID. Restoring NOT NULL requires giving those customers a tax ID first.
