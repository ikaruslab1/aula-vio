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
    });
    return await loadingTask.promise;
  })();

  loadPromise.catch(() => {
    documentCache.delete(pdfUrl);
  });

  documentCache.set(pdfUrl, loadPromise);
  return loadPromise;
}

export interface RenderedSlideBitmap {
  canvas: HTMLCanvasElement;
  logicalWidth: number;
  logicalHeight: number;
}

/**
 * Renderiza una página específica del PDF en un canvas fuera de pantalla a alta resolución
 * respetando `devicePixelRatio` para máxima nitidez en texto académico y fórmulas.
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
    2.5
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
