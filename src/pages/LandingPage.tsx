/**
 * LandingPage - Payvexo public landing page
 * Author: Wishot
 *
 * Theme changelog:
 *  - Full light / dark / system theme awareness via useTheme()
 *    and getDashboardTokens(). Every hardcoded dark `tk.*` token is
 *    replaced with the resolved `t.*` from the token map.
 *  - ThemeToggle added to the navbar (right side).
 *  - Ambient glows, search box, stats strip, feature cards, and
 *    footer all adapt cleanly to both modes.
 *  - FloatingNodes, TiltCard, SearchResultItem, CyclingWord all
 *    receive/read the resolved token set.
 *  - No logic, copy, or routing changed.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useTransform,
  useSpring,
} from 'framer-motion';
import {
  Search, Building2, Church, GraduationCap, Users, ArrowRight,
  Shield, Zap, Globe, ChevronRight, Plus, CheckCircle,
  Sparkles, Lock, Rocket, Layers,
} from 'lucide-react';
import { APP_NAME } from '@/config/constants';
import { organizationService } from '@/services/organizationService';
import type { SearchResult } from '@/types/multiTenant';
import TrustBadge from '@/components/trust/TrustBadge';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import { useTheme, getDashboardTokens, type DashboardTokens } from '@/hooks/useTheme';
import { useSeo } from '@/hooks/useSeo';
import { trackFunnel } from '@/services/funnelTelemetry';

/* Quick-pick schools so most visitors never have to type */
const QUICK_SCHOOLS = ['UNN', 'UNILAG', 'UI', 'OAU', 'ABU', 'UNIBEN'];
const PLACEHOLDER_EXAMPLES = ['UNN', 'University of Lagos', 'Mechanical Engineering 200L', 'Your church or club name'];

/* ── Org type icons ───────────────────────────────────────────────────────── */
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

/* ── Floating activity nodes ──────────────────────────────────────────────── */
interface FloatNode {
  id: number; x: number; size: number; delay: number; duration: number; icon: string;
}

function FloatingNodes({ isLight }: { isLight: boolean }) {
  const nodes: FloatNode[] = Array.from({ length: 14 }, (_, i) => ({
    id: i,
    x: 5 + Math.random() * 90,
    size: 28 + Math.random() * 22,
    delay: Math.random() * 8,
    duration: 12 + Math.random() * 10,
    icon: ['₦', '✓', '💳', '📊', '₦', '✓', '🏦'][i % 7],
  }));

  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none">
      {nodes.map(n => (
        <motion.div
          key={n.id}
          className="absolute flex items-center justify-center rounded-xl text-sm font-bold select-none"
          style={{
            left: `${n.x}%`,
            bottom: '-60px',
            width: n.size,
            height: n.size,
            background: isLight ? 'rgba(255,104,3,0.06)' : 'rgba(255,104,3,0.07)',
            border: `1px solid ${isLight ? 'rgba(255,104,3,0.10)' : 'rgba(255,104,3,0.12)'}`,
            color: isLight ? 'rgba(255,104,3,0.40)' : 'rgba(255,104,3,0.50)',
            backdropFilter: 'blur(2px)',
          }}
          initial={{ y: 0, opacity: 0 }}
          animate={{
            y: [0, -(Math.random() * 300 + 500)],
            opacity: [0, 0.7, 0.7, 0],
            rotate: [0, Math.random() * 20 - 10],
          }}
          transition={{ duration: n.duration, delay: n.delay, repeat: Infinity, ease: 'linear' }}
        >
          {n.icon}
        </motion.div>
      ))}
    </div>
  );
}


