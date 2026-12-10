/** Console read/write for the drop-off funnel and the empty-class cleanup (migrations 159, 160). */
import { supabase } from '@/config/supabase';
import { getPlatformAdmin } from '@/services/platformAdminService';

async function rpc<T>(fn: string, extra: Record<string, unknown> = {}): Promise<T> {
  const admin = getPlatformAdmin();
  if (!admin?.session_token) throw new Error('Not authenticated');
  const { data, error } = await supabase.rpc(fn, { p_session_token: admin.session_token, ...extra });
  if (error) throw new Error(error.message);
  if (!data?.ok) throw new Error(data?.error || 'Request failed');
  return data as T;
}

export interface FunnelOverview {
  days: number;
  tracking_started: string | null;
  events: Record<string, number>;
  members: Record<string, number>;
  create_sources: Record<string, number>;
  daily: Array<{ day: string; visits: number; found_school: number; create_clicks: number; submitted: number }>;
  errors: Array<{ message: string; url: string; kind: string; occurrences: number; sessions: number; last_seen: string }>;
}
export const getFunnelOverview = (days: number) => rpc<FunnelOverview & { ok: boolean }>('platform_funnel_overview', { p_days: days });

export interface CleanupCandidate {
  group_id: string; group_name: string; group_kind: string;
  org_id: string; org_slug: string; org_name: string;
  created_at: string; deadline: string; days_left: number;
  members: number; extended: boolean; warned: boolean;
  state: 'safe' | 'blocked' | 'exempt';
  blockers: Record<string, number>;
}
export interface CleanupLogRow { id: number; ran_at: string; action: string; group_name: string | null; group_kind: string | null; org_slug: string | null; detail: Record<string, unknown> }
export interface CleanupOverview {
  settings: { enabled: boolean; grace_days: number; last_run_at: string | null; last_summary: Record<string, number | boolean> | null };
  candidates: CleanupCandidate[];
  log: CleanupLogRow[];
}
export const getCleanupOverview = () => rpc<CleanupOverview & { ok: boolean }>('platform_cleanup_overview');
export const configureCleanup = (enabled: boolean, graceDays: number) => rpc('platform_cleanup_configure', { p_enabled: enabled, p_grace_days: graceDays });
export const exemptClass = (groupId: string, exempt: boolean) => rpc('platform_cleanup_exempt', { p_group_id: groupId, p_exempt: exempt });
export const cleanupDryRun = () => rpc<{ ok: boolean; summary: Record<string, number | boolean> }>('platform_cleanup_dry_run');
