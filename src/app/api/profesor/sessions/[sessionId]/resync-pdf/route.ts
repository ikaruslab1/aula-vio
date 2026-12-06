import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { syncGoogleSlidesToSupabaseStorage } from '@/lib/google-slides';
import {
  broadcastToSessionChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';
import type { SessionRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;

  let overrideUrl = '';
  try {
    const body = (await request.json().catch(() => ({}))) as {
      google_slides_url?: unknown;
    };
    if (typeof body.google_slides_url === 'string') {
      overrideUrl = body.google_slides_url.trim();
    }
  } catch {
    // Cuerpo vacío permitido
  }

  const supabase = createServiceSupabaseClient();

  const { data: session, error: fetchError } = await supabase
    .from('sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle<SessionRow>();

  if (fetchError || !session) {
    return NextResponse.json(
      { error: 'Sesión no encontrada.' },
      { status: 404 }
    );
  }

  const targetUrl = overrideUrl || session.google_slides_url || '';
  if (!targetUrl) {
    return NextResponse.json(
      {
        error:
          'Esta sesión no tiene un enlace de Google Slides configurado para resincronizar.',
      },
      { status: 400 }
    );
  }

  try {
    const synced = await syncGoogleSlidesToSupabaseStorage({
      sessionId: session.id,
      googleSlidesUrl: targetUrl,
      previousStoragePath: session.pdf_storage_path,
    });

    const clampedSlide = Math.min(
      Math.max(1, session.current_slide_index),
      Math.max(1, synced.totalSlides)
    );

    const { data: updated, error: updateError } = await supabase
      .from('sessions')
      .update({
        google_slides_url: targetUrl,
        pdf_storage_path: synced.pdfStoragePath,
        pdf_public_url: synced.pdfPublicUrl,
        total_slides: synced.totalSlides,
        current_slide_index: clampedSlide,
      })
      .eq('id', session.id)
      .select('*')
      .single<SessionRow>();

    if (updateError || !updated) {
      return NextResponse.json(
        { error: 'Error al guardar metadatos del nuevo PDF en la sesión.' },
        { status: 500 }
      );
    }

    await broadcastToSessionChannel(session.id, 'pdf_resynced', {
      session_id: session.id,
      pdf_public_url: updated.pdf_public_url,
      total_slides: updated.total_slides,
      current_slide_index: updated.current_slide_index,
      server_now: new Date().toISOString(),
    });

    return NextResponse.json({ session: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo resincronizar el PDF desde Google Slides.',
      },
      { status: 422 }
    );
  }
}
