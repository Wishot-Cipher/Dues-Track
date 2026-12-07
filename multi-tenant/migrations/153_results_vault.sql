-- ============================================================
-- Migration 153: Results Vault — class result sheets (metadata in Supabase,
-- files in object storage such as Cloudflare R2)
--
-- WHAT THIS DOES
--   * result_sheets        one row per published result sheet (a compressed PDF)
--   * result_uploaders     members the class rep has allowed to upload (upload form only)
--   * result_access_log    who opened / downloaded which sheet (leak tracing, privacy audit)
--   * RPCs the app calls   get_results_context, list_result_sheets (read-only)
--   * RPCs ONLY the server function (service_role) calls
--                          authorize_result_upload, register_result_sheet, get_result_file_for_access,
--                          delete_result_sheet, grant/revoke/list_results_uploader(s),
--                          claim/mark_result_files_purged
--
-- DESIGN RULES (from our discussion)
--   * Only the class the results were uploaded to can see them. Not the department, not other classes.
--   * Only the class rep (verified class exec) uploads. The rep may delegate to a few members who then
--     get the upload form only.
--   * A class is a permanent "set" whose level advances (migration 123). Results hang on the set
--     (group_id) and carry level + semester + session, so a 4, 5 or 6 year programme just works:
--     the allowed levels come from organization_groups.course_duration.
--   * No spreadsheets: each sheet is one compressed PDF (<= 10 MB, target ~1-2 MB).
--   * File bytes never live in Postgres. object_key points at the object-storage file.
--   * Tables are locked down (RLS on, no anon/authenticated policy). The browser only talks to RPCs.
--
-- REQUIRES: migrations 074 (group_memberships), 123 (level as timeline), 148 (account_status / group_status)
-- and 151 (member_admins.can_manage_admins). A preflight check below stops with a clear message if missing.
--
-- v2 FIXES (from the pre-run review):
--   1. Class membership = the member's PRIMARY class only. join_group() (mig 074) lets any member of the school
--      add themselves to any class, so group_memberships can no longer grant results access.
--   2. 'Class rep' = verified exec with can_manage_admins (the 'control' tier from mig 151), not any verified officer.
--   3. Deleted accounts (account_status <> 'active') lose access; archived classes cannot receive uploads.
--   4. Level list never hides the class's current level when course_duration is still empty.
--   5. Removed sheets are kept 7 days before the file purge job may delete them (recoverable).
--   6. delete / grant / revoke / list-uploaders are service_role only (the server function verifies the login);
--      the SQL cannot tell who is really calling, because p_member_id comes from the browser.
-- Safe to re-run (IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS).
-- Rollback: 153_results_vault_rollback.sql
-- ============================================================

BEGIN;

-- ── 0) Preflight ────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.organizations') IS NULL
     OR to_regclass('public.organization_groups') IS NULL
     OR to_regclass('public.organization_members') IS NULL
     OR to_regclass('public.member_admins') IS NULL
     OR to_regclass('public.notifications') IS NULL THEN
    RAISE EXCEPTION 'Results Vault: core multi-tenant tables are missing.';
  END IF;
  IF to_regclass('public.group_memberships') IS NULL THEN
    RAISE EXCEPTION 'Results Vault: run migration 074 (group_memberships) first.';
  END IF;
  IF to_regclass('public.group_level_history') IS NULL
     OR to_regprocedure('public.can_manage_group_level(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Results Vault: run migration 123 (level as timeline) first.';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'organization_groups'
        AND column_name IN ('entry_year','current_level','course_duration','is_graduated')) <> 4 THEN
    RAISE EXCEPTION 'Results Vault: organization_groups is missing entry_year/current_level/course_duration/is_graduated (migration 123).';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (table_name, column_name) IN (('organization_members','account_status'),
                                          ('organization_groups','group_status'),
                                          ('member_admins','can_manage_admins'))) <> 3 THEN
    RAISE EXCEPTION 'Results Vault: run migration 148 (account_status/group_status) and 151 (can_manage_admins) first.';
  END IF;
END $$;

