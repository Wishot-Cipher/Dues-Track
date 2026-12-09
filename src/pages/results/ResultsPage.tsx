import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowLeft, ArrowUpRight, ChevronDown, Download, FileText, HardDrive, Layers, Loader2, Lock, RefreshCw } from 'lucide-react';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { useAppNav } from '@/hooks/useAppNav';
import { useMultiTenantAuth } from '@/hooks/useMultiTenantAuth';
import { useActiveRole } from '@/hooks/useActiveRole';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import { useToast } from '@/hooks/useToast';
import {
  ResultsError, resultsService, type ResultsContext, type ResultSheet,
} from '@/services/resultsService';
import { downloadResultPdf } from '@/utils/resultsFiles';
import {
  formatPostedDate, formatResultBytes, formatResultType, formatSemester, initialResultPeriod, validAcademicSession,
} from '@/utils/resultsFormat';
import { resultsErrorMessage } from '@/utils/resultsErrors';
import PeriodPicker from '@/components/results/PeriodPicker';
import ResultCard from '@/components/results/ResultCard';
import ResultsEditDialog from '@/components/results/ResultsEditDialog';
import ResultsReportDialog from '@/components/results/ResultsReportDialog';
import ResultsSheetActions from '@/components/results/ResultsSheetActions';
import ResultsBackdrop from '@/components/results/ResultsBackdrop';
import ResultsEmpty from '@/components/results/ResultsEmpty';
import ResultsSkeleton from '@/components/results/ResultsSkeleton';

type TypeFilter = 'all' | ResultSheet['result_type'];

const FILTERS: Array<{ id: TypeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'exam', label: 'Exam' },
  { id: 'mid_semester', label: 'Mid-sem' },
  { id: 'ca', label: 'CA' },
  { id: 'resit', label: 'Resit' },
  { id: 'other', label: 'Other' },
];

function requestedPeriod() {
  const params = new URLSearchParams(window.location.search);
  const level = params.get('level') || '';
  const session = params.get('session') || '';
  const semester = Number(params.get('semester'));
  return level && session && (semester === 1 || semester === 2)
    ? { level, session, semester }
    : null;
}

const PREVIEW_COUNT = 2;

