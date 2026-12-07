-- ============================================================
-- Migration 152: first-party funnel events + client error log
--
-- WHY
-- ---
-- Payvexo had no analytics and no error tracking, so "the app is a
-- lot" could not be measured. This adds two small, privacy-light
-- tables that the app writes to through INSERT-ONLY functions:
--
--   client_funnel_events   the onboarding/payment funnel
--                          login_success -> profile_completed ->
--                          first_dashboard_view -> first_payment_started
--   client_errors          uncaught JS errors and failed chunk loads
--
-- WHAT IS (NOT) STORED
-- --------------------
-- Stored: event name, organization id, member id (pseudonymous uuid),
-- a random per-tab session id, the page PATH (query string and long
-- code-like segments are stripped client-side), error message/stack
-- (length-capped), user agent.
-- Never stored: names, emails, phone numbers, passwords, payment data.
-- Deleting a member or organization deletes their rows (ON DELETE
-- CASCADE), so account deletion (mig 148) leaves nothing behind.
--
-- ACCESS MODEL
-- ------------
-- Both tables have RLS enabled with NO policies and no grants, so the
-- browser cannot read or write them directly. The only way in is the
-- two SECURITY DEFINER functions below (granted to anon + authenticated
-- because the login page runs before a session exists). Reading is for
-- service_role / the SQL editor only. See "HOW TO READ THE FUNNEL".
--
-- ABUSE PROTECTION (the functions are callable by anyone)
-- -------------------------------------------------------
--  * Event names must exist in funnel_event_types (add rows to add
--    events; no code change). Unknown names are ignored.
--  * once_per = 'member' / 'day' makes "first_*" events record once.
--  * A member id must exist (foreign key), so random ids are rejected.
--  * Per-session caps: 40 funnel events and 20 errors per 10 minutes.
--  * Identical error (same fingerprint) logged once per 10 minutes per
--    session, so a render loop cannot flood the table.
--  * All text is length-capped.
--
-- RETENTION
-- ---------
-- purge_client_telemetry(days) deletes old rows (default 90 days).
-- api/keep-alive.ts calls it so the tables cannot grow without bound.
--
-- HOW TO READ THE FUNNEL (Supabase SQL editor)
--   SELECT * FROM funnel_summary ORDER BY day DESC, organization_id;
--   -- members who logged in but never saw the dashboard, last 7 days:
--   SELECT DISTINCT e.member_id FROM client_funnel_events e
--   WHERE e.event = 'login_success' AND e.created_at > now() - interval '7 days'
--     AND NOT EXISTS (SELECT 1 FROM client_funnel_events d
--                     WHERE d.member_id = e.member_id AND d.event = 'first_dashboard_view');
--   SELECT created_at, message, url FROM client_errors ORDER BY created_at DESC LIMIT 50;
-- ============================================================

BEGIN;

-- ── 1) Event catalogue ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.funnel_event_types (
  event       TEXT PRIMARY KEY CHECK (event ~ '^[a-z0-9_]{3,40}$'),
  -- 'member' = record only the first time per member
  -- 'day'    = record at most once per member per 24 hours
  -- 'none'   = record every time
  once_per    TEXT NOT NULL DEFAULT 'none' CHECK (once_per IN ('member', 'day', 'none')),
  description TEXT
);

INSERT INTO public.funnel_event_types (event, once_per, description) VALUES
  ('login_success',        'day',    'Funnel step 1: member signed in'),
  ('profile_completed',    'member', 'Funnel step 2: email and phone saved on the complete-profile screen'),
  ('first_dashboard_view', 'member', 'Funnel step 3: member saw their dashboard for the first time'),
  ('first_payment_started','member', 'Funnel step 4: member started their first payment (Paystack or manual)')
ON CONFLICT (event) DO NOTHING;

