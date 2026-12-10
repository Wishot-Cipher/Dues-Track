/**
 * ClassCleanupNotice — tells the founder of a class nobody has joined yet that it
 * will be removed automatically, with one tap to extend (once). Renders nothing for
 * any class that already has other members. Server rules: migration 159.
 */
import { useCallback, useEffect, useState } from 'react';
import { Hourglass, Loader2 } from 'lucide-react';
import { getDashboardTokens, type ResolvedTheme } from '@/hooks/useTheme';

interface Props { theme: ResolvedTheme; groupId: string }
interface Status { applies: boolean; days_left?: number; extended?: boolean; grace_days?: number }

async function call(op: 'status' | 'extend', groupId: string): Promise<Status & { ok?: boolean; error?: string }> {
  let token: string | null = null;
  try { token = localStorage.getItem('pvx_jwt'); } catch { token = null; }
  const res = await fetch('/api/notifications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action: 'class-cleanup', op, groupId }),
  });
  return res.json().catch(() => ({ applies: false }));
}

export default function ClassCleanupNotice({ theme, groupId }: Props) {
  const dt = getDashboardTokens(theme);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setStatus(await call('status', groupId)); } catch { setStatus(null); }
  }, [groupId]);
  useEffect(() => { void load(); }, [load]);

  if (!status?.applies) return null;
  const days = status.days_left ?? 0;
  const urgent = days <= 3;
  const tone = urgent ? '#EF4444' : '#F59E0B';

  return (
    <div className="rounded-2xl p-4" style={{ background: `${tone}12`, border: `1px solid ${tone}40` }}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: `${tone}22`, color: tone }}>
          <Hourglass size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold" style={{ color: dt.text }}>
            {days <= 0 ? 'Your class is due to be removed' : `Nobody has joined yet. ${days} day${days === 1 ? '' : 's'} left`}
          </p>
          <p className="mt-1 text-xs leading-5" style={{ color: dt.textSec }}>
            Classes that nobody joins are deleted automatically, together with your login. Share your class link below so your classmates can join, and it stays.
          </p>
          {!status.extended && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true); setError(null);
                const r = await call('extend', groupId);
                if (r.ok === false) setError(r.error || 'Could not extend');
                await load();
                setBusy(false);
              }}
              className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-bold"
              style={{ color: tone, border: `1px solid ${tone}55` }}
            >
              {busy && <Loader2 size={13} className="animate-spin" />} Give me {status.grace_days ?? 14} more days (once)
            </button>
          )}
          {error && <p className="mt-2 text-xs" style={{ color: '#EF4444' }}>{error}</p>}
        </div>
      </div>
    </div>
  );
}
