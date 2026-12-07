import { getPdfJs } from '@/utils/pdfjs';

const MAX_PAGES = 20;
const MAX_BYTES = 10 * 1024 * 1024;
const COMPRESSION_TARGET = 8 * 1024 * 1024;
const SOURCE_MAX_SIDE = 3000;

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

async function loadSourcePages(
  files: File[],
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal,
) {
  const pages: Blob[] = [];

  for (const file of files) {
    assertNotAborted(signal);
    if (file.type === 'application/pdf') {
      const pdfjs = await getPdfJs();
      const pdfDocument = await pdfjs.getDocument({
        data: await file.arrayBuffer(),
        isEvalSupported: false,
      }).promise;
      if (pages.length + pdfDocument.numPages > MAX_PAGES) {
        await pdfDocument.destroy();
        throw new ResultsCompressionError('Up to 20 pages per sheet.');
      }
      try {
        for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
          assertNotAborted(signal);
          const page = await pdfDocument.getPage(pageNumber);
          const base = page.getViewport({ scale: 1 });
          const scale = Math.min(4, SOURCE_MAX_SIDE / Math.max(base.width, base.height));
          const viewport = page.getViewport({ scale });
          const canvas = createCanvas(viewport.width, viewport.height);
          const context = canvas.getContext('2d');
          if (!context) throw new ResultsCompressionError('Could not prepare this PDF page.');
          try {
            await page.render({ canvas, canvasContext: context, viewport }).promise;
            pages.push(await canvasToJpeg(canvas, SOURCE_MAX_SIDE, 0.94));
          } finally {
            canvas.width = 0;
            canvas.height = 0;
            page.cleanup();
          }
          onProgress({ page: pages.length, total: pages.length + pdfDocument.numPages - pageNumber });
        }
      } finally {
        await pdfDocument.destroy();
      }
      continue;
    }

    if (!file.type.startsWith('image/')) {
      throw new ResultsCompressionError('Choose photos or a PDF file.');
    }
    if (pages.length >= MAX_PAGES) {
      throw new ResultsCompressionError('Up to 20 pages per sheet.');
    }
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, SOURCE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = createCanvas(bitmap.width * scale, bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      throw new ResultsCompressionError('Could not prepare this photo.');
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    try {
      pages.push(await canvasToJpeg(canvas, SOURCE_MAX_SIDE, 0.94));
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
    onProgress({ page: pages.length, total: Math.max(files.length, pages.length) });
  }

  if (pages.length === 0) throw new ResultsCompressionError('Choose at least one photo or PDF.');
  if (pages.length > MAX_PAGES) throw new ResultsCompressionError('Up to 20 pages per sheet.');
  return pages;
}

function canvasToJpeg(canvas: HTMLCanvasElement, maxSide: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  const output = createCanvas(canvas.width * scale, canvas.height * scale);
  const context = output.getContext('2d');
  if (!context) return Promise.reject(new ResultsCompressionError('Could not compress this page.'));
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

async function recompressPage(page: Blob, maxSide: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(page);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = createCanvas(bitmap.width * scale, bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new ResultsCompressionError('Could not compress this page.');
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  try {
    return await canvasToJpeg(canvas, maxSide, quality);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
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
  if (files.length === 1 && files[0].type === 'application/pdf' && files[0].size <= MAX_BYTES) {
    assertNotAborted(signal);
    const data = await files[0].arrayBuffer();
    const pdfjs = await getPdfJs();
    const pdfDocument = await pdfjs.getDocument({ data: data.slice(0), isEvalSupported: false }).promise;
    try {
      if (pdfDocument.numPages < 1) {
        throw new ResultsCompressionError('This PDF does not contain any pages.');
      }
      if (pdfDocument.numPages > MAX_PAGES) {
        throw new ResultsCompressionError('Up to 20 pages per sheet.');
      }
      assertNotAborted(signal);
      onProgress({ page: pdfDocument.numPages, total: pdfDocument.numPages });
      const pdf = new Blob([data], { type: 'application/pdf' });
      return {
        pdf,
        pages: [],
        pageCount: pdfDocument.numPages,
        originalBytes,
        contentHash: await hashBlob(pdf),
      };
    } finally {
      await pdfDocument.destroy();
    }
  }

  const sources = await loadSourcePages(files, onProgress, signal);

  const attempts = [
    { quality: 0.88, maxSide: 3000 },
    { quality: 0.82, maxSide: 2800 },
    { quality: 0.76, maxSide: 2600 },
    { quality: 0.70, maxSide: 2400 },
    { quality: 0.64, maxSide: 2200 },
  ];
  let pages = sources;
  for (let index = -1; index < attempts.length; index += 1) {
    assertNotAborted(signal);
    if (index >= 0) {
      const attempt = attempts[index];
      pages = [];
      for (const [pageIndex, source] of sources.entries()) {
        assertNotAborted(signal);
        pages.push(await recompressPage(source, attempt.maxSide, attempt.quality));
        onProgress({ page: pageIndex + 1, total: sources.length });
      }
    }
    const pdf = await createPdf(pages);
    if (pdf.size <= COMPRESSION_TARGET || index === attempts.length - 1) {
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

  throw new ResultsCompressionError('Could not compress this result. Try fewer pages.');
}
