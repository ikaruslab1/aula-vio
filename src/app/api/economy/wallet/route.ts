import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { fetchStudentWalletPage } from '@/lib/economy/queries';
import { createServiceSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  if (auth.user.role !== 'student') {
    return NextResponse.json(
      { error: 'Únicamente los estudiantes tienen billetera de nyancoins.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const cursor = searchParams.get('cursor');
  const kind = searchParams.get('kind');

  try {
    const supabase = createServiceSupabaseClient();
    const wallet = await fetchStudentWalletPage(supabase, auth.user.id, {
      cursor,
      kind,
      limit: 20,
    });
    return NextResponse.json(wallet);
  } catch (err) {
    console.error('[api/economy/wallet] Error:', err);
    return NextResponse.json(
      { error: 'No se pudo cargar tu información del banco.' },
      { status: 500 }
    );
  }
}
