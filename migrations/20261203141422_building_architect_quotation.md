# Building quotation from architect material

One internal link associates a residential building with the draft opened by its first architect-plan upload. The unique project key and transaction lock make subsequent uploads and concurrent requests reuse the same draft. The link preserves the Drive file IDs that triggered or supplemented that draft.

Apply before deploying the backend that handles the upload. There is no backfill. Existing records and uploads outside the architect folder retain their current behavior. The table is accessed through the backend database connection and has no Data API grants for app users. Retain the table on application rollback so the draft association survives redeployment.
