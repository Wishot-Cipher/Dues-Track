import { motion } from 'framer-motion';
import { CalendarDays, Clock, Layers } from 'lucide-react';
import { PrivacyMask } from '@/components/ui/PrivacyMask';
import { formatCurrency } from '@/utils/formatters';

interface Tokens {
  card: string;
  cardBorder: string;
  text: string;
  textSec: string;
  textTer: string;
  primary: string;
  primarySoft: string;
  primaryRing: string;
  mint: string;
  amber: string;
  gradOrange: string;
}

interface PaymentDueHeaderProps {
  t: Tokens;
  isLight: boolean;
  title: string;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  category?: string | null;
  deadline?: string | null;
  allowPartial?: boolean;
  /** Amount the member still has to pay (or the amount they chose to pay now). */
  amountDue: number;
  /** Total of approved payments so far. */
  totalPaid: number;
  /** Full price of the due, used for the progress bar. */
  totalPrice: number;
}

function daysUntil(deadline?: string | null): number | null {
  if (!deadline) return null;
  const end = new Date(deadline).getTime();
  if (Number.isNaN(end)) return null;
  return Math.ceil((end - Date.now()) / 86_400_000);
}

export default function PaymentDueHeader({
  t, isLight, title, description, icon, color, category, deadline, allowPartial, amountDue, totalPaid, totalPrice,
}: PaymentDueHeaderProps) {
  const accent = color || t.primary;
  const days = daysUntil(deadline);
  const overdue = days !== null && days < 0;
  const urgent = days !== null && days >= 0 && days <= 3;
  const dueTone = overdue ? '#EF4444' : urgent ? t.amber : t.textSec;
  const dueText = days === null
    ? null
    : overdue ? `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`
    : days === 0 ? 'Due today'
    : days === 1 ? 'Due tomorrow'
    : `${days} days left`;
  const percent = totalPrice > 0 ? Math.min(100, Math.round((totalPaid / totalPrice) * 100)) : 0;
  const stubBg = isLight ? '#FFF7F0' : 'rgba(255,255,255,0.03)';

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1 }}
      className="relative overflow-hidden rounded-[28px]"
      style={{ background: t.card, border: `1px solid ${t.cardBorder}`, boxShadow: `0 18px 40px -22px ${accent}66` }}
    >
      {/* Soft colour wash behind the title block */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-40"
        style={{ background: `linear-gradient(180deg, ${accent}24 0%, transparent 100%)` }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-6 -top-6 select-none text-[120px] leading-none"
        style={{ opacity: 0.07, filter: 'grayscale(0.2)' }}
      >
        {icon}
      </span>

      <div className="relative p-5 sm:p-7">
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em]"
            style={{ background: `${accent}1F`, color: accent, border: `1px solid ${accent}33` }}
          >
            <Layers size={11} /> {category || 'Payment due'}
          </span>
          {allowPartial && (
            <span
              className="rounded-full px-2.5 py-1 text-[10px] font-bold"
              style={{ background: `${t.mint}16`, color: t.mint, border: `1px solid ${t.mint}30` }}
            >
              Pay in parts
            </span>
          )}
        </div>

        <div className="mt-5 flex items-start gap-4">
          <motion.div
            whileHover={{ rotate: -4, scale: 1.05 }}
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl sm:h-16 sm:w-16 sm:text-4xl"
            style={{ background: `linear-gradient(135deg, ${accent}2E, ${accent}10)`, border: `1px solid ${accent}40`, boxShadow: `0 10px 22px -12px ${accent}` }}
          >
            {icon}
          </motion.div>
          <h1 className="min-w-0 break-words text-[22px] font-extrabold leading-[1.15] tracking-tight sm:text-[28px]" style={{ color: t.text }}>
            {title}
          </h1>
        </div>

        {description && (
          <div className="mt-4 flex gap-3">
            <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full" style={{ background: `linear-gradient(180deg, ${accent}, ${accent}00)` }} />
            <p className="max-w-2xl whitespace-pre-line text-[13px] leading-6 sm:text-sm" style={{ color: t.textSec }}>
              {description}
            </p>
          </div>
        )}
      </div>

      {/* Perforated edge, like a receipt stub */}
      <div className="relative h-5" aria-hidden="true">
        <span className="absolute -left-2.5 top-0 h-5 w-5 rounded-full" style={{ background: isLight ? '#F5EFE9' : '#0F0703', border: `1px solid ${t.cardBorder}` }} />
        <span className="absolute -right-2.5 top-0 h-5 w-5 rounded-full" style={{ background: isLight ? '#F5EFE9' : '#0F0703', border: `1px solid ${t.cardBorder}` }} />
        <div className="absolute inset-x-5 top-1/2 border-t-2 border-dashed" style={{ borderColor: t.cardBorder }} />
      </div>

      <div className="p-5 pt-3 sm:px-7 sm:pb-7" style={{ background: stubBg }}>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: t.textTer }}>
              {totalPaid > 0 ? 'Remaining balance' : 'Amount due'}
            </p>
            <p className="mt-1 text-[32px] font-extrabold leading-none tracking-tight sm:text-4xl" style={{ color: t.primary }}>
              <PrivacyMask>{formatCurrency(amountDue)}</PrivacyMask>
            </p>
          </div>
          {dueText && (
            <span
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold"
              style={{ color: dueTone, background: `${dueTone}14`, border: `1px solid ${dueTone}30` }}
            >
              <Clock size={13} /> {dueText}
            </span>
          )}
        </div>

        {deadline && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs" style={{ color: t.textSec }}>
            <CalendarDays size={13} style={{ color: t.textTer }} />
            {new Date(deadline).toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        )}

        {totalPaid > 0 && (
          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full" style={{ background: isLight ? '#EADFD5' : 'rgba(255,255,255,0.08)' }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${percent}%` }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
                className="h-full rounded-full"
                style={{ background: t.mint }}
              />
            </div>
            <p className="mt-1.5 text-[11px]" style={{ color: t.textSec }}>
              {percent}% paid · <PrivacyMask>{formatCurrency(totalPaid)}</PrivacyMask> approved
            </p>
          </div>
        )}
      </div>
    </motion.div>
  );
}
