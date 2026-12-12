/**
 * App update runtime.
 *
 * Every deploy writes /version.json (never cached). The running app compares
 * its own build time with it:
 *   - on load, when the app comes back to the foreground, when the phone
 *     comes back online, every few minutes, and when the service worker changes
 *   - 'available': newer build exists. Applied automatically at a safe moment
 *     (see isSafeToReload), otherwise the user gets an "Update now" banner.
 *   - 'required': this build is below the minimum. Full-screen update.
 * After an update the app shows a short "up to date" confirmation.
 */

import {
  decideStatus, parseVersionInfo, isSafeToReload, planApply,
  type UpdateStatus, type VersionInfo,
} from './appUpdateLogic';

export interface UpdateState {
  status: UpdateStatus;
  /** True while the page is switching to the new version. */
  applying: boolean;
  /** True briefly after a successful update. */
  justUpdated: boolean;
  /** Auto-update gave up (reload loop guard): user must tap the button. */
  manualOnly: boolean;
  /** An update is waiting but the user is mid-task, so it will not be forced yet. */
  deferred: boolean;
}

const BUILD = typeof __BUILD_ID__ === 'number' ? __BUILD_ID__ : NaN;
const ATTEMPT_KEY = 'pvx_update_attempt';
const BUILD_KEY = 'pvx_build_seen';

let state: UpdateState = { status: 'current', applying: false, justUpdated: false, manualOnly: false, deferred: false };
let latest: VersionInfo | null = null;
let started = false;
let hiddenAt = 0;
const listeners = new Set<() => void>();

function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const getUpdateState = () => state;
export const subscribeUpdate = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function isTyping(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return (el as HTMLTextAreaElement).value.length > 0;
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    return !['button', 'submit', 'checkbox', 'radio', 'search'].includes(input.type) && input.value.length > 0;
  }
  return false;
}

export const safeNow = () => isSafeToReload({ pathname: window.location.pathname, typing: isTyping() });

export async function checkForUpdate(): Promise<void> {
  if (!Number.isFinite(BUILD) || state.applying) return;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    latest = parseVersionInfo(await res.json());
  } catch {
    return; // offline or blocked: try again later
  }
  const status = decideStatus(BUILD, latest);
  if (status === 'current') {
    // We are on the newest build: forget any earlier update attempt.
    try { sessionStorage.removeItem(ATTEMPT_KEY); } catch { /* ignore */ }
  }
  set({ status, deferred: status !== 'current' && !safeNow(), manualOnly: status === 'current' ? false : state.manualOnly });
  maybeAutoApply();
}

/** Apply now if the user is not in the middle of something. */
export function maybeAutoApply() {
  if (state.status === 'current' || state.applying || state.manualOnly) return;
  const safe = safeNow();
  if (state.deferred === safe) set({ deferred: !safe });
  if (safe) void applyUpdate();
}

/** `force` is the user tapping the button: skip the loop guard and do a full clean update. */
export async function applyUpdate(force = false): Promise<void> {
  if (state.applying || !latest) return;
  let prev: { target: number; tries: number; at: number } | null = null;
  try { prev = JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) || 'null'); } catch { /* ignore */ }
  const plan = force ? 'hard' : planApply(prev, latest.build, Date.now());
  if (plan === 'manual') { set({ manualOnly: true }); return; }

  try {
    sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify({
      target: latest.build,
      tries: plan === 'normal' ? 1 : (prev?.tries ?? 1) + 1,
      at: Date.now(),
    }));
  } catch { /* ignore */ }

  set({ applying: true, deferred: false });
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (plan === 'hard') {
        await reg?.unregister();
        if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
      } else if (reg) {
        await reg.update().catch(() => undefined);
        reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
        // Give a freshly installed worker a moment to take control before reloading.
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  } catch { /* reload anyway */ }
  window.location.reload();
}

/** Called by registerSW when a new service worker takes over this page. */
export function noteWorkerChanged() {
  void checkForUpdate();
}

/** Called on every route change: a natural, safe moment to switch versions. */
export function noteRouteChange() {
  maybeAutoApply();
}

export function startUpdateWatcher() {
  if (started || !Number.isFinite(BUILD)) return;
  started = true;

  // Confirmation after an update.
  try {
    const seen = localStorage.getItem(BUILD_KEY);
    if (seen && seen !== String(BUILD)) {
      set({ justUpdated: true });
      window.setTimeout(() => set({ justUpdated: false }), 4500);
    }
    localStorage.setItem(BUILD_KEY, String(BUILD));
  } catch { /* ignore */ }

  void checkForUpdate();
  window.setInterval(() => { void checkForUpdate(); }, 5 * 60 * 1000);
  window.addEventListener('online', () => { void checkForUpdate(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    // Coming back after a while feels like a fresh open: the best time to switch.
    if (Date.now() - hiddenAt > 5000) void checkForUpdate();
  });
}
