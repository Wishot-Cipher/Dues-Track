/**
 * FindClassCta — closing nudge at the bottom of the page. Anyone who scrolled
 * through "How it works" gets one big button back to the search box.
 */

import { ArrowUp } from 'lucide-react';
import type { DashboardTokens } from '@/hooks/useTheme';

export default function FindClassCta({ t, isLight, onClick }: { t: DashboardTokens; isLight: boolean; onClick: () => void }) {
  return (
    <section className="mx-auto w-full max-w-5xl px-5 pb-14 sm:px-8">
      <div
        className="flex flex-col items-start gap-4 rounded-[28px] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
        style={{
          background: isLight ? '#FFF1E6' : 'rgba(255,104,3,0.10)',
          border: `1px solid ${isLight ? '#F9D3B4' : 'rgba(255,104,3,0.28)'}`,
        }}
      >
        <div>
          <p className="text-xl font-extrabold tracking-tight sm:text-2xl" style={{ color: t.text }}>Ready to pay your dues?</p>
          <p className="mt-1 text-sm sm:text-base" style={{ color: t.textSec }}>Find your class and you are two taps away.</p>
        </div>
        <button
          type="button"
          onClick={onClick}
          className="inline-flex h-[52px] shrink-0 items-center gap-2 rounded-2xl px-7 text-base font-extrabold text-white"
          style={{ background: '#C84A06' }}
        >
          Find my class <ArrowUp className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </section>
  );
}
