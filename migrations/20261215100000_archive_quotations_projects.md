# Archive quotations and projects

Apply the adjacent SQL before deploying the backend. Adds nullable `quotations.archived_at` and
`projects.archived_at`. Lists and counts hide archived rows unless `archived=true` is asked for; an archived
quotation cannot be saved until it is restored. Rolling back is dropping the two columns.
