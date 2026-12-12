/**
 * SchoolSearch — the one job of the home page: find your school or organization.
 *
 * Owns the search box, the quick-pick chips, the results dropdown and the
 * "is it already here?" dialog shown before someone sets up a duplicate.
 * Setup mode (class reps and finsecs) reuses the same search so nobody
 * creates a school that already exists.
 */

import { useEffect, useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Building2, Church, GraduationCap, Users, Globe, ChevronRight, Plus, ArrowRight, X,
} from 'lucide-react';
import { organizationService } from '@/services/organizationService';
import type { SearchResult } from '@/types/multiTenant';
import TrustBadge from '@/components/trust/TrustBadge';
import { type DashboardTokens } from '@/hooks/useTheme';
import { trackFunnel } from '@/services/funnelTelemetry';

/* Quick-pick schools so most visitors never have to type */
const QUICK_SCHOOLS = ['UNN', 'UNILAG', 'UI', 'OAU', 'ABU'];

/* Placeholder rotates through real examples so people see what to type */
const HINTS = ['Search your school', 'Try "UNN"', 'Try "Mechanical Engineering"', 'Try your church or club'];

const ORG_TYPE_ICONS: Record<string, React.ReactNode> = {
  university: <GraduationCap className="w-5 h-5" />,
  school: <GraduationCap className="w-5 h-5" />,
  church: <Church className="w-5 h-5" />,
  club: <Users className="w-5 h-5" />,
  association: <Users className="w-5 h-5" />,
  cooperative: <Building2 className="w-5 h-5" />,
  ngo: <Globe className="w-5 h-5" />,
  other: <Building2 className="w-5 h-5" />,
};

function ResultRow({
  result, index, onClick, t,
}: {
  result: SearchResult;
  index: number;
  onClick: () => void;
  t: DashboardTokens;
}) {
  const [hovered, setHovered] = useState(false);
  const isSeed = result.kind === 'seed';

  const subtitleLeft = result.short_name ? `${result.type} · ${result.short_name}` : result.type;
  const subtitleRight = isSeed
    ? [result.ownership, result.state].filter(Boolean).join(' · ')
    : typeof result.member_count === 'number' && result.member_count > 0
      ? `${result.member_count.toLocaleString()} members`
      : null;

  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.05, duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      onClick={onClick}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      className="w-full flex items-center gap-4 px-5 py-3.5 transition-colors text-left"
      style={{
        background: hovered ? (isSeed ? 'rgba(156,163,175,0.06)' : `${t.primary}09`) : 'transparent',
      }}
    >
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all"
        style={{
          background: isSeed
            ? (hovered ? 'rgba(156,163,175,0.18)' : 'rgba(156,163,175,0.10)')
            : (hovered ? `${t.primary}25` : `${t.primary}15`),
          color: isSeed ? '#9CA3AF' : t.primary,
        }}
      >
        {ORG_TYPE_ICONS[result.type] || <Building2 className="w-5 h-5" />}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <p className="font-semibold text-sm truncate flex-1" style={{ color: t.text }}>{result.name}</p>
          <TrustBadge level={result.trust_level} size="sm" />
          {!isSeed && typeof result.member_count === 'number' && result.member_count > 0 && (
            <span
              className="shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider"
              style={{ background: `${t.mint}18`, color: t.mint, border: `1px solid ${t.mint}28` }}
            >
              Active
            </span>
          )}
        </div>
        <p className="text-xs capitalize" style={{ color: t.textTer }}>
          {subtitleLeft}{subtitleRight ? ` · ${subtitleRight}` : ''}
        </p>
      </div>

      <ChevronRight className="w-4 h-4 shrink-0" style={{ color: hovered ? t.primary : t.textTer }} />
    </motion.button>
  );
}

