# Quotation draft reminder

Apply the adjacent SQL before deploying the backend. Adds nullable `quotations.remind_at`. A draft owner who
leaves a draft "for later" sets it to now + 3 days; the stale-draft follow-up uses it instead of `updated_at`.
Saving the quotation clears it. Rolling back is dropping the column.
