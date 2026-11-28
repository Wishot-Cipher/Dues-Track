import type { StoredDashboardRole } from '@/utils/memberSession';

export function getExecDashboardPath(role: StoredDashboardRole): string {
  if (role.scopeLevel !== 'unit') return '/admin/dashboard';

  const groupKind = (role.groupKind || '').toLowerCase();
  if (groupKind === 'faculty' || groupKind === 'college') return '/admin/faculty';
  if (role.groupId) return '/admin/dept';
  return '/admin/dashboard';
}

export function getRoleDashboardPath(orgSlug: string, role?: StoredDashboardRole | null): string {
  const basePath = `/${encodeURIComponent(orgSlug)}`;
  if (role?.kind === 'exec') return `${basePath}${getExecDashboardPath(role)}`;
  return `${basePath}/dashboard`;
}
