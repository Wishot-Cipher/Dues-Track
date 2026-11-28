-- ============================================================
-- Migration 151: Role-scoped permissions
--                (winning a vote must not hand out full admin)
--
-- THE BUG (reported)
-- ------------------
-- Anyone who won a claim vote became a full admin. If a person
-- picked a custom or minor position (PRO, Welfare Officer, "Social
-- Director", Vice President ...) and the group voted them in, they
-- ended up with the class-rep role and every permission flag.
--
-- ROOT CAUSES (all found in this codebase)
-- ----------------------------------------
--  1. _finalize_claim_layer4 (mig 146) hardcodes all eight can_*
--     flags TRUE on both the INSERT and the ON CONFLICT branch, for
--     every position, and its backfill re-granted them to everyone.
--  2. Its role mapping fell through to a scope default: any
--     unrecognised position at group scope became 'group_admin',
--     which the frontend reads as "class_rep" (useAppAuth.tsx,
--     authService.ts). Vice President, Welfare Officer, financial
--     secretary and custom titles all landed there.
--  3. Its role mapping also PASSED THROUGH claimed_role when it was a
--     system role name, and claimed_role is a free string the client
--     sends, so a forged 'org_admin' / 'group_admin' became that role.
--  4. promote_stale_claims (mig 121) is a second grant path: it
--     inserts claimed_role straight into member_admins.role with all
--     flags TRUE. For 'class_rep' / 'president' / 'financial_secretary'
--     that violates member_admins_role_check, and its
--     "EXCEPTION WHEN OTHERS THEN CONTINUE" swallowed the error, so
--     those claims never auto-promoted and nobody was told.
--  5. is_finance_role (mig 111) is regex-on-label: "Vice President"
--     matches 'president', "Social Director" matches 'director'.
--     Payout (the money-moving flag) leaked to deputies and custom
--     titles.
--  6. Seat-taken guard compares raw claimed_role, so only ONE
--     'custom' position can ever be filled per group.
--  7. Direct-call exposure: _finalize_claim_layer4 (granted to
--     authenticated, and never revoked from PUBLIC), set_member_admin_role
--     (mig 008, granted to anon, NO caller check at all) and the
--     legacy cast_claim_vote / finalize_claim_if_ready (mig 039,
--     granted to anon) are callable straight from the browser. The app
--     calls none of them. Anyone could self-approve or self-promote.
--
-- DESIGN
-- ------
-- ONE source of truth: the table admin_position_policy. It maps a
-- normalised position key to a permission tier and the exact flags
-- that tier may hold. Everything else asks it; nothing else decides.
--
--   control  head of the group: class rep, president, chairman,
--            pastor, HOD, director. All flags (as today).
--   finance  treasurer, financial secretary, bursar. Money flags only.
--            Matches what OrgMembersPage already grants a "finsec" and
--            ROLE_TEMPLATES.treasurer. No admin/settings/roster.
--   officer  secretary, vice president, deputies. Roster + analytics.
--   auditor  read-only finance.
--   none     PRO, welfare, worker, custom, and ANYTHING unrecognised.
--
-- Default is deny: an unknown or wrong-tier position resolves to
-- 'custom' with every flag FALSE. A table CHECK makes it structurally
-- impossible for a non-control tier to hold admin/settings flags, or
-- a non-money tier to hold money flags, so a careless future edit to
-- the policy cannot re-open this hole.
--
-- The grant functions are NOT scattered:
--   normalize_position_key()    text -> key
--   derive_admin_grant()        (claimed_role, scope) -> system role + flags
--   claim_seat_key()            seat identity used by the seat guard
--   _finalize_claim_layer4()    the single claim-grant path (rewritten)
--   promote_stale_claims()      now just delegates to the function above
--   clamp_admin_permissions()   trigger: backstop for ANY writer
--   is_finance_role()           payout eligibility (same policy, fixed)
--
-- WHAT THIS DOES NOT CHANGE
-- -------------------------
--  * Founders / bootstrap RPCs (org_owner, org_setup, group_admin made
--    by add_department etc.) are untouched; the clamp trigger only acts
--    on secretary / auditor / moderator / custom rows.
--  * Existing class reps, presidents, treasurers and finsecs keep the
--    flags they have today (no surprise demotion of working execs).
--    Only rows that came from a claim for an officer/auditor/none
--    position are reduced. See the optional block at the bottom to
--    also normalise existing finance rows.
--
-- ROLLBACK / REVIEW
-- -----------------
-- Every row the backfill changes is saved first in
-- admin_permission_backfill_151 (old and new role + flags + payout).
-- Review it with:  SELECT * FROM admin_permission_backfill_151;
--
-- AFTER APPLYING: affected users must re-login (or refresh) so their
-- new role/flags reach the client session.
-- ============================================================

BEGIN;

-- ════════════════════════════════════════════════════════════
-- 1) Policy table: the single source of truth
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.admin_position_policy (
  position_key          TEXT PRIMARY KEY,
  aliases               TEXT[]      NOT NULL DEFAULT '{}',
  tier                  TEXT        NOT NULL,
  -- NULL means "derive the head role from scope" (org_admin /
  -- faculty_admin / group_admin). Only the control tier may be NULL.
  system_role           TEXT,
  allowed_scopes        TEXT[]      NOT NULL DEFAULT ARRAY['group','unit','org'],
  can_create_payments   BOOLEAN     NOT NULL DEFAULT FALSE,
  can_approve_payments  BOOLEAN     NOT NULL DEFAULT FALSE,
  can_manage_members    BOOLEAN     NOT NULL DEFAULT FALSE,
  can_manage_admins     BOOLEAN     NOT NULL DEFAULT FALSE,
  can_manage_expenses   BOOLEAN     NOT NULL DEFAULT FALSE,
  can_view_analytics    BOOLEAN     NOT NULL DEFAULT FALSE,
  can_export_data       BOOLEAN     NOT NULL DEFAULT FALSE,
  can_manage_settings   BOOLEAN     NOT NULL DEFAULT FALSE,
  note                  TEXT,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_policy_tier
    CHECK (tier IN ('control','finance','officer','auditor','none')),
  CONSTRAINT chk_policy_system_role
    CHECK (system_role IS NULL
           OR system_role IN ('treasurer','secretary','auditor','moderator','custom')),
  CONSTRAINT chk_policy_scopes
    CHECK (cardinality(allowed_scopes) > 0
           AND allowed_scopes <@ ARRAY['group','unit','org']::text[]),
  -- Only a head (control) may fall back to a scope-derived head role.
  CONSTRAINT chk_policy_control_role
    CHECK ((tier = 'control' AND system_role IS NULL)
        OR (tier <> 'control' AND system_role IS NOT NULL)),
  CONSTRAINT chk_policy_finance_role
    CHECK (tier <> 'finance' OR system_role = 'treasurer'),
  -- Money flags only for control/finance.
  CONSTRAINT chk_policy_money_flags
    CHECK (tier IN ('control','finance')
           OR (NOT can_create_payments AND NOT can_approve_payments AND NOT can_manage_expenses)),
  -- Admin-management + settings only for control.
  CONSTRAINT chk_policy_admin_flags
    CHECK (tier = 'control'
           OR (NOT can_manage_admins AND NOT can_manage_settings))
);

