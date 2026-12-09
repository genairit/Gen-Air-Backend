-- A BOQ estimate remembers the draft quotation it produced, so producing again updates that draft.
ALTER TABLE project_boq_estimates
  ADD COLUMN quotation_id uuid REFERENCES quotations(id) ON DELETE SET NULL;

COMMENT ON COLUMN project_boq_estimates.quotation_id IS 'Draft quotation produced from this estimate; null until one is produced or after it is deleted';