-- ── 1) Tables ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.result_sheets (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID NOT NULL REFERENCES public.organizations(id)       ON DELETE CASCADE,
  group_id            UUID NOT NULL REFERENCES public.organization_groups(id) ON DELETE CASCADE,  -- the class / set

  title               TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 160),         -- e.g. "EEE 301 · Circuit Theory II"
  course_code         TEXT CHECK (course_code IS NULL OR char_length(course_code) <= 20),

  level               TEXT NOT NULL CHECK (level ~ '^[1-9]00L$'),                                -- canonical, e.g. '300L'
  semester            SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 3),                        -- 1 first, 2 second, 3 only for schools that run three
  session_label       TEXT NOT NULL CHECK (session_label ~ '^[0-9]{4}/[0-9]{4}$'),               -- e.g. '2025/2026'
  result_type         TEXT NOT NULL DEFAULT 'exam'
                      CHECK (result_type IN ('exam','mid_semester','ca','resit','other')),

  storage_provider    TEXT NOT NULL DEFAULT 'r2' CHECK (storage_provider IN ('r2','supabase')),
  object_key          TEXT NOT NULL,
  mime_type           TEXT NOT NULL DEFAULT 'application/pdf' CHECK (mime_type = 'application/pdf'),
  size_bytes          BIGINT NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),                 -- 10 MB hard cap after compression
  original_size_bytes BIGINT CHECK (original_size_bytes IS NULL OR original_size_bytes > 0),      -- pre-compression size, for stats
  page_count          INTEGER CHECK (page_count IS NULL OR page_count BETWEEN 1 AND 100),
  content_hash        TEXT CHECK (content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$'),      -- sha-256 hex, blocks double uploads
  note                TEXT CHECK (note IS NULL OR char_length(note) <= 300),

  uploaded_by         UUID REFERENCES public.organization_members(id) ON DELETE SET NULL,
  posted_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  deleted_at          TIMESTAMPTZ,                                                                -- soft delete
  deleted_by          UUID REFERENCES public.organization_members(id) ON DELETE SET NULL,
  file_purged_at      TIMESTAMPTZ,                                                                -- set once the stored file is removed

  CONSTRAINT result_sheets_session_consecutive
    CHECK (substr(session_label, 6, 4)::int = substr(session_label, 1, 4)::int + 1),
  CONSTRAINT result_sheets_object_unique UNIQUE (storage_provider, object_key)
);

-- Same course, session, semester and type can only be live once per class.
CREATE UNIQUE INDEX IF NOT EXISTS uq_result_sheets_course
  ON public.result_sheets (group_id, session_label, semester, lower(btrim(title)), result_type)
  WHERE deleted_at IS NULL;