ALTER TABLE public.admin_position_policy ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_position_policy_read ON public.admin_position_policy;
CREATE POLICY admin_position_policy_read ON public.admin_position_policy
  FOR SELECT TO anon, authenticated USING (TRUE);
REVOKE INSERT, UPDATE, DELETE ON public.admin_position_policy FROM anon, authenticated;

-- Seed. ON CONFLICT DO NOTHING so a re-run never overwrites a tweak
-- you made in the table.
--   columns: key, aliases, tier, system_role, scopes,
--            c_pay, a_pay, mem, adm, exp, ana, exp_data, settings
INSERT INTO public.admin_position_policy
  (position_key, aliases, tier, system_role, allowed_scopes,
   can_create_payments, can_approve_payments, can_manage_members, can_manage_admins,
   can_manage_expenses, can_view_analytics, can_export_data, can_manage_settings, note)
VALUES
  -- ── control: heads. Everything, as they have today. ──
  ('class_rep',
     ARRAY['class_representative','course_rep','course_representative','class_governor','governor'],
     'control', NULL, ARRAY['group'],
     TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE, 'Chief exec of a class'),
  ('president',  '{}', 'control', NULL, ARRAY['group','unit','org'],
     TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE, 'Chief exec (club / association / union / dept / faculty)'),
  ('chairman',   '{}', 'control', NULL, ARRAY['group','unit','org'],
     TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE, 'Chief exec (cooperative)'),
  ('pastor',     '{}', 'control', NULL, ARRAY['unit','org'],
     TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE, 'Chief exec (church)'),
  ('hod',        ARRAY['head_of_department'], 'control', NULL, ARRAY['unit'],
     TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE, 'Head of department. Confirm this should hold money control.'),
  ('director',   '{}', 'control', NULL, ARRAY['unit','org'],
     TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE,TRUE, 'Chief exec (NGO / dept / faculty). Confirm this should hold money control.'),

  -- ── finance: money, no admin / settings / roster. ──
  ('treasurer',  '{}', 'finance', 'treasurer', ARRAY['group','unit','org'],
     TRUE,TRUE,FALSE,FALSE,TRUE,TRUE,TRUE,FALSE, 'Finance officer'),
  ('financial_secretary',
     ARRAY['fin_sec','finsec','financial_sec'],
     'finance', 'treasurer', ARRAY['group','unit','org'],
     TRUE,TRUE,FALSE,FALSE,TRUE,TRUE,TRUE,FALSE, 'Finance officer (stored as system role treasurer, shown as finsec)'),
  ('bursar',     '{}', 'finance', 'treasurer', ARRAY['group','unit','org'],
     TRUE,TRUE,FALSE,FALSE,TRUE,TRUE,TRUE,FALSE, 'Finance officer'),

  -- ── officer: roster + analytics, no money. ──
  ('secretary',  '{}', 'officer', 'secretary', ARRAY['group','unit','org'],
     FALSE,FALSE,TRUE,FALSE,FALSE,TRUE,FALSE,FALSE, 'Roster and records'),
  ('vice_president', ARRAY['vp','deputy_president'], 'officer', 'moderator', ARRAY['group','unit','org'],
     FALSE,FALSE,TRUE,FALSE,FALSE,TRUE,FALSE,FALSE, 'Deputy. Never inherits the head role.'),
  ('vice_chairman', '{}', 'officer', 'moderator', ARRAY['group','unit','org'],
     FALSE,FALSE,TRUE,FALSE,FALSE,TRUE,FALSE,FALSE, 'Deputy'),
  ('deputy_director', '{}', 'officer', 'moderator', ARRAY['group','unit','org'],
     FALSE,FALSE,TRUE,FALSE,FALSE,TRUE,FALSE,FALSE, 'Deputy'),
  ('assistant_pastor', '{}', 'officer', 'moderator', ARRAY['unit'],
     FALSE,FALSE,TRUE,FALSE,FALSE,TRUE,FALSE,FALSE, 'Deputy'),
  ('program_manager', '{}', 'officer', 'moderator', ARRAY['group','unit','org'],
     FALSE,FALSE,TRUE,FALSE,FALSE,TRUE,FALSE,FALSE, 'Operations'),
  ('moderator', '{}', 'officer', 'moderator', ARRAY['group','unit','org'],
     FALSE,FALSE,TRUE,FALSE,FALSE,TRUE,FALSE,FALSE, 'Member moderation'),

  -- ── auditor: read-only finance. ──
  ('auditor',    '{}', 'auditor', 'auditor', ARRAY['group','unit','org'],
     FALSE,FALSE,FALSE,FALSE,FALSE,TRUE,TRUE,FALSE, 'Read-only finance'),

  -- ── none: recognised title, no admin powers. ──
  ('pro',            '{}', 'none', 'custom', ARRAY['group','unit','org'],
     FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE, 'Title only'),
  ('welfare_officer','{}', 'none', 'custom', ARRAY['group','unit','org'],
     FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE, 'Title only'),
  ('choir_director', '{}', 'none', 'custom', ARRAY['unit'],
     FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE, 'Title only'),
  ('usher_head',     '{}', 'none', 'custom', ARRAY['group','unit'],
     FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE, 'Title only'),
  ('worker',         '{}', 'none', 'custom', ARRAY['group','unit','org'],
     FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE, 'Title only'),
  -- The fallback. Must exist; every unknown / wrong-scope position lands here.
  ('custom',         '{}', 'none', 'custom', ARRAY['group','unit','org'],
     FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE, 'DEFAULT DENY. Any unrecognised position resolves here.')
