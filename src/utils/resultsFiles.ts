import { ResultsError, resultsService } from '@/services/resultsService';

export async function fetchResultPdf(sheetId: string, accessAction: 'view' | 'download' = 'view') {
  const signed = await resultsService.signDownload(sheetId, accessAction);
  const response = await fetch(signed.url);
  if (!response.ok) throw new ResultsError('Could not open this result.', undefined, response.status);
  return { bytes: await response.arrayBuffer(), signed };
}

export async function downloadResultPdf(input: {
  id: string;
  title: string;
  courseCode?: string | null;
  level: string;
  session: string;
}) {
  const signed = await resultsService.signDownload(input.id, 'download');
  const response = await fetch(signed.url);
  if (!response.ok) throw new ResultsError('Could not download this result.', undefined, response.status);
  const file = await response.blob();
  const url = URL.createObjectURL(file);
  const name = (input.courseCode || input.title)
    .replace(/[\\/:*?"<>|]/g, '-')
    .trim();
  const session = input.session.replace(/\//g, '-');
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${name}-${input.level}-${session}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
