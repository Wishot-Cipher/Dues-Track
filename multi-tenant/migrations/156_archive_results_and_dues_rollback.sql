-- Rollback for migration 156: removes archive support.
-- Archived sheets and dues return to their normal state (nothing is lost); archive timestamps are dropped.
BEGIN;

UPDATE public.payment_types SET archived_at = NULL WHERE archived_at IS NOT NULL;
ALTER TABLE public.payment_types DROP CONSTRAINT IF EXISTS payment_types_archived_inactive;
DROP INDEX IF EXISTS public.idx_payment_types_archived;
ALTER TABLE public.payment_types DROP COLUMN IF EXISTS archived_at;

DROP FUNCTION IF EXISTS public.archive_result_sheets_for_session(UUID, UUID, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.archive_result_sheet(UUID, UUID, BOOLEAN);
DROP FUNCTION IF EXISTS public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER, TEXT);

-- Restored from migration 153: list a class's sheets (never returns the storage key).
CREATE OR REPLACE FUNCTION public.list_result_sheets(
  p_member_id UUID,
  p_group_id  UUID,
  p_level     TEXT    DEFAULT NULL,
  p_semester  INTEGER DEFAULT NULL,
  p_session   TEXT    DEFAULT NULL,
  p_limit     INTEGER DEFAULT 200
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_rows JSONB;
BEGIN
  IF NOT public.results_can_view(p_member_id, p_group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Results are only visible to members of this class.');
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.posted_at DESC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT s.id, s.title, s.course_code, s.level, s.semester, s.session_label, s.result_type,
           s.size_bytes, s.page_count, s.note, s.posted_at,
           om.full_name AS uploaded_by_name,
           (s.uploaded_by = p_member_id) AS is_mine
    FROM public.result_sheets s
    LEFT JOIN public.organization_members om ON om.id = s.uploaded_by
    WHERE s.group_id = p_group_id
      AND s.deleted_at IS NULL
      AND (p_level    IS NULL OR s.level = p_level)
      AND (p_semester IS NULL OR s.semester = p_semester)
      AND (p_session  IS NULL OR s.session_label = p_session)
    ORDER BY s.posted_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500)
  ) t;

  RETURN jsonb_build_object('ok', TRUE, 'sheets', v_rows);
END $$;

GRANT EXECUTE ON FUNCTION public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER)
  TO anon, authenticated, service_role;

DROP INDEX IF EXISTS public.idx_result_sheets_archived;
ALTER TABLE public.result_sheets DROP COLUMN IF EXISTS archived_by, DROP COLUMN IF EXISTS archived_at;

COMMIT;