ON CONFLICT (position_key) DO NOTHING;

-- ════════════════════════════════════════════════════════════
-- 2) Helpers (read the policy, decide nothing themselves)
-- ════════════════════════════════════════════════════════════

-- "Class Rep" / "class-rep" / " CLASS_REP " -> 'class_rep'
CREATE OR REPLACE FUNCTION public.normalize_position_key(p_text TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
  SELECT BTRIM(REGEXP_REPLACE(LOWER(BTRIM(COALESCE(p_text, ''))), '[^a-z0-9]+', '_', 'g'), '_');
$$;

-- (claimed_role, claimed_scope) -> the system role and the exact flags.
-- Matching is EXACT on the key or an alias, never substring, so
-- "Vice President" can never match "president".
-- 'custom' / unknown / wrong-scope -> the 'custom' row (no powers).
-- The free-text title is deliberately NOT consulted: typing "President"
-- under "Other / custom" must not buy the president's powers. To hold
-- a seat you claim that seat.
CREATE OR REPLACE FUNCTION public.derive_admin_grant(
  p_claimed_role TEXT,
  p_scope        TEXT
)
RETURNS TABLE (
  position_key         TEXT,
  tier                 TEXT,
  system_role          TEXT,
  can_create_payments  BOOLEAN,
  can_approve_payments BOOLEAN,
  can_manage_members   BOOLEAN,
  can_manage_admins    BOOLEAN,
  can_manage_expenses  BOOLEAN,
  can_view_analytics   BOOLEAN,
  can_export_data      BOOLEAN,
  can_manage_settings  BOOLEAN
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_key   TEXT := public.normalize_position_key(p_claimed_role);
  v_scope TEXT := LOWER(BTRIM(COALESCE(p_scope, '')));
  v_pol   public.admin_position_policy%ROWTYPE;
  v_sys   TEXT;
BEGIN
  SELECT p.* INTO v_pol
  FROM public.admin_position_policy p
  WHERE p.position_key = v_key OR v_key = ANY (p.aliases)
  ORDER BY (p.position_key = v_key) DESC
  LIMIT 1;

  IF NOT FOUND OR NOT (v_scope = ANY (v_pol.allowed_scopes)) THEN
    SELECT p.* INTO v_pol
    FROM public.admin_position_policy p
    WHERE p.position_key = 'custom';

    IF NOT FOUND THEN
      -- Fail closed even if someone deleted the fallback row.
      RETURN QUERY SELECT 'custom'::TEXT, 'none'::TEXT, 'custom'::TEXT,
        FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE;
      RETURN;
    END IF;
  END IF;

  -- Heads derive their role from scope, exactly as before.
  v_sys := COALESCE(
    v_pol.system_role,
    CASE v_scope WHEN 'org' THEN 'org_admin'
                 WHEN 'unit' THEN 'faculty_admin'
                 ELSE 'group_admin' END
  );

  RETURN QUERY SELECT
    v_pol.position_key,
    v_pol.tier,
    v_sys,
    v_pol.can_create_payments,
    v_pol.can_approve_payments,
    -- Roster management is a class/org capability (mig 095): a
    -- dept/faculty exec does not manage individual student rosters.
    (v_pol.can_manage_members AND v_scope IN ('group', 'org')),
    v_pol.can_manage_admins,
    v_pol.can_manage_expenses,
    v_pol.can_view_analytics,
    v_pol.can_export_data,
    v_pol.can_manage_settings;
END;
$$;

-- Seat identity for the one-holder-per-seat guard. Known positions use
-- their canonical key (so 'fin_sec' == 'financial_secretary'); custom
-- seats are identified by their TITLE, so a Social Director no longer
-- blocks a Welfare Officer.
CREATE OR REPLACE FUNCTION public.claim_seat_key(
  p_claimed_role   TEXT,
  p_position_title TEXT
)
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_k TEXT := public.normalize_position_key(p_claimed_role);
  v_p TEXT;
BEGIN
  IF v_k IN ('', 'custom') THEN
    RETURN 'custom:' || public.normalize_position_key(p_position_title);
  END IF;
  SELECT p.position_key INTO v_p
  FROM public.admin_position_policy p
  WHERE p.position_key = v_k OR v_k = ANY (p.aliases)
  LIMIT 1;
  RETURN COALESCE(v_p, v_k);
END;
$$;

-- ════════════════════════════════════════════════════════════
-- 3) Payout eligibility (is_finance_role) - same policy, fixed
-- ════════════════════════════════════════════════════════════
-- Based on the LATEST definition (mig 111). Three additions:
--   a) non-money system roles are never finance, whatever the label;
--   b) deputies (vice / deputy / assistant) are never finance;
--   c) the signature is unchanged so trg_set_can_manage_payout keeps
--      working with no edits.
CREATE OR REPLACE FUNCTION public.is_finance_role(
  p_role        TEXT,
  p_role_label  TEXT,
  p_scope_level TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  v_role   TEXT := LOWER(TRIM(COALESCE(p_role, '')));
  v_label  TEXT := LOWER(TRIM(COALESCE(p_role_label, '')));
  v_deputy CONSTANT TEXT := '(^|[^a-z])(vice|deputy|assistant|asst)([^a-z]|$)';
BEGIN
  -- (a) These roles never touch payout, even with a finance-sounding label.
  IF v_role IN ('secretary', 'auditor', 'moderator', 'custom', 'org_setup') THEN
    RETURN FALSE;
  END IF;

  IF v_role IN ('org_owner', 'org_admin') THEN RETURN TRUE; END IF;

  -- (b) Deputies are never finance.
  IF v_role ~ v_deputy OR v_label ~ v_deputy THEN RETURN FALSE; END IF;

  IF v_role  ~ '(president|treasurer|financial|fin[_ ]?sec|finsec|chairman|bursar|director|governor)'
  OR v_label ~ '(president|treasurer|financial|fin[_ ]?sec|finsec|chairman|bursar|director|governor)'
  THEN
    RETURN TRUE;
  END IF;

  IF v_role  ~ '(class|course|group)[ _-]?(rep|representative)'
  OR v_label ~ '(class|course|group)[ _-]?(rep|representative)'
  THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;
GRANT EXECUTE ON FUNCTION public.is_finance_role(TEXT, TEXT, TEXT)
  TO anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════
-- 4) The single claim-grant path, rewritten
-- ════════════════════════════════════════════════════════════
-- Identical to mig 146 EXCEPT:
--   * role + flags come from derive_admin_grant (not hardcoded TRUE);
--   * the seat guard uses claim_seat_key (alias-aware, per-title for
--     custom seats);
--   * the approval notification no longer claims "full admin access"
--     for a role that has none.
CREATE OR REPLACE FUNCTION public._finalize_claim_layer4(
  p_claim_id           UUID,
  p_grant_method       TEXT,
  p_confirmer_admin_id UUID
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  v_claim      RECORD;
  v_grant      RECORD;
  v_target_gid UUID;
  v_admin_id   UUID;
  v_label      TEXT;
  v_incumbent  UUID;
  v_seat       TEXT;
  v_msg        TEXT;
  v_sentinel   UUID := '00000000-0000-0000-0000-000000000000';
BEGIN
  SELECT * INTO v_claim FROM public.claim_requests WHERE id = p_claim_id;
  IF v_claim IS NULL THEN RETURN NULL; END IF;
  IF v_claim.status = 'approved' THEN RETURN v_claim.resulting_admin_id; END IF;

  v_target_gid := CASE v_claim.claimed_scope
    WHEN 'group' THEN v_claim.claimed_group_id
    WHEN 'unit'  THEN v_claim.claimed_unit_group_id
    ELSE NULL END;

  v_seat := public.claim_seat_key(v_claim.claimed_role, v_claim.position_title);

  -- ── 1) SEAT-TAKEN GUARD (mig 132, now alias/title aware) ────────
  SELECT cr.claimant_user_id INTO v_incumbent
  FROM public.claim_requests cr
  JOIN public.member_admins ma ON ma.id = cr.resulting_admin_id
  WHERE cr.organization_id   = v_claim.organization_id
    AND cr.status            = 'approved'
    AND public.claim_seat_key(cr.claimed_role, cr.position_title) = v_seat
    AND cr.claimed_scope     = v_claim.claimed_scope
    AND cr.claimant_user_id <> v_claim.claimant_user_id
    AND ma.is_active         = TRUE
    AND ma.verification_layer >= 4
    AND COALESCE(
          CASE cr.claimed_scope WHEN 'group' THEN cr.claimed_group_id
                                WHEN 'unit'  THEN cr.claimed_unit_group_id
                                ELSE NULL END, v_sentinel
        ) = COALESCE(v_target_gid, v_sentinel)
  LIMIT 1;

  IF v_incumbent IS NOT NULL THEN
    UPDATE public.claim_requests
    SET status       = 'rejected',
        grant_method = 'seat_filled',
        resolved_at  = NOW(),
        updated_at   = NOW()
    WHERE id = p_claim_id;

    INSERT INTO public.notifications (
      organization_id, member_id, group_id, type, title, message, link, related_type, related_id
    ) VALUES (
      v_claim.organization_id, v_claim.claimant_user_id, v_target_gid,
      'claim_rejected', 'That seat is already filled',
      'Another member was verified as ' ||
        COALESCE(NULLIF(TRIM(v_claim.position_title), ''), v_claim.claimed_role) ||
        ' for this group first. If you believe you''re the real holder, ask them to hand over the role.',
      '/dashboard', 'claim_request', p_claim_id
    );

    RETURN NULL;
  END IF;

  -- ── 2) WHAT THIS POSITION IS ALLOWED TO HOLD ────────────────────
  SELECT * INTO v_grant
  FROM public.derive_admin_grant(v_claim.claimed_role, v_claim.claimed_scope);

  v_label := COALESCE(NULLIF(TRIM(v_claim.position_title), ''), v_claim.claimed_role);

  INSERT INTO public.member_admins (
    member_id, organization_id, group_id,
    role, role_label, scope_level,
    can_create_payments, can_approve_payments, can_manage_members, can_manage_admins,
    can_manage_expenses, can_view_analytics, can_export_data, can_manage_settings,
    verification_status, verification_method, verified_at, verification_layer,
    confirmed_by_admin_id, is_active, tenure_start
  ) VALUES (
    v_claim.claimant_user_id, v_claim.organization_id, v_target_gid,
    v_grant.system_role, v_label, v_claim.claimed_scope,
    v_grant.can_create_payments, v_grant.can_approve_payments,
    v_grant.can_manage_members, v_grant.can_manage_admins,
    v_grant.can_manage_expenses, v_grant.can_view_analytics,
    v_grant.can_export_data, v_grant.can_manage_settings,
    'admin_verified', 'admin', NOW(), 4,
    p_confirmer_admin_id, TRUE, CURRENT_DATE
  )
  -- On conflict the row is set to EXACTLY what the policy grants (the
  -- mig 146 lesson: both branches must agree). Never "keep whatever
  -- was there", never "set everything TRUE".
  ON CONFLICT (member_id, organization_id, group_id, role) DO UPDATE
    SET verification_status   = 'admin_verified',
        verification_layer    = GREATEST(member_admins.verification_layer, 4),
        confirmed_by_admin_id = COALESCE(EXCLUDED.confirmed_by_admin_id, member_admins.confirmed_by_admin_id),
        verified_at           = NOW(),
        is_active             = TRUE,
        role_label            = COALESCE(NULLIF(EXCLUDED.role_label, ''), member_admins.role_label),
        can_create_payments   = EXCLUDED.can_create_payments,
        can_approve_payments  = EXCLUDED.can_approve_payments,
        can_manage_members    = EXCLUDED.can_manage_members,
        can_manage_admins     = EXCLUDED.can_manage_admins,
        can_manage_expenses   = EXCLUDED.can_manage_expenses,
        can_view_analytics    = EXCLUDED.can_view_analytics,
        can_export_data       = EXCLUDED.can_export_data,
        can_manage_settings   = EXCLUDED.can_manage_settings,
        updated_at            = NOW()
  RETURNING id INTO v_admin_id;

  UPDATE public.claim_requests
  SET status             = 'approved',
      resulting_admin_id = v_admin_id,
      current_layer      = 4,
      grant_method       = p_grant_method,
      resolved_at        = NOW(),
      updated_at         = NOW()
  WHERE id = p_claim_id;

  UPDATE public.organizations
  SET org_state = 'active', orphaned_at = NULL, acting_started_at = NULL, acting_deadline_at = NULL, updated_at = NOW()
  WHERE id = v_claim.organization_id AND org_state IN ('acting','orphaned');

  v_msg := CASE v_grant.tier
    WHEN 'control' THEN
      'Your role as ' || v_label || ' is now verified. You have full admin access — money is unlocked.'
    WHEN 'finance' THEN
      'Your role as ' || v_label || ' is now verified. You can manage dues and payments for your group.'
    ELSE
      'Your role as ' || v_label || ' is now verified. This position is recognition only — it does not include admin or money access.'
  END;

  INSERT INTO public.notifications (
    organization_id, member_id, group_id, type, title, message, link, related_type, related_id
  ) VALUES (
    v_claim.organization_id, v_claim.claimant_user_id, v_target_gid,
    'claim_approved', 'You''re verified', v_msg,
    '/dashboard', 'claim_request', p_claim_id
  );

  -- ── 3) CLOSE THE LOSERS (mig 132, same seat identity) ───────────
  INSERT INTO public.notifications (
    organization_id, member_id, group_id, type, title, message, link, related_type, related_id
  )
  SELECT
    cr.organization_id, cr.claimant_user_id, v_target_gid,
    'claim_rejected', 'Another exec was verified',
    v_label || ' was verified for this group, so your competing claim was closed. ' ||
      'If you''re a different officer, claim your own position instead.',
    '/dashboard', 'claim_request', cr.id
  FROM public.claim_requests cr
  WHERE cr.organization_id  = v_claim.organization_id
    AND cr.id              <> p_claim_id
    AND cr.status IN ('submitted','awaiting_votes','email_sent','under_review')
    AND public.claim_seat_key(cr.claimed_role, cr.position_title) = v_seat
    AND cr.claimed_scope    = v_claim.claimed_scope
    AND COALESCE(
          CASE cr.claimed_scope WHEN 'group' THEN cr.claimed_group_id
                                WHEN 'unit'  THEN cr.claimed_unit_group_id
                                ELSE NULL END, v_sentinel
        ) = COALESCE(v_target_gid, v_sentinel);

  UPDATE public.claim_requests cr
  SET status       = 'rejected',
      grant_method = 'seat_filled',
      resolved_at  = NOW(),
      updated_at   = NOW()
  WHERE cr.organization_id  = v_claim.organization_id
    AND cr.id              <> p_claim_id
    AND cr.status IN ('submitted','awaiting_votes','email_sent','under_review')
    AND public.claim_seat_key(cr.claimed_role, cr.position_title) = v_seat
    AND cr.claimed_scope    = v_claim.claimed_scope
    AND COALESCE(
          CASE cr.claimed_scope WHEN 'group' THEN cr.claimed_group_id
                                WHEN 'unit'  THEN cr.claimed_unit_group_id
                                ELSE NULL END, v_sentinel
        ) = COALESCE(v_target_gid, v_sentinel);

  RETURN v_admin_id;
