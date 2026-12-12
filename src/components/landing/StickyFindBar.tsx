/**
 * StickyFindBar — once the search box scrolls out of view, a slim pill slides
 * in at the top. One tap scrolls back and focuses the search. It never shows
 * while the real search is on screen, so there is never a second search to read.
 */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search } from 'lucide-react';

export default function StickyFindBar({
  watchRef, onClick, isLight,
}: { watchRef: React.RefObject<HTMLElement | null>; onClick: () => void; isLight: boolean }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    // Watch the search field itself, not its chips, so the pill appears as soon as the field leaves.
    const el = watchRef.current?.querySelector('form') ?? watchRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => setShow(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0, rootMargin: '-72px 0px 0px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [watchRef]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-4"
          style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
          initial={{ y: -64, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -64, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        >
          <button
            type="button"
            onClick={onClick}
            className="pointer-events-auto flex h-12 w-full max-w-sm items-center gap-3 rounded-full pl-4 pr-1.5 text-left active:scale-[0.98]"
            style={{
              background: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(26,14,9,0.97)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              border: '1.5px solid rgba(255,104,3,0.45)',
              boxShadow: '0 12px 30px -12px rgba(217,83,10,0.5)',
              transition: 'transform 120ms',
            }}
          >
            <Search className="h-4 w-4 shrink-0" style={{ color: isLight ? '#9A3412' : '#FF6803' }} aria-hidden />
            <span className="flex-1 truncate text-sm font-semibold" style={{ color: isLight ? '#7A6556' : '#B9A99C' }}>
              Find your class
            </span>
            <span className="flex h-9 items-center rounded-full px-4 text-[13px] font-extrabold text-white" style={{ background: '#C84A06' }}>
              Search
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
