-- Collection state of a building (prototype H2): stage chip (execution / collection / claim / finished),
-- the person handling the collection and the next follow-up date. All nullable, set from the finance page.
BEGIN;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS collection_stage varchar(20),
  ADD COLUMN IF NOT EXISTS collection_handler varchar(100),
  ADD COLUMN IF NOT EXISTS collection_follow_up_on date;

ALTER TABLE public.projects
  ADD CONSTRAINT chk_projects_collection_stage
  CHECK (collection_stage IS NULL OR collection_stage IN ('execution', 'collection', 'claim', 'finished'));

COMMENT ON COLUMN public.projects.collection_stage IS 'Collection stage chip: execution, collection, claim or finished; null when not set';
COMMENT ON COLUMN public.projects.collection_handler IS 'Name of the person handling the collection for this building';
COMMENT ON COLUMN public.projects.collection_follow_up_on IS 'Next collection follow-up date';

COMMIT;
