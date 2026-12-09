-- User profiles: the per-employee attributes of the engineering workflow — mail signature (text + image link)
-- and the consultant / quote-approver / plan-approver flags. One optional row per user. Additive: one new table.
-- Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.user_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.users(id),
  signature_text varchar(1000),
  signature_image_url varchar(500),
  is_consultant boolean NOT NULL DEFAULT false,
  is_quote_approver boolean NOT NULL DEFAULT false,
  is_plan_approver boolean NOT NULL DEFAULT false,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_profiles FROM PUBLIC, anon, authenticated;

COMMIT;
