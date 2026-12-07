import { FileText, Upload } from 'lucide-react';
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
      className="rounded-[20px] px-5 py-10 text-center"
      style={{ background: tk.card, border: `1px solid ${tk.cardBorder}`, boxShadow: tk.shadow }}
    >
      <span
        className="mx-auto mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-2xl"
        style={{ color: tk.primary, background: tk.primarySoft, border: `1px solid ${tk.primaryRing}` }}
      >
        <FileText size={22} />
      </span>
      <h2 className="text-base font-bold" style={{ color: tk.text }}>{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm" style={{ color: tk.textSec }}>{description}</p>
      {canUpload && onUpload && (
        <button
          type="button"
          onClick={onUpload}
          className="mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-5 font-bold"
          style={{ background: tk.gradOrange, color: '#0F0703' }}
        >
          <Upload size={17} /> Upload results
        </button>
      )}
    </section>
  );
}
