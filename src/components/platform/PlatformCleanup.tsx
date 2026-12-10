/**
 * PlatformCleanup — empty-class clean-up control panel (migration 159).
 * Shows every class that only has its founder, when it will be removed, and why
 * anything is blocked. Deletion is OFF until a platform admin turns it on here.
 */
import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, Trash2, Play } from 'lucide-react';
import {
  getCleanupOverview, configureCleanup, exemptClass, cleanupDryRun,
  type CleanupOverview, type CleanupCandidate,
} from '@/services/platformInsightsService';
import { useToast } from '@/hooks/useToast';

const C = {
  card: '#0C1220', border: 'rgba(255,255,255,0.06)', text: '#F1F5F9', sec: '#94A3B8', ter: '#475569',
  primary: '#FF6803', mint: '#10B981', amber: '#F59E0B', red: '#EF4444',
};
const mono = "'JetBrains Mono', ui-monospace, monospace";

const btn = (color: string, solid = false): React.CSSProperties => ({
  padding: '7px 13px', borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
  border: `1px solid ${color}55`, color: solid ? '#fff' : color, background: solid ? color : 'transparent',
});

function StateChip({ c }: { c: CleanupCandidate }) {
  const map = {
    safe: { t: c.days_left <= 0 ? 'Due for removal' : `Removed in ${c.days_left}d`, col: c.days_left <= 0 ? C.red : c.days_left <= 3 ? C.amber : C.sec },
    blocked: { t: 'Kept: has data', col: C.mint },
    exempt: { t: 'Exempt', col: C.mint },
  } as const;
  const m = map[c.state];
  return <span style={{ padding: '3px 9px', borderRadius: 99, fontSize: 11, fontWeight: 700, color: m.col, border: `1px solid ${m.col}44`, background: `${m.col}12`, whiteSpace: 'nowrap' }}>{m.t}</span>;
}

