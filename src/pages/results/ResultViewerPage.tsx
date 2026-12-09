import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ArrowDownToLine, ChevronLeft, MoreHorizontal, Search, Share2, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import PdfPage from '@/components/results/PdfPage';
import ResultsEditDialog from '@/components/results/ResultsEditDialog';
import ResultsReportDialog from '@/components/results/ResultsReportDialog';
import ResultsSkeleton from '@/components/results/ResultsSkeleton';
import { useActiveRole } from '@/hooks/useActiveRole';
import { useAppNav } from '@/hooks/useAppNav';
import { useMultiTenantAuth } from '@/hooks/useMultiTenantAuth';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import { useToast } from '@/hooks/useToast';
import {
  ResultsError, resultsService, type ResultsContext, type ResultSheet,
} from '@/services/resultsService';
import { getPdfJs } from '@/utils/pdfjs';
import { downloadResultPdf, fetchResultPdf } from '@/utils/resultsFiles';
import { resultsErrorMessage } from '@/utils/resultsErrors';
import { formatResultBytes, formatSemester } from '@/utils/resultsFormat';

type ViewerStatus = 'loading' | 'ready' | 'removed' | 'denied' | 'error';

export default function ResultViewerPage() {
  const { sheetId = '' } = useParams<{ sheetId: string }>();
  const { go } = useAppNav();
  const tk = useThemeTokens();
  const toast = useToast();
  const { user, organization, group } = useMultiTenantAuth();
  const { activeRole } = useActiveRole({
    orgId: organization?.id,
    memberId: user?.id,
    fallbackGroupId: group?.id,
  });
  const groupId = activeRole?.kind === 'exec' ? activeRole.groupId || group?.id : group?.id;
  const [status, setStatus] = useState<ViewerStatus>('loading');
  const [loadErrorMessage, setLoadErrorMessage] = useState('');
  const [context, setContext] = useState<ResultsContext | null>(null);
  const [sheet, setSheet] = useState<ResultSheet | null>(null);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [watermarkReg, setWatermarkReg] = useState('');
  const [scale, setScale] = useState(1);
  const [activePage, setActivePage] = useState(1);
  const [tipDismissed, setTipDismissed] = useState(() => {
    try { return sessionStorage.getItem(`results-tip-${sheetId}`) === 'dismissed'; } catch { return false; }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(async () => {
    if (!groupId || !sheetId) {
      setStatus('denied');
      return;
    }
    setStatus('loading');
    setLoadErrorMessage('');
    let pdf: PDFDocumentProxy | null = null;
    try {
      const [nextContext, list] = await Promise.all([
        resultsService.context(groupId),
        resultsService.list(groupId, { archived: 'all' }), // archived sheets stay openable
      ]);
      const row = list.sheets.find((item) => item.id === sheetId) || null;
      const { bytes, signed } = await fetchResultPdf(sheetId, 'view');
      const pdfjs = await getPdfJs();
      pdf = await pdfjs.getDocument({ data: bytes, isEvalSupported: false }).promise;
      setContext(nextContext);
      setSheet(row || {
        id: sheetId,
        title: signed.title,
        course_code: null,
        level: signed.level,
        semester: signed.semester,
        session_label: signed.session,
        result_type: 'exam',
        size_bytes: bytes.byteLength,
        page_count: pdf.numPages,
        note: null,
        posted_at: '',
        uploaded_by_name: null,
        is_mine: false,
        archived_at: null,
      });
      setWatermarkReg(signed.watermark.reg || user?.member_id || '');
      setDocument(pdf);
      setStatus('ready');
    } catch (error) {
      if (pdf) await pdf.destroy();
      if (error instanceof ResultsError) {
        const message = error.message.toLowerCase();
        if (error.status === 404 || message.includes('not found')) setStatus('removed');
        else if (message.includes('only visible')) setStatus('denied');
        else {
          setLoadErrorMessage(resultsErrorMessage(error, "Couldn't open this file. Try again."));
          setStatus('error');
        }
      } else {
        setLoadErrorMessage(resultsErrorMessage(error, "Couldn't open this file. Try again."));
        setStatus('error');
      }
    }
  }, [groupId, sheetId, user?.member_id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => () => {
    if (document) void document.destroy();
  }, [document]);

  const pageNumbers = useMemo(
    () => document ? Array.from({ length: document.numPages }, (_, index) => index + 1) : [],
    [document],
  );
  const canEdit = Boolean(
    (sheet?.is_mine && context?.access.can_upload)
    || context?.access.can_manage
    || context?.access.can_moderate,
  );
  const canRemove = canEdit;
  const title = sheet?.title || 'Result sheet';
  const menuSurface = tk.isLight ? '#FFFFFF' : '#1B100B';
  const menuControlSurface = tk.isLight ? '#F6F1EA' : '#2A1B14';

  const onPageVisible = useCallback((page: number) => setActivePage(page), []);

  const download = async () => {
    if (!sheet) return;
    setDownloading(true);
    try {
      await downloadResultPdf({
        id: sheet.id,
        title: sheet.title,
        courseCode: sheet.course_code,
        level: sheet.level,
        session: sheet.session_label,
      });
    } catch (error) {
      toast.error(resultsErrorMessage(error, 'Could not download this result.'));
    } finally {
      setDownloading(false);
    }
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      toast.error('Could not share this result. Please try copying the link instead.');
    }
  };

  const remove = async () => {
    if (!sheet) return;
    setBusy(true);
    try {
      await resultsService.delete(sheet.id);
      toast.success('Result sheet removed.');
      setConfirmOpen(false);
      go('/results');
    } catch (error) {
      toast.error(resultsErrorMessage(error, 'Could not remove this result.'));
    } finally {
      setBusy(false);
    }
  };

  if (status === 'loading') return <ResultsSkeleton />;
  if (status !== 'ready' || !document || !sheet || !context) {
    const message = status === 'removed'
      ? 'This sheet was removed.'
      : status === 'denied'
        ? 'Results are only visible to members of this class.'
      : loadErrorMessage || "Couldn't open this file. Try again.";
    return (
      <div className="mx-auto max-w-[640px] px-[18px] py-10">
        <div className="rounded-[20px] p-6 text-center" style={{ background: menuSurface, border: `1px solid ${tk.cardBorder}` }}>
          <p className="font-bold" style={{ color: tk.text }}>{message}</p>
          {status === 'error' && (
            <button type="button" onClick={() => void load()} className="mt-4 h-11 rounded-xl px-5 font-semibold" style={{ background: tk.isLight ? '#FFF1E5' : '#44220F', color: tk.isLight ? '#9C3C00' : '#FFD2B4' }}>
              Retry
            </button>
          )}
          <button type="button" onClick={() => go('/results')} className="mt-4 block min-h-11 w-full text-sm font-semibold" style={{ color: tk.textSec }}>
            Back to results
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-28">
      <header className="sticky top-16 z-40 px-[18px] pt-2" style={{ background: tk.bg }}>
        <div className="mx-auto flex max-w-[640px] items-center gap-2">
          <button type="button" onClick={() => go('/results')} aria-label="Back to results" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: tk.text, background: menuSurface, border: `1px solid ${tk.cardBorder}` }}>
            <ChevronLeft size={20} />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <h1 className="truncate text-[15px] font-bold" style={{ color: tk.text }}>{title}</h1>
            <p className="mt-0.5 truncate text-[11px] font-bold uppercase tracking-[.12em]" style={{ color: tk.textTer }}>
              {sheet.session_label} · {formatSemester(sheet.semester)} · {sheet.level}
            </p>
          </div>
          <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-label="More viewer actions" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: tk.text, background: menuSurface, border: `1px solid ${tk.cardBorder}` }}>
            <MoreHorizontal size={20} />
          </button>
        </div>
        {menuOpen && (
          <div className="mx-auto mt-2 max-w-[640px] rounded-2xl p-2 shadow-xl" style={{ background: menuSurface, border: `1px solid ${tk.cardBorder}` }}>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setScale((value) => Math.max(1, value - 0.5))} disabled={scale <= 1} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm" style={{ color: tk.text, background: menuControlSurface }}>
                <ZoomOut size={17} /> Zoom out
              </button>
              <button type="button" onClick={() => setScale((value) => Math.min(2, value + 0.5))} disabled={scale >= 2} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm" style={{ color: tk.text, background: menuControlSurface }}>
                <ZoomIn size={17} /> Zoom in
              </button>
              {canEdit && (
                <button type="button" onClick={() => { setMenuOpen(false); setEditOpen(true); }} className="flex h-11 items-center justify-center rounded-xl text-sm font-semibold" style={{ color: tk.isLight ? '#9C3C00' : '#FFD2B4', background: menuControlSurface }}>
                  Edit result
                </button>
              )}
              {canRemove && (
                <button type="button" onClick={() => { setMenuOpen(false); setConfirmOpen(true); }} className="flex h-11 flex-1 items-center justify-center rounded-xl text-sm font-semibold" style={{ color: tk.danger, background: menuControlSurface }}>
                  Remove sheet
                </button>
              )}
              {!sheet.is_mine && (
                <button type="button" onClick={() => { setMenuOpen(false); setReportOpen(true); }} className="flex h-11 items-center justify-center rounded-xl text-sm font-semibold" style={{ color: tk.text, background: menuControlSurface }}>
                  Report result
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <div className="mx-auto max-w-[640px] px-[18px] pt-4">
        {!tipDismissed && (
          <div className="mb-4 flex min-h-11 items-center gap-2 rounded-full px-3 text-xs" style={{ background: tk.isLight ? '#FFF1E5' : '#44220F', color: tk.textSec, border: `1px solid ${tk.primaryRing}` }}>
            <button type="button" onClick={() => { setTipDismissed(true); try { sessionStorage.setItem(`results-tip-${sheetId}`, 'dismissed'); } catch { /* session storage is optional */ } }} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
              <Search size={15} style={{ color: tk.primary }} />
              <span className="truncate">Find your reg number: {user?.member_id || 'your student ID'}</span>
            </button>
            <span className="shrink-0">{activePage} of {document.numPages}</span>
          </div>
        )}
        {tipDismissed && (
          <div className="mb-4 text-right text-xs" style={{ color: tk.textSec }}>Page {activePage} of {document.numPages}</div>
        )}
        <div data-no-swipe className="overflow-x-auto overscroll-x-contain">
          <div className="space-y-4 pb-5">
            {pageNumbers.map((page) => (
              <PdfPage
                key={`${sheetId}-${page}`}
                document={document}
                pageNumber={page}
                scale={scale}
                registration={watermarkReg}
                onVisible={onPageVisible}
              />
            ))}
          </div>
        </div>
        {document.numPages <= 6 ? (
          <div className="flex justify-center gap-2 py-2" aria-label={`Page ${activePage} of ${document.numPages}`}>
            {pageNumbers.map((page) => (
              <span key={page} className="h-[5px] rounded-full transition-all" style={{ width: page === activePage ? 22 : 5, background: page === activePage ? tk.primary : tk.textTer }} />
            ))}
          </div>
        ) : (
          <p className="py-2 text-center text-xs" style={{ color: tk.textSec }}>Page {activePage} of {document.numPages}</p>
        )}
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-40 border-t px-[18px] pb-[calc(14px+env(safe-area-inset-bottom))] pt-3" style={{ background: tk.bg, borderColor: tk.divider }}>
        <div className="mx-auto flex max-w-[640px] items-center gap-3">
          <button type="button" onClick={() => void share()} aria-label="Share result link" className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-2xl" style={{ color: tk.text, background: menuSurface, border: `1px solid ${tk.cardBorder}` }}>
            <Share2 size={19} />
          </button>
          <button type="button" disabled={downloading} onClick={() => void download()} className="flex h-[54px] flex-1 items-center justify-center gap-2 rounded-[18px] font-bold" style={{ background: tk.gradOrange, color: '#0F0703' }}>
            <ArrowDownToLine size={18} /> Download PDF · {formatResultBytes(sheet.size_bytes)}
          </button>
        </div>
      </footer>

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => { void remove(); }}
        title="Remove this sheet?"
        message="Your class loses access immediately. It can be recovered for 7 days."
        type="warning"
        confirmText="Remove sheet"
        busy={busy}
      />
      {editOpen && (
        <ResultsEditDialog
          sheet={sheet}
          levels={context.levels}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            void load();
          }}
        />
      )}
      {reportOpen && <ResultsReportDialog sheet={sheet} onClose={() => setReportOpen(false)} />}
    </div>
  );
}
