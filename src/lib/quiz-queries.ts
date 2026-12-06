import type { SupabaseClient } from '@supabase/supabase-js';
import {
  formatFullName,
  type LeaderboardEntry,
  type PersonalQuestionReview,
  type PersonalQuizSummary,
  type QuestionBreakdownStat,
  type QuizFull,
  type QuizOptionRow,
  type QuizPublic,
  type QuizQuestionRow,
  type QuizResultsDashboardData,
  type QuizRow,
  type QuizSubmissionRow,
  type UserRow,
} from '../types/database.ts';

export interface ValidatedQuestionInput {
  prompt: string;
  options: Array<{
    label: string;
    is_correct: boolean;
  }>;
}

export function validateQuizPayload(body: {
  title?: unknown;
  after_slide_index?: unknown;
  time_limit_seconds?: unknown;
  sort_order?: unknown;
  questions?: unknown;
}):
  | {
      valid: true;
      title: string;
      after_slide_index: number;
      time_limit_seconds: number;
      sort_order: number;
      questions: ValidatedQuestionInput[];
    }
  | { valid: false; error: string } {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const afterSlideIndex = Number(body.after_slide_index);
  const timeLimitSeconds = Number(body.time_limit_seconds);
  const sortOrder =
    body.sort_order !== undefined ? Number(body.sort_order) || 0 : 0;

  if (!title) {
    return { valid: false, error: 'El título del quiz es obligatorio.' };
  }

  if (!Number.isInteger(afterSlideIndex) || afterSlideIndex < 1) {
    return {
      valid: false,
      error: 'La diapositiva de ubicación debe ser un número entero mayor o igual a 1.',
    };
  }

  if (
    !Number.isInteger(timeLimitSeconds) ||
    timeLimitSeconds < 5 ||
    timeLimitSeconds > 3600
  ) {
    return {
      valid: false,
      error: 'El tiempo límite global debe estar entre 5 y 3600 segundos.',
    };
  }

  if (!Array.isArray(body.questions) || body.questions.length < 1) {
    return {
      valid: false,
      error: 'El quiz debe tener al menos una pregunta.',
    };
  }

  const questions: ValidatedQuestionInput[] = [];

  for (let i = 0; i < body.questions.length; i++) {
    const rawQ = body.questions[i] as {
      prompt?: unknown;
      options?: unknown;
    } | null;

    const prompt =
      rawQ && typeof rawQ.prompt === 'string' ? rawQ.prompt.trim() : '';
    if (!prompt) {
      return {
        valid: false,
        error: `La pregunta #${i + 1} requiere un enunciado.`,
      };
    }

    if (!rawQ || !Array.isArray(rawQ.options) || rawQ.options.length < 2) {
      return {
        valid: false,
        error: `La pregunta #${i + 1} debe tener al menos 2 opciones de respuesta.`,
      };
    }

    const cleanOptions: Array<{ label: string; is_correct: boolean }> = [];
    let correctCount = 0;

    for (let j = 0; j < rawQ.options.length; j++) {
      const rawOpt = rawQ.options[j] as {
        label?: unknown;
        is_correct?: unknown;
      } | null;
      const label =
        rawOpt && typeof rawOpt.label === 'string' ? rawOpt.label.trim() : '';

      if (!label) {
        return {
          valid: false,
          error: `La opción #${j + 1} de la pregunta #${i + 1} no puede estar vacía.`,
        };
      }

      const isCorrect = Boolean(rawOpt?.is_correct);
      if (isCorrect) correctCount += 1;

      cleanOptions.push({
        label,
        is_correct: isCorrect,
      });
    }

    if (correctCount !== 1) {
      return {
        valid: false,
        error: `La pregunta #${i + 1} debe tener exactamente 1 opción marcada como correcta.`,
      };
    }

    questions.push({ prompt, options: cleanOptions });
  }

  return {
    valid: true,
    title,
    after_slide_index: afterSlideIndex,
    time_limit_seconds: timeLimitSeconds,
    sort_order: sortOrder,
    questions,
  };
}

/**
 * Carga todos los quizzes de una sesión con sus preguntas y opciones completas (solo servidor).
 */