export default function SchoolSearch({
  t, isLight, setupMode, inputRef,
}: {
  t: DashboardTokens;
  isLight: boolean;
  /** Class rep / finsec path: same search, plus a "start setup" step once nothing matches. */
  setupMode: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tooShort, setTooShort] = useState(false);
  const [showDupe, setShowDupe] = useState(false);

  const [hintIndex, setHintIndex] = useState(0);
  const [stuck, setStuck] = useState(false);
  const [barHeight, setBarHeight] = useState(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const requestRef = useRef(0);

  // Rotate the placeholder while the box is empty and idle.
  useEffect(() => {
    if (query || focused) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setHintIndex((i) => (i + 1) % HINTS.length), 2800);
    return () => window.clearInterval(id);
  }, [query, focused]);

  // One search bar: when it scrolls off the top it pins there (position: fixed
  // with a same-size placeholder), so the page slides under it. Same input,
  // same results, nothing duplicated.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && entry.boundingClientRect.top < 0) {
          if (barRef.current) setBarHeight(barRef.current.offsetHeight);
          setStuck(true);
        } else {
          setStuck(false);
        }
      },
      { threshold: 0, rootMargin: '-8px 0px 0px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const fetchResults = async (value: string) => {
    const id = ++requestRef.current;
    setSearching(true);
    setHasSearched(true);
    try {
      const found = await organizationService.searchUnified(value, { countryCode: 'NG' });
      if (id !== requestRef.current) return; // a newer keystroke already took over
      setResults(found);
      trackFunnel(found.length ? 'landing_search_run' : 'landing_search_none', { results: found.length, length: value.length });
    } catch {
      if (id === requestRef.current) setResults([]);
    } finally {
      if (id === requestRef.current) setSearching(false);
    }
  };

  /** Searches as you type: waits 220 ms after the last key, ignores stale replies. */
  const runSearch = (value: string, immediate = false) => {
    setQuery(value);
    setTooShort(false);
    window.clearTimeout(timerRef.current);
    if (value.trim().length < 2) {
      requestRef.current++;
      setResults([]); setHasSearched(false); setSearching(false);
      return;
    }
    setSearching(true);
    if (immediate) { void fetchResults(value.trim()); return; }
    timerRef.current = window.setTimeout(() => { void fetchResults(value.trim()); }, 220);
  };

  const clearSearch = () => { runSearch(''); inputRef.current?.focus(); };

  const openResult = (r: SearchResult) => {
    trackFunnel('landing_result_click', { kind: r.kind });
    if (r.kind === 'organization' && r.slug) navigate(`/${r.slug}/overview`);
    else if (r.kind === 'seed') navigate(`/bring-school?seed=${r.id}`);
  };

  const startSetup = (source: string) => {
    trackFunnel('landing_create_click', { source });
    navigate('/bring-school');
  };

  const requestSetup = () => {
    if (results.some((r) => r.kind === 'organization')) {
      setShowDupe(true);
      trackFunnel('landing_dupe_shown');
      return;
    }
    startSetup('setup_search');
  };

  const ring = {
    backgroundImage: 'linear-gradient(110deg, #FF6803, #FFB23E, #FF6803, #FFB23E)',
    backgroundSize: '300% 100%',
    boxShadow: stuck
      ? (isLight ? '0 18px 40px -14px rgba(217,83,10,0.55)' : '0 18px 40px -14px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,104,3,0.25)')
      : focused
        ? '0 0 0 5px rgba(255,104,3,0.16), 0 22px 48px -16px rgba(255,104,3,0.5)'
        : '0 0 0 4px rgba(255,104,3,0.08), 0 20px 44px -20px rgba(217,83,10,0.5)',
  } as const;
  const inner = { background: isLight ? '#FFFFFF' : '#170C07' };

  const dropdown = isLight
    ? { background: '#FFFFFF', border: '1px solid rgba(15,7,3,0.09)', boxShadow: '0 16px 48px rgba(15,7,3,0.14)' }
    : { background: '#120804', border: `1px solid ${t.cardBorder}`, boxShadow: '0 16px 48px rgba(0,0,0,0.5)' };

  return (
    <div className="relative w-full">
      <style>{`
        .pvx-search-input::placeholder{color:${t.textTer};opacity:1}
        @keyframes pvx-ring{0%{background-position:0% 0}100%{background-position:300% 0}}
        .pvx-ring{animation:pvx-ring 9s linear infinite}
        @media (prefers-reduced-motion: reduce){.pvx-ring{animation:none}}
      `}</style>

      <div ref={sentinelRef} aria-hidden className="pointer-events-none absolute -top-2 left-0 h-px w-px" />

      {/* Placeholder keeps the page from jumping when the bar pins */}
      <div style={{ height: stuck ? barHeight : undefined }}>
        <div
          ref={barRef}
          className={stuck ? 'fixed inset-x-4 top-3 z-40 mx-auto max-w-[560px]' : 'relative'}
          style={stuck ? { top: 'max(12px, env(safe-area-inset-top))' } : undefined}
        >
          <div className="pvx-ring rounded-[24px] p-[1.5px] transition-shadow" style={ring}>
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (query.trim().length < 2) { setTooShort(true); inputRef.current?.focus(); return; }
                runSearch(query.trim(), true);
                // Put the keyboard away so the results are visible on phones.
                inputRef.current?.blur();
              }}
              className="flex items-center gap-1 rounded-[22.5px] p-2 pl-4"
              style={inner}
            >
              <Search className="h-5 w-5 shrink-0" style={{ color: focused ? t.primary : t.textTer }} aria-hidden />
              <label htmlFor="pvx-school-search" className="sr-only">Search your school or organization</label>
              <input
                id="pvx-school-search"
                ref={inputRef}
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                placeholder={HINTS[hintIndex]}
                value={query}
                onChange={(e) => runSearch(e.target.value)}
                onFocus={() => { setFocused(true); trackFunnel('landing_search_focus', {}, true); }}
                onBlur={() => setFocused(false)}
                className="pvx-search-input min-w-0 flex-1 bg-transparent px-2 py-3.5 text-base font-medium outline-none sm:py-4 sm:text-lg [&::-webkit-search-cancel-button]:hidden"
                style={{ color: t.text, caretColor: t.primary }}
              />
              {query && !searching && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                  style={{ background: isLight ? 'rgba(15,7,3,0.06)' : 'rgba(255,255,255,0.08)', color: t.textSec }}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="submit"
                className="relative flex h-[52px] shrink-0 items-center justify-center overflow-hidden rounded-2xl px-5 text-[15px] font-extrabold text-white active:scale-[0.97] sm:px-8 sm:text-base"
                style={{ background: 'linear-gradient(135deg, #E8590C, #C2410C)', transition: 'transform 120ms' }}
              >
                {searching ? (
                  <motion.span
                    className="h-5 w-5 rounded-full border-2"
                    style={{ borderColor: 'rgba(255,255,255,0.35)', borderTopColor: '#fff' }}
                    animate={{ rotate: 360 }}
                    transition={{ duration: 0.7, repeat: Infinity, ease: 'linear' }}
                    aria-label="Searching"
                  />
                ) : 'Search'}
              </button>
            </form>
          </div>

          {tooShort && (
            <p role="status" className="mt-2 px-2 text-xs font-semibold" style={{ color: t.primary }}>
              Type at least 2 letters of its name.
            </p>
          )}

          <AnimatePresence>
            {hasSearched && (
              <motion.div
                className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-2xl"
                style={{ ...dropdown, transformOrigin: 'top' }}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                {searching ? (
                  <div className="flex items-center gap-3 px-5 py-6" style={{ color: t.textTer }}>
                    <motion.div
                      className="h-4 w-4 shrink-0 rounded-full border-2"
                      style={{ borderColor: `${t.primary}30`, borderTopColor: t.primary }}
                      animate={{ rotate: 360 }}
                      transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                    />
                    Searching…
                  </div>
                ) : results.length > 0 ? (
                  <>
                    <div
                      className="flex items-center justify-between px-5 py-2.5"
                      style={{ borderBottom: `1px solid ${t.cardBorder}` }}
                    >
                      <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: t.textTer }}>
                        {results.length} result{results.length !== 1 ? 's' : ''}
                      </span>
                      {results.some((r) => r.kind === 'organization') && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          style={{ background: `${t.mint}14`, color: t.mint }}
                        >
                          Already on Payvexo
                        </span>
                      )}
                    </div>
                    <div>
                      {results.map((r, i) => (
                        <ResultRow key={`${r.kind}-${r.id}`} result={r} index={i} onClick={() => openResult(r)} t={t} />
                      ))}
                    </div>
                    {setupMode && (
                      <button
                        type="button"
                        onClick={requestSetup}
                        className="flex w-full items-center justify-center gap-2 px-5 py-3.5 text-sm font-bold"
                        style={{ borderTop: `1px solid ${t.cardBorder}`, color: t.primary }}
                      >
                        Not listed? Start setup <ArrowRight className="h-4 w-4" />
                      </button>
                    )}
                  </>
                ) : (
                  <div className="space-y-3 px-5 py-6 text-center">
                    <p className="text-sm font-semibold" style={{ color: t.text }}>No results for "{query}"</p>
                    <p className="text-xs leading-5" style={{ color: t.textSec }}>
                      Check the spelling, or try a shorter name, like "UNN" instead of the full name.
                    </p>
                    <button
                      type="button"
                      onClick={() => { trackFunnel('landing_create_click', { source: 'no_results' }); navigate(`/bring-school?name=${encodeURIComponent(query)}`); }}
                      className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
                      style={{ color: t.primary, background: `${t.primary}15`, border: `1px solid ${t.primary}30` }}
                    >
                      <Plus className="h-4 w-4" />
                      I can't find mine, add it
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {!hasSearched && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {QUICK_SCHOOLS.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => { trackFunnel('landing_chip_click'); runSearch(name, true); inputRef.current?.focus(); }}
              className="h-11 rounded-full px-[18px] text-sm font-bold"
              style={{
                background: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.06)',
                color: isLight ? '#7C2D12' : t.text,
                border: `1px solid ${isLight ? '#F3D9C6' : t.cardBorder}`,
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {setupMode && !hasSearched && (
        <p className="mt-4 text-sm leading-6" style={{ color: t.textSec }}>
          Setting up a group? Search first. If your school or organization is already here, you can add your group to it.
        </p>
      )}


      <AnimatePresence>
        {showDupe && (
          <motion.div
            role="dialog"
            aria-label="Is your organization already here?"
            className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowDupe(false)}
          >
            <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(3px)' }} />
            <motion.div
              className="relative w-full max-w-md rounded-t-[28px] p-5 sm:rounded-[28px]"
              style={{ background: isLight ? '#fff' : '#1A0E09', border: `1px solid ${t.cardBorder}` }}
              initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }}
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-lg font-extrabold" style={{ color: t.text }}>Is it one of these?</p>
              <p className="mt-1 text-sm" style={{ color: t.textSec }}>
                These are already on Payvexo. Joining one keeps everyone in the same place.
              </p>
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                {results.filter((r) => r.kind === 'organization').slice(0, 5).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => { trackFunnel('landing_dupe_joined'); openResult(r); }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left"
                    style={{ background: `${t.primary}10`, border: `1px solid ${t.primary}28`, color: t.text }}
                  >
                    <span className="min-w-0 truncate text-sm font-bold">{r.name}</span>
                    <span className="shrink-0 text-xs font-bold" style={{ color: t.primary }}>Open →</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => { setShowDupe(false); startSetup('dupe_skip'); }}
                className="mt-4 w-full rounded-xl py-3 text-sm font-semibold"
                style={{ color: t.textSec, border: `1px solid ${t.cardBorder}` }}
              >
                No, mine isn't listed. Create a new one
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
