-- A delivery can record up to 20 email addresses separated by comma and space.
ALTER TABLE public.quotation_customer_deliveries
  DROP CONSTRAINT IF EXISTS quotation_customer_deliveries_recipient_check,
  ADD CONSTRAINT quotation_customer_deliveries_recipient_check
    CHECK (length(btrim(recipient)) BETWEEN 1 AND 5118);
