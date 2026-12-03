# Apartment quotation offer type

Apply the SQL migration before starting the backend revision that reads
`quotations.apartment_offer_type`. Existing rows have no offer type. Saving a draft
can record standard or upgrade for its current apartment. Changing the linked
project clears the document's prior selection.
