'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { loadPdfDocument, renderSlideOffscreen } from '@/lib/pdf-client';

interface SlideThumbnailProps {
  pdfUrl: string | null;
  pageNumber: number; // 1-based
  width?: number;
  className?: string;
}

export function SlideThumbnail({
  pdfUrl,
  pageNumber,
  width = 240,
  className = '',
}: SlideThumbnailProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inView, setInView] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setRendered(false);
  }, [pdfUrl, pageNumber]);

  useEffect(() => {
    if (!inView || !pdfUrl) return;
    let cancelled = false;

    async function renderThumb() {
      if (!pdfUrl) return;
      try {
        const pdfDoc = await loadPdfDocument(pdfUrl);
        if (cancelled || pageNumber > pdfDoc.numPages) return;

        const bmp = await renderSlideOffscreen({
          pdfDoc,
          pageNumber,
          maxWidth: width,
          pixelRatio: 1.5,
        });
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = bmp.canvas.width;
          canvas.height = bmp.canvas.height;
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            ctx.drawImage(bmp.canvas, 0, 0);
          }
          setRendered(true);
        }
      } catch {
        // Silenciar miniatura fallida individual
      }
    }

    void renderThumb();
    return () => {
      cancelled = true;
    };
  }, [inView, pdfUrl, pageNumber, width]);

  return (
    <div
      ref={wrapperRef}
      className={`relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-[#0D0F16] ${className}`}
    >
      {pdfUrl ? (
        <>
          <canvas
            ref={canvasRef}
            className={`h-full w-full object-contain transition-opacity duration-200 ${
              rendered ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {!rendered && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="h-4 w-4 animate-spin text-zinc-500" />
            </div>
          )}
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs font-mono text-zinc-600">
          Diapositiva {pageNumber}
        </div>
      )}
    </div>
  );
}
