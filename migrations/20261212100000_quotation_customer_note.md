# Quotation customer note

Apply the adjacent SQL before deploying the backend. Adds `quotations.customer_note` (default empty).
A quote produced from a BOQ estimate starts with the scope wording; the editor can change it, and a
non-empty note is sent to the PDF worker as `customerNote` and printed as a "הערות" section.
Deploy the Gen-Air-Worker release that reads `customerNote` first; an older worker ignores the field,
so the note simply does not print until it is released.
Rolling back is dropping the column.
