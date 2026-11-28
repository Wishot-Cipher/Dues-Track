/**
 * DueNextList v2 — payment-slip cards.
 *
 * Signature element: the top due is a ticket / payment slip. Details
 * sit on the left, and a perforated edge separates them from a "stub"
 * that holds the amount and the one action. It borrows from the
 * printed payment slips and event tickets this product replaces, and
 * it keeps the amount in exactly one place.
 *
 * Responsive by container, not viewport: the list measures its own
 * width, so it adapts correctly inside a dashboard with a sidebar.
 *   narrow  → slip stacks (perforation runs horizontally), cards 1-up
 *   wide    → slip is side-by-side (perforation runs vertically),
 *             the remaining dues sit in a 2-column grid
 *
 * Fixes from v1:
 *   – The amount no longer appears twice (the summary box repeated
 *     the single due's amount). Totals now live in a one-line
 *     summary under the header and only show when there are 2+ open dues.
 *   – Status + countdown are one pill, not two labels saying the same thing.
 *
 * Props are backwards compatible; all richer DueNextItem fields are optional.
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  MapPin,
  Upload,
  Users,
} from 'lucide-react';
import type { ResolvedTheme } from '@/hooks/useTheme';
import { getDashboardTokens } from '@/hooks/useTheme';

// ── Public types ──────────────────────────────────────────────────
export interface DueNextItem {
  id: string;
  title: string;
  amount: number;
  status: 'unpaid' | 'partial' | 'pending' | 'paid' | 'waived';
  daysLeft: number | null;
  isMandatory: boolean;
  categoryKey?: string | null;
  paidAmount?: number;

  // Optional detail, straight from payment_types
  description?: string | null;
  deadline?: string | null;        // ISO; falls back to today + daysLeft
  icon?: string | null;            // emoji
  color?: string | null;           // hex
  lateFeePerDay?: number | null;
  allowPartial?: boolean;
  minimumPartialAmount?: number | null;
  acceptsPaystack?: boolean;
  acceptsManual?: boolean;
  eventVenue?: string | null;
  groupName?: string | null;
}

export interface DueNextListProps {
  theme: ResolvedTheme;
  currencySymbol?: string;
  privacyOn?: boolean;
  items: DueNextItem[];
  onItemClick?: (id: string) => void;
  onSeeAllClick?: () => void;
  totalCount?: number;
  loading?: boolean;
  /**
   * Color of the surface the list sits on. The slip's notches are
   * filled with it so they read as cut-outs. Defaults to the page bg.
   */
  surface?: string;
}

type Tokens = ReturnType<typeof getDashboardTokens>;

// ── Constants ─────────────────────────────────────────────────────
const EASE = [0.22, 1, 0.36, 1] as const;
const MAX_VISIBLE = 5;
const WIDE_AT = 600; // container px at which the layout goes side-by-side
const FALLBACK_DANGER = '#E24B4A';
const PINK = '#ec4899';
const NOTCH = 18;

