/**
 * SchoolSearch — the one job of the home page: find your school or organization.
 *
 * Owns the search box, the quick-pick chips, the results dropdown and the
 * "is it already here?" dialog shown before someone sets up a duplicate.
 * Setup mode (class reps and finsecs) reuses the same search so nobody
 * creates a school that already exists.
 */

import { useState, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Building2, Church, GraduationCap, Users, Globe, ChevronRight, Plus, ArrowRight,
} from 'lucide-react';
import { organizationService } from '@/services/organizationService';
import type { SearchResult } from '@/types/multiTenant';
import TrustBadge from '@/components/trust/TrustBadge';
import { type DashboardTokens } from '@/hooks/useTheme';
import { trackFunnel } from '@/services/funnelTelemetry';

/* Quick-pick schools so most visitors never have to type */
const QUICK_SCHOOLS = ['UNN', 'UNILAG', 'UI', 'OAU', 'ABU'];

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

  const runSearch = async (value: string) => {
    setQuery(value);
    setTooShort(false);
    if (value.length < 2) { setResults([]); setHasSearched(false); return; }
    setSearching(true);
    setHasSearched(true);
    try {
      const found = await organizationService.searchUnified(value, { countryCode: 'NG' });
      setResults(found);
      trackFunnel(found.length ? 'landing_search_run' : 'landing_search_none', { results: found.length, length: value.length });
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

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

  const surface = isLight
    ? {
      background: '#FFFFFF',
      border: `1.5px solid ${focused ? t.primary : 'rgba(255,104,3,0.45)'}`,
      boxShadow: focused ? '0 0 0 4px rgba(255,104,3,0.16), 0 18px 44px -16px rgba(255,104,3,0.45)' : '0 0 0 3px rgba(255,104,3,0.10), 0 18px 40px -18px rgba(217,83,10,0.45)',
    }
    : {
      background: 'rgba(26,14,9,0.88)',
      border: `1px solid ${focused ? t.primary + '70' : t.cardBorder}`,
      boxShadow: focused ? '0 0 0 4px rgba(255,104,3,0.20), 0 18px 44px -16px rgba(255,104,3,0.5)' : '0 0 0 3px rgba(255,104,3,0.10), 0 14px 34px -18px rgba(0,0,0,0.65)',
    };

  const dropdown = isLight
    ? { background: 'rgba(255,255,255,0.98)', border: '1px solid rgba(15,7,3,0.09)', boxShadow: '0 16px 48px rgba(15,7,3,0.14)' }
    : { background: 'rgba(18,8,4,0.97)', border: `1px solid ${t.cardBorder}`, boxShadow: '0 16px 48px rgba(0,0,0,0.5)' };

  return (
    <div className="relative w-full">
      <style>{`.pvx-search-input::placeholder{color:${t.textTer};opacity:1}`}</style>

      <p className="mb-2.5 flex items-center gap-2 text-sm font-bold" style={{ color: isLight ? '#9A3412' : t.primary }}>
        <GraduationCap className="h-[18px] w-[18px]" aria-hidden />
        Student? Start here
      </p>

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim().length < 2) { setTooShort(true); inputRef.current?.focus(); return; }
          runSearch(query.trim());
          // Put the keyboard away so the results are visible on phones.
          inputRef.current?.blur();
        }}
        className="flex items-center gap-1 rounded-[22px] p-2 pl-4 transition-shadow"
        style={surface}
      >
        <Search className="w-5 h-5 shrink-0" style={{ color: focused ? t.primary : t.textTer }} aria-hidden />
        <label htmlFor="pvx-school-search" className="sr-only">Search your school or organization</label>
        <input
          id="pvx-school-search"
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="Your school or org"
          value={query}
          onChange={(e) => runSearch(e.target.value)}
          onFocus={() => { setFocused(true); trackFunnel('landing_search_focus', {}, true); }}
          onBlur={() => setFocused(false)}
          className="pvx-search-input min-w-0 flex-1 bg-transparent px-2 py-4 text-base font-medium outline-none sm:text-lg"
          style={{ color: t.text, caretColor: t.primary }}
        />
        <button
          type="submit"
          disabled={searching}
          className="h-[52px] shrink-0 rounded-2xl px-5 text-[15px] font-extrabold text-white disabled:opacity-70 sm:px-8 sm:text-base"
          style={{ background: '#C84A06' }}
        >
          {searching ? 'Searching…' : 'Search'}
        </button>
      </form>

      {tooShort && (
        <p role="status" className="mt-2 text-xs font-semibold" style={{ color: t.primary }}>
          Type at least 2 letters of its name, then tap Search.
        </p>
      )}

      {!hasSearched && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: t.textTer }}>Popular</span>
          {QUICK_SCHOOLS.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => { trackFunnel('landing_chip_click'); runSearch(name); inputRef.current?.focus(); }}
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
