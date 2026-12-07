import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import type { ResultsContext } from '@/services/resultsService';
import { formatSemester } from '@/utils/resultsFormat';
import { useThemeTokens } from '@/hooks/useThemeTokens';

interface PeriodPickerProps {
  context: ResultsContext;
  selectedLevel: string;
  selectedSession: string;
  selectedSemester: number;
  onSelect: (period: { level: string; session: string; semester: number }) => void;
  onClose: () => void;
}

export default function PeriodPicker({
  context, selectedLevel, selectedSession, selectedSemester, onSelect, onClose,
}: PeriodPickerProps) {
  const tk = useThemeTokens();
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';
  const controlSurface = tk.isLight ? '#F6F1EA' : '#2A1B14';
  const accentSurface = tk.isLight ? '#FFF1E5' : '#44220F';
  const grouped = context.periods.reduce<Record<string, ResultsContext['periods']>>((result, period) => {
    (result[period.level] ??= []).push(period);
    return result;
  }, {});
  const levels = Object.keys(grouped).sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[110] flex items-end justify-center bg-black/55"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <motion.section
          role="dialog"
          aria-modal="true"
          aria-label="Choose a results period"
          data-no-swipe
          className="max-h-[85vh] w-full max-w-[640px] overflow-y-auto rounded-t-3xl px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-3"
          style={{ background: tk.bg, color: tk.text, border: `1px solid ${tk.cardBorder}` }}
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="mx-auto mb-4 h-1 w-10 rounded-full" style={{ background: tk.textTer }} />
          <header className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Results periods</p>
              <h2 className="mt-1 text-lg font-bold">Choose a level and session</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Close periods" className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: controlSurface }}>
              <X size={18} />
            </button>
          </header>
          {levels.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: tk.textSec }}>No results have been posted yet.</p>
          ) : levels.map((level) => (
            <div key={level} className="mb-5">
              <h3 className="mb-2 text-sm font-bold">{level}</h3>
              <div className="space-y-2">
                {grouped[level].map((period) => {
                  const selected = period.level === selectedLevel
                    && period.session_label === selectedSession
                    && period.semester === selectedSemester;
                  return (
                    <button
                      type="button"
                      key={`${period.level}-${period.session_label}-${period.semester}`}
                      onClick={() => onSelect({
                        level: period.level,
                        session: period.session_label,
                        semester: period.semester,
                      })}
                      className="flex min-h-12 w-full items-center justify-between rounded-2xl px-4 text-left"
                      style={{
                        background: selected ? accentSurface : surface,
                        border: `1px solid ${selected ? tk.primaryRing : tk.cardBorder}`,
                      }}
                    >
                      <span>
                        <span className="block text-sm font-semibold">{period.session_label} · {formatSemester(period.semester)}</span>
                        <span className="mt-0.5 block text-xs" style={{ color: tk.textSec }}>
                          {period.sheets} {period.sheets === 1 ? 'sheet' : 'sheets'}
                        </span>
                      </span>
                      {selected && <Check size={18} style={{ color: tk.primary }} />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </motion.section>
      </motion.div>
    </AnimatePresence>
  );
}
