import { NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { validateLoginAccountFormat } from '@/lib/validation';
import type { UserRow } from '@/types/database';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { accountNumber?: unknown };
    const rawAccount =
      typeof body.accountNumber === 'string' ? body.accountNumber : '';

    const validation = validateLoginAccountFormat(rawAccount);
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error ?? 'Número de cuenta inválido.' },
        { status: 400 }
      );
    }

    if (validation.isProfessor) {
      return NextResponse.json({
        status: 'professor_pin_required' as const,
      });
    }

    const supabase = createServiceSupabaseClient();
    const { data, error } = await supabase
      .from('users')
      .select(
        'id, account_number, first_name, paternal_surname, maternal_surname, group_code, role'
      )
      .eq('account_number', rawAccount)
      .eq('role', 'student')
      .maybeSingle<UserRow>();

    if (error) {
      console.error('[auth/lookup] Error consultando usuario:', error);
      return NextResponse.json(
        { error: 'No se pudo consultar la cuenta en la base de datos.' },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json({
        status: 'not_found' as const,
        accountNumber: rawAccount,
      });
    }

    return NextResponse.json({
      status: 'found_student' as const,
      student: {
        id: data.id,
        account_number: data.account_number,
        first_name: data.first_name,
        paternal_surname: data.paternal_surname,
        maternal_surname: data.maternal_surname,
        group_code: data.group_code,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Solicitud inválida.' },
      { status: 400 }
    );
  }
}
