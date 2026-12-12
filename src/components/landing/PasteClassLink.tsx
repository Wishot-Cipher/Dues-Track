/**
 * PasteClassLink — "Have a class link? Paste it".
 * A rare path, so it stays a quiet text link until someone taps it.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { DashboardTokens } from '@/hooks/useTheme';

export default function PasteClassLink({ t, color, label = 'Paste it' }: { t: DashboardTokens; color: string; label?: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [slug, setSlug] = useState('');
  const valid = slug.length >= 2;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="font-bold underline-offset-2 hover:underline" style={{ color }}>
        {label}
      </button>
    );
  }

  return (
    <form
      className="mt-3 flex w-full max-w-sm items-center gap-2"
      onSubmit={(e) => { e.preventDefault(); if (valid) navigate(`/${slug}/overview`); }}
    >
      <div
        className="flex min-w-0 flex-1 items-center rounded-xl px-3"
        style={{ background: t.card, border: `1px solid ${t.cardBorder}` }}
      >
        <span className="shrink-0 text-sm" style={{ color: t.textTer }}>payvexo.ng/</span>
        <input
          autoFocus
          name="slug"
          aria-label="Class link name"
          placeholder="your-class"
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
          className="min-w-0 flex-1 bg-transparent px-1.5 py-3 text-sm outline-none"
          style={{ color: t.text, caretColor: t.primary }}
        />
      </div>
      <button
        type="submit"
        disabled={!valid}
        className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40"
        style={{ background: '#C84A06' }}
      >
        Go <ArrowRight className="h-4 w-4" />
      </button>
    </form>
  );
}
