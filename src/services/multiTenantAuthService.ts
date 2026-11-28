/**
 * Multi-Tenant Auth Service
 * Handles authentication scoped to organizations
 * Payvexo - Smart Payment & Dues Management
 */

import { supabase, getStoredAccessToken } from '@/config/supabase';
import { clearAppStorage } from '@/utils/orgScope';
import { readLocalMemberSession } from '@/utils/memberSession';
import type { OrganizationMember, MemberAdmin, Organization, OrganizationGroup, AggregatedPermissions } from '@/types/multiTenant';

// ============================================================
// TYPES
// ============================================================

export interface MultiTenantLoginResponse {
  member: OrganizationMember;
  organization: Organization;
  group: OrganizationGroup | null;
  adminRecords: MemberAdmin[];
  mustChangePassword: boolean;
}

interface MemberProfileUpdateData {
  full_name?: string;
  email?: string | null;
  phone?: string | null;
  section?: string | null;
  level?: string | null;
  avatar_url?: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  address?: string | null;
}

// ============================================================
// SESSION STORAGE KEYS
// ============================================================

const SESSION_KEYS = {
  AUTH_STATUS: 'pvx_auth',
  MEMBER_ID: 'pvx_member_id',
  ORG_ID: 'pvx_org_id',
  ORG_SLUG: 'pvx_org_slug',
  GROUP_ID: 'pvx_group_id',
  JWT: 'pvx_jwt',
};

// Layered-trust thresholds (Blueprint §13). Power is gated by verification_layer,
// NOT just "verified yes/no":
//   < 2  pending      → no admin at all
//   >= 2 acting       → school-email verified / peer-voted: setup + view only
//   >= 4 full         → money + manage members + all sensitive actions
// Mirrors the server gates so the client never offers an action the DB rejects.
const LAYER_ACTING = 2;
const LAYER_FULL = 4;
const layerOf = (a: MemberAdmin): number => Number((a as unknown as Record<string, unknown>).verification_layer ?? 0);

function isAuthRejection(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; status?: unknown; message?: unknown };
  return candidate.status === 401
    || candidate.code === 'PGRST301'
    || candidate.code === 'PGRST303'
    || (typeof candidate.message === 'string' && /\bjwt\b/i.test(candidate.message));
}

// ============================================================
// SERVICE
// ============================================================

