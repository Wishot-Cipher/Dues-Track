-- Results Vault management and reporting.
BEGIN;

CREATE TABLE IF NOT EXISTS public.result_sheet_reports (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  group_id        UUID NOT NULL REFERENCES public.organization_groups(id) ON DELETE CASCADE,
  sheet_id        UUID NOT NULL REFERENCES public.result_sheets(id) ON DELETE CASCADE,
  reporter_id     UUID REFERENCES public.organization_members(id) ON DELETE SET NULL,
  category        TEXT NOT NULL CHECK (category IN ('incorrect_results', 'inappropriate_content')),
  details         TEXT NOT NULL DEFAULT '' CHECK (char_length(details) <= 1000),
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  handled_at      TIMESTAMPTZ,
  handled_by      UUID REFERENCES public.organization_members(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_result_sheet_reports_open
  ON public.result_sheet_reports (sheet_id, reporter_id, category)
  WHERE status = 'open' AND reporter_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_result_sheet_reports_group
  ON public.result_sheet_reports (group_id, status, created_at DESC);

ALTER TABLE public.result_sheet_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS result_sheet_reports_service ON public.result_sheet_reports;
CREATE POLICY result_sheet_reports_service ON public.result_sheet_reports
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
REVOKE ALL ON public.result_sheet_reports FROM anon, authenticated;
GRANT ALL ON public.result_sheet_reports TO service_role;

CREATE TABLE IF NOT EXISTS public.result_sheet_replacement_uploads (
  upload_id   UUID PRIMARY KEY,
  sheet_id    UUID NOT NULL REFERENCES public.result_sheets(id) ON DELETE CASCADE,
  member_id   UUID NOT NULL REFERENCES public.organization_members(id) ON DELETE CASCADE,
  object_key  TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '24 hours'
);
CREATE INDEX IF NOT EXISTS idx_result_replacement_expiry
  ON public.result_sheet_replacement_uploads (expires_at);
ALTER TABLE public.result_sheet_replacement_uploads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS result_sheet_replacement_service ON public.result_sheet_replacement_uploads;
CREATE POLICY result_sheet_replacement_service ON public.result_sheet_replacement_uploads
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
REVOKE ALL ON public.result_sheet_replacement_uploads FROM anon, authenticated;
GRANT ALL ON public.result_sheet_replacement_uploads TO service_role;

CREATE OR REPLACE FUNCTION public._results_is_org_moderator(p_member_id UUID, p_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT p_member_id IS NOT NULL AND p_org_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.member_admins ma
    WHERE ma.member_id = p_member_id
      AND ma.organization_id = p_org_id
      AND ma.scope_level = 'org'
      AND ma.is_active = TRUE
      AND COALESCE(ma.verification_layer, 0) >= 3
      AND COALESCE(ma.can_manage_admins, FALSE) = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public._results_can_edit_sheet(p_member_id UUID, p_sheet_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.result_sheets s
    WHERE s.id = p_sheet_id AND s.deleted_at IS NULL
      AND (
        public.results_is_class_exec(p_member_id, s.group_id)
        OR public.can_manage_group_level(p_member_id, s.group_id)
        OR (s.uploaded_by = p_member_id AND public.results_can_upload(p_member_id, s.group_id))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public._results_validate_sheet_edit(
  p_group_id UUID,
  p_sheet_id UUID,
  p_level TEXT,
  p_semester INTEGER,
  p_session TEXT,
  p_size_bytes BIGINT
)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  g RECORD;
  v_level INTEGER;
  v_max_level INTEGER;
  v_used BIGINT;
  v_start INTEGER;
BEGIN
  SELECT organization_id, entry_year, current_level, course_duration, group_status
    INTO g FROM public.organization_groups WHERE id = p_group_id;
  IF NOT FOUND THEN RETURN 'Class not found.'; END IF;
  IF COALESCE(g.group_status, 'active') = 'archived' THEN
    RETURN 'This class is archived, so its results cannot be changed.';
  END IF;
  IF p_level IS NULL OR p_level !~ '^[1-9]00L$' THEN
    RETURN 'Pick a valid level, such as 300L.';
  END IF;
  v_level := substr(p_level, 1, 1)::INTEGER;
  v_max_level := GREATEST(
    COALESCE(g.course_duration, 6),
    CASE WHEN g.current_level ~ '^[1-9]00L$' THEN substr(g.current_level, 1, 1)::INTEGER ELSE 0 END
  );
  IF v_level > v_max_level THEN
    RETURN format('This programme runs %s years, so %sL is not a level for it.', v_max_level, v_level * 100);
  END IF;
  IF g.current_level ~ '^[1-9]00L$' AND v_level > substr(g.current_level, 1, 1)::INTEGER THEN
    RETURN format('Your class is at %s, so %s is not open yet.', g.current_level, p_level);
  END IF;
  IF p_semester IS NULL OR p_semester NOT BETWEEN 1 AND 3 THEN RETURN 'Pick the semester.'; END IF;
  IF p_session IS NULL OR p_session !~ '^[0-9]{4}/[0-9]{4}$' THEN
    RETURN 'Session must look like 2025/2026.';
  END IF;
  v_start := substr(p_session, 1, 4)::INTEGER;
  IF substr(p_session, 6, 4)::INTEGER <> v_start + 1 THEN
    RETURN 'Session years must follow each other, for example 2025/2026.';
  END IF;
  IF g.entry_year IS NOT NULL AND v_start < g.entry_year THEN
    RETURN format('That session starts before your class entered in %s.', g.entry_year);
  END IF;
  IF v_start > extract(year FROM now())::INTEGER + 1 THEN RETURN 'That session has not started yet.'; END IF;
  IF p_size_bytes IS NULL OR p_size_bytes < 1 OR p_size_bytes > 10485760 THEN
    RETURN 'The replacement file must be between 1 byte and 10 MB.';
  END IF;

  SELECT COALESCE(SUM(size_bytes), 0) INTO v_used
  FROM public.result_sheets
  WHERE group_id = p_group_id AND deleted_at IS NULL AND id <> p_sheet_id;
  IF v_used + p_size_bytes > public.results_class_quota_bytes() THEN
    RETURN 'Your class has used its results storage. Delete old sheets you no longer need, then try again.';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.authorize_result_sheet_replacement(
  p_member_id UUID,
  p_sheet_id UUID,
  p_upload_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  s RECORD;
  v_key TEXT;
BEGIN
  SELECT id, organization_id, group_id INTO s
  FROM public.result_sheets WHERE id = p_sheet_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Sheet not found.'); END IF;
  IF NOT public._results_can_edit_sheet(p_member_id, p_sheet_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You cannot edit this sheet.');
  END IF;
  IF p_upload_id IS NULL THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Missing replacement upload reference.'); END IF;
  SELECT object_key INTO v_key
  FROM public.result_sheet_replacement_uploads
  WHERE upload_id = p_upload_id AND sheet_id = p_sheet_id AND member_id = p_member_id
    AND expires_at > NOW();
  IF v_key IS NOT NULL THEN
    RETURN jsonb_build_object('ok', TRUE, 'object_key', v_key);
  END IF;
  IF EXISTS (SELECT 1 FROM public.result_sheet_replacement_uploads WHERE upload_id = p_upload_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This replacement upload reference is not valid.');
  END IF;
  v_key := 'results/' || s.organization_id::TEXT || '/' || s.group_id::TEXT || '/' || p_upload_id::TEXT || '.pdf';
  IF EXISTS (SELECT 1 FROM public.result_sheets WHERE object_key = v_key) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This replacement upload reference is already in use.');
  END IF;
  INSERT INTO public.result_sheet_replacement_uploads (upload_id, sheet_id, member_id, object_key)
  VALUES (p_upload_id, p_sheet_id, p_member_id, v_key);
  RETURN jsonb_build_object(
    'ok', TRUE,
    'object_key', v_key
  );
END $$;

CREATE OR REPLACE FUNCTION public.get_result_sheet_replacement(
  p_member_id UUID,
  p_sheet_id UUID,
  p_upload_id UUID
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_key TEXT;
BEGIN
  IF NOT public._results_can_edit_sheet(p_member_id, p_sheet_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You cannot edit this sheet.');
  END IF;
  SELECT object_key INTO v_key
  FROM public.result_sheet_replacement_uploads
  WHERE upload_id = p_upload_id AND sheet_id = p_sheet_id AND member_id = p_member_id
    AND expires_at > NOW();
  IF v_key IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Replacement upload expired. Choose the file again.');
  END IF;
  RETURN jsonb_build_object('ok', TRUE, 'object_key', v_key);
END $$;

CREATE OR REPLACE FUNCTION public.discard_result_sheet_replacement(
  p_member_id UUID,
  p_sheet_id UUID,
  p_upload_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_key TEXT;
BEGIN
  IF NOT public._results_can_edit_sheet(p_member_id, p_sheet_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You cannot edit this sheet.');
  END IF;
  SELECT object_key INTO v_key
  FROM public.result_sheet_replacement_uploads
  WHERE upload_id = p_upload_id AND sheet_id = p_sheet_id AND member_id = p_member_id;
  IF v_key IS NULL THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Replacement upload was not found.'); END IF;
  RETURN jsonb_build_object('ok', TRUE, 'object_key', v_key);
END $$;

CREATE OR REPLACE FUNCTION public.complete_result_sheet_replacement_discard(
  p_member_id UUID,
  p_sheet_id UUID,
  p_upload_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_count INTEGER;
BEGIN
  DELETE FROM public.result_sheet_replacement_uploads
  WHERE upload_id = p_upload_id AND sheet_id = p_sheet_id AND member_id = p_member_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('ok', v_count = 1);
END $$;

CREATE OR REPLACE FUNCTION public.update_result_sheet(
  p_member_id UUID,
  p_sheet_id UUID,
  p_title TEXT,
  p_course_code TEXT,
  p_level TEXT,
  p_semester INTEGER,
  p_session_label TEXT,
  p_result_type TEXT,
  p_note TEXT,
  p_upload_id UUID DEFAULT NULL,
  p_size_bytes BIGINT DEFAULT NULL,
  p_original_size_bytes BIGINT DEFAULT NULL,
  p_page_count INTEGER DEFAULT NULL,
  p_content_hash TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  s RECORD;
  v_title TEXT := btrim(COALESCE(p_title, ''));
  v_code TEXT := NULLIF(btrim(COALESCE(p_course_code, '')), '');
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_type TEXT := COALESCE(NULLIF(btrim(COALESCE(p_result_type, '')), ''), 'exam');
  v_key TEXT;
  v_size BIGINT;
  v_original BIGINT;
  v_pages INTEGER;
  v_hash TEXT;
  v_error TEXT;
  v_staged_key TEXT;
BEGIN
  SELECT * INTO s FROM public.result_sheets WHERE id = p_sheet_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Sheet not found.'); END IF;
  IF NOT public._results_can_edit_sheet(p_member_id, p_sheet_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You cannot edit this sheet.');
  END IF;
  IF char_length(v_title) NOT BETWEEN 2 AND 160 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Give the sheet a title (2 to 160 characters).');
  END IF;
  IF v_code IS NOT NULL AND char_length(v_code) > 20 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Course code must be 20 characters or fewer.');
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 300 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Note must be 300 characters or fewer.');
  END IF;
  IF v_type NOT IN ('exam', 'mid_semester', 'ca', 'resit', 'other') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Pick a valid result type.');
  END IF;

  v_key := s.object_key;
  v_size := s.size_bytes;
  v_original := s.original_size_bytes;
  v_pages := s.page_count;
  v_hash := s.content_hash;
  IF p_upload_id IS NOT NULL THEN
    SELECT object_key INTO v_staged_key
    FROM public.result_sheet_replacement_uploads
    WHERE upload_id = p_upload_id AND sheet_id = s.id AND member_id = p_member_id AND expires_at > NOW();
    IF v_staged_key IS NULL THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Replacement upload expired. Choose the file again.');
    END IF;
    v_key := v_staged_key;
    IF p_size_bytes IS NULL OR p_original_size_bytes IS NULL OR p_page_count IS NULL OR p_page_count NOT BETWEEN 1 AND 20
       OR p_content_hash IS NULL OR p_content_hash !~ '^[0-9a-f]{64}$' THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Replacement file details are incomplete.');
    END IF;
    v_size := p_size_bytes;
    v_original := p_original_size_bytes;
    v_pages := p_page_count;
    v_hash := lower(p_content_hash);
  END IF;

  v_error := public._results_validate_sheet_edit(
    s.group_id, s.id, p_level, p_semester, p_session_label, v_size
  );
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('ok', FALSE, 'error', v_error); END IF;

  BEGIN
    UPDATE public.result_sheets
    SET title = v_title,
        course_code = v_code,
        level = p_level,
        semester = p_semester::SMALLINT,
        session_label = p_session_label,
        result_type = v_type,
        note = v_note,
        object_key = v_key,
        size_bytes = v_size,
        original_size_bytes = v_original,
        page_count = v_pages,
        content_hash = v_hash
    WHERE id = s.id;
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', FALSE, 'code', 'duplicate',
        'error', 'Another sheet already has this course and period, or this file is already posted.');
    WHEN check_violation THEN
      RETURN jsonb_build_object('ok', FALSE, 'code', 'invalid', 'error', 'Some details or file information are not valid.');
  END;

  IF p_upload_id IS NOT NULL THEN
    DELETE FROM public.result_sheet_replacement_uploads WHERE upload_id = p_upload_id;
  END IF;
  RETURN jsonb_build_object(
    'ok', TRUE,
    'old_object_key', CASE WHEN p_upload_id IS NULL THEN NULL ELSE s.object_key END
  );
END $$;

CREATE OR REPLACE FUNCTION public.claim_expired_result_replacements(p_limit INTEGER DEFAULT 100)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('upload_id', t.upload_id, 'object_key', t.object_key)), '[]'::jsonb)
  FROM (
    SELECT upload_id, object_key
    FROM public.result_sheet_replacement_uploads
    WHERE expires_at < NOW()
    ORDER BY expires_at
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
  ) t;
$$;

CREATE OR REPLACE FUNCTION public.mark_result_replacements_purged(p_upload_ids UUID[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_n INTEGER;
BEGIN
  DELETE FROM public.result_sheet_replacement_uploads
  WHERE upload_id = ANY(p_upload_ids) AND expires_at < NOW();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN jsonb_build_object('ok', TRUE, 'marked', v_n);
END $$;

CREATE OR REPLACE FUNCTION public.create_result_sheet_report(
  p_member_id UUID,
  p_sheet_id UUID,
  p_category TEXT,
  p_details TEXT DEFAULT ''
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  s RECORD;
  v_report_id UUID;
  v_slug TEXT;
  v_details TEXT := btrim(COALESCE(p_details, ''));
  v_title TEXT;
  v_message TEXT;
BEGIN
  SELECT id, organization_id, group_id, title, level, semester, session_label
    INTO s FROM public.result_sheets WHERE id = p_sheet_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Sheet not found.'); END IF;
  IF NOT public.results_can_view(p_member_id, s.group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Results are only visible to members of this class.');
  END IF;
  IF p_category IS NULL OR p_category NOT IN ('incorrect_results', 'inappropriate_content') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Choose a valid report reason.');
  END IF;
  IF char_length(v_details) > 1000 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Report details must be 1,000 characters or fewer.');
  END IF;

  INSERT INTO public.result_sheet_reports (
    organization_id, group_id, sheet_id, reporter_id, category, details
  ) VALUES (
    s.organization_id, s.group_id, s.id, p_member_id, p_category, v_details
  ) RETURNING id INTO v_report_id;

  SELECT slug INTO v_slug FROM public.organizations WHERE id = s.organization_id;
  v_title := CASE WHEN p_category = 'incorrect_results' THEN 'A result was reported' ELSE 'A result sheet needs review' END;
  v_message := CASE
    WHEN p_category = 'incorrect_results' THEN 'A student reported an issue with ' || s.title || '.'
    ELSE 'A student flagged a result sheet for organization review.'
  END;
  BEGIN
    INSERT INTO public.notifications (
      organization_id, group_id, member_id, type, title, message, link, related_type, related_id
    )
    SELECT s.organization_id, s.group_id, ma.member_id, 'results_reported', v_title, v_message,
           CASE WHEN v_slug IS NULL THEN '/results/reports?group='
             ELSE '/' || v_slug || '/results/reports?group=' END || s.group_id::TEXT,
           'result_report', v_report_id
    FROM public.member_admins ma
    JOIN public.organization_members om ON om.id = ma.member_id
    WHERE ma.organization_id = s.organization_id
      AND ma.is_active = TRUE
      AND COALESCE(ma.verification_layer, 0) >= 3
      AND COALESCE(om.is_active, TRUE) = TRUE
      AND om.account_status = 'active'
      AND (
        (p_category = 'incorrect_results' AND ma.group_id = s.group_id
          AND COALESCE(ma.can_manage_admins, FALSE) = TRUE)
        OR
        (p_category = 'inappropriate_content' AND ma.scope_level = 'org'
          AND COALESCE(ma.can_manage_admins, FALSE) = TRUE)
      );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Results report notification could not be sent: %', SQLERRM;
  END;
  RETURN jsonb_build_object('ok', TRUE, 'report_id', v_report_id);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'duplicate', 'error', 'You already have an open report for this sheet and reason.');
END $$;

CREATE OR REPLACE FUNCTION public.list_result_sheet_reports(p_member_id UUID, p_group_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_org UUID;
  v_rows JSONB;
  v_is_class_exec BOOLEAN;
  v_is_org_moderator BOOLEAN;
BEGIN
  SELECT organization_id INTO v_org FROM public.organization_groups WHERE id = p_group_id;
  IF v_org IS NULL THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Class not found.'); END IF;
  v_is_class_exec := public.results_is_class_exec(p_member_id, p_group_id);
  v_is_org_moderator := public._results_is_org_moderator(p_member_id, v_org);
  IF NOT v_is_class_exec AND NOT v_is_org_moderator THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You cannot review reports for this class.');
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id, 'sheet_id', r.sheet_id, 'sheet_title', s.title,
    'level', s.level, 'semester', s.semester, 'session_label', s.session_label,
    'category', r.category, 'details', r.details, 'status', r.status,
    'created_at', r.created_at, 'reporter_name', om.full_name,
    'sheet_removed', s.deleted_at IS NOT NULL
  ) ORDER BY r.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM public.result_sheet_reports r
  JOIN public.result_sheets s ON s.id = r.sheet_id
  LEFT JOIN public.organization_members om ON om.id = r.reporter_id
  WHERE r.group_id = p_group_id
    AND r.status = 'open'
    AND (
      (r.category = 'incorrect_results' AND v_is_class_exec)
      OR (r.category = 'inappropriate_content' AND v_is_org_moderator)
    );
  RETURN jsonb_build_object('ok', TRUE, 'reports', v_rows);
END $$;

CREATE OR REPLACE FUNCTION public.resolve_result_sheet_report(
  p_member_id UUID,
  p_report_id UUID,
  p_resolution TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE r RECORD; v_org UUID;
BEGIN
  IF p_resolution IS NULL OR p_resolution NOT IN ('resolved', 'dismissed') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Choose a valid report outcome.');
  END IF;
  SELECT group_id, category INTO r
  FROM public.result_sheet_reports WHERE id = p_report_id AND status = 'open';
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'This report is no longer open.'); END IF;
  SELECT organization_id INTO v_org FROM public.organization_groups WHERE id = r.group_id;
  IF (r.category = 'incorrect_results' AND NOT public.results_is_class_exec(p_member_id, r.group_id))
     OR (r.category = 'inappropriate_content' AND NOT public._results_is_org_moderator(p_member_id, v_org)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You cannot resolve this report.');
  END IF;
  UPDATE public.result_sheet_reports
  SET status = p_resolution, handled_at = NOW(), handled_by = p_member_id
  WHERE id = p_report_id AND status = 'open';
  RETURN jsonb_build_object('ok', TRUE);
END $$;

REVOKE ALL ON FUNCTION public._results_is_org_moderator(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._results_can_edit_sheet(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._results_validate_sheet_edit(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.authorize_result_sheet_replacement(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_result_sheet_replacement(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.discard_result_sheet_replacement(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_result_sheet_replacement_discard(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_result_sheet(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, UUID, BIGINT, BIGINT, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_result_sheet_report(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_result_sheet_reports(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_result_sheet_report(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_expired_result_replacements(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_result_replacements_purged(UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._results_is_org_moderator(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public._results_can_edit_sheet(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public._results_validate_sheet_edit(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION public.authorize_result_sheet_replacement(UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_result_sheet_replacement(UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.discard_result_sheet_replacement(UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_result_sheet_replacement_discard(UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_result_sheet(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, UUID, BIGINT, BIGINT, INTEGER, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_result_sheet_report(UUID, UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_result_sheet_reports(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.resolve_result_sheet_report(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_expired_result_replacements(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_result_replacements_purged(UUID[]) TO service_role;

COMMIT;
