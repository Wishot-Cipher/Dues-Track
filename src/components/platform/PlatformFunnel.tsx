/**
 * PlatformFunnel — "Drop-offs" section of the console.
 * Shows where visitors stop: landing → search → class, and landing → setup wizard,
 * plus the member journey and the most frequent client errors.
 * Counts are unique browser sessions; search text is never recorded.
 */
import { useEffect, useState } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { getFunnelOverview, type FunnelOverview } from '@/services/platformInsightsService';

const C = {
  card: '#0C1220', border: 'rgba(255,255,255,0.06)', text: '#F1F5F9', sec: '#94A3B8', ter: '#475569',
  primary: '#FF6803', mint: '#10B981', amber: '#F59E0B', red: '#EF4444', blue: '#3B82F6',
};
const mono = "'JetBrains Mono', ui-monospace, monospace";

interface Step { label: string; value: number; hint?: string }

function FunnelBars({ title, sub, steps }: { title: string; sub: string; steps: Step[] }) {
  const top = Math.max(steps[0]?.value || 0, 1);
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20 }}>
      <p style={{ margin: 0, fontSize: 15, fontWeight: 800, color: C.text }}>{title}</p>
      <p style={{ margin: '3px 0 16px', fontSize: 12, color: C.sec }}>{sub}</p>
      <div style={{ display: 'grid', gap: 12 }}>
        {steps.map((s, i) => {
          const pctTop = Math.round((s.value / top) * 100);
          const prev = i > 0 ? steps[i - 1].value : 0;
          const drop = i > 0 && prev > 0 ? Math.round(((prev - s.value) / prev) * 100) : null;
          const color = i === 0 ? C.blue : pctTop >= 50 ? C.mint : pctTop >= 25 ? C.amber : C.red;
          return (
            <div key={s.label}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 5, fontSize: 13 }}>
                <span style={{ color: C.text }}>{s.label}</span>
                <span style={{ color: C.sec, fontFamily: mono, fontSize: 12 }}>
                  {s.value} · {pctTop}%{drop !== null && drop > 0 ? <span style={{ color: drop >= 50 ? C.red : C.amber }}> · −{drop}% lost</span> : null}
                </span>
              </div>
              <div style={{ height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                <div style={{ width: `${pctTop}%`, height: '100%', background: color, borderRadius: 99, transition: 'width .5s' }} />
              </div>
              {s.hint && <p style={{ margin: '4px 0 0', fontSize: 11, color: C.ter }}>{s.hint}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function PlatformFunnel() {
  const [days, setDays] = useState(14);
  const [data, setData] = useState<FunnelOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setErr(null);
    getFunnelOverview(days)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e: Error) => { if (!cancelled) setErr(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [days]);

  const ev = data?.events ?? {};
  const m = data?.members ?? {};
  const visits = ev.landing_view ?? 0;

  const finder: Step[] = [
    { label: 'Opened the home page', value: visits },
    { label: 'Clicked into the search box', value: ev.landing_search_focus ?? 0, hint: 'Low here means the search box is not being noticed.' },
    { label: 'Ran a search', value: ev.landing_searched ?? 0 },
    { label: 'Opened a school or class', value: ev.landing_result_click ?? 0 },
  ];
  const setup: Step[] = [
    { label: 'Opened the home page', value: visits },
    { label: 'Pressed a "set up" button', value: ev.landing_create_click ?? 0 },
    { label: 'Setup step 1 (school)', value: ev.setup_step_1 ?? 0 },
    { label: 'Setup step 2 (faculty & department)', value: ev.setup_step_2 ?? 0, hint: 'The step people said felt like too much.' },
    { label: 'Setup step 3', value: ev.setup_step_3 ?? 0 },
    { label: 'Setup step 4 (review)', value: ev.setup_step_4 ?? 0 },
    { label: 'Created their class', value: ev.setup_submitted ?? 0 },
  ];
  const member: Step[] = [
    { label: 'Signed in', value: m.login_success ?? 0 },
    { label: 'Completed profile', value: m.profile_completed ?? 0 },
    { label: 'Saw their dashboard', value: m.first_dashboard_view ?? 0 },
    { label: 'Started a first payment', value: m.first_payment_started ?? 0 },
  ];
  const noneRate = (ev.landing_search_none ?? 0) + (ev.landing_search_run ?? 0) > 0
    ? Math.round(((ev.landing_search_none ?? 0) / ((ev.landing_search_none ?? 0) + (ev.landing_search_run ?? 0))) * 100) : 0;
  const sources = Object.entries(data?.create_sources ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800, color: C.text, letterSpacing: '-0.02em' }}>Drop-offs</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: C.sec }}>Where visitors and new members stop. Counts are unique browser sessions.</p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {[7, 14, 30, 90].map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)}
              style={{ padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                border: `1px solid ${d === days ? C.primary : C.border}`, color: d === days ? C.primary : C.sec,
                background: d === days ? 'rgba(255,104,3,0.1)' : 'transparent' }}>
              {d}d
            </button>
          ))}
        </div>
      </div>

      {loading && <p style={{ color: C.sec, fontSize: 13 }}><Loader2 size={14} className="animate-spin" style={{ verticalAlign: 'middle' }} /> Loading…</p>}
      {err && <p style={{ color: C.red, fontSize: 13 }}>{err}. Make sure migrations 152, 158 and 160 are applied.</p>}

      {data && !loading && (
        <div style={{ display: 'grid', gap: 16 }}>
          {visits === 0 && (
            <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 12, padding: 14, fontSize: 13, color: C.amber }}>
              No landing visits recorded in this period yet. Tracking starts once migrations 152 and 158 are applied and the new build is live.
              {data.tracking_started ? ` First event: ${new Date(data.tracking_started).toLocaleDateString()}.` : ''}
            </div>
          )}
          <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
            <FunnelBars title="Finding a class" sub={`Visitors who search · ${noneRate}% of searches found nothing`} steps={finder} />
            <FunnelBars title="Setting up a class" sub="Visitors who try to create one" steps={setup} />
          </div>
          <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
            <FunnelBars title="New member journey" sub="From sign-in to first payment" steps={member} />
            <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20 }}>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 800, color: C.text }}>Which button starts a setup?</p>
              <p style={{ margin: '3px 0 14px', fontSize: 12, color: C.sec }}>Sessions per place on the page</p>
              {sources.length === 0 ? <p style={{ fontSize: 12, color: C.ter }}>No setup clicks yet.</p> : sources.map(([name, n]) => (
                <div key={name} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: `1px solid ${C.border}`, fontSize: 13 }}>
                  <span style={{ color: C.text }}>{({ bottom_cta: 'Bottom button', intent_card: 'Setup tab', no_results: 'No search results', dupe_skip: 'After duplicate check' } as Record<string, string>)[name] ?? name}</span>
                  <span style={{ color: C.sec, fontFamily: mono }}>{n}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20, overflowX: 'auto' }}>
            <p style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800, color: C.text }}>Day by day (Lagos time)</p>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, color: C.sec }}>
              <thead><tr style={{ textAlign: 'left', color: C.ter }}>
                {['Day', 'Visits', 'Opened a school', 'Pressed set up', 'Created'].map((h) => <th key={h} style={{ padding: '6px 8px', fontWeight: 600 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {[...data.daily].reverse().slice(0, 14).map((d) => (
                  <tr key={d.day} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: '7px 8px', color: C.text }}>{d.day}</td>
                    <td style={{ padding: '7px 8px', fontFamily: mono }}>{d.visits}</td>
                    <td style={{ padding: '7px 8px', fontFamily: mono }}>{d.found_school}</td>
                    <td style={{ padding: '7px 8px', fontFamily: mono }}>{d.create_clicks}</td>
                    <td style={{ padding: '7px 8px', fontFamily: mono }}>{d.submitted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20 }}>
            <p style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800, color: C.text }}>
              <AlertTriangle size={14} style={{ verticalAlign: 'middle', color: C.amber }} /> Most frequent errors users hit
            </p>
            {data.errors.length === 0 ? <p style={{ fontSize: 12, color: C.ter }}>No errors recorded in this period.</p> : data.errors.map((e, i) => (
              <div key={i} style={{ padding: '10px 0', borderTop: i ? `1px solid ${C.border}` : undefined }}>
                <p style={{ margin: 0, fontSize: 13, color: C.text, wordBreak: 'break-word' }}>{e.message}</p>
                <p style={{ margin: '3px 0 0', fontSize: 11, color: C.sec }}>
                  {e.occurrences}× · {e.sessions} session{e.sessions === 1 ? '' : 's'} · {e.url} · last {new Date(e.last_seen).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
