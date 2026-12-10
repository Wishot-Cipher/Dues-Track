-- 160: console read model for the landing/setup funnel, member funnel and client errors.
-- Requires 152 (client_funnel_events, client_errors) and 158 (event names).
-- Counts are DISTINCT browser sessions (one per tab), so repeat clicks do not inflate them.
BEGIN;

CREATE OR REPLACE FUNCTION public.platform_funnel_overview(p_session_token UUID, p_days INT DEFAULT 14)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.super_admins;
  v_days  INT := LEAST(GREATEST(COALESCE(p_days, 14), 1), 90);
  v_since TIMESTAMPTZ;
  v_ev    JSONB; v_members JSONB; v_daily JSONB; v_sources JSONB; v_errors JSONB;
BEGIN
  v_admin := public._sa_resolve_token(p_session_token);
  IF v_admin.id IS NULL OR NOT v_admin.can_view_all_data THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Not authorized.');
  END IF;
  v_since := NOW() - make_interval(days => v_days);

  -- unique sessions per event (setup steps split by meta.step)
  SELECT COALESCE(jsonb_object_agg(k, n), '{}'::jsonb) INTO v_ev FROM (
    SELECT CASE WHEN event = 'setup_step_view' THEN 'setup_step_' || COALESCE(meta->>'step', '?') ELSE event END AS k,
           COUNT(DISTINCT session_id) AS n
    FROM client_funnel_events
    WHERE created_at >= v_since AND (event LIKE 'landing\_%' OR event LIKE 'setup\_%')
    GROUP BY 1
  ) x;
  v_ev := v_ev || jsonb_build_object('landing_searched',
    (SELECT COUNT(DISTINCT session_id) FROM client_funnel_events
     WHERE created_at >= v_since AND event IN ('landing_search_run','landing_search_none')));

  SELECT COALESCE(jsonb_object_agg(event, n), '{}'::jsonb) INTO v_members FROM (
    SELECT event, COUNT(DISTINCT COALESCE(member_id::text, session_id)) AS n
    FROM client_funnel_events
    WHERE created_at >= v_since AND event IN ('login_success','profile_completed','first_dashboard_view','first_payment_started')
    GROUP BY event
  ) x;

  SELECT COALESCE(jsonb_object_agg(COALESCE(src, 'unknown'), n), '{}'::jsonb) INTO v_sources FROM (
    SELECT meta->>'source' AS src, COUNT(DISTINCT session_id) AS n
    FROM client_funnel_events WHERE created_at >= v_since AND event = 'landing_create_click' GROUP BY 1
  ) x;

  SELECT COALESCE(jsonb_agg(row_to_json(d) ORDER BY d.day), '[]'::jsonb) INTO v_daily FROM (
    SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date AS day,
           COUNT(DISTINCT session_id) FILTER (WHERE event = 'landing_view')         AS visits,
           COUNT(DISTINCT session_id) FILTER (WHERE event = 'landing_result_click') AS found_school,
           COUNT(DISTINCT session_id) FILTER (WHERE event = 'landing_create_click') AS create_clicks,
           COUNT(DISTINCT session_id) FILTER (WHERE event = 'setup_submitted')      AS submitted
    FROM client_funnel_events WHERE created_at >= v_since GROUP BY 1
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(e)), '[]'::jsonb) INTO v_errors FROM (
    SELECT LEFT(message, 160) AS message, LEFT(url, 120) AS url, COUNT(*) AS occurrences,
           COUNT(DISTINCT session_id) AS sessions, MAX(created_at) AS last_seen, kind
    FROM client_errors WHERE created_at >= v_since
    GROUP BY LEFT(message, 160), LEFT(url, 120), kind
    ORDER BY COUNT(*) DESC LIMIT 15
  ) e;

  RETURN jsonb_build_object('ok', TRUE, 'days', v_days, 'events', v_ev, 'members', v_members,
                            'create_sources', v_sources, 'daily', v_daily, 'errors', v_errors,
                            'tracking_started', (SELECT MIN(created_at) FROM client_funnel_events));
END;
$$;

REVOKE ALL ON FUNCTION public.platform_funnel_overview(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_funnel_overview(UUID, INT) TO authenticated;
COMMIT;
