-- Task types gain the prototype's order (הזמנה), BOQ (כתב כמויות) and billing (גבייה). Existing values keep their
-- meaning: quotation (הצעת מחיר / הזמנה), planning (תוכנית), general (כללי). The new types are not protected, so the
-- one-per-project unique index (quotation/planning only) does not apply to them.
-- Additive: three enum values. Apply BEFORE deploying the backend.

ALTER TYPE public.enum_tasks_task_type ADD VALUE IF NOT EXISTS 'order';
ALTER TYPE public.enum_tasks_task_type ADD VALUE IF NOT EXISTS 'boq';
ALTER TYPE public.enum_tasks_task_type ADD VALUE IF NOT EXISTS 'billing';
