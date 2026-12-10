/**
 * Shared "add a faculty / department" controls, used by OrgOverviewPage and FacultyDetailPage so both pages
 * look and behave the same.
 *
 *  - AddButton       the visible outlined "+ Add department" button in the page's context bar.
 *  - InviteButton    a small icon button that opens a popover with the invite link (the old dropdown's second job).
 *  - AddTile         a dashed "+ Add …" tile for the end of a list or grid.
 *  - NoMatchCard     what a search shows when nothing matches: "Did you mean …?" first, then an Add option.
 *
 * One verb ("Add") everywhere. `noun` is the organisation's own word for the thing (Faculty, Department, ...).
 */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Link2, Plus, SearchX } from 'lucide-react';
import CopyInviteLink from '@/components/ui/CopyInviteLink';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import type { SimilarName } from '@/data/academicCatalog';

const lower = (value: string) => value.toLowerCase();

// ── Add button ───────────────────────────────────────────────────────────────

export function AddButton({ noun, onClick }: { noun: string; onClick: () => void }) {
  const tk = useThemeTokens();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold"
      style={{ background: tk.primarySoft, color: tk.isLight ? '#B84400' : tk.primary, border: `1px solid ${tk.primaryRing}` }}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
    >
      <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
      Add {lower(noun)}
    </motion.button>
  );
}

// ── Invite icon + popover ────────────────────────────────────────────────────

