import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  reconcileSessionQuizPhaseIfDue,
  toSessionBroadcastPayload,
} from '@/lib/session-live';
import {
  broadcastToSessionChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';
import type { SessionRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string; quizId: string }>;
}

/**
 * Endpoint idempotente de reconciliación automática:
 * 1) Si venció `quiz_started_at` -> pasa de `countdown` a `active`.
 * 2) Si venció `quiz_ends_at` -> pasa de `countdown`/`active` a `results`.
 * 3) Si el profesor/proyector reporta `connectedStudentsCount > 0` y
 *    `submittedCount >= connectedStudentsCount` -> cierra anticipadamente a `results`.
 */
export async function POST(request: Request, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { sessionId, quizId } = await context.params;
  let connectedStudentsCount = 0;

  try {
    const body = (await request.json().catch(() => ({}))) as {
      connectedStudentsCount?: unknown;
    };
    if (typeof body.connectedStudentsCount === 'number') {
      connectedStudentsCount = Math.max(0, Math.floor(body.connectedStudentsCount));
    }
  } catch {
    // Cuerpo opcional
  }

  const supabase = createServiceSupabaseClient();

  const { data: session } = await supabase
    .from('sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle<SessionRow>();

  if (!session) {
    return NextResponse.json(
      { error: 'Sesión no encontrada.' },
      { status: 404 }
    );
  }

  // 1. Verificar cierre automático por todos los estudiantes conectados (Presence)
  if (
    auth.user.role === 'professor' &&
    connectedStudentsCount > 0 &&
    session.active_quiz_id === quizId &&
    (session.quiz_phase === 'countdown' || session.quiz_phase === 'active')
  ) {
    const { count } = await supabase
      .from('quiz_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('quiz_id', quizId);

    const submittedCount = count ?? 0;
    if (submittedCount >= connectedStudentsCount) {
      const nowIso = new Date().toISOString();
      const { data: closedEarly } = await supabase
        .from('sessions')
        .update({
          quiz_phase: 'results',
          quiz_ends_at: nowIso,
        })
        .eq('id', sessionId)
        .eq('active_quiz_id', quizId)
        .in('quiz_phase', ['countdown', 'active'])
        .select('*')
        .maybeSingle<SessionRow>();

      if (closedEarly) {
        await broadcastToSessionChannel(
          sessionId,
          'session_state',
          toSessionBroadcastPayload(closedEarly, nowIso)
        );
        return NextResponse.json({
          session: closedEarly,
          server_now: nowIso,
        });
      }
    }
  }

  // 2. Reconciliación estándar por reloj del servidor
  const reconciled = await reconcileSessionQuizPhaseIfDue(supabase, session);
  return NextResponse.json({
    session: reconciled,
    server_now: new Date().toISOString(),
  });
}