// ── Helpers ───────────────────────────────────────────────────────
function rgba(hex: string, alpha: number): string {
  if (!hex.startsWith('#') || hex.length !== 7) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const fmtNum = (n: number) => n.toLocaleString('en-NG', { maximumFractionDigits: 2 });

function moneyText(n: number, symbol: string, masked: boolean) {
  return masked ? `${symbol}••••` : `${symbol}${fmtNum(n)}`;
}

/** Amount with a small raised currency symbol. */
function Amount({ value, symbol, masked }: { value: number; symbol: string; masked: boolean }) {
  if (masked) return <>{symbol}••••</>;
  return (
    <>
      <span style={{ fontSize: '0.56em', fontWeight: 700, opacity: 0.7, marginRight: 2, verticalAlign: '0.4em' }}>
        {symbol}
      </span>
      {fmtNum(value)}
    </>
  );
}

function categoryMeta(key: string | null | undefined, t: Tokens): { emoji: string; color: string } {
  const k = (key || '').toLowerCase();
  if (k.includes('event') || k.includes('ticket')) return { emoji: '🎟️', color: t.purple };
  if (k.includes('fee') || k.includes('tuition')) return { emoji: '📚', color: t.blue };
  if (k.includes('levy')) return { emoji: '📋', color: t.amber };
  if (k.includes('welfare')) return { emoji: '❤️', color: PINK };
  if (k.includes('don') || k.includes('charity')) return { emoji: '💝', color: PINK };
  if (k.includes('contrib')) return { emoji: '🤝', color: t.mint };
  if (k.includes('project') || k.includes('book') || k.includes('material')) return { emoji: '📘', color: t.blue };
  if (k.includes('subscri')) return { emoji: '🔄', color: t.amber };
  if (k.includes('saving')) return { emoji: '💰', color: t.mint };
  if (k.includes('party') || k.includes('social')) return { emoji: '🎉', color: t.purple };
  if (k.includes('dues')) return { emoji: '🎓', color: t.primary };
  return { emoji: '📦', color: t.primary };
}

// ── Urgency ───────────────────────────────────────────────────────
type Urgency = 'settled' | 'waived' | 'pending' | 'overdue' | 'today' | 'soon' | 'upcoming' | 'open';

function getUrgency(item: DueNextItem): Urgency {
  if (item.status === 'paid') return 'settled';
  if (item.status === 'waived') return 'waived';
  if (item.status === 'pending') return 'pending';
  if (item.daysLeft === null) return 'open';
  if (item.daysLeft < 0) return 'overdue';
  if (item.daysLeft === 0) return 'today';
  if (item.daysLeft <= 5) return 'soon';
  return 'upcoming';
}

function sortByUrgency(items: DueNextItem[]): DueNextItem[] {
  const rank = (i: DueNextItem) =>
    i.status === 'paid' || i.status === 'waived' ? 3
    : i.status === 'pending' ? 2
    : i.daysLeft === null ? 1
    : 0;
  return [...items].sort((a, b) => rank(a) - rank(b) || (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
}

function toneColor(urgency: Urgency, item: DueNextItem, t: Tokens): string {
  if (urgency === 'overdue' || urgency === 'today') return t.danger ?? FALLBACK_DANGER;
  if (urgency === 'settled' || urgency === 'waived') return t.mint;
  if (urgency === 'pending' || urgency === 'soon' || item.status === 'partial') return t.amber;
  return t.textSec;
}

/** One phrase that says both the state and the timing. */
function statusText(urgency: Urgency, item: DueNextItem): string {
  const d = item.daysLeft;
  if (urgency === 'settled') return 'Paid';
  if (urgency === 'waived') return 'Waived';
  if (urgency === 'pending') return 'Under review';
  if (d === null) return 'No deadline';
  if (d < 0) return `Overdue by ${plural(Math.abs(d), 'day')}`;
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  return `${d} days left`;
}

function ctaLabel(item: DueNextItem): { label: string; primary: boolean } {
  if (item.status === 'paid') return { label: 'View receipt', primary: false };
  if (item.status === 'waived') return { label: 'View details', primary: false };
  if (item.status === 'pending') return { label: 'View status', primary: false };
  if (item.status === 'partial') return { label: 'Pay balance', primary: true };
  if (/event|ticket/.test((item.categoryKey || '').toLowerCase())) return { label: 'Get ticket', primary: true };
  return { label: 'Pay now', primary: true };
}

// ── Deadline formatting ───────────────────────────────────────────
function resolveDeadline(item: DueNextItem): Date | null {
  if (item.deadline) {
    const d = new Date(item.deadline);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (item.daysLeft != null) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + item.daysLeft);
    return d;
  }
  return null;
}

function deadlineText(item: DueNextItem): string | null {
  const d = resolveDeadline(item);
  if (!d) return null;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const date = d.toLocaleDateString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' as const }),
  });
  const hasTime = Boolean(item.deadline) && (d.getHours() !== 0 || d.getMinutes() !== 0);
  if (!hasTime) return date;
  return `${date}, ${d.toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}`;
}

