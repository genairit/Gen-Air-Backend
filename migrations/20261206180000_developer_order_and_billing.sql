-- Developer order (הזמנת יזם) and billing, ported from the engineering prototype.
-- Apply BEFORE deploying the backend. Every new column is nullable, so existing rows are untouched.

-- 'renter' (השכרה): ALTER TYPE ... ADD VALUE cannot be used inside the transaction that then
-- references the new value, so it runs on its own, before BEGIN.
ALTER TYPE public.enum_projects_apartment_ownership ADD VALUE IF NOT EXISTS 'renter';

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.projects
  -- building (project) level
  ADD COLUMN developer_profit_pct numeric,
  ADD COLUMN developer_payment_terms varchar(500),
  ADD COLUMN developer_retention_terms varchar(500),
  ADD COLUMN developer_insurance_terms varchar(500),
  ADD COLUMN tenant_sheet_url varchar(2000),
  -- apartment level
  ADD COLUMN developer_agreed_price numeric,
  ADD COLUMN customer_building varchar(10);

ALTER TABLE public.projects
  ADD CONSTRAINT chk_projects_developer_agreed_price
    CHECK (developer_agreed_price IS NULL OR (developer_agreed_price >= 0 AND developer_agreed_price < 1e12 AND scale(developer_agreed_price) <= 2)),
  ADD CONSTRAINT chk_projects_developer_profit_pct
    CHECK (developer_profit_pct IS NULL OR (developer_profit_pct >= 0 AND developer_profit_pct <= 100 AND scale(developer_profit_pct) <= 2)),
  -- building-level fields live on buildings only (parent_project_id IS NULL)
  ADD CONSTRAINT chk_projects_developer_building_scope
    CHECK (parent_project_id IS NULL OR (
      developer_profit_pct IS NULL AND developer_payment_terms IS NULL
      AND developer_retention_terms IS NULL AND developer_insurance_terms IS NULL AND tenant_sheet_url IS NULL)),
  -- apartment-level fields live on apartments only
  ADD CONSTRAINT chk_projects_developer_apartment_scope
    CHECK (parent_project_id IS NOT NULL OR (developer_agreed_price IS NULL AND customer_building IS NULL));

-- The existing ownership CHECK only allows landowner/buyer; extend it with renter.
ALTER TABLE public.projects DROP CONSTRAINT chk_projects_apartment_ownership;
ALTER TABLE public.projects ADD CONSTRAINT chk_projects_apartment_ownership
  CHECK (apartment_ownership IS NULL OR apartment_ownership::text IN ('landowner', 'buyer', 'renter'));

-- Partial bills (חשבונות חלקיים) of a building.
CREATE TABLE public.project_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id),
  details varchar(300) NOT NULL,
  bill_date date,
  submitted_amount numeric CHECK (submitted_amount IS NULL OR (submitted_amount >= 0 AND scale(submitted_amount) <= 2)),
  paid_amount numeric CHECK (paid_amount IS NULL OR (paid_amount >= 0 AND scale(paid_amount) <= 2)),
  status varchar(60) NOT NULL DEFAULT 'ממתין לאישור',
  approved_at date,
  paid_at date,
  deal_no varchar(60),
  tax_invoice_no varchar(60),
  receipt_no varchar(60),
  notes varchar(1000),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  deleted_at timestamptz(3)
);
CREATE INDEX idx_project_bills_project_id ON public.project_bills (project_id) WHERE deleted_at IS NULL;

ALTER TABLE public.project_bills ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_bills FROM PUBLIC, anon, authenticated;

-- Developer orders (הזמנות יזם) of a building. A building can have several; exactly one is the main order.
CREATE TABLE public.project_developer_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id),
  amount numeric NOT NULL CHECK (amount >= 0 AND amount < 1e12 AND scale(amount) <= 2),
  order_date date,
  reference varchar(60),
  notes varchar(500),
  is_main boolean NOT NULL DEFAULT false,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  deleted_at timestamptz(3)
);
CREATE INDEX idx_project_developer_orders_project_id ON public.project_developer_orders (project_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_project_developer_orders_main ON public.project_developer_orders (project_id) WHERE is_main AND deleted_at IS NULL;

ALTER TABLE public.project_developer_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_developer_orders FROM PUBLIC, anon, authenticated;

COMMIT;
