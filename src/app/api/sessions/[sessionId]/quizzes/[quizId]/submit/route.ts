import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { gradeQuizSubmission } from '@/lib/quiz-engine';
import { fetchSingleQuizFull } from '@/lib/quiz-queries';
import {
  broadcastToSessionStaffChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';
import type { QuizSubmissionRow, SessionRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string; quizId: string }>;
}

const NETWORK_LATENCY_GRACE_MS = 2000;

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  if (auth.user.role !== 'student') {
    return NextResponse.json(
      { error: 'Únicamente los estudiantes pueden enviar respuestas a un quiz.' },
      { status: 403 }
    );
  }

  const { sessionId, quizId } = await context.params;

  try {
    const body = (await request.json()) as {
      answers?: unknown;
    };

    const rawAnswers =
      body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)
        ? (body.answers as Record<string, unknown>)
        : {};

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

    if (!session.is_live || session.active_quiz_id !== quizId) {
      return NextResponse.json(
        { error: 'Este quiz no se encuentra activo en este momento.' },
        { status: 409 }
      );
    }

    if (
      session.quiz_phase !== 'countdown' &&
      session.quiz_phase !== 'active'
    ) {
      return NextResponse.json(
        { error: 'El quiz ya cerró la recepción de respuestas.' },
        { status: 409 }
      );
    }

    const serverNowMs = Date.now();
    const startedMs = session.quiz_started_at
      ? Date.parse(session.quiz_started_at)
      : serverNowMs;
    const endsMs = session.quiz_ends_at ? Date.parse(session.quiz_ends_at) : null;

    // Rechazar envíos posteriores a quiz_ends_at + 2 segundos de tolerancia de red
    if (
      endsMs !== null &&
      !Number.isNaN(endsMs) &&
      serverNowMs > endsMs + NETWORK_LATENCY_GRACE_MS
    ) {
      return NextResponse.json(
        { error: 'El tiempo límite para responder el quiz ya expiró.' },
        { status: 409 }
      );
    }

    // Prevenir doble envío en lógica además de UNIQUE (quiz_id, student_id)
    const { data: existingSub } = await supabase
      .from('quiz_submissions')
      .select('id')
      .eq('quiz_id', quizId)
      .eq('student_id', auth.user.id)
      .maybeSingle<{ id: string }>();

    if (existingSub) {
      return NextResponse.json(
        { error: 'Ya registraste tus respuestas en este quiz.' },
        { status: 409 }
      );
    }

    const fullQuiz = await fetchSingleQuizFull(supabase, quizId);
    if (!fullQuiz || fullQuiz.questions.length === 0) {
      return NextResponse.json(
        { error: 'No se encontraron las preguntas del quiz.' },
        { status: 404 }
      );
    }

    const graded = gradeQuizSubmission(fullQuiz, rawAnswers);

    // elapsed_ms medido desde el inicio efectivo del quiz (quiz_started_at)
    const maxAllowedMs = fullQuiz.time_limit_seconds * 1000 + NETWORK_LATENCY_GRACE_MS;
    const elapsedMs = Math.min(
      maxAllowedMs,
      Math.max(0, serverNowMs - (Number.isNaN(startedMs) ? serverNowMs : startedMs))
    );

    // Si en BD seguía como 'countdown' pero ya pasó quiz_started_at, actualizar a 'active'
    if (session.quiz_phase === 'countdown' && serverNowMs >= startedMs) {
      await supabase
        .from('sessions')
        .update({ quiz_phase: 'active' })
        .eq('id', sessionId)
        .eq('active_quiz_id', quizId)
        .eq('quiz_phase', 'countdown');
    }

    const { data: submission, error: insertError } = await supabase
      .from('quiz_submissions')
      .insert({
        quiz_id: quizId,
        session_id: sessionId,
        student_id: auth.user.id,
        answers: graded.cleanAnswers,
        question_scores: graded.questionScores,
        earned_points: graded.earnedPoints,
        correct_count: graded.correctCount,
        total_questions: graded.totalQuestions,
        score_percentage: graded.scorePercentage,
        elapsed_ms: elapsedMs,
      })
      .select('*')
      .single<QuizSubmissionRow>();

    if (insertError || !submission) {
      if (insertError?.code === '23505') {
        return NextResponse.json(
          { error: 'Ya registraste tus respuestas en este quiz.' },
          { status: 409 }
        );
      }
      console.error('[quiz/submit] Error insertando envío:', insertError);
      return NextResponse.json(
        { error: 'No se pudo guardar tu entrega.' },
        { status: 500 }
      );
    }

    // Acreditar nyancoins de forma atómica e idempotente (best-effort: nunca falla la entrega)
    let nyancoinsEarned = 0;
    try {
      const { data: awarded, error: awardError } = await supabase.rpc(
        'nyancoin_award_submission',
        { p_submission_id: submission.id }
      );
      if (awardError) {
        console.error('[quiz/submit] Error otorgando nyancoins:', awardError);
      } else if (typeof awarded === 'number' && Number.isFinite(awarded)) {
        nyancoinsEarned = awarded;
      }
    } catch (awardEx) {
      console.error('[quiz/submit] Excepción otorgando nyancoins:', awardEx);
    }

    const { count } = await supabase
      .from('quiz_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('quiz_id', quizId);

    const submittedCount = count ?? 1;
    const serverNowIso = new Date().toISOString();

    await broadcastToSessionStaffChannel(sessionId, 'quiz_submission_count', {
      session_id: sessionId,
      quiz_id: quizId,
      submitted_count: submittedCount,
      server_now: serverNowIso,
    });

    return NextResponse.json({
      ok: true,
      submission: {
        id: submission.id,
        submitted_at: submission.submitted_at,
        elapsed_ms: submission.elapsed_ms,
      },
      nyancoins_earned: nyancoinsEarned,
      submitted_count: submittedCount,
      server_now: serverNowIso,
    });
  } catch {
    return NextResponse.json(
      { error: 'Datos inválidos al enviar respuestas del quiz.' },
      { status: 400 }
    );
  }
}
