/**
 * Fire-and-forget funnel events (migrations 152 + 158).
 * Never throws, never blocks the UI, never sends personal data.
 */
import { supabase } from '@/config/supabase';

export type FunnelEvent =
  | 'landing_view' | 'landing_intent_member' | 'landing_intent_setup' | 'landing_cta_find_class'
  | 'landing_search_focus' | 'landing_search_run' | 'landing_search_none'
  | 'landing_chip_click' | 'landing_result_click' | 'landing_create_click'
  | 'landing_dupe_shown' | 'landing_dupe_joined'
  | 'setup_step_view' | 'setup_submitted';

let memorySession: string | null = null;

function sessionId(): string {
  try {
    const existing = sessionStorage.getItem('pvx_funnel_sid');
    if (existing) return existing;
    const id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 64);
    sessionStorage.setItem('pvx_funnel_sid', id);
    return id;
  } catch {
    memorySession ??= `m-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return memorySession;
  }
}

const sentOnce = new Set<string>();

/** `dedupe` sends the event at most once per page load (use for views and focus). */
export function trackFunnel(event: FunnelEvent, meta: Record<string, string | number | boolean> = {}, dedupe = false): void {
  try {
    const key = `${event}:${JSON.stringify(meta)}`;
    if (dedupe) {
      if (sentOnce.has(key)) return;
      sentOnce.add(key);
    }
    void Promise.resolve(
      supabase.rpc('log_funnel_event', { p_event: event, p_session_id: sessionId(), p_meta: meta }),
    ).catch(() => undefined);
  } catch {
    /* telemetry must never break the app */
  }
}
