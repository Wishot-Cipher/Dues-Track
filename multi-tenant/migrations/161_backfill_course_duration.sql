-- 161: give existing classes a programme length so Results offers every level
-- (Engineering 500L, Medicine 600L, ...). Until now the setup wizard never saved one,
-- so Results fell back to 4 years for everybody.
--
-- Only classes with course_duration IS NULL are touched; anything a class rep set is kept.
-- The length is inferred from the parent department/faculty name, then the class name.
-- Reps can still correct it from the class settings (Level manager).
BEGIN;

WITH guess AS (
  SELECT g.id,
    CASE
      WHEN lower(concat_ws(' ', g.name, p.name, pp.name)) ~ '(medicine and surgery|dentistry|veterinary|mbbs|bds|dvm)' THEN 6
      WHEN lower(concat_ws(' ', g.name, p.name, pp.name)) ~ '(engineering|architecture|law|pharmacy|nursing|medical laboratory|radiograph|quantity surveying|building|medical rehabilitation|physiotherapy|optometry)' THEN 5
      ELSE 4
    END AS years
  FROM public.organization_groups g
  LEFT JOIN public.organization_groups p  ON p.id  = g.parent_group_id
  LEFT JOIN public.organization_groups pp ON pp.id = p.parent_group_id
  WHERE g.course_duration IS NULL
    AND g.current_level ~ '^[1-9]00L$'
)
UPDATE public.organization_groups g
SET course_duration = guess.years
FROM guess
WHERE g.id = guess.id
  AND guess.years > 4;   -- 4 is already the fallback, so only the longer programmes need a value

COMMIT;