END;
$$;

-- ════════════════════════════════════════════════════════════
-- 5) promote_stale_claims: delegate, do not re-implement
-- ════════════════════════════════════════════════════════════
-- Mig 121 inserted claimed_role directly as the system role with all
-- flags TRUE. It now calls the one grant path. Failures are counted
-- and logged instead of silently skipped. Grants are left as they
-- were (api/keep-alive.ts falls back to the anon key if the service
-- key env var is missing; revoking here could silently stop the cron).
CREATE OR REPLACE FUNCTION public.promote_stale_claims(p_window_days INT DEFAULT 7)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_claim    RECORD;
  v_admin_id UUID;
  v_promoted INT := 0;
  v_skipped  INT := 0;
  v_failed   INT := 0;
BEGIN
  FOR v_claim IN
    SELECT cr.id
    FROM public.claim_requests cr
    WHERE cr.status = 'votes_complete'
      AND COALESCE(cr.updated_at, cr.created_at) < NOW() - (p_window_days || ' days')::interval
  LOOP
    BEGIN
      v_admin_id := public._finalize_claim_layer4(v_claim.id, 'auto_promoted', NULL);

      IF v_admin_id IS NULL THEN
        v_skipped := v_skipped + 1;      -- seat already filled / claim gone
      ELSE
        UPDATE public.claim_requests
        SET reviewed_at = COALESCE(reviewed_at, NOW())
        WHERE id = v_claim.id;
        v_promoted := v_promoted + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1;
      RAISE WARNING 'promote_stale_claims: claim % failed: %', v_claim.id, SQLERRM;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', TRUE, 'promoted', v_promoted, 'skipped', v_skipped,
    'failed', v_failed, 'window_days', p_window_days
  );
