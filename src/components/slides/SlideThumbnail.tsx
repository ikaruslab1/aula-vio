'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  getCachedThumbnailDataUrl,
  renderThumbnailDataUrl,
} from '@/lib/pdf-client';

interface SlideThumbnailProps {
  pdfUrl: string | null;
  pageNumber: number; // 1-based
  width?: number;
  paused?: boolean;
  className?: string;
}

export const SlideThumbnail = memo(function SlideThumbnail({
  pdfUrl,
  pageNumber,
  width = 240,
  paused = false,
  className = '',
}: SlideThumbnailProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [dataUrl, setDataUrl] = useState<string | null>(() =>
    pdfUrl ? getCachedThumbnailDataUrl(pdfUrl, pageNumber, width) : null
  );

  useEffect(() => {
    if (!pdfUrl) {
      setDataUrl(null);
      return;
    }
    setDataUrl(getCachedThumbnailDataUrl(pdfUrl, pageNumber, width));
  }, [pdfUrl, pageNumber, width]);

  useEffect(() => {
    if (dataUrl) return;
    const el = wrapperRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [dataUrl]);

  useEffect(() => {
    if (!inView || !pdfUrl || dataUrl || paused) return;
    let cancelled = false;

    void renderThumbnailDataUrl({
      pdfUrl,
      pageNumber,
      maxWidth: width,
    }).then((url) => {
      if (!cancelled && url) {
        setDataUrl(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [inView, pdfUrl, pageNumber, width, dataUrl, paused]);

  return (
    <div
      ref={wrapperRef}
      className={`relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-[#0D0F16] ${className}`}
    >
      {pdfUrl ? (
        dataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={dataUrl}
            alt={`Miniatura diapositiva ${pageNumber}`}
            decoding="async"
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-4 w-4 animate-spin text-zinc-500" />
          </div>
        )
      ) : (
        <div className="flex h-full w-full items-center justify-center font-mono text-xs text-zinc-600">
          Diapositiva {pageNumber}
        </div>
      )}
    </div>
  );
});
