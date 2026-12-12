import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { isValidUuid } from '@/lib/economy/queries';
import { normalizeTransferNote } from '@/lib/economy/reward';
import { createServiceSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  if (auth.user.role !== 'student') {
    return NextResponse.json(
      { error: 'Solo los estudiantes pueden realizar transferencias desde su banco.' },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as {
      to_student_id?: unknown;
      amount?: unknown;
      note?: unknown;
    };

    const toStudentId =
      typeof body.to_student_id === 'string' ? body.to_student_id.trim() : '';
    const amount = Number(body.amount);
    const note = normalizeTransferNote(body.note);

    if (!isValidUuid(toStudentId)) {
      return NextResponse.json(
        { error: 'Selecciona un estudiante destinatario válido.' },
        { status: 400 }
      );
    }

    if (toStudentId === auth.user.id) {
      return NextResponse.json(
        { error: 'No puedes transferir nyancoins a tu propia cuenta.' },
        { status: 400 }
      );
    }

    if (!Number.isInteger(amount) || amount <= 0) {
      return NextResponse.json(
        { error: 'El monto debe ser un número entero mayor a 0.' },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();

    const { data: groupId, error: rpcError } = await supabase.rpc(
      'nyancoin_transfer',
      {
        p_from: auth.user.id,
        p_to: toStudentId,
        p_amount: amount,
        p_note: note,
      }
    );

    if (rpcError || !groupId) {
      const msg = rpcError?.message || 'No se pudo completar la transferencia.';
      const isBusinessError =
        /saldo insuficiente|destinatario|propia cuenta|monto/i.test(msg);
      return NextResponse.json(
        { error: msg },
        { status: isBusinessError ? 400 : 500 }
      );
    }

    const { data: wallet } = await supabase
      .from('nyancoin_wallets')
      .select('balance')
      .eq('student_id', auth.user.id)
      .maybeSingle<{ balance: number }>();

    return NextResponse.json({
      ok: true,
      transfer_group_id: String(groupId),
      balance: wallet?.balance ?? 0,
    });
  } catch {
    return NextResponse.json(
      { error: 'Datos inválidos al enviar la transferencia.' },
      { status: 400 }
    );
  }
}
