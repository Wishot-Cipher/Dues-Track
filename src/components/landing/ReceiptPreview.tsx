/**
 * ReceiptPreview — a small illustration of what a finished payment looks like.
 * Decorative and generic on purpose (no real names or amounts). Desktop only.
 */

import { Check } from 'lucide-react';
import type { DashboardTokens } from '@/hooks/useTheme';

export default function ReceiptPreview({ t, isLight }: { t: DashboardTokens; isLight: boolean }) {
  return (
    <div aria-hidden className="relative flex h-[420px] items-center justify-center">
      <div
        className="absolute h-[380px] w-[300px] rounded-[32px]"
        style={{ background: `${t.primary}${isLight ? '22' : '1A'}`, transform: 'rotate(6deg)' }}
      />
      <div
        className="relative w-[300px] rounded-[28px] p-6"
        style={{
          background: isLight ? '#FFFFFF' : t.card,
          border: `1px solid ${isLight ? '#F3D9C6' : t.cardBorder}`,
          boxShadow: isLight ? '0 30px 60px -24px rgba(120,45,5,0.35)' : '0 30px 60px -24px rgba(0,0,0,0.7)',
          transform: 'rotate(-3deg)',
        }}
      >
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: `${t.mint}22`, color: t.mint }}>
            <Check className="h-5 w-5" strokeWidth={3} />
          </span>
          <div>
            <p className="text-base font-extrabold" style={{ color: t.text }}>Payment received</p>
            <p className="text-[13px]" style={{ color: t.textSec }}>Receipt saved for you</p>
          </div>
        </div>
        <div
          className="mt-5 space-y-3 py-4 text-sm"
          style={{ borderTop: `1px dashed ${t.cardBorder}`, borderBottom: `1px dashed ${t.cardBorder}` }}
        >
          {[['Class', 'Your class name'], ['Due', 'Class dues']].map(([k, v]) => (
            <div key={k} className="flex justify-between">
              <span style={{ color: t.textSec }}>{k}</span>
              <span className="font-bold" style={{ color: t.text }}>{v}</span>
            </div>
          ))}
          <div className="flex justify-between">
            <span style={{ color: t.textSec }}>Status</span>
            <span className="font-bold" style={{ color: t.mint }}>Paid</span>
          </div>
        </div>
        <div
          className="mt-4 flex h-11 items-center justify-center rounded-2xl text-sm font-extrabold"
          style={{ background: `${t.primary}18`, color: isLight ? '#9A3412' : t.primary }}
        >
          Download receipt
        </div>
      </div>
    </div>
  );
}
