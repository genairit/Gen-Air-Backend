# Customer default sale type

Apply the adjacent SQL before deploying the backend. Adds nullable `customers.sale_type`. When set, a new quotation
for the customer starts with that sale type (before the last quote's type and the contractor / building rules).
Rolling back is dropping the column and its check.
