import { getPdfJs } from '@/utils/pdfjs';

const MAX_PAGES = 20;
const MAX_BYTES = 10 * 1024 * 1024;
// Target for a whole sheet. Phone photos of paper turn into clean, near-white grayscale pages that
// stay sharp at 1600-2000 px on the long edge (about 190-240 dpi on A4), so a typical 8-10 page
// sheet lands around 2-3 MB instead of 39 MB. PDFs already under PASSTHROUGH_BYTES are kept as is.
const COMPRESSION_TARGET = 3 * 1024 * 1024;
const PASSTHROUGH_BYTES = 1.5 * 1024 * 1024;
const SOURCE_MAX_SIDE = 2400;
const SOURCE_QUALITY = 0.92;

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
            pages.push(await encodeSource(canvas));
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
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    try {
      pages.push(await encodeSource(canvas));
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

/**
 * Makes a photographed page look like a scan: grayscale, paper pushed to white, ink kept dark.
 * White point = the brightest busy part of the histogram (the paper), black point = the darkest 0.5%.
 * Flat white backgrounds are what make the JPEG small without touching the text, so quality stays
 * high where it matters. Skipped (page left as is) if the page has too little contrast to judge.
 */
function enhanceDocument(canvas: HTMLCanvasElement): void {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;
  let image: ImageData;
  try {
    image = context.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return; // very large page or restricted memory: keep the colour page
  }
  const data = image.data;
  const histogram = new Uint32Array(256);
  const pixels = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const luma = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
    histogram[luma | 0] += 1;
  }

  let black = 0;
  for (let acc = 0, v = 0; v < 256; v += 1) {
    acc += histogram[v];
    if (acc >= pixels * 0.005) { black = v; break; }
  }
  let peak = 128;
  for (let v = 128; v < 256; v += 1) if (histogram[v] > histogram[peak]) peak = v;
  const white = Math.min(255, Math.round(peak * 0.97));
  if (white - black < 50) return;

  const scale = 255 / (white - black);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) lut[v] = (v - black) * scale;
  for (let i = 0; i < data.length; i += 4) {
    const gray = lut[((data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000) | 0];
    data[i] = gray;
    data[i + 1] = gray;
    data[i + 2] = gray;
  }
  context.putImageData(image, 0, 0);
}

/** First encode of a page: clean it up once, then keep a high-quality JPEG to resize from. */
async function encodeSource(canvas: HTMLCanvasElement): Promise<Blob> {
  enhanceDocument(canvas);
  return canvasToJpeg(canvas, SOURCE_MAX_SIDE, SOURCE_QUALITY);
}

function canvasToJpeg(canvas: HTMLCanvasElement, maxSide: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  const output = createCanvas(canvas.width * scale, canvas.height * scale);
  const context = output.getContext('2d');
  if (!context) return Promise.reject(new ResultsCompressionError('Could not compress this page.'));
  context.imageSmoothingQuality = 'high';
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
  context.imageSmoothingQuality = 'high';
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

async function passThroughPdf(
  file: File,
  originalBytes: number,
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal,
): Promise<CompressedResults> {
  assertNotAborted(signal);
  const data = await file.arrayBuffer();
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

export async function compressResultFiles(
  files: File[],
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal,
): Promise<CompressedResults> {
  if (files.length === 0) throw new ResultsCompressionError('Choose at least one photo or PDF.');
  const originalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const singlePdf = files.length === 1 && files[0].type === 'application/pdf' ? files[0] : null;
  if (singlePdf && singlePdf.size <= PASSTHROUGH_BYTES) {
    return passThroughPdf(singlePdf, originalBytes, onProgress, signal);
  }

  const sources = await loadSourcePages(files, onProgress, signal);

  // Quality drops a little first, size drops only when it must; never below 1600 px or 0.66.
  const attempts = [
    { quality: 0.84, maxSide: 2000 },
    { quality: 0.80, maxSide: 2000 },
    { quality: 0.76, maxSide: 1900 },
    { quality: 0.72, maxSide: 1800 },
    { quality: 0.68, maxSide: 1700 },
    { quality: 0.66, maxSide: 1600 },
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
      if (singlePdf && singlePdf.size <= MAX_BYTES && pdf.size >= singlePdf.size) {
        return passThroughPdf(singlePdf, originalBytes, onProgress, signal); // never return a bigger file
      }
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
