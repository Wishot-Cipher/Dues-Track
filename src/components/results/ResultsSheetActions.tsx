import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Archive, ArchiveRestore, Flag, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react';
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
  title?: string;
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
  title,
}: ResultsSheetActionsProps) {
  const tk = useThemeTokens();
  const [open, setOpen] = useState(false);
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!canEdit && !canRemove && !canReport && !canArchive) return null;

  const action = (label: string, hint: string, icon: ReactNode, handler?: () => void, danger = false) => (
    <button
      type="button"
      role="menuitem"
      key={label}
      onClick={(event) => {
        event.stopPropagation();
        setOpen(false);
        handler?.();
      }}
      className="flex w-full items-center gap-3.5 rounded-2xl px-3 py-3 text-left transition-colors active:bg-black/10"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{
          color: danger ? tk.danger : tk.primary,
          background: danger ? 'rgba(239,68,68,.12)' : tk.isLight ? '#FFF1E5' : '#44220F',
        }}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-bold" style={{ color: danger ? tk.danger : tk.text }}>{label}</span>
        <span className="block text-xs" style={{ color: tk.textSec }}>{hint}</span>
      </span>
    </button>
  );

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-label="More result actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        className="flex h-10 w-10 items-center justify-center rounded-full"
        style={{ color: tk.textSec, background: surface, border: `1px solid ${tk.cardBorder}` }}
      >
        <MoreHorizontal size={19} />
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[1000] flex items-end justify-center sm:items-center" onClick={(event) => { event.stopPropagation(); setOpen(false); }}>
          <div aria-hidden="true" className="absolute inset-0" style={{ background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(3px)' }} />
          <div
            role="menu"
            aria-label="Result actions"
            onClick={(event) => event.stopPropagation()}
            className="relative w-full max-w-md rounded-t-[28px] p-3 pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px]"
            style={{ background: surface, border: `1px solid ${tk.cardBorder}`, animation: 'resultsSheetUp .2s ease-out' }}
          >
            <style>{'@keyframes resultsSheetUp{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}'}</style>
            <div className="flex items-center justify-between gap-3 px-3 pb-2 pt-1">
              <p className="min-w-0 truncate text-sm font-extrabold" style={{ color: tk.text }}>{title || 'Result actions'}</p>
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ color: tk.textSec, background: tk.divider }}>
                <X size={16} />
              </button>
            </div>
            {canEdit && action('Edit result', 'Change the title, level or semester', <Pencil size={18} />, onEdit)}
            {canArchive && action(archived ? 'Restore from archive' : 'Archive result', archived ? 'Show it in the active list again' : 'Hide it from the list, nothing is deleted', archived ? <ArchiveRestore size={18} /> : <Archive size={18} />, onArchive)}
            {canReport && action('Report result', 'Tell the class rep or admins about a problem', <Flag size={18} />, onReport)}
            {canRemove && action('Remove result', 'Delete this sheet permanently', <Trash2 size={18} />, onRemove, true)}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
