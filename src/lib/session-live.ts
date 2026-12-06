import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildQuizResultsDashboard,
  fetchSingleQuizFull,
  toPublicQuiz,
} from '@/lib/quiz-queries';
import { broadcastToSessionChannel } from '@/lib/supabase/server';
import {
  formatFullName,
  type HandRaiseRow,
  type HandRaiseWithStudent,
  type QuizPublic,
  type QuizResultsDashboardData,
  type QuizRow,
  type SessionMessageRow,
  type SessionMessageWithAuthor,
  type SessionResourceRow,
  type SessionRow,
  type SessionStateBroadcastPayload,
  type SessionUser,
  type UserRow,
} from '@/types/database';

export interface QuizMetaWithCount extends QuizRow {
  questions_count: number;
}

export interface LiveSessionSnapshot {
  server_now: string;
  session: SessionRow;
  resources: SessionResourceRow[];
  quizzes_meta: QuizMetaWithCount[];
  active_quiz_public: QuizPublic | null;
  has_submitted_active_quiz: boolean;
  submitted_count: number;
  active_results_dashboard: QuizResultsDashboardData | null;
  messages: SessionMessageWithAuthor[];
  hand_raises: HandRaiseWithStudent[];
  participated_quiz_ids: string[];
}

export function toSessionBroadcastPayload(
  session: SessionRow,
  serverNowIso: string = new Date().toISOString()
): SessionStateBroadcastPayload {
  return {
    session_id: session.id,
    is_live: session.is_live,
    has_ended: session.has_ended,
    current_slide_index: session.current_slide_index,
    active_quiz_id: session.active_quiz_id,
    quiz_phase: session.quiz_phase,
    quiz_started_at: session.quiz_started_at,
    quiz_ends_at: session.quiz_ends_at,
    server_now: serverNowIso,
  };
}

/**
 * Reconcilia de manera atómica e idempotente la fase de un quiz en curso si ya venció
 * la cuenta regresiva o el tiempo límite global.
 */
export async function reconcileSessionQuizPhaseIfDue(
  supabase: SupabaseClient,
  session: SessionRow
): Promise<SessionRow> {
  if (!session.active_quiz_id) {
    return session;
  }

  const nowMs = Date.now();
  const startedMs = session.quiz_started_at
    ? Date.parse(session.quiz_started_at)
    : null;
  const endsMs = session.quiz_ends_at ? Date.parse(session.quiz_ends_at) : null;

  // Si el tiempo límite ya concluyó, transicionar idempotentemente a 'results'
  if (
    (session.quiz_phase === 'countdown' || session.quiz_phase === 'active') &&
    endsMs !== null &&
    !Number.isNaN(endsMs) &&
    nowMs >= endsMs
  ) {
    const { data: updated } = await supabase
      .from('sessions')
      .update({ quiz_phase: 'results' })
      .eq('id', session.id)
      .eq('active_quiz_id', session.active_quiz_id)
      .in('quiz_phase', ['countdown', 'active'])
      .select('*')
      .maybeSingle<SessionRow>();

    if (updated) {
      await broadcastToSessionChannel(
        session.id,
        'session_state',
        toSessionBroadcastPayload(updated)
      );
      return updated;
    }

    const { data: fresh } = await supabase
      .from('sessions')
      .select('*')
      .eq('id', session.id)
      .maybeSingle<SessionRow>();
    return fresh ?? session;
  }

  // Si terminó la cuenta regresiva de 3s y sigue antes de endsMs, transicionar a 'active'
  if (
    session.quiz_phase === 'countdown' &&
    startedMs !== null &&
    !Number.isNaN(startedMs) &&
    nowMs >= startedMs
  ) {
    const { data: updated } = await supabase
      .from('sessions')
      .update({ quiz_phase: 'active' })
      .eq('id', session.id)
      .eq('active_quiz_id', session.active_quiz_id)
      .eq('quiz_phase', 'countdown')
      .select('*')
      .maybeSingle<SessionRow>();

    if (updated) {
      await broadcastToSessionChannel(
        session.id,
        'session_state',
        toSessionBroadcastPayload(updated)
      );
      return updated;
    }
  }

  return session;
}

/**
 * Carga mensajes de chat enriquecidos con nombre y rol del autor.
 */
export async function fetchSessionMessagesWithAuthors(
  supabase: SupabaseClient,
  sessionId: string
): Promise<SessionMessageWithAuthor[]> {
  const { data: rows } = await supabase
    .from('session_messages')
    .select('*')
    .eq('session_id', sessionId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true })
    .limit(300)
    .returns<SessionMessageRow[]>();

  const messages = rows ?? [];
  if (messages.length === 0) return [];

  const userIds = Array.from(new Set(messages.map((m) => m.user_id)));
  const { data: users } = await supabase
    .from('users')
    .select(
      'id, first_name, paternal_surname, maternal_surname, role, group_code'
    )
    .in('id', userIds)
    .returns<
      Array<
        Pick<
          UserRow,
          | 'id'
          | 'first_name'
          | 'paternal_surname'
          | 'maternal_surname'
          | 'role'
          | 'group_code'
        >
      >
    >();

  const userMap = new Map(
    (users ?? []).map((u) => [
      u.id,
      {
        name: u.role === 'professor' ? 'Profesor' : formatFullName(u),
        role: u.role,
        group: u.group_code,
      },
    ])
  );

  return messages.map((msg) => {
    const author = userMap.get(msg.user_id);
    return {
      ...msg,
      author_name: author?.name ?? 'Participante',
      author_role: author?.role ?? 'student',
      author_group: author?.group ?? '',
    };
  });
}

