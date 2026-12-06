import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  buildQuizResultsDashboard,
  fetchSingleQuizFull,
} from '@/lib/quiz-queries';
import { reconcileSessionQuizPhaseIfDue } from '@/lib/session-live';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { isSessionInReviewMode } from '@/lib/timezone';
import type { SessionRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string; quizId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { sessionId, quizId } = await context.params;
  const supabase = createServiceSupabaseClient();

  const { data: rawSession } = await supabase
    .from('sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle<SessionRow>();

  if (!rawSession) {
    return NextResponse.json(
      { error: 'Sesión no encontrada.' },
      { status: 404 }
    );
  }

  const session = await reconcileSessionQuizPhaseIfDue(supabase, rawSession);

  const isProfessor = auth.user.role === 'professor';
  const isLiveResultsForThisQuiz =
    session.active_quiz_id === quizId && session.quiz_phase === 'results';
  const isReviewAllowed = isSessionInReviewMode(session);

  if (!isProfessor && !isLiveResultsForThisQuiz && !isReviewAllowed) {
    return NextResponse.json(
      {
        waiting: true,
        error:
          'Este quiz aún no puede consultarse. Aguarda a que el profesor inicie la sesión y dispare la actividad.',
      },
      { status: 403 }
    );
  }

  const fullQuiz = await fetchSingleQuizFull(supabase, quizId);
  if (!fullQuiz || fullQuiz.session_id !== sessionId) {
    return NextResponse.json(
      { error: 'Quiz no encontrado en esta sesión.' },
      { status: 404 }
    );
  }

  const dashboard = await buildQuizResultsDashboard({
    supabase,
    quiz: fullQuiz,
    studentId: auth.user.role === 'student' ? auth.user.id : null,
  });

  return NextResponse.json({ dashboard });
}
