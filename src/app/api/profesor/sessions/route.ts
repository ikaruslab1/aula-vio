import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import {
  parseGoogleSlidesShareUrl,
  syncGoogleSlidesToSupabaseStorage,
} from '@/lib/google-slides';
import { validateBackgroundImageUrl } from '@/lib/subjects';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type { SessionResourceRow, SessionRow } from '@/types/database';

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
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        valid.push({ title, url: parsed.toString() });
      }
    } catch {
      throw new Error(`El recurso "${title}" tiene una URL inválida (${url}).`);
    }
  }
  return valid;
}

export async function POST(request: Request) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      subject_id?: unknown;
      title?: unknown;
      session_date?: unknown;
      start_time?: unknown;
      end_time?: unknown;
      background_image_url?: unknown;
      google_slides_url?: unknown;
      resources?: unknown;
    };

    const subjectId =
      typeof body.subject_id === 'string' ? body.subject_id.trim() : '';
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

    if (!subjectId || !title || !sessionDate || !startTime || !endTime) {
      return NextResponse.json(
        {
          error:
            'Materia, título de la sesión, fecha, hora de inicio y hora de fin son obligatorios.',
        },
        { status: 400 }
      );
    }

    if (!bgUrlValidation.valid) {
      return NextResponse.json(
        { error: bgUrlValidation.error ?? 'URL de imagen de fondo inválida.' },
        { status: 400 }
      );
    }

    // Validar formato de Google Slides antes de crear la fila para responder de inmediato si es /pub
    if (googleSlidesUrl) {
      const parsedSlides = parseGoogleSlidesShareUrl(googleSlidesUrl);
      if (!parsedSlides.valid) {
        return NextResponse.json(
          { error: parsedSlides.error },
          { status: 400 }
        );
      }
    }

    let resources: IncomingResource[] = [];
    try {
      resources = sanitizeResources(body.resources);
    } catch (resErr) {
      return NextResponse.json(
        { error: resErr instanceof Error ? resErr.message : 'Recurso inválido.' },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();

    // 1. Insertar registro base de la sesión
    const { data: createdSession, error: insertError } = await supabase
      .from('sessions')
      .insert({
        subject_id: subjectId,
        title,
        session_date: sessionDate,
        start_time: startTime,
        end_time: endTime,
        background_image_url: bgUrlValidation.value,
        google_slides_url: googleSlidesUrl || null,
        total_slides: 0,
        current_slide_index: 1,
      })
      .select('*')
      .single<SessionRow>();

    if (insertError || !createdSession) {
      console.error('[api/profesor/sessions/POST] Error insertando sesión:', insertError);
      return NextResponse.json(
        { error: 'No se pudo registrar la sesión en la base de datos.' },
        { status: 500 }
      );
    }

    let finalSession = createdSession;

    // 2. Si proporcionó enlace de Google Slides, extraer PDF y subir a Supabase Storage
    if (googleSlidesUrl) {
      try {
        const synced = await syncGoogleSlidesToSupabaseStorage({
          sessionId: createdSession.id,
          googleSlidesUrl,
        });

        const { data: updatedWithPdf, error: pdfUpdateError } = await supabase
          .from('sessions')
          .update({
            pdf_storage_path: synced.pdfStoragePath,
            pdf_public_url: synced.pdfPublicUrl,
            total_slides: synced.totalSlides,
          })
          .eq('id', createdSession.id)
          .select('*')
          .single<SessionRow>();

        if (!pdfUpdateError && updatedWithPdf) {
          finalSession = updatedWithPdf;
        }
      } catch (syncErr) {
        // Deshacer creación de la sesión si la extracción inicial del PDF falló,
        // para que el docente corrija permisos de Google Slides y reintente limpio.
        await supabase.from('sessions').delete().eq('id', createdSession.id);
        return NextResponse.json(
          {
            error:
              syncErr instanceof Error
                ? syncErr.message
                : 'Error extrayendo el PDF desde Google Slides.',
          },
          { status: 422 }
        );
      }
    }

    // 3. Insertar recursos externos de apoyo
    let savedResources: SessionResourceRow[] = [];
    if (resources.length > 0) {
      const { data: resData } = await supabase
        .from('session_resources')
        .insert(
          resources.map((r, idx) => ({
            session_id: finalSession.id,
            title: r.title,
            url: r.url,
            sort_order: idx,
          }))
        )
        .select('*')
        .order('sort_order', { ascending: true })
        .returns<SessionResourceRow[]>();

      savedResources = resData ?? [];
    }

    return NextResponse.json(
      {
        session: finalSession,
        resources: savedResources,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[api/profesor/sessions/POST] Error:', err);
    return NextResponse.json(
      { error: 'Solicitud inválida al crear la sesión.' },
      { status: 400 }
    );
  }
}
