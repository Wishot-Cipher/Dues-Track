import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, Check, ChevronLeft, ImagePlus, Loader2, Lock, ShieldCheck, Sun, Upload, X, Maximize } from 'lucide-react';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import CompressCard from '@/components/results/CompressCard';
import ResultsBackdrop from '@/components/results/ResultsBackdrop';
import ResultsSkeleton from '@/components/results/ResultsSkeleton';
import { useActiveRole } from '@/hooks/useActiveRole';
import { useAppNav } from '@/hooks/useAppNav';
import { useMultiTenantAuth } from '@/hooks/useMultiTenantAuth';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import { useToast } from '@/hooks/useToast';
import {
  ResultsError, resultsService, uploadResultFile, type ResultsContext, type ResultSheet,
} from '@/services/resultsService';
import {
  compressResultFiles, ResultsCompressionError, type CompressedResults,
  type CompressionProgress,
} from '@/utils/resultsCompress';
import {
  formatAcademicSessionInput, formatSemester, initialResultPeriod, validAcademicSession,
} from '@/utils/resultsFormat';
import { resultsErrorMessage } from '@/utils/resultsErrors';

type UploadStage = 'loading' | 'pick' | 'processing' | 'review' | 'checking' | 'uploading' | 'saving';

const TYPES: Array<{ id: ResultSheet['result_type']; label: string }> = [
  { id: 'exam', label: 'Exam' },
  { id: 'mid_semester', label: 'Mid-sem' },
  { id: 'ca', label: 'CA' },
  { id: 'resit', label: 'Resit' },
  { id: 'other', label: 'Other' },
];

