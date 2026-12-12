/**
 * InviteCodeInline — "I have an invite code", right under the sign-in form.
 *
 * New members used to leave the sign-in page to reach a separate "enter code"
 * page. Now the code is entered here; a valid code jumps straight to the
 * sign-up form (the join page skips its own code step when ?code= is present).
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Ticket, ArrowRight, CheckCircle2 } from 'lucide-react';
import { organizationService } from '@/services/organizationService';

interface Tokens {
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  inputBg: string;
  borderFaint: string;
}

export default function InviteCodeInline({
  orgSlug, color, tk,
}: { orgSlug: string; color: string; tk: Tokens }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [okName, setOkName] = useState('');

  const clean = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

  const submit = async () => {
    if (code.length < 4) { setError('Enter the code you were given (at least 4 characters).'); return; }
    setBusy(true);
    setError('');
    try {
      const raw = (await organizationService.validateInvite(code)) as unknown as
        { organization?: { slug?: string; name?: string; short_name?: string } } | null;
      if (!raw) { setError('This code is invalid, expired or already used up.'); return; }
      if (raw.organization?.slug && raw.organization.slug !== orgSlug) {
        setError(`This code belongs to ${raw.organization.short_name || raw.organization.name || 'another organization'}.`);
        return;
      }
      setOkName(raw.organization?.name || 'your organization');
      window.setTimeout(() => navigate(`/${orgSlug}/join?code=${encodeURIComponent(code)}`), 600);
    } catch {
      setError('Could not check the code. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3" aria-hidden>
        <div className="h-px flex-1" style={{ background: tk.borderFaint }} />
        <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: tk.textTertiary }}>New here?</span>
        <div className="h-px flex-1" style={{ background: tk.borderFaint }} />
      </div>

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold transition-opacity hover:opacity-80"
          style={{ background: tk.inputBg, border: `1px solid ${tk.borderFaint}`, color: tk.textPrimary }}
        >
          <Ticket className="h-4 w-4" style={{ color }} />
          I have an invite code
        </button>
      ) : (
        <AnimatePresence>
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="mt-4 overflow-hidden"
            onSubmit={(e) => { e.preventDefault(); void submit(); }}
          >
            <label htmlFor="pvx-invite-code" className="mb-2 block text-xs font-semibold" style={{ color: tk.textSecondary }}>
              Invite code
            </label>
            <div className="flex items-center gap-2">
              <input
                id="pvx-invite-code"
                autoFocus
                value={code}
                onChange={(e) => { setCode(clean(e.target.value)); setError(''); }}
                onPaste={(e) => { e.preventDefault(); setCode(clean(e.clipboardData.getData('text'))); setError(''); }}
                placeholder="e.g. K7M2QX9A"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={busy || !!okName}
                className="min-w-0 flex-1 rounded-2xl px-4 py-3.5 font-mono text-base font-bold tracking-[0.18em] outline-none"
                style={{ background: tk.inputBg, border: `1px solid ${error ? '#EF4444' : tk.borderFaint}`, color: tk.textPrimary, caretColor: color }}
              />
              <button
                type="submit"
                disabled={busy || !!okName || code.length < 4}
                className="flex h-[50px] shrink-0 items-center gap-1.5 rounded-2xl px-5 text-sm font-bold text-white disabled:opacity-50"
                style={{ background: color }}
              >
                {busy ? 'Checking…' : <>Continue <ArrowRight className="h-4 w-4" /></>}
              </button>
            </div>
            {error && <p role="alert" className="mt-2 text-xs font-medium" style={{ color: '#EF4444' }}>{error}</p>}
            {okName && (
              <p role="status" className="mt-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: '#0B7A45' }}>
                <CheckCircle2 className="h-4 w-4" /> Code accepted for {okName}. Taking you to sign up…
              </p>
            )}
          </motion.form>
        </AnimatePresence>
      )}
    </div>
  );
}
