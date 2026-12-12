/**
 * Remembers "No, I'm not an exec" per member, on the server, so it survives a
 * reinstall or a new phone. The browser copy is only a fallback for when the
 * server can't be reached (or migration 162 is not applied yet).
 */

const LOCAL_PREFIX = 'pvx_exec_prompt_no_';
const LEGACY_PREFIX = 'pvx_claim_banner_dismissed_v';

const localKey = (orgId: string, memberId: string) => `${LOCAL_PREFIX}${orgId}_${memberId}`;

function token(): string | null {
  try { return localStorage.getItem('pvx_jwt'); } catch { return null; }
}

async function call(op: 'get' | 'dismiss'): Promise<{ ok?: boolean; dismissed?: boolean } | null> {
  const t = token();
  if (!t) return null;
  try {
    const res = await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: JSON.stringify({ action: 'exec-prompt', op }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Did this device already hear "no" (this build's key, or the old banner's versioned keys)? */
export function dismissedOnThisDevice(orgId: string, memberId: string): boolean {
  try {
    if (localStorage.getItem(localKey(orgId, memberId)) === '1') return true;
    const tail = `_${orgId}_${memberId}`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      if (k.startsWith(LEGACY_PREFIX) && k.endsWith(tail) && localStorage.getItem(k) === '1') return true;
    }
  } catch { /* ignore */ }
  return false;
}

/** True once the member said "I'm not an exec" on any device. */
export async function isExecPromptDismissed(orgId: string, memberId: string): Promise<boolean> {
  const local = dismissedOnThisDevice(orgId, memberId);
  const server = await call('get');
  if (server?.ok && server.dismissed) return true;
  if (local) {
    // Older dismissal that only lives on this phone: copy it to the server.
    if (server?.ok) await call('dismiss');
    return true;
  }
  return false;
}

export async function dismissExecPrompt(orgId: string, memberId: string): Promise<void> {
  try { localStorage.setItem(localKey(orgId, memberId), '1'); } catch { /* ignore */ }
  await call('dismiss');
}
