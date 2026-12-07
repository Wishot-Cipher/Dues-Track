import { useThemeTokens } from '@/hooks/useThemeTokens';

export default function ResultsSkeleton() {
  const tk = useThemeTokens();
  return (
    <div className="mx-auto w-full max-w-[640px] space-y-4 px-[18px] py-6" aria-label="Loading results">
      {[112, 184, 88].map((height) => (
        <div
          key={height}
          className="animate-pulse rounded-[20px]"
          style={{ height, background: tk.card, border: `1px solid ${tk.cardBorder}` }}
        />
      ))}
    </div>
  );
}
