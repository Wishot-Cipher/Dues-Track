/**
 * StudentBenefits — three short reasons a student (or member) cares.
 * Sits between the hero and "How it works". No numbers, no claims we can't
 * back: only what the app actually does for the person paying.
 */

import { Wallet, Smartphone, FileCheck2 } from 'lucide-react';
import type { DashboardTokens } from '@/hooks/useTheme';

const ITEMS = [
  { icon: Wallet, title: 'Know what you owe', body: 'Every due for your class in one place, with deadlines.' },
  { icon: Smartphone, title: 'Pay from your phone', body: 'Card or transfer. No queues, no chasing the treasurer.' },
  { icon: FileCheck2, title: 'Proof you paid', body: 'A receipt is saved the moment your payment goes through.' },
];

export default function StudentBenefits({ t, isLight }: { t: DashboardTokens; isLight: boolean }) {
  return (
    <section aria-label="Why students use Payvexo" className="mx-auto w-full max-w-5xl px-5 pb-6 sm:px-8">
      <p className="text-xs font-bold uppercase tracking-[0.18em]" style={{ color: isLight ? '#9A3412' : t.primary }}>
        Made for students
      </p>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-5">
        {ITEMS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex items-start gap-3.5">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
              style={{ background: `${t.primary}1A`, color: isLight ? '#9A3412' : t.primary }}
            >
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <span className="block text-base font-extrabold tracking-tight" style={{ color: t.text }}>{title}</span>
              <span className="mt-0.5 block text-sm leading-6" style={{ color: t.textSec }}>{body}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