END;
$$;

-- ════════════════════════════════════════════════════════════
-- 6) Backstop trigger: no writer can over-grant a low role
-- ════════════════════════════════════════════════════════════
-- Whatever path writes member_admins (a future RPC, a console
-- action, a client insert), a row whose system role is secretary /
-- auditor / moderator / custom can never hold more than the policy
-- allows for that role. Founder and head roles (org_owner, org_setup,
-- org_admin, faculty_admin, group_admin, treasurer) are untouched.
CREATE OR REPLACE FUNCTION public.clamp_admin_permissions()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_role TEXT := LOWER(BTRIM(COALESCE(NEW.role, '')));
  v_pol  public.admin_position_policy%ROWTYPE;
BEGIN
  IF v_role NOT IN ('secretary', 'auditor', 'moderator', 'custom') THEN
    RETURN NEW;
  END IF;

  SELECT p.* INTO v_pol
  FROM public.admin_position_policy p
  WHERE p.position_key = v_role;

  IF NOT FOUND THEN
    -- No policy row: fail closed.
    NEW.can_create_payments  := FALSE;
    NEW.can_approve_payments := FALSE;
    NEW.can_manage_members   := FALSE;
    NEW.can_manage_admins    := FALSE;
    NEW.can_manage_expenses  := FALSE;
    NEW.can_view_analytics   := FALSE;
    NEW.can_export_data      := FALSE;
    NEW.can_manage_settings  := FALSE;
    RETURN NEW;
  END IF;

  NEW.can_create_payments  := COALESCE(NEW.can_create_payments,  FALSE) AND v_pol.can_create_payments;
  NEW.can_approve_payments := COALESCE(NEW.can_approve_payments, FALSE) AND v_pol.can_approve_payments;
  NEW.can_manage_members   := COALESCE(NEW.can_manage_members,   FALSE) AND v_pol.can_manage_members
                              AND COALESCE(NEW.scope_level, 'group') IN ('group', 'org');
  NEW.can_manage_admins    := COALESCE(NEW.can_manage_admins,    FALSE) AND v_pol.can_manage_admins;
  NEW.can_manage_expenses  := COALESCE(NEW.can_manage_expenses,  FALSE) AND v_pol.can_manage_expenses;
  NEW.can_view_analytics   := COALESCE(NEW.can_view_analytics,   FALSE) AND v_pol.can_view_analytics;
  NEW.can_export_data      := COALESCE(NEW.can_export_data,      FALSE) AND v_pol.can_export_data;
  NEW.can_manage_settings  := COALESCE(NEW.can_manage_settings,  FALSE) AND v_pol.can_manage_settings;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clamp_admin_permissions ON public.member_admins;
