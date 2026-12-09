import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import { useToast } from '@/hooks/useToast';
import { resultsService, type ResultReportCategory, type ResultSheet } from '@/services/resultsService';
import { resultsErrorMessage } from '@/utils/resultsErrors';
import ProfessionalDropdown from '@/components/ui/ProfessionalDropdown';

interface ResultsReportDialogProps {
  sheet: ResultSheet;
  onClose: () => void;
}

export default function ResultsReportDialog({ sheet, onClose }: ResultsReportDialogProps) {
  const tk = useThemeTokens();
  const toast = useToast();
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';
  const fieldSurface = tk.isLight ? '#FFFFFF' : '#261811';
  const controlSurface = tk.isLight ? '#F6F1EA' : '#2A1B14';
  const [category, setCategory] = useState<ResultReportCategory>('incorrect_results');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await resultsService.report({ sheetId: sheet.id, category, details: details.trim() });
      toast.success(category === 'incorrect_results'
        ? 'Your report was sent to the class rep.'
        : 'Your report was sent to the organization admins.');
      onClose();
    } catch (submitError) {
      setError(resultsErrorMessage(submitError, 'Could not send this report.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 p-4 pb-24 sm:items-center sm:pb-4"
      onClick={() => { if (!busy) onClose(); }}
    >
      <form
        onSubmit={(event) => void submit(event)}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-[520px] rounded-2xl p-5 shadow-2xl"
        style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold" style={{ color: tk.text }}>Report this result</h2>
            <p className="mt-1 text-sm" style={{ color: tk.textSec }}>{sheet.title}</p>
          </div>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Close report form" className="flex h-9 w-9 items-center justify-center rounded-full" style={{ color: tk.textSec, background: controlSurface }}>
            <X size={18} />
          </button>
        </div>

        <p className="mb-1.5 block text-xs font-semibold" style={{ color: tk.textSec }}>
          What is the issue?
        </p>
        <div className="mb-4">
          <ProfessionalDropdown
            value={category}
            onChange={(next) => setCategory(String(next) as ResultReportCategory)}
            options={[
              { value: 'incorrect_results', label: 'Incorrect or missing grades', description: 'Sent to your class rep' },
              { value: 'inappropriate_content', label: 'Inappropriate content', description: 'Sent to organization admins' },
            ]}
            placeholder="What is the issue?"
          />
        </div>

        <label className="mb-1.5 block text-xs font-semibold" style={{ color: tk.textSec }} htmlFor="results-report-details">
          Details <span className="font-normal">(optional)</span>
        </label>
        <textarea
          id="results-report-details"
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          maxLength={1000}
          rows={4}
          placeholder="Describe what needs to be checked."
          className="w-full resize-y rounded-xl p-3 text-sm"
          style={{ background: fieldSurface, color: tk.text, border: `1px solid ${tk.inputBorder}` }}
        />
        {error && <p role="alert" className="mt-3 text-sm font-medium" style={{ color: tk.danger }}>{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl font-bold disabled:opacity-60"
          style={{ background: tk.gradOrange, color: '#0F0703' }}
        >
          {busy ? <><Loader2 size={17} className="animate-spin" /> Sending…</> : 'Send report'}
        </button>
      </form>
    </div>
  );
}
