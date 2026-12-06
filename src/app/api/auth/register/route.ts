import { NextResponse } from 'next/server';
import { setSessionCookieOnResponse } from '@/lib/auth';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import {
  isProfessorAccountNumber,
  isValidStudentAccountNumber,
} from '@/lib/validation';
import type { UserRow } from '@/types/database';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      firstName?: unknown;
      paternalSurname?: unknown;
      maternalSurname?: unknown;
      accountNumber?: unknown;
      groupCode?: unknown;
    };

    const firstName =
      typeof body.firstName === 'string' ? body.firstName.trim() : '';
    const paternalSurname =
      typeof body.paternalSurname === 'string'
        ? body.paternalSurname.trim()
        : '';
    const maternalSurname =
      typeof body.maternalSurname === 'string'
        ? body.maternalSurname.trim()
        : '';
    // Para accountNumber validamos sin recortar espacios para rechazar espacios explícitamente
    const rawAccountNumber =
      typeof body.accountNumber === 'string' ? body.accountNumber : '';
    const groupCode =
      typeof body.groupCode === 'string'
        ? body.groupCode.trim().toUpperCase()
        : '';

    if (!firstName || !paternalSurname || !maternalSurname || !groupCode) {
      return NextResponse.json(
        {
          error:
            'Todos los campos (nombre, apellido paterno, apellido materno, cuenta y grupo) son obligatorios.',
        },
        { status: 400 }
      );
    }

    if (isProfessorAccountNumber(rawAccountNumber)) {
      return NextResponse.json(
        {
          error:
            'La cuenta docente debe ingresar desde la pestaña "Iniciar sesión".',
        },
        { status: 400 }
      );
    }

    if (!isValidStudentAccountNumber(rawAccountNumber)) {
      return NextResponse.json(
        {
          error:
            'El número de cuenta UNAM debe contener exactamente 9 dígitos numéricos, sin espacios ni letras.',
        },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();

    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('account_number', rawAccountNumber)
      .maybeSingle<{ id: string }>();

    if (existing) {
      return NextResponse.json(
        {
          error:
            'Este número de cuenta UNAM ya está registrado. Ingresa desde la pestaña "Iniciar sesión".',
        },
        { status: 409 }
      );
    }

    const { data: created, error: insertError } = await supabase
      .from('users')
      .insert({
        account_number: rawAccountNumber,
        first_name: firstName,
        paternal_surname: paternalSurname,
        maternal_surname: maternalSurname,
        group_code: groupCode,
        role: 'student',
      })
      .select('id, account_number, role')
      .single<Pick<UserRow, 'id' | 'account_number' | 'role'>>();

    if (insertError || !created) {
      if (insertError?.code === '23505') {
        return NextResponse.json(
          {
            error:
              'Este número de cuenta UNAM ya está registrado. Ingresa desde la pestaña "Iniciar sesión".',
          },
          { status: 409 }
        );
      }

      console.error('[auth/register] Error creando estudiante:', insertError);
      return NextResponse.json(
        { error: 'No se pudo completar el registro del estudiante.' },
        { status: 500 }
      );
    }

    // Inicia sesión automáticamente sin modal de confirmación
    const response = NextResponse.json({
      ok: true,
      redirectTo: '/materias',
    });

    await setSessionCookieOnResponse(response, {
      id: created.id,
      account_number: created.account_number,
      role: 'student',
    });

    return response;
  } catch (err) {
    console.error('[auth/register] Error:', err);
    return NextResponse.json(
      { error: 'Solicitud de registro inválida.' },
      { status: 400 }
    );
  }
}
