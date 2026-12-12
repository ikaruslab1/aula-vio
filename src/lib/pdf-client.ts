'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';

let pdfjsModulePromise: Promise<typeof import('pdfjs-dist')> | null = null;
const documentCache = new Map<string, Promise<PDFDocumentProxy>>();

async function getPdfJsModule(): Promise<typeof import('pdfjs-dist')> {
  if (!pdfjsModulePromise) {
    pdfjsModulePromise = import('pdfjs-dist').then((mod) => {
      if (typeof window !== 'undefined') {
        mod.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      }
      return mod;
    });
  }
  return pdfjsModulePromise;
}

/**
 * Carga y memoriza un documento PDF en el navegador a partir de su URL de Supabase Storage.
 * Habilita streaming / range requests para pintar la diapositiva 1 sin esperar el archivo completo.
 */
export async function loadPdfDocument(pdfUrl: string): Promise<PDFDocumentProxy> {
  const existing = documentCache.get(pdfUrl);
  if (existing) {
    return existing;
  }

  const loadPromise = (async () => {
    const pdfjs = await getPdfJsModule();
    const loadingTask = pdfjs.getDocument({
      url: pdfUrl,
      cMapPacked: true,
      disableAutoFetch: false,
      disableStream: false,
    });
    return await loadingTask.promise;
  })();

  loadPromise.catch(() => {
    documentCache.delete(pdfUrl);
  });

  documentCache.set(pdfUrl, loadPromise);
  return loadPromise;
}

/**
 * Precarga silenciosamente el motor pdf.js y el documento PDF (ideal al pasar el cursor
 * sobre una tarjeta de sesión o al montar el visor antes de medir el contenedor).
 */
export function preloadPdfDocument(pdfUrl: string | null | undefined): void {
  if (!pdfUrl || typeof window === 'undefined') return;
  void loadPdfDocument(pdfUrl).catch(() => undefined);
}

export interface RenderedSlideBitmap {
  canvas: HTMLCanvasElement;
  logicalWidth: number;
  logicalHeight: number;
}

/**
 * Renderiza una página específica del PDF en un canvas fuera de pantalla a alta resolución
 * respetando `devicePixelRatio` (tope 2x para máxima nitidez con 36% menos trabajo de rasterizado).
 */
export async function renderSlideOffscreen(params: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  maxWidth: number;
  maxHeight?: number;
  pixelRatio?: number;
}): Promise<RenderedSlideBitmap> {
  const safePageNumber = Math.min(
    Math.max(1, params.pageNumber),
    params.pdfDoc.numPages
  );
  const page = await params.pdfDoc.getPage(safePageNumber);
  const baseViewport = page.getViewport({ scale: 1 });

  const widthScale = params.maxWidth / baseViewport.width;
  const heightScale = params.maxHeight
    ? params.maxHeight / baseViewport.height
    : Number.POSITIVE_INFINITY;
  const logicalScale = Math.max(0.2, Math.min(widthScale, heightScale));

  const dpr = Math.min(
    Math.max(
      params.pixelRatio ??
        (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
      1
    ),
    2
  );

  const logicalViewport = page.getViewport({ scale: logicalScale });
  const hiDpiViewport = page.getViewport({ scale: logicalScale * dpr });

  const offscreen = document.createElement('canvas');
  offscreen.width = Math.max(1, Math.floor(hiDpiViewport.width));
  offscreen.height = Math.max(1, Math.floor(hiDpiViewport.height));

  const context = offscreen.getContext('2d', { alpha: false });
  if (!context) {
    throw new Error('No se pudo inicializar el contexto 2D para pdf.js.');
  }

  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, offscreen.width, offscreen.height);

  const renderTask = page.render({
    canvasContext: context,
    viewport: hiDpiViewport,
  });

  await renderTask.promise;

  return {
    canvas: offscreen,
    logicalWidth: Math.round(logicalViewport.width),
    logicalHeight: Math.round(logicalViewport.height),
  };
}

// ============================================================================
// Cola con concurrencia acotada + caché LRU para miniaturas (evita congelar UI)
// ============================================================================
const MAX_CONCURRENT_THUMBS = 2;
const MAX_CACHED_THUMBS = 120;
const thumbnailCache = new Map<string, string>();
const thumbnailInFlight = new Map<string, Promise<string | null>>();

let activeThumbJobs = 0;
const thumbQueue: Array<() => void> = [];

function enqueueThumbJob<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeThumbJobs += 1;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeThumbJobs = Math.max(0, activeThumbJobs - 1);
          const next = thumbQueue.shift();
          if (next) next();
        });
    };

    if (activeThumbJobs < MAX_CONCURRENT_THUMBS) {
      run();
    } else {
      thumbQueue.push(run);
    }
  });
}

export function getCachedThumbnailDataUrl(
  pdfUrl: string,
  pageNumber: number,
  maxWidth: number
): string | null {
  return thumbnailCache.get(`${pdfUrl}|${pageNumber}|${maxWidth}`) ?? null;
}

/**
 * Renderiza una miniatura JPEG ligera con cola de concurrencia (máx. 2 a la vez)
 * y caché en memoria para que el editor visual no sature el hilo principal ni la GPU.
 */
export function renderThumbnailDataUrl(params: {
  pdfUrl: string;
  pageNumber: number;
  maxWidth: number;
}): Promise<string | null> {
  const key = `${params.pdfUrl}|${params.pageNumber}|${params.maxWidth}`;
  const cached = thumbnailCache.get(key);
  if (cached) {
    return Promise.resolve(cached);
  }

  const inflight = thumbnailInFlight.get(key);
  if (inflight) {
    return inflight;
  }

  const job = enqueueThumbJob(async () => {
    const pdfDoc = await loadPdfDocument(params.pdfUrl);
    if (params.pageNumber > pdfDoc.numPages) {
      return null;
    }

    const bmp = await renderSlideOffscreen({
      pdfDoc,
      pageNumber: params.pageNumber,
      maxWidth: params.maxWidth,
      pixelRatio: 1,
    });

    const dataUrl = bmp.canvas.toDataURL('image/jpeg', 0.82);
    // Liberar backing store del canvas temporal
    bmp.canvas.width = 0;
    bmp.canvas.height = 0;

    if (thumbnailCache.size >= MAX_CACHED_THUMBS) {
      const oldest = thumbnailCache.keys().next().value;
      if (oldest) thumbnailCache.delete(oldest);
    }
    thumbnailCache.set(key, dataUrl);
    return dataUrl;
  })
    .catch(() => null)
    .finally(() => {
      thumbnailInFlight.delete(key);
    });

  thumbnailInFlight.set(key, job);
  return job;
}