CREATE TRIGGER trg_clamp_admin_permissions
  BEFORE INSERT OR UPDATE OF
    role, scope_level,
    can_create_payments, can_approve_payments, can_manage_members, can_manage_admins,
    can_manage_expenses, can_view_analytics, can_export_data, can_manage_settings
  ON public.member_admins
  FOR EACH ROW
  EXECUTE FUNCTION public.clamp_admin_permissions();

-- ════════════════════════════════════════════════════════════
-- 7) Close the front doors
-- ════════════════════════════════════════════════════════════
-- None of these is called by the app (verified: src/ and api/ only use
-- cast_claim_vote_v2, submit_claim_v2, confirm_claim_by_parent_exec,
-- and promote_stale_claims). All are SECURITY DEFINER internals or
-- dead code that any browser client could call directly.
--
--   _finalize_claim_layer4   self-approve your own claim
--   set_member_admin_role    make anyone org_admin; no caller check
--   cast_claim_vote (v1)     legacy vote path
--   finalize_claim_if_ready  legacy grant path (raw claimed_role, all flags)
--
-- Their only legitimate callers (evaluate_claim,
-- confirm_claim_by_parent_exec, platform_grant_claim) are SECURITY
-- DEFINER, so they keep working.
DO $$
DECLARE
  v_sig TEXT;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public._finalize_claim_layer4(uuid,text,uuid)',
    'public.set_member_admin_role(uuid,uuid,text,jsonb,boolean)',
    'public.cast_claim_vote(uuid,uuid,text,text)',
    'public.finalize_claim_if_ready(uuid)'
  ] LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);
    END IF;
  END LOOP;
END $$;

