import { INVALID_MEMBER_SESSION_EVENT } from '@/utils/sessionEvents';

const ENDPOINT = '/api/notifications';

export class ResultsError extends Error {
  public code?: string;
  public status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'ResultsError';
    this.code = code;
    this.status = status;
  }
}

export interface ResultsContext {
  ok: true;
  group: {
    id: string;
    name: string;
    short_name: string | null;
    entry_year: number | null;
    current_level: string | null;
    course_duration: number | null;
    duration_known: boolean;
    graduation_year: number | null;
    is_graduated: boolean;
  };
  access: {
    can_view: boolean;
    can_upload: boolean;
    can_manage: boolean;
    can_moderate: boolean;
    role: 'manager' | 'uploader' | 'member';
  };
  levels: { level: string; number: number; unlocked: boolean; suggested_session: string | null }[];
  periods: {
    level: string;
    semester: number;
    session_label: string;
    sheets: number;
    bytes: number;
    last_posted: string;
  }[];
  storage: { used_bytes: number; quota_bytes: number; sheet_count: number };
  limits: { max_file_bytes: number };
}

export interface ResultSheet {
  id: string;
  title: string;
  course_code: string | null;
  level: string;
  semester: number;
  session_label: string;
  result_type: 'exam' | 'mid_semester' | 'ca' | 'resit' | 'other';
  size_bytes: number;
  page_count: number | null;
  note: string | null;
  posted_at: string;
  uploaded_by_name: string | null;
  is_mine: boolean;
  archived_at: string | null;
}

export type ResultReportCategory = 'incorrect_results' | 'inappropriate_content';

export interface ResultReport {
  id: string;
  sheet_id: string;
  sheet_title: string;
  level: string;
  semester: number;
  session_label: string;
  category: ResultReportCategory;
  details: string;
  status: 'open';
  created_at: string;
  reporter_name: string | null;
  sheet_removed: boolean;
}

interface ApiResponse {
  ok?: boolean;
  error?: string;
  code?: string;
}

async function request<T>(
  op: string,
  body: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const storedValue = (key: string) => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  const token = storedValue('pvx_jwt');
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ action: 'results', op, ...body }),
    signal,
  });

  let data: ApiResponse = {};
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      data = parsed as ApiResponse;
    }
  } catch {
    // The status code below still reports an invalid or empty API response.
  }

  if (response.status === 401) {
    window.dispatchEvent(new CustomEvent(INVALID_MEMBER_SESSION_EVENT, {
      detail: { orgSlug: storedValue('pvx_org_slug') },
    }));
  }
  if (!response.ok || data.ok === false) {
    throw new ResultsError(
      data.error || 'Something went wrong. Try again.',
      data.code,
      response.status,
    );
  }
  if (data.ok !== true) throw new ResultsError('The server returned an invalid response.', undefined, response.status);
  return data as unknown as T;
}

export const resultsService = {
  context(groupId: string) {
    return request<ResultsContext>('context', { groupId });
  },
  list(
    groupId: string,
    filters: { level?: string; semester?: number; session?: string; archived?: 'active' | 'archived' | 'all' } = {},
  ) {
    return request<{ ok: true; sheets: ResultSheet[]; archived_count: number }>('list', { groupId, ...filters });
  },
  archive(sheetId: string, archive = true) {
    return request<{ ok: true; archived: boolean }>('archive', { sheetId, archive });
  },
  archiveSession(groupId: string, session: string, archive = true) {
    return request<{ ok: true; changed: number }>('archive-session', { groupId, session, archive });
  },
  signUpload(input: {
    groupId: string;
    level: string;
    semester: number;
    session: string;
    sizeBytes: number;
  }, signal?: AbortSignal) {
    return request<{
      ok: true;
      sheetId: string;
      objectKey: string;
      uploadUrl: string;
      uploadHeaders: Record<string, string>;
      expiresInSeconds: number;
    }>('sign-upload', input, signal);
  },
  register(input: {
    groupId: string;
    sheetId: string;
    objectKey: string;
    title: string;
    courseCode: string | null;
    level: string;
    semester: number;
    session: string;
    resultType: ResultSheet['result_type'];
    sizeBytes: number;
    originalSizeBytes: number;
    pageCount: number;
    contentHash: string;
    note: string | null;
  }, signal?: AbortSignal) {
    return request<{ ok: true; sheet_id: string }>('register', input, signal);
  },
  signDownload(sheetId: string, accessAction: 'view' | 'download' = 'view') {
    return request<{
      ok: true;
      url: string;
      expiresInSeconds: number;
      title: string;
      level: string;
      semester: number;
      session: string;
      watermark: { name: string | null; reg: string | null };
    }>('sign-download', { sheetId, accessAction });
  },
  delete(sheetId: string) {
    return request<{ ok: true }>('delete', { sheetId });
  },
  signReplacement(sheetId: string) {
    return request<{
      ok: true;
      uploadId: string;
      objectKey: string;
      uploadUrl: string;
      uploadHeaders: Record<string, string>;
      expiresInSeconds: number;
    }>('sign-replacement', { sheetId });
  },
  discardReplacement(sheetId: string, uploadId: string) {
    return request<{ ok: true }>('discard-replacement', { sheetId, uploadId });
  },
  updateSheet(input: {
    sheetId: string;
    title: string;
    courseCode: string | null;
    level: string;
    semester: number;
    session: string;
    resultType: ResultSheet['result_type'];
    note: string | null;
    uploadId?: string;
    originalSizeBytes?: number;
    pageCount?: number;
    contentHash?: string;
  }) {
    return request<{ ok: true; cleanupPending?: boolean }>('update-sheet', input);
  },
  report(input: {
    sheetId: string;
    category: ResultReportCategory;
    details: string;
  }) {
    return request<{ ok: true; report_id: string }>('report', input);
  },
  listReports(groupId: string) {
    return request<{ ok: true; reports: ResultReport[] }>('list-reports', { groupId });
  },
  resolveReport(reportId: string, resolution: 'resolved' | 'dismissed') {
    return request<{ ok: true }>('resolve-report', { reportId, resolution });
  },
};

export function uploadResultFile(
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const cleanup = () => signal?.removeEventListener('abort', abort);
    const abort = () => xhr.abort();
    if (signal?.aborted) {
      reject(new ResultsError('Upload was cancelled.'));
      return;
    }
    signal?.addEventListener('abort', abort, { once: true });
    xhr.open('PUT', url);
    const sentHeaders = new Set<string>();
    Object.entries(headers).forEach(([name, value]) => {
      const normalizedName = name.toLowerCase();
      if (normalizedName === 'content-length' || normalizedName === 'host' || sentHeaders.has(normalizedName)) return;
      xhr.setRequestHeader(name, value);
      sentHeaders.add(normalizedName);
    });
    if (!sentHeaders.has('content-type')) xhr.setRequestHeader('Content-Type', 'application/pdf');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new ResultsError(
        xhr.status === 403
          ? 'R2 rejected the signed upload (403). Check the bucket write permission and upload signature.'
          : `Upload failed (HTTP ${xhr.status}). Please try again.`,
        undefined,
        xhr.status,
      ));
    };
    xhr.onerror = () => {
      cleanup();
      reject(new ResultsError('The upload was blocked before a response could be read. Check your connection and the R2 bucket CORS policy.'));
    };
    xhr.onabort = () => { cleanup(); reject(new ResultsError('Upload was cancelled.')); };
    xhr.send(file);
  });
}
