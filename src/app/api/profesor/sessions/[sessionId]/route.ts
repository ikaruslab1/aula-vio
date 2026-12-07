import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { getServerSupabaseEnv } from '@/lib/env';
import {
  parseGoogleSlidesShareUrl,
  syncGoogleSlidesToSupabaseStorage,
} from '@/lib/google-slides';
import { validateBackgroundImageUrl } from '@/lib/subjects';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type { SessionResourceRow, SessionRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string }>;
}

interface IncomingResource {
  title: string;
  url: string;
}

function sanitizeResources(raw: unknown): IncomingResource[] {
  if (!Array.isArray(raw)) return [];
  const valid: IncomingResource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { title?: unknown; url?: unknown };
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const url = typeof rec.url === 'string' ? rec.url.trim() : '';
    if (!title || !url) continue;
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      valid.push({ title, url: parsed.toString() });
    } else {
      throw new Error(`El recurso "${title}" debe usar http:// o https://.`);
    }
  }
  return valid;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;

  try {
    const body = (await request.json()) as {
      title?: unknown;
      session_date?: unknown;
      start_time?: unknown;
      end_time?: unknown;
      background_image_url?: unknown;
      google_slides_url?: unknown;
      resources?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const sessionDate =
      typeof body.session_date === 'string' ? body.session_date.trim() : '';
    const startTime =
      typeof body.start_time === 'string' ? body.start_time.trim() : '';
    const endTime =
      typeof body.end_time === 'string' ? body.end_time.trim() : '';
    const googleSlidesUrl =
      typeof body.google_slides_url === 'string'
        ? body.google_slides_url.trim()
        : '';
    const bgUrlValidation = validateBackgroundImageUrl(body.background_image_url);

    if (!title || !sessionDate || !startTime || !endTime) {
      return NextResponse.json(
        { error: 'Título, fecha, hora de inicio y hora de fin son obligatorios.' },
        { status: 400 }
      );
    }

    if (!bgUrlValidation.valid) {
      return NextResponse.json(
        { error: bgUrlValidation.error ?? 'URL de imagen de fondo inválida.' },
        { status: 400 }
      );
    }

    if (googleSlidesUrl) {
      const parsedSlides = parseGoogleSlidesShareUrl(googleSlidesUrl);
      if (!parsedSlides.valid) {
        return NextResponse.json(
          { error: parsedSlides.error },
          { status: 400 }
        );
      }
    }

    let resources: IncomingResource[] | null = null;
    if (body.resources !== undefined) {
      try {
        resources = sanitizeResources(body.resources);
      } catch (resErr) {
        return NextResponse.json(
          {
            error:
              resErr instanceof Error
                ? resErr.message
                : 'Uno de los enlaces externos no tiene un formato URL válido.',
          },
          { status: 400 }
        );
      }
    }

    const supabase = createServiceSupabaseClient();

    const { data: existing, error: fetchError } = await supabase
      .from('sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle<SessionRow>();

    if (fetchError || !existing) {
      return NextResponse.json(
        { error: 'Sesión no encontrada.' },
        { status: 404 }
      );
    }

    let pdfStoragePath = existing.pdf_storage_path;
    let pdfPublicUrl = existing.pdf_public_url;
    let totalSlides = existing.total_slides;
    let currentSlideIndex = existing.current_slide_index;

    const urlChanged =
      (googleSlidesUrl || null) !== (existing.google_slides_url || null);

    if (googleSlidesUrl && (urlChanged || !existing.pdf_public_url)) {
      try {
        const synced = await syncGoogleSlidesToSupabaseStorage({
          sessionId,
          googleSlidesUrl,
          previousStoragePath: existing.pdf_storage_path,
        });
        pdfStoragePath = synced.pdfStoragePath;
        pdfPublicUrl = synced.pdfPublicUrl;
        totalSlides = synced.totalSlides;
        currentSlideIndex = Math.min(
          Math.max(1, currentSlideIndex),
          Math.max(1, synced.totalSlides)
        );
      } catch (syncErr) {
        return NextResponse.json(
          {
            error:
              syncErr instanceof Error
                ? syncErr.message
                : 'No se pudo descargar el PDF desde Google Slides.',
          },
          { status: 422 }
        );
      }
    }

    const { data: updatedSession, error: updateError } = await supabase
      .from('sessions')
      .update({
        title,
        session_date: sessionDate,
        start_time: startTime,
        end_time: endTime,
        background_image_url:
          body.background_image_url === undefined
            ? existing.background_image_url
            : bgUrlValidation.value,
        google_slides_url: googleSlidesUrl || null,
        pdf_storage_path: pdfStoragePath,
        pdf_public_url: pdfPublicUrl,
        total_slides: totalSlides,
        current_slide_index: currentSlideIndex,
      })
      .eq('id', sessionId)
      .select('*')
      .single<SessionRow>();

    if (updateError || !updatedSession) {
      console.error('[api/profesor/sessions/PATCH] Error:', updateError);
      return NextResponse.json(
        { error: 'Error al actualizar la sesión.' },
        { status: 500 }
      );
    }

    let savedResources: SessionResourceRow[] = [];
    if (resources !== null) {
      await supabase
        .from('session_resources')
        .delete()
        .eq('session_id', sessionId);

      if (resources.length > 0) {
        const { data: insertedRes } = await supabase
          .from('session_resources')
          .insert(
            resources.map((r, idx) => ({
              session_id: sessionId,
              title: r.title,
              url: r.url,
              sort_order: idx,
            }))
          )
          .select('*')
          .order('sort_order', { ascending: true })
          .returns<SessionResourceRow[]>();

        savedResources = insertedRes ?? [];
      }
    } else {
      const { data: currentRes } = await supabase
        .from('session_resources')
        .select('*')
        .eq('session_id', sessionId)
        .order('sort_order', { ascending: true })
        .returns<SessionResourceRow[]>();
      savedResources = currentRes ?? [];
    }

    return NextResponse.json({
      session: updatedSession,
      resources: savedResources,
    });
  } catch {
    return NextResponse.json(
      { error: 'Datos inválidos al actualizar la sesión.' },
      { status: 400 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;
  const supabase = createServiceSupabaseClient();

  const { data: existing } = await supabase
    .from('sessions')
    .select('pdf_storage_path')
    .eq('id', sessionId)
    .maybeSingle<{ pdf_storage_path: string | null }>();

  if (existing?.pdf_storage_path) {
    const { presentationsBucket } = getServerSupabaseEnv();
    await supabase.storage
      .from(presentationsBucket)
      .remove([existing.pdf_storage_path])
      .catch(() => undefined);
  }

  const { error } = await supabase
    .from('sessions')
    .delete()
    .eq('id', sessionId);

  if (error) {
    console.error('[api/profesor/sessions/DELETE] Error:', error);
    return NextResponse.json(
      { error: 'No se pudo eliminar la sesión.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
