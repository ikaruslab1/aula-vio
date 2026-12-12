'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, FileWarning, Loader2 } from 'lucide-react';
import {
  loadPdfDocument,
  preloadPdfDocument,
  renderSlideOffscreen,
  type RenderedSlideBitmap,
} from '@/lib/pdf-client';

interface SlideCanvasViewerProps {
  pdfUrl: string | null;
  slideIndex: number; // 1-based
  totalSlides: number;
  className?: string;
  fitMode?: 'contain' | 'width';
  fullBleed?: boolean;
}

export function SlideCanvasViewer({
  pdfUrl,
  slideIndex,
  totalSlides,
  className = '',
  fitMode = 'contain',
  fullBleed = false,
}: SlideCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef<Map<string, Promise<RenderedSlideBitmap>>>(new Map());

  const [containerSize, setContainerSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const [logicalDims, setLogicalDims] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(pdfUrl));
  const [error, setError] = useState<string | null>(null);

  // Observar dimensiones reales del contenedor para re-renderizar a resolución exacta
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      // Cuantizar ligeramente para evitar re-renders excesivos al redimensionar;
      // en modo fullBleed usar precisión de 2px para aprovechar el 100% del viewport
      const step = fullBleed ? 2 : 16;
      const qWidth = Math.max(240, Math.floor(rect.width / step) * step);
      const qHeight = Math.max(180, Math.floor(rect.height / step) * step);
      setContainerSize((prev) =>
        prev.width === qWidth && prev.height === qHeight
          ? prev
          : { width: qWidth, height: qHeight }
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fullBleed]);

  // Limpiar caché de bitmaps e iniciar precarga inmediata del PDF en paralelo con la medición del contenedor
  useEffect(() => {
    cacheRef.current.clear();
    setError(null);
    setLoading(Boolean(pdfUrl));
    if (pdfUrl) {
      preloadPdfDocument(pdfUrl);
    }
  }, [pdfUrl]);

  useEffect(() => {
    if (!pdfUrl || containerSize.width === 0) {
      return;
    }

    let cancelled = false;

    async function displayAndPreload() {
      if (!pdfUrl) return;

      try {
        const pdfDoc = await loadPdfDocument(pdfUrl);
        if (cancelled) return;

        const maxPages = pdfDoc.numPages || totalSlides || 1;
        const clampedSlide = Math.min(Math.max(1, slideIndex), maxPages);

        const maxW = containerSize.width;
        const maxH = fitMode === 'contain' ? containerSize.height : undefined;

        const getOrRenderSlide = (pageNum: number) => {
          const cacheKey = `${pdfUrl}|${pageNum}|${maxW}x${maxH ?? 'auto'}`;
          const cached = cacheRef.current.get(cacheKey);
          if (cached) return cached;

          const promise = renderSlideOffscreen({
            pdfDoc,
            pageNumber: pageNum,
            maxWidth: maxW,
            maxHeight: maxH,
          });

          promise.catch(() => {
            cacheRef.current.delete(cacheKey);
          });

          // Mantener caché acotada (máximo 12 bitmaps en RAM)
          if (cacheRef.current.size > 12) {
            const oldestKey = cacheRef.current.keys().next().value;
            if (oldestKey) cacheRef.current.delete(oldestKey);
          }

          cacheRef.current.set(cacheKey, promise);
          return promise;
        };

        // Si aún no está en caché, mostrar indicador discreto solo en la carga inicial
        const currentKey = `${pdfUrl}|${clampedSlide}|${maxW}x${maxH ?? 'auto'}`;
        if (!cacheRef.current.has(currentKey) && !logicalDims) {
          setLoading(true);
        }

        const rendered = await getOrRenderSlide(clampedSlide);
        if (cancelled) return;

        const canvas = displayCanvasRef.current;
        if (canvas) {
          canvas.width = rendered.canvas.width;
          canvas.height = rendered.canvas.height;
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            ctx.drawImage(rendered.canvas, 0, 0);
          }
        }

        setLogicalDims({
          width: rendered.logicalWidth,
          height: rendered.logicalHeight,
        });
        setLoading(false);
        setError(null);

        // Precargar diapositivas adyacentes en segundo plano sin competir con el pintado actual
        const schedulePreload = () => {
          if (cancelled) return;
          if (clampedSlide + 1 <= maxPages) {
            void getOrRenderSlide(clampedSlide + 1);
          }
          if (clampedSlide - 1 >= 1) {
            void getOrRenderSlide(clampedSlide - 1);
          }
        };
        const win = window as Window & {
          requestIdleCallback?: (
            cb: () => void,
            opts?: { timeout: number }
          ) => number;
        };
        if (typeof win.requestIdleCallback === 'function') {
          win.requestIdleCallback(schedulePreload, { timeout: 300 });
        } else {
          globalThis.setTimeout(schedulePreload, 40);
        }
      } catch (err) {
        if (cancelled) return;
        console.error('[SlideCanvasViewer] Error renderizando PDF:', err);
        setError(
          'No se pudo cargar el archivo PDF de las diapositivas. Verifica tu conexión o pide al profesor resincronizar el PDF.'
        );
        setLoading(false);
      }
    }

    void displayAndPreload();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfUrl, slideIndex, totalSlides, containerSize.width, containerSize.height, fitMode]);

  if (!pdfUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center ${
          fullBleed
            ? 'h-full w-full bg-[#06070B]'
            : 'rounded-2xl border border-white/8 bg-[#0D0F16]'
        } p-8 text-center ${className}`}
      >
        <FileWarning className="h-10 w-10 text-zinc-500" />
        <p className="mt-3 text-sm font-medium text-zinc-300">
          Esta sesión aún no tiene presentación PDF sincronizada
        </p>
        <p className="mt-1 max-w-md text-xs text-zinc-500">
          El profesor puede vincular una presentación de Google Slides desde la configuración de la sesión.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden select-none ${className}`}
    >
      {error ? (
        <div className="flex max-w-md flex-col items-center rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center">
          <AlertCircle className="h-8 w-8 text-red-400" />
          <p className="mt-3 text-sm font-medium text-red-200">{error}</p>
        </div>
      ) : (
        <>
          <canvas
            ref={displayCanvasRef}
            style={
              logicalDims
                ? {
                    width: `${logicalDims.width}px`,
                    height: `${logicalDims.height}px`,
                  }
                : undefined
            }
            className={`bg-white transition-opacity duration-150 ${
              fullBleed ? 'shadow-none' : 'rounded-xl shadow-2xl'
            } ${logicalDims ? 'opacity-100' : 'opacity-0'}`}
          />

          {loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#090A0F]/70 backdrop-blur-xs">
              <Loader2
                className="h-7 w-7 animate-spin"
                style={{ color: 'var(--subject-accent)' }}
              />
              <span className="text-xs font-medium text-zinc-300">
                Cargando diapositivas en alta definición...
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
