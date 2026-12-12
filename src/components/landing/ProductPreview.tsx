/**
 * ProductPreview — a small, honest picture of the product: a member's dues list
 * with Paid / Due pills and a "Payment received" toast. It is an illustration
 * (generic labels, no real people or organizations).
 *
 * Why it exists: fintech pages that show the real product read as trustworthy,
 * and it carries the "what is this?" answer without adding a single paragraph.
 * Phones get it as a cropped peek under the search; desktop gets it beside the
 * headline. Motion: one slow float, off for "reduce motion".
 */

import { Check, GraduationCap } from 'lucide-react';
import type { DashboardTokens } from '@/hooks/useTheme';

const ROWS = [
  { name: 'Departmental dues', amount: '₦5,000', paid: true },
  { name: 'Class project levy', amount: '₦2,500', paid: true },
  { name: 'Sports week', amount: '₦3,000', paid: false },
];

export default function ProductPreview({ t, isLight }: { t: DashboardTokens; isLight: boolean }) {
  const ink = isLight ? '#1C0F08' : t.text;
  const sub = isLight ? '#7A6556' : t.textTer;
  const panel = isLight ? '#FFFFFF' : '#1A0E09';
  const line = isLight ? 'rgba(15,7,3,0.08)' : 'rgba(255,255,255,0.08)';

  return (
    <div className="pvx-float relative mx-auto w-full max-w-[320px]" aria-hidden>
      <style>{`
        @keyframes pvx-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
        .pvx-float{animation:pvx-float 7s ease-in-out infinite}
        @media (prefers-reduced-motion: reduce){.pvx-float{animation:none}}
      `}</style>

      <div
        className="rounded-[32px] p-5"
        style={{
          background: panel,
          border: `1px solid ${line}`,
          boxShadow: isLight
            ? '0 30px 60px -28px rgba(217,83,10,0.45), 0 2px 0 rgba(255,255,255,0.8) inset'
            : '0 30px 60px -28px rgba(255,104,3,0.35), 0 1px 0 rgba(255,255,255,0.06) inset',
        }}
      >
        <div className="flex items-center gap-3">
          <span
            className="flex h-10 w-10 items-center justify-center rounded-2xl"
            style={{ background: `${t.primary}1F`, color: isLight ? '#9A3412' : t.primary }}
          >
            <GraduationCap className="h-5 w-5" />
          </span>
          <span>
            <span className="block text-sm font-extrabold leading-4" style={{ color: ink }}>Your class</span>
            <span className="block text-[11px] font-medium" style={{ color: sub }}>2 of 3 dues paid</span>
          </span>
        </div>

        {/* progress */}
        <div className="mt-4 h-1.5 overflow-hidden rounded-full" style={{ background: line }}>
          <div className="h-full w-2/3 rounded-full" style={{ background: `linear-gradient(90deg, ${t.primary}, #FFB27A)` }} />
        </div>

        <ul className="mt-4 space-y-2.5">
          {ROWS.map((r) => (
            <li
              key={r.name}
              className="flex items-center justify-between rounded-2xl px-3.5 py-3"
              style={{ background: isLight ? '#FFF7F1' : 'rgba(255,255,255,0.04)' }}
            >
              <span>
                <span className="block text-[13px] font-bold leading-4" style={{ color: ink }}>{r.name}</span>
                <span className="block text-[11px] font-semibold" style={{ color: sub }}>{r.amount}</span>
              </span>
              <span
                className="rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider"
                style={r.paid
                  ? { background: 'rgba(16,185,129,0.14)', color: isLight ? '#047857' : t.mint }
                  : { background: `${t.primary}1F`, color: isLight ? '#9A3412' : t.primary }}
              >
                {r.paid ? 'Paid' : 'Due'}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* toast */}
      <div
        className="absolute -right-3 -top-4 flex items-center gap-2 rounded-2xl px-3 py-2 sm:-right-8"
        style={{
          background: panel,
          border: `1px solid ${line}`,
          boxShadow: isLight ? '0 16px 32px -16px rgba(15,7,3,0.3)' : '0 16px 32px -16px rgba(0,0,0,0.7)',
        }}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full" style={{ background: 'rgba(16,185,129,0.16)', color: isLight ? '#047857' : t.mint }}>
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
        <span className="text-[11px] font-extrabold" style={{ color: ink }}>Receipt saved</span>
      </div>
    </div>
  );
}
