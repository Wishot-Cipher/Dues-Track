-- Migration 156: archive for result sheets and dues.
--
-- Archive means "out of the way, nothing lost":
--   * A result sheet stays downloadable by the class, but leaves the main list. Members can open
--     "Archived" to see it again. Reps archive one sheet, or a whole session at once.
--   * A due is hidden from the admin list and kept inactive, so members cannot pay it. Payment
--     history, audit and receipts are untouched. Activating it again brings it back.
-- Nothing is deleted and no stored file is touched.
--
-- Who may archive a sheet: the same people who may edit it (class rep, class-level managers, and the
-- uploader if they are still allowed to upload), via _results_can_edit_sheet from migration 155.
-- Archive RPCs are server-function only (service_role), like delete.

BEGIN;

-- 1. Result sheets ------------------------------------------------------------
ALTER TABLE public.result_sheets
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES public.organization_members(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_result_sheets_archived
  ON public.result_sheets (group_id, session_label, semester)
  WHERE deleted_at IS NULL AND archived_at IS NOT NULL;

-- list_result_sheets gains p_archived ('active' default | 'archived' | 'all'). The old signature is dropped
-- first: leaving both would make named-argument calls ambiguous.
DROP FUNCTION IF EXISTS public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER);

CREATE OR REPLACE FUNCTION public.list_result_sheets(
  p_member_id UUID,
  p_group_id  UUID,
  p_level     TEXT    DEFAULT NULL,
  p_semester  INTEGER DEFAULT NULL,
  p_session   TEXT    DEFAULT NULL,
  p_limit     INTEGER DEFAULT 200,
  p_archived  TEXT    DEFAULT 'active'
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_rows JSONB; v_archived_count INTEGER;
BEGIN
  IF NOT public.results_can_view(p_member_id, p_group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Results are only visible to members of this class.');
  END IF;
  IF COALESCE(p_archived, 'active') NOT IN ('active', 'archived', 'all') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unknown archive filter.');
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.posted_at DESC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT s.id, s.title, s.course_code, s.level, s.semester, s.session_label, s.result_type,
           s.size_bytes, s.page_count, s.note, s.posted_at, s.archived_at,
           om.full_name AS uploaded_by_name,
           (s.uploaded_by = p_member_id) AS is_mine
    FROM public.result_sheets s
    LEFT JOIN public.organization_members om ON om.id = s.uploaded_by
    WHERE s.group_id = p_group_id
      AND s.deleted_at IS NULL
      AND (p_level    IS NULL OR s.level = p_level)
      AND (p_semester IS NULL OR s.semester = p_semester)
      AND (p_session  IS NULL OR s.session_label = p_session)
      AND (   COALESCE(p_archived, 'active') = 'all'
           OR (COALESCE(p_archived, 'active') = 'active'   AND s.archived_at IS NULL)
           OR (COALESCE(p_archived, 'active') = 'archived' AND s.archived_at IS NOT NULL))
    ORDER BY s.posted_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500)
  ) t;

  SELECT COUNT(*) INTO v_archived_count
  FROM public.result_sheets s
  WHERE s.group_id = p_group_id AND s.deleted_at IS NULL AND s.archived_at IS NOT NULL;

  RETURN jsonb_build_object('ok', TRUE, 'sheets', v_rows, 'archived_count', v_archived_count);
END $$;

GRANT EXECUTE ON FUNCTION public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER, TEXT)
  TO anon, authenticated, service_role;

-- Archive or restore one sheet. Idempotent.
CREATE OR REPLACE FUNCTION public.archive_result_sheet(
  p_member_id UUID, p_sheet_id UUID, p_archive BOOLEAN DEFAULT TRUE
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.result_sheets WHERE id = p_sheet_id AND deleted_at IS NULL) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Sheet not found.');
  END IF;
  IF NOT public._results_can_edit_sheet(p_member_id, p_sheet_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You cannot archive this sheet.');
  END IF;

  UPDATE public.result_sheets
  SET archived_at = CASE WHEN COALESCE(p_archive, TRUE) THEN COALESCE(archived_at, NOW()) ELSE NULL END,
      archived_by = CASE WHEN COALESCE(p_archive, TRUE) THEN COALESCE(archived_by, p_member_id) ELSE NULL END
  WHERE id = p_sheet_id AND deleted_at IS NULL;

  RETURN jsonb_build_object('ok', TRUE, 'archived', COALESCE(p_archive, TRUE));
END $$;

-- Archive or restore every live sheet of one session in one class (for example last year's results).
CREATE OR REPLACE FUNCTION public.archive_result_sheets_for_session(
  p_member_id UUID, p_group_id UUID, p_session TEXT, p_archive BOOLEAN DEFAULT TRUE
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_changed INTEGER;
BEGIN
  IF p_session IS NULL OR p_session !~ '^[0-9]{4}/[0-9]{4}$' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Choose a session such as 2024/2025.');
  END IF;
  IF NOT (public.results_is_class_exec(p_member_id, p_group_id)
          OR public.can_manage_group_level(p_member_id, p_group_id)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Only the class rep or a class manager can archive a whole session.');
  END IF;

  UPDATE public.result_sheets s
  SET archived_at = CASE WHEN COALESCE(p_archive, TRUE) THEN NOW() ELSE NULL END,
      archived_by = CASE WHEN COALESCE(p_archive, TRUE) THEN p_member_id ELSE NULL END
  WHERE s.group_id = p_group_id
    AND s.session_label = p_session
    AND s.deleted_at IS NULL
    AND ((s.archived_at IS NULL) = COALESCE(p_archive, TRUE));
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  RETURN jsonb_build_object('ok', TRUE, 'changed', v_changed);
END $$;

REVOKE ALL ON FUNCTION public.archive_result_sheet(UUID, UUID, BOOLEAN)                   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.archive_result_sheets_for_session(UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_result_sheet(UUID, UUID, BOOLEAN)                   TO service_role;
GRANT EXECUTE ON FUNCTION public.archive_result_sheets_for_session(UUID, UUID, TEXT, BOOLEAN) TO service_role;

-- 2. Dues ---------------------------------------------------------------------
ALTER TABLE public.payment_types ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

-- An archived due can never be active, so members cannot pay it even if a client forgets to deactivate it.
ALTER TABLE public.payment_types DROP CONSTRAINT IF EXISTS payment_types_archived_inactive;
ALTER TABLE public.payment_types
  ADD CONSTRAINT payment_types_archived_inactive CHECK (archived_at IS NULL OR is_active = FALSE);

CREATE INDEX IF NOT EXISTS idx_payment_types_archived
  ON public.payment_types (organization_id, archived_at)
  WHERE archived_at IS NOT NULL;

COMMIT;
