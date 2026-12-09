# Quotation developer percent

Apply the adjacent SQL before deploying the backend. Adds `quotations.developer_percent` (0 ≤ x < 100, default 0).
With a percent set, every non-credit line is priced `price ÷ (1 − X%)`, pipe lines are a fixed 150, and a line with a
negative quantity is a standard-equipment credit at 50% of its price with no developer share. The stored line
price (`quoted_price`) is unchanged; the grossed-up price is computed for totals, the PDF and the export.
Rolling back is dropping the column.
