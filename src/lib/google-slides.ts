import { PDFDocument } from 'pdf-lib';
import { getServerSupabaseEnv } from './env.ts';
import { createServiceSupabaseClient } from './supabase/server.ts';

export interface ParsedGoogleSlidesUrl {
  valid: true;
  presentationId: string;
  exportPdfUrl: string;
}

export interface InvalidGoogleSlidesUrl {
  valid: false;
  error: string;
}

/**
 * Valida estrictamente un enlace compartido de Google Slides.
 * Rechaza de forma explícita enlaces de "Publicar en la web" (`/d/e/2PACX-.../pub`).
 */
export function parseGoogleSlidesShareUrl(
  rawUrl: string
): ParsedGoogleSlidesUrl | InvalidGoogleSlidesUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Ingresa el enlace compartido de Google Slides.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error:
        'El enlace proporcionado no es una URL válida. Pega el enlace completo desde Google Slides.',
    };
  }

  if (!parsed.hostname.endsWith('docs.google.com')) {
    return {
      valid: false,
      error:
        'El enlace debe provenir de docs.google.com/presentation/d/{ID}/edit.',
    };
  }

  // Detectar error frecuente: enlace de "Publicar en la web" (/presentation/d/e/2PACX-.../pub)
  if (
    /\/presentation\/d\/e\//i.test(parsed.pathname) ||
    /\/pub(?:html)?\/?$/i.test(parsed.pathname)
  ) {
    return {
      valid: false,
      error:
        'Pegaste un enlace de "Publicar en la web" (/d/e/2PACX-.../pub). Usa el botón "Compartir" de Google Slides con permiso "Cualquier persona con el enlace: Lector" (formato https://docs.google.com/presentation/d/{ID}/edit).',
    };
  }

  const match = parsed.pathname.match(
    /\/presentation\/d\/([a-zA-Z0-9_-]{15,})/
  );

  if (!match || !match[1]) {
    return {
      valid: false,
      error:
        'No se pudo identificar el ID de la presentación. Usa el enlace estándar de "Compartir" (https://docs.google.com/presentation/d/{ID}/edit).',
    };
  }

  const presentationId = match[1];
  return {
    valid: true,
    presentationId,
    exportPdfUrl: `https://docs.google.com/presentation/d/${presentationId}/export/pdf`,
  };
}

export interface SyncedPresentationPdfResult {
  presentationId: string;
  pdfStoragePath: string;
  pdfPublicUrl: string;
  totalSlides: number;
}

/**
 * Descarga el PDF desde Google Slides, calcula `total_slides` con `pdf-lib`
 * y lo almacena en el bucket `presentations` de Supabase Storage.
 */
export async function syncGoogleSlidesToSupabaseStorage(params: {
  sessionId: string;
  googleSlidesUrl: string;
  previousStoragePath?: string | null;
}): Promise<SyncedPresentationPdfResult> {
  const parsed = parseGoogleSlidesShareUrl(params.googleSlidesUrl);
  if (!parsed.valid) {
    throw new Error(parsed.error);
  }

  const response = await fetch(parsed.exportPdfUrl, {
    method: 'GET',
    redirect: 'follow',
    headers: {
      Accept: 'application/pdf',
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(
      `Google Slides rechazó la descarga (HTTP ${response.status}). Verifica que la presentación tenga acceso público "Cualquier persona con el enlace: Lector".`
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const arrayBuffer = await response.arrayBuffer();
  const pdfBytes = new Uint8Array(arrayBuffer);

  // Verificar cabecera mágica "%PDF-" (si es privada, Google devuelve HTML de inicio de sesión)
  const headerAscii =
    pdfBytes.length >= 5
      ? String.fromCharCode(
          pdfBytes[0],
          pdfBytes[1],
          pdfBytes[2],
          pdfBytes[3],
          pdfBytes[4]
        )
      : '';

  if (headerAscii !== '%PDF-') {
    throw new Error(
      `El archivo recibido no es un PDF válido (${contentType || 'HTML de acceso restringido'}). Abre Google Slides -> Compartir -> cambia acceso general a "Cualquier persona con el enlace: Lector".`
    );
  }

  let totalSlides = 0;
  try {
    const pdfDoc = await PDFDocument.load(pdfBytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    totalSlides = pdfDoc.getPageCount();
  } catch {
    throw new Error(
      'El PDF descargado de Google Slides está dañado o no pudo procesarse.'
    );
  }

  if (totalSlides < 1) {
    throw new Error('La presentación descargada no contiene diapositivas.');
  }

  const { presentationsBucket } = getServerSupabaseEnv();
  const supabase = createServiceSupabaseClient();

  const timestamp = Date.now();
  const storagePath = `sessions/${params.sessionId}/slides-${timestamp}.pdf`;

  const { error: uploadError } = await supabase.storage
    .from(presentationsBucket)
    .upload(storagePath, pdfBytes, {
      contentType: 'application/pdf',
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadError) {
    console.error('[google-slides] Error subiendo PDF a Supabase Storage:', uploadError);
    throw new Error(
      `No se pudo guardar el PDF en Supabase Storage (bucket "${presentationsBucket}"): ${uploadError.message}`
    );
  }

  // Limpiar archivo PDF previo si estamos resincronizando
  if (
    params.previousStoragePath &&
    params.previousStoragePath !== storagePath
  ) {
    await supabase.storage
      .from(presentationsBucket)
      .remove([params.previousStoragePath])
      .catch(() => undefined);
  }

  const { data: publicUrlData } = supabase.storage
    .from(presentationsBucket)
    .getPublicUrl(storagePath);

  return {
    presentationId: parsed.presentationId,
    pdfStoragePath: storagePath,
    pdfPublicUrl: publicUrlData.publicUrl,
    totalSlides,
  };
}
