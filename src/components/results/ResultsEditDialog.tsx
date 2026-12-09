import { useMemo, useRef, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { useThemeTokens } from '@/hooks/useThemeTokens';
import { useToast } from '@/hooks/useToast';
import {
  resultsService, uploadResultFile, type ResultSheet, type ResultsContext,
} from '@/services/resultsService';
import { compressResultFiles, ResultsCompressionError, type CompressedResults, type CompressionProgress } from '@/utils/resultsCompress';
import { formatAcademicSessionInput, validAcademicSession } from '@/utils/resultsFormat';
import {
  COURSE_NAME_MAX, cleanCourseName, composeSheetTitle, normalizeCourseCode, splitSheetTitle, validCourseCode,
} from '@/utils/resultsCourse';
import { resultsErrorMessage } from '@/utils/resultsErrors';
import ProfessionalDropdown from '@/components/ui/ProfessionalDropdown';

interface ResultsEditDialogProps {
  sheet: ResultSheet;
  levels: ResultsContext['levels'];
  onClose: () => void;
  onSaved: () => void;
}

const TYPES: Array<{ id: ResultSheet['result_type']; label: string }> = [
  { id: 'exam', label: 'Exam' },
  { id: 'mid_semester', label: 'Mid-semester' },
  { id: 'ca', label: 'CA' },
  { id: 'resit', label: 'Resit' },
  { id: 'other', label: 'Other' },
];

export default function ResultsEditDialog({ sheet, levels, onClose, onSaved }: ResultsEditDialogProps) {
  const tk = useThemeTokens();
  const toast = useToast();
  const surface = tk.isLight ? '#FFFFFF' : '#1B100B';
  const fieldSurface = tk.isLight ? '#FFFFFF' : '#261811';
  const controlSurface = tk.isLight ? '#F6F1EA' : '#2A1B14';
  const accentSurface = tk.isLight ? '#FFF1E5' : '#44220F';
  const fileInput = useRef<HTMLInputElement>(null);
  // Older sheets keep the code inside the title; split it so each part lands in its own box.
  const initialCourse = useMemo(() => splitSheetTitle(sheet.title, sheet.course_code), [sheet.title, sheet.course_code]);
  const [courseCode, setCourseCode] = useState(initialCourse.code);
  const [courseName, setCourseName] = useState(initialCourse.name);
  const [level, setLevel] = useState(sheet.level);
  const [semester, setSemester] = useState(sheet.semester);
  const [session, setSession] = useState(sheet.session_label);
  const [resultType, setResultType] = useState(sheet.result_type);
  const [note, setNote] = useState(sheet.note || '');
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<CompressionProgress>({ page: 0, total: 0 });
  const [uploadPercent, setUploadPercent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const availableLevels = useMemo(
    () => [...new Set([sheet.level, ...levels.map((item) => item.level)])],
    [levels, sheet.level],
  );
  const inputStyle = { background: fieldSurface, color: tk.text, border: `1px solid ${tk.inputBorder}` };
  const codeNow = normalizeCourseCode(courseCode);
  const codeInvalid = Boolean(courseCode.trim()) && !validCourseCode(codeNow);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    const code = normalizeCourseCode(courseCode);
    const name = cleanCourseName(courseName);
    const title = composeSheetTitle(code, name);
    if (code && !validCourseCode(code)) {
      setError('Use a course code with letters and numbers, like EEE 301.');
      return;
    }
    if (title.length < 2) {
      setError('Add a course code or a course title.');
      return;
    }
    if (name.length > COURSE_NAME_MAX || title.length > 160) {
      setError(`Course title must be ${COURSE_NAME_MAX} characters or fewer.`);
      return;
    }
    if (!validAcademicSession(session)) {
      setError('Enter an academic session such as 2025/2026.');
      return;
    }
    setBusy(true);
    try {
      let compressed: CompressedResults | null = null;
      if (files.length > 0) {
        compressed = await compressResultFiles(files, setProgress);
      }

      if (compressed) {
        const signed = await resultsService.signReplacement(sheet.id);
        try {
          await uploadResultFile(signed.uploadUrl, signed.uploadHeaders, compressed.pdf, setUploadPercent);
        } catch (uploadError) {
          let cleanupWarning = '';
          try {
            await resultsService.discardReplacement(sheet.id, signed.uploadId);
          } catch {
            cleanupWarning = ' Temporary upload cleanup could not be confirmed.';
          }
          throw new Error(`${resultsErrorMessage(uploadError, 'Could not upload the replacement file.')}${cleanupWarning}`);
        }
        const result = await resultsService.updateSheet({
          sheetId: sheet.id,
          title,
          courseCode: code || null,
          level,
          semester,
          session,
          resultType,
          note: note.trim() || null,
          uploadId: signed.uploadId,
          originalSizeBytes: compressed.originalBytes,
          pageCount: compressed.pageCount,
          contentHash: compressed.contentHash,
        });
        if (result.cleanupPending) {
          toast.error('Changes saved, but the previous file could not be removed from storage. Please notify an administrator.');
        } else {
          toast.success('Result updated.');
        }
      } else {
        await resultsService.updateSheet({
          sheetId: sheet.id,
          title,
          courseCode: code || null,
          level,
          semester,
          session,
          resultType,
          note: note.trim() || null,
        });
        toast.success('Result details updated.');
      }
      onSaved();
    } catch (submitError) {
      const message = submitError instanceof ResultsCompressionError
        ? submitError.message
        : resultsErrorMessage(submitError, 'Could not save these changes.');
      setError(message);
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
        className="max-h-[85dvh] w-full max-w-[560px] overflow-y-auto rounded-2xl p-5 shadow-2xl"
        style={{ background: surface, border: `1px solid ${tk.cardBorder}` }}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold" style={{ color: tk.text }}>Edit result</h2>
            <p className="mt-1 text-sm" style={{ color: tk.textSec }}>Update its details or replace the PDF.</p>
          </div>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Close edit form" className="flex h-9 w-9 items-center justify-center rounded-full" style={{ color: tk.textSec, background: controlSurface }}>
            <X size={18} />
          </button>
        </div>

        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold" style={{ color: tk.textSec }}>
              Course code
              <input
                maxLength={20}
                value={courseCode}
                onChange={(event) => setCourseCode(event.target.value.toUpperCase())}
                onBlur={() => setCourseCode(normalizeCourseCode(courseCode))}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                placeholder="EEE 301"
                className="mt-1.5 h-11 w-full rounded-xl px-3 text-sm font-bold tracking-[.04em]"
                style={inputStyle}
              />
            </label>
            <div className="text-xs font-semibold" style={{ color: tk.textSec }}>
              Level
              <div className="mt-1.5">
                <ProfessionalDropdown
                  value={level}
                  onChange={(next) => setLevel(String(next))}
                  options={availableLevels.map((item) => ({ value: item, label: item }))}
                  placeholder="Level"
                />
              </div>
            </div>
          </div>
          {codeInvalid && <p className="-mt-1 text-xs font-medium" style={{ color: tk.danger }}>Use letters and numbers, like EEE 301.</p>}
          <label className="text-xs font-semibold" style={{ color: tk.textSec }}>
            Course title <span className="font-normal">(optional)</span>
            <input maxLength={COURSE_NAME_MAX} value={courseName} onChange={(event) => setCourseName(event.target.value)} placeholder="Circuit Theory II" className="mt-1.5 h-11 w-full rounded-xl px-3 text-sm" style={inputStyle} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div className="text-xs font-semibold" style={{ color: tk.textSec }}>
              Semester
              <div className="mt-1.5">
                <ProfessionalDropdown
                  value={String(semester)}
                  onChange={(next) => setSemester(Number(next))}
                  options={[1, 2, 3].map((item) => ({ value: String(item), label: item === 1 ? 'First' : item === 2 ? 'Second' : 'Third' }))}
                  placeholder="Semester"
                />
              </div>
            </div>
            <div className="text-xs font-semibold" style={{ color: tk.textSec }}>
              Result type
              <div className="mt-1.5">
                <ProfessionalDropdown
                  value={resultType}
                  onChange={(next) => setResultType(String(next) as ResultSheet['result_type'])}
                  options={TYPES.map((item) => ({ value: item.id, label: item.label }))}
                  placeholder="Result type"
                />
              </div>
            </div>
          </div>
          <label className="text-xs font-semibold" style={{ color: tk.textSec }}>
            Academic session
            <input
              required
              inputMode="numeric"
              maxLength={9}
              value={session}
              onChange={(event) => setSession(formatAcademicSessionInput(event.target.value))}
              placeholder="2025/2026"
              className="mt-1.5 h-11 w-full rounded-xl px-3 text-sm"
              style={inputStyle}
            />
          </label>
          <label className="text-xs font-semibold" style={{ color: tk.textSec }}>
            Note <span className="font-normal">(optional)</span>
            <textarea maxLength={300} rows={2} value={note} onChange={(event) => setNote(event.target.value)} className="mt-1.5 w-full rounded-xl p-3 text-sm" style={inputStyle} />
          </label>
        </div>

        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            setFiles(Array.from(event.currentTarget.files || []));
            event.currentTarget.value = '';
          }}
        />
        <div className="mt-4 rounded-xl p-3" style={{ background: controlSurface, border: `1px solid ${tk.cardBorder}` }}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold" style={{ color: tk.text }}>Replace PDF <span className="font-normal">(optional)</span></p>
              <p className="mt-0.5 truncate text-xs" style={{ color: tk.textSec }}>
                {files.length ? `${files.length} file${files.length === 1 ? '' : 's'} selected` : 'Current file stays unless you choose pages.'}
              </p>
            </div>
            <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="flex h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50" style={{ color: tk.isLight ? '#9C3C00' : '#FFD2B4', background: accentSurface }}>
              <Upload size={16} /> Choose
            </button>
          </div>
          {busy && progress.total > 0 && (
            <p className="mt-2 text-xs" style={{ color: tk.textSec }}>
              {uploadPercent > 0 ? `Uploading ${uploadPercent}%` : `Preparing page ${progress.page} of ${progress.total}`}
            </p>
          )}
        </div>
        {error && <p role="alert" className="mt-3 text-sm font-medium" style={{ color: tk.danger }}>{error}</p>}
        <div className="mt-5 flex gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="h-11 flex-1 rounded-xl font-semibold disabled:opacity-50" style={{ color: tk.textSec, background: controlSurface }}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl font-bold disabled:opacity-60" style={{ background: tk.gradOrange, color: '#0F0703' }}>
            {busy ? <><Loader2 size={17} className="animate-spin" /> Saving…</> : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