export default function PlatformCleanup() {
  const toast = useToast();
  const [data, setData] = useState<CleanupOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [grace, setGrace] = useState(14);
  const [confirmOn, setConfirmOn] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try { const d = await getCleanupOverview(); setData(d); setGrace(d.settings.grace_days); }
    catch (e) { setErr((e as Error).message); }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run<T>(fn: () => Promise<T>, ok: string) {
    setBusy(true);
    try { await fn(); toast.success(ok); await load(); }
    catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  }

  if (loading && !data) return <p style={{ color: C.sec, fontSize: 13 }}><Loader2 size={14} className="animate-spin" style={{ verticalAlign: 'middle' }} /> Loading…</p>;
  if (err) return <p style={{ color: C.red, fontSize: 13 }}>{err}. Make sure migration 159 is applied.</p>;
  if (!data) return null;

  const { settings, candidates, log } = data;
  const due = candidates.filter((c) => c.state === 'safe' && c.days_left <= 0).length;
  const waiting = candidates.filter((c) => c.state === 'safe' && c.days_left > 0).length;
  const blocked = candidates.filter((c) => c.state === 'blocked').length;

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800, color: C.text, letterSpacing: '-0.02em' }}>Empty-class cleanup</h2>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: C.sec }}>
          Classes where only the founder ever joined are removed after the grace period. Anything with members, dues, payments or results is never touched.
        </p>
      </div>

      <div style={{ background: C.card, border: `1px solid ${settings.enabled ? 'rgba(239,68,68,0.35)' : C.border}`, borderRadius: 14, padding: 20, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 800, color: C.text }}>
              {settings.enabled ? <><Trash2 size={15} style={{ verticalAlign: 'middle', color: C.red }} /> Automatic deletion is ON</> : <><ShieldCheck size={15} style={{ verticalAlign: 'middle', color: C.mint }} /> Report-only mode (nothing is deleted)</>}
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: C.sec }}>
              Runs daily. Last run: {settings.last_run_at ? new Date(settings.last_run_at).toLocaleString() : 'never'}
              {settings.last_summary ? ` · ${settings.last_summary.dry_run ? 'would remove' : 'removed'} ${settings.last_summary.dry_run ? settings.last_summary.would_purge : settings.last_summary.purged}` : ''}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ fontSize: 12, color: C.sec, display: 'flex', alignItems: 'center', gap: 6 }}>
              Grace
              <input type="number" min={7} max={90} value={grace} onChange={(e) => setGrace(Number(e.target.value))}
                style={{ width: 58, padding: '6px 8px', borderRadius: 8, background: '#060B14', color: C.text, border: `1px solid ${C.border}`, fontFamily: mono }} />
              days
            </label>
            <button type="button" disabled={busy || grace === settings.grace_days} style={btn(C.primary)}
              onClick={() => void run(() => configureCleanup(settings.enabled, grace), 'Grace period saved')}>Save</button>
            <button type="button" disabled={busy} style={btn(C.sec)}
              onClick={() => void run(async () => { const r = await cleanupDryRun(); toast.info?.(`Dry run: ${r.summary.would_purge} would be removed`); }, 'Dry run complete')}>
              <Play size={12} /> Dry run
            </button>
            {settings.enabled
              ? <button type="button" disabled={busy} style={btn(C.mint)} onClick={() => void run(() => configureCleanup(false, grace), 'Deletion turned off')}>Turn off</button>
              : <button type="button" disabled={busy} style={btn(C.red, true)} onClick={() => setConfirmOn(true)}>Turn on deletion</button>}
          </div>
        </div>
        {confirmOn && (
          <div style={{ marginTop: 14, padding: 14, borderRadius: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' }}>
            <p style={{ margin: 0, fontSize: 13, color: C.text }}>
              This permanently deletes the {due} class{due === 1 ? '' : 'es'} currently due, with each founder's login, and empty parent units and schools. Check the list below first.
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button type="button" disabled={busy} style={btn(C.red, true)} onClick={() => { setConfirmOn(false); void run(() => configureCleanup(true, grace), 'Deletion turned on'); }}>Yes, turn it on</button>
              <button type="button" style={btn(C.sec)} onClick={() => setConfirmOn(false)}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginBottom: 16 }}>
        {[{ l: 'Due for removal', v: due, c: C.red }, { l: 'Waiting out the grace period', v: waiting, c: C.amber }, { l: 'Kept because they have data', v: blocked, c: C.mint }].map((s) => (
          <div key={s.l} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14 }}>
            <p style={{ margin: 0, fontSize: 26, fontWeight: 800, color: s.c, fontFamily: mono }}>{s.v}</p>
            <p style={{ margin: '2px 0 0', fontSize: 11, color: C.sec }}>{s.l}</p>
          </div>
        ))}
      </div>

      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20, marginBottom: 16 }}>
        <p style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800, color: C.text }}>Classes with only a founder (or nobody)</p>
        {candidates.length === 0 ? <p style={{ fontSize: 12, color: C.ter }}>None. Every class has people in it.</p> : candidates
          .slice().sort((a, b) => a.days_left - b.days_left).map((c) => (
            <div key={c.group_id} style={{ padding: '11px 0', borderTop: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 13, color: C.text, fontWeight: 600 }}>{c.group_name} <span style={{ color: C.ter, fontWeight: 400 }}>· {c.group_kind}</span></p>
                <p style={{ margin: '2px 0 0', fontSize: 11, color: C.sec }}>
                  {c.org_name} · {c.members} member{c.members === 1 ? '' : 's'} · created {new Date(c.created_at).toLocaleDateString()}{c.extended ? ' · extended' : ''}
                </p>
                {c.state === 'blocked' && (
                  <p style={{ margin: '3px 0 0', fontSize: 11, color: C.mint, fontFamily: mono }}>
                    kept by: {Object.entries(c.blockers).map(([k, n]) => `${k} (${n})`).join(', ')}
                  </p>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <StateChip c={c} />
                <button type="button" disabled={busy} style={btn(C.sec)}
                  onClick={() => void run(() => exemptClass(c.group_id, c.state !== 'exempt'), c.state === 'exempt' ? 'Exemption removed' : 'Class exempted')}>
                  {c.state === 'exempt' ? 'Remove exemption' : 'Exempt'}
                </button>
              </div>
            </div>
          ))}
      </div>

      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20 }}>
        <p style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800, color: C.text }}>Recent activity</p>
        {log.length === 0 ? <p style={{ fontSize: 12, color: C.ter }}>Nothing yet.</p> : log.slice(0, 20).map((l) => (
          <div key={l.id} style={{ padding: '8px 0', borderTop: `1px solid ${C.border}`, fontSize: 12, color: C.sec, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span><strong style={{ color: l.action === 'purged' || l.action === 'org_removed' ? C.red : l.action === 'failed' ? C.amber : C.text }}>{l.action.replace('_', ' ')}</strong> · {l.group_name || l.org_slug}{l.group_kind ? ` (${l.group_kind})` : ''}</span>
            <span style={{ color: C.ter }}>{new Date(l.ran_at).toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
