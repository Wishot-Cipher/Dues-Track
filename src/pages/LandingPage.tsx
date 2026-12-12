/**
 * LandingPage - Payvexo public home page
 * Author: Wishot
 *
 * One job: help a visitor find their school. Everything else is a quiet
 * link or sits below the fold.
 *
 *  - Hero: headline, school search, quick-pick chips.
 *  - Quiet links: paste a class link, set up a class (class reps and finsecs).
 *  - Below: three student benefits, "How it works", a closing "Find my class" button (3 steps) and one line of trust.
 *
 * Search, results and the duplicate check live in components/landing/SchoolSearch.
 * Theme-aware through useTheme()/getDashboardTokens().
 */

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { APP_NAME } from '@/config/constants';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import SchoolSearch from '@/components/landing/SchoolSearch';
import PasteClassLink from '@/components/landing/PasteClassLink';
import HowItWorks from '@/components/landing/HowItWorks';
import TypedHeadline from '@/components/landing/TypedHeadline';
import StickyFindBar from '@/components/landing/StickyFindBar';
import ProductPreview from '@/components/landing/ProductPreview';
import { useTheme, getDashboardTokens } from '@/hooks/useTheme';
import { useSeo } from '@/hooks/useSeo';
import { trackFunnel } from '@/services/funnelTelemetry';

function Wordmark({ t, isLight, size }: { t: ReturnType<typeof getDashboardTokens>; isLight: boolean; size: 'md' | 'sm' }) {
  const box = size === 'md' ? 'h-10 w-10' : 'h-6 w-6';
  return (
    <span className="flex items-center gap-2.5">
      <span className={`${box} shrink-0 overflow-hidden rounded-xl`} style={size === 'md' ? { boxShadow: '0 4px 16px rgba(255,104,3,0.40)' } : undefined}>
        <img
          src="/pavexoLogo.jpeg"
          alt="Payvexo"
          className="h-full w-full object-cover"
          style={{ transform: 'scale(1.25)' /* crops the white border */ }}
        />
      </span>
      <span className={size === 'md' ? 'text-xl font-extrabold tracking-tight' : 'text-sm font-bold'}>
        <span style={{ color: t.primary }}>Pay</span>
        <span style={{ color: isLight ? '#C2A98E' : '#FAF0E6' }}>vexo</span>
      </span>
    </span>
  );
}

export default function LandingPage() {
  useSeo({ path: '/' });
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const t = getDashboardTokens(theme);
  // Small orange text needs a darker shade on cream to stay readable.
  const link = isLight ? '#C2410C' : t.primary;

  const [setupMode, setSetupMode] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => { trackFunnel('landing_view', {}, true); }, []);

  const startSetup = () => {
    setSetupMode(true);
    trackFunnel('landing_intent_setup');
    window.setTimeout(() => searchInputRef.current?.focus(), 50);
  };

  const focusSearch = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => searchInputRef.current?.focus({ preventScroll: true }), 450);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden" style={{ minHeight: '100dvh', background: t.bg }}>
      <style>{`
        @keyframes pvx-drift{0%,100%{transform:translate(0,0)}50%{transform:translate(-40px,30px)}}
        .pvx-drift{animation:pvx-drift 18s ease-in-out infinite}
        @media (prefers-reduced-motion: reduce){.pvx-drift{animation:none}}
      `}</style>
      {/* Soft ambient glows (drift slowly; no blur filters) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="pvx-drift absolute -right-40 -top-56 h-[640px] w-[640px] rounded-full"
          style={{ background: `radial-gradient(circle at 40% 40%, ${t.primary} 0%, transparent 68%)`, opacity: isLight ? 0.16 : 0.2 }}
        />
        <div
          className="absolute -left-52 top-[420px] h-[520px] w-[520px] rounded-full"
          style={{ background: `radial-gradient(circle, ${t.primary} 0%, transparent 70%)`, opacity: isLight ? 0.07 : 0.08 }}
        />
      </div>

      {/* Fine dot grid, faded toward the edges: texture without words */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[760px]"
        style={{
          backgroundImage: `radial-gradient(${isLight ? 'rgba(154,52,18,0.16)' : 'rgba(255,255,255,0.09)'} 1px, transparent 1.2px)`,
          backgroundSize: '22px 22px',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 60% at 50% 30%, #000 20%, transparent 75%)',
          maskImage: 'radial-gradient(ellipse 70% 60% at 50% 30%, #000 20%, transparent 75%)',
        }}
      />

      {/* Nav */}
      <nav className="relative z-20 mx-auto flex max-w-5xl items-center justify-between px-5 py-5 sm:px-8 sm:pt-7">
        <Wordmark t={t} isLight={isLight} size="md" />
        <div className="flex items-center gap-3">
          <Link to="/how-it-works" className="px-1 py-2.5 text-sm font-bold sm:text-[15px]" style={{ color: link }}>
            About us
          </Link>
          <ThemeSwitcher size={32} />
        </div>
      </nav>

      {/* Hero */}
      <StickyFindBar watchRef={searchWrapRef} onClick={focusSearch} isLight={isLight} />
      <main className="relative z-10">
        <div className="mx-auto flex max-w-5xl flex-col gap-10 px-5 pb-12 pt-8 sm:px-8 sm:pt-14 lg:flex-row lg:items-center lg:gap-14 lg:pt-16">
          <motion.div
            className="min-w-0 flex-1"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <TypedHeadline t={t} />

            <div ref={searchWrapRef} className="mt-6 max-w-[560px] sm:mt-8">
              <SchoolSearch t={t} isLight={isLight} setupMode={setupMode} inputRef={searchInputRef} />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-semibold leading-7" style={{ color: t.textSec }}>
              <PasteClassLink t={t} color={link} label="Paste a group link" />
              <span aria-hidden style={{ color: t.textTer }}>·</span>
              <button type="button" onClick={startSetup} className="font-bold underline-offset-2 hover:underline" style={{ color: link }}>
                Set up a group →
              </button>
            </div>
          </motion.div>

          <div className="hidden w-[340px] shrink-0 lg:block">
            <ProductPreview t={t} isLight={isLight} />
          </div>
        </div>

        {/* Phones: the product, cropped like a peek, so the page isn't just words */}
        <div
          className="relative mx-auto -mt-2 mb-8 h-[230px] max-w-[320px] overflow-hidden px-5 pt-5 lg:hidden"
          style={{ WebkitMaskImage: 'linear-gradient(#000 55%, transparent)', maskImage: 'linear-gradient(#000 55%, transparent)' }}
        >
          <ProductPreview t={t} isLight={isLight} />
        </div>

        <HowItWorks t={t} isLight={isLight} />
      </main>

      <footer className="relative z-10 px-5 py-6 sm:px-8" style={{ borderTop: `1px solid ${t.cardBorder}` }}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 text-[13px]" style={{ color: t.textTer }}>
          <span className="flex items-center gap-3">
            <Wordmark t={t} isLight={isLight} size="sm" />
            <span>© {new Date().getFullYear()} {APP_NAME}</span>
          </span>
          <span className="flex gap-5">
            <Link to="/privacy" className="hover:underline">Privacy</Link>
            <Link to="/terms" className="hover:underline">Terms</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
