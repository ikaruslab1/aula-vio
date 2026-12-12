import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { fetchProfessorLedgerPage } from '@/lib/economy/queries';
import { createServiceSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get('student');
  const kind = searchParams.get('kind');
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const cursor = searchParams.get('cursor');

  try {
    const supabase = createServiceSupabaseClient();
    const result = await fetchProfessorLedgerPage(supabase, {
      studentId,
      kind,
      from,
      to,
      cursor,
      limit: 25,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[api/profesor/economy/transactions] Error:', err);
    return NextResponse.json(
      { error: 'No se pudo cargar el historial global de movimientos.' },
      { status: 500 }
    );
  }
}