-- The exact same file can only be live once per class.
CREATE UNIQUE INDEX IF NOT EXISTS uq_result_sheets_hash
  ON public.result_sheets (group_id, content_hash)
  WHERE deleted_at IS NULL AND content_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_result_sheets_group_period
  ON public.result_sheets (group_id, level, semester, posted_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_result_sheets_org      ON public.result_sheets (organization_id);
CREATE INDEX IF NOT EXISTS idx_result_sheets_uploader ON public.result_sheets (uploaded_by);
CREATE INDEX IF NOT EXISTS idx_result_sheets_purge
  ON public.result_sheets (deleted_at)
  WHERE deleted_at IS NOT NULL AND file_purged_at IS NULL;

CREATE TABLE IF NOT EXISTS public.result_uploaders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id)       ON DELETE CASCADE,
  group_id        UUID NOT NULL REFERENCES public.organization_groups(id) ON DELETE CASCADE,
  member_id       UUID NOT NULL REFERENCES public.organization_members(id) ON DELETE CASCADE,
  granted_by      UUID REFERENCES public.organization_members(id) ON DELETE SET NULL,
  granted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at      TIMESTAMPTZ,
  CONSTRAINT result_uploaders_unique UNIQUE (group_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_result_uploaders_member ON public.result_uploaders (member_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.result_access_log (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sheet_id        UUID NOT NULL REFERENCES public.result_sheets(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL,
  group_id        UUID NOT NULL,
  member_id       UUID REFERENCES public.organization_members(id) ON DELETE SET NULL,
  action          TEXT NOT NULL CHECK (action IN ('view','download')),
  accessed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_result_access_sheet  ON public.result_access_log (sheet_id, accessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_result_access_member ON public.result_access_log (member_id, accessed_at DESC);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.results_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_result_sheets_touch ON public.result_sheets;
CREATE TRIGGER trg_result_sheets_touch BEFORE UPDATE ON public.result_sheets
  FOR EACH ROW EXECUTE FUNCTION public.results_touch_updated_at();

-- ── 2) Lock the tables down ─────────────────────────────────
-- Grades are personal data. No direct table access from the browser at all;
-- the app goes through the SECURITY DEFINER RPCs below.
ALTER TABLE public.result_sheets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.result_uploaders  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.result_access_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS result_sheets_service ON public.result_sheets;
CREATE POLICY result_sheets_service ON public.result_sheets
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS result_uploaders_service ON public.result_uploaders;
CREATE POLICY result_uploaders_service ON public.result_uploaders
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS result_access_log_service ON public.result_access_log;
CREATE POLICY result_access_log_service ON public.result_access_log
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

REVOKE ALL ON public.result_sheets, public.result_uploaders, public.result_access_log FROM anon, authenticated;
GRANT ALL ON public.result_sheets, public.result_uploaders, public.result_access_log TO service_role;

-- ── 3) Helper functions (internal) ──────────────────────────

-- Per-class storage allowance: 300 MB (about 150+ sheets at ~1.6 MB).
-- Change the number here to change it for everyone.
CREATE OR REPLACE FUNCTION public.results_class_quota_bytes()
RETURNS BIGINT LANGUAGE sql IMMUTABLE AS $$ SELECT 314572800::bigint $$;

-- Is this an active member of the class? PRIMARY class only (organization_members.group_id).
-- group_memberships is deliberately NOT used: join_group() lets anyone in the school join any class.
CREATE OR REPLACE FUNCTION public.results_is_class_member(p_member_id UUID, p_group_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT p_member_id IS NOT NULL AND p_group_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.organization_groups g
      ON g.id = p_group_id AND g.organization_id = om.organization_id
     AND g.kind IN ('class','level') AND COALESCE(g.is_active, TRUE) = TRUE
    WHERE om.id = p_member_id
      AND COALESCE(om.is_active, TRUE) = TRUE
      AND om.account_status = 'active'
      AND om.group_id = p_group_id
  );
$$;

-- Is this the class's own verified head (class rep tier)?  Verified (layer >= 3, same bar as migration 123)
-- AND holds the 'control' tier flag from migration 151 (can_manage_admins), so treasurer, secretary, PRO etc. do not qualify.
CREATE OR REPLACE FUNCTION public.results_is_class_exec(p_member_id UUID, p_group_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT p_member_id IS NOT NULL AND p_group_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.member_admins ma
    JOIN public.organization_groups g ON g.id = ma.group_id
    WHERE ma.member_id = p_member_id
      AND ma.group_id = p_group_id
      AND ma.is_active = TRUE
      AND COALESCE(ma.verification_layer, 0) >= 3
      AND COALESCE(ma.can_manage_admins, FALSE) = TRUE
      AND g.kind IN ('class','level')
  );
$$;

-- Delegated uploader (still has to be a member of the class).
CREATE OR REPLACE FUNCTION public.results_is_uploader(p_member_id UUID, p_group_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.result_uploaders ru
    WHERE ru.member_id = p_member_id AND ru.group_id = p_group_id AND ru.revoked_at IS NULL
  ) AND public.results_is_class_member(p_member_id, p_group_id);
$$;

CREATE OR REPLACE FUNCTION public.results_can_view(p_member_id UUID, p_group_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT public.results_is_class_member(p_member_id, p_group_id)
      OR public.results_is_class_exec(p_member_id, p_group_id);
$$;

CREATE OR REPLACE FUNCTION public.results_can_upload(p_member_id UUID, p_group_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT public.results_is_class_exec(p_member_id, p_group_id)
      OR public.results_is_uploader(p_member_id, p_group_id);
$$;

-- Validates an upload. Returns an error message, or NULL when everything is fine.
CREATE OR REPLACE FUNCTION public._results_check_upload(
  p_member_id  UUID,
  p_group_id   UUID,
  p_level      TEXT,
  p_semester   INTEGER,
  p_session    TEXT,
  p_size_bytes BIGINT
)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  r       RECORD;
  v_arch  TEXT;
  v_lvl   INT;
  v_cur   INT;
  v_max   INT;
  v_start INT;
  v_used  BIGINT;
BEGIN
  IF NOT public.results_can_upload(p_member_id, p_group_id) THEN
    RETURN 'Only the class rep, or someone the class rep allows, can upload results.';
  END IF;

  SELECT g.organization_id, g.entry_year, g.current_level, g.course_duration
    INTO r
  FROM public.organization_groups g WHERE g.id = p_group_id;
  IF NOT FOUND THEN RETURN 'Class not found.'; END IF;
  SELECT g.group_status INTO v_arch FROM public.organization_groups g WHERE g.id = p_group_id;
  IF COALESCE(v_arch, 'active') = 'archived' THEN RETURN 'This class is archived, so new results cannot be posted.'; END IF;

  IF p_level IS NULL OR p_level !~ '^[1-9]00L$' THEN RETURN 'Pick a valid level, such as 300L.'; END IF;
  v_lvl := substr(p_level, 1, 1)::int;

  -- Programme length: 4, 5 or 6 years. Until the class sets it we allow up to 600L so nobody is blocked wrongly.
  v_max := GREATEST(COALESCE(r.course_duration, 6),
                    CASE WHEN r.current_level ~ '^[1-9]00L$' THEN substr(r.current_level, 1, 1)::int ELSE 0 END);
  IF v_lvl > v_max THEN
    RETURN format('This programme runs %s years, so %sL is not a level for it.', v_max, v_lvl * 100);
  END IF;

  -- A class cannot post results for a level it has not reached.
  IF r.current_level ~ '^[1-9]00L$' THEN
    v_cur := substr(r.current_level, 1, 1)::int;
    IF v_lvl > v_cur THEN
      RETURN format('Your class is at %s, so %s is not open yet.', r.current_level, p_level);
    END IF;
  END IF;

  IF p_semester IS NULL OR p_semester NOT BETWEEN 1 AND 3 THEN RETURN 'Pick the semester.'; END IF;

  IF p_session IS NULL OR p_session !~ '^[0-9]{4}/[0-9]{4}$' THEN
    RETURN 'Session must look like 2025/2026.';
  END IF;
  v_start := substr(p_session, 1, 4)::int;
  IF substr(p_session, 6, 4)::int <> v_start + 1 THEN
    RETURN 'Session years must follow each other, for example 2025/2026.';
  END IF;
  IF r.entry_year IS NOT NULL AND v_start < r.entry_year THEN
    RETURN format('That session starts before your class entered in %s.', r.entry_year);
  END IF;
  IF v_start > extract(year FROM now())::int + 1 THEN
    RETURN 'That session has not started yet.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes < 1 THEN RETURN 'The file is empty.'; END IF;
  IF p_size_bytes > 10485760 THEN RETURN 'The file is still over 10 MB after compression. Try fewer or smaller pages.'; END IF;

  SELECT COALESCE(SUM(s.size_bytes), 0) INTO v_used
  FROM public.result_sheets s WHERE s.group_id = p_group_id AND s.deleted_at IS NULL;
  IF v_used + p_size_bytes > public.results_class_quota_bytes() THEN
    RETURN 'Your class has used its results storage. Delete old sheets you no longer need, then try again.';
  END IF;

  RETURN NULL;
END $$;

-- ── 4) RPCs the app calls (browser) ─────────────────────────

-- Everything the Results page and the upload form need in one call.
CREATE OR REPLACE FUNCTION public.get_results_context(p_member_id UUID, p_group_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  r        RECORD;
  v_exec   BOOLEAN;
  v_up     BOOLEAN;
  v_mod    BOOLEAN;
  v_dur    INT;
  v_cur    INT;
  v_levels JSONB;
  v_per    JSONB;
  v_used   BIGINT;
  v_count  INT;
BEGIN
  IF p_member_id IS NULL OR p_group_id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Sign in required.');
  END IF;
  IF NOT public.results_can_view(p_member_id, p_group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Results are only visible to members of this class.');
  END IF;

  v_exec := public.results_is_class_exec(p_member_id, p_group_id);
  v_up   := public.results_can_upload(p_member_id, p_group_id);
  v_mod  := public.can_manage_group_level(p_member_id, p_group_id);

  SELECT g.id, g.name, g.short_name, g.entry_year, g.current_level, g.course_duration,
         g.graduation_year, COALESCE(g.is_graduated, FALSE) AS is_graduated
    INTO r
  FROM public.organization_groups g WHERE g.id = p_group_id;

  v_cur := CASE WHEN r.current_level ~ '^[1-9]00L$' THEN substr(r.current_level, 1, 1)::int END;
  -- 4 until the class sets it, but never fewer levels than the class has already reached; capped at 9 (level regex).
  v_dur := LEAST(9, GREATEST(COALESCE(r.course_duration, 4), COALESCE(v_cur, 0), 1));

  SELECT COALESCE(jsonb_agg(
           jsonb_build_object(
             'level', (n * 100)::text || 'L',
             'number', n * 100,
             'unlocked', (v_cur IS NULL OR n <= v_cur),
             'suggested_session', COALESCE(
               (SELECT h.session_label FROM public.group_level_history h
                 WHERE h.group_id = p_group_id
                   AND h.level_to = (n * 100)::text || 'L'
                   AND h.session_label ~ '^[0-9]{4}/[0-9]{4}$'
                 ORDER BY h.changed_at DESC LIMIT 1),
               CASE WHEN r.entry_year IS NOT NULL
                    THEN (r.entry_year + n - 1)::text || '/' || (r.entry_year + n)::text END)
           ) ORDER BY n), '[]'::jsonb)
    INTO v_levels
  FROM generate_series(1, v_dur) AS n;

  SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.level DESC, p.semester DESC, p.session_label DESC), '[]'::jsonb)
    INTO v_per
  FROM (
    SELECT s.level, s.semester, s.session_label,
           count(*)::int AS sheets, COALESCE(SUM(s.size_bytes), 0)::bigint AS bytes,
           max(s.posted_at) AS last_posted
    FROM public.result_sheets s
    WHERE s.group_id = p_group_id AND s.deleted_at IS NULL
    GROUP BY s.level, s.semester, s.session_label
  ) p;

  SELECT COALESCE(SUM(s.size_bytes), 0), count(*)::int INTO v_used, v_count
  FROM public.result_sheets s WHERE s.group_id = p_group_id AND s.deleted_at IS NULL;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'group', jsonb_build_object(
      'id', r.id, 'name', r.name, 'short_name', r.short_name,
      'entry_year', r.entry_year, 'current_level', r.current_level,
      'course_duration', r.course_duration, 'duration_known', r.course_duration IS NOT NULL,
      'graduation_year', r.graduation_year, 'is_graduated', r.is_graduated),
    'access', jsonb_build_object(
      'can_view', TRUE, 'can_upload', v_up, 'can_manage', v_exec, 'can_moderate', v_mod,
      'role', CASE WHEN v_exec THEN 'manager' WHEN v_up THEN 'uploader' ELSE 'member' END),
    'levels', v_levels,
    'periods', v_per,
    'storage', jsonb_build_object('used_bytes', v_used, 'quota_bytes', public.results_class_quota_bytes(), 'sheet_count', v_count),
    'limits', jsonb_build_object('max_file_bytes', 10485760)
  );
END $$;

-- List a class's sheets (never returns the storage key).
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

-- Remove a sheet: the uploader, the class rep, or a department/faculty/org exec (moderation).
CREATE OR REPLACE FUNCTION public.delete_result_sheet(p_member_id UUID, p_sheet_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE s RECORD;
BEGIN
  SELECT x.id, x.group_id, x.uploaded_by INTO s
  FROM public.result_sheets x WHERE x.id = p_sheet_id AND x.deleted_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Sheet not found.'); END IF;

  IF NOT (
       public.results_is_class_exec(p_member_id, s.group_id)
    OR (s.uploaded_by = p_member_id AND public.results_can_upload(p_member_id, s.group_id))
    OR public.can_manage_group_level(p_member_id, s.group_id)
  ) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You cannot remove this sheet.');
  END IF;

  UPDATE public.result_sheets
  SET deleted_at = NOW(), deleted_by = p_member_id
  WHERE id = p_sheet_id AND deleted_at IS NULL;

  RETURN jsonb_build_object('ok', TRUE);
END $$;

-- Class rep lets a classmate upload (they get the upload form only). Max 3 at a time.
CREATE OR REPLACE FUNCTION public.grant_results_uploader(p_caller_member_id UUID, p_group_id UUID, p_member_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_org UUID; v_active INT;
BEGIN
  IF NOT public.results_is_class_exec(p_caller_member_id, p_group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Only the class rep can choose who may upload.');
  END IF;
  IF NOT public.results_is_class_member(p_member_id, p_group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'That person is not an active member of this class.');
  END IF;
  IF public.results_is_class_exec(p_member_id, p_group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This person can already upload.');
  END IF;

  SELECT organization_id INTO v_org FROM public.organization_groups WHERE id = p_group_id;
  SELECT count(*) INTO v_active FROM public.result_uploaders
   WHERE group_id = p_group_id AND revoked_at IS NULL AND member_id <> p_member_id;
  IF v_active >= 3 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You can allow at most 3 people to upload. Remove one first.');
  END IF;

  INSERT INTO public.result_uploaders (organization_id, group_id, member_id, granted_by)
  VALUES (v_org, p_group_id, p_member_id, p_caller_member_id)
  ON CONFLICT (group_id, member_id)
  DO UPDATE SET revoked_at = NULL, granted_by = EXCLUDED.granted_by, granted_at = NOW();

  RETURN jsonb_build_object('ok', TRUE);
END $$;

CREATE OR REPLACE FUNCTION public.revoke_results_uploader(p_caller_member_id UUID, p_group_id UUID, p_member_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF NOT public.results_is_class_exec(p_caller_member_id, p_group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Only the class rep can change who may upload.');
  END IF;
  UPDATE public.result_uploaders SET revoked_at = NOW()
   WHERE group_id = p_group_id AND member_id = p_member_id AND revoked_at IS NULL;
  RETURN jsonb_build_object('ok', TRUE);
END $$;

CREATE OR REPLACE FUNCTION public.list_results_uploaders(p_caller_member_id UUID, p_group_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_rows JSONB;
BEGIN
  IF NOT public.results_is_class_exec(p_caller_member_id, p_group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Only the class rep can see this list.');
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'member_uuid', om.id, 'full_name', om.full_name, 'reg_number', om.member_id, 'granted_at', ru.granted_at
         ) ORDER BY ru.granted_at), '[]'::jsonb) INTO v_rows
  FROM public.result_uploaders ru
  JOIN public.organization_members om ON om.id = ru.member_id
  WHERE ru.group_id = p_group_id AND ru.revoked_at IS NULL;
  RETURN jsonb_build_object('ok', TRUE, 'uploaders', v_rows);
END $$;

-- ── 5) RPCs ONLY the server function (service_role) calls ───

-- Step 1 of an upload: the server asks "may this member upload this?" and gets the storage key to use.
CREATE OR REPLACE FUNCTION public.authorize_result_upload(
  p_member_id  UUID,
  p_group_id   UUID,
  p_level      TEXT,
  p_semester   INTEGER,
  p_session    TEXT,
  p_size_bytes BIGINT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_err TEXT; v_org UUID; v_id UUID := gen_random_uuid();
BEGIN
  v_err := public._results_check_upload(p_member_id, p_group_id, p_level, p_semester, p_session, p_size_bytes);
  IF v_err IS NOT NULL THEN RETURN jsonb_build_object('ok', FALSE, 'error', v_err); END IF;
  SELECT organization_id INTO v_org FROM public.organization_groups WHERE id = p_group_id;
  RETURN jsonb_build_object(
    'ok', TRUE,
    'sheet_id', v_id,
    'object_key', 'results/' || v_org::text || '/' || p_group_id::text || '/' || v_id::text || '.pdf',
    'max_bytes', 10485760
  );
END $$;

-- Step 2: after the file is in storage (the server checked it exists), record it.
CREATE OR REPLACE FUNCTION public.register_result_sheet(
  p_member_id           UUID,
  p_group_id            UUID,
  p_sheet_id            UUID,
  p_object_key          TEXT,
  p_title               TEXT,
  p_course_code         TEXT,
  p_level               TEXT,
  p_semester            INTEGER,
  p_session_label       TEXT,
  p_result_type         TEXT,
  p_size_bytes          BIGINT,
  p_original_size_bytes BIGINT,
  p_page_count          INTEGER,
  p_content_hash        TEXT,
  p_note                TEXT,
  p_storage_provider    TEXT DEFAULT 'r2'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_err   TEXT;
  v_org   UUID;
  v_title TEXT := btrim(COALESCE(p_title, ''));
  v_type  TEXT := COALESCE(NULLIF(btrim(COALESCE(p_result_type, '')), ''), 'exam');
  v_hash  TEXT := NULLIF(lower(btrim(COALESCE(p_content_hash, ''))), '');
  v_sem   TEXT;
BEGIN
  v_err := public._results_check_upload(p_member_id, p_group_id, p_level, p_semester, p_session_label, p_size_bytes);
  IF v_err IS NOT NULL THEN RETURN jsonb_build_object('ok', FALSE, 'error', v_err); END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 160 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Give the sheet a title (2 to 160 characters).');
  END IF;
  IF p_sheet_id IS NULL OR p_object_key IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Missing upload reference.');
  END IF;

  SELECT organization_id INTO v_org FROM public.organization_groups WHERE id = p_group_id;
  IF p_object_key <> 'results/' || v_org::text || '/' || p_group_id::text || '/' || p_sheet_id::text || '.pdf' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Upload reference does not match this class.');
  END IF;

  BEGIN
    INSERT INTO public.result_sheets (
      id, organization_id, group_id, title, course_code, level, semester, session_label, result_type,
      storage_provider, object_key, size_bytes, original_size_bytes, page_count, content_hash, note, uploaded_by
    ) VALUES (
      p_sheet_id, v_org, p_group_id, v_title, NULLIF(btrim(COALESCE(p_course_code, '')), ''),
      p_level, p_semester::smallint, p_session_label, v_type,
      COALESCE(NULLIF(p_storage_provider, ''), 'r2'), p_object_key, p_size_bytes,
      p_original_size_bytes, p_page_count, v_hash, NULLIF(btrim(COALESCE(p_note, '')), ''), p_member_id
    );
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', FALSE, 'code', 'duplicate',
        'error', 'This looks like a duplicate: the same course, session, semester and type is already posted, or this exact file was uploaded before.');
    WHEN check_violation THEN
      RETURN jsonb_build_object('ok', FALSE, 'code', 'invalid', 'error', 'Some details are not valid. Check the title, type and file, then try again.');
  END;

  -- Tell the class (best effort: a notification problem must never block the upload).
  BEGIN
    v_sem := CASE p_semester WHEN 1 THEN 'first' WHEN 2 THEN 'second' ELSE 'third' END;
    INSERT INTO public.notifications (organization_id, group_id, member_id, type, title, message, link)
    SELECT v_org, p_group_id, om.id, 'results_posted',
           'New results posted',
           v_title || ' (' || p_level || ', ' || v_sem || ' semester) is now available.',
           '/' || (SELECT slug FROM public.organizations WHERE id = v_org) || '/results'
    FROM public.organization_members om
    WHERE om.group_id = p_group_id AND COALESCE(om.is_active, TRUE) = TRUE AND om.id <> p_member_id;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN jsonb_build_object('ok', TRUE, 'sheet_id', p_sheet_id);
END $$;

-- When someone opens or downloads a sheet: checks access, logs it, returns the key + watermark text.
CREATE OR REPLACE FUNCTION public.get_result_file_for_access(
  p_member_id UUID,
  p_sheet_id  UUID,
  p_action    TEXT DEFAULT 'view'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  s      RECORD;
  v_name TEXT;
  v_reg  TEXT;
  v_act  TEXT := CASE WHEN p_action = 'download' THEN 'download' ELSE 'view' END;
BEGIN
  SELECT x.id, x.organization_id, x.group_id, x.title, x.level, x.semester, x.session_label,
         x.storage_provider, x.object_key, x.mime_type, x.size_bytes
    INTO s
  FROM public.result_sheets x WHERE x.id = p_sheet_id AND x.deleted_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Sheet not found.'); END IF;

  IF NOT public.results_can_view(p_member_id, s.group_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Results are only visible to members of this class.');
  END IF;

  INSERT INTO public.result_access_log (sheet_id, organization_id, group_id, member_id, action)
  VALUES (s.id, s.organization_id, s.group_id, p_member_id, v_act);

  SELECT om.full_name, om.member_id INTO v_name, v_reg
  FROM public.organization_members om WHERE om.id = p_member_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'storage_provider', s.storage_provider, 'object_key', s.object_key,
    'mime_type', s.mime_type, 'size_bytes', s.size_bytes,
    'title', s.title, 'level', s.level, 'semester', s.semester, 'session_label', s.session_label,
    'group_id', s.group_id,
    'viewer_name', v_name, 'viewer_reg', v_reg         -- for the faint per-viewer watermark
  );
END $$;

-- Cleanup: files of removed sheets that still need deleting from storage.
-- Only sheets removed more than 7 days ago, so a mistaken or malicious delete can still be undone
-- (set deleted_at / deleted_by back to NULL) before the file is gone.
CREATE OR REPLACE FUNCTION public.claim_result_files_to_purge(p_limit INTEGER DEFAULT 100)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'object_key', t.object_key, 'storage_provider', t.storage_provider)), '[]'::jsonb)
  FROM (
    SELECT s.id, s.object_key, s.storage_provider
    FROM public.result_sheets s
    WHERE s.deleted_at IS NOT NULL AND s.file_purged_at IS NULL
      AND s.deleted_at < NOW() - INTERVAL '7 days'
    ORDER BY s.deleted_at
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
  ) t;
$$;

CREATE OR REPLACE FUNCTION public.mark_result_files_purged(p_ids UUID[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_n INT;
BEGIN
  UPDATE public.result_sheets SET file_purged_at = NOW()
  WHERE id = ANY(p_ids) AND deleted_at IS NOT NULL AND file_purged_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN jsonb_build_object('ok', TRUE, 'marked', v_n);
END $$;

-- ── 6) Usage view for you (platform owner) ──────────────────
CREATE OR REPLACE VIEW public.v_results_usage WITH (security_invoker = true) AS
SELECT s.organization_id,
       s.group_id,
       count(*)                          AS live_sheets,
       COALESCE(SUM(s.size_bytes), 0)    AS live_bytes,
       COALESCE(SUM(s.original_size_bytes), 0) AS original_bytes,
       max(s.posted_at)                  AS last_posted
FROM public.result_sheets s
WHERE s.deleted_at IS NULL
GROUP BY s.organization_id, s.group_id;
REVOKE ALL ON public.v_results_usage FROM anon, authenticated;
GRANT SELECT ON public.v_results_usage TO service_role;

-- ── 7) Who may call what ────────────────────────────────────
-- Internal helpers: not callable from the browser.
REVOKE ALL ON FUNCTION public.results_is_class_member(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.results_is_class_exec(UUID, UUID)   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.results_is_uploader(UUID, UUID)     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.results_can_view(UUID, UUID)        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.results_can_upload(UUID, UUID)      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.results_class_quota_bytes()         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._results_check_upload(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.results_is_class_member(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.results_is_class_exec(UUID, UUID)   TO service_role;
GRANT EXECUTE ON FUNCTION public.results_is_uploader(UUID, UUID)     TO service_role;
GRANT EXECUTE ON FUNCTION public.results_can_view(UUID, UUID)        TO service_role;
GRANT EXECUTE ON FUNCTION public.results_can_upload(UUID, UUID)      TO service_role;
GRANT EXECUTE ON FUNCTION public.results_class_quota_bytes()         TO service_role;
GRANT EXECUTE ON FUNCTION public._results_check_upload(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT) TO service_role;

-- App-facing RPCs (same pattern as the rest of Payvexo's custom-login RPCs).
GRANT EXECUTE ON FUNCTION public.get_results_context(UUID, UUID)                                   TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER)     TO anon, authenticated, service_role;
-- Read-only (metadata, never file bytes). The file itself is only ever released by the server function.
-- delete / grant / revoke / list-uploaders are NOT here on purpose: see the server-function-only block below.

-- Server-function-only RPCs: the browser cannot call these.
REVOKE ALL ON FUNCTION public.delete_result_sheet(UUID, UUID)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_results_uploader(UUID, UUID, UUID)      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_results_uploader(UUID, UUID, UUID)     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_results_uploaders(UUID, UUID)            FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_result_sheet(UUID, UUID)            TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_results_uploader(UUID, UUID, UUID)   TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_results_uploader(UUID, UUID, UUID)  TO service_role;
GRANT EXECUTE ON FUNCTION public.list_results_uploaders(UUID, UUID)         TO service_role;
REVOKE ALL ON FUNCTION public.authorize_result_upload(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.register_result_sheet(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, BIGINT, BIGINT, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_result_file_for_access(UUID, UUID, TEXT)  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_result_files_to_purge(INTEGER)          FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_result_files_purged(UUID[])              FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.authorize_result_upload(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION public.register_result_sheet(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, BIGINT, BIGINT, INTEGER, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_result_file_for_access(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_result_files_to_purge(INTEGER)         TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_result_files_purged(UUID[])             TO service_role;

COMMENT ON TABLE public.result_sheets     IS 'Results Vault: one row per published class result sheet. File lives in object storage (object_key).';
COMMENT ON TABLE public.result_uploaders  IS 'Results Vault: members the class rep allowed to upload results (upload form only).';
COMMENT ON TABLE public.result_access_log IS 'Results Vault: who opened/downloaded which sheet. Consider purging rows older than 12 months.';

DO $$
BEGIN
  RAISE NOTICE 'Migration 153 applied: Results Vault (result_sheets, result_uploaders, result_access_log + RPCs). Files are NOT stored in Postgres.';
END $$;

COMMIT;
