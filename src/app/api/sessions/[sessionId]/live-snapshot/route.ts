import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { buildLiveSessionSnapshot } from '@/lib/session-live';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type { SessionRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;
  const supabase = createServiceSupabaseClient();

  const { data: session, error } = await supabase
    .from('sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle<SessionRow>();

  if (error || !session) {
    return NextResponse.json(
      { error: 'Sesión no encontrada.' },
      { status: 404 }
    );
  }

  const snapshot = await buildLiveSessionSnapshot({
    supabase,
    session,
    user: auth.user,
  });

  return NextResponse.json(snapshot);
}
