-- ============================================================
-- 159: automatic clean-up of classes nobody ever joined
-- ============================================================
-- A class (or empty faculty/department container) that has had NO member other than
-- its founder for `grace_days` (default 14) is removed together with the founder's
-- login, any empty parent containers, and finally an empty organization.
--
-- SAFETY MODEL
--   * Nothing is ever deleted while ANY other table still points at the row.
--     _fk_blockers() reads the real foreign keys from pg_constraint, so it keeps
--     working as the schema grows, and it fails safe (a new table = "keep it").
--   * Starts in REPORT-ONLY mode (class_cleanup_settings.enabled = FALSE). The
--     platform console lists exactly what WOULD be deleted, and why anything is
--     blocked. A platform admin switches deletion on.
--   * A founder can extend once (+grace days). Platform admins can exempt a class.
--   * Founders get in-app notifications at 7 days and 2 days before the deadline.
--   * Every action is written to class_cleanup_log (no personal data: no names/emails).
-- All functions are service_role only (called by api/_lib/classCleanup.ts and the
-- cron) or session-token console RPCs.
-- ============================================================

BEGIN;

ALTER TABLE public.organization_groups
  ADD COLUMN IF NOT EXISTS cleanup_extended_until   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cleanup_warned_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cleanup_final_warned_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cleanup_exempt           BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.class_cleanup_settings (
  id            INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled       BOOLEAN NOT NULL DEFAULT FALSE,
  grace_days    INT NOT NULL DEFAULT 14 CHECK (grace_days BETWEEN 7 AND 90),
  last_run_at   TIMESTAMPTZ,
  last_summary  JSONB
);
INSERT INTO public.class_cleanup_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.class_cleanup_settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.class_cleanup_log (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ran_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  action      TEXT NOT NULL CHECK (action IN ('purged','would_purge','skipped','failed','org_removed')),
  group_id    UUID,
  group_name  TEXT,
  group_kind  TEXT,
  org_id      UUID,
  org_slug    TEXT,
  detail      JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_class_cleanup_log_ran ON public.class_cleanup_log (ran_at DESC);
ALTER TABLE public.class_cleanup_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_cleanup_settings, public.class_cleanup_log FROM PUBLIC, anon, authenticated;

-- ── Generic "what still points at this row?" ─────────────────
CREATE OR REPLACE FUNCTION public._fk_blockers(p_table regclass, p_id UUID, p_ignore TEXT[] DEFAULT '{}')
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  r   RECORD;
  n   BIGINT;
  out JSONB := '{}'::jsonb;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, a.attname AS col, cl.relname AS relname
    FROM pg_constraint c
    JOIN pg_class cl      ON cl.oid = c.conrelid
    JOIN pg_namespace ns  ON ns.oid = cl.relnamespace AND ns.nspname = 'public'
    JOIN pg_attribute a   ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = p_table AND array_length(c.conkey, 1) = 1
  LOOP
    CONTINUE WHEN r.relname = ANY (p_ignore)
               OR r.relname ~ '(audit|_log$|_logs$|push_sub|session|settings|branding|preference|invite)';
    EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', r.tbl, r.col) INTO n USING p_id;
    IF n > 0 THEN out := out || jsonb_build_object(r.relname || '.' || r.col, n); END IF;
  END LOOP;
  RETURN out;
END;
$$;

-- ── Scan: every leaf group with at most one member ───────────
CREATE OR REPLACE FUNCTION public.cleanup_scan()
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_grace INT;
  g       RECORD;
  v_members INT;
  v_founder UUID;
  v_block   JSONB;
  v_deadline TIMESTAMPTZ;
  v_state   TEXT;
  v_out     JSONB := '[]'::jsonb;
BEGIN
  SELECT grace_days INTO v_grace FROM class_cleanup_settings WHERE id = 1;
  v_grace := COALESCE(v_grace, 14);

  FOR g IN
    SELECT ag.*, o.slug AS org_slug, o.name AS org_name
    FROM organization_groups ag
    JOIN organizations o ON o.id = ag.organization_id
    WHERE NOT EXISTS (SELECT 1 FROM organization_groups ch WHERE ch.parent_group_id = ag.id)
  LOOP
    SELECT COUNT(DISTINCT x.mid), MIN(x.mid::text)::uuid INTO v_members, v_founder FROM (
      SELECT om.id AS mid FROM organization_members om WHERE om.group_id = g.id
      UNION
      SELECT gm.member_id FROM group_memberships gm WHERE gm.group_id = g.id AND gm.status = 'active'
    ) x;
    CONTINUE WHEN v_members > 1;

    v_block := public._fk_blockers('public.organization_groups'::regclass, g.id,
                 ARRAY['organization_members','group_memberships','member_admins','notifications']);
    v_deadline := GREATEST(g.created_at + make_interval(days => v_grace), COALESCE(g.cleanup_extended_until, g.created_at));
    v_state := CASE WHEN g.cleanup_exempt THEN 'exempt' WHEN v_block <> '{}'::jsonb THEN 'blocked' ELSE 'safe' END;

    v_out := v_out || jsonb_build_object(
      'group_id', g.id, 'group_name', g.name, 'group_kind', g.kind,
      'org_id', g.organization_id, 'org_slug', g.org_slug, 'org_name', g.org_name,
      'created_at', g.created_at, 'deadline', v_deadline,
      'days_left', CEIL(EXTRACT(EPOCH FROM (v_deadline - NOW())) / 86400.0)::INT,
      'members', v_members, 'founder_member_id', v_founder,
      'extended', g.cleanup_extended_until IS NOT NULL,
      'warned', g.cleanup_warned_at IS NOT NULL,
      'state', v_state, 'blockers', v_block);
  END LOOP;
  RETURN v_out;
END;
$$;

-- ── Warnings (in-app); returns who to e-mail ─────────────────
CREATE OR REPLACE FUNCTION public.cleanup_send_warnings()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  it      JSONB;
  v_days  INT;
  v_final BOOLEAN;
  v_out   JSONB := '[]'::jsonb;
  v_gid   UUID;
  v_mid   UUID;
  v_email TEXT; v_name TEXT;
BEGIN
  FOR it IN SELECT * FROM jsonb_array_elements(public.cleanup_scan()) LOOP
    CONTINUE WHEN it->>'state' <> 'safe' OR (it->>'founder_member_id') IS NULL;
    v_days := (it->>'days_left')::INT;
    CONTINUE WHEN v_days <= 0 OR v_days > 7;
    v_gid := (it->>'group_id')::UUID;
    v_mid := (it->>'founder_member_id')::UUID;
    v_final := v_days <= 2;
    IF v_final THEN
      CONTINUE WHEN EXISTS (SELECT 1 FROM organization_groups WHERE id = v_gid AND cleanup_final_warned_at IS NOT NULL);
      UPDATE organization_groups SET cleanup_final_warned_at = NOW(), cleanup_warned_at = COALESCE(cleanup_warned_at, NOW()) WHERE id = v_gid;
    ELSE
      CONTINUE WHEN EXISTS (SELECT 1 FROM organization_groups WHERE id = v_gid AND cleanup_warned_at IS NOT NULL);
      UPDATE organization_groups SET cleanup_warned_at = NOW() WHERE id = v_gid;
    END IF;

    INSERT INTO notifications (member_id, organization_id, group_id, type, title, message, link)
    VALUES (v_mid, (it->>'org_id')::UUID, v_gid, 'class_cleanup_warning',
            CASE WHEN v_final THEN 'Your class will be removed in ' || v_days || ' day(s)' ELSE 'Nobody has joined your class yet' END,
            'Nobody has joined "' || (it->>'group_name') || '". It will be removed automatically in ' || v_days ||
            ' day(s) unless someone joins. Share your class link, or extend the time once from your dashboard.',
            '/' || (it->>'org_slug') || '/overview');

    SELECT to_jsonb(om)->>'email', to_jsonb(om)->>'full_name' INTO v_email, v_name FROM organization_members om WHERE om.id = v_mid;
    v_out := v_out || jsonb_build_object('member_id', v_mid, 'email', v_email, 'name', v_name,
              'group_name', it->>'group_name', 'org_slug', it->>'org_slug', 'days_left', v_days, 'final', v_final);
  END LOOP;
  RETURN v_out;
END;
$$;

-- ── The purge (dry-run unless enabled) ───────────────────────
CREATE OR REPLACE FUNCTION public.run_class_cleanup(p_force_dry BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_enabled BOOLEAN; v_grace INT;
  v_dry BOOLEAN;
  it JSONB;
  v_gid UUID; v_mid UUID; v_org UUID; v_parent UUID; v_cur UUID;
  v_members INT; v_other INT;
  v_count INT := 0; v_would INT := 0; v_skipped INT := 0; v_failed INT := 0; v_orgs INT := 0;
  v_pb JSONB; v_ob JSONB; v_mb JSONB;
  pr RECORD;
  v_summary JSONB;
BEGIN
  SELECT enabled, grace_days INTO v_enabled, v_grace FROM class_cleanup_settings WHERE id = 1;
  v_dry := p_force_dry OR NOT COALESCE(v_enabled, FALSE);

  FOR it IN SELECT * FROM jsonb_array_elements(public.cleanup_scan()) LOOP
    CONTINUE WHEN it->>'state' <> 'safe' OR (it->>'days_left')::INT > 0;
    v_gid := (it->>'group_id')::UUID;
    v_mid := NULLIF(it->>'founder_member_id', '')::UUID;
    v_org := (it->>'org_id')::UUID;

    -- the founder must have no footprint outside this class (checked in dry-run too)
    IF v_mid IS NOT NULL THEN
      SELECT COUNT(*) INTO v_other FROM group_memberships WHERE member_id = v_mid AND group_id <> v_gid AND status = 'active';
      v_mb := public._fk_blockers('public.organization_members'::regclass, v_mid,
                ARRAY['member_admins','group_memberships','notifications']);
      IF v_other > 0 OR v_mb <> '{}'::jsonb THEN
        v_skipped := v_skipped + 1;
        INSERT INTO class_cleanup_log (action, group_id, group_name, group_kind, org_id, org_slug, detail)
        VALUES ('skipped', v_gid, it->>'group_name', it->>'group_kind', v_org, it->>'org_slug',
                jsonb_build_object('reason', 'founder_has_activity', 'other_groups', v_other, 'blockers', v_mb, 'dry_run', v_dry));
        CONTINUE;
      END IF;
    END IF;

    IF v_dry THEN
      v_would := v_would + 1;
      INSERT INTO class_cleanup_log (action, group_id, group_name, group_kind, org_id, org_slug, detail)
      VALUES ('would_purge', v_gid, it->>'group_name', it->>'group_kind', v_org, it->>'org_slug', jsonb_build_object('members', it->'members'));
      CONTINUE;
    END IF;

    BEGIN
      IF v_mid IS NOT NULL THEN
        DELETE FROM member_admins     WHERE member_id = v_mid;
        DELETE FROM group_memberships WHERE member_id = v_mid;
        DELETE FROM notifications     WHERE member_id = v_mid;
        DELETE FROM organization_members WHERE id = v_mid;
      END IF;

      SELECT parent_group_id INTO v_parent FROM organization_groups WHERE id = v_gid;
      DELETE FROM notifications WHERE group_id = v_gid;
      DELETE FROM member_admins WHERE group_id = v_gid;
      DELETE FROM group_memberships WHERE group_id = v_gid;
      DELETE FROM organization_groups WHERE id = v_gid;
      v_count := v_count + 1;
      INSERT INTO class_cleanup_log (action, group_id, group_name, group_kind, org_id, org_slug, detail)
      VALUES ('purged', v_gid, it->>'group_name', it->>'group_kind', v_org, it->>'org_slug', jsonb_build_object('founder_removed', v_mid IS NOT NULL));

      -- empty parent containers (department, faculty) older than the grace period
      v_cur := v_parent;
      WHILE v_cur IS NOT NULL LOOP
        SELECT * INTO pr FROM organization_groups WHERE id = v_cur;
        EXIT WHEN NOT FOUND OR pr.cleanup_exempt OR pr.created_at > NOW() - make_interval(days => v_grace);
        SELECT COUNT(*) INTO v_members FROM organization_members WHERE group_id = v_cur;
        v_pb := public._fk_blockers('public.organization_groups'::regclass, v_cur,
                  ARRAY['organization_members','group_memberships','member_admins','notifications']);
        EXIT WHEN v_members > 0 OR v_pb <> '{}'::jsonb;
        v_parent := pr.parent_group_id;
        DELETE FROM notifications WHERE group_id = v_cur;
        DELETE FROM member_admins WHERE group_id = v_cur;
        DELETE FROM group_memberships WHERE group_id = v_cur;
        DELETE FROM organization_groups WHERE id = v_cur;
        INSERT INTO class_cleanup_log (action, group_id, group_name, group_kind, org_id, org_slug, detail)
        VALUES ('purged', v_cur, pr.name, pr.kind, v_org, it->>'org_slug', jsonb_build_object('container', TRUE));
        v_cur := v_parent;
      END LOOP;

      -- an organization with nothing left in it (seeded schools return to the search list)
      IF NOT EXISTS (SELECT 1 FROM organization_groups WHERE organization_id = v_org)
         AND NOT EXISTS (SELECT 1 FROM organization_members WHERE organization_id = v_org)
         AND (SELECT created_at FROM organizations WHERE id = v_org) < NOW() - make_interval(days => v_grace) THEN
        v_ob := public._fk_blockers('public.organizations'::regclass, v_org,
                  ARRAY['organization_members','organization_groups','member_admins','group_memberships','notifications']);
        IF v_ob = '{}'::jsonb THEN
          UPDATE seed_institutions SET is_active = FALSE, linked_org_id = NULL WHERE linked_org_id = v_org;
          DELETE FROM organizations WHERE id = v_org;
          v_orgs := v_orgs + 1;
          INSERT INTO class_cleanup_log (action, org_id, org_slug, detail) VALUES ('org_removed', v_org, it->>'org_slug', '{}'::jsonb);
        ELSE
          INSERT INTO class_cleanup_log (action, org_id, org_slug, detail)
          VALUES ('skipped', v_org, it->>'org_slug', jsonb_build_object('reason', 'org_has_other_data', 'blockers', v_ob));
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1;
      INSERT INTO class_cleanup_log (action, group_id, group_name, group_kind, org_id, org_slug, detail)
      VALUES ('failed', v_gid, it->>'group_name', it->>'group_kind', v_org, it->>'org_slug', jsonb_build_object('error', SQLERRM));
    END;
  END LOOP;

  v_summary := jsonb_build_object('dry_run', v_dry, 'purged', v_count, 'would_purge', v_would,
                                  'skipped', v_skipped, 'failed', v_failed, 'orgs_removed', v_orgs);
  UPDATE class_cleanup_settings SET last_run_at = NOW(), last_summary = v_summary WHERE id = 1;
  RETURN v_summary;
END;
$$;

-- ── Founder-facing: status + one extension ───────────────────
CREATE OR REPLACE FUNCTION public.class_cleanup_status(p_caller_id UUID, p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE it JSONB; v_grace INT; v_ok BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM organization_members m WHERE m.id = p_caller_id AND m.group_id = p_group_id AND m.is_active) INTO v_ok;
  IF NOT v_ok THEN RETURN jsonb_build_object('ok', false, 'error', 'Not allowed'); END IF;
  SELECT grace_days INTO v_grace FROM class_cleanup_settings WHERE id = 1;
  FOR it IN SELECT * FROM jsonb_array_elements(public.cleanup_scan()) LOOP
    IF (it->>'group_id')::UUID = p_group_id THEN
      IF it->>'state' <> 'safe' THEN RETURN jsonb_build_object('ok', true, 'applies', false); END IF;
      RETURN jsonb_build_object('ok', true, 'applies', true, 'deadline', it->'deadline',
        'days_left', it->'days_left', 'extended', it->'extended', 'grace_days', COALESCE(v_grace, 14));
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'applies', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.extend_class_cleanup(p_caller_id UUID, p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_ok BOOLEAN; v_grace INT; v_done TIMESTAMPTZ;
BEGIN
  SELECT EXISTS (SELECT 1 FROM organization_members m WHERE m.id = p_caller_id AND m.group_id = p_group_id AND m.is_active) INTO v_ok;
  IF NOT v_ok THEN RETURN jsonb_build_object('ok', false, 'error', 'Not allowed'); END IF;
  SELECT grace_days INTO v_grace FROM class_cleanup_settings WHERE id = 1;
  SELECT cleanup_extended_until INTO v_done FROM organization_groups WHERE id = p_group_id FOR UPDATE;
  IF v_done IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'You have already used your extension'); END IF;
  UPDATE organization_groups
     SET cleanup_extended_until = NOW() + make_interval(days => COALESCE(v_grace, 14)),
         cleanup_warned_at = NULL, cleanup_final_warned_at = NULL
   WHERE id = p_group_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ── Console RPCs (platform admin session token) ──────────────
CREATE OR REPLACE FUNCTION public.platform_cleanup_overview(p_session_token UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE v_admin public.super_admins; s RECORD;
BEGIN
  v_admin := public._sa_resolve_token(p_session_token);
  IF v_admin.id IS NULL OR NOT v_admin.can_view_all_data THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Not authorized.'); END IF;
  SELECT * INTO s FROM class_cleanup_settings WHERE id = 1;
  RETURN jsonb_build_object('ok', TRUE,
    'settings', jsonb_build_object('enabled', s.enabled, 'grace_days', s.grace_days, 'last_run_at', s.last_run_at, 'last_summary', s.last_summary),
    'candidates', public.cleanup_scan(),
    'log', COALESCE((SELECT jsonb_agg(to_jsonb(l)) FROM (SELECT * FROM class_cleanup_log ORDER BY id DESC LIMIT 40) l), '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_cleanup_configure(p_session_token UUID, p_enabled BOOLEAN, p_grace_days INT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE v_admin public.super_admins;
BEGIN
  v_admin := public._sa_resolve_token(p_session_token);
  IF v_admin.id IS NULL OR NOT v_admin.can_manage_organizations THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Not authorized.'); END IF;
  IF p_grace_days IS NOT NULL AND (p_grace_days < 7 OR p_grace_days > 90) THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Grace period must be 7 to 90 days.'); END IF;
  UPDATE class_cleanup_settings SET enabled = COALESCE(p_enabled, enabled), grace_days = COALESCE(p_grace_days, grace_days) WHERE id = 1;
  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_cleanup_exempt(p_session_token UUID, p_group_id UUID, p_exempt BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE v_admin public.super_admins;
BEGIN
  v_admin := public._sa_resolve_token(p_session_token);
  IF v_admin.id IS NULL OR NOT v_admin.can_manage_organizations THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Not authorized.'); END IF;
  UPDATE organization_groups SET cleanup_exempt = COALESCE(p_exempt, TRUE) WHERE id = p_group_id;
  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_cleanup_dry_run(p_session_token UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE v_admin public.super_admins;
BEGIN
  v_admin := public._sa_resolve_token(p_session_token);
  IF v_admin.id IS NULL OR NOT v_admin.can_manage_organizations THEN RETURN jsonb_build_object('ok', FALSE, 'error', 'Not authorized.'); END IF;
  RETURN jsonb_build_object('ok', TRUE, 'summary', public.run_class_cleanup(TRUE));
END;
$$;

-- ── Grants ───────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public._fk_blockers(regclass, UUID, TEXT[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_scan() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_send_warnings() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.run_class_cleanup(BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.class_cleanup_status(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.extend_class_cleanup(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._fk_blockers(regclass, UUID, TEXT[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_scan() TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_send_warnings() TO service_role;
GRANT EXECUTE ON FUNCTION public.run_class_cleanup(BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.class_cleanup_status(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.extend_class_cleanup(UUID, UUID) TO service_role;
REVOKE ALL ON FUNCTION public.platform_cleanup_overview(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.platform_cleanup_configure(UUID, BOOLEAN, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.platform_cleanup_exempt(UUID, UUID, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.platform_cleanup_dry_run(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_cleanup_overview(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_cleanup_configure(UUID, BOOLEAN, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_cleanup_exempt(UUID, UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_cleanup_dry_run(UUID) TO authenticated;

COMMIT;
