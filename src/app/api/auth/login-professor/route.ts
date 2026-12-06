import { NextResponse } from 'next/server';
import { setSessionCookieOnResponse } from '@/lib/auth';
import { getProfessorPin } from '@/lib/env';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import {
  PROFESSOR_ACCOUNT_NUMBER,
  isProfessorAccountNumber,
  timingSafeStringEqual,
} from '@/lib/validation';
import type { UserRow } from '@/types/database';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      accountNumber?: unknown;
      pin?: unknown;
    };

    const rawAccount =
      typeof body.accountNumber === 'string' ? body.accountNumber : '';
    const rawPin = typeof body.pin === 'string' ? body.pin : '';

    if (!isProfessorAccountNumber(rawAccount)) {
      return NextResponse.json(
        { error: 'Cuenta docente inválida.' },
        { status: 400 }
      );
    }

    if (!/^\d+$/.test(rawPin)) {
      return NextResponse.json(
        { error: 'El PIN docente debe contener únicamente números.' },
        { status: 400 }
      );
    }

    const expectedPin = getProfessorPin();
    if (!timingSafeStringEqual(rawPin, expectedPin)) {
      return NextResponse.json(
        { error: 'PIN docente incorrecto. Verifica e intenta de nuevo.' },
        { status: 401 }
      );
    }

    const supabase = createServiceSupabaseClient();

    // Asegurar de manera idempotente que el usuario profesor 922609 exista en la tabla users
    const { data: existingProf } = await supabase
      .from('users')
      .select('id, account_number, role')
      .eq('account_number', PROFESSOR_ACCOUNT_NUMBER)
      .maybeSingle<Pick<UserRow, 'id' | 'account_number' | 'role'>>();

    let professorRecord = existingProf;

    if (!professorRecord) {
      const { data: inserted, error: insertError } = await supabase
        .from('users')
        .insert({
          account_number: PROFESSOR_ACCOUNT_NUMBER,
          first_name: 'Profesor',
          paternal_surname: 'Titular',
          maternal_surname: 'UNAM',
          group_code: 'DOCENTE',
          role: 'professor',
        })
        .select('id, account_number, role')
        .single<Pick<UserRow, 'id' | 'account_number' | 'role'>>();

      if (insertError || !inserted) {
        console.error('[auth/login-professor] Error inicializando profesor:', insertError);
        return NextResponse.json(
          { error: 'Error al validar el perfil docente en la base de datos.' },
          { status: 500 }
        );
      }
      professorRecord = inserted;
    }

    const response = NextResponse.json({
      ok: true,
      redirectTo: '/materias',
    });

    await setSessionCookieOnResponse(response, {
      id: professorRecord.id,
      account_number: PROFESSOR_ACCOUNT_NUMBER,
      role: 'professor',
    });

    return response;
  } catch (err) {
    console.error('[auth/login-professor] Error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo procesar el inicio de sesión docente.',
      },
      { status: 500 }
    );
  }
}
