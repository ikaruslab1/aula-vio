import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { searchTransferRecipients } from '@/lib/economy/queries';
import { createServiceSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  if (auth.user.role !== 'student') {
    return NextResponse.json(
      { error: 'Únicamente los estudiantes pueden buscar destinatarios aquí.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q') ?? '';

  try {
    const supabase = createServiceSupabaseClient();
    const recipients = await searchTransferRecipients(
      supabase,
      auth.user.id,
      q,
      10
    );
    return NextResponse.json({ recipients });
  } catch (err) {
    console.error('[api/economy/recipients] Error:', err);
    return NextResponse.json(
      { error: 'No se pudieron buscar estudiantes.' },
      { status: 500 }
    );
  }
}
