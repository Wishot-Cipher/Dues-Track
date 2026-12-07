import { ChevronRight, FileText } from 'lucide-react';
import type { ResultSheet } from '@/services/resultsService';
import { formatPostedDate, formatResultBytes, formatResultType } from '@/utils/resultsFormat';
import { useThemeTokens } from '@/hooks/useThemeTokens';

interface ResultCardProps {
  sheet: ResultSheet;
  onOpen: () => void;
}

export default function ResultCard({ sheet, onOpen }: ResultCardProps) {
  const tk = useThemeTokens();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[82px] w-full items-center gap-3 rounded-[20px] p-3 text-left transition-transform active:scale-[0.99]"
      style={{ background: tk.card, color: tk.text, border: `1px solid ${tk.cardBorder}`, boxShadow: tk.shadow }}
    >
      <span
        className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[14px]"
        style={{ background: tk.primarySoft, color: tk.primary, border: `1px solid ${tk.primaryRing}` }}
      >
        <FileText size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{sheet.title}</span>
        <span className="mt-1 block truncate text-xs" style={{ color: tk.textSec }}>
          {formatResultType(sheet.result_type)} · {sheet.page_count ?? '?'} pages · {formatResultBytes(sheet.size_bytes)}
          {sheet.posted_at ? ` · ${formatPostedDate(sheet.posted_at)}` : ''}
        </span>
      </span>
      <ChevronRight className="shrink-0" size={18} style={{ color: tk.textTer }} />
    </button>
  );
}