-- ── 2) Tables ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.client_funnel_events (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  organization_id UUID REFERENCES public.organizations(id)        ON DELETE CASCADE,
  member_id       UUID REFERENCES public.organization_members(id) ON DELETE CASCADE,
  session_id      TEXT NOT NULL,
  event           TEXT NOT NULL REFERENCES public.funnel_event_types(event) ON UPDATE CASCADE,
  meta            JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_cfe_member_event ON public.client_funnel_events (member_id, event, created_at);
CREATE INDEX IF NOT EXISTS idx_cfe_org_day      ON public.client_funnel_events (organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_cfe_session      ON public.client_funnel_events (session_id, created_at);

CREATE TABLE IF NOT EXISTS public.client_errors (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  organization_id UUID REFERENCES public.organizations(id)        ON DELETE CASCADE,
  member_id       UUID REFERENCES public.organization_members(id) ON DELETE CASCADE,
  session_id      TEXT NOT NULL,
  fingerprint     TEXT NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'error',
  message         TEXT NOT NULL,
  stack           TEXT,
  url             TEXT,
  user_agent      TEXT,
  meta            JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_ce_created     ON public.client_errors (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ce_session_fp  ON public.client_errors (session_id, fingerprint, created_at);

-- Locked down: no policies, no grants. Only the functions below and
-- service_role can touch them.
ALTER TABLE public.funnel_event_types  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_funnel_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_errors        ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.funnel_event_types, public.client_funnel_events, public.client_errors
  FROM PUBLIC, anon, authenticated;

-- ── 3) Funnel summary (read from the SQL editor / service_role) ──
CREATE OR REPLACE VIEW public.funnel_summary AS
SELECT
  organization_id,
  (created_at AT TIME ZONE 'UTC')::date AS day,
  event,
  COUNT(*)                    AS events,
  COUNT(DISTINCT member_id)   AS members
FROM public.client_funnel_events
GROUP BY organization_id, (created_at AT TIME ZONE 'UTC')::date, event;
REVOKE ALL ON public.funnel_summary FROM PUBLIC, anon, authenticated;

-- ── 4) log_funnel_event: insert-only, never raises ──────────
CREATE OR REPLACE FUNCTION public.log_funnel_event(
  p_event           TEXT,
  p_session_id      TEXT,
  p_member_id       UUID  DEFAULT NULL,
  p_organization_id UUID  DEFAULT NULL,
  p_meta            JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_once TEXT;
  v_sess TEXT := LEFT(COALESCE(p_session_id, ''), 64);
  v_meta JSONB := COALESCE(p_meta, '{}'::jsonb);
BEGIN
  IF v_sess = '' THEN RETURN jsonb_build_object('ok', FALSE, 'reason', 'no_session'); END IF;

  SELECT once_per INTO v_once FROM public.funnel_event_types WHERE event = p_event;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', FALSE, 'reason', 'unknown_event'); END IF;

  -- Meta is for small flags only; drop it if it is large or not an object.
  IF jsonb_typeof(v_meta) <> 'object' OR LENGTH(v_meta::text) > 1000 THEN
    v_meta := '{}'::jsonb;
  END IF;

  -- Per-session flood cap.
  IF (SELECT COUNT(*) FROM public.client_funnel_events
      WHERE session_id = v_sess AND created_at > NOW() - INTERVAL '10 minutes') >= 40 THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'rate_limited');
  END IF;

  -- "first_*" and once-a-day events.
  IF p_member_id IS NOT NULL AND v_once = 'member' AND EXISTS (
       SELECT 1 FROM public.client_funnel_events
       WHERE member_id = p_member_id AND event = p_event) THEN
    RETURN jsonb_build_object('ok', TRUE, 'duplicate', TRUE);
  END IF;
  IF p_member_id IS NOT NULL AND v_once = 'day' AND EXISTS (
       SELECT 1 FROM public.client_funnel_events
       WHERE member_id = p_member_id AND event = p_event
         AND created_at > NOW() - INTERVAL '24 hours') THEN
    RETURN jsonb_build_object('ok', TRUE, 'duplicate', TRUE);
  END IF;

  INSERT INTO public.client_funnel_events (organization_id, member_id, session_id, event, meta)
  VALUES (p_organization_id, p_member_id, v_sess, p_event, v_meta);

  RETURN jsonb_build_object('ok', TRUE);
EXCEPTION WHEN OTHERS THEN
  -- Telemetry must never break the app (bad uuid, FK miss, etc.).
  RETURN jsonb_build_object('ok', FALSE, 'reason', 'error');
END;
$$;

-- ── 5) log_client_error: insert-only, deduped, never raises ─
CREATE OR REPLACE FUNCTION public.log_client_error(
  p_session_id      TEXT,
  p_message         TEXT,
  p_stack           TEXT  DEFAULT NULL,
  p_url             TEXT  DEFAULT NULL,
  p_user_agent      TEXT  DEFAULT NULL,
  p_kind            TEXT  DEFAULT 'error',
  p_member_id       UUID  DEFAULT NULL,
  p_organization_id UUID  DEFAULT NULL,
  p_meta            JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sess TEXT := LEFT(COALESCE(p_session_id, ''), 64);
  v_msg  TEXT := LEFT(COALESCE(p_message, ''), 500);
  v_fp   TEXT;
  v_meta JSONB := COALESCE(p_meta, '{}'::jsonb);
BEGIN
  IF v_sess = '' OR v_msg = '' THEN RETURN jsonb_build_object('ok', FALSE, 'reason', 'empty'); END IF;

  IF jsonb_typeof(v_meta) <> 'object' OR LENGTH(v_meta::text) > 1000 THEN
    v_meta := '{}'::jsonb;
  END IF;

  -- Same message at the same place = same error.
  v_fp := MD5(v_msg || '|' || LEFT(COALESCE(p_url, ''), 200));

  IF (SELECT COUNT(*) FROM public.client_errors
      WHERE session_id = v_sess AND created_at > NOW() - INTERVAL '10 minutes') >= 20 THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'rate_limited');
  END IF;
  IF EXISTS (SELECT 1 FROM public.client_errors
             WHERE session_id = v_sess AND fingerprint = v_fp
               AND created_at > NOW() - INTERVAL '10 minutes') THEN
    RETURN jsonb_build_object('ok', TRUE, 'duplicate', TRUE);
  END IF;

  INSERT INTO public.client_errors
    (organization_id, member_id, session_id, fingerprint, kind, message, stack, url, user_agent, meta)
  VALUES
    (p_organization_id, p_member_id, v_sess, v_fp,
     LEFT(COALESCE(NULLIF(p_kind, ''), 'error'), 30),
     v_msg, LEFT(p_stack, 4000), LEFT(p_url, 300), LEFT(p_user_agent, 300), v_meta);

  RETURN jsonb_build_object('ok', TRUE);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('ok', FALSE, 'reason', 'error');
END;
$$;

-- ── 6) Retention ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.purge_client_telemetry(p_days INT DEFAULT 90)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INT := GREATEST(COALESCE(p_days, 90), 7);   -- never purge under a week
  v_ev   BIGINT;
  v_er   BIGINT;
BEGIN
  DELETE FROM public.client_funnel_events WHERE created_at < NOW() - make_interval(days => v_days);
  GET DIAGNOSTICS v_ev = ROW_COUNT;
  DELETE FROM public.client_errors        WHERE created_at < NOW() - make_interval(days => v_days);
  GET DIAGNOSTICS v_er = ROW_COUNT;
  RETURN jsonb_build_object('ok', TRUE, 'funnel_deleted', v_ev, 'errors_deleted', v_er, 'days', v_days);
END;
$$;

-- ── 7) Grants ───────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.log_funnel_event(TEXT, TEXT, UUID, UUID, JSONB)                          FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_client_error(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_client_telemetry(INT)                                              FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.log_funnel_event(TEXT, TEXT, UUID, UUID, JSONB)                          TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_client_error(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB) TO anon, authenticated, service_role;
-- Purge: service_role only (api/keep-alive.ts uses the service key when set).
GRANT EXECUTE ON FUNCTION public.purge_client_telemetry(INT) TO service_role;

COMMIT;
