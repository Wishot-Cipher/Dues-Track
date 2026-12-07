import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ImagePlus, Loader2, Lock, Upload, X } from 'lucide-react';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import CompressCard from '@/components/results/CompressCard';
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
import { initialResultPeriod, validAcademicSession } from '@/utils/resultsFormat';
import { resultsErrorMessage } from '@/utils/resultsErrors';

type UploadStage = 'loading' | 'pick' | 'processing' | 'review' | 'checking' | 'uploading' | 'saving';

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
          const existing = await resultsService.list(groupId, { level, semester, session });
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

  return (
    <div className="mx-auto w-full max-w-[640px] px-[18px] pb-28 pt-3">
      <header className="relative mb-4 flex h-10 items-center justify-between">
        <button type="button" onClick={back} disabled={stage === 'processing'} aria-label="Back to results" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: tk.text, background: tk.card, border: `1px solid ${tk.cardBorder}` }}>
          <ChevronLeft size={20} />
        </button>
        <h1 className="absolute left-1/2 -translate-x-1/2 text-base font-bold" style={{ color: tk.text }}>Upload results</h1>
        <span className="w-10" aria-hidden="true" />
      </header>

      {stage === 'pick' && (
        <section className="rounded-[22px] border-dashed p-6 text-center" style={{ background: tk.card, border: `1px dashed ${tk.cardBorder}` }}>
          <span className="mx-auto flex h-[52px] w-[52px] items-center justify-center rounded-2xl" style={{ background: tk.primarySoft, color: tk.primary, border: `1px solid ${tk.primaryRing}` }}>
            <Camera size={23} />
          </span>
          <h2 className="mt-4 text-lg font-bold" style={{ color: tk.text }}>Add photos or a PDF</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm" style={{ color: tk.textSec }}>Photos of each page, flat and well lit. We shrink them for you. Up to 20 pages.</p>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => cameraInput.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-2xl font-semibold" style={{ background: tk.primarySoft, color: tk.primary }}>
              <Camera size={17} /> Take photos
            </button>
            <button type="button" onClick={() => filesInput.current?.click()} className="flex h-12 items-center justify-center gap-2 rounded-2xl font-semibold" style={{ background: tk.overlay, color: tk.text, border: `1px solid ${tk.cardBorder}` }}>
              <ImagePlus size={17} /> Choose files
            </button>
          </div>
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={onFilesChosen} />
          <input ref={filesInput} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={onFilesChosen} />
          {errorText && <p className="mt-4 text-sm" style={{ color: tk.danger }}>{errorText}</p>}
        </section>
      )}

      {stage === 'processing' && (
        <section className="rounded-[22px] p-5" style={{ background: tk.card, border: `1px solid ${tk.cardBorder}` }}>
          <div className="flex items-center gap-3">
            <Loader2 className="animate-spin" size={20} style={{ color: tk.primary }} />
            <div className="flex-1">
              <p className="font-bold" style={{ color: tk.text }}>Preparing page {Math.max(progress.page, 1)} of {Math.max(progress.total, 1)}</p>
              <p className="mt-1 text-sm" style={{ color: tk.textSec }}>Shrinking and securing your pages</p>
            </div>
            <button type="button" onClick={cancelCompression} className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm" style={{ color: tk.textSec, background: tk.overlay }}>
              <X size={15} /> Cancel
            </button>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full" style={{ background: tk.overlay }}>
            <div className="h-full rounded-full transition-all" style={{ width: `${progress.total ? Math.round((progress.page / progress.total) * 100) : 5}%`, background: tk.mint }} />
          </div>
        </section>
      )}

      {(stage === 'review' || isUploading) && compressed && (
        <div className="space-y-3.5">
          <CompressCard originalBytes={compressed.originalBytes} compressedBytes={compressed.pdf.size} pageCount={compressed.pageCount} />

          {compressed.pdf.size > 3 * 1024 * 1024 && (
            <p className="rounded-xl px-3 py-2 text-sm" style={{ color: tk.amber, background: tk.overlay }}>
              This result is larger than 3 MB, but is within the 10 MB class limit.
            </p>
          )}

          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Course title</span>
            <input value={courseTitle} onChange={(event) => { setCourseTitle(event.target.value); setDuplicateError(''); }} maxLength={160} placeholder="EEE 301 · Circuit Theory II" className="h-[52px] w-full rounded-2xl px-4 text-[15px] outline-none" style={{ background: tk.input, color: tk.text, border: `1px solid ${tk.inputBorder}` }} />
          </label>
          {duplicateError && (
            <div className="space-y-2">
              <p className="text-sm" style={{ color: tk.danger }}>{duplicateError}</p>
              {duplicateSheet?.is_mine && (
                <button type="button" onClick={() => setCancelOpen(true)} className="min-h-11 rounded-xl px-3 text-sm font-semibold" style={{ color: tk.primary, background: tk.primarySoft }}>
                  Remove the old sheet
                </button>
              )}
            </div>
          )}
          {title.length > 160 && <p className="text-sm" style={{ color: tk.danger }}>Course title must be 160 characters or fewer.</p>}

          <section>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Level</span>
              {context.group.duration_known && context.group.course_duration && (
                <span className="text-[11px] font-bold uppercase tracking-[.12em]" style={{ color: tk.isLight ? '#B84400' : tk.primary }}>{context.group.course_duration}-year programme</span>
              )}
            </div>
            <div
              className="grid gap-2"
              style={{ gridTemplateColumns: `repeat(${context.levels.length <= 4 ? 4 : 3}, minmax(0, 1fr))` }}
            >
              {context.levels.map((item) => {
                const locked = !item.unlocked;
                const active = level === item.level;
                return (
                  <button
                    type="button"
                    key={item.level}
                    disabled={locked || isUploading}
                    onClick={() => {
                      setLevel(item.level);
                      setSession(item.suggested_session || '');
                    }}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-1 text-sm font-semibold"
                    style={{
                      color: active ? '#0F0703' : locked ? tk.textTer : tk.text,
                      background: active ? tk.gradOrange : tk.card,
                      border: `1px ${locked ? 'dashed' : 'solid'} ${active ? 'transparent' : tk.cardBorder}`,
                      opacity: locked ? 0.55 : 1,
                    }}
                  >
                    {locked && <Lock size={14} />}{item.level}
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
            <span className="mb-2 block text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Semester</span>
            <div className="grid grid-cols-2 gap-1 rounded-2xl p-1" style={{ background: tk.card, border: `1px solid ${tk.cardBorder}` }}>
              {[1, 2].map((value) => (
                <button key={value} type="button" onClick={() => setSemester(value)} className="min-h-11 rounded-[13px] text-sm font-semibold" style={{ color: semester === value ? tk.primary : tk.textSec, background: semester === value ? tk.primarySoft : 'transparent' }}>
                  {value === 1 ? 'First' : 'Second'}
                </button>
              ))}
            </div>
          </section>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Session · auto</span>
              <input value={session} onChange={(event) => setSession(event.target.value)} maxLength={9} placeholder="2025/2026" className="h-[52px] w-full rounded-2xl px-4 text-sm outline-none" style={{ background: tk.input, color: tk.text, border: `1px solid ${tk.inputBorder}` }} />
              {session && !validAcademicSession(session) && <span className="mt-1 block text-xs" style={{ color: tk.danger }}>Use YYYY/YYYY+1.</span>}
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: tk.textTer }}>Type</span>
              <select value={resultType} onChange={(event) => setResultType(event.target.value as ResultSheet['result_type'])} className="h-[52px] w-full rounded-2xl px-4 text-sm outline-none" style={{ background: tk.input, color: tk.text, border: `1px solid ${tk.inputBorder}` }}>
                <option value="exam">Exam</option>
                <option value="mid_semester">Mid-semester</option>
                <option value="ca">CA</option>
                <option value="resit">Resit</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>

          <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3" style={{ background: tk.overlay }}>
            <input type="checkbox" checked={authorised} onChange={(event) => setAuthorised(event.target.checked)} className="h-5 w-5 shrink-0" style={{ accentColor: tk.primary }} />
            <span className="text-sm" style={{ color: tk.text }}>I am authorised to share these results with my class.</span>
          </label>
          {errorText && <p className="rounded-xl px-3 py-2 text-sm" style={{ color: tk.danger, background: tk.overlay }}>{errorText}</p>}
        </div>
      )}

      {isUploading && (
        <div className="mt-4 rounded-2xl p-4" style={{ background: tk.card, border: `1px solid ${tk.cardBorder}` }}>
          <p className="text-sm font-semibold" style={{ color: tk.text }}>
            {stage === 'checking' ? 'Checking' : stage === 'uploading' ? `Uploading ${uploadPercent}%` : 'Saving'}
          </p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: tk.overlay }}>
            <div className="h-full rounded-full transition-all" style={{ width: stage === 'checking' ? '8%' : stage === 'saving' ? '100%' : `${uploadPercent}%`, background: tk.mint }} />
          </div>
        </div>
      )}

      {(stage === 'review' || isUploading) && (
        <footer className="fixed inset-x-0 bottom-0 z-40 border-t px-[18px] pb-[calc(14px+env(safe-area-inset-bottom))] pt-3" style={{ background: tk.bg, borderColor: tk.divider }}>
          <div className="mx-auto flex max-w-[640px] items-center gap-3">
            <button type="button" disabled={!formValid || isUploading} onClick={() => void submitUpload()} className="flex h-[54px] flex-1 items-center justify-center gap-2 rounded-[18px] font-bold disabled:opacity-50" style={{ background: tk.gradOrange, color: '#0F0703' }}>
              {isUploading ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
              {stage === 'checking' ? 'Checking' : stage === 'uploading' ? `Uploading ${uploadPercent}%` : stage === 'saving' ? 'Saving' : 'Upload to my class'}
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
  );
}
