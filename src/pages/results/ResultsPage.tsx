import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, FileText, Lock, RefreshCw, Upload } from 'lucide-react';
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
import ResultsEmpty from '@/components/results/ResultsEmpty';
import ResultsSkeleton from '@/components/results/ResultsSkeleton';

function requestedPeriod() {
  const params = new URLSearchParams(window.location.search);
  const level = params.get('level') || '';
  const session = params.get('session') || '';
  const semester = Number(params.get('semester'));
  return level && session && (semester === 1 || semester === 2)
    ? { level, session, semester }
    : null;
}

export default function ResultsPage() {
  const tk = useThemeTokens();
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
  const [loadingContext, setLoadingContext] = useState(true);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [denied, setDenied] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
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
      const result = await resultsService.list(groupId, selected);
      setSheets(result.sheets);
    } catch (error) {
      setLoadError(true);
      setLoadErrorMessage(resultsErrorMessage(error, "Couldn't load results. Please try again."));
    } finally {
      setLoadingSheets(false);
    }
  }, [context, groupId, selected]);

  useEffect(() => { void loadSheets(); }, [loadSheets]);

  const openSheet = useCallback((sheetId: string) => go(`/results/${sheetId}`), [go]);
  const latest = sheets[0];
  const earlierLevels = useMemo(() => {
    const selectedNumber = Number.parseInt(selected.level, 10) || 0;
    return [...new Set(context?.periods
      .filter((period) => Number.parseInt(period.level, 10) < selectedNumber)
      .map((period) => period.level) || [])]
      .sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));
  }, [context?.periods, selected.level]);

  const choosePeriod = (period: { level: string; session: string; semester: number }) => {
    setSelected(period);
    setPickerOpen(false);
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

  if (loadingContext) return <ResultsSkeleton />;
  if (denied) {
    return (
      <div className="mx-auto max-w-[640px] px-[18px] py-8">
        <ResultsEmpty title="Class-only results" description="Results are only visible to members of this class." />
      </div>
    );
  }
  if (loadError && !context) {
    return (
      <div className="mx-auto max-w-[640px] px-[18px] py-8">
        <ResultsEmpty title="Couldn't load results" description={loadErrorMessage || 'Check your connection and try again.'} />
        <button type="button" onClick={() => void loadContext()} className="mx-auto mt-4 flex h-11 items-center gap-2 rounded-xl px-4" style={{ background: tk.card, color: tk.text, border: `1px solid ${tk.cardBorder}` }}>
          <RefreshCw size={16} /> Retry
        </button>
      </div>
    );
  }
  if (!context) return null;

  return (
    <div className="mx-auto w-full max-w-[640px] space-y-4 px-[18px] pb-8 pt-[18px]">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold tracking-[-0.02em]" style={{ color: tk.text }}>Results</h1>
          <p className="mt-1 text-[13px]" style={{ color: tk.textSec }}>{context.group.short_name || context.group.name}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold" style={{ color: tk.isLight ? '#0A7A52' : tk.mint, borderColor: tk.isLight ? '#0A7A52' : tk.mint }}>
            <Lock size={12} /> Class only
          </span>
          {context.access.can_upload && (
            <button type="button" onClick={() => go('/results/upload')} aria-label="Upload results" className="flex h-10 w-10 items-center justify-center rounded-[14px]" style={{ background: tk.gradOrange, color: '#0F0703' }}>
              <Upload size={17} />
            </button>
          )}
        </div>
      </header>
      <p className="-mt-2 text-[13px]" style={{ color: tk.textSec }}>Published by your class rep</p>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-2xl px-3 text-sm font-semibold"
          style={{ background: tk.card, border: `1px solid ${tk.cardBorder}`, color: tk.text }}
        >
          <span className="truncate">{selected.level || 'Level'} · {selected.session || 'Session'}</span>
          <ChevronDown size={16} className="shrink-0" />
        </button>
        <div className="grid min-h-11 flex-1 grid-cols-2 gap-1 rounded-2xl p-1" style={{ background: tk.card, border: `1px solid ${tk.cardBorder}` }}>
          {[1, 2].map((semester) => (
            <button
              type="button"
              key={semester}
              onClick={() => setSelected((current) => ({ ...current, semester }))}
              className="rounded-[13px] px-2 text-[13px] font-semibold"
              style={{
                background: selected.semester === semester ? tk.primarySoft : 'transparent',
                color: selected.semester === semester ? tk.primary : tk.textSec,
              }}
            >
              {semester === 1 ? 'First' : 'Second'}
            </button>
          ))}
        </div>
      </div>

      {loadError ? (
        <section className="rounded-[20px] p-5 text-center" style={{ background: tk.card, border: `1px solid ${tk.cardBorder}` }}>
          <p className="font-bold" style={{ color: tk.text }}>Couldn't load results</p>
          <p className="mt-1 text-sm" style={{ color: tk.textSec }}>{loadErrorMessage || 'Check your connection and try again.'}</p>
          <button type="button" onClick={() => void loadSheets()} className="mt-3 inline-flex h-11 items-center gap-2 rounded-xl px-4" style={{ background: tk.primarySoft, color: tk.primary }}>
            <RefreshCw size={15} /> Retry
          </button>
        </section>
      ) : loadingSheets ? (
        <div className="space-y-3">
          {[0, 1, 2].map((item) => <div key={item} className="h-[82px] animate-pulse rounded-[20px]" style={{ background: tk.card, border: `1px solid ${tk.cardBorder}` }} />)}
        </div>
      ) : sheets.length === 0 ? (
        <ResultsEmpty
          title={context.periods.length === 0 ? 'No results yet' : `Nothing posted for ${selected.level} · ${formatSemester(selected.semester)}`}
          description={context.periods.length === 0
            ? 'You will get a notification when your class rep posts results.'
            : context.access.can_upload
              ? 'Your class has no results for this period yet.'
              : 'Your class rep has not posted this yet.'}
          canUpload={context.access.can_upload}
          onUpload={() => go('/results/upload')}
        />
      ) : (
        <>
          {latest && (
            <section className="rounded-[24px] p-4" style={{
              background: `linear-gradient(135deg, color-mix(in srgb, ${tk.primary} 20%, transparent), color-mix(in srgb, ${tk.mint} 5%, transparent))`,
              border: `1px solid color-mix(in srgb, ${tk.primary} 28%, transparent)`,
              boxShadow: tk.shadow,
            }}>
              <p className="text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: tk.isLight ? '#B84400' : tk.primary }}>
                {Date.now() - new Date(latest.posted_at).getTime() < 14 * 86_400_000
                  ? `New · ${formatPostedDate(latest.posted_at)}`
                  : 'Latest'}
              </p>
              <h2 className="mt-2 line-clamp-2 text-xl font-bold" style={{ color: tk.text }}>{latest.title}</h2>
              <div className="mt-2 flex items-center justify-between gap-3 text-xs" style={{ color: tk.textSec }}>
                <span>{formatResultType(latest.result_type)} · {formatSemester(latest.semester)}</span>
                <span className="shrink-0">{latest.page_count ?? '?'} pages · {formatResultBytes(latest.size_bytes)}</span>
              </div>
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={() => openSheet(latest.id)} className="flex h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl font-bold" style={{ background: tk.gradOrange, color: '#0F0703' }}>
                  <FileText size={17} /> Open sheet
                </button>
                <button type="button" disabled={downloadingId === latest.id} onClick={() => void download(latest)} aria-label="Download latest result" className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl" style={{ color: tk.text, background: tk.card, border: `1px solid ${tk.cardBorder}` }}>
                  <Download size={18} />
                </button>
              </div>
            </section>
          )}

          {sheets.slice(1).length > 0 && (
            <section className="space-y-2.5">
              {sheets.slice(1).map((sheet) => (
                <ResultCard key={sheet.id} sheet={sheet} onOpen={() => openSheet(sheet.id)} />
              ))}
            </section>
          )}
        </>
      )}

      {earlierLevels.length > 0 && (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="w-full rounded-[20px] border-dashed p-4 text-left"
          style={{ color: tk.text, border: `1px dashed ${tk.cardBorder}`, background: tk.overlay }}
        >
          <span className="block text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Earlier levels</span>
          <span className="mt-1 block text-sm font-semibold">{earlierLevels.join(' · ')}</span>
        </button>
      )}

      {context.access.can_manage && (
        <p className="text-center text-xs" style={{ color: context.storage.quota_bytes > 0 && context.storage.used_bytes / context.storage.quota_bytes > 0.9 ? tk.danger : tk.textTer }}>
          Class storage {formatResultBytes(context.storage.used_bytes)} of {formatResultBytes(context.storage.quota_bytes)}
        </p>
      )}

      {pickerOpen && (
        <PeriodPicker
          context={context}
          selectedLevel={selected.level}
          selectedSession={selected.session}
          selectedSemester={selected.semester}
          onSelect={choosePeriod}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
