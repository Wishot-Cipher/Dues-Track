import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import WatermarkLayer from '@/components/results/WatermarkLayer';
import { useThemeTokens } from '@/hooks/useThemeTokens';

interface PdfPageProps {
  document: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  registration: string;
  onVisible?: (page: number) => void;
}

export default function PdfPage({ document, pageNumber, scale, registration, onVisible }: PdfPageProps) {
  const tk = useThemeTokens();
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [ratio, setRatio] = useState(1.414);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    document.getPage(pageNumber).then((value) => {
      if (!active) return;
      const viewport = value.getViewport({ scale: 1 });
      setPage(value);
      setRatio(viewport.height / viewport.width);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [document, pageNumber]);

  useEffect(() => {
    const element = holderRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        onVisible?.(pageNumber);
      }
    }, { rootMargin: '100% 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [onVisible, pageNumber]);

  useEffect(() => {
    if (!page || !visible || !canvasRef.current || failed) return;
    let active = true;
    const canvas = canvasRef.current;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = holderRef.current?.clientWidth || 1;
    const baseWidth = page.getViewport({ scale: 1 }).width;
    const viewport = page.getViewport({ scale: (width / baseWidth) * ratio });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.style.width = `${Math.ceil(viewport.width / ratio)}px`;
    canvas.style.height = `${Math.ceil(viewport.height / ratio)}px`;
    const context = canvas.getContext('2d');
    if (!context) {
      setFailed(true);
      return;
    }
    const task = page.render({ canvas, canvasContext: context, viewport });
    task.promise.catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      task.cancel();
    };
  }, [failed, page, scale, visible]);

  return (
    <div
      ref={holderRef}
      className="relative mx-auto w-full overflow-hidden rounded-[10px]"
      style={{
        aspectRatio: `1 / ${ratio}`,
        width: `${scale * 100}%`,
        minWidth: `${scale * 100}%`,
        background: '#F6F1EA',
        boxShadow: tk.shadowLg,
      }}
    >
      {failed ? (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-red-700">
          This page could not be displayed. Try reopening the sheet.
        </div>
      ) : (
        <>
          <canvas ref={canvasRef} className="block h-full w-full" />
          <WatermarkLayer registration={registration} />
        </>
      )}
    </div>
  );
}
