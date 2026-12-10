-- ============================================================
-- 157: server-side role grant / revoke (replaces client member_admins writes)
-- ============================================================
-- OrgMembersPage used to insert/delete member_admins rows straight from the
-- browser. This moves that decision into one SECURITY DEFINER function that is
-- only callable by service_role (via api/_lib/orgRoles.ts, which supplies the
-- caller id from the signed session token).
--
-- Rules enforced here:
--   * caller must be an active member with can_manage_admins in the same org
--   * 'admin' (org_admin) is org-tier: caller must hold an org-scope admin row
--   * 'finsec' / 'class_rep' are class-tier: caller needs an org-scope row, or a
--     row on that class, or on the class's parent unit
--   * target must be an active member of the same org (and of that class for
--     class-tier roles); nobody can change their own roles
--   * granted permissions come from this function, never from the caller
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_member_role(
  p_caller_id UUID,
  p_target_id UUID,
  p_role      TEXT,
  p_group_id  UUID,
  p_grant     BOOLEAN DEFAULT TRUE
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_caller  organization_members%ROWTYPE;
  v_target  organization_members%ROWTYPE;
  v_group   organization_groups%ROWTYPE;
  v_db_role TEXT;
  v_org_tier BOOLEAN := (p_role = 'admin');
  v_allowed BOOLEAN;
  v_label   TEXT;
  v_existing UUID;
BEGIN
  IF p_role NOT IN ('admin', 'finsec', 'class_rep') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unknown role');
  END IF;
  v_db_role := CASE p_role WHEN 'admin' THEN 'org_admin' WHEN 'finsec' THEN 'treasurer' ELSE 'group_admin' END;
  v_label   := CASE p_role WHEN 'admin' THEN 'Admin' WHEN 'finsec' THEN 'FinSec' ELSE 'Class Rep' END;

  SELECT * INTO v_caller FROM organization_members WHERE id = p_caller_id AND is_active AND NOT COALESCE(is_suspended, FALSE);
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Not allowed'); END IF;
  SELECT * INTO v_target FROM organization_members WHERE id = p_target_id AND is_active;
  IF NOT FOUND OR v_target.organization_id <> v_caller.organization_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Member not found');
  END IF;
  IF v_target.id = v_caller.id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You cannot change your own roles');
  END IF;

  IF NOT v_org_tier THEN
    SELECT * INTO v_group FROM organization_groups WHERE id = p_group_id AND organization_id = v_caller.organization_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Class not found'); END IF;
    IF v_target.group_id IS DISTINCT FROM v_group.id THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Member is not in this class');
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM member_admins ma
    WHERE ma.member_id = v_caller.id
      AND ma.organization_id = v_caller.organization_id
      AND ma.is_active
      AND ma.can_manage_admins
      AND (
        COALESCE(ma.scope_level, '') = 'org'
        OR (NOT v_org_tier AND (ma.group_id = v_group.id OR ma.group_id = v_group.parent_group_id))
      )
  ) INTO v_allowed;
  IF NOT v_allowed THEN RETURN jsonb_build_object('ok', false, 'error', 'You do not have permission to manage roles here'); END IF;

  SELECT ma.id INTO v_existing FROM member_admins ma
  WHERE ma.member_id = v_target.id AND ma.organization_id = v_caller.organization_id
    AND ma.role = ANY (CASE WHEN v_org_tier THEN ARRAY['admin','org_admin'] ELSE ARRAY[v_db_role] END)
    AND (v_org_tier OR ma.group_id = v_group.id)
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    IF p_grant THEN RETURN jsonb_build_object('ok', true, 'action', 'unchanged'); END IF;
    DELETE FROM member_admins WHERE id = v_existing;
    INSERT INTO notifications (member_id, organization_id, group_id, type, title, message, link)
    VALUES (v_target.id, v_caller.organization_id, CASE WHEN v_org_tier THEN NULL ELSE v_group.id END, 'role_removed',
            v_label || ' Role Removed', 'Your ' || v_label || ' role has been removed.', '/profile');
    RETURN jsonb_build_object('ok', true, 'action', 'removed');
  END IF;

  IF NOT p_grant THEN RETURN jsonb_build_object('ok', true, 'action', 'unchanged'); END IF;

  INSERT INTO member_admins (
    member_id, organization_id, group_id, role, scope_level,
    can_create_payments, can_approve_payments, can_manage_members, can_manage_admins,
    can_manage_expenses, can_view_analytics, can_export_data, can_manage_settings, appointed_by
  ) VALUES (
    v_target.id, v_caller.organization_id, CASE WHEN v_org_tier THEN NULL ELSE v_group.id END, v_db_role,
    CASE WHEN v_org_tier THEN 'org' ELSE 'group' END,
    TRUE, TRUE, p_role <> 'finsec', p_role <> 'finsec',
    TRUE, TRUE, TRUE, p_role <> 'finsec',
    (SELECT id FROM member_admins WHERE member_id = v_caller.id AND organization_id = v_caller.organization_id AND is_active AND can_manage_admins ORDER BY (scope_level = 'org') DESC LIMIT 1)
  );
  INSERT INTO notifications (member_id, organization_id, group_id, type, title, message, link)
  VALUES (v_target.id, v_caller.organization_id, CASE WHEN v_org_tier THEN NULL ELSE v_group.id END, 'role_assigned',
          v_label || ' Role Granted', 'You have been granted ' || v_label || ' privileges.', '/admin/dashboard');
  RETURN jsonb_build_object('ok', true, 'action', 'granted');
END;
$$;

REVOKE ALL ON FUNCTION public.set_member_role(UUID, UUID, TEXT, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_member_role(UUID, UUID, TEXT, UUID, BOOLEAN) TO service_role;