export async function fetchFullQuizzesForSession(
  supabase: SupabaseClient,
  sessionId: string
): Promise<QuizFull[]> {
  const { data: quizzesData } = await supabase
    .from('quizzes')
    .select('*')
    .eq('session_id', sessionId)
    .order('after_slide_index', { ascending: true })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
    .returns<QuizRow[]>();

  const quizzes = quizzesData ?? [];
  if (quizzes.length === 0) return [];

  const quizIds = quizzes.map((q) => q.id);
  const { data: questionsData } = await supabase
    .from('quiz_questions')
    .select('*')
    .in('quiz_id', quizIds)
    .order('sort_order', { ascending: true })
    .returns<QuizQuestionRow[]>();

  const questions = questionsData ?? [];
  const questionIds = questions.map((q) => q.id);

  let options: QuizOptionRow[] = [];
  if (questionIds.length > 0) {
    const { data: optionsData } = await supabase
      .from('quiz_options')
      .select('*')
      .in('question_id', questionIds)
      .order('sort_order', { ascending: true })
      .returns<QuizOptionRow[]>();
    options = optionsData ?? [];
  }

  const optionsByQuestion = new Map<string, QuizOptionRow[]>();
  for (const opt of options) {
    const list = optionsByQuestion.get(opt.question_id) ?? [];
    list.push(opt);
    optionsByQuestion.set(opt.question_id, list);
  }

  const questionsByQuiz = new Map<string, QuizFull['questions']>();
  for (const q of questions) {
    const list = questionsByQuiz.get(q.quiz_id) ?? [];
    list.push({
      ...q,
      options: optionsByQuestion.get(q.id) ?? [],
    });
    questionsByQuiz.set(q.quiz_id, list);
  }

  return quizzes.map((quiz) => ({
    ...quiz,
    questions: questionsByQuiz.get(quiz.id) ?? [],
  }));
}

/**
 * Carga un único quiz completo por ID.
 */
export async function fetchSingleQuizFull(
  supabase: SupabaseClient,
  quizId: string
): Promise<QuizFull | null> {
  const { data: quiz } = await supabase
    .from('quizzes')
    .select('*')
    .eq('id', quizId)
    .maybeSingle<QuizRow>();

  if (!quiz) return null;

  const { data: questionsData } = await supabase
    .from('quiz_questions')
    .select('*')
    .eq('quiz_id', quiz.id)
    .order('sort_order', { ascending: true })
    .returns<QuizQuestionRow[]>();

  const questions = questionsData ?? [];
  const questionIds = questions.map((q) => q.id);

  let options: QuizOptionRow[] = [];
  if (questionIds.length > 0) {
    const { data: optionsData } = await supabase
      .from('quiz_options')
      .select('*')
      .in('question_id', questionIds)
      .order('sort_order', { ascending: true })
      .returns<QuizOptionRow[]>();
    options = optionsData ?? [];
  }

  return {
    ...quiz,
    questions: questions.map((q) => ({
      ...q,
      options: options.filter((o) => o.question_id === q.id),
    })),
  };
}

/**
 * Elimina el campo `is_correct` para entregar preguntas activas al estudiante de forma segura.
 */
export function toPublicQuiz(quiz: QuizFull): QuizPublic {
  return {
    id: quiz.id,
    session_id: quiz.session_id,
    after_slide_index: quiz.after_slide_index,
    title: quiz.title,
    time_limit_seconds: quiz.time_limit_seconds,
    sort_order: quiz.sort_order,
    was_triggered: quiz.was_triggered,
    created_at: quiz.created_at,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      quiz_id: q.quiz_id,
      prompt: q.prompt,
      sort_order: q.sort_order,
      options: q.options.map((opt) => ({
        id: opt.id,
        question_id: opt.question_id,
        label: opt.label,
        sort_order: opt.sort_order,
      })),
    })),
  };
}

/**
 * Construye todas las métricas del Dashboard Post-Quiz y Modo Repaso:
 * - Resultado personal (si `studentId` está presente)
 * - Top 3 (mayor puntaje primero y desempate por menor `elapsed_ms`)
 * - Tiempo promedio del grupo
 * - Ponderación grupal de aciertos vs. errores (resumen global + desglose por pregunta)
 */
