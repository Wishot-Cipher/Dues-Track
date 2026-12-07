import { Check, Sparkles } from 'lucide-react';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import { formatResultBytes, relativeSmallerPercent } from '@/utils/resultsFormat';

interface CompressCardProps {
  originalBytes: number;
  compressedBytes: number;
  pageCount: number;
}

export default function CompressCard({ originalBytes, compressedBytes, pageCount }: CompressCardProps) {
  const tk = useThemeTokens();
  const percent = relativeSmallerPercent(originalBytes, compressedBytes);
  const mintText = tk.isLight ? '#0A7A52' : tk.mint;
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';
  return (
    <section
      className="rounded-[22px] p-[14px_16px]"
      style={{
        background: `linear-gradient(135deg, color-mix(in srgb, ${tk.mint} 12%, ${surface}), color-mix(in srgb, ${tk.primary} 8%, ${surface}))`,
        border: `1px solid color-mix(in srgb, ${tk.mint} 28%, ${surface})`,
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: mintText }}>Optimised for your class</p>
        {percent > 0 && <span className="flex items-center gap-1 text-xs font-bold" style={{ color: mintText }}><Sparkles size={14} /> {percent}% smaller</span>}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-sm line-through" style={{ color: tk.textTer }}>{formatResultBytes(originalBytes)}</span>
        <span aria-hidden="true" style={{ color: tk.textTer }}>→</span>
        <strong className="text-[26px] font-extrabold tracking-tight" style={{ color: tk.text }}>{formatResultBytes(compressedBytes)}</strong>
        <Check className="ml-auto shrink-0" size={19} style={{ color: mintText }} />
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: tk.divider }}>
        <div className="h-full rounded-full" style={{ width: `${Math.max(percent, 6)}%`, background: tk.mint }} />
      </div>
      <p className="mt-2 text-xs" style={{ color: tk.textSec }}>{pageCount} pages · zoom in to confirm reg numbers are clear</p>
    </section>
  );
}
