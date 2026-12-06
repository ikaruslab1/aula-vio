import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { isValidHexColor, normalizeHexColor } from '@/lib/theme';
import type { SubjectRow } from '@/types/database';

export async function POST(request: Request) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      name?: unknown;
      group_code?: unknown;
      schedule_days?: unknown;
      start_time?: unknown;
      end_time?: unknown;
      accent_color?: unknown;
    };

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const groupCode =
      typeof body.group_code === 'string'
        ? body.group_code.trim().toUpperCase()
        : '';
    const scheduleDays = Array.isArray(body.schedule_days)
      ? body.schedule_days
          .filter((d): d is string => typeof d === 'string' && d.trim() !== '')
          .map((d) => d.trim())
      : [];
    const startTime =
      typeof body.start_time === 'string' ? body.start_time.trim() : '';
    const endTime =
      typeof body.end_time === 'string' ? body.end_time.trim() : '';
    const rawAccent =
      typeof body.accent_color === 'string' ? body.accent_color.trim() : '';

    if (!name || !groupCode || !startTime || !endTime) {
      return NextResponse.json(
        {
          error:
            'Nombre de la materia, grupo, hora de inicio y hora de fin son obligatorios.',
        },
        { status: 400 }
      );
    }

    if (scheduleDays.length === 0) {
      return NextResponse.json(
        { error: 'Selecciona al menos un día de clase.' },
        { status: 400 }
      );
    }

    if (rawAccent && !isValidHexColor(rawAccent)) {
      return NextResponse.json(
        { error: 'El color de acento debe ser un código hexadecimal válido (ej. #3B82F6).' },
        { status: 400 }
      );
    }

    const accentColor = normalizeHexColor(rawAccent);
    const supabase = createServiceSupabaseClient();

    const { data, error } = await supabase
      .from('subjects')
      .insert({
        name,
        group_code: groupCode,
        schedule_days: scheduleDays,
        start_time: startTime,
        end_time: endTime,
        accent_color: accentColor,
        professor_id: auth.user.id,
        is_active: true,
      })
      .select('*')
      .single<SubjectRow>();

    if (error || !data) {
      console.error('[api/profesor/subjects/POST] Error:', error);
      return NextResponse.json(
        { error: 'No se pudo crear la materia.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ subject: data }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Solicitud inválida al crear la materia.' },
      { status: 400 }
    );
  }
}
