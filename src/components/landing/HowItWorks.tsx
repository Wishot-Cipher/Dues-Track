/**
 * HowItWorks — three short steps and one line of trust.
 * Deliberately plain: the home page has one job, and this just answers
 * "what happens after I search?".
 */

import { Lock, Receipt, GraduationCap } from 'lucide-react';
import type { DashboardTokens } from '@/hooks/useTheme';

const STEPS = [
  { title: 'Search your organization', body: 'A school, church, club or association. Type its name or short code.' },
  { title: 'Open your group', body: 'Pick your class, department, branch or unit.' },
  { title: 'Pay and get a receipt', body: 'Your records are kept for you.' },
];

const TRUST = [
  { icon: Lock, label: 'Secure payments with Paystack' },
  { icon: Receipt, label: 'Receipts saved automatically' },
  { icon: GraduationCap, label: 'Built for Nigerian organizations' },
];

export default function HowItWorks({ t, isLight }: { t: DashboardTokens; isLight: boolean }) {
  return (
    <section id="how-it-works" className="mx-auto w-full max-w-5xl scroll-mt-6 px-5 pb-16 pt-6 sm:px-8">
      <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl" style={{ color: t.text }}>How it works</h2>

      <ol className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-5">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            className="flex items-start gap-4 rounded-3xl p-5 sm:block sm:p-7"
            style={{
              background: t.card,
              border: `1px solid ${t.cardBorder}`,
              boxShadow: isLight ? '0 10px 30px -22px rgba(15,7,3,0.25)' : 'none',
            }}
          >
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold sm:h-10 sm:w-10"
              style={{ background: `${t.primary}1A`, color: isLight ? '#9A3412' : t.primary }}
            >
              {i + 1}
            </span>
            <div>
              <p className="text-[17px] font-extrabold tracking-tight sm:mt-4 sm:text-xl" style={{ color: t.text }}>{s.title}</p>
              <p className="mt-1 text-sm leading-6 sm:text-[15px]" style={{ color: t.textSec }}>{s.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <ul className="mt-9 flex flex-col gap-3 text-sm font-semibold sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-9" style={{ color: t.textSec }}>
        {TRUST.map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-center gap-2.5">
            <Icon className="h-[18px] w-[18px]" style={{ color: t.mint }} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
