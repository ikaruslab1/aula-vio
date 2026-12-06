import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import {
  isProfessorAccountNumber,
  isValidStudentAccountNumber,
} from '@/lib/validation';
import type { UserRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ studentId: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireApiProfessor();
  if (!auth.ok) {
    return auth.response;
  }

  const { studentId } = await context.params;

  try {
    const body = (await request.json()) as {
      first_name?: unknown;
      paternal_surname?: unknown;
      maternal_surname?: unknown;
      account_number?: unknown;
      group_code?: unknown;
    };

    const firstName =
      typeof body.first_name === 'string' ? body.first_name.trim() : '';
    const paternalSurname =
      typeof body.paternal_surname === 'string'
        ? body.paternal_surname.trim()
        : '';
    const maternalSurname =
      typeof body.maternal_surname === 'string'
        ? body.maternal_surname.trim()
        : '';
    const rawAccountNumber =
      typeof body.account_number === 'string' ? body.account_number : '';
    const groupCode =
      typeof body.group_code === 'string'
        ? body.group_code.trim().toUpperCase()
        : '';

    if (!firstName || !paternalSurname || !maternalSurname || !groupCode) {
      return NextResponse.json(
        {
          error:
            'Nombre, apellido paterno, apellido materno y grupo son obligatorios.',
        },
        { status: 400 }
      );
    }

    if (
      isProfessorAccountNumber(rawAccountNumber) ||
      !isValidStudentAccountNumber(rawAccountNumber)
    ) {
      return NextResponse.json(
        {
          error:
            'El número de cuenta del estudiante debe tener exactamente 9 dígitos numéricos sin espacios.',
        },
        { status: 400 }
      );
    }

    const supabase = createServiceSupabaseClient();

    // Validar unicidad de número de cuenta contra otros usuarios
    const { data: conflict } = await supabase
      .from('users')
      .select('id')
      .eq('account_number', rawAccountNumber)
      .neq('id', studentId)
      .maybeSingle<{ id: string }>();

    if (conflict) {
      return NextResponse.json(
        {
          error:
            'Ese número de cuenta ya pertenece a otro usuario registrado.',
        },
        { status: 409 }
      );
    }

    const { data: updated, error } = await supabase
      .from('users')
      .update({
        first_name: firstName,
        paternal_surname: paternalSurname,
        maternal_surname: maternalSurname,
        account_number: rawAccountNumber,
        group_code: groupCode,
      })
      .eq('id', studentId)
      .eq('role', 'student')
      .select(
        'id, account_number, first_name, paternal_surname, maternal_surname, group_code, role, created_at, updated_at'
      )
      .maybeSingle<UserRow>();

    if (error) {
      console.error('[api/profesor/students/PATCH] Error:', error);
      return NextResponse.json(
        { error: 'Error al guardar los cambios del estudiante.' },
        { status: 500 }
      );
    }

    if (!updated) {
      return NextResponse.json(
        { error: 'Estudiante no encontrado.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ student: updated });
  } catch {
    return NextResponse.json(
      { error: 'Datos inválidos para actualizar estudiante.' },
      { status: 400 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireApiProfessor();
  if (!auth.ok) {
    return auth.response;
  }

  const { studentId } = await context.params;
  const supabase = createServiceSupabaseClient();

  const { error } = await supabase
    .from('users')
    .delete()
    .eq('id', studentId)
    .eq('role', 'student');

  if (error) {
    console.error('[api/profesor/students/DELETE] Error:', error);
    return NextResponse.json(
      { error: 'No se pudo eliminar el registro del estudiante.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