/* ── 3-D Tilt Feature Card ────────────────────────────────────────────────── */
function TiltCard({
  icon, title, desc, color, delay, t, isLight,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  color: string;
  delay: number;
  t: DashboardTokens;
  isLight: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useTransform(y, [-0.5, 0.5], ['8deg', '-8deg']);
  const rotateY = useTransform(x, [-0.5, 0.5], ['-8deg', '8deg']);
  const sc = { stiffness: 300, damping: 30 };
  const sRotateX = useSpring(rotateX, sc);
  const sRotateY = useSpring(rotateY, sc);

  const onMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    x.set((e.clientX - rect.left) / rect.width - 0.5);
    y.set((e.clientY - rect.top) / rect.height - 0.5);
  }, [x, y]);

  return (
    <motion.div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={() => { x.set(0); y.set(0); }}
      style={{
        perspective: 800,
        rotateX: sRotateX,
        rotateY: sRotateY,
        transformStyle: 'preserve-3d',
      }}
      className="relative p-6 rounded-2xl cursor-default"
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Card surface */}
      <div
        className="absolute inset-0 rounded-2xl"
        style={{
          background: t.card,
          border: `1px solid ${t.cardBorder}`,
          boxShadow: isLight ? '0 4px 24px -8px rgba(15,7,3,0.10)' : 'none',
        }}
      />
      {/* Top colour accent */}
      <div
        className="absolute top-0 left-0 right-0 h-0.5 rounded-t-2xl"
        style={{ background: color }}
      />
      {/* Hover glow */}
      <motion.div
        className="absolute inset-0 rounded-2xl opacity-0 transition-opacity"
        style={{ background: `radial-gradient(circle at 50% 0%, ${color}18, transparent 60%)` }}
        whileHover={{ opacity: 1 }}
      />

      <div
        className="relative text-center space-y-3"
        style={{ transform: 'translateZ(20px)' }}
      >
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center mx-auto"
          style={{ background: `${color}18`, color }}
        >
          {icon}
        </div>
        <h3 className="font-bold text-base" style={{ color: t.text }}>{title}</h3>
        <p className="text-sm leading-6" style={{ color: t.textSec }}>{desc}</p>
      </div>
    </motion.div>
  );
}