-- ════════════════════════════════════════════════════════════
-- 8) Repair existing over-privileged rows (snapshot first)
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.admin_permission_backfill_151 (
  member_admin_id        UUID PRIMARY KEY,
  claim_id               UUID,
  organization_id        UUID,
  member_id              UUID,
  group_id               UUID,
  tier                   TEXT,
  old_role               TEXT,
  old_role_label         TEXT,
  old_scope_level        TEXT,
  old_flags              JSONB,
  old_can_manage_payout  BOOLEAN,
  new_role               TEXT,
  new_flags              JSONB,
  role_changed           BOOLEAN NOT NULL DEFAULT FALSE,
  applied_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.admin_permission_backfill_151 ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.admin_payout_flag_backfill_151 (
  member_admin_id       UUID PRIMARY KEY,
  role                  TEXT,
  role_label            TEXT,
  old_can_manage_payout BOOLEAN,
  new_can_manage_payout BOOLEAN,
  applied_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.admin_payout_flag_backfill_151 ENABLE ROW LEVEL SECURITY;

-- Target: rows that came FROM A CLAIM whose position resolves to
-- officer / auditor / none, and that are not also a legitimate
-- control/finance seat. Founders (org_owner / org_setup / super_admin)
-- are never touched. Working execs (control, finance) are never touched.
CREATE TEMP TABLE t151_targets ON COMMIT DROP AS
SELECT DISTINCT ON (ma.id)
       ma.id              AS admin_id,
       cr.id              AS claim_id,
       ma.organization_id, ma.member_id, ma.group_id,
       ma.role            AS old_role,
       ma.role_label      AS old_label,
       ma.scope_level     AS old_scope,
       ma.can_create_payments  AS o_cp,  ma.can_approve_payments AS o_ap,
       ma.can_manage_members   AS o_mm,  ma.can_manage_admins    AS o_ma,
       ma.can_manage_expenses  AS o_me,  ma.can_view_analytics   AS o_va,
       ma.can_export_data      AS o_ed,  ma.can_manage_settings  AS o_ms,
       ma.can_manage_payout    AS o_pay,
       g.tier,
       g.system_role      AS new_role,
       g.can_create_payments   AS n_cp,  g.can_approve_payments  AS n_ap,
       g.can_manage_members    AS n_mm,  g.can_manage_admins     AS n_ma,
       g.can_manage_expenses   AS n_me,  g.can_view_analytics    AS n_va,
       g.can_export_data       AS n_ed,  g.can_manage_settings   AS n_ms
FROM public.member_admins ma
JOIN public.claim_requests cr ON cr.resulting_admin_id = ma.id
CROSS JOIN LATERAL public.derive_admin_grant(cr.claimed_role, cr.claimed_scope) g
WHERE g.tier IN ('officer', 'auditor', 'none')
  AND ma.role NOT IN ('org_owner', 'super_admin', 'org_setup')
  AND NOT EXISTS (
        SELECT 1
        FROM public.claim_requests cr2
        CROSS JOIN LATERAL public.derive_admin_grant(cr2.claimed_role, cr2.claimed_scope) g2
        WHERE cr2.resulting_admin_id = ma.id
          AND g2.tier IN ('control', 'finance')
      )
  AND (   ma.role IS DISTINCT FROM g.system_role
       OR COALESCE(ma.can_create_payments,  FALSE) IS DISTINCT FROM g.can_create_payments
       OR COALESCE(ma.can_approve_payments, FALSE) IS DISTINCT FROM g.can_approve_payments
       OR COALESCE(ma.can_manage_members,   FALSE) IS DISTINCT FROM g.can_manage_members
       OR COALESCE(ma.can_manage_admins,    FALSE) IS DISTINCT FROM g.can_manage_admins
       OR COALESCE(ma.can_manage_expenses,  FALSE) IS DISTINCT FROM g.can_manage_expenses
       OR COALESCE(ma.can_view_analytics,   FALSE) IS DISTINCT FROM g.can_view_analytics
       OR COALESCE(ma.can_export_data,      FALSE) IS DISTINCT FROM g.can_export_data
       OR COALESCE(ma.can_manage_settings,  FALSE) IS DISTINCT FROM g.can_manage_settings
       OR COALESCE(ma.can_manage_payout,    FALSE) = TRUE)
ORDER BY ma.id, cr.updated_at DESC NULLS LAST;

-- Snapshot BEFORE changing anything.
INSERT INTO public.admin_permission_backfill_151 (
  member_admin_id, claim_id, organization_id, member_id, group_id, tier,
  old_role, old_role_label, old_scope_level, old_flags, old_can_manage_payout,
  new_role, new_flags
)
SELECT t.admin_id, t.claim_id, t.organization_id, t.member_id, t.group_id, t.tier,
       t.old_role, t.old_label, t.old_scope,
       jsonb_build_object(
         'can_create_payments', t.o_cp, 'can_approve_payments', t.o_ap,
         'can_manage_members',  t.o_mm, 'can_manage_admins',    t.o_ma,
         'can_manage_expenses', t.o_me, 'can_view_analytics',   t.o_va,
         'can_export_data',     t.o_ed, 'can_manage_settings',  t.o_ms),
       t.o_pay,
       t.new_role,
       jsonb_build_object(
         'can_create_payments', t.n_cp, 'can_approve_payments', t.n_ap,
         'can_manage_members',  t.n_mm, 'can_manage_admins',    t.n_ma,
         'can_manage_expenses', t.n_me, 'can_view_analytics',   t.n_va,
         'can_export_data',     t.n_ed, 'can_manage_settings',  t.n_ms)
FROM t151_targets t
ON CONFLICT (member_admin_id) DO NOTHING;

-- 8a) Move to the correct role + flags where it cannot collide with
--     another row (UNIQUE member, org, group, role).
WITH ranked AS (
  SELECT t.*,
         ROW_NUMBER() OVER (
           PARTITION BY t.member_id, t.organization_id, t.group_id, t.new_role
           ORDER BY t.admin_id) AS rn
  FROM t151_targets t
), safe AS (
  SELECT r.*
  FROM ranked r
  WHERE r.rn = 1
    AND r.old_role <> r.new_role
    AND NOT EXISTS (
          SELECT 1 FROM public.member_admins x
          WHERE x.id <> r.admin_id
            AND x.member_id       = r.member_id
            AND x.organization_id = r.organization_id
            AND x.group_id IS NOT DISTINCT FROM r.group_id
            AND x.role            = r.new_role)
)
UPDATE public.member_admins ma
SET role                 = s.new_role,
    can_create_payments  = s.n_cp, can_approve_payments = s.n_ap,
    can_manage_members   = s.n_mm, can_manage_admins    = s.n_ma,
    can_manage_expenses  = s.n_me, can_view_analytics   = s.n_va,
    can_export_data      = s.n_ed, can_manage_settings  = s.n_ms,
    can_manage_payout    = FALSE,
    updated_at           = NOW()
FROM safe s
WHERE ma.id = s.admin_id;

UPDATE public.admin_permission_backfill_151 b
SET role_changed = TRUE
FROM public.member_admins ma
WHERE ma.id = b.member_admin_id
  AND ma.role = b.new_role
  AND b.old_role <> b.new_role;

-- 8b) Anything left (a role-change would have collided): keep the role
--     but strip the flags. Review these rows: role_changed = FALSE.
UPDATE public.member_admins ma
SET can_create_payments  = t.n_cp, can_approve_payments = t.n_ap,
    can_manage_members   = t.n_mm, can_manage_admins    = t.n_ma,
    can_manage_expenses  = t.n_me, can_view_analytics   = t.n_va,
    can_export_data      = t.n_ed, can_manage_settings  = t.n_ms,
    can_manage_payout    = FALSE,
    updated_at           = NOW()