// ── Container width (so the layout follows the list, not the screen) ──
function useContainerWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

// ════════════════════════════════════════════════════════════════
// DueNextList — main export
// ════════════════════════════════════════════════════════════════
export default function DueNextList({
  theme,
  currencySymbol = '₦',
  privacyOn = false,
  items,
  onItemClick,
  onSeeAllClick,
  totalCount,
  loading,
  surface,
}: DueNextListProps) {
  const t = getDashboardTokens(theme);
  const isLight = theme === 'light';
  const reduce = useReducedMotion() ?? false;
  const [ref, width] = useContainerWidth<HTMLElement>();
  const wide = width >= WIDE_AT;
  const notchFill = surface ?? t.bg;

  const visible = sortByUrgency(items).slice(0, MAX_VISIBLE);
  const [lead, ...rest] = visible;
  const isEmpty = !loading && visible.length === 0;
  const hiddenCount = typeof totalCount === 'number' ? Math.max(0, totalCount - visible.length) : 0;

  // One-line summary — only when it says something the cards don't.
  const open = visible.filter((i) => i.status === 'unpaid' || i.status === 'partial');
  const owed = open.reduce(
    (sum, i) => sum + Math.max(0, i.amount - (i.status === 'partial' ? i.paidAmount ?? 0 : 0)),
    0,
  );
  const overdueCount = open.filter((i) => i.daysLeft !== null && i.daysLeft < 0).length;
  const weekCount = open.filter((i) => i.daysLeft !== null && i.daysLeft >= 0 && i.daysLeft <= 7).length;
  const showSummary = open.length > 1;
  const danger = t.danger ?? FALLBACK_DANGER;

  return (
    <section ref={ref} aria-label="Due next">
      {/* ── Header ─────────────────────────────────────────── */}
      <header className="mb-3 px-0.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="text-base font-bold tracking-tight" style={{ color: t.text }}>
              Due next
            </h2>
            {typeof totalCount === 'number' && totalCount > 0 && (
              <span
                className="text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums"
                style={{ background: `${t.primary}14`, color: t.primary, border: `1px solid ${t.primary}28` }}
              >
                {totalCount}
              </span>
            )}
          </div>
          {onSeeAllClick && (
            <button
              type="button"
              onClick={onSeeAllClick}
              className="text-xs font-semibold inline-flex items-center gap-0.5 transition-opacity hover:opacity-70 shrink-0"
              style={{ color: t.textSec }}
            >
              See all
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {showSummary && (
          <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap mt-1.5">
            <p className="text-xs" style={{ color: t.textSec }}>
              <span className="font-bold tabular-nums" style={{ color: t.text }}>
                {moneyText(owed, currencySymbol, privacyOn)}
              </span>{' '}
              to pay across {plural(open.length, 'due')}
            </p>
            {overdueCount > 0 && <Pill color={danger}>{overdueCount} overdue</Pill>}
            {weekCount > 0 && <Pill color={t.amber}>{weekCount} this week</Pill>}
          </div>
        )}
      </header>

      {/* ── Loading ─────────────────────────────────────────── */}
      {loading && visible.length === 0 && (
        <div className="space-y-3" aria-busy="true">
          <SlipSkeleton theme={theme} wide={wide} />
          <div className={wide ? 'grid grid-cols-2 gap-3' : 'space-y-3'}>
            <RowSkeleton theme={theme} />
            <RowSkeleton theme={theme} />
          </div>
        </div>
      )}

      {/* ── Empty ───────────────────────────────────────────── */}
      {isEmpty && (
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE }}
          className="rounded-2xl px-5 py-6 flex items-center gap-4"
          style={{
            background: isLight ? '#F5FFFA' : 'rgba(16,212,155,0.05)',
            border: `1px solid ${isLight ? '#C8F0DC' : 'rgba(16,212,155,0.16)'}`,
          }}
        >
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center shrink-0"
            style={{ background: isLight ? '#E2FAF0' : 'rgba(16,212,155,0.12)' }}
          >
            <CheckCircle2 size={22} color={t.mint} />
          </div>
          <div>
            <p className="text-sm font-bold" style={{ color: t.text }}>You're all caught up</p>
            <p className="text-xs mt-0.5 leading-5" style={{ color: t.textSec }}>
              Nothing to pay right now. New dues from your class or organization will show up here.
            </p>
          </div>
        </motion.div>
      )}

      {/* ── Slip + compact cards ────────────────────────────── */}
      {lead && (
        <div className="space-y-3">
          <SlipCard
            item={lead}
            tokens={t}
            isLight={isLight}
            reduce={reduce}
            wide={wide}
            notchFill={notchFill}
            currencySymbol={currencySymbol}
            privacyOn={privacyOn}
            onClick={() => onItemClick?.(lead.id)}
          />

          {rest.length > 0 && (
            <div className={wide ? 'grid grid-cols-2 gap-3 items-stretch' : 'space-y-3'}>
              {rest.map((item, i) => (
                <RowCard
                  key={item.id}
                  item={item}
                  index={i + 1}
                  tokens={t}
                  isLight={isLight}
                  reduce={reduce}
                  currencySymbol={currencySymbol}
                  privacyOn={privacyOn}
                  onClick={() => onItemClick?.(item.id)}
                />
              ))}
            </div>
          )}

          {hiddenCount > 0 && onSeeAllClick && (
            <button
              type="button"
              onClick={onSeeAllClick}
              className="w-full rounded-2xl py-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity hover:opacity-80"
              style={{
                color: t.textSec,
                background: isLight ? 'rgba(15,7,3,0.03)' : 'rgba(255,255,255,0.03)',
                border: `1px dashed ${t.cardBorder}`,
              }}
            >
              See {plural(hiddenCount, 'more due')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// ════════════════════════════════════════════════════════════════
// Shared card behaviour
// ════════════════════════════════════════════════════════════════
function useCardLook(item: DueNextItem, t: Tokens, isLight: boolean) {
  const danger = t.danger ?? FALLBACK_DANGER;
  const urgency = getUrgency(item);
  const cat = categoryMeta(item.categoryKey, t);
  const isAlert = urgency === 'overdue' || urgency === 'today';
  const isDone = urgency === 'settled' || urgency === 'waived';
  const accent = isAlert ? danger : isDone ? t.mint : urgency === 'pending' ? t.amber : item.color || cat.color;
  const tone = toneColor(urgency, item, t);
  const paid = item.paidAmount ?? 0;
  const isPartial = item.status === 'partial' && paid > 0;
  const pct = isPartial && item.amount > 0 ? Math.min(100, Math.round((paid / item.amount) * 100)) : null;
  const Icon = isDone ? BadgeCheck : isAlert ? AlertTriangle : urgency === 'pending' || urgency === 'soon' ? Clock : null;

  return {
    danger, urgency, isAlert, isDone, accent, tone, paid, isPartial, pct, Icon,
    emoji: item.icon || cat.emoji,
    status: statusText(urgency, item),
    dateStr: deadlineText(item),
    shell: {
      ['--tw-ring-color' as string]: accent,
      backgroundColor: t.card,
      backgroundImage: `linear-gradient(135deg, ${rgba(accent, isLight ? 0.09 : 0.11)}, transparent 72%)`,
      border: `1px solid ${rgba(accent, isLight ? 0.26 : 0.3)}`,
      boxShadow: isLight ? '0 6px 22px -12px rgba(15,7,3,0.16)' : 'none',
    } as React.CSSProperties,
  };
}

function onActivate(fn: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
  };
}

// ════════════════════════════════════════════════════════════════
// SlipCard — the top due, as a perforated payment slip
// ════════════════════════════════════════════════════════════════
function SlipCard({
  item,
  tokens: t,
  isLight,
  reduce,
  wide,
  notchFill,
  currencySymbol,
  privacyOn,
  onClick,
}: {
  item: DueNextItem;
  tokens: Tokens;
  isLight: boolean;
  reduce: boolean;
  wide: boolean;
  notchFill: string;
  currencySymbol: string;
  privacyOn: boolean;
  onClick: () => void;
}) {
  const L = useCardLook(item, t, isLight);
  const cta = ctaLabel(item);
  const remaining = L.isPartial ? Math.max(0, item.amount - L.paid) : item.amount;
  const isEvent = /event|ticket/.test((item.categoryKey || '').toLowerCase());
  const amountLabel = L.urgency === 'settled' ? 'Paid'
    : L.urgency === 'waived' ? 'Waived'
    : L.isPartial ? 'Balance'
    : isEvent ? 'Ticket'
    : 'Amount';

  const hasChips = item.acceptsPaystack || item.acceptsManual || item.eventVenue || item.groupName;
  const showLateFee = !L.isDone && (item.lateFeePerDay ?? 0) > 0;
  const showPartialHint = item.status === 'unpaid' && item.allowPartial;

  const ctaBg = !cta.primary
    ? isLight ? 'rgba(15,7,3,0.07)' : 'rgba(255,255,255,0.08)'
    : L.isAlert
      ? `linear-gradient(135deg, ${L.danger} 0%, ${L.danger}CC 100%)`
      : `linear-gradient(135deg, ${t.primary} 0%, ${t.primary}CC 100%)`;

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={`${item.title}, ${L.status}`}
      onClick={onClick}
      onKeyDown={onActivate(onClick)}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      whileTap={reduce ? undefined : { scale: 0.995 }}
      className={`relative overflow-hidden rounded-2xl cursor-pointer text-left outline-none focus-visible:ring-2 flex ${wide ? 'flex-row' : 'flex-col'}`}
      style={L.shell}
    >
      {/* ── Details ───────────────────────────────────────── */}
      <div className="flex-1 min-w-0 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0"
            style={{ background: rgba(L.accent, isLight ? 0.12 : 0.18), border: `1px solid ${rgba(L.accent, 0.3)}` }}
            aria-hidden="true"
          >
            {L.emoji}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[15px] sm:text-base font-bold leading-snug" style={{ color: t.text }}>
              {item.title}
            </p>
            <div className="flex items-center gap-x-3 gap-y-1.5 mt-1.5 flex-wrap">
              <StatusPill color={L.tone} Icon={L.Icon}>{L.status}</StatusPill>
              {L.dateStr && (
                <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: t.textTer }}>
                  <Calendar className="w-3 h-3" />
                  {L.dateStr}
                </span>
              )}
            </div>
          </div>
        </div>

        {item.description && (
          <p className="text-xs leading-5 mt-3.5 line-clamp-2" style={{ color: t.textSec }}>
            {item.description}
          </p>
        )}

        {(hasChips || !L.isDone) && (
          <div className="flex items-center gap-1.5 flex-wrap mt-3.5">
            {!L.isDone && (
              item.isMandatory
                ? <Pill color={L.danger} strong>Mandatory</Pill>
                : <Pill color={t.mint} strong>Optional</Pill>
            )}
            {item.acceptsPaystack && <Chip color={t.mint} tinted Icon={CreditCard}>Card / Bank</Chip>}
            {item.acceptsManual && <Chip color={t.textSec} Icon={Upload}>Manual transfer</Chip>}
            {item.eventVenue && <Chip color={t.textSec} Icon={MapPin}>{item.eventVenue}</Chip>}
            {item.groupName && <Chip color={t.textSec} Icon={Users}>{item.groupName}</Chip>}
          </div>
        )}

        {(showLateFee || showPartialHint) && (
          <div className="mt-3 space-y-1">
            {showLateFee && (
              <p
                className="text-[11px] leading-5 inline-flex items-start gap-1.5"
                style={{ color: L.isAlert ? L.danger : t.textSec }}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  {L.isAlert
                    ? `A late fee of ${moneyText(item.lateFeePerDay ?? 0, currencySymbol, privacyOn)} a day is being added.`
                    : `After the deadline, a late fee of ${moneyText(item.lateFeePerDay ?? 0, currencySymbol, privacyOn)} a day applies.`}
                </span>
              </p>
            )}
            {showPartialHint && (
              <p className="text-[11px] leading-5" style={{ color: t.textSec }}>
                You can pay in parts
                {item.minimumPartialAmount
                  ? `, starting from ${moneyText(item.minimumPartialAmount, currencySymbol, privacyOn)}.`
                  : '.'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── Perforation ───────────────────────────────────── */}
      <Perforation wide={wide} line={rgba(L.accent, isLight ? 0.4 : 0.45)} fill={notchFill} ring={rgba(L.accent, isLight ? 0.26 : 0.3)} />

      {/* ── Stub: the amount, once, and the action ───────── */}
      <div
        className={wide ? 'shrink-0 p-5 flex flex-col justify-between gap-5' : 'p-4 sm:p-5 flex items-end justify-between gap-4'}
        style={{ width: wide ? 232 : undefined, background: rgba(L.accent, isLight ? 0.05 : 0.07) }}
      >
        <div className="min-w-0">
          <p className="text-[11px] font-semibold" style={{ color: t.textTer }}>{amountLabel}</p>
          <p
            className="text-[28px] sm:text-[32px] font-extrabold leading-none tabular-nums mt-1 break-words"
            style={{ color: L.isDone ? t.mint : t.text }}
          >
            <Amount value={L.isDone ? item.amount : remaining} symbol={currencySymbol} masked={privacyOn} />
          </p>

          {L.isPartial && L.pct !== null && (
            <div className="mt-3 min-w-[120px]">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={L.pct}
                aria-label={`${L.pct}% paid`}
                className="h-1.5 w-full rounded-full overflow-hidden"
                style={{ background: isLight ? 'rgba(15,7,3,0.09)' : 'rgba(255,255,255,0.09)' }}
              >
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: t.amber }}
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: `${L.pct}%` }}
                  transition={{ duration: 0.7, ease: EASE, delay: 0.2 }}
                />
              </div>
              <p className="text-[11px] mt-1.5 tabular-nums" style={{ color: t.textSec }}>
                {moneyText(L.paid, currencySymbol, privacyOn)} of {moneyText(item.amount, currencySymbol, privacyOn)} paid
              </p>
            </div>
          )}
        </div>

        <span
          className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 ${wide ? 'w-full' : ''}`}
          style={{
            background: ctaBg,
            color: cta.primary ? '#FFFFFF' : t.text,
            boxShadow: cta.primary ? `0 8px 22px -10px ${L.isAlert ? L.danger : t.primary}` : 'none',
          }}
        >
          {cta.label}
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </motion.div>
  );
}

// ── Perforated edge between details and stub ──────────────────────
function Perforation({ wide, line, fill, ring }: { wide: boolean; line: string; fill: string; ring: string }) {
  const half = NOTCH / 2;
  const notch: React.CSSProperties = {
    position: 'absolute',
    width: NOTCH,
    height: NOTCH,
    borderRadius: '50%',
    background: fill,
    border: `1px solid ${ring}`,
  };
  return (
    <div
      aria-hidden="true"
      className="relative shrink-0"
      style={wide ? { width: 0, alignSelf: 'stretch' } : { height: 0 }}
    >
      <div
        style={{
          position: 'absolute',
          ...(wide
            ? { top: NOTCH, bottom: NOTCH, left: 0, borderLeft: `1.5px dashed ${line}` }
            : { left: NOTCH, right: NOTCH, top: 0, borderTop: `1.5px dashed ${line}` }),
        }}
      />
      <span style={{ ...notch, top: -half, left: -half }} />
      <span style={wide ? { ...notch, bottom: -half, left: -half } : { ...notch, top: -half, right: -half }} />
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
// RowCard — compact due (same language, one amount at the right)
// ════════════════════════════════════════════════════════════════
function RowCard({
  item,
  index,
  tokens: t,
  isLight,
  reduce,
  currencySymbol,
  privacyOn,
  onClick,
}: {
  item: DueNextItem;
  index: number;
  tokens: Tokens;
  isLight: boolean;
  reduce: boolean;
  currencySymbol: string;
  privacyOn: boolean;
  onClick: () => void;
}) {
  const L = useCardLook(item, t, isLight);
  const remaining = L.isPartial ? Math.max(0, item.amount - L.paid) : item.amount;

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={`${item.title}, ${L.status}`}
      onClick={onClick}
      onKeyDown={onActivate(onClick)}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: reduce ? 0 : 0.07 * index, ease: EASE }}
      whileHover={reduce ? undefined : { y: -1 }}
      whileTap={reduce ? undefined : { scale: 0.993 }}
      className="relative rounded-2xl cursor-pointer text-left outline-none focus-visible:ring-2 p-3.5 sm:p-4 flex flex-col justify-between gap-3"
      style={L.shell}
    >
      <div className="flex items-start gap-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0"
          style={{ background: rgba(L.accent, isLight ? 0.12 : 0.18), border: `1px solid ${rgba(L.accent, 0.3)}` }}
          aria-hidden="true"
        >
          {L.emoji}
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold leading-snug truncate" style={{ color: t.text }}>
            {item.title}
          </p>
          {L.dateStr && (
            <span className="inline-flex items-center gap-1 text-[11px] mt-0.5" style={{ color: t.textTer }}>
              <Calendar className="w-3 h-3" />
              {L.dateStr}
            </span>
          )}
        </div>

        <div className="text-right shrink-0">
          <p
            className="text-lg font-extrabold leading-tight tabular-nums"
            style={{ color: L.isDone ? t.mint : t.text }}
          >
            <Amount value={L.isDone ? item.amount : remaining} symbol={currencySymbol} masked={privacyOn} />
          </p>
          {L.isPartial && (
            <p className="text-[10.5px] tabular-nums" style={{ color: t.textTer }}>balance</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <StatusPill color={L.tone} Icon={L.Icon}>{L.status}</StatusPill>
        {!L.isDone && (
          item.isMandatory
            ? <Pill color={L.danger} strong>Mandatory</Pill>
            : <Pill color={t.mint} strong>Optional</Pill>
        )}
      </div>

      {L.isPartial && L.pct !== null && (
        <div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={L.pct}
            aria-label={`${L.pct}% paid`}
            className="h-1.5 w-full rounded-full overflow-hidden"
            style={{ background: isLight ? 'rgba(15,7,3,0.09)' : 'rgba(255,255,255,0.09)' }}
          >
            <div className="h-full rounded-full" style={{ width: `${L.pct}%`, background: t.amber }} />
          </div>
          <p className="text-[10.5px] mt-1 tabular-nums" style={{ color: t.textSec }}>
            {moneyText(L.paid, currencySymbol, privacyOn)} of {moneyText(item.amount, currencySymbol, privacyOn)} paid
          </p>
        </div>
      )}
    </motion.div>
  );
}

// ════════════════════════════════════════════════════════════════
// Primitives
// ════════════════════════════════════════════════════════════════
function Pill({ color, strong, children }: { color: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <span
      className="inline-flex items-center px-2.5 py-1 rounded-full text-[10.5px] font-bold whitespace-nowrap"
      style={{
        color,
        background: rgba(color, strong ? 0.12 : 0.1),
        border: `1px solid ${rgba(color, strong ? 0.28 : 0.24)}`,
      }}
    >
      {children}
    </span>
  );
}

function StatusPill({
  color,
  Icon,
  children,
}: {
  color: string;
  Icon: React.ComponentType<{ size?: number; strokeWidth?: number }> | null;
  children: React.ReactNode;
}) {
  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap"
      style={{ color, background: rgba(color, 0.1), border: `1px solid ${rgba(color, 0.26)}` }}
    >
      {Icon && <Icon size={12} strokeWidth={2.4} />}
      {children}
    </span>
  );
}

function Chip({
  color,
  Icon,
  tinted,
  children,
}: {
  color: string;
  Icon: React.ComponentType<{ className?: string }>;
  tinted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <span
      className="inline-flex items-center gap-1 text-[10.5px] px-2 py-1 rounded-md font-semibold max-w-full"
      style={{
        color,
        background: tinted ? rgba(color, 0.1) : 'rgba(128,128,128,0.09)',
        border: `1px solid ${tinted ? rgba(color, 0.28) : 'rgba(128,128,128,0.18)'}`,
      }}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span className="truncate">{children}</span>
    </span>
  );
}

// ════════════════════════════════════════════════════════════════
// Skeletons — same silhouettes as the real cards
// ════════════════════════════════════════════════════════════════
function SlipSkeleton({ theme, wide }: { theme: ResolvedTheme; wide: boolean }) {
  const t = getDashboardTokens(theme);
  const isLight = theme === 'light';
  const shimmer = isLight ? 'rgba(15,7,3,0.07)' : 'rgba(255,255,255,0.06)';
  const faint = isLight ? 'rgba(15,7,3,0.04)' : 'rgba(255,255,255,0.035)';
  return (
    <div
      className={`rounded-2xl overflow-hidden animate-pulse flex ${wide ? 'flex-row' : 'flex-col'}`}
      style={{ background: t.card, border: `1px solid ${t.cardBorder}` }}
    >
      <div className="flex-1 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-xl shrink-0" style={{ background: shimmer }} />
          <div className="flex-1 space-y-2 pt-0.5">
            <div className="h-4 rounded w-3/5" style={{ background: shimmer }} />
            <div className="h-5 rounded-full w-2/5" style={{ background: faint }} />
          </div>
        </div>
        <div className="h-3 rounded w-4/5 mt-5" style={{ background: faint }} />
      </div>
      <div
        className={wide ? 'p-5 flex flex-col justify-between gap-5' : 'p-4 flex items-end justify-between gap-4'}
        style={{ width: wide ? 232 : undefined, background: faint }}
      >
        <div className="space-y-2">
          <div className="h-2.5 w-12 rounded" style={{ background: shimmer }} />
          <div className="h-7 w-28 rounded" style={{ background: shimmer }} />
        </div>
        <div className={`h-9 rounded-xl ${wide ? 'w-full' : 'w-28'}`} style={{ background: shimmer }} />
      </div>
    </div>
  );
}

function RowSkeleton({ theme }: { theme: ResolvedTheme }) {
  const t = getDashboardTokens(theme);
  const isLight = theme === 'light';
  const shimmer = isLight ? 'rgba(15,7,3,0.07)' : 'rgba(255,255,255,0.06)';
  const faint = isLight ? 'rgba(15,7,3,0.04)' : 'rgba(255,255,255,0.035)';
  return (
    <div
      className="rounded-2xl p-3.5 sm:p-4 animate-pulse space-y-3"
      style={{ background: t.card, border: `1px solid ${t.cardBorder}` }}
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl shrink-0" style={{ background: shimmer }} />
        <div className="flex-1 space-y-2 pt-0.5">
          <div className="h-3.5 rounded w-3/5" style={{ background: shimmer }} />
          <div className="h-2.5 rounded w-2/5" style={{ background: faint }} />
        </div>
        <div className="h-5 w-16 rounded" style={{ background: shimmer }} />
      </div>
      <div className="h-5 w-24 rounded-full" style={{ background: faint }} />
    </div>
  );
}