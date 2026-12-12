import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { fetchProfessorBalances } from '@/lib/economy/queries';
import { createServiceSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const group = searchParams.get('group');
  const q = searchParams.get('q');

  try {
    const supabase = createServiceSupabaseClient();
    const result = await fetchProfessorBalances(supabase, { group, q });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[api/profesor/economy/students] Error:', err);
    return NextResponse.json(
      { error: 'No se pudieron consultar los saldos de los estudiantes.' },
      { status: 500 }
    );
  }
}
