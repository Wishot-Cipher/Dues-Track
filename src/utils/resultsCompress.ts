import { getPdfJs } from '@/utils/pdfjs';

const MAX_PAGES = 20;
const MAX_BYTES = 10 * 1024 * 1024;
const COMPRESSION_TARGET = 3 * 1024 * 1024;

export interface CompressionProgress {
  page: number;
  total: number;
}

export interface CompressedResults {
  pdf: Blob;
  pages: Blob[];
  pageCount: number;
  originalBytes: number;
  contentHash: string;
}

export class ResultsCompressionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResultsCompressionError';
  }
}

function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Compression cancelled.', 'AbortError');
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

async function loadSourceCanvases(
  files: File[],
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal,
) {
  const canvases: HTMLCanvasElement[] = [];
  const total = files.reduce((count, file) => count + (file.type === 'application/pdf' ? 0 : 1), 0);

  try {
    for (const file of files) {
      assertNotAborted(signal);
      if (file.type === 'application/pdf') {
        const pdfjs = await getPdfJs();
        const pdfDocument = await pdfjs.getDocument({
          data: await file.arrayBuffer(),
          isEvalSupported: false,
        }).promise;
        if (canvases.length + pdfDocument.numPages > MAX_PAGES) {
          await pdfDocument.destroy();
          throw new ResultsCompressionError('Up to 20 pages per sheet.');
        }
        try {
          for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
            assertNotAborted(signal);
            const page = await pdfDocument.getPage(pageNumber);
            const base = page.getViewport({ scale: 1 });
            const scale = Math.min(1, 1600 / Math.max(base.width, base.height));
            const viewport = page.getViewport({ scale });
            const canvas = createCanvas(viewport.width, viewport.height);
            const context = canvas.getContext('2d');
            if (!context) throw new ResultsCompressionError('Could not prepare this PDF page.');
            await page.render({ canvas, canvasContext: context, viewport }).promise;
            canvases.push(canvas);
            page.cleanup();
            onProgress({ page: canvases.length, total: Math.max(total, canvases.length) });
          }
        } finally {
          await pdfDocument.destroy();
        }
        continue;
      }

      if (!file.type.startsWith('image/')) {
        throw new ResultsCompressionError('Choose photos or a PDF file.');
      }
      if (canvases.length >= MAX_PAGES) {
        throw new ResultsCompressionError('Up to 20 pages per sheet.');
      }
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = createCanvas(bitmap.width * scale, bitmap.height * scale);
      const context = canvas.getContext('2d');
      if (!context) {
        bitmap.close();
        throw new ResultsCompressionError('Could not prepare this photo.');
      }
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      canvases.push(canvas);
      onProgress({ page: canvases.length, total: Math.max(total, canvases.length) });
    }

    if (canvases.length === 0) throw new ResultsCompressionError('Choose at least one photo or PDF.');
    if (canvases.length > MAX_PAGES) throw new ResultsCompressionError('Up to 20 pages per sheet.');
    return canvases;
  } catch (error) {
    canvases.forEach((canvas) => {
      canvas.width = 0;
      canvas.height = 0;
    });
    throw error;
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement, maxSide: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  const output = createCanvas(canvas.width * scale, canvas.height * scale);
  const context = output.getContext('2d');
  if (!context) return Promise.reject(new ResultsCompressionError('Could not compress this page.'));
  context.filter = 'grayscale(100%) contrast(1.05)';
  context.drawImage(canvas, 0, 0, output.width, output.height);
  return new Promise((resolve, reject) => {
    output.toBlob((blob) => {
      output.width = 0;
      output.height = 0;
      if (blob) resolve(blob);
      else reject(new ResultsCompressionError('Could not compress this page.'));
    }, 'image/jpeg', quality);
  });
}

async function createPdf(pageImages: Blob[]): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (const image of pageImages) {
    const bitmap = await createImageBitmap(image);
    const width = bitmap.width * 0.264583;
    const height = bitmap.height * 0.264583;
    if (!pdf) {
      pdf = new jsPDF({
        orientation: width > height ? 'landscape' : 'portrait',
        unit: 'mm',
        format: [width, height],
        compress: true,
      });
    } else {
      pdf.addPage([width, height], width > height ? 'landscape' : 'portrait');
    }
    bitmap.close();
    const bytes = new Uint8Array(await image.arrayBuffer());
    pdf.addImage(bytes, 'JPEG', 0, 0, width, height, undefined, 'FAST');
  }
  if (!pdf) throw new ResultsCompressionError('No pages were prepared.');
  return pdf.output('blob');
}

async function hashBlob(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function buildPdfFromPageImages(
  pages: Blob[],
  originalBytes: number,
): Promise<CompressedResults> {
  if (pages.length === 0) throw new ResultsCompressionError('Keep at least one page.');
  const pdf = await createPdf(pages);
  if (pdf.size > MAX_BYTES) {
    throw new ResultsCompressionError('Still over 10 MB after shrinking. Try fewer pages.');
  }
  return {
    pdf,
    pages,
    pageCount: pages.length,
    originalBytes,
    contentHash: await hashBlob(pdf),
  };
}

export async function compressResultFiles(
  files: File[],
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal,
): Promise<CompressedResults> {
  if (files.length === 0) throw new ResultsCompressionError('Choose at least one photo or PDF.');
  const originalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const sources = await loadSourceCanvases(files, onProgress, signal);

  try {
    for (const attempt of [
      { quality: 0.65, maxSide: 1600 },
      { quality: 0.5, maxSide: 1400 },
      { quality: 0.4, maxSide: 1200 },
    ]) {
      assertNotAborted(signal);
      const pages: Blob[] = [];
      for (const [index, source] of sources.entries()) {
        assertNotAborted(signal);
        pages.push(await canvasToJpeg(source, attempt.maxSide, attempt.quality));
        onProgress({ page: index + 1, total: sources.length });
      }
      const pdf = await createPdf(pages);
      if (pdf.size <= COMPRESSION_TARGET || attempt.quality === 0.4) {
        if (pdf.size > MAX_BYTES) {
          throw new ResultsCompressionError('Still over 10 MB after shrinking. Try fewer pages.');
        }
        return {
          pdf,
          pages,
          pageCount: pages.length,
          originalBytes,
          contentHash: await hashBlob(pdf),
        };
      }
    }
  } finally {
    sources.forEach((canvas) => {
      canvas.width = 0;
      canvas.height = 0;
    });
  }

  throw new ResultsCompressionError('Could not compress this result. Try fewer pages.');
}
