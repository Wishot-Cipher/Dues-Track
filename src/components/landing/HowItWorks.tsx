/**
 * HowItWorks — three steps as a visual path: icon, connector, one short title.
 * Deliberately almost wordless; the home page has one job (the search above).
 */

import { Search, LayoutGrid, BadgeCheck, Lock, Receipt, Flag } from 'lucide-react';
import type { DashboardTokens } from '@/hooks/useTheme';

const STEPS = [
  { icon: Search, title: 'Search' },
  { icon: LayoutGrid, title: 'Open your group' },
  { icon: BadgeCheck, title: 'Pay, get a receipt' },
];

const TRUST = [
  { icon: Lock, label: 'Paystack secured' },
  { icon: Receipt, label: 'Instant receipts' },
  { icon: Flag, label: 'Built for Nigeria' },
];

export default function HowItWorks({ t, isLight }: { t: DashboardTokens; isLight: boolean }) {
  const accent = isLight ? '#9A3412' : t.primary;
  return (
    <section id="how-it-works" className="mx-auto w-full max-w-5xl scroll-mt-6 px-5 pb-14 pt-4 sm:px-8">
      <ol className="relative mx-auto flex max-w-3xl items-start justify-between">
        {/* connector line behind the icons */}
        <span
          aria-hidden
          className="absolute left-[16.6%] right-[16.6%] top-7 h-px"
          style={{ background: `repeating-linear-gradient(90deg, ${t.primary}66 0 6px, transparent 6px 12px)` }}
        />
        {STEPS.map(({ icon: Icon, title }, i) => (
          <li key={title} className="relative z-10 flex w-1/3 flex-col items-center text-center">
            <span
              className="flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{
                background: isLight ? '#FFFFFF' : '#1A0E09',
                border: `1.5px solid ${t.primary}55`,
                color: accent,
                boxShadow: isLight ? '0 10px 24px -14px rgba(217,83,10,0.5)' : '0 10px 24px -14px rgba(255,104,3,0.5)',
              }}
            >
              <Icon className="h-6 w-6" aria-hidden />
            </span>
            <span className="mt-3 text-[11px] font-extrabold uppercase tracking-[0.16em]" style={{ color: t.textTer }}>
              Step {i + 1}
            </span>
            <span className="mt-1 px-1 text-sm font-extrabold leading-5 tracking-tight sm:text-base" style={{ color: t.text }}>
              {title}
            </span>
          </li>
        ))}
      </ol>

      <ul
        className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-center gap-x-7 gap-y-2.5 text-[13px] font-semibold"
        style={{ color: t.textSec }}
      >
        {TRUST.map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-center gap-2">
            <Icon className="h-4 w-4" style={{ color: t.mint }} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
