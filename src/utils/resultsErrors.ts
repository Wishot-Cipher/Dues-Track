import { ResultsError } from '@/services/resultsService';

export function resultsErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ResultsError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 404) return 'This result is no longer available.';
    if (error.status !== undefined && error.status >= 500) {
      return 'Results are temporarily unavailable. Please try again in a moment.';
    }
    return error.message;
  }
  if (error instanceof TypeError) {
    return 'Check your internet connection and try again.';
  }
  return fallback;
}
