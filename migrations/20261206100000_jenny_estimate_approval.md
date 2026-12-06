# Jenny estimates and engineer approval

Apply the adjacent SQL before deploying the backend. The new worker uses distinct queue states so an older worker overlapping the deployment cannot claim an estimate-only job. Existing quotation-backed jobs, evidence, links and documents remain in place. A fresh request creates a separate estimate. Commercial alternatives each retain an independent estimate ID. The estimate ID is reserved before document creation so it has no foreign key.

Direct engineer approval freezes the estimate revision without requiring a sketch PDF. The approved revision holds the quotation link. Rolling the app back leaves pending estimate-only work for an upgraded worker. Keep the schema in place during application rollback. Restoring the former constraints requires reconciling rows without quotations or sketch PDFs.