export default function ResultsPage() {
  const tk = useThemeTokens();
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';
  const controlSurface = tk.isLight ? '#F6F1EA' : '#2A1B14';
  const accentSurface = tk.isLight ? '#FFF1E5' : '#44220F';
  const successSurface = tk.isLight ? '#E7F7EF' : '#123528';
  const { go } = useAppNav();
  const toast = useToast();
  const { user, organization, group } = useMultiTenantAuth();
  const { activeRole } = useActiveRole({
    orgId: organization?.id,
    memberId: user?.id,
    fallbackGroupId: group?.id,
  });
  const groupId = activeRole?.kind === 'exec' ? activeRole.groupId || group?.id : group?.id;
  const [context, setContext] = useState<ResultsContext | null>(null);
  const [sheets, setSheets] = useState<ResultSheet[]>([]);
  const [selected, setSelected] = useState({ level: '', session: '', semester: 1 });
  const [filter, setFilter] = useState<TypeFilter>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [archivedCount, setArchivedCount] = useState(0);
  const [archiveSessionOpen, setArchiveSessionOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [loadingContext, setLoadingContext] = useState(true);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [denied, setDenied] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [editSheet, setEditSheet] = useState<ResultSheet | null>(null);
  const [reportSheet, setReportSheet] = useState<ResultSheet | null>(null);
  const [removeSheet, setRemoveSheet] = useState<ResultSheet | null>(null);
  const [removing, setRemoving] = useState(false);
  const lastContextGroupId = useRef<string | null>(null);

  const loadContext = useCallback(async () => {
    if (!groupId) {
      setLoadingContext(false);
      setDenied(true);
      return;
    }
    setLoadingContext(true);
    setLoadError(false);
    setLoadErrorMessage('');
    setDenied(false);
    try {
      const next = await resultsService.context(groupId);
      setContext(next);
      if (lastContextGroupId.current !== groupId) {
        const requested = requestedPeriod();
        const allowedLevel = next.levels.some((item) => item.level === requested?.level);
        if (requested && allowedLevel && validAcademicSession(requested.session)) {
          setSelected(requested);
        } else {
          setSelected(initialResultPeriod(next));
        }
        lastContextGroupId.current = groupId;
      }
    } catch (error) {
      if (error instanceof ResultsError && error.message.toLowerCase().includes('only visible')) {
        setDenied(true);
      } else {
        setLoadError(true);
        setLoadErrorMessage(resultsErrorMessage(error, "Couldn't load results. Please try again."));
      }
    } finally {
      setLoadingContext(false);
    }
  }, [groupId]);

  useEffect(() => { void loadContext(); }, [loadContext]);

  const loadSheets = useCallback(async () => {
    if (!groupId || !context || !selected.level || !selected.session) {
      setSheets([]);
      return;
    }
    setLoadingSheets(true);
    setLoadError(false);
    setLoadErrorMessage('');
    try {
      // The archive spans every period, so it is listed without the period filter.
      const result = showArchived
        ? await resultsService.list(groupId, { archived: 'archived' })
        : await resultsService.list(groupId, selected);
      setSheets(result.sheets);
      setArchivedCount(result.archived_count ?? 0);
    } catch (error) {
      setLoadError(true);
      setLoadErrorMessage(resultsErrorMessage(error, "Couldn't load results. Please try again."));
    } finally {
      setLoadingSheets(false);
    }
  }, [context, groupId, selected, showArchived]);

  useEffect(() => { void loadSheets(); }, [loadSheets]);

  // A filter that no longer matches anything should not strand the user.
  useEffect(() => { setFilter('all'); }, [selected.level, selected.session, selected.semester]);
  useEffect(() => { setExpanded(false); }, [selected.level, selected.session, selected.semester, filter, showArchived]);

  const openSheet = useCallback((sheetId: string) => go(`/results/${sheetId}`), [go]);

  const availableFilters = useMemo(() => {
    const present = new Set(sheets.map((sheet) => sheet.result_type));
    return FILTERS.filter((item) => item.id === 'all' || present.has(item.id as ResultSheet['result_type']));
  }, [sheets]);

  const visible = useMemo(
    () => (filter === 'all' ? sheets : sheets.filter((sheet) => sheet.result_type === filter)),
    [filter, sheets],
  );
  const showHero = filter === 'all' && !showArchived;
  const latest = showHero ? visible[0] : undefined;
  const rest = showHero ? visible.slice(1) : visible;
  const totalBytes = useMemo(() => sheets.reduce((sum, sheet) => sum + (sheet.size_bytes || 0), 0), [sheets]);
  const totalPages = useMemo(() => sheets.reduce((sum, sheet) => sum + (sheet.page_count || 0), 0), [sheets]);

  const earlierLevels = useMemo(() => {
    const selectedNumber = Number.parseInt(selected.level, 10) || 0;
    return [...new Set(context?.periods
      .filter((period) => Number.parseInt(period.level, 10) < selectedNumber)
      .map((period) => period.level) || [])]
      .sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));
  }, [context?.periods, selected.level]);

  const jumpToLevel = (level: string) => {
    const target = context?.periods.find((period) => period.level === level);
    if (target) setSelected({ level, session: target.session_label, semester: target.semester });
  };

  const download = async (sheet: ResultSheet) => {
    setDownloadingId(sheet.id);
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
      setDownloadingId(null);
    }
  };

  const canEditSheet = (sheet: ResultSheet) => Boolean(
    (sheet.is_mine && context?.access.can_upload)
    || context?.access.can_manage
    || context?.access.can_moderate,
  );
  // Same people as the database allows: the rep or a class manager, or the uploader while they may still upload.
  const canArchiveSheet = (sheet: ResultSheet) => Boolean(
    (sheet.is_mine && context?.access.can_upload) || context?.access.can_manage,
  );
  const remove = async () => {
    if (!removeSheet) return;
    setRemoving(true);
    try {
      await resultsService.delete(removeSheet.id);
      toast.success('Result sheet removed. It can be recovered for 7 days.');
      setRemoveSheet(null);
      await Promise.all([loadSheets(), loadContext()]);
    } catch (error) {
      toast.error(resultsErrorMessage(error, 'Could not remove this result.'));
    } finally {
      setRemoving(false);
    }
  };

  const archiveSheet = async (sheet: ResultSheet) => {
    const restoring = Boolean(sheet.archived_at);
    try {
      await resultsService.archive(sheet.id, !restoring);
      toast.success(restoring ? 'Result restored to the main list.' : 'Result archived. Your class can still open it from Archived.');
      await Promise.all([loadSheets(), loadContext()]);
    } catch (error) {
      toast.error(resultsErrorMessage(error, restoring ? 'Could not restore this result.' : 'Could not archive this result.'));
    }
  };
  const archiveWholeSession = async () => {
    if (!groupId || !selected.session) return;
    setArchiving(true);
    try {
      const outcome = await resultsService.archiveSession(groupId, selected.session, true);
      toast.success(outcome.changed === 1 ? '1 result archived.' : `${outcome.changed} results archived.`);
      setArchiveSessionOpen(false);
      await Promise.all([loadSheets(), loadContext()]);
    } catch (error) {
      toast.error(resultsErrorMessage(error, 'Could not archive this session.'));
    } finally {
      setArchiving(false);
    }
  };

  if (loadingContext) return <ResultsSkeleton />;
  if (denied) {
    return (
      <div className="relative mx-auto max-w-[640px] px-[18px] py-8">
        <ResultsBackdrop />
        <div className="relative">
          <ResultsEmpty title="Class-only results" description="Results are only visible to verified members of this class." />
        </div>
      </div>
    );
  }
  if (loadError && !context) {
    return (
      <div className="relative mx-auto max-w-[640px] px-[18px] py-8">
        <ResultsBackdrop />
        <div className="relative">
          <ResultsEmpty title="Couldn't load results" description={loadErrorMessage || 'Check your connection and try again.'} />
          <button type="button" onClick={() => void loadContext()} className="mx-auto mt-4 flex h-11 items-center gap-2 rounded-xl px-4 font-semibold" style={{ background: surface, color: tk.text, border: `1px solid ${tk.cardBorder}` }}>
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      </div>
    );
  }
  if (!context) return null;

  const mintText = tk.isLight ? '#0A7A52' : tk.mint;
  const warmText = tk.isLight ? '#B84400' : tk.primaryHi;
  const quotaRatio = context.storage.quota_bytes > 0 ? context.storage.used_bytes / context.storage.quota_bytes : 0;
  const isNew = latest ? Date.now() - new Date(latest.posted_at).getTime() < 14 * 86_400_000 : false;
  const latestSplit = latest?.title.split('·') ?? [];
  const latestCode = latest?.course_code || (latestSplit.length > 1 ? latestSplit[0].trim() : '');
  const latestName = latest ? (latestSplit.length > 1 ? latestSplit.slice(1).join('·').trim() : latest.title) : '';

  return (
    <div className="relative">
      <ResultsBackdrop />
      <div className="relative mx-auto w-full max-w-[640px] space-y-4 px-[18px] pb-10 pt-[18px]">
        {/* Header */}
        <header className="results-rise flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold uppercase tracking-[.18em]" style={{ color: warmText }}>
              {context.group.short_name || context.group.name} · Results vault
            </p>
            <h1 className="mt-1 text-[30px] font-bold leading-none tracking-[-0.025em]" style={{ color: tk.text }}>Results</h1>
            <p className="mt-2 text-[13px]" style={{ color: tk.textSec }}>Published by your class rep</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <span
              className="flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
              style={{ color: mintText, background: successSurface, border: `1px solid ${tk.mint}` }}
            >
              <Lock size={12} /> Class only
            </span>
          </div>
        </header>

        {/* Period controls (the archive spans all periods) */}
        {!showArchived && (
        <div className="results-rise flex gap-2" style={{ animationDelay: '40ms' }}>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="flex h-11 min-w-0 items-center gap-2 rounded-2xl px-3.5 text-sm font-bold transition-transform active:scale-[0.98]"
            style={{ background: accentSurface, border: `1px solid ${tk.primaryRing}`, color: warmText }}
          >
            <span className="truncate">{selected.level || 'Level'} · {selected.session || 'Session'}</span>
            <ChevronDown size={16} className="shrink-0" />
          </button>
          <div className="grid h-11 flex-1 grid-cols-2 gap-[3px] rounded-2xl p-[3px]" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}>
            {[1, 2].map((semester) => {
              const active = selected.semester === semester;
              return (
                <button
                  type="button"
                  key={semester}
                  onClick={() => setSelected((current) => ({ ...current, semester }))}
                  aria-pressed={active}
                  className="rounded-[13px] px-2 text-[13px] font-bold transition-all"
                  style={{
                    background: active ? tk.gradOrange : 'transparent',
                    color: active ? '#0F0703' : tk.textSec,
                    boxShadow: active ? '0 6px 14px -6px rgba(255,104,3,.7)' : 'none',
                  }}
                >
                  {semester === 1 ? 'First' : 'Second'}
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* Archive controls */}
        {showArchived ? (
          <div className="results-rise flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}>
            <button type="button" onClick={() => setShowArchived(false)} className="flex h-9 items-center gap-1.5 rounded-xl px-2 text-sm font-bold" style={{ color: warmText }}>
              <ArrowLeft size={16} /> Back to results
            </button>
            <span className="text-xs" style={{ color: tk.textSec }}>Archived results stay open to your class</span>
          </div>
        ) : (archivedCount > 0 || (context.access.can_manage && sheets.length > 0)) && !loadError ? (
          <div className="results-rise flex flex-wrap gap-2">
            {archivedCount > 0 && (
              <button type="button" onClick={() => setShowArchived(true)} className="flex h-10 items-center gap-2 rounded-xl px-3.5 text-[13px] font-semibold" style={{ background: surface, color: tk.text, border: `1px solid ${tk.cardBorder}` }}>
                <Archive size={15} /> Archived · {archivedCount}
              </button>
            )}
            {context.access.can_manage && sheets.length > 0 && selected.session && (
              <button type="button" onClick={() => setArchiveSessionOpen(true)} className="flex h-10 items-center gap-2 rounded-xl px-3.5 text-[13px] font-semibold" style={{ background: surface, color: tk.textSec, border: `1px solid ${tk.cardBorder}` }}>
                <Archive size={15} /> Archive {selected.session}
              </button>
            )}
          </div>
        ) : null}

        {/* Stat strip */}
        {sheets.length > 0 && !loadError && (
          <div className="results-rise grid grid-cols-3 gap-2" style={{ animationDelay: '80ms' }}>
            {[
              { icon: <FileText size={14} />, value: String(sheets.length), label: sheets.length === 1 ? 'Sheet' : 'Sheets', color: warmText },
              { icon: <Layers size={14} />, value: String(totalPages || '–'), label: 'Pages', color: tk.isLight ? '#1D5FD6' : tk.blue },
              { icon: <HardDrive size={14} />, value: formatResultBytes(totalBytes), label: 'Total', color: mintText },
            ].map((stat) => (
              <div key={stat.label} className="rounded-2xl px-3 py-2.5" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}>
                <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[.14em]" style={{ color: stat.color }}>{stat.icon}{stat.label}</span>
                <span className="mt-1 block text-[19px] font-bold tracking-[-0.01em]" style={{ color: tk.text }}>{stat.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Type filters */}
        {availableFilters.length > 2 && !loadError && (
          <div data-no-swipe className="-mx-[18px] flex gap-2 overflow-x-auto px-[18px] pb-0.5 [scrollbar-width:none]">
            {availableFilters.map((item) => {
              const active = filter === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setFilter(item.id)}
                  aria-pressed={active}
                  className="h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors"
                  style={{
                    background: active ? tk.gradOrange : tk.card,
                    color: active ? '#0F0703' : tk.textSec,
                    border: `1px solid ${active ? 'transparent' : tk.cardBorder}`,
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Content */}
        {loadError ? (
          <section className="rounded-[22px] p-6 text-center" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}>
            <p className="font-bold" style={{ color: tk.text }}>Couldn't load results</p>
            <p className="mt-1 text-sm" style={{ color: tk.textSec }}>{loadErrorMessage || 'Check your connection and try again.'}</p>
            <button type="button" onClick={() => void loadSheets()} className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl px-4 font-semibold" style={{ background: accentSurface, color: warmText }}>
              <RefreshCw size={15} /> Retry
            </button>
          </section>
        ) : loadingSheets ? (
          <div className="space-y-3">
            <div className="h-[196px] animate-pulse rounded-[26px]" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }} />
            {[0, 1].map((item) => <div key={item} className="h-[88px] animate-pulse rounded-[22px]" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }} />)}
          </div>
        ) : sheets.length === 0 ? (
          showArchived ? (
            <ResultsEmpty title="Nothing archived" description="Results your class rep archives will be kept here." />
          ) : (
            <>
              <ResultsEmpty
                title={context.periods.length === 0 ? 'No results yet' : `Nothing posted for ${selected.level} · ${formatSemester(selected.semester)}`}
                description={context.periods.length === 0
                  ? 'You will get a notification the moment your class rep posts results.'
                  : 'Your class rep has not posted this yet. Try another period above.'}
              />
              {archivedCount > 0 && (
                <button type="button" onClick={() => setShowArchived(true)} className="mx-auto flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold" style={{ background: surface, color: tk.text, border: `1px solid ${tk.cardBorder}` }}>
                  <Archive size={15} /> View {archivedCount} archived
                </button>
              )}
            </>
          )
        ) : (
          <>
            {latest && (
              <section
                className="results-rise relative rounded-[26px] p-[18px]"
                style={{
                  animationDelay: '120ms',
                  background: tk.isLight
                    ? 'linear-gradient(135deg, #FFF1E5 0%, #F7F1EA 100%)'
                    : 'linear-gradient(135deg, #32180D 0%, #1B100B 100%)',
                  border: `1px solid ${tk.primaryRing}`,
                  boxShadow: '0 16px 44px -16px rgba(255,104,3,.45)',
                }}
              >
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]">
                  <FileText size={150} strokeWidth={1} className="absolute -bottom-6 -right-5 rotate-[10deg]" style={{ color: tk.primary, opacity: 0.1 }} />
                </div>
                <div className="relative flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-[.14em]" style={{ background: tk.primary, color: '#0F0703' }}>
                    {isNew && <span className="h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: '#0F0703' }} />}
                    {isNew ? 'New' : 'Latest'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium" style={{ color: tk.textSec }}>{formatPostedDate(latest.posted_at)}</span>
                    <ResultsSheetActions
                      title={latest.title}
                      canEdit={canEditSheet(latest)}
                      canRemove={canEditSheet(latest)}
                      canReport={!latest.is_mine}
                      canArchive={canArchiveSheet(latest)}
                      onEdit={() => setEditSheet(latest)}
                      onRemove={() => setRemoveSheet(latest)}
                      onReport={() => setReportSheet(latest)}
                      onArchive={() => void archiveSheet(latest)}
                    />
                  </div>
                </div>
                {latestCode && (
                  <p className="relative mt-4 text-[13px] font-extrabold tracking-[.12em]" style={{ color: warmText }}>{latestCode}</p>
                )}
                <h2 className="relative mt-1 line-clamp-2 text-[23px] font-bold leading-tight tracking-[-0.02em]" style={{ color: tk.text }}>{latestName}</h2>
                <div className="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: tk.textSec }}>
                  <span>{formatResultType(latest.result_type)}</span>
                  <span aria-hidden="true">•</span>
                  <span>{latest.page_count ?? '?'} {latest.page_count === 1 ? 'page' : 'pages'}</span>
                  <span aria-hidden="true">•</span>
                  <span>{formatResultBytes(latest.size_bytes)}</span>
                  {latest.uploaded_by_name && (<><span aria-hidden="true">•</span><span className="truncate">by {latest.uploaded_by_name}</span></>)}
                </div>
                <div className="relative mt-5 flex gap-2">
                  <button type="button" onClick={() => openSheet(latest.id)} className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl font-bold transition-transform active:scale-[0.98]" style={{ background: tk.gradOrange, color: '#0F0703', boxShadow: '0 12px 26px -10px rgba(255,104,3,.8)' }}>
                    Open sheet <ArrowUpRight size={17} />
                  </button>
                  <button type="button" disabled={downloadingId === latest.id} onClick={() => void download(latest)} aria-label="Download latest result" className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-2xl disabled:opacity-60" style={{ color: tk.text, background: surface, border: `1px solid ${tk.cardBorder}` }}>
                    {downloadingId === latest.id ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                  </button>
                </div>
              </section>
            )}

            {rest.length > 0 && (
              <section className="space-y-2.5">
                <p className="px-1 text-[10.5px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>
                  {showArchived ? 'Archived results' : filter === 'all' ? 'More from this semester' : `${FILTERS.find((item) => item.id === filter)?.label} sheets`} · {rest.length}
                </p>
                {(expanded ? rest : rest.slice(0, PREVIEW_COUNT)).map((sheet, index) => (
                  <ResultCard
                    key={sheet.id}
                    sheet={sheet}
                    index={index}
                    downloading={downloadingId === sheet.id}
                    canEdit={canEditSheet(sheet)}
                    canRemove={canEditSheet(sheet)}
                    canReport={!sheet.is_mine}
                    canArchive={canArchiveSheet(sheet)}
                    showPeriod={showArchived}
                    onOpen={() => openSheet(sheet.id)}
                    onDownload={() => void download(sheet)}
                    onEdit={() => setEditSheet(sheet)}
                    onRemove={() => setRemoveSheet(sheet)}
                    onReport={() => setReportSheet(sheet)}
                    onArchive={() => void archiveSheet(sheet)}
                  />
                ))}
                {rest.length > PREVIEW_COUNT && (
                  <button
                    type="button"
                    onClick={() => setExpanded((value) => !value)}
                    aria-expanded={expanded}
                    className="mx-auto flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-bold"
                    style={{ background: surface, color: warmText, border: `1px solid ${tk.cardBorder}` }}
                  >
                    {expanded ? 'Show less' : `View ${rest.length - PREVIEW_COUNT} more`}
                    <ChevronDown size={16} style={{ transform: expanded ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
                  </button>
                )}
              </section>
            )}
          </>
        )}

        {/* Earlier levels */}
        {earlierLevels.length > 0 && (
          <section className="rounded-[22px] p-4" style={{ border: `1px dashed ${tk.cardBorder}`, background: controlSurface }}>
            <p className="text-[10.5px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Earlier levels</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {earlierLevels.map((level) => (
                <button
                  type="button"
                  key={level}
                  onClick={() => jumpToLevel(level)}
                  className="h-9 rounded-full px-4 text-[13px] font-bold transition-transform active:scale-95"
                  style={{ background: surface, color: tk.text, border: `1px solid ${tk.cardBorder}` }}
                >
                  {level}
                </button>
              ))}
              <button type="button" onClick={() => setPickerOpen(true)} className="h-9 rounded-full px-3 text-[13px] font-semibold" style={{ color: warmText }}>
                All periods
              </button>
            </div>
          </section>
        )}

        {/* Storage (rep/exec only) */}
        {context.access.can_manage && context.storage.quota_bytes > 0 && (
          <section className="rounded-2xl px-4 py-3" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold" style={{ color: tk.textSec }}>Class storage</span>
              <span style={{ color: quotaRatio > 0.9 ? tk.danger : tk.textSec }}>
                {formatResultBytes(context.storage.used_bytes)} of {formatResultBytes(context.storage.quota_bytes)}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: tk.divider }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(2, Math.round(quotaRatio * 100)))}%`, background: quotaRatio > 0.9 ? tk.danger : tk.mint }} />
            </div>
          </section>
        )}

        {(context.access.can_manage || context.access.can_moderate) && (
          <button
            type="button"
            onClick={() => go(`/results/reports?group=${encodeURIComponent(groupId || context.group.id)}`)}
            className="flex min-h-11 w-full items-center justify-center rounded-xl text-sm font-semibold"
            style={{ color: tk.isLight ? '#9C3C00' : '#FFD2B4', background: tk.isLight ? '#FFF1E5' : '#44220F', border: `1px solid ${tk.primaryRing}` }}
          >
            Review reported results
          </button>
        )}

        {pickerOpen && (
          <PeriodPicker
            context={context}
            selectedLevel={selected.level}
            selectedSession={selected.session}
            selectedSemester={selected.semester}
            onSelect={(period) => { setSelected(period); setPickerOpen(false); }}
            onClose={() => setPickerOpen(false)}
          />
        )}
      </div>
      {editSheet && (
        <ResultsEditDialog
          sheet={editSheet}
          levels={context.levels}
          onClose={() => setEditSheet(null)}
          onSaved={() => {
            setEditSheet(null);
            void Promise.all([loadSheets(), loadContext()]);
          }}
        />
      )}
      {reportSheet && <ResultsReportDialog sheet={reportSheet} onClose={() => setReportSheet(null)} />}
      <ConfirmDialog
        isOpen={Boolean(removeSheet)}
        onClose={() => { if (!removing) setRemoveSheet(null); }}
        onConfirm={() => { void remove(); }}
        title="Remove this result?"
        message="Your class loses access immediately. It can be recovered for 7 days."
        type="warning"
        confirmText="Remove result"
        busy={removing}
      />
      <ConfirmDialog
        isOpen={archiveSessionOpen}
        onClose={() => { if (!archiving) setArchiveSessionOpen(false); }}
        onConfirm={() => { void archiveWholeSession(); }}
        title={`Archive all ${selected.session} results?`}
        message="Every result from this session moves to Archived. Your class can still open and download them, and you can restore them any time."
        type="info"
        confirmText="Archive session"
        busy={archiving}
      />
    </div>
  );
}
