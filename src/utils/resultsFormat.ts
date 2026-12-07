import type { ResultSheet, ResultsContext } from '@/services/resultsService';

export function formatResultBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatSemester(semester: number): string {
  return semester === 1 ? 'First semester' : semester === 2 ? 'Second semester' : 'Third semester';
}

export function formatResultType(type: ResultSheet['result_type']): string {
  const labels: Record<ResultSheet['result_type'], string> = {
    exam: 'Exam',
    mid_semester: 'Mid-semester',
    ca: 'CA',
    resit: 'Resit',
    other: 'Other',
  };
  return labels[type];
}

export function formatPostedDate(value: string, now = Date.now()): string {
  const postedAt = new Date(value).getTime();
  if (!Number.isFinite(postedAt)) return '';
  const days = Math.max(0, Math.floor((now - postedAt) / 86_400_000));
  if (days < 14) {
    if (days === 0) return 'Today';
    if (days === 1) return '1 day ago';
    return `${days} days ago`;
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(postedAt);
}

export function initialResultPeriod(context: ResultsContext) {
  const first = context.periods[0];
  if (first) {
    return { level: first.level, session: first.session_label, semester: first.semester };
  }
  const level = context.group.current_level || context.levels[context.levels.length - 1]?.level || '';
  const suggested = context.levels.find((item) => item.level === level)?.suggested_session;
  return { level, session: suggested || '', semester: 1 };
}

export function relativeSmallerPercent(originalBytes: number, compressedBytes: number): number {
  if (originalBytes <= 0 || compressedBytes >= originalBytes) return 0;
  return Math.round((1 - compressedBytes / originalBytes) * 100);
}

export function validAcademicSession(value: string): boolean {
  const match = /^(\d{4})\/(\d{4})$/.exec(value);
  return Boolean(match && Number(match[2]) === Number(match[1]) + 1);
}

export function formatAcademicSessionInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return digits.length > 4 ? `${digits.slice(0, 4)}/${digits.slice(4)}` : digits;
}