/**
 * Carga la cola activa de manos levantadas estrictamente en orden FIFO (`raised_at ASC`).
 */
export async function fetchActiveHandRaisesFIFO(
  supabase: SupabaseClient,
  sessionId: string
): Promise<HandRaiseWithStudent[]> {
  const { data: rows } = await supabase
    .from('hand_raises')
    .select('*')
    .eq('session_id', sessionId)
    .eq('status', 'raised')
    .order('raised_at', { ascending: true })
    .returns<HandRaiseRow[]>();

  const raises = rows ?? [];
  if (raises.length === 0) return [];

  const studentIds = Array.from(new Set(raises.map((r) => r.student_id)));
  const { data: users } = await supabase
    .from('users')
    .select(
      'id, account_number, first_name, paternal_surname, maternal_surname, group_code'
    )
    .in('id', studentIds)
    .returns<
      Array<
        Pick<
          UserRow,
          | 'id'
          | 'account_number'
          | 'first_name'
          | 'paternal_surname'
          | 'maternal_surname'
          | 'group_code'
        >
      >
    >();

  const studentMap = new Map((users ?? []).map((u) => [u.id, u]));

  return raises.map((r) => {
    const st = studentMap.get(r.student_id);
    return {
      ...r,
      student_name: st ? formatFullName(st) : 'Estudiante',
      account_number: st?.account_number ?? '',
      group_code: st?.group_code ?? '',
    };
  });
}

/**
 * Construye el snapshot completo para hidratar la vista del estudiante, proyector o control remoto.
 */
export async function buildLiveSessionSnapshot(params: {
  supabase: SupabaseClient;
  session: SessionRow;
  user: SessionUser;
}): Promise<LiveSessionSnapshot> {
  const { supabase, user } = params;
  const reconciledSession = await reconcileSessionQuizPhaseIfDue(
    supabase,
    params.session
  );

  const [resourcesRes, quizzesRes, messages, handRaises, studentSubsRes] =
    await Promise.all([
      supabase
        .from('session_resources')
        .select('*')
        .eq('session_id', reconciledSession.id)
        .order('sort_order', { ascending: true })
        .returns<SessionResourceRow[]>(),
      supabase
        .from('quizzes')
        .select('*')
        .eq('session_id', reconciledSession.id)
        .order('after_slide_index', { ascending: true })
        .order('sort_order', { ascending: true })
        .returns<QuizRow[]>(),
      fetchSessionMessagesWithAuthors(supabase, reconciledSession.id),
      fetchActiveHandRaisesFIFO(supabase, reconciledSession.id),
      user.role === 'student'
        ? supabase
            .from('quiz_submissions')
            .select('quiz_id')
            .eq('session_id', reconciledSession.id)
            .eq('student_id', user.id)
            .returns<Array<{ quiz_id: string }>>()
        : Promise.resolve({ data: [] as Array<{ quiz_id: string }> }),
    ]);

  const quizzes = quizzesRes.data ?? [];
  let questionCountByQuiz = new Map<string, number>();

  if (quizzes.length > 0) {
    const { data: qRows } = await supabase
      .from('quiz_questions')
      .select('quiz_id')
      .in(
        'quiz_id',
        quizzes.map((q) => q.id)
      )
      .returns<Array<{ quiz_id: string }>>();

    questionCountByQuiz = new Map<string, number>();
    for (const row of qRows ?? []) {
      questionCountByQuiz.set(
        row.quiz_id,
        (questionCountByQuiz.get(row.quiz_id) ?? 0) + 1
      );
    }
  }

  const quizzesMeta: QuizMetaWithCount[] = quizzes.map((q) => ({
    ...q,
    questions_count: questionCountByQuiz.get(q.id) ?? 0,
  }));

  const participatedQuizIds = (studentSubsRes.data ?? []).map((r) => r.quiz_id);

  let activeQuizPublic: QuizPublic | null = null;
  let hasSubmittedActiveQuiz = false;
  let submittedCount = 0;
  let activeResultsDashboard: QuizResultsDashboardData | null = null;

  if (reconciledSession.active_quiz_id) {
    const fullActiveQuiz = await fetchSingleQuizFull(
      supabase,
      reconciledSession.active_quiz_id
    );

    if (fullActiveQuiz) {
      activeQuizPublic = toPublicQuiz(fullActiveQuiz);
      hasSubmittedActiveQuiz = participatedQuizIds.includes(fullActiveQuiz.id);

      const { count } = await supabase
        .from('quiz_submissions')
        .select('id', { count: 'exact', head: true })
        .eq('quiz_id', fullActiveQuiz.id);

      submittedCount = count ?? 0;

      if (reconciledSession.quiz_phase === 'results') {
        activeResultsDashboard = await buildQuizResultsDashboard({
          supabase,
          quiz: fullActiveQuiz,
          studentId: user.role === 'student' ? user.id : null,
        });
      }
    }
  }

  return {
    server_now: new Date().toISOString(),
    session: reconciledSession,
    resources: resourcesRes.data ?? [],
    quizzes_meta: quizzesMeta,
    active_quiz_public: activeQuizPublic,
    has_submitted_active_quiz: hasSubmittedActiveQuiz,
    submitted_count: submittedCount,
    active_results_dashboard: activeResultsDashboard,
    messages,
    hand_raises: handRaises,
    participated_quiz_ids: participatedQuizIds,
  };
}
