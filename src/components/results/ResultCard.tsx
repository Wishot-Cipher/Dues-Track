import { ChevronRight, Download, Loader2 } from 'lucide-react';
import type { ResultSheet } from '@/services/resultsService';
import { formatPostedDate, formatResultBytes, formatResultType, formatSemester } from '@/utils/resultsFormat';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import ResultsSheetActions from '@/components/results/ResultsSheetActions';

interface ResultCardProps {
  sheet: ResultSheet;
  index?: number;
  downloading?: boolean;
  canEdit?: boolean;
  canRemove?: boolean;
  canReport?: boolean;
  canArchive?: boolean;
  /** Show level, session and semester (used in the archive, which spans periods). */
  showPeriod?: boolean;
  onOpen: () => void;
  onDownload?: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
  onReport?: () => void;
  onArchive?: () => void;
}

const TYPE_ACCENT: Record<ResultSheet['result_type'], 'primary' | 'mint' | 'blue' | 'purple' | 'amber'> = {
  exam: 'primary',
  mid_semester: 'blue',
  ca: 'mint',
  resit: 'purple',
  other: 'amber',
};

/** Splits "EEE 301 · Circuit Theory II" into a code and a name. */
function splitTitle(sheet: ResultSheet) {
  if (sheet.course_code) {
    const rest = sheet.title.startsWith(sheet.course_code)
      ? sheet.title.slice(sheet.course_code.length).replace(/^[\s·\-–:]+/, '')
      : sheet.title;
    return { code: sheet.course_code, name: rest || sheet.title };
  }
  const [code, ...rest] = sheet.title.split('·');
  return rest.length ? { code: code.trim(), name: rest.join('·').trim() } : { code: '', name: sheet.title };
}

export default function ResultCard({
  sheet, index = 0, downloading, canEdit, canRemove, canReport, canArchive, showPeriod,
  onOpen, onDownload, onEdit, onRemove, onReport, onArchive,
}: ResultCardProps) {
  const tk = useThemeTokens();
  const cardSurface = tk.isLight ? '#FFFFFF' : '#1B100B';
  const badgeSurface = tk.isLight ? '#FFF1E5' : '#44220F';
  const accent = tk[TYPE_ACCENT[sheet.result_type]];
  const { code, name } = splitTitle(sheet);
  const mine = sheet.is_mine;

  return (
    <div
      className="results-rise group relative flex items-stretch rounded-[22px]"
      style={{
        background: cardSurface,
        border: `1px solid ${tk.cardBorder}`,
        boxShadow: tk.shadow,
        animationDelay: `${Math.min(index, 8) * 45}ms`,
      }}
    >
      <span aria-hidden="true" className="w-1 shrink-0 rounded-l-[22px]" style={{ background: accent, opacity: 0.9 }} />
      <button type="button" onClick={onOpen} className="flex min-h-[88px] min-w-0 flex-1 items-center gap-3.5 p-3.5 text-left transition-colors active:bg-black/5">
        {/* Mini sheet thumbnail */}
        <span
          aria-hidden="true"
          className="relative flex h-[58px] w-[46px] shrink-0 flex-col gap-[5px] overflow-hidden rounded-[10px] px-[7px] pt-[9px]"
          style={{
            background: tk.isLight ? '#FBF6EE' : '#F4ECDD',
            border: `1px solid ${tk.primaryRing}`,
            boxShadow: `0 8px 16px -8px ${accent}`,
          }}
        >
          {[100, 78, 92, 64, 84].map((w, i) => (
            <span key={i} className="block h-[3px] rounded-full" style={{ width: `${w}%`, background: i === 2 ? accent : 'rgba(15,7,3,.22)' }} />
          ))}
          <span className="absolute inset-x-0 bottom-0 h-3" style={{ background: `linear-gradient(0deg, ${accent}33, transparent)` }} />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            {code && (
              <span className="shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold tracking-[.06em]" style={{ background: `color-mix(in srgb, ${accent} 16%, ${cardSurface})`, color: tk.isLight ? tk.text : accent }}>
                {code}
              </span>
            )}
            <span className="truncate text-[11px] font-bold uppercase tracking-[.12em]" style={{ color: tk.textTer }}>{formatResultType(sheet.result_type)}</span>
            {mine && <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ background: badgeSurface, color: tk.isLight ? '#9C3C00' : '#FFD2B4' }}>You</span>}
          </span>
          <span className="mt-1 block truncate text-[15.5px] font-semibold tracking-[-0.005em]" style={{ color: tk.text }}>{name}</span>
          <span className="mt-1 block truncate text-xs" style={{ color: tk.textSec }}>
            {showPeriod ? `${sheet.level} · ${sheet.session_label} · ${formatSemester(sheet.semester)} · ` : ''}{sheet.page_count ?? '?'} {sheet.page_count === 1 ? 'page' : 'pages'} · {formatResultBytes(sheet.size_bytes)}
            {sheet.posted_at ? ` · ${formatPostedDate(sheet.posted_at)}` : ''}
          </span>
        </span>
        {!onDownload && <ChevronRight className="shrink-0" size={18} style={{ color: tk.textTer }} />}
      </button>
      <ResultsSheetActions
        title={sheet.title}
        canEdit={canEdit}
        canRemove={canRemove}
        canReport={canReport}
        canArchive={canArchive}
        archived={Boolean(sheet.archived_at)}
        onEdit={onEdit}
        onRemove={onRemove}
        onReport={onReport}
        onArchive={onArchive}
      />
      {onDownload && (
        <button
          type="button"
          onClick={onDownload}
          disabled={downloading}
          aria-label={`Download ${sheet.title}`}
          className="flex w-14 shrink-0 items-center justify-center border-l transition-colors active:bg-black/5 disabled:opacity-60"
          style={{ borderColor: tk.divider, color: tk.textSec }}
        >
          {downloading ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
        </button>
      )}
    </div>
  );
}
