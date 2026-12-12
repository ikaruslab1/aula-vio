import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import {
  fetchSingleQuizFull,
  validateQuizPayload,
} from '@/lib/quiz-queries';
import {
  broadcastToSessionChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';

interface RouteContext {
  params: Promise<{ sessionId: string; quizId: string }>;
}

export async function PUT(request: Request, context: RouteContext) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { sessionId, quizId } = await context.params;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const validation = validateQuizPayload(body);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const supabase = createServiceSupabaseClient();

    const { data: savedQuizId, error: rpcError } = await supabase.rpc(
      'save_quiz_atomic',
      {
        p_quiz_id: quizId,
        p_session_id: sessionId,
        p_after_slide_index: validation.after_slide_index,
        p_title: validation.title,
        p_time_limit_seconds: validation.time_limit_seconds,
        p_sort_order: validation.sort_order,
        p_questions: validation.questions,
        p_coins_per_correct: validation.coins_per_correct,
      }
    );

    if (rpcError || !savedQuizId) {
      console.error('[api/profesor/quizzes/PUT] Error RPC:', rpcError);
      return NextResponse.json(
        {
          error:
            rpcError?.message || 'No se pudo actualizar el quiz solicitado.',
        },
        { status: 500 }
      );
    }

    const fullQuiz = await fetchSingleQuizFull(supabase, String(savedQuizId));
    await broadcastToSessionChannel(sessionId, 'quizzes_changed', {
      session_id: sessionId,
      server_now: new Date().toISOString(),
    });

    return NextResponse.json({ quiz: fullQuiz });
  } catch {
    return NextResponse.json(
      { error: 'Datos inválidos al actualizar el quiz.' },
      { status: 400 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { sessionId, quizId } = await context.params;
  const supabase = createServiceSupabaseClient();

  const { error } = await supabase
    .from('quizzes')
    .delete()
    .eq('id', quizId)
    .eq('session_id', sessionId);

  if (error) {
    console.error('[api/profesor/quizzes/DELETE] Error:', error);
    return NextResponse.json(
      { error: 'No se pudo eliminar el quiz.' },
      { status: 500 }
    );
  }

  await broadcastToSessionChannel(sessionId, 'quizzes_changed', {
    session_id: sessionId,
    server_now: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true });
}
