import type { SupabaseClient } from '@supabase/supabase-js';
import { hydrateSessionUserFromClaims } from '@/lib/auth';
import type { AuthJwtClaims } from '@/lib/jwt';
import {
  buildQuizResultsDashboard,
  fetchSingleQuizFull,
  toPublicQuiz,
} from '@/lib/quiz-queries';
import {
  broadcastToSessionChannel,
  createServiceSupabaseClient,
} from '@/lib/supabase/server';
import {
  formatFullName,
  type HandRaiseRow,
  type HandRaiseWithStudent,
  type QuizPublic,
  type QuizQuestionType,
  type QuizResultsDashboardData,
  type QuizRow,
  type SessionMessageRow,
  type SessionMessageWithAuthor,
  type SessionResourceRow,
  type SessionRow,
  type SessionStateBroadcastPayload,
  type SessionUser,
  type SubjectRow,
  type UserRow,
} from '@/types/database';

export interface QuizMetaWithCount extends QuizRow {
  questions_count: number;
  question_types: QuizQuestionType[];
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

interface QuizWithQuestionIdsRow extends QuizRow {
  quiz_questions?: Array<{ id: string; question_type?: QuizQuestionType }> | null;
}

type EmbeddedMessageUser = Pick<
  UserRow,
  'id' | 'first_name' | 'paternal_surname' | 'maternal_surname' | 'role' | 'group_code'
>;

interface MessageWithEmbeddedUser extends SessionMessageRow {
  users?: EmbeddedMessageUser | EmbeddedMessageUser[] | null;
}

type EmbeddedHandUser = Pick<
  UserRow,
  | 'id'
  | 'account_number'
  | 'first_name'
  | 'paternal_surname'
  | 'maternal_surname'
  | 'group_code'
>;

interface HandRaiseWithEmbeddedUser extends HandRaiseRow {
  users?: EmbeddedHandUser | EmbeddedHandUser[] | null;
}

interface SessionWithEmbeddedSubject extends SessionRow {
  subjects?: SubjectRow | SubjectRow[] | null;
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
 * Carga mensajes de chat enriquecidos con nombre y rol del autor en 1 sola consulta JOIN.
 */
export async function fetchSessionMessagesWithAuthors(
  supabase: SupabaseClient,
  sessionId: string
): Promise<SessionMessageWithAuthor[]> {
  const { data: rows } = await supabase
    .from('session_messages')
    .select(
      '*, users(id, first_name, paternal_surname, maternal_surname, role, group_code)'
    )
    .eq('session_id', sessionId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true })
    .limit(300)
    .returns<MessageWithEmbeddedUser[]>();

