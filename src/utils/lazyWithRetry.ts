import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * React.lazy with two extras that matter for a hashed-chunk app:
 *
 * 1. Stale-deploy recovery. After a new deploy the old chunk files are gone, so a
 *    tab that was opened before the deploy fails with "Failed to fetch dynamically
 *    imported module" the first time it opens a page it had not loaded yet.
 *    We retry once (flaky network), then reload the page once so the browser picks
 *    up the new index.html and the new chunk names. A sessionStorage guard stops
 *    this from ever looping.
 * 2. .preload(): start downloading a page before it is needed (idle prefetch).
 *    Preloading never reloads the page and never throws.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PreloadableLazy<T extends ComponentType<any> = ComponentType<any>> =
  LazyExoticComponent<T> & { preload: () => Promise<void> };

const RELOAD_GUARD = 'pvx_chunk_reload_at';
const RELOAD_WINDOW_MS = 60_000;

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed/i;

export const isChunkLoadError = (error: unknown): boolean =>
  CHUNK_ERROR.test(String((error as { message?: string } | null)?.message ?? error ?? ''));

/** Reload once per minute at most. Returns true if a reload was started. */
export function reloadOnceForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD) || 0);
    if (last && Date.now() - last < RELOAD_WINDOW_MS) return false;
    sessionStorage.setItem(RELOAD_GUARD, String(Date.now()));
  } catch {
    return false; // storage blocked: do not risk a reload loop
  }
  window.location.reload();
  return true;
}

const clearReloadGuard = () => {
  try { sessionStorage.removeItem(RELOAD_GUARD); } catch { /* ignore */ }
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): PreloadableLazy<T> {
  let pending: Promise<{ default: T }> | undefined;

  const start = () => {
    pending ??= factory().catch((error) => {
      pending = undefined; // a failed import must not be cached
      throw error;
    });
    return pending;
  };

  const load = () =>
    start()
      .then((module) => {
        clearReloadGuard();
        return module;
      })
      .catch(async (error) => {
        if (!isChunkLoadError(error)) throw error;
        try {
          return await start(); // one quiet retry
        } catch (retryError) {
          if (reloadOnceForNewVersion()) return new Promise<never>(() => {}); // page is reloading
          throw retryError;
        }
      });

  const Component = lazy(load) as PreloadableLazy<T>;
  Component.preload = () => start().then(() => undefined, () => undefined);
  return Component;
}
