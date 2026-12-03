BEGIN;

CREATE TABLE public.engineering_drawings (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES public.projects(id),
  quotation_id uuid REFERENCES public.quotations(id),
  quotation_version integer,
  CHECK ((quotation_id IS NULL) = (quotation_version IS NULL)),
  submitter_id uuid NOT NULL REFERENCES public.users(id),
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL CHECK (status IN ('review','ready','sent','returned','accepted','complete')),
  drive_id text NOT NULL,
  drive_version text NOT NULL,
  file_name text NOT NULL,
  content bytea NOT NULL CHECK (octet_length(content) BETWEEN 5 AND 20971520),
  checklist jsonb NOT NULL CHECK (jsonb_typeof(checklist) = 'array'),
  events jsonb NOT NULL CHECK (jsonb_typeof(events) = 'array'),
  UNIQUE(project_id,version),
  UNIQUE(project_id,drive_id,drive_version)
);
CREATE INDEX engineering_drawings_order ON public.engineering_drawings(quotation_id) WHERE quotation_id IS NOT NULL;
CREATE INDEX engineering_drawings_submitter ON public.engineering_drawings(submitter_id);
ALTER TABLE public.engineering_drawings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.engineering_drawings FROM PUBLIC,anon,authenticated;
COMMIT;
