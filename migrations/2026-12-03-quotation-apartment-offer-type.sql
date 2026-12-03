ALTER TABLE public.quotations
  ADD COLUMN apartment_offer_type text
    CHECK (apartment_offer_type IN ('standard', 'upgrade'));