/* ── Search result item ───────────────────────────────────────────────────── */
function SearchResultItem({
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
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.06, duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      onClick={onClick}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      className="w-full flex items-center gap-4 px-5 py-3.5 transition-colors text-left"
      style={{
        background: hovered
          ? (isSeed ? 'rgba(156,163,175,0.06)' : `${t.primary}09`)
          : 'transparent',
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
          <p className="font-semibold text-sm truncate flex-1" style={{ color: t.text }}>
            {result.name}
          </p>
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

      <motion.div animate={{ x: hovered ? 3 : 0 }} transition={{ duration: 0.18 }}>
        <ChevronRight className="w-4 h-4" style={{ color: hovered ? t.primary : t.textTer }} />
      </motion.div>
    </motion.button>
  );
}

/* ═══════════════════════════════════════════════════════════
   Main component
═══════════════════════════════════════════════════════════ */
export default function LandingPage() {
  useSeo({ path: '/' });
  /* ── Theme ── */
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const t = getDashboardTokens(theme);

  /* ── State ── */
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [tooShort, setTooShort] = useState(false);
  const [slugInput, setSlugInput] = useState('');
  const [slugValid, setSlugValid] = useState<boolean | null>(null);
  const [intent, setIntent] = useState<'member' | 'setup'>('member');
  const [showDupe, setShowDupe] = useState(false);
  const [exampleIndex, setExampleIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => { trackFunnel('landing_view', {}, true); }, []);
  useEffect(() => {
    const id = window.setInterval(() => setExampleIndex((i) => (i + 1) % PLACEHOLDER_EXAMPLES.length), 2600);
    return () => window.clearInterval(id);
  }, []);

  /* ── Search ── */
  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    setTooShort(false);
    if (query.length < 2) { setSearchResults([]); setHasSearched(false); return; }
    setSearching(true);
    setHasSearched(true);
    try {
      const results = await organizationService.searchUnified(query, { countryCode: 'NG' });
      setSearchResults(results);
      trackFunnel(results.length ? 'landing_search_run' : 'landing_search_none', { results: results.length, length: query.length });
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleResultClick = (r: SearchResult) => {
    trackFunnel('landing_result_click', { kind: r.kind });
    if (r.kind === 'organization' && r.slug) navigate(`/${r.slug}/overview`);
    else if (r.kind === 'seed') navigate(`/bring-school?seed=${r.id}`);
  };

  const goSetup = (source: string) => {
    trackFunnel('landing_create_click', { source });
    navigate('/bring-school');
  };

  const handleSlugChange = (val: string) => {
    const clean = val.toLowerCase().replace(/[^a-z0-9-]/g, '');
    setSlugInput(clean);
    if (!clean.length) { setSlugValid(null); return; }
    setSlugValid(clean.length >= 2);
  };

  const handleSlugSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (slugInput && slugValid) navigate(`/${slugInput}/overview`);
  };

  /* ── Derived search-box styles (theme-aware) ── */
  const searchSurface = isLight
    ? {
      background: 'rgba(255, 255, 255, 0.90)',
      border: `1px solid ${searchFocused ? t.primary + '70' : 'rgba(15,7,3,0.12)'}`,
      boxShadow: searchFocused
        ? `0 8px 40px rgba(255,104,3,0.16)`
        : '0 4px 20px rgba(15,7,3,0.08)',
    }
    : {
      background: 'rgba(26,14,9,0.85)',
      border: `1px solid ${searchFocused ? t.primary + '60' : t.cardBorder}`,
      boxShadow: searchFocused
        ? `0 8px 40px rgba(255,104,3,0.20)`
        : '0 4px 20px rgba(0,0,0,0.30)',
    };

  const dropdownSurface = isLight
    ? {
      background: 'rgba(255,255,255,0.98)',
      border: `1px solid rgba(15,7,3,0.09)`,
      boxShadow: '0 16px 48px rgba(15,7,3,0.14)',
      backdropFilter: 'blur(16px)',
    }
    : {
      background: 'rgba(18,8,4,0.97)',
      border: `1px solid ${t.cardBorder}`,
      boxShadow: '0 16px 48px rgba(0,0,0,0.5)',
      backdropFilter: 'blur(16px)',
    };

  /* ═══════════════════════════════════════════════════════════
     RENDER
  ═══════════════════════════════════════════════════════════ */
  return (
    <div
      className="min-h-screen relative overflow-x-hidden"
      style={{ minHeight: '100dvh', background: t.bg }}
    >

      {/*
        Placeholder colour is a CSS pseudo-element — it cannot be set via
        React's inline `style` prop (TS error 2353). We inject a scoped
        <style> block driven by `t.textTer` which updates on every theme
        change. `.pvx-search-input` and `.pvx-slug-input` target only our
        two inputs — zero global leakage.
      */}
      <style>{`
        .pvx-search-input::placeholder,
        .pvx-slug-input::placeholder { color: ${t.textTer}; opacity: 1; }
      `}</style>

      {/* ── Ambient background glows ── */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        {/* Upper-right brand glow */}
        <div
          className="absolute rounded-full blur-[160px]"
          style={{
            width: 640,
            height: 640,
            background: `radial-gradient(circle, ${t.primary} 0%, transparent 70%)`,
            top: '-18%',
            right: '-12%',
            opacity: isLight ? 0.10 : 0.18,
          }}
        />
        {/* Lower-left accent glow */}
        <div
          className="absolute rounded-full blur-[130px]"
          style={{
            width: 420,
            height: 420,
            background: `radial-gradient(circle, ${t.mint} 0%, transparent 70%)`,
            bottom: '8%',
            left: '-10%',
            opacity: isLight ? 0.14 : 0.10,
          }}
        />
        {/* Light mode: warm cream wash overlay */}
        {isLight && (
          <div
            className="absolute inset-0"
            style={{ background: t.bgWash, opacity: 0.55 }}
          />
        )}
        {/* Diagonal grid lines */}
        <div
          className="absolute inset-0"
          style={{
            opacity: isLight ? 0.018 : 0.025,
            backgroundImage: `
              repeating-linear-gradient(
                -45deg,
                transparent,
                transparent 40px,
                ${isLight ? 'rgba(255,104,3,0.8)' : 'rgba(255,104,3,0.6)'} 40px,
                ${isLight ? 'rgba(255,104,3,0.8)' : 'rgba(255,104,3,0.6)'} 41px
              )
            `,
          }}
        />
      </div>

      {/* ── Floating nodes ── */}
      <FloatingNodes isLight={isLight} />

      {/* ═══════ NAVBAR ═══════ */}
      <motion.nav
        className="relative z-20 flex items-center justify-between px-5 sm:px-8 py-4 max-w-7xl mx-auto"
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        {/* Logo + name */}
        {/* Logo + name */}
        <div className="flex items-center gap-2.5">
          <motion.div
            className="w-10 h-10 rounded-xl overflow-hidden shrink-0"
            style={{ boxShadow: '0 4px 16px rgba(255,104,3,0.40)' }}
            whileHover={{ rotate: [0, -5, 5, 0], scale: 1.1 }}
            transition={{ duration: 0.4 }}
          >
            <img
              src="/pavexoLogo.jpeg"
              alt="Payvexo"
              className="w-full h-full object-cover"
              style={{
                objectPosition: 'center',
                transform: 'scale(1.25)',  // zoom in to crop the white border
              }}
            />
          </motion.div>
          <span className="text-xl font-extrabold tracking-tight">
            <span style={{ color: t.primary }}>Pay</span>
            <span style={{ color: isLight ? '#C2A98E' : '#FAF0E6', textShadow: isLight ? 'none' : '0 0 20px rgba(255,200,150,0.25)' }}>vexo</span>
          </span>
        </div>

        {/* Right: live pill + theme toggle */}
        <div className="flex items-center gap-2.5">
          {/* Live indicator */}
          <div
            className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold"
            style={{
              background: `${t.mint}14`,
              color: t.mint,
              border: `1px solid ${t.mint}28`,
            }}
          >
            <motion.span
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: t.mint }}
              animate={{ opacity: [1, 0.3, 1] }}
              transition={{ duration: 1.6, repeat: Infinity }}
            />
            Platform Live
          </div>

          {/* Theme toggle — always visible, even on the public landing */}
          <ThemeSwitcher size={32} />
        </div>
      </motion.nav>

      {/* ═══════ HERO ═══════ */}
      <main className="relative z-10 flex flex-col items-center px-4 pt-12 sm:pt-20 pb-16 max-w-5xl mx-auto">

        {/* Smart badge */}
        <motion.div
          className="mb-6 inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold"
          style={{
            background: `${t.primary}14`,
            color: t.primary,
            border: `1px solid ${t.primary}25`,
          }}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Smart Dues &amp; Payment Platform for Nigerian Organizations
        </motion.div>

        {/* Headline */}
        <motion.div
          className="text-center space-y-3 mb-4"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.1 }}
        >
          <h1
            className="text-[2.1rem] sm:text-5xl lg:text-6xl font-extrabold leading-[1.1] tracking-tight"
            style={{ color: t.text }}
          >
            Find your class.
            <br />
            <span style={{ color: t.primary }}>Pay your dues.</span>
          </h1>
        </motion.div>

        <motion.p
          className="text-base sm:text-lg max-w-xl text-center mb-8 leading-7"
          style={{ color: t.textSec }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
        >
          Search your school below, open your class, and pay in under a minute. Receipts and records are kept for you.
        </motion.p>

        {/* ── Who are you? ── */}
        <motion.div
          role="tablist"
          aria-label="What do you want to do?"
          className="w-full max-w-xl mb-5 grid grid-cols-2 gap-1.5 rounded-2xl p-1.5"
          style={{ background: isLight ? 'rgba(15,7,3,0.05)' : 'rgba(255,255,255,0.05)', border: `1px solid ${t.cardBorder}` }}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.32 }}
        >
          {([
            { id: 'member', title: "I'm a member", sub: 'Find my class and pay' },
            { id: 'setup', title: "I'm setting up", sub: 'Add my class or school' },
          ] as const).map((option) => {
            const active = intent === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setIntent(option.id);
                  trackFunnel(option.id === 'member' ? 'landing_intent_member' : 'landing_intent_setup');
                  if (option.id === 'member') window.setTimeout(() => searchInputRef.current?.focus(), 50);
                }}
                className="rounded-xl px-3 py-2.5 text-left transition-all"
                style={active
                  ? { background: t.gradOrange, color: '#fff', boxShadow: '0 6px 20px rgba(255,104,3,0.35)' }
                  : { background: 'transparent', color: t.textSec }}
              >
                <span className="block text-sm font-extrabold">{option.title}</span>
                <span className="block text-[11px] opacity-90">{option.sub}</span>
              </button>
            );
          })}
        </motion.div>

        {/* ── Search box ── */}
        <motion.div
          className="w-full max-w-xl mb-3 relative"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.35 }}
        >
          {/* Focus ring */}
          <motion.div
            className="absolute inset-0 rounded-2xl pointer-events-none"
            style={{ boxShadow: `0 0 0 3px ${t.primary}40` }}
            variants={{ idle: { opacity: 0, scale: 1 }, focused: { opacity: 1, scale: 1.02 } }}
            animate={searchFocused ? 'focused' : 'idle'}
            transition={{ duration: 0.25 }}
          />

          <label htmlFor="pvx-school-search" className="mb-2 block text-sm font-bold" style={{ color: t.text }}>
            {intent === 'member' ? 'Step 1 · Search your school, church or club' : 'First, check if your school is already here'}
          </label>
          <div className="relative">
            {/* Pulse glow on focus */}
            <AnimatePresence>
              {searchFocused && (
                <motion.div
                  className="absolute -inset-px rounded-2xl pointer-events-none"
                  style={{ boxShadow: `0 0 40px ${t.primary}30` }}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                />
              )}
            </AnimatePresence>

            {/* Input row. A real form so Enter and the button both work. */}
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (searchQuery.trim().length < 2) { setTooShort(true); searchInputRef.current?.focus(); return; }
                handleSearch(searchQuery.trim());
                // Put the keyboard away so the results are visible on phones.
                searchInputRef.current?.blur();
              }}
              className="relative flex items-center rounded-2xl overflow-hidden transition-all"
              style={searchSurface}
            >
              <motion.div
                animate={{ color: searchFocused ? t.primary : t.textTer }}
                className="pl-4 shrink-0"
              >
                <Search className="w-5 h-5" />
              </motion.div>
              <input
                id="pvx-school-search"
                ref={searchInputRef}
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                placeholder={`Try: ${PLACEHOLDER_EXAMPLES[exampleIndex]}`}
                value={searchQuery}
                onChange={e => handleSearch(e.target.value)}
                onFocus={() => { setSearchFocused(true); trackFunnel('landing_search_focus', {}, true); }}
                onBlur={() => setSearchFocused(false)}
                className="pvx-search-input min-w-0 flex-1 bg-transparent pl-3 pr-2 py-5 text-base sm:text-lg outline-none"
                style={{
                  color: t.text,
                  caretColor: t.primary,
                }}
              />
              <AnimatePresence>
                {searching && (
                  <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="pr-4"
                  >
                    <motion.div
                      className="w-4 h-4 border-2 rounded-full"
                      style={{ borderColor: `${t.primary}30`, borderTopColor: t.primary }}
                      animate={{ rotate: 360 }}
                      transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
              <button
                type="submit"
                disabled={searching}
                className="m-2 flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-sm font-bold text-white disabled:opacity-70 sm:px-5"
                style={{ background: t.gradOrange }}
              >
                {searching ? 'Searching…' : 'Search'}
              </button>
            </form>
            {tooShort && (
              <p role="status" className="mt-2 text-xs font-semibold" style={{ color: t.primary }}>
                Type at least 2 letters of your school's name, then tap Search.
              </p>
            )}

            {/* Quick picks: most people never need to type */}
            {!hasSearched && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold" style={{ color: t.textTer }}>Popular:</span>
                {QUICK_SCHOOLS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => { trackFunnel('landing_chip_click'); setSearchQuery(name); handleSearch(name); searchInputRef.current?.focus(); }}
                    className="rounded-full px-3.5 py-1.5 text-xs font-bold"
                    style={{ background: `${t.primary}12`, color: t.primary, border: `1px solid ${t.primary}30` }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}

            {/* Dropdown results */}
            <AnimatePresence>
              {hasSearched && (
                <motion.div
                  className="absolute top-full left-0 right-0 mt-2 rounded-2xl overflow-hidden z-30"
                  style={{ ...dropdownSurface, transformOrigin: 'top' }}
                  initial={{ opacity: 0, y: -8, scaleY: 0.95 }}
                  animate={{ opacity: 1, y: 0, scaleY: 1 }}
                  exit={{ opacity: 0, y: -8, scaleY: 0.95 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                >
                  {searching ? (
                    <div className="px-5 py-6 flex items-center gap-3" style={{ color: t.textTer }}>
                      <motion.div
                        className="w-4 h-4 border-2 rounded-full shrink-0"
                        style={{ borderColor: `${t.primary}30`, borderTopColor: t.primary }}
                        animate={{ rotate: 360 }}
                        transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                      />
                      Searching organizations…
                    </div>
                  ) : searchResults.length > 0 ? (
                    <>
                      <div
                        className="px-5 py-2.5 flex items-center justify-between"
                        style={{ borderBottom: `1px solid ${t.cardBorder}` }}
                      >
                        <span className="text-[10px] uppercase tracking-widest font-semibold" style={{ color: t.textTer }}>
                          {searchResults.length} result{searchResults.length !== 1 ? 's' : ''} found
                        </span>
                        {searchResults.some(r => r.kind === 'organization') && (
                          <span
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                            style={{ background: `${t.mint}14`, color: t.mint }}
                          >
                            Already on Payvexo
                          </span>
                        )}
                      </div>
                      <div>
                        {searchResults.map((r, i) => (
                          <SearchResultItem
                            key={`${r.kind}-${r.id}`}
                            result={r}
                            index={i}
                            onClick={() => handleResultClick(r)}
                            t={t}
                          />
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="px-5 py-6 text-center space-y-3">
                      <p className="text-sm font-semibold" style={{ color: t.text }}>
                        No results for "{searchQuery}"
                      </p>
                      <p className="text-xs leading-5" style={{ color: t.textSec }}>
                        We couldn't find an organization matching that. A few things to try:
                      </p>
                      <ul className="text-xs text-left space-y-1.5 px-2" style={{ color: t.textTer }}>
                        <li className="flex items-start gap-2">
                          <span style={{ color: t.primary }}>·</span>
                          Check the spelling of your school or organization name
                        </li>
                        <li className="flex items-start gap-2">
                          <span style={{ color: t.primary }}>·</span>
                          Search a shorter version — e.g. "UNN" instead of the full name
                        </li>
                      </ul>
                      <div
                        className="mt-1 pt-3 text-xs leading-5"
                        style={{ borderTop: `1px solid ${t.cardBorder}`, color: t.textTer }}
                      >
                        Still nothing? If you're a real member of an organization
                        that isn't listed yet, you can add it.
                      </div>
                      <motion.button
                        onClick={() => { trackFunnel('landing_create_click', { source: 'no_results' }); navigate(`/bring-school?name=${encodeURIComponent(searchQuery)}`); }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold"
                        style={{
                          color: t.primary,
                          background: `${t.primary}15`,
                          border: `1px solid ${t.primary}30`,
                        }}
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.97 }}
                      >
                        <Plus className="w-4 h-4" />
                        I can't find mine, add it →
                      </motion.button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        {intent === 'setup' && (
          <motion.div
            className="w-full max-w-xl rounded-2xl p-5 mb-6"
            style={{ background: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(26,14,9,0.9)', border: `1px solid ${t.cardBorder}` }}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="text-sm font-extrabold" style={{ color: t.text }}>Set up in about 2 minutes</p>
            <p className="mt-1 text-xs leading-5" style={{ color: t.textSec }}>
              Most Nigerian schools are already on Payvexo, so search for yours in the box above first. It saves you the setup, and your classmates may already be there.
            </p>
            <ol className="mt-3 space-y-2 text-sm" style={{ color: t.textSec }}>
              <li className="flex gap-3"><span className="font-extrabold" style={{ color: t.primary }}>1</span> Pick your school (or add it)</li>
              <li className="flex gap-3"><span className="font-extrabold" style={{ color: t.primary }}>2</span> Choose your faculty and department</li>
              <li className="flex gap-3"><span className="font-extrabold" style={{ color: t.primary }}>3</span> Share the class link with your group (a class nobody joins within 14 days is removed)</li>
            </ol>
            <button
              type="button"
              disabled={!hasSearched}
              onClick={() => {
                if (searchResults.some((r) => r.kind === 'organization')) { setShowDupe(true); trackFunnel('landing_dupe_shown'); return; }
                goSetup('intent_card');
              }}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl font-bold text-white disabled:cursor-not-allowed"
              style={hasSearched
                ? { background: t.gradOrange, boxShadow: '0 8px 28px rgba(255,104,3,0.35)' }
                : { background: isLight ? '#D9CFC7' : 'rgba(255,255,255,0.12)', color: isLight ? '#7A6B61' : '#9A8F88' }}
            >
              {hasSearched ? <>I couldn't find it, start setup <ArrowRight className="w-4 h-4" /></> : 'Search your school first'}
            </button>
            <p className="mt-3 text-center text-xs" style={{ color: t.textTer }}>
              Just a student?{' '}
              <button type="button" className="font-bold underline" style={{ color: t.primary }} onClick={() => setIntent('member')}>
                Find your class instead
              </button>
              . Your class rep usually sends a link, so you don't need to set anything up.
            </p>
          </motion.div>
        )}

        {/* ── Divider ── */}
        <motion.div
          className="flex items-center gap-4 w-full max-w-xl my-5"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
        >
          <div className="flex-1 h-px" style={{ background: t.cardBorder }} />
          <span className="text-xs font-medium" style={{ color: t.textTer }}>
            or paste your class link
          </span>
          <div className="flex-1 h-px" style={{ background: t.cardBorder }} />
        </motion.div>

        {/* ── Slug entry ── */}
        <motion.form
          className="w-full max-w-xl"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.55 }}
          onSubmit={handleSlugSubmit}
        >
          <div className="flex gap-2.5">
            <div
              className="flex-1 flex items-center rounded-xl overflow-hidden transition-all"
              style={{
                background: isLight ? 'rgba(255,255,255,0.90)' : 'rgba(26,14,9,0.90)',
                border: `1px solid ${slugInput.length > 0
                  ? slugValid
                    ? isLight ? 'rgba(0,194,119,0.55)' : 'rgba(48,255,172,0.40)'
                    : 'rgba(239,68,68,0.40)'
                  : t.cardBorder
                  }`,
                boxShadow: isLight ? '0 2px 12px rgba(15,7,3,0.06)' : 'none',
              }}
            >
              <span
                className="pl-3.5 text-sm font-medium shrink-0 select-none"
                style={{ color: t.textTer }}
              >
                payvexo.ng/
              </span>
              <input
                name="slug"
                type="text"
                placeholder="your-org-slug"
                value={slugInput}
                onChange={e => handleSlugChange(e.target.value)}
                className="pvx-slug-input flex-1 bg-transparent px-1.5 py-3 text-sm outline-none"
                style={{ color: t.text, caretColor: t.primary }}
              />
              <AnimatePresence>
                {slugInput.length > 0 && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.6 }}
                    className="pr-3"
                  >
                    {slugValid
                      ? <CheckCircle className="w-4 h-4" style={{ color: t.mint }} />
                      : <span className="w-4 h-4 flex items-center justify-center text-xs text-red-400">✗</span>
                    }
                  </motion.span>
                )}
              </AnimatePresence>
            </div>

            <motion.button
              type="submit"
              disabled={!slugValid}
              className="px-5 py-3 rounded-xl font-semibold text-sm text-white flex items-center gap-2 disabled:opacity-40"
              style={{ background: t.gradOrange }}
              whileHover={{ scale: slugValid ? 1.04 : 1 }}
              whileTap={{ scale: slugValid ? 0.97 : 1 }}
            >
              Go <ArrowRight className="w-4 h-4" />
            </motion.button>
          </div>

          {slugInput.length > 0 && !slugValid && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-1.5 text-xs pl-1"
              style={{ color: '#ef4444' }}
            >
              Slug must be at least 2 characters (letters, numbers, hyphens only)
            </motion.p>
          )}
        </motion.form>

        {/* ── Early-access banner ──────────────────────────────────────
            Replaces the old fabricated stats strip (12,400+ members,
            ₦3.8M+ collected, 420+ orgs — none of which existed). Day
            one, this is honest: we just launched, and instead of
            hiding that, we frame it as a reason to join now — direct
            founder access, input on the roadmap, founding-member
            status. No invented numbers anywhere in this section. */}
        <motion.div
          className="w-full max-w-xl mt-10 rounded-2xl p-5 relative overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${t.primary}10, ${t.card})`,
            border: `1px solid ${t.primaryRing ?? t.cardBorder}`,
          }}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.65 }}
        >
          <div className="flex items-start gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: `${t.primary}18`, color: t.primary }}
            >
              <Rocket className="w-4.5 h-4.5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold" style={{ color: t.text }}>
                We just launched — be one of our first organizations
              </p>
              <p className="text-xs mt-1 leading-5" style={{ color: t.textSec }}>
                Early organizations get direct access to the founder, a say in
                what we build next, and founding-member pricing for life.
              </p>
            </div>
          </div>
        </motion.div>

        {/* ── Mechanism trust strip ────────────────────────────────────
            What's verifiably true right now, instead of adoption
            numbers that don't exist yet. Each claim here is something
            the product actually does — not a vanity metric. */}
        <motion.div
          className="w-full max-w-xl mt-3 grid grid-cols-3 gap-3"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.72 }}
        >
          {[
            { icon: <Lock className="w-4 h-4" />, label: 'Paystack-secured payments', color: t.mint },
            { icon: <Shield className="w-4 h-4" />, label: 'Row-level access control', color: t.primary },
            { icon: <Layers className="w-4 h-4" />, label: 'Built for real org structure', color: t.primary },
          ].map(({ icon, label, color }) => (
            <div
              key={label}
              className="rounded-2xl p-4 text-center relative overflow-hidden"
              style={{
                background: t.card,
                border: `1px solid ${t.cardBorder}`,
                boxShadow: isLight ? '0 2px 16px rgba(15,7,3,0.06)' : 'none',
              }}
            >
              <div className="absolute top-0 left-0 right-0 h-0.5" style={{ background: color }} />
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center mx-auto mb-2"
                style={{ background: `${color}15`, color }}
              >
                {icon}
              </div>
              <p className="text-[11px] font-semibold leading-snug" style={{ color: t.text }}>{label}</p>
            </div>
          ))}
        </motion.div>

        {/* ── Feature cards (3-D tilt) ── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-16 w-full max-w-3xl">
          <TiltCard
            icon={<Shield className="w-6 h-6" />}
            title="Bank-grade Security"
            desc="Role-based access control, encrypted data, and audit logs on every transaction."
            color={t.primary}
            delay={0}
            t={t}
            isLight={isLight}
          />
          <TiltCard
            icon={<Zap className="w-6 h-6" />}
            title="Real-time Tracking"
            desc="Instant notifications, live payment status, and real-time analytics dashboards."
            color={t.mint}
            delay={0.1}
            t={t}
            isLight={isLight}
          />
          <TiltCard
            icon={<Globe className="w-6 h-6" />}
            title="Any Organization"
            desc="Universities, churches, clubs, cooperatives — one platform, every community."
            color={t.primary}
            delay={0.2}
            t={t}
            isLight={isLight}
          />
        </div>

        {/* ── CTA ── */}
        <motion.div
          className="mt-16 text-center space-y-4"
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
        >
          <p className="text-sm" style={{ color: t.textTer }}>
            Are you a class rep, exec or admin?
          </p>
          <motion.button
            onClick={() => {
              if (searchResults.some(r => r.kind === 'organization')) {
                setShowDupe(true);
                trackFunnel('landing_dupe_shown');
                return;
              }
              goSetup('bottom_cta');
            }}
            className="px-8 py-4 rounded-2xl text-white font-bold text-base relative overflow-hidden"
            style={{
              background: t.gradOrange,
              boxShadow: '0 10px 40px rgba(255,104,3,0.40)',
            }}
            whileHover={{ scale: 1.05, boxShadow: '0 14px 50px rgba(255,104,3,0.55)' }}
            whileTap={{ scale: 0.97 }}
          >
            <span className="relative flex items-center gap-2">
              Set up my class or school
              <ArrowRight className="w-5 h-5" />
            </span>
          </motion.button>
          <p className="text-xs" style={{ color: t.textTer }}>
            Free to start · takes about 2 minutes · students don't need to do this
          </p>
        </motion.div>

        {/* ── Inline duplicate check (replaces the browser popup) ── */}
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
                  {searchResults.filter((r) => r.kind === 'organization').slice(0, 5).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => { trackFunnel('landing_dupe_joined'); handleResultClick(r); }}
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
                  onClick={() => { setShowDupe(false); goSetup('dupe_skip'); }}
                  className="mt-4 w-full rounded-xl py-3 text-sm font-semibold"
                  style={{ color: t.textSec, border: `1px solid ${t.cardBorder}` }}
                >
                  No, mine isn't listed. Create a new one
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* ═══════ FOOTER ═══════ */}
      <footer
        className="relative z-10 py-8 px-6 text-center mt-4"
        style={{ borderTop: `1px solid ${t.cardBorder}` }}
      >
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="w-6 h-6 rounded-lg overflow-hidden shrink-0">
            <img
              src="/pavexoLogo.jpeg"
              alt="Payvexo"
              className="w-full h-full object-cover"
              style={{ transform: 'scale(1.25)' }}
            />
          </div>
          <span className="text-sm font-bold">
            <span style={{ color: t.primary }}>Pay</span>
            <span style={{ color: isLight ? '#C2A98E' : '#FAF0E6' }}>vexo</span>
          </span>
        </div>
        <p className="text-xs" style={{ color: t.textTer }}>
          © {new Date().getFullYear()} {APP_NAME}. Built in Nigeria, for Nigerian organizations.
        </p>
      </footer>

    </div>
  );
}