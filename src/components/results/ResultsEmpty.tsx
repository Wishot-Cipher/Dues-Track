import { FileText, Sparkles, Upload } from 'lucide-react';
import { useThemeTokens } from '@/hooks/useThemeTokens';

interface ResultsEmptyProps {
  title: string;
  description: string;
  canUpload?: boolean;
  onUpload?: () => void;
}

export default function ResultsEmpty({ title, description, canUpload, onUpload }: ResultsEmptyProps) {
  const tk = useThemeTokens();
  return (
    <section
      className="relative overflow-hidden rounded-[26px] px-6 pb-8 pt-10 text-center"
      style={{ background: tk.card, border: `1px dashed ${tk.primaryRing}`, boxShadow: tk.shadow }}
    >
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-0 h-40 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: tk.blob1, filter: 'blur(50px)' }}
      />
      <div className="relative mx-auto mb-5 h-[92px] w-[92px]">
        <span
          className="absolute left-0 top-3 flex h-[72px] w-[58px] -rotate-[8deg] items-center justify-center rounded-xl"
          style={{ background: tk.cardHover, border: `1px solid ${tk.cardBorder}` }}
        />
        <span
          className="absolute right-0 top-3 flex h-[72px] w-[58px] rotate-[8deg] items-center justify-center rounded-xl"
          style={{ background: tk.cardHover, border: `1px solid ${tk.cardBorder}` }}
        />
        <span
          className="absolute left-1/2 top-0 flex h-[80px] w-[62px] -translate-x-1/2 items-center justify-center rounded-xl"
          style={{ background: tk.gradOrange, color: '#0F0703', boxShadow: '0 14px 28px -10px rgba(255,104,3,.65)' }}
        >
          <FileText size={26} />
        </span>
        <Sparkles size={16} className="absolute -right-1 -top-1" style={{ color: tk.isLight ? '#B84400' : tk.primaryHi }} />
      </div>
      <h2 className="relative text-lg font-bold tracking-[-0.01em]" style={{ color: tk.text }}>{title}</h2>
      <p className="relative mx-auto mt-2 max-w-[300px] text-sm leading-relaxed" style={{ color: tk.textSec }}>{description}</p>
      {canUpload && onUpload && (
        <button
          type="button"
          onClick={onUpload}
          className="relative mt-6 inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-6 font-bold transition-transform active:scale-[0.98]"
          style={{ background: tk.gradOrange, color: '#0F0703', boxShadow: '0 12px 28px -10px rgba(255,104,3,.7)' }}
        >
          <Upload size={17} /> Upload results
        </button>
      )}
    </section>
  );
}
