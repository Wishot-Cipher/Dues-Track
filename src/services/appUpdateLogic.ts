/**
 * Pure decisions for the app-update system. No browser APIs here so the rules
 * can be tested on their own (see appUpdateLogic.check.ts).
 */

export type UpdateStatus = 'current' | 'available' | 'required';

export interface VersionInfo {
  /** Build time (ms since epoch) of the newest deploy. */
  build: number;
  /** Builds older than this must update before use. 0 = no minimum. */
  min: number;
}

/** What should this running build do, given the newest version.json? */
export function decideStatus(current: number, info: VersionInfo | null): UpdateStatus {
  if (!info || !Number.isFinite(info.build) || !Number.isFinite(current)) return 'current';
  if (info.min > 0 && current < info.min) return 'required';
  return info.build !== current ? 'available' : 'current';
}

/** Parse version.json defensively: anything odd means "no information". */
export function parseVersionInfo(raw: unknown): VersionInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const build = Number(o.build);
  const min = Number(o.min ?? 0);
  if (!Number.isFinite(build) || build <= 0) return null;
  return { build, min: Number.isFinite(min) && min > 0 ? min : 0 };
}

/** Screens where a surprise reload could lose money, uploads or typed work. */
const BUSY_PATHS = /\/(payment|pay|checkout|verify|verify-email|claim|register|bring-school|add-faculty|new|upload|import|handover)(\/|$)/i;

export interface SafetyContext {
  pathname: string;
  /** True when the user is typing in a field that has content. */
  typing: boolean;
}

export function isSafeToReload(ctx: SafetyContext): boolean {
  return !ctx.typing && !BUSY_PATHS.test(ctx.pathname);
}

/**
 * Reload-loop guard. After an update attempt we remember what we tried.
 *  - first try for a target build: normal (activate new worker, reload)
 *  - second try inside the window: hard clean (drop worker + caches, reload)
 *  - third try inside the window: stop auto-trying; show the manual button
 */
export type ApplyPlan = 'normal' | 'hard' | 'manual';

export function planApply(prev: { target: number; tries: number; at: number } | null, target: number, now: number): ApplyPlan {
  const WINDOW_MS = 2 * 60 * 1000;
  if (!prev || prev.target !== target || now - prev.at > WINDOW_MS) return 'normal';
  if (prev.tries <= 1) return 'hard';
  return 'manual';
}
