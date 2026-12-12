import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { isValidUuid } from '@/lib/economy/queries';
import {
  MAX_PROFESSOR_GIFT_AMOUNT,
  validateGiftNote,
} from '@/lib/economy/reward';
import { createServiceSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      student_ids?: unknown;
      group_code?: unknown;
      amount?: unknown;
      note?: unknown;
    };

    const amount = Number(body.amount);
    if (
      !Number.isInteger(amount) ||
      amount < 1 ||
      amount > MAX_PROFESSOR_GIFT_AMOUNT
    ) {
      return NextResponse.json(
        {
          error: `El monto debe ser un entero entre 1 y ${MAX_PROFESSOR_GIFT_AMOUNT} nyancoins.`,
        },
        { status: 400 }
      );
    }

    const noteCheck = validateGiftNote(body.note);
    if (!noteCheck.valid) {
      return NextResponse.json({ error: noteCheck.error }, { status: 400 });
    }

    const supabase = createServiceSupabaseClient();
    let targetIds: string[] = [];

    const groupCode =
      typeof body.group_code === 'string' ? body.group_code.trim() : '';

    if (groupCode) {
      const { data: groupStudents, error: groupErr } = await supabase
        .from('users')
        .select('id')
        .eq('role', 'student')
        .eq('group_code', groupCode)
        .returns<Array<{ id: string }>>();

      if (groupErr) {
        console.error('[api/profesor/economy/gift] Error buscando grupo:', groupErr);
        return NextResponse.json(
          { error: 'No se pudieron consultar los estudiantes del grupo.' },
          { status: 500 }
        );
      }

      targetIds = (groupStudents ?? []).map((u) => u.id);
      if (targetIds.length === 0) {
        return NextResponse.json(
          { error: `No hay estudiantes registrados en el grupo ${groupCode}.` },
          { status: 400 }
        );
      }
    } else if (Array.isArray(body.student_ids)) {
      targetIds = body.student_ids.filter((id): id is string => isValidUuid(id));
    }

    if (targetIds.length === 0) {
      return NextResponse.json(
        { error: 'Selecciona al menos un estudiante o un grupo destinatario.' },
        { status: 400 }
      );
    }

    const { data: giftedCount, error: rpcError } = await supabase.rpc(
      'nyancoin_professor_gift',
      {
        p_professor: auth.user.id,
        p_student_ids: targetIds,
        p_amount: amount,
        p_note: noteCheck.note,
      }
    );

    if (rpcError) {
      console.error('[api/profesor/economy/gift] Error RPC:', rpcError);
      return NextResponse.json(
        { error: rpcError.message || 'No se pudo entregar el regalo.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      gifted_count: Number(giftedCount) || targetIds.length,
    });
  } catch {
    return NextResponse.json(
      { error: 'Datos inválidos al regalar nyancoins.' },
      { status: 400 }
    );
  }
}