export async function buildQuizResultsDashboard(params: {
  supabase: SupabaseClient;
  quiz: QuizFull;
  studentId?: string | null;
}): Promise<QuizResultsDashboardData> {
  const { supabase, quiz, studentId } = params;

  const { data: submissionsData } = await supabase
    .from('quiz_submissions')
    .select('*')
    .eq('quiz_id', quiz.id)
    .order('correct_count', { ascending: false })
    .order('elapsed_ms', { ascending: true })
    .order('submitted_at', { ascending: true })
    .returns<QuizSubmissionRow[]>();

  const submissions = submissionsData ?? [];
  const totalSubmissions = submissions.length;

  // Hidratar nombres de estudiantes para el Top 3
  const topCandidates = submissions.slice(0, 3);
  const userMap = new Map<
    string,
    Pick<
      UserRow,
      'id' | 'first_name' | 'paternal_surname' | 'maternal_surname' | 'group_code'
    >
  >();

  if (topCandidates.length > 0) {
    const topUserIds = topCandidates.map((s) => s.student_id);
    const { data: usersData } = await supabase
      .from('users')
      .select('id, first_name, paternal_surname, maternal_surname, group_code')
      .in('id', topUserIds)
      .returns<
        Array<
          Pick<
            UserRow,
            | 'id'
            | 'first_name'
            | 'paternal_surname'
            | 'maternal_surname'
            | 'group_code'
          >
        >
      >();

    for (const u of usersData ?? []) {
      userMap.set(u.id, u);
    }
  }

  const topThree: LeaderboardEntry[] = topCandidates.map((sub, idx) => {
    const u = userMap.get(sub.student_id);
    return {
      rank: idx + 1,
      student_id: sub.student_id,
      student_name: u ? formatFullName(u) : 'Estudiante',
      group_code: u?.group_code ?? '—',
      correct_count: sub.correct_count,
      total_questions: sub.total_questions,
      score_percentage: Number(sub.score_percentage),
      elapsed_ms: sub.elapsed_ms,
    };
  });

  const averageElapsedMs =
    totalSubmissions > 0
      ? Math.round(
          submissions.reduce((acc, s) => acc + s.elapsed_ms, 0) /
            totalSubmissions
        )
      : 0;

  let groupTotalCorrect = 0;
  let groupTotalIncorrect = 0;

  const questionBreakdown: QuestionBreakdownStat[] = quiz.questions.map((q) => {
    const correctOpt = q.options.find((o) => o.is_correct) ?? q.options[0];
    let qCorrect = 0;
    let qIncorrect = 0;

    for (const sub of submissions) {
      const chosenId = sub.answers?.[q.id];
      if (chosenId && correctOpt && chosenId === correctOpt.id) {
        qCorrect += 1;
      } else {
        qIncorrect += 1;
      }
    }

    groupTotalCorrect += qCorrect;
    groupTotalIncorrect += qIncorrect;

    const qTotal = qCorrect + qIncorrect;
    const correctPct =
      qTotal > 0 ? Math.round((qCorrect / qTotal) * 1000) / 10 : 0;
    const incorrectPct =
      qTotal > 0 ? Math.round((qIncorrect / qTotal) * 1000) / 10 : 0;

    return {
      question_id: q.id,
      prompt: q.prompt,
      sort_order: q.sort_order,
      correct_option_id: correctOpt?.id ?? '',
      correct_option_label: correctOpt?.label ?? '',
      correct_count: qCorrect,
      incorrect_count: qIncorrect,
      correct_percentage: correctPct,
      incorrect_percentage: incorrectPct,
    };
  });

  const groupGrandTotal = groupTotalCorrect + groupTotalIncorrect;
  const groupCorrectPct =
    groupGrandTotal > 0
      ? Math.round((groupTotalCorrect / groupGrandTotal) * 1000) / 10
      : 0;
  const groupIncorrectPct =
    groupGrandTotal > 0
      ? Math.round((groupTotalIncorrect / groupGrandTotal) * 1000) / 10
      : 0;

  let personal: PersonalQuizSummary | null = null;
  if (studentId) {
    const ownSub = submissions.find((s) => s.student_id === studentId) ?? null;

    const personalQuestions: PersonalQuestionReview[] = quiz.questions.map(
      (q) => {
        const correctOpt = q.options.find((o) => o.is_correct) ?? q.options[0];
        const selectedOptionId = ownSub?.answers?.[q.id] ?? null;
        const selectedOpt = selectedOptionId
          ? q.options.find((o) => o.id === selectedOptionId) ?? null
          : null;

        return {
          question_id: q.id,
          prompt: q.prompt,
          sort_order: q.sort_order,
          selected_option_id: selectedOptionId,
          selected_option_label: selectedOpt?.label ?? null,
          correct_option_id: correctOpt?.id ?? '',
          correct_option_label: correctOpt?.label ?? '',
          is_correct: Boolean(
            selectedOptionId && correctOpt && selectedOptionId === correctOpt.id
          ),
          options: q.options,
        };
      }
    );

    personal = {
      participated: Boolean(ownSub),
      correct_count: ownSub?.correct_count ?? 0,
      total_questions: quiz.questions.length,
      score_percentage: ownSub ? Number(ownSub.score_percentage) : 0,
      elapsed_ms: ownSub?.elapsed_ms ?? null,
      submitted_at: ownSub?.submitted_at ?? null,
      questions: personalQuestions,
    };
  }

  return {
    quiz: {
      id: quiz.id,
      session_id: quiz.session_id,
      after_slide_index: quiz.after_slide_index,
      title: quiz.title,
      time_limit_seconds: quiz.time_limit_seconds,
      sort_order: quiz.sort_order,
      was_triggered: quiz.was_triggered,
      created_at: quiz.created_at,
    },
    total_submissions: totalSubmissions,
    average_elapsed_ms: averageElapsedMs,
    group_total_correct: groupTotalCorrect,
    group_total_incorrect: groupTotalIncorrect,
    group_correct_percentage: groupCorrectPct,
    group_incorrect_percentage: groupIncorrectPct,
    top_three: topThree,
    question_breakdown: questionBreakdown,
    personal,
  };
}