export function InviteButton({ url, noun }: { url?: string; noun: string }) {
  const tk = useThemeTokens();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!url) return null;
  return (
    <div ref={ref} className="relative shrink-0">
      <motion.button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Invite someone to add a ${lower(noun)}`}
        aria-expanded={open}
        title="Invite a founder"
        className="flex h-9 w-9 items-center justify-center rounded-xl"
        style={{
          background: open ? tk.primarySoft : tk.card,
          color: open ? tk.primary : tk.textSec,
          border: `1px solid ${open ? tk.primaryRing : tk.cardBorder}`,
        }}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
      >
        <Link2 className="h-4 w-4" />
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl p-3.5"
            style={{
              background: tk.isLight ? '#FFFFFF' : '#1A100A',
              border: `1px solid ${tk.cardBorder}`,
              boxShadow: tk.isLight
                ? '0 20px 50px -12px rgba(15,7,3,0.22), 0 4px 14px -4px rgba(15,7,3,0.08)'
                : '0 20px 60px -12px rgba(0,0,0,0.6), 0 4px 14px -4px rgba(0,0,0,0.3)',
            }}
          >
            <p className="mb-1 text-[10px] font-bold uppercase tracking-widest" style={{ color: tk.textTer }}>
              Invite a founder
            </p>
            <p className="mb-2.5 text-[11px] leading-4" style={{ color: tk.textSec }}>
              Share this with whoever is setting up a new {lower(noun)}. Their exec role still goes through peer voting.
            </p>
            <CopyInviteLink
              url={url}
              label="Copy invite link"
              successText={`${noun} founder invite link copied`}
              hint=""
              t={tk}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Quiet footer link ────────────────────────────────────────────────────────
// Most visitors only browse. The few who set things up (class reps, finsecs) know what they are looking for,
// so this is a small line under the list, not a button competing with the content.

export function AddLink({ noun, onClick }: { noun: string; onClick: () => void }) {
  const tk = useThemeTokens();
  return (
    <p className="pt-4 text-center text-[11.5px]" style={{ color: tk.textTer }}>
      Not listed?{' '}
      <button
        type="button"
        onClick={onClick}
        className="font-semibold underline underline-offset-2"
        style={{ color: tk.primary }}
      >
        Add your {lower(noun)}
      </button>
    </p>
  );
}

// ── Dashed tile for the end of a list or grid ────────────────────────────────

export function AddTile({
  noun, query, onClick,
}: { noun: string; query?: string; onClick: () => void }) {
  const tk = useThemeTokens();
  const typed = (query || '').trim();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      className="flex min-h-[84px] w-full items-center gap-3.5 rounded-2xl p-4 text-left"
      style={{ background: 'transparent', border: `1.5px dashed ${tk.primaryRing}` }}
      whileHover={{ background: tk.primarySoft }}
      whileTap={{ scale: 0.985 }}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ background: tk.primarySoft, color: tk.primary, border: `1px solid ${tk.primaryRing}` }}
      >
        <Plus className="h-4 w-4" strokeWidth={2.6} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold" style={{ color: tk.text }}>
          {typed ? `Add "${typed}"` : `Add a ${lower(noun)}`}
        </span>
        <span className="mt-0.5 block text-[11px]" style={{ color: tk.textTer }}>
          Not listed? Add yours
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0" style={{ color: tk.textTer }} />
    </motion.button>
  );
}

// ── Nothing matched the search ───────────────────────────────────────────────

export function NoMatchCard({
  noun, nounPlural, query, similar, onOpenSimilar, onAdd, onClear,
}: {
  noun: string;
  nounPlural: string;
  query: string;
  similar: SimilarName[];
  onOpenSimilar: (name: string) => void;
  onAdd: () => void;
  onClear?: () => void;
}) {
  const tk = useThemeTokens();
  const exists = similar.some((item) => item.reason === 'same');
  const [forceAdd, setForceAdd] = useState(false);
  const showAdd = !exists || forceAdd;
  // A new search starts fresh: the "add it anyway" choice belongs to the previous query only.
  useEffect(() => { setForceAdd(false); }, [query]);

  return (
    <div className="mx-auto max-w-md space-y-4 px-5 py-10 text-center">
      <span
        className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
        style={{ background: tk.primarySoft, border: `1px solid ${tk.primaryRing}`, color: tk.primary }}
      >
        <SearchX className="h-6 w-6" />
      </span>
      <div>
        <h3 className="text-base font-bold" style={{ color: tk.text }}>
          {exists ? `That ${lower(noun)} is already here` : `No ${lower(nounPlural)} match "${query.trim()}"`}
        </h3>
        <p className="mt-1 text-xs leading-5" style={{ color: tk.textSec }}>
          {exists
            ? 'It may be spelled a little differently. Open it instead of adding a copy.'
            : similar.length > 0
              ? 'Did you mean one of these?'
              : `If yours isn't listed yet, you can add it.`}
        </p>
      </div>

      {similar.length > 0 && (
        <div className="space-y-2 text-left">
          {similar.map((item) => (
            <button
              key={item.name}
              type="button"
              onClick={() => onOpenSimilar(item.name)}
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-3"
              style={{ background: tk.input, border: `1px solid ${tk.inputBorder}` }}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold" style={{ color: tk.text }}>{item.name}</span>
                <span className="block text-[10.5px] uppercase tracking-wider" style={{ color: tk.textTer }}>
                  {item.reason === 'same' ? 'Same as what you typed' : item.reason === 'overlap' ? 'Covers the same ground' : 'Similar name'}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" style={{ color: tk.textTer }} />
            </button>
          ))}
        </div>
      )}

      {showAdd ? (
        <motion.button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold"
          style={{ background: tk.gradOrange, color: '#0F0703', boxShadow: '0 8px 24px -10px rgba(255,104,3,.7)' }}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
        >
          <Plus className="h-4 w-4" strokeWidth={2.6} />
          {query.trim().length >= 2 ? `Add "${query.trim()}" as a new ${lower(noun)}` : `Add a ${lower(noun)}`}
        </motion.button>
      ) : (
        <button
          type="button"
          onClick={() => setForceAdd(true)}
          className="text-xs font-semibold underline underline-offset-2"
          style={{ color: tk.primary }}
        >
          It's a different one, add it anyway
        </button>
      )}

      {onClear && (
        <div>
          <button type="button" onClick={onClear} className="text-xs font-medium" style={{ color: tk.textTer }}>
            Clear search
          </button>
        </div>
      )}
    </div>
  );
}
