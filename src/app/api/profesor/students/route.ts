import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type { UserRow } from '@/types/database';

export async function GET() {
  const auth = await requireApiProfessor();
  if (!auth.ok) {
    return auth.response;
  }

  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('users')
    .select(
      'id, account_number, first_name, paternal_surname, maternal_surname, group_code, role, created_at, updated_at'
    )
    .eq('role', 'student')
    .order('paternal_surname', { ascending: true })
    .order('maternal_surname', { ascending: true })
    .order('first_name', { ascending: true })
    .returns<UserRow[]>();

  if (error) {
    console.error('[api/profesor/students] Error listando estudiantes:', error);
    return NextResponse.json(
      { error: 'No se pudo cargar el padrón de estudiantes.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ students: data ?? [] });
}
