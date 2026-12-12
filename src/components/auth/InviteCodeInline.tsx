/**
 * InviteCodeInline — "New here?" options under the sign-in form.
 *
 * Two clear doors, no expanding form (the old inline field overlapped the
 * page on small screens):
 *   - "I have an invite code" → the dedicated code page (/:slug/join)
 *   - "Create an account"     → the sign-up form for this class (only when
 *                               the page was opened for a specific class)
 */

import { Link } from 'react-router-dom';
import { Ticket, UserPlus, ChevronRight } from 'lucide-react';

interface Tokens {
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  inputBg: string;
  borderFaint: string;
}

function Door({ to, icon, title, hint, color, tk }: {
  to: string; icon: React.ReactNode; title: string; hint: string; color: string; tk: Tokens;
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-2xl px-4 py-3.5 transition-opacity hover:opacity-80"
      style={{ background: tk.inputBg, border: `1px solid ${tk.borderFaint}` }}
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ background: `${color}1A`, color }}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold" style={{ color: tk.textPrimary }}>{title}</span>
        <span className="block text-xs" style={{ color: tk.textSecondary }}>{hint}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0" style={{ color: tk.textTertiary }} />
    </Link>
  );
}

export default function InviteCodeInline({
  orgSlug, color, tk, groupShortName,
}: { orgSlug: string; color: string; tk: Tokens; groupShortName?: string }) {
  return (
    <div className="mt-6">
      <div className="flex items-center gap-3" aria-hidden>
        <div className="h-px flex-1" style={{ background: tk.borderFaint }} />
        <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: tk.textTertiary }}>New here?</span>
        <div className="h-px flex-1" style={{ background: tk.borderFaint }} />
      </div>
      <div className="mt-4 space-y-2.5">
        <Door
          to={`/${orgSlug}/join`}
          icon={<Ticket className="h-5 w-5" />}
          title="I have an invite code"
          hint="Your class rep or admin shared one"
          color={color}
          tk={tk}
        />
        {groupShortName && (
          <Door
            to={`/${orgSlug}/g/${encodeURIComponent(groupShortName)}?signup=1`}
            icon={<UserPlus className="h-5 w-5" />}
            title="Create an account"
            hint="Join this class with your member ID"
            color={color}
            tk={tk}
          />
        )}
      </div>
    </div>
  );
}