export const multiTenantAuthService = {
  /**
   * Login with member ID and password, scoped to an organization.
   *
   * Credential verification happens server-side at /api/auth/login, which
   * returns a signed session token (JWT). We store the token so every
   * subsequent Supabase request carries it and RLS can enforce isolation.
   */
  async login(memberId: string, password: string, orgSlug: string, groupId?: string): Promise<MultiTenantLoginResponse> {
    try {
      const trimmedId = memberId.trim();
      const trimmedSlug = orgSlug.trim().toLowerCase();

      if (!trimmedId) throw new Error('Please enter your ID');
      if (!password) throw new Error('Please enter your password');
      if (!trimmedSlug) throw new Error('Organization is required');

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: trimmedId, password, orgSlug: trimmedSlug, groupId: groupId?.trim() || undefined }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || 'Login failed. Please try again.');
      }

      const org = json.organization as Organization;
      const grp = (json.group as OrganizationGroup | null) || null;
      const admins = (json.adminRecords || []) as MemberAdmin[];

      const fullMember: OrganizationMember = {
        ...(json.member as OrganizationMember),
        organization: org,
        ...(grp ? { group: grp } : {}),
        admin_records: admins,
        admin_permissions: this.aggregatePermissions(admins),
      };
      delete (fullMember as unknown as Record<string, unknown>).password_hash;

      // Persist the session token first so subsequent requests are authenticated.
      if (json.token) localStorage.setItem(SESSION_KEYS.JWT, json.token as string);
      this.saveSession(fullMember, org, grp);

      return {
        member: fullMember,
        organization: org,
        group: grp,
        adminRecords: admins,
        mustChangePassword: !!json.mustChangePassword,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Login failed. Please try again.';
      throw new Error(message);
    }
  },

  /**
   * Change password
   */
  async changePassword(memberId: string, currentPassword: string, newPassword: string): Promise<OrganizationMember> {
    try {
      if (!newPassword || newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters');
      }

      const { data, error } = await supabase.rpc('change_member_password', {
        p_member_id: memberId,
        p_current_password: currentPassword,
        p_new_password: newPassword,
      });

      if (error) {
        if (error.message?.includes('incorrect')) {
          throw new Error('Current password is incorrect');
        }
        throw new Error('Failed to change password. Please try again.');
      }

      const updated = Array.isArray(data) && data.length > 0 ? data[0] : data;
      if (!updated) throw new Error('Failed to change password');

      const cachedSession = this.getCachedSession();
      if (cachedSession) {
        this.saveSession(
          { ...cachedSession.member, ...updated, force_password_change: false },
          cachedSession.organization,
          cachedSession.group,
        );
      }

      return updated as OrganizationMember;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to change password';
      throw new Error(message);
    }
  },

  /**
   * Update member profile
   */
  async updateProfile(memberId: string, profileData: MemberProfileUpdateData): Promise<OrganizationMember> {
    try {
      const { data, error } = await supabase.rpc('update_member_profile', {
        p_member_id: memberId,
        p_profile: {
          full_name: profileData.full_name ?? undefined,
          email: profileData.email ?? undefined,
          phone: profileData.phone ?? undefined,
          section: profileData.section ?? undefined,
          level: profileData.level ?? undefined,
          avatar_url: profileData.avatar_url ?? undefined,
          date_of_birth: profileData.date_of_birth ?? undefined,
          gender: profileData.gender ?? undefined,
          address: profileData.address ?? undefined,
        },
      });

      if (error) throw error;
      const updated = Array.isArray(data) && data.length > 0 ? data[0] : data;
      if (!updated) throw new Error('Failed to update profile');

      const cachedSession = this.getCachedSession();
      if (cachedSession) {
        this.saveSession(
          { ...cachedSession.member, ...updated },
          cachedSession.organization,
          cachedSession.group,
        );
      }

      return updated as OrganizationMember;
    } catch (error) {
      console.error('Update profile error:', error);
      throw error;
    }
  },

  /**
   * Check if profile is complete
   */
  isProfileComplete(member: OrganizationMember | null): boolean {
    if (!member) return false;
    return Boolean(member.email && member.phone);
  },

  /**
   * Logout
   */
  async logout(): Promise<void> {
    // Wipe EVERYTHING sensitive — token, identity, role/org context AND
    // cached financial data — not just the 6 session keys. On a shared
    // device, leftover cached_dashboard_data / payments would otherwise
    // be readable by the next user.
    clearAppStorage();
  },

  /**
   * Save session to localStorage (minimal data only)
   */
  saveSession(member: OrganizationMember, org: Organization, group?: OrganizationGroup | null): void {
    try {
      localStorage.setItem(SESSION_KEYS.AUTH_STATUS, 'active');
      localStorage.setItem(SESSION_KEYS.MEMBER_ID, member.id);
      localStorage.setItem(SESSION_KEYS.ORG_ID, member.organization_id);
      localStorage.setItem(SESSION_KEYS.ORG_SLUG, org.slug);
      localStorage.setItem(SESSION_KEYS.GROUP_ID, member.group_id || '');

      if (org.id && org.name && org.slug && org.organization_type) {
        const cachedMember: OrganizationMember = {
          id: member.id,
          organization_id: member.organization_id,
          group_id: member.group_id || '',
          full_name: member.full_name || '',
          member_id: member.member_id || '',
          force_password_change: Boolean(member.force_password_change),
          login_count: Number(member.login_count || 0),
          is_active: Boolean(member.is_active),
          is_suspended: Boolean(member.is_suspended),
          created_at: member.created_at || '',
          updated_at: member.updated_at || '',
          email: member.email,
          phone: member.phone,
          level: member.level,
          section: member.section,
          avatar_url: member.avatar_url,
          organization: org,
          group: group ?? member.group,
          admin_records: member.admin_records || [],
          admin_permissions: member.admin_permissions,
        };
        localStorage.setItem('pvx_session_cache', JSON.stringify({
          member: cachedMember,
          organization: org,
          group: group ?? member.group ?? null,
          adminRecords: cachedMember.admin_records,
        }));
      }
    } catch (error) {
      console.error('Error saving session:', error);
    }
  },

  getCachedSession(): MultiTenantLoginResponse | null {
    const localSession = readLocalMemberSession();
    if (localSession.status !== 'valid') return null;

    try {
      const raw = localStorage.getItem('pvx_session_cache');
      if (!raw) return null;
      const cached: unknown = JSON.parse(raw);
      if (!cached || typeof cached !== 'object') return null;

      const snapshot = cached as Record<string, unknown>;
      const member = snapshot.member as OrganizationMember | undefined;
      const organization = snapshot.organization as Organization | undefined;
      const group = (snapshot.group as OrganizationGroup | null | undefined) ?? null;
      const adminRecords = Array.isArray(snapshot.adminRecords)
        ? snapshot.adminRecords as MemberAdmin[]
        : [];

      if (
        !member ||
        !organization ||
        typeof member.full_name !== 'string' ||
        typeof member.member_id !== 'string' ||
        member.is_active !== true ||
        member.id !== localSession.memberId ||
        member.organization_id !== localSession.orgId ||
        organization.id !== localSession.orgId ||
        organization.slug !== localSession.orgSlug
      ) {
        return null;
      }

      const fullMember: OrganizationMember = {
        ...member,
        organization,
        ...(group ? { group } : {}),
        admin_records: adminRecords,
        admin_permissions: this.aggregatePermissions(adminRecords),
      };

      return {
        member: fullMember,
        organization,
        group,
        adminRecords,
        mustChangePassword: Boolean(member.force_password_change),
      };
    } catch (error) {
      console.warn('Could not restore cached member session:', error);
      return null;
    }
  },

  /**
   * Get current authenticated member
   */
  async getCurrentMember(): Promise<MultiTenantLoginResponse | null> {
    try {
      const authStatus = localStorage.getItem(SESSION_KEYS.AUTH_STATUS);
      if (authStatus !== 'active') return null;

      // The session token is the real credential. If it's missing or expired,
      // the session is definitively over — clear it and force re-login.
      if (!getStoredAccessToken()) {
        this.clearSession();
        return null;
      }

      const memberId = localStorage.getItem(SESSION_KEYS.MEMBER_ID);
      const orgId = localStorage.getItem(SESSION_KEYS.ORG_ID);
      if (!memberId || !orgId) return null;

      // Fetch member with relations
      const { data: member, error: memberError } = await supabase
        .from('organization_members')
        .select('*')
        .eq('id', memberId)
        .eq('organization_id', orgId)
        .single();

      if (memberError) {
        if (memberError.code === 'PGRST116' || isAuthRejection(memberError)) {
          this.clearSession();
          return null;
        }
        throw memberError;
      }
      if (!member || !member.is_active) {
        this.clearSession();
        return null;
      }

      // Fetch org
      const { data: org, error: orgError } = await supabase
        .from('organizations')
        .select('*')
        .eq('id', orgId)
        .eq('is_active', true)
        .single();

      if (orgError) {
        if (orgError.code === 'PGRST116' || isAuthRejection(orgError)) {
          this.clearSession();
          return null;
        }
        throw orgError;
      }
      if (!org) {
        this.clearSession();
        return null;
      }

      // Fetch group
      let grp: OrganizationGroup | null = null;
      if (member.group_id) {
        const { data, error: groupError } = await supabase
          .from('organization_groups')
          .select('*')
          .eq('id', member.group_id)
          .single();
        if (groupError && groupError.code !== 'PGRST116') throw groupError;
        grp = data as OrganizationGroup | null;
      }

      // Fetch admin records
      const { data: adminRecords, error: adminError } = await supabase
        .from('member_admins')
        .select('*')
        .eq('member_id', memberId)
        .eq('is_active', true);
      if (adminError) throw adminError;

      const admins = (adminRecords || []) as MemberAdmin[];
      const permissions = this.aggregatePermissions(admins);

      const fullMember: OrganizationMember = {
        ...(member as OrganizationMember),
        organization: org as Organization,
        ...(grp ? { group: grp } : {}),
        admin_records: admins,
        admin_permissions: permissions,
      };

      delete (fullMember as unknown as Record<string, unknown>).password_hash;

      // Refresh session storage with group scope
      this.saveSession(fullMember, org as Organization, grp);

      return {
        member: fullMember,
        organization: org as Organization,
        group: grp,
        adminRecords: admins,
        mustChangePassword: member.force_password_change,
      };
    } catch (error) {
      console.error('Get current member error:', error);
      if (isAuthRejection(error)) {
        this.clearSession();
        return null;
      }
      throw error;
    }
  },

  /**
   * Clear session data
   */
  clearSession(): void {
    // Full sensitive-storage wipe (see logout). Session invalidation
    // must not leave cached financial data or role context behind.
    clearAppStorage();
  },

  /**
   * Aggregate permissions from all admin records
   */
  aggregatePermissions(admins: MemberAdmin[]): AggregatedPermissions {
    if (!admins || admins.length === 0) {
      return {
        can_create_payments: false,
        can_approve_payments: false,
        can_manage_members: false,
        can_manage_admins: false,
        can_manage_expenses: false,
        can_view_analytics: false,
        can_export_data: false,
        can_manage_settings: false,
      };
    }

    return {
      can_create_payments: admins.some(a => a.can_create_payments),
      can_approve_payments: admins.some(a => a.can_approve_payments),
      can_manage_members: admins.some(a => a.can_manage_members),
      can_manage_admins: admins.some(a => a.can_manage_admins),
      can_manage_expenses: admins.some(a => a.can_manage_expenses),
      can_view_analytics: admins.some(a => a.can_view_analytics),
      can_export_data: admins.some(a => a.can_export_data),
      can_manage_settings: admins.some(a => a.can_manage_settings),
    };
  },

  /**
   * Check if member is any kind of admin
   */
  isAdmin(member: OrganizationMember | null): boolean {
    if (!member?.admin_records) return false;
    return member.admin_records.length > 0;
  },

  /**
   * Check if member has a specific role
   */
  hasRole(member: OrganizationMember | null, role: string): boolean {
    if (!member?.admin_records) return false;
    return member.admin_records.some(a => a.role === role);
  },

  /**
   * Check if member has a specific permission
   */
  hasPermission(member: OrganizationMember | null, permission: keyof AggregatedPermissions): boolean {
    if (!member?.admin_permissions) return false;
    return member.admin_permissions[permission] === true;
  },

  /**
   * FULLY-verified admin = an active admin row at verification_layer >= 4.
   * Layer 4 is the trust anchor where money + sensitive actions unlock
   * (parent-exec confirmed, bootstrap-complete, or platform override).
   * Email-only (Layer 2) and peer-voted (Layer 3) are NOT full — see isActingAdmin.
   */
  isVerifiedAdmin(member: OrganizationMember | null): boolean {
    if (!member?.admin_records) return false;
    return member.admin_records.some(a => a.is_active && layerOf(a) >= LAYER_FULL);
  },

  /**
   * ACTING admin = an active admin row at verification_layer >= 2 (school-email
   * verified or peer-voted, but not yet fully verified). Acting execs may set up
   * org structure and view, but NOT collect money or manage members. A pending
   * (Layer < 2) founder is not even acting.
   */
  isActingAdmin(member: OrganizationMember | null): boolean {
    if (!member?.admin_records) return false;
    return member.admin_records.some(a => a.is_active && layerOf(a) >= LAYER_ACTING);
  },

  /**
   * Holds `permission` via a FULLY-verified (Layer 4) admin record. Gates the
   * money/sensitive actions so an email-only exec can never reach them
   * (mirrors create_due_with_scope_check's layer gate).
   */
  hasVerifiedPermission(member: OrganizationMember | null, permission: keyof AggregatedPermissions): boolean {
    if (!member?.admin_records) return false;
    return member.admin_records.some(
      a => a.is_active && layerOf(a) >= LAYER_FULL
        && (a as unknown as Record<string, boolean>)[permission] === true
    );
  },

  /**
   * School-email verification — request an OTP to the member's institutional email.
   */
  async requestSchoolEmailCode(
    memberId: string,
    email: string,
  ): Promise<{ ok: boolean; error?: string; sentTo?: string }> {
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', memberId, email }),
      });
      return await res.json().catch(() => ({ ok: false, error: 'Network error' }));
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Network error' };
    }
  },

  /**
   * School-email verification — confirm the OTP; promotes the exec to verified.
   */
  async confirmSchoolEmailCode(
    memberId: string,
    code: string,
  ): Promise<{ ok: boolean; error?: string; message?: string; promoted?: number }> {
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'confirm', memberId, code }),
      });
      return await res.json().catch(() => ({ ok: false, error: 'Network error' }));
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Network error' };
    }
  },

  /**
   * Global identity — every organization this person belongs to (one login,
   * many orgs). Feeds the org switcher. Returns [] for a single-org member.
   */
  async listMyOrganizations(memberId: string): Promise<MembershipSummary[]> {
    try {
      const { data } = await supabase.rpc('get_my_memberships', { p_member_id: memberId });
      if (data && (data as { ok?: boolean }).ok) {
        return ((data as { memberships?: MembershipSummary[] }).memberships || []);
      }
    } catch { /* RPC not deployed yet */ }
    return [];
  },

  /**
   * Switch the active session to another org the SAME account owns. No password
   * is needed — the current JWT proves identity server-side. Re-mints the token
   * and rewrites the session so RLS scopes to the new membership.
   */
  async switchOrganization(targetMemberId: string): Promise<MultiTenantLoginResponse> {
    const token = getStoredAccessToken();
    if (!token) throw new Error('Your session expired. Please sign in again.');

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'switch', token, targetMemberId }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) throw new Error(json?.error || 'Could not switch organization.');

    const org = json.organization as Organization;
    const grp = (json.group as OrganizationGroup | null) || null;
    const admins = (json.adminRecords || []) as MemberAdmin[];
    const fullMember: OrganizationMember = {
      ...(json.member as OrganizationMember),
      organization: org,
      ...(grp ? { group: grp } : {}),
      admin_records: admins,
      admin_permissions: this.aggregatePermissions(admins),
    };
    delete (fullMember as unknown as Record<string, unknown>).password_hash;

    if (json.token) localStorage.setItem(SESSION_KEYS.JWT, json.token as string);
    this.saveSession(fullMember, org, grp);

    return {
      member: fullMember,
      organization: org,
      group: grp,
      adminRecords: admins,
      mustChangePassword: false,
    };
  },

  /**
   * Link a newly-created org's founder membership to the current account, so a
   * person who creates a second org keeps a single identity across both.
   */
  async attachMembershipToAccount(callerMemberId: string, targetMemberId: string): Promise<void> {
    try {
      await supabase.rpc('attach_member_to_my_account', {
        p_caller_member_id: callerMemberId,
        p_target_member_id: targetMemberId,
      });
    } catch { /* best effort — switcher falls back to email-linked memberships */ }
  },
};

export interface MembershipSummary {
  member_id: string;
  human_id: string;
  org_id: string;
  org_name: string;
  org_slug: string;
  logo_url: string | null;
  org_state: string;
  group_id: string | null;
  group_name: string | null;
  is_current: boolean;
  is_admin: boolean;
  role_label: string | null;
  verification_layer: number;
}

export default multiTenantAuthService;