FROM t151_targets t
WHERE ma.id = t.admin_id
  AND (   ma.can_create_payments  IS DISTINCT FROM t.n_cp
       OR ma.can_approve_payments IS DISTINCT FROM t.n_ap
       OR ma.can_manage_members   IS DISTINCT FROM t.n_mm
       OR ma.can_manage_admins    IS DISTINCT FROM t.n_ma
       OR ma.can_manage_expenses  IS DISTINCT FROM t.n_me
       OR ma.can_view_analytics   IS DISTINCT FROM t.n_va
       OR ma.can_export_data      IS DISTINCT FROM t.n_ed
       OR ma.can_manage_settings  IS DISTINCT FROM t.n_ms
       OR ma.can_manage_payout    IS DISTINCT FROM FALSE);

-- 8c) Re-derive payout eligibility for everyone under the fixed
--     is_finance_role (deputies / non-money roles lose it). Logged.
INSERT INTO public.admin_payout_flag_backfill_151 (
  member_admin_id, role, role_label, old_can_manage_payout, new_can_manage_payout)
SELECT ma.id, ma.role, ma.role_label, ma.can_manage_payout,
       public.is_finance_role(ma.role, ma.role_label, ma.scope_level)
FROM public.member_admins ma
WHERE ma.can_manage_payout IS DISTINCT FROM
      public.is_finance_role(ma.role, ma.role_label, ma.scope_level)
ON CONFLICT (member_admin_id) DO NOTHING;

UPDATE public.member_admins ma
SET can_manage_payout = public.is_finance_role(ma.role, ma.role_label, ma.scope_level),
    updated_at        = NOW()
WHERE ma.can_manage_payout IS DISTINCT FROM
      public.is_finance_role(ma.role, ma.role_label, ma.scope_level);

-- ════════════════════════════════════════════════════════════
-- 9) Report
-- ════════════════════════════════════════════════════════════
DO $$
DECLARE
  v_total    INT;
  v_moved    INT;
  v_stripped INT;
  v_payout   INT;
BEGIN
  SELECT COUNT(*) INTO v_total    FROM public.admin_permission_backfill_151;
  SELECT COUNT(*) INTO v_moved    FROM public.admin_permission_backfill_151 WHERE role_changed;
  SELECT COUNT(*) INTO v_stripped FROM public.admin_permission_backfill_151 WHERE NOT role_changed;
  SELECT COUNT(*) INTO v_payout   FROM public.admin_payout_flag_backfill_151;
  RAISE NOTICE
    'Migration 151 applied. Claim-granted rows corrected: % (role moved: %, flags stripped only: %). Payout flags re-derived: %. Review: SELECT * FROM admin_permission_backfill_151;',
    v_total, v_moved, v_stripped, v_payout;
END $$;

-- ════════════════════════════════════════════════════════════
-- 10) OPTIONAL, NOT RUN: normalise EXISTING finance rows
-- ════════════════════════════════════════════════════════════
-- New treasurer / financial secretary grants now get money flags only.
-- Existing ones keep the all-TRUE flags they were given before. To
-- bring them in line (this removes roster/admin/settings from working
-- treasurers and finsecs, so do it deliberately), run:
--
-- UPDATE public.member_admins ma
-- SET can_manage_members = FALSE, can_manage_admins = FALSE, can_manage_settings = FALSE,
--     updated_at = NOW()
-- WHERE ma.role = 'treasurer'
--   AND ma.verification_layer >= 4
--   AND (ma.can_manage_members OR ma.can_manage_admins OR ma.can_manage_settings);

-- ════════════════════════════════════════════════════════════
-- 11) OPTIONAL, NOT RUN: review finsecs who were over-granted before
-- ════════════════════════════════════════════════════════════
-- Before this migration, a financial_secretary who won a vote was
-- mapped to 'group_admin' (a class rep) with every flag. This
-- migration deliberately does NOT demote them automatically (a
-- working exec losing access overnight is worse than a review step).
-- List them, check each is really a finsec and not the class rep:
--
-- SELECT ma.id AS member_admin_id, om.full_name, ma.role, ma.role_label, cr.claimed_role
-- FROM public.member_admins ma
-- JOIN public.claim_requests cr ON cr.resulting_admin_id = ma.id
-- JOIN public.organization_members om ON om.id = ma.member_id
-- CROSS JOIN LATERAL public.derive_admin_grant(cr.claimed_role, cr.claimed_scope) g
-- WHERE g.tier = 'finance' AND ma.role IN ('group_admin', 'faculty_admin', 'org_admin');
--
-- To fix a row you have confirmed (replace the id), snapshot it then:
--
-- UPDATE public.member_admins
-- SET role = 'treasurer',
--     can_manage_members = FALSE, can_manage_admins = FALSE, can_manage_settings = FALSE,
--     updated_at = NOW()
-- WHERE id = '<member_admin_id>';

COMMIT;