export default function ResultsUploadPage() {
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
  const [stage, setStage] = useState<UploadStage>('loading');
  const [compressed, setCompressed] = useState<CompressedResults | null>(null);
  const [progress, setProgress] = useState<CompressionProgress>({ page: 0, total: 0 });
  const [uploadPercent, setUploadPercent] = useState(0);
  const [errorText, setErrorText] = useState('');
  const [duplicateError, setDuplicateError] = useState('');
  const [duplicateSheet, setDuplicateSheet] = useState<ResultSheet | null>(null);
  const [courseTitle, setCourseTitle] = useState('');
  const [level, setLevel] = useState('');
  const [semester, setSemester] = useState(1);
  const [session, setSession] = useState('');
  const [resultType, setResultType] = useState<ResultSheet['result_type']>('exam');
  const [authorised, setAuthorised] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [compressController, setCompressController] = useState<AbortController | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const sessionInput = useRef<HTMLInputElement>(null);
  const sessionCaret = useRef<number | null>(null);
  const uploadController = useRef<AbortController | null>(null);
  const compressionController = useRef<AbortController | null>(null);

  const isUploading = stage === 'checking' || stage === 'uploading' || stage === 'saving';
  const title = courseTitle.trim();
  const courseCode = title.includes('·') ? title.split('·', 1)[0].trim().toUpperCase() : '';
  const formValid = Boolean(
    compressed
    && title.length >= 2
    && title.length <= 160
    && level
    && validAcademicSession(session)
    && authorised,
  );
  const warmText = tk.isLight ? '#B84400' : tk.primaryHi;
  const mintText = tk.isLight ? '#0A7A52' : tk.mint;
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';
  const controlSurface = tk.isLight ? '#F6F1EA' : '#2A1B14';
  const accentSurface = tk.isLight ? '#FFF1E5' : '#44220F';
  const dangerSurface = tk.isLight ? '#FDEAEA' : '#3A1717';
  const warningSurface = tk.isLight ? '#FFF4DC' : '#3B2A12';
  const successSurface = tk.isLight ? '#E7F7EF' : '#123528';
  const step = stage === 'pick' || stage === 'processing' ? 1 : 2;
  const label = (text: string) => (
    <span className="mb-2 block text-[10.5px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>{text}</span>
  );

  useLayoutEffect(() => {
    if (sessionCaret.current === null) return;
    sessionInput.current?.setSelectionRange(sessionCaret.current, sessionCaret.current);
    sessionCaret.current = null;
  }, [session]);

  useEffect(() => () => {
    uploadController.current?.abort();
    compressionController.current?.abort();
  }, []);

  useEffect(() => {
    if (!isUploading) return;
    const keepUploadRoute = () => {
      window.history.pushState({ resultsUploadGuard: true }, '', window.location.href);
      setCancelOpen(true);
    };
    window.history.pushState({ resultsUploadGuard: true }, '', window.location.href);
    window.addEventListener('popstate', keepUploadRoute);
    return () => window.removeEventListener('popstate', keepUploadRoute);
  }, [isUploading]);

  useEffect(() => {
    if (!groupId) {
      toast.error('Results are only available to members of a class.');
      go('/results', { replace: true });
      return;
    }
    let active = true;
    resultsService.context(groupId).then((next) => {
      if (!active) return;
      if (!next.access.can_upload) {
        toast.error('Only your class rep can upload results.');
        go('/results', { replace: true });
        return;
      }
      const currentLevel = next.group.current_level
        || initialResultPeriod(next).level;
      const period = next.periods.find((item) => item.level === currentLevel);
      const suggestedSession = next.levels.find((item) => item.level === currentLevel)?.suggested_session;
      setContext(next);
      setLevel(currentLevel);
      setSession(suggestedSession || period?.session_label || '');
      setStage('pick');
    }).catch((error: unknown) => {
      if (!active) return;
      toast.error(resultsErrorMessage(error, 'Could not load upload permissions.'));
      go('/results', { replace: true });
    });
    return () => { active = false; };
  }, [go, groupId, toast]);

  const processFiles = async (selectedFiles: File[]) => {
    if (selectedFiles.length === 0) return;
    if (selectedFiles.length > 20) {
      toast.error('Up to 20 pages per sheet.');
      return;
    }
    setCompressed(null);
    setErrorText('');
    setDuplicateError('');
    setDuplicateSheet(null);
    setProgress({ page: 0, total: selectedFiles.length });
    const controller = new AbortController();
    compressionController.current = controller;
    setCompressController(controller);
    setStage('processing');
    try {
      const result = await compressResultFiles(
        selectedFiles,
        setProgress,
        controller.signal,
      );
      setCompressed(result);
      setStage('review');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setStage('pick');
      } else {
        const message = error instanceof ResultsCompressionError
          ? error.message
          : 'Could not prepare these pages. Check the file and try again.';
        setErrorText(message);
        setStage('pick');
      }
    } finally {
      if (compressionController.current === controller) compressionController.current = null;
      setCompressController(null);
    }
  };

  const onFilesChosen = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    void processFiles(selected);
  };

  const cancelCompression = () => {
    compressController?.abort();
    setCompressed(null);
  };

  const submitUpload = async () => {
    if (!compressed || !context || !groupId || !formValid) return;
    setDuplicateError('');
    setDuplicateSheet(null);
    setErrorText('');
    const controller = new AbortController();
    uploadController.current = controller;
    try {
      setStage('checking');
      const upload = await resultsService.signUpload({
        groupId,
        level,
        semester,
        session,
        sizeBytes: compressed.pdf.size,
      }, controller.signal);
      setStage('uploading');
      await uploadResultFile(
        upload.uploadUrl,
        upload.uploadHeaders,
        compressed.pdf,
        setUploadPercent,
        controller.signal,
      );
      setStage('saving');
      await resultsService.register({
        groupId,
        sheetId: upload.sheetId,
        objectKey: upload.objectKey,
        title,
        courseCode: courseCode || null,
        level,
        semester,
        session,
        resultType,
        sizeBytes: compressed.pdf.size,
        originalSizeBytes: compressed.originalBytes,
        pageCount: compressed.pageCount,
        contentHash: compressed.contentHash,
        note: null,
      }, controller.signal);
      toast.success('Results posted. Your class has been notified.');
      go(`/results?level=${encodeURIComponent(level)}&session=${encodeURIComponent(session)}&semester=${semester}`);
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = resultsErrorMessage(error, "Couldn't save. Try again.");
      if (error instanceof ResultsError && error.code === 'duplicate') {
        setDuplicateError(message);
        try {
          const existing = await resultsService.list(groupId, { level, semester, session, archived: 'all' });
          setDuplicateSheet(existing.sheets.find((item) => (
            item.title.toLocaleLowerCase() === title.toLocaleLowerCase()
            && item.result_type === resultType
          )) || null);
        } catch {
          setErrorText('Could not check existing sheets. You can still update the course details and retry.');
        }
      } else {
        setErrorText(message);
      }
      setStage('review');
    } finally {
      if (uploadController.current === controller) uploadController.current = null;
    }
  };

  const back = () => {
    if (isUploading) {
      setCancelOpen(true);
      return;
    }
    go('/results');
  };

  const removeDuplicate = async () => {
    if (!duplicateSheet) return;
    try {
      await resultsService.delete(duplicateSheet.id);
      setDuplicateSheet(null);
      setDuplicateError('');
      toast.success('Previous result removed. You can upload the replacement now.');
    } catch (error) {
      toast.error(resultsErrorMessage(error, 'Could not remove the previous result.'));
    }
  };

  if (stage === 'loading') return <ResultsSkeleton />;
  if (!context) return null;

  const inputStyle = { background: tk.isLight ? '#FFFFFF' : '#21150F', color: tk.text, border: `1px solid ${tk.inputBorder}` };
  const uploadLabel = stage === 'checking' ? 'Checking…' : stage === 'uploading' ? `Uploading ${uploadPercent}%` : stage === 'saving' ? 'Saving…' : 'Upload to my class';
  const barWidth = stage === 'checking' ? 8 : stage === 'saving' ? 100 : uploadPercent;

  return (
    <div className="relative">
      <ResultsBackdrop />
      <div className="relative mx-auto w-full max-w-[640px] px-[18px] pb-32 pt-3">
        <header className="results-rise mb-5 flex items-center gap-3">
          <button type="button" onClick={back} disabled={stage === 'processing'} aria-label="Back to results" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40" style={{ color: tk.text, background: surface, border: `1px solid ${tk.cardBorder}` }}>
            <ChevronLeft size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-[20px] font-bold leading-tight tracking-[-0.015em]" style={{ color: tk.text }}>Upload results</h1>
            <p className="text-xs" style={{ color: tk.textSec }}>{step === 1 ? 'Add your pages' : 'Tell your class what this is'}</p>
          </div>
          <div className="flex items-center gap-1.5" aria-label={`Step ${step} of 2`}>
            {[1, 2].map((n) => (
              <span key={n} className="h-1.5 rounded-full transition-all" style={{ width: n === step ? 24 : 8, background: n <= step ? tk.primary : tk.textTer }} />
            ))}
          </div>
        </header>

        {stage === 'pick' && (
          <div className="results-rise space-y-4">
            <section className="relative overflow-hidden rounded-[28px] px-6 pb-7 pt-8 text-center" style={{ background: surface, border: `1.5px dashed ${tk.primaryRing}`, boxShadow: tk.shadow }}>
              <div aria-hidden="true" className="absolute left-1/2 top-0 h-36 w-60 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: tk.blob1, filter: 'blur(48px)' }} />
              <span className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-[20px]" style={{ background: tk.gradOrange, color: '#0F0703', boxShadow: '0 16px 30px -12px rgba(255,104,3,.75)' }}>
                <Camera size={28} />
              </span>
              <h2 className="relative mt-5 text-xl font-bold tracking-[-0.015em]" style={{ color: tk.text }}>Add photos or a PDF</h2>
              <p className="relative mx-auto mt-2 max-w-[300px] text-sm leading-relaxed" style={{ color: tk.textSec }}>
                Pages stay clear and are optimised to fit the 10 MB limit. Up to 20 pages.
              </p>
              <div className="relative mt-6 grid gap-2.5 sm:grid-cols-2">
                <button type="button" onClick={() => cameraInput.current?.click()} className="flex h-[52px] items-center justify-center gap-2 rounded-2xl font-bold transition-transform active:scale-[0.98]" style={{ background: tk.gradOrange, color: '#0F0703', boxShadow: '0 12px 26px -10px rgba(255,104,3,.75)' }}>
                  <Camera size={18} /> Take photos
                </button>
                <button type="button" onClick={() => filesInput.current?.click()} className="flex h-[52px] items-center justify-center gap-2 rounded-2xl font-semibold transition-transform active:scale-[0.98]" style={{ background: controlSurface, color: tk.text, border: `1px solid ${tk.cardBorder}` }}>
                  <ImagePlus size={18} /> Choose files
                </button>
              </div>
              <input ref={cameraInput} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={onFilesChosen} />
              <input ref={filesInput} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={onFilesChosen} />
              {errorText && <p className="relative mt-4 rounded-xl px-3 py-2 text-sm" style={{ color: tk.danger, background: dangerSurface }}>{errorText}</p>}
            </section>

            <section className="grid grid-cols-3 gap-2">
              {[
                { icon: <Maximize size={16} />, text: 'Fill the frame, one page per photo' },
                { icon: <Sun size={16} />, text: 'Good light, no shadows or glare' },
                { icon: <ShieldCheck size={16} />, text: 'Check reg numbers are readable' },
              ].map((tip) => (
                <div key={tip.text} className="rounded-2xl p-3" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}>
                  <span style={{ color: warmText }}>{tip.icon}</span>
                  <p className="mt-2 text-[11.5px] leading-snug" style={{ color: tk.textSec }}>{tip.text}</p>
                </div>
              ))}
            </section>
          </div>
        )}

        {stage === 'processing' && (
          <section className="results-rise rounded-[26px] p-5" style={{ background: surface, border: `1px solid ${tk.cardBorder}`, boxShadow: tk.shadow }}>
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ background: accentSurface, border: `1px solid ${tk.primaryRing}` }}>
                <Loader2 className="animate-spin" size={22} style={{ color: tk.primary }} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold" style={{ color: tk.text }}>Preparing page {Math.max(progress.page, 1)} of {Math.max(progress.total, 1)}</p>
                <p className="mt-0.5 text-sm" style={{ color: tk.textSec }}>Shrinking and securing your pages</p>
              </div>
              <button type="button" onClick={cancelCompression} className="flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold" style={{ color: tk.textSec, background: controlSurface }}>
                <X size={15} /> Cancel
              </button>
            </div>
            <div className="mt-5 h-2 overflow-hidden rounded-full" style={{ background: tk.divider }}>
              <div className="h-full rounded-full transition-all duration-300" style={{ width: `${progress.total ? Math.max(6, Math.round((progress.page / progress.total) * 100)) : 6}%`, background: tk.gradGreen }} />
            </div>
          </section>
        )}

        {(stage === 'review' || isUploading) && compressed && (
          <div className="results-rise space-y-5">
            <CompressCard originalBytes={compressed.originalBytes} compressedBytes={compressed.pdf.size} pageCount={compressed.pageCount} />

            {compressed.pdf.size > 3 * 1024 * 1024 && (
              <p className="rounded-xl px-3 py-2 text-sm" style={{ color: tk.amber, background: warningSurface }}>
                This result is larger than 3 MB, but is within the 10 MB class limit.
              </p>
            )}

            <section>
              <label>
                {label('Course')}
                <input value={courseTitle} onChange={(event) => { setCourseTitle(event.target.value); setDuplicateError(''); }} disabled={isUploading} maxLength={160} placeholder="EEE 301 · Circuit Theory II" className="h-[54px] w-full rounded-2xl px-4 text-[15px] outline-none transition-shadow focus:shadow-[0_0_0_3px_rgba(255,104,3,.25)]" style={inputStyle} />
              </label>
              <p className="mt-1.5 text-xs" style={{ color: tk.textTer }}>Tip: put the course code first, then “·”, then the name.</p>
              {duplicateError && (
                <div className="mt-2 space-y-2">
                  <p className="text-sm" style={{ color: tk.danger }}>{duplicateError}</p>
                  {duplicateSheet?.is_mine && (
                    <button type="button" onClick={() => setCancelOpen(true)} className="min-h-11 rounded-xl px-3 text-sm font-semibold" style={{ color: warmText, background: accentSurface }}>
                      Remove the old sheet
                    </button>
                  )}
                </div>
              )}
              {title.length > 160 && <p className="mt-1.5 text-sm" style={{ color: tk.danger }}>Course title must be 160 characters or fewer.</p>}
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10.5px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Level</span>
                {context.group.duration_known && context.group.course_duration && (
                  <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[.1em]" style={{ color: warmText, background: accentSurface }}>{context.group.course_duration}-year programme</span>
                )}
              </div>
              <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${context.levels.length <= 4 ? 4 : 3}, minmax(0, 1fr))` }}>
                {context.levels.map((item) => {
                  const locked = !item.unlocked;
                  const active = level === item.level;
                  return (
                    <button
                      type="button"
                      key={item.level}
                      disabled={locked || isUploading}
                      onClick={() => { setLevel(item.level); setSession(item.suggested_session || ''); }}
                      aria-pressed={active}
                      className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl px-1 text-sm font-bold transition-all"
                      style={{
                        color: active ? '#0F0703' : locked ? tk.textTer : tk.text,
                        background: active ? tk.gradOrange : surface,
                        border: `1px ${locked ? 'dashed' : 'solid'} ${active ? 'transparent' : tk.cardBorder}`,
                        opacity: locked ? 0.55 : 1,
                        boxShadow: active ? '0 8px 18px -8px rgba(255,104,3,.8)' : 'none',
                      }}
                    >
                      {locked && <Lock size={13} />}{item.level}
                    </button>
                  );
                })}
              </div>
              {context.group.entry_year && context.group.current_level && (
                <p className="mt-2 text-xs" style={{ color: tk.textSec }}>
                  Entry {context.group.entry_year} · you are in {context.group.current_level} · later levels unlock as your class is promoted
                </p>
              )}
            </section>

            <section>
              {label('Semester')}
              <div className="grid grid-cols-2 gap-[3px] rounded-2xl p-[3px]" style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}>
                {[1, 2].map((value) => (
                  <button key={value} type="button" disabled={isUploading} onClick={() => setSemester(value)} aria-pressed={semester === value} className="min-h-11 rounded-[13px] text-sm font-bold transition-all" style={{ color: semester === value ? '#0F0703' : tk.textSec, background: semester === value ? tk.gradOrange : 'transparent', boxShadow: semester === value ? '0 6px 14px -6px rgba(255,104,3,.7)' : 'none' }}>
                    {value === 1 ? 'First' : 'Second'}
                  </button>
                ))}
              </div>
            </section>

            <section>
              {label('Result type')}
              <div data-no-swipe className="-mx-[18px] flex gap-2 overflow-x-auto px-[18px] [scrollbar-width:none]">
                {TYPES.map((item) => {
                  const active = resultType === item.id;
                  return (
                    <button key={item.id} type="button" disabled={isUploading} onClick={() => setResultType(item.id)} aria-pressed={active} className="h-10 shrink-0 rounded-full px-4 text-[13px] font-semibold" style={{ background: active ? accentSurface : surface, color: active ? warmText : tk.textSec, border: `1px solid ${active ? tk.primaryRing : tk.cardBorder}` }}>
                      {active && <Check size={13} className="mr-1 inline -mt-0.5" />}{item.label}
                    </button>
                  );
                })}
              </div>
            </section>

            <section>
              <label>
                {label('Session · auto-filled')}
                <input
                  ref={sessionInput}
                  value={session}
                  disabled={isUploading}
                  onChange={(event) => {
                    const inputValue = event.currentTarget.value;
                    const cursor = event.currentTarget.selectionStart ?? inputValue.length;
                    const digitsBeforeCursor = inputValue.slice(0, cursor).replace(/\D/g, '').length;
                    const formattedSession = formatAcademicSessionInput(inputValue);
                    sessionCaret.current = null;
                    if (formattedSession !== session) {
                      sessionCaret.current = digitsBeforeCursor > 4
                        ? digitsBeforeCursor + 1
                        : digitsBeforeCursor;
                    }
                    setSession(formattedSession);
                  }}
                  inputMode="numeric"
                  placeholder="2025/2026"
                  className="h-[54px] w-full rounded-2xl px-4 text-[15px] outline-none transition-shadow focus:shadow-[0_0_0_3px_rgba(255,104,3,.25)]"
                  style={inputStyle}
                />
              </label>
              {session && !validAcademicSession(session)
                ? <span className="mt-1.5 block text-xs" style={{ color: tk.danger }}>Use the format 2025/2026.</span>
                : <span className="mt-1.5 block text-xs" style={{ color: tk.textTer }}>Change it only when posting an older result.</span>}
            </section>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl p-3.5" style={{ background: authorised ? successSurface : controlSurface, border: `1px solid ${authorised ? tk.mint : tk.cardBorder}` }}>
              <input type="checkbox" checked={authorised} disabled={isUploading} onChange={(event) => setAuthorised(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" style={{ accentColor: tk.primary }} />
              <span className="text-sm leading-snug" style={{ color: tk.text }}>
                I am authorised to share these results with my class.
                <span className="mt-1 block text-xs" style={{ color: tk.textSec }}><Lock size={11} className="mr-1 inline -mt-0.5" style={{ color: mintText }} />Only verified members of this class can open them.</span>
              </span>
            </label>
            {errorText && <p className="rounded-xl px-3 py-2 text-sm" style={{ color: tk.danger, background: dangerSurface }}>{errorText}</p>}
          </div>
        )}

        {(stage === 'review' || isUploading) && (
          <footer className="fixed inset-x-0 bottom-0 z-40 border-t px-[18px] pb-[calc(14px+env(safe-area-inset-bottom))] pt-3" style={{ background: tk.bg, borderColor: tk.divider }}>
            <div className="mx-auto max-w-[640px]">
              {isUploading && (
                <div className="mb-3 h-1.5 overflow-hidden rounded-full" style={{ background: tk.divider }}>
                  <div className="h-full rounded-full transition-all" style={{ width: `${barWidth}%`, background: tk.gradGreen }} />
                </div>
              )}
              <p className="mb-2 truncate text-center text-xs" style={{ color: tk.textSec }}>
                {level || 'Level'} · {session || 'Session'} · {formatSemester(semester)}
              </p>
              <button type="button" disabled={!formValid || isUploading} onClick={() => void submitUpload()} className="flex h-[54px] w-full items-center justify-center gap-2 rounded-[18px] font-bold transition-opacity disabled:opacity-50" style={{ background: tk.gradOrange, color: '#0F0703', boxShadow: formValid ? '0 14px 30px -12px rgba(255,104,3,.8)' : 'none' }}>
                {isUploading ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
                {uploadLabel}
              </button>
            </div>
          </footer>
        )}

        <ConfirmDialog
          isOpen={cancelOpen}
          onClose={() => setCancelOpen(false)}
          onConfirm={() => {
            if (duplicateSheet) {
              setCancelOpen(false);
              void removeDuplicate();
            } else {
              uploadController.current?.abort();
              setCancelOpen(false);
              go('/results');
            }
          }}
          title={duplicateSheet ? 'Remove the old sheet?' : 'Leave this upload?'}
          message={duplicateSheet
            ? 'Your class will lose access to the old sheet immediately. It can be recovered for 7 days.'
            : 'The upload will stop and your class will not receive this result.'}
          type="warning"
          confirmText={duplicateSheet ? 'Remove old sheet' : 'Leave upload'}
        />
      </div>
    </div>
  );
}
