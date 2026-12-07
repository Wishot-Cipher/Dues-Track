import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, FileText, RefreshCw, ShieldAlert } from 'lucide-react';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { useActiveRole } from '@/hooks/useActiveRole';
import { useAppNav } from '@/hooks/useAppNav';
import { useMultiTenantAuth } from '@/hooks/useMultiTenantAuth';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import { useToast } from '@/hooks/useToast';
import { resultsService, type ResultReport } from '@/services/resultsService';
import { resultsErrorMessage } from '@/utils/resultsErrors';
import { formatSemester } from '@/utils/resultsFormat';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ResultsReportsPage() {
  const tk = useThemeTokens();
  const toast = useToast();
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';
  const controlSurface = tk.isLight ? '#F6F1EA' : '#2A1B14';
  const accentSurface = tk.isLight ? '#FFF1E5' : '#44220F';
  const dangerSurface = tk.isLight ? '#FDEAEA' : '#3A1717';
  const { go } = useAppNav();
  const { user, organization, group } = useMultiTenantAuth();
  const { activeRole } = useActiveRole({
    orgId: organization?.id,
    memberId: user?.id,
    fallbackGroupId: group?.id,
  });
  const roleGroupId = activeRole?.kind === 'exec' ? activeRole.groupId || group?.id : group?.id;
  const queryGroupId = new URLSearchParams(window.location.search).get('group');
  const groupId = queryGroupId && UUID.test(queryGroupId) ? queryGroupId : roleGroupId;
  const [reports, setReports] = useState<ResultReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedRemoval, setSelectedRemoval] = useState<ResultReport | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!groupId) {
      setLoading(false);
      setError('Open this page from the class Results Vault or a report notification.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await resultsService.listReports(groupId);
      setReports(result.reports);
    } catch (loadError) {
      setError(resultsErrorMessage(loadError, 'Could not load reports for this class.'));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { void load(); }, [load]);

  const gradeReports = useMemo(
    () => reports.filter((report) => report.category === 'incorrect_results'),
    [reports],
  );
  const contentReports = useMemo(
    () => reports.filter((report) => report.category === 'inappropriate_content'),
    [reports],
  );

  const resolve = async (report: ResultReport, resolution: 'resolved' | 'dismissed') => {
    setBusy(true);
    try {
      await resultsService.resolveReport(report.id, resolution);
      toast.success(resolution === 'resolved' ? 'Report marked as resolved.' : 'Report dismissed.');
      await load();
    } catch (resolveError) {
      toast.error(resultsErrorMessage(resolveError, 'Could not update this report.'));
    } finally {
      setBusy(false);
    }
  };

  const removeReportedSheet = async () => {
    if (!selectedRemoval) return;
    setBusy(true);
    try {
      await resultsService.delete(selectedRemoval.sheet_id);
      try {
        await resultsService.resolveReport(selectedRemoval.id, 'resolved');
        toast.success('Reported result removed and report resolved.');
      } catch (resolveError) {
        toast.error(`Result removed, but the report is still open: ${resultsErrorMessage(resolveError, 'could not update the report.')}`);
      }
      setSelectedRemoval(null);
      await load();
    } catch (removeError) {
      toast.error(resultsErrorMessage(removeError, 'Could not remove the reported result.'));
    } finally {
      setBusy(false);
    }
  };

  const renderReport = (report: ResultReport) => (
    <article key={report.id} className="rounded-2xl p-4" style={{ background: surface, border: `1px solid ${tk.cardBorder}`, boxShadow: tk.shadow }}>
      <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ color: report.category === 'inappropriate_content' ? tk.danger : (tk.isLight ? '#9C3C00' : '#FFD2B4'), background: report.category === 'inappropriate_content' ? dangerSurface : accentSurface }}>
          {report.category === 'inappropriate_content' ? <ShieldAlert size={18} /> : <FileText size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold" style={{ color: tk.text }}>{report.sheet_title}</h3>
          <p className="mt-1 text-xs" style={{ color: tk.textSec }}>
            {report.level} · {formatSemester(report.semester)} semester · {report.session_label}
          </p>
          <p className="mt-2 text-xs font-semibold" style={{ color: report.category === 'inappropriate_content' ? tk.danger : tk.primary }}>
            {report.category === 'inappropriate_content' ? 'Organization content review' : 'Grade correction requested'}
            {report.reporter_name ? ` · from ${report.reporter_name}` : ''}
          </p>
          {report.details && <p className="mt-2 whitespace-pre-wrap text-sm" style={{ color: tk.textSec }}>{report.details}</p>}
          {report.sheet_removed && <p className="mt-2 text-xs font-semibold" style={{ color: tk.danger }}>This result has already been removed.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {report.category === 'incorrect_results' && !report.sheet_removed && (
              <button type="button" onClick={() => go(`/results/${report.sheet_id}`)} className="h-10 rounded-xl px-3 text-sm font-semibold" style={{ color: tk.isLight ? '#9C3C00' : '#FFD2B4', background: accentSurface }}>
                Open result
              </button>
            )}
            {report.category === 'inappropriate_content' && !report.sheet_removed && (
              <button type="button" onClick={() => setSelectedRemoval(report)} className="h-10 rounded-xl px-3 text-sm font-semibold" style={{ color: tk.danger, background: dangerSurface }}>
                Remove result
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => void resolve(report, 'resolved')} className="h-10 rounded-xl px-3 text-sm font-semibold disabled:opacity-50" style={{ color: tk.text, background: controlSurface }}>
              Mark resolved
            </button>
            <button type="button" disabled={busy} onClick={() => void resolve(report, 'dismissed')} className="h-10 rounded-xl px-3 text-sm font-semibold disabled:opacity-50" style={{ color: tk.textSec, background: controlSurface }}>
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </article>
  );

  return (
    <div className="mx-auto max-w-[640px] space-y-5 px-[18px] py-5">
      <header className="flex items-center gap-3">
        <button type="button" onClick={() => go('/results')} aria-label="Back to results" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: tk.text, background: surface, border: `1px solid ${tk.cardBorder}` }}>
          <ArrowLeft size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold" style={{ color: tk.text }}>Reported results</h1>
          <p className="text-sm" style={{ color: tk.textSec }}>Review grade issues and content flags.</p>
        </div>
        <button type="button" onClick={() => void load()} aria-label="Refresh reports" className="flex h-10 w-10 items-center justify-center rounded-full" style={{ color: tk.text, background: surface, border: `1px solid ${tk.cardBorder}` }}>
          <RefreshCw size={17} />
        </button>
      </header>

      {error && (
        <div className="rounded-xl p-4 text-sm" style={{ color: tk.danger, background: surface, border: `1px solid ${tk.cardBorder}` }}>
          <p>{error}</p>
          <button type="button" onClick={() => void load()} className="mt-3 flex h-10 items-center gap-2 font-semibold" style={{ color: tk.primary }}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      )}
      {loading && <p className="py-8 text-center text-sm" style={{ color: tk.textSec }}>Loading reports…</p>}
      {!loading && !error && reports.length === 0 && (
        <div className="rounded-2xl p-6 text-center" style={{ color: tk.textSec, background: surface, border: `1px solid ${tk.cardBorder}` }}>
          There are no open reports for this class.
        </div>
      )}
      {gradeReports.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-[.14em]" style={{ color: tk.textSec }}>Grade issues · {gradeReports.length}</h2>
          {gradeReports.map(renderReport)}
        </section>
      )}
      {contentReports.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-[.14em]" style={{ color: tk.textSec }}>Organization review · {contentReports.length}</h2>
          {contentReports.map(renderReport)}
        </section>
      )}

      <ConfirmDialog
        isOpen={Boolean(selectedRemoval)}
        onClose={() => { if (!busy) setSelectedRemoval(null); }}
        onConfirm={() => { void removeReportedSheet(); }}
        title="Remove reported result?"
        message="This immediately hides the sheet from the class. It can be recovered for 7 days."
        type="danger"
        confirmText="Remove result"
        busy={busy}
      />
    </div>
  );
}
