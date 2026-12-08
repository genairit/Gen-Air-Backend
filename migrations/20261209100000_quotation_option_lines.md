# Quotation option lines

Apply the adjacent SQL before deploying the backend; the new code accepts a quantity of 0 on a quote line.
The check on `quotation_items.quantity` changes from `> 0` to `>= 0`; nothing else changes.
Rolling the app back is safe while no line has quantity 0. Restoring the old check requires deleting or
fixing those lines first.
