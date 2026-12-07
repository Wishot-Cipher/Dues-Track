import { useThemeTokens } from '@/hooks/useThemeTokens';

export default function ResultsSkeleton() {
  const tk = useThemeTokens();
  const block = { background: tk.isLight ? '#FFFFFF' : '#1B100B', border: `1px solid ${tk.cardBorder}` };
  return (
    <div className="mx-auto w-full max-w-[640px] space-y-4 px-[18px] pb-8 pt-[18px]" aria-busy="true" aria-label="Loading results">
      <div className="space-y-2">
        <div className="h-8 w-40 animate-pulse rounded-xl" style={block} />
        <div className="h-4 w-56 animate-pulse rounded-lg" style={block} />
      </div>
      <div className="flex gap-2">
        <div className="h-11 w-40 animate-pulse rounded-2xl" style={block} />
        <div className="h-11 flex-1 animate-pulse rounded-2xl" style={block} />
      </div>
      <div className="h-[196px] animate-pulse rounded-[26px]" style={block} />
      {[0, 1, 2].map((item) => (
        <div key={item} className="h-[88px] animate-pulse rounded-[20px]" style={{ ...block, animationDelay: `${item * 90}ms` }} />
      ))}
    </div>
  );
}
