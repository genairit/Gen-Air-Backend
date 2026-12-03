-- Internal review and approval may publish distinct quotation revisions in the same cycle.
DROP INDEX IF EXISTS public.quotation_publication_stage;
CREATE UNIQUE INDEX IF NOT EXISTS quotation_publication_revision ON public.quotation_publication_operations(cycle_id,source_version) WHERE kind IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.quotation_customer_deliveries (
  quotation_id uuid NOT NULL REFERENCES public.quotations(id),
  source_version integer NOT NULL CHECK(source_version > 0),
  publication_operation_id uuid NOT NULL UNIQUE REFERENCES public.quotation_publication_operations(id),
  recipient text NOT NULL CHECK(length(btrim(recipient)) BETWEEN 1 AND 254),
  sent_at timestamptz NOT NULL DEFAULT now(),
  sent_by uuid NOT NULL REFERENCES public.users(id),
  follow_up_at timestamptz NOT NULL DEFAULT (now() + interval '3 days'),
  accepted_at timestamptz,
  accepted_by uuid REFERENCES public.users(id),
  CHECK ((accepted_at IS NULL) = (accepted_by IS NULL)),
  PRIMARY KEY(quotation_id, source_version)
);
-- Persist the external side-effect boundary independently of the final delivery record.
CREATE TABLE IF NOT EXISTS public.quotation_customer_mail_attempts (
  quotation_id uuid NOT NULL REFERENCES public.quotations(id),
  source_version integer NOT NULL,
  request_id uuid PRIMARY KEY,
  recipient text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  nondelivery_verified_at timestamptz,
  nondelivery_verified_by uuid REFERENCES public.users(id),
  CHECK ((nondelivery_verified_at IS NULL) = (nondelivery_verified_by IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS quotation_customer_mail_active ON public.quotation_customer_mail_attempts(quotation_id,source_version) WHERE nondelivery_verified_at IS NULL;
ALTER TABLE public.quotation_customer_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_customer_mail_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quotation_customer_deliveries, public.quotation_customer_mail_attempts FROM PUBLIC,anon,authenticated;
