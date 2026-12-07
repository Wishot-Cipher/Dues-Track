import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let pdfJsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

export async function getPdfJs() {
  pdfJsPromise ??= import('pdfjs-dist');
  const pdfjs = await pdfJsPromise;
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  return pdfjs;
}
