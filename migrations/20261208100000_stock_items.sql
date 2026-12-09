-- Warehouse stock (מלאי במחסן): item code, description, quantity, unit, location and notes. Read-only in the app for
-- now; rows are loaded by an administrator. Additive: one new table. Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.stock_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(200) NOT NULL,
  description varchar(1000) NOT NULL DEFAULT '',
  quantity numeric(14,3),
  unit varchar(40) NOT NULL DEFAULT '',
  location varchar(200) NOT NULL DEFAULT '',
  notes varchar(1000) NOT NULL DEFAULT '',
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_stock_items_code ON public.stock_items (code);

ALTER TABLE public.stock_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stock_items FROM PUBLIC, anon, authenticated;

COMMIT;
