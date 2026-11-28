export interface StoredDashboardRole {
  kind: 'student' | 'exec';
  scopeLevel?: 'org' | 'unit' | 'group';
  groupId?: string | null;
  groupKind?: string | null;
  orgId?: string;
  memberId?: string;
}

export interface LocalMemberSession {
  status: 'none' | 'valid' | 'expired' | 'invalid';
  orgId?: string;
  orgSlug?: string;
  memberId?: string;
  groupId?: string;
  role?: StoredDashboardRole | null;
}

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readStoredRole(orgId: string, memberId: string): StoredDashboardRole | null {
  try {
    const raw = localStorage.getItem('pvx_active_role');
    if (!raw) return null;

    const role: unknown = JSON.parse(raw);
    if (!role || typeof role !== 'object') return null;
    const candidate = role as Record<string, unknown>;
    if (candidate.kind !== 'student' && candidate.kind !== 'exec') return null;
    if (candidate.orgId && candidate.orgId !== orgId) return null;
    if (candidate.memberId && candidate.memberId !== memberId) return null;

    return {
      kind: candidate.kind,
      scopeLevel:
        candidate.scopeLevel === 'org' ||
        candidate.scopeLevel === 'unit' ||
        candidate.scopeLevel === 'group'
          ? candidate.scopeLevel
          : undefined,
      groupId: typeof candidate.groupId === 'string' ? candidate.groupId : null,
      groupKind: typeof candidate.groupKind === 'string' ? candidate.groupKind : null,
      orgId,
      memberId,
    };
  } catch {
    return null;
  }
}

export function readLocalMemberSession(): LocalMemberSession {
  try {
    if (localStorage.getItem('pvx_auth') !== 'active') return { status: 'none' };

    const orgId = localStorage.getItem('pvx_org_id') || undefined;
    const orgSlug = localStorage.getItem('pvx_org_slug') || undefined;
    const memberId = localStorage.getItem('pvx_member_id') || undefined;
    const groupId = localStorage.getItem('pvx_group_id') || undefined;
    const token = localStorage.getItem('pvx_jwt');
    const session = { orgId, orgSlug, memberId, groupId };

    if (!orgId || !orgSlug || !memberId || !token) {
      return { status: 'invalid', ...session };
    }

    const claims = decodeJwtPayload(token);
    if (!claims || typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) {
      return { status: 'invalid', ...session };
    }
    if (claims.exp * 1000 <= Date.now()) {
      return { status: 'expired', ...session };
    }
    if (claims.sub !== memberId || (claims.org_id && claims.org_id !== orgId)) {
      return { status: 'invalid', ...session };
    }

    return {
      status: 'valid',
      ...session,
      role: readStoredRole(orgId, memberId),
    };
  } catch {
    return { status: 'none' };
  }
}
