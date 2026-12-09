import { useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useThemeTokens } from '@/hooks/useThemeTokens';

interface ResultsSheetActionsProps {
  canEdit?: boolean;
  canRemove?: boolean;
  canReport?: boolean;
  canArchive?: boolean;
  archived?: boolean;
  onEdit?: () => void;
  onRemove?: () => void;
  onReport?: () => void;
  onArchive?: () => void;
}

export default function ResultsSheetActions({
  canEdit = false,
  canRemove = false,
  canReport = false,
  canArchive = false,
  archived = false,
  onEdit,
  onRemove,
  onReport,
  onArchive,
}: ResultsSheetActionsProps) {
  const tk = useThemeTokens();
  const [open, setOpen] = useState(false);
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';
  if (!canEdit && !canRemove && !canReport && !canArchive) return null;

  const action = (label: string, handler?: () => void, danger = false) => (
    <button
      type="button"
      role="menuitem"
      key={label}
      onClick={(event) => {
        event.stopPropagation();
        setOpen(false);
        handler?.();
      }}
      className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-semibold"
      style={{ color: danger ? tk.danger : tk.text }}
    >
      {label}
    </button>
  );

  return (
    <div className="relative z-20 shrink-0">
      <button
        type="button"
        aria-label="More result actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        className="flex h-10 w-10 items-center justify-center rounded-full"
        style={{ color: tk.textSec, background: surface, border: `1px solid ${tk.cardBorder}` }}
      >
        <MoreHorizontal size={19} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-48 rounded-xl p-1 shadow-xl"
          style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}
        >
          {canEdit && action('Edit result', onEdit)}
          {canArchive && action(archived ? 'Restore from archive' : 'Archive result', onArchive)}
          {canRemove && action('Remove result', onRemove, true)}
          {canReport && action('Report result', onReport)}
        </div>
      )}
    </div>
  );
}
