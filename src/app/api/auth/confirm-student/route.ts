import { NextResponse } from 'next/server';
import { setSessionCookieOnResponse } from '@/lib/auth';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { isValidStudentAccountNumber } from '@/lib/validation';
import type { UserRow } from '@/types/database';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { accountNumber?: unknown };
    const rawAccount =
      typeof body.accountNumber === 'string' ? body.accountNumber : '';

    if (!isValidStudentAccountNumber(rawAccount)) {
      return NextResponse.json(
        { error: 'El número de cuenta UNAM debe tener exactamente 9 dígitos numéricos.' },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();
    const { data, error } = await supabase
      .from('users')
      .select('id, account_number, role')
      .eq('account_number', rawAccount)
      .eq('role', 'student')
      .maybeSingle<Pick<UserRow, 'id' | 'account_number' | 'role'>>();

    if (error || !data) {
      return NextResponse.json(
        { error: 'No se encontró una cuenta de estudiante registrada con ese número.' },
        { status: 404 }
      );
    }

    const response = NextResponse.json({
      ok: true,
      redirectTo: '/materias',
    });

    await setSessionCookieOnResponse(response, {
      id: data.id,
      account_number: data.account_number,
      role: 'student',
    });

    return response;
  } catch (err) {
    console.error('[auth/confirm-student] Error:', err);
    return NextResponse.json(
      { error: 'Error al iniciar sesión.' },
      { status: 500 }
    );
  }
}
