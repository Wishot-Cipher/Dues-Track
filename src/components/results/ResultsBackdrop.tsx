import { useThemeTokens } from '@/hooks/useThemeTokens';

/**
 * Ambient glow + dot grid that sits behind every Results screen.
 * Pointer-events are off and it is clipped to the page area, so it never
 * affects layout or scrolling.
 */
export default function ResultsBackdrop() {
  const tk = useThemeTokens();
  return (
    <>
    <style>{`
      @keyframes results-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
      .results-rise { animation: results-rise .42s cubic-bezier(.2,.7,.2,1) both; }
      @media (prefers-reduced-motion: reduce) { .results-rise { animation: none; } }
    `}</style>
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[420px] overflow-hidden">
      <div
        className="absolute -right-24 -top-28 h-[300px] w-[300px] rounded-full"
        style={{ background: tk.blob1, filter: 'blur(70px)' }}
      />
      <div
        className="absolute -left-28 top-40 h-[220px] w-[220px] rounded-full"
        style={{ background: tk.blob2, filter: 'blur(70px)' }}
      />
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(${tk.dot} 1px, transparent 1px)`,
          backgroundSize: '18px 18px',
          maskImage: 'linear-gradient(180deg, #000 0%, transparent 85%)',
          WebkitMaskImage: 'linear-gradient(180deg, #000 0%, transparent 85%)',
        }}
      />
    </div>
    </>
  );
}
