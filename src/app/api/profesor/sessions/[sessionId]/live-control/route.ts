import { NextResponse } from 'next/server';
import { requireApiProfessor } from '@/lib/auth';
import { fetchSingleQuizFull, toPublicQuiz } from '@/lib/quiz-queries';
import { toSessionBroadcastPayload } from '@/lib/session-live';
import {
  broadcastToSessionChannel,
  broadcastToSubjectChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';
import type { QuizPublic, QuizRow, SessionRow } from '@/types/database';

interface RouteContext {
  params: Promise<{ sessionId: string }>;
}

const COUNTDOWN_DURATION_MS = 3000;

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireApiProfessor();
  if (!auth.ok) return auth.response;

  const { sessionId } = await context.params;

  try {
    const body = (await request.json()) as {
      action?: unknown;
      slideIndex?: unknown;
      quizId?: unknown;
      resetSubmissions?: unknown;
    };

    const action = typeof body.action === 'string' ? body.action : '';
    const supabase = createServiceSupabaseClient();

    const { data: session, error: fetchError } = await supabase
      .from('sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle<SessionRow>();

    if (fetchError || !session) {
      return NextResponse.json(
        { error: 'Sesión no encontrada.' },
        { status: 404 }
      );
    }

    let updatedSession: SessionRow | null = null;
    let activeQuizPublic: QuizPublic | null = null;

    if (action === 'start_live') {
      if (session.is_live && !session.has_ended) {
        return NextResponse.json({
          session,
          active_quiz_public: null,
          server_now: new Date().toISOString(),
        });
      }

      const { data, error } = await supabase
        .from('sessions')
        .update({
          is_live: true,
          has_ended: false,
        })
        .eq('id', sessionId)
        .select('*')
        .single<SessionRow>();

      if (error || !data) {
        return NextResponse.json(
          { error: 'No se pudo iniciar la sesión en vivo.' },
          { status: 500 }
        );
      }
      updatedSession = data;
    } else if (action === 'end_live') {
      if (!session.is_live && session.has_ended && !session.active_quiz_id) {
        return NextResponse.json({
          session,
          active_quiz_public: null,
          server_now: new Date().toISOString(),
        });
      }

      const { data, error } = await supabase
        .from('sessions')
        .update({
          is_live: false,
          has_ended: true,
          active_quiz_id: null,
          quiz_phase: 'idle',
          quiz_started_at: null,
          quiz_ends_at: null,
        })
        .eq('id', sessionId)
        .select('*')
        .single<SessionRow>();

      if (error || !data) {
        return NextResponse.json(
          { error: 'No se pudo finalizar la sesión en vivo.' },
          { status: 500 }
        );
      }
      updatedSession = data;
    } else if (action === 'set_slide') {
      const rawSlide = Number(body.slideIndex);
      if (!Number.isInteger(rawSlide) || rawSlide < 1) {
        return NextResponse.json(
          { error: 'Número de diapositiva inválido.' },
          { status: 400 }
        );
      }

      const maxSlide = Math.max(1, session.total_slides || 1);
      const clampedSlide = Math.min(Math.max(1, rawSlide), maxSlide);

      // Evitar escritura a BD y broadcast redundante si la diapositiva no cambió
      if (clampedSlide === session.current_slide_index) {
        return NextResponse.json({
          session,
          active_quiz_public: null,
          server_now: new Date().toISOString(),
        });
      }

      const { data, error } = await supabase
        .from('sessions')
        .update({ current_slide_index: clampedSlide })
        .eq('id', sessionId)
        .select('*')
        .single<SessionRow>();

      if (error || !data) {
        return NextResponse.json(
          { error: 'No se pudo cambiar la diapositiva.' },
          { status: 500 }
        );
      }
      updatedSession = data;
    } else if (action === 'trigger_quiz') {
      if (!session.is_live) {
        return NextResponse.json(
          {
            error:
              'Debes pulsar "Iniciar sesión en vivo" antes de disparar un quiz.',
          },
          { status: 400 }
        );
      }

      const quizId = typeof body.quizId === 'string' ? body.quizId : '';
      if (!quizId) {
        return NextResponse.json(
          { error: 'Falta el identificador del quiz.' },
          { status: 400 }
        );
      }

      const { data: quiz } = await supabase
        .from('quizzes')
        .select('*')
        .eq('id', quizId)
        .eq('session_id', sessionId)
        .maybeSingle<QuizRow>();

      if (!quiz) {
        return NextResponse.json(
          { error: 'Quiz no encontrado para esta sesión.' },
          { status: 404 }
        );
      }

      if (body.resetSubmissions === true) {
        await supabase.from('quiz_submissions').delete().eq('quiz_id', quiz.id);
      }

      const serverNowMs = Date.now();
      const effectiveStartMs = serverNowMs + COUNTDOWN_DURATION_MS;
      const endsAtMs = effectiveStartMs + quiz.time_limit_seconds * 1000;

      await supabase
        .from('quizzes')
        .update({ was_triggered: true })
        .eq('id', quiz.id);

      const { data, error } = await supabase
        .from('sessions')
        .update({
          active_quiz_id: quiz.id,
          quiz_phase: 'countdown',
          quiz_started_at: new Date(effectiveStartMs).toISOString(),
          quiz_ends_at: new Date(endsAtMs).toISOString(),
        })
        .eq('id', sessionId)
        .select('*')
        .single<SessionRow>();

      if (error || !data) {
        return NextResponse.json(
          { error: 'No se pudo disparar el quiz.' },
          { status: 500 }
        );
      }

      const fullQuiz = await fetchSingleQuizFull(supabase, quiz.id);
      if (fullQuiz) {
        activeQuizPublic = toPublicQuiz(
          fullQuiz,
          `${fullQuiz.id}:${data.quiz_started_at ?? ''}`
        );
      }

      updatedSession = data;
    } else if (action === 'activate_quiz') {
      const quizId =
        typeof body.quizId === 'string'
          ? body.quizId
          : session.active_quiz_id ?? '';

      const { data } = await supabase
        .from('sessions')
        .update({ quiz_phase: 'active' })
        .eq('id', sessionId)
        .eq('active_quiz_id', quizId)
        .eq('quiz_phase', 'countdown')
        .select('*')
        .maybeSingle<SessionRow>();

      if (data) {
        updatedSession = data;
      } else {
        const { data: current } = await supabase
          .from('sessions')
          .select('*')
          .eq('id', sessionId)
          .single<SessionRow>();
        updatedSession = current;
      }
    } else if (action === 'finish_quiz_now') {
      const quizId =
        typeof body.quizId === 'string'
          ? body.quizId
          : session.active_quiz_id ?? '';

      const nowIso = new Date().toISOString();
      const { data } = await supabase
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

      if (data) {
        updatedSession = data;
      } else {
        const { data: current } = await supabase
          .from('sessions')
          .select('*')
          .eq('id', sessionId)
          .single<SessionRow>();
        updatedSession = current;
      }
    } else if (action === 'continue_presentation') {
      const maxSlide = Math.max(1, session.total_slides || 1);
      const nextSlide = Math.min(maxSlide, session.current_slide_index + 1);

      const { data, error } = await supabase
        .from('sessions')
        .update({
          active_quiz_id: null,
          quiz_phase: 'idle',
          quiz_started_at: null,
          quiz_ends_at: null,
          current_slide_index: nextSlide,
        })
        .eq('id', sessionId)
        .select('*')
        .single<SessionRow>();

      if (error || !data) {
        return NextResponse.json(
          { error: 'No se pudo reanudar la presentación.' },
          { status: 500 }
        );
      }
      updatedSession = data;
    } else {
      return NextResponse.json(
        { error: `Acción de control desconocida: "${action}".` },
        { status: 400 }
      );
    }

    if (!updatedSession) {
      return NextResponse.json(
        { error: 'No fue posible actualizar el estado de la sesión.' },
        { status: 500 }
      );
    }

    const serverNowIso = new Date().toISOString();
    const broadcastTasks: Promise<void>[] = [
      broadcastToSessionChannel(sessionId, 'session_state', {
        ...toSessionBroadcastPayload(updatedSession, serverNowIso),
        active_quiz_public: activeQuizPublic,
      }),
    ];

    // Notificar al tablero de sesiones únicamente cuando cambia el estado En vivo / Finalizado
    if (action === 'start_live' || action === 'end_live') {
      broadcastTasks.push(
        broadcastToSubjectChannel(
          updatedSession.subject_id,
          'session_live_status',
          {
            session_id: updatedSession.id,
            is_live: updatedSession.is_live,
            has_ended: updatedSession.has_ended,
          }
        )
      );
    }

    await Promise.all(broadcastTasks);

    return NextResponse.json({
      session: updatedSession,
      active_quiz_public: activeQuizPublic,
      server_now: serverNowIso,
    });
  } catch {
    return NextResponse.json(
      { error: 'Solicitud inválida en control en vivo.' },
      { status: 400 }
    );
  }
}
