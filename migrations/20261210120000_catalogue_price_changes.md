# Catalogue bulk price change log

Apply the adjacent SQL before deploying the backend. `catalogue_price_changes` records each bulk percent
change of catalogue prices (filters, percent, rounding, item count, and the old and new price of every
item) so the change log can be shown and the latest change undone. Prices already copied into quotations
are not touched. Rolling back is dropping the table; prices stay as last set.
