/**
 * Pagination — a single on-brand pager used across admin + student lists so the
 * app stays fast and consistent as data grows. Pair it with usePagination for
 * client-side slicing, or drive it manually for server-side paging.
 *
 *   const { page, setPage, pageItems, pageCount, range, total } = usePagination(rows, 20);
 *   ...render pageItems...
 *   <Pagination page={page} pageCount={pageCount} onChange={setPage} range={range} total={total} />
 */

import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { colors } from '@/config/colors';

// Build a compact page list with ellipses: 1 … 4 5 [6] 7 8 … 20
function pageList(page: number, pageCount: number): (number | 'gap')[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const out: (number | 'gap')[] = [1];
  const lo = Math.max(2, page - 1);
  const hi = Math.min(pageCount - 1, page + 1);
  if (lo > 2) out.push('gap');
  for (let i = lo; i <= hi; i++) out.push(i);
  if (hi < pageCount - 1) out.push('gap');
  out.push(pageCount);
  return out;
}

export interface PaginationProps {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  /** Optional 1-based [start, end] + total to render an "X–Y of N" label. */
  range?: [number, number];
  total?: number;
  /** What each item is called in the count label (default "items"). */
  noun?: string;
  tokens?: {
    primary: string;
    primarySoft: string;
    primaryRing: string;
    textSec: string;
    textTer: string;
    cardHover: string;
    cardBorder: string;
  };
  className?: string;
}

export default function Pagination({ page, pageCount, onChange, range, total, noun = 'items', tokens, className }: PaginationProps) {
  if (pageCount <= 1 && !range) return null;
  const pages = pageList(page, pageCount);
  const go = (p: number) => { if (p >= 1 && p <= pageCount && p !== page) onChange(p); };
  const primary = tokens?.primary ?? colors.primary;
  const activeBorder = tokens?.primaryRing ?? `${colors.primary}55`;
  const inactiveBorder = tokens?.cardBorder ?? colors.borderLight;

  const navBtn = (disabled: boolean): React.CSSProperties => ({
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    width: 34, height: 34, borderRadius: 10,
    background: tokens?.cardHover ?? 'rgba(255,255,255,0.04)', border: `1px solid ${inactiveBorder}`,
    color: disabled ? (tokens?.textTer ?? colors.textDisabled) : (tokens?.textSec ?? colors.textSecondary),
    cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1,
  });

  return (
    <div className={className} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingTop: 14 }}>
      {range && total !== undefined ? (
        <span style={{ fontSize: 12, color: tokens?.textTer ?? colors.textTertiary }}>
          {total === 0 ? `No ${noun}` : <>Showing <b style={{ color: tokens?.textSec ?? colors.textSecondary }}>{range[0]}–{range[1]}</b> of <b style={{ color: tokens?.textSec ?? colors.textSecondary }}>{total}</b> {noun}</>}
        </span>
      ) : <span />}

      {pageCount > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" aria-label="Previous page" onClick={() => go(page - 1)} disabled={page <= 1} style={navBtn(page <= 1)}>
            <ChevronLeft size={16} />
          </button>
          {pages.map((p, i) => p === 'gap' ? (
            <span key={`gap-${i}`} style={{ color: tokens?.textTer ?? colors.textTertiary, padding: '0 2px', fontSize: 13 }}>…</span>
          ) : (
            <motion.button
              key={p}
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => go(p)}
              aria-current={p === page ? 'page' : undefined}
              style={{
                minWidth: 34, height: 34, borderRadius: 10, padding: '0 8px',
                fontSize: 13, fontWeight: 700, cursor: 'pointer',
                background: p === page ? (tokens?.primarySoft ?? `${colors.primary}1f`) : (tokens?.cardHover ?? 'rgba(255,255,255,0.04)'),
                border: `1px solid ${p === page ? activeBorder : inactiveBorder}`,
                color: p === page ? primary : (tokens?.textSec ?? colors.textSecondary),
              }}
            >
              {p}
            </motion.button>
          ))}
          <button type="button" aria-label="Next page" onClick={() => go(page + 1)} disabled={page >= pageCount} style={navBtn(page >= pageCount)}>
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