  return (rows ?? []).map((row) => {
    const { users, ...msg } = row;
    const author = Array.isArray(users) ? users[0] : users;
    return {
      ...msg,
      author_name: author
        ? author.role === 'professor'
          ? 'Profesor'
          : formatFullName(author)
        : 'Participante',
      author_role: author?.role ?? 'student',
      author_group: author?.group_code ?? '',
    };
  });
}

/**
 * Carga la cola activa de manos levantadas estrictamente en orden FIFO (`raised_at ASC`) en 1 sola consulta JOIN.
 */
export async function fetchActiveHandRaisesFIFO(
  supabase: SupabaseClient,
  sessionId: string
): Promise<HandRaiseWithStudent[]> {
  const { data: rows } = await supabase
    .from('hand_raises')
    .select(
      '*, users(id, account_number, first_name, paternal_surname, maternal_surname, group_code)'
    )
    .eq('session_id', sessionId)
    .eq('status', 'raised')
    .order('raised_at', { ascending: true })
    .returns<HandRaiseWithEmbeddedUser[]>();

  return (rows ?? []).map((row) => {
    const { users, ...raise } = row;
    const st = Array.isArray(users) ? users[0] : users;
    return {
      ...raise,
      student_name: st ? formatFullName(st) : 'Estudiante',
      account_number: st?.account_number ?? '',
      group_code: st?.group_code ?? '',
    };
  });
}

function mapQuizzesMeta(rows: QuizWithQuestionIdsRow[]): QuizMetaWithCount[] {
  return rows.map((raw) => {
    const { quiz_questions, ...quizBase } = raw;
    const types = Array.from(
      new Set(
        (quiz_questions ?? []).map((q) => q.question_type ?? 'single_choice')
      )
    );
    return {
      ...quizBase,
      questions_count: quiz_questions?.length ?? 0,
      question_types: types,
    };
  });
}

async function resolveActiveQuizSnapshotPart(params: {
  supabase: SupabaseClient;
  session: SessionRow;
  user: SessionUser;
  participatedQuizIds: string[];
}): Promise<{
  activeQuizPublic: QuizPublic | null;
  hasSubmittedActiveQuiz: boolean;
  submittedCount: number;
  activeResultsDashboard: QuizResultsDashboardData | null;
}> {
  const { supabase, session, user, participatedQuizIds } = params;
  if (!session.active_quiz_id) {
    return {
      activeQuizPublic: null,
      hasSubmittedActiveQuiz: false,
      submittedCount: 0,
      activeResultsDashboard: null,
    };
  }

  const [fullActiveQuiz, countRes] = await Promise.all([
    fetchSingleQuizFull(supabase, session.active_quiz_id),
    supabase
      .from('quiz_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('quiz_id', session.active_quiz_id),
  ]);

  if (!fullActiveQuiz) {
    return {
      activeQuizPublic: null,
      hasSubmittedActiveQuiz: false,
      submittedCount: 0,
      activeResultsDashboard: null,
    };
  }

  const activeQuizPublic = toPublicQuiz(
    fullActiveQuiz,
    `${fullActiveQuiz.id}:${session.quiz_started_at ?? ''}`
  );
  const hasSubmittedActiveQuiz = participatedQuizIds.includes(fullActiveQuiz.id);
  const submittedCount = countRes.count ?? 0;

  let activeResultsDashboard: QuizResultsDashboardData | null = null;
  if (session.quiz_phase === 'results') {
    activeResultsDashboard = await buildQuizResultsDashboard({
      supabase,
      quiz: fullActiveQuiz,
      studentId: user.role === 'student' ? user.id : null,
    });
  }

  return {
    activeQuizPublic,
    hasSubmittedActiveQuiz,
    submittedCount,
    activeResultsDashboard,
  };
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

  const [
    resourcesRes,
    quizzesRes,
    messages,
    handRaises,
    studentSubsRes,
    activeQuizMeta,
  ] = await Promise.all([
    supabase
      .from('session_resources')
      .select('*')
      .eq('session_id', reconciledSession.id)
      .order('sort_order', { ascending: true })
      .returns<SessionResourceRow[]>(),
    supabase
      .from('quizzes')
      .select('*, quiz_questions(id, question_type)')
      .eq('session_id', reconciledSession.id)
      .order('after_slide_index', { ascending: true })
      .order('sort_order', { ascending: true })
      .returns<QuizWithQuestionIdsRow[]>(),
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
    reconciledSession.active_quiz_id
      ? Promise.all([
          fetchSingleQuizFull(supabase, reconciledSession.active_quiz_id),
          supabase
            .from('quiz_submissions')
            .select('id', { count: 'exact', head: true })
            .eq('quiz_id', reconciledSession.active_quiz_id),
        ])
      : Promise.resolve(null),
  ]);

  const quizzesMeta = mapQuizzesMeta(quizzesRes.data ?? []);
  const participatedQuizIds = (studentSubsRes.data ?? []).map((r) => r.quiz_id);

  let activeQuizPublic: QuizPublic | null = null;
  let hasSubmittedActiveQuiz = false;
  let submittedCount = 0;
  let activeResultsDashboard: QuizResultsDashboardData | null = null;

  if (activeQuizMeta && activeQuizMeta[0]) {
    const [fullActiveQuiz, countRes] = activeQuizMeta;
    activeQuizPublic = toPublicQuiz(
      fullActiveQuiz,
      `${fullActiveQuiz.id}:${reconciledSession.quiz_started_at ?? ''}`
    );
    hasSubmittedActiveQuiz = participatedQuizIds.includes(fullActiveQuiz.id);
    submittedCount = countRes.count ?? 0;

    if (reconciledSession.quiz_phase === 'results') {
      activeResultsDashboard = await buildQuizResultsDashboard({
        supabase,
        quiz: fullActiveQuiz,
        studentId: user.role === 'student' ? user.id : null,
      });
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

/**
 * Carga en paralelo (1 solo viaje inicial) el usuario, la sesión, su materia y todo el estado
 * en vivo para las páginas de aula (`/sesiones/[id]`, `/control`, `/proyector`).
 */
export async function loadLiveSessionPageBootstrap(params: {
  sessionId: string;
  claims: AuthJwtClaims;
}): Promise<
  | { status: 'unauthorized' }
  | { status: 'not_found' }
  | {
      status: 'ok';
      user: SessionUser;
      subject: SubjectRow;
      initialSnapshot: LiveSessionSnapshot;
    }
> {
  const { sessionId, claims } = params;
  const supabase = createServiceSupabaseClient();

  const [
    user,
    sessionRes,
    resourcesRes,
    quizzesRes,
    messages,
    handRaises,
    studentSubsRes,
  ] = await Promise.all([
    hydrateSessionUserFromClaims(claims),
    supabase
      .from('sessions')
      .select('*, subjects(*)')
      .eq('id', sessionId)
      .maybeSingle<SessionWithEmbeddedSubject>(),
    supabase
      .from('session_resources')
      .select('*')
      .eq('session_id', sessionId)
      .order('sort_order', { ascending: true })
      .returns<SessionResourceRow[]>(),
    supabase
      .from('quizzes')
      .select('*, quiz_questions(id, question_type)')
      .eq('session_id', sessionId)
      .order('after_slide_index', { ascending: true })
      .order('sort_order', { ascending: true })
      .returns<QuizWithQuestionIdsRow[]>(),
    fetchSessionMessagesWithAuthors(supabase, sessionId),
    fetchActiveHandRaisesFIFO(supabase, sessionId),
    claims.role === 'student'
      ? supabase
          .from('quiz_submissions')
          .select('quiz_id')
          .eq('session_id', sessionId)
          .eq('student_id', claims.sub)
          .returns<Array<{ quiz_id: string }>>()
      : Promise.resolve({ data: [] as Array<{ quiz_id: string }> }),
  ]);

  if (!user) {
    return { status: 'unauthorized' };
  }

  const rawSession = sessionRes.data;
  if (!rawSession) {
    return { status: 'not_found' };
  }

  const { subjects: embeddedSubject, ...sessionOnly } = rawSession;
  const subject = Array.isArray(embeddedSubject)
    ? embeddedSubject[0]
    : embeddedSubject;

  if (!subject || (!subject.is_active && user.role !== 'professor')) {
    return { status: 'not_found' };
  }

  const reconciledSession = await reconcileSessionQuizPhaseIfDue(
    supabase,
    sessionOnly
  );

  const participatedQuizIds = (studentSubsRes.data ?? []).map((r) => r.quiz_id);
  const activePart = await resolveActiveQuizSnapshotPart({
    supabase,
    session: reconciledSession,
    user,
    participatedQuizIds,
  });

  return {
    status: 'ok',
    user,
    subject,
    initialSnapshot: {
      server_now: new Date().toISOString(),
      session: reconciledSession,
      resources: resourcesRes.data ?? [],
      quizzes_meta: mapQuizzesMeta(quizzesRes.data ?? []),
      active_quiz_public: activePart.activeQuizPublic,
      has_submitted_active_quiz: activePart.hasSubmittedActiveQuiz,
      submitted_count: activePart.submittedCount,
      active_results_dashboard: activePart.activeResultsDashboard,
      messages,
      hand_raises: handRaises,
      participated_quiz_ids: participatedQuizIds,
    },
  };
}
