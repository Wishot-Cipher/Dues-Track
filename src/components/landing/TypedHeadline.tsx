/**
 * TypedHeadline — "Find your ▍class" with the last word typed out, deleted and
 * replaced (class, church, club, association, cooperative). The line under it
 * changes with the word. Calm on purpose: one word every ~3.5s, no bounce.
 *
 * The page works for any organization, not just schools, and this is how a
 * visitor learns that in two seconds. Respects "reduce motion" (shows the first
 * phrase, static) and exposes one stable label to screen readers.
 */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { DashboardTokens } from '@/hooks/useTheme';

const PHRASES = [
  { word: 'class', sub: 'Search your school, open your class, and pay in under a minute.' },
  { word: 'church', sub: 'Search your church, open your group, and pay in under a minute.' },
  { word: 'club', sub: 'Search your club, join your chapter, and pay your dues in under a minute.' },
  { word: 'association', sub: 'Search your association, open your branch, and pay in under a minute.' },
  { word: 'cooperative', sub: 'Search your cooperative, open your unit, and pay in under a minute.' },
];

const TYPE_MS = 80;
const DELETE_MS = 38;
const HOLD_MS = 2200;
const GAP_MS = 280;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export default function TypedHeadline({ t }: { t: DashboardTokens }) {
  const [reduced] = useState(prefersReducedMotion);
  const [shown, setShown] = useState(reduced ? PHRASES[0].word : '');
  const [subIndex, setSubIndex] = useState(0);

  useEffect(() => {
    if (reduced) return;
    let cancelled = false;
    let timer: number;
    let i = 0;
    let text = '';

    const wait = (ms: number, fn: () => void) => { timer = window.setTimeout(() => { if (!cancelled) fn(); }, ms); };

    const typeNext = () => {
      const word = PHRASES[i].word;
      if (text.length < word.length) {
        text = word.slice(0, text.length + 1);
        setShown(text);
        wait(TYPE_MS, typeNext);
      } else {
        wait(HOLD_MS, deleteNext);
      }
    };
    const deleteNext = () => {
      if (text.length > 0) {
        text = text.slice(0, -1);
        setShown(text);
        wait(DELETE_MS, deleteNext);
      } else {
        i = (i + 1) % PHRASES.length;
        setSubIndex(i);
        wait(GAP_MS, typeNext);
      }
    };

    setSubIndex(0);
    wait(500, typeNext);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [reduced]);

  const sub = PHRASES[reduced ? 0 : subIndex].sub;

  return (
    <>
      {/* Inline size: the global h1 rule in index.css outranks Tailwind's text-* utilities. */}
      <h1
        aria-label="Find your class, church, club or association"
        className="font-extrabold tracking-[-0.035em]"
        style={{ color: t.text, fontSize: 'clamp(2.1rem, 9.2vw, 4.25rem)', lineHeight: 1.05 }}
      >
        <span aria-hidden className="block">Find your</span>
        <span aria-hidden className="block whitespace-nowrap" style={{ color: t.primary, minHeight: '1.05em' }}>
          <span
            style={{
              backgroundImage: 'linear-gradient(95deg, #FF5A00 0%, #FF8A1F 55%, #FFB23E 100%)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              color: 'transparent',
              paddingRight: '0.04em',
              filter: 'drop-shadow(0 6px 22px rgba(255,104,3,0.30))',
            }}
          >
            {shown}
          </span>
          <span className="pvx-caret" style={{ background: t.primary }} />
        </span>
      </h1>
      <style>{`
        .pvx-caret{display:inline-block;width:0.07em;height:0.85em;margin-left:0.06em;transform:translateY(0.08em);animation:pvx-blink 1s steps(2,start) infinite}
        @keyframes pvx-blink{to{visibility:hidden}}
        @media (prefers-reduced-motion: reduce){.pvx-caret{display:none}}
      `}</style>

      <div className="mt-4 min-h-[3.5rem] max-w-md sm:mt-5 sm:min-h-[3.75rem]">
        <AnimatePresence mode="wait">
          <motion.p
            key={sub}
            className="text-base leading-7 sm:text-lg"
            style={{ color: t.textSec }}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {sub}
          </motion.p>
        </AnimatePresence>
      </div>
    </>
  );
}
