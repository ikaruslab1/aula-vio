import type { SupabaseClient } from '@supabase/supabase-js';
import {
  formatFullName,
  type LeaderboardEntry,
  type NyancoinQuizStats,
  type PersonalQuestionReview,
  type PersonalQuizSummary,
  type QuestionBreakdownStat,
  type QuizFull,
  type QuizOptionRow,
  type QuizQuestionRow,
  type QuizResultsDashboardData,
  type QuizRow,
  type QuizSubmissionRow,
  type UserRow,
} from '../types/database.ts';
import { computeQuestionCoins } from './economy/reward.ts';
import {
  buildCorrectAnswerSummary,
  buildPersonalQuestionReview,
  gradeQuestion,
  toPublicQuiz,
  validateQuizPayload,
  type ValidatedQuestionInput,
} from './quiz-engine/index.ts';

export { toPublicQuiz, validateQuizPayload, type ValidatedQuestionInput };

interface QuizQuestionEmbedded extends QuizQuestionRow {
  quiz_options?: QuizOptionRow[] | null;
}

interface QuizFullEmbedded extends QuizRow {
  quiz_questions?: QuizQuestionEmbedded[] | null;
}

function mapEmbeddedQuizToFull(raw: QuizFullEmbedded): QuizFull {
  const { quiz_questions, ...quizBase } = raw;
  const questions = [...(quiz_questions ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((q) => {
      const { quiz_options, ...qBase } = q;
      const options = [...(quiz_options ?? [])].sort(
        (a, b) => a.sort_order - b.sort_order
      );
      return {
        ...qBase,
        question_type: qBase.question_type ?? 'single_choice',
        config: qBase.config ?? {},
        options,
      };
    });

  return {
    ...quizBase,
    questions,
  };
}

/**
 * Carga todos los quizzes de una sesión con sus preguntas y opciones completas en 1 sola consulta (solo servidor).
 */
export async function fetchFullQuizzesForSession(
  supabase: SupabaseClient,
  sessionId: string
): Promise<QuizFull[]> {
  const { data: quizzesData } = await supabase
    .from('quizzes')
    .select('*, quiz_questions(*, quiz_options(*))')
    .eq('session_id', sessionId)
    .order('after_slide_index', { ascending: true })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
    .returns<QuizFullEmbedded[]>();

  return (quizzesData ?? []).map(mapEmbeddedQuizToFull);
}

/**
 * Carga un único quiz completo por ID en 1 sola consulta.
 */
export async function fetchSingleQuizFull(
  supabase: SupabaseClient,
  quizId: string
): Promise<QuizFull | null> {
  const { data: quiz } = await supabase
    .from('quizzes')
    .select('*, quiz_questions(*, quiz_options(*))')
    .eq('id', quizId)
    .maybeSingle<QuizFullEmbedded>();

  if (!quiz) return null;
  return mapEmbeddedQuizToFull(quiz);
}

function resolveSubmissionEarnedPoints(sub: QuizSubmissionRow): number {
  const raw =
    sub.earned_points !== undefined && sub.earned_points !== null
      ? Number(sub.earned_points)
      : Number(sub.correct_count);
  return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : 0;
}

/**
 * Construye todas las métricas del Dashboard Post-Quiz y Modo Repaso:
 * - Resultado personal (si `studentId` está presente) con detalle por tipo y puntaje parcial
 * - Top 3 (mayor `earned_points` primero y desempate por menor `elapsed_ms`)
 * - Tiempo promedio del grupo
 * - Ponderación grupal (puntos obtenidos vs. posibles + desglose perfecto/parcial/incorrecto por pregunta)
 */
export async function buildQuizResultsDashboard(params: {
  supabase: SupabaseClient;
  quiz: QuizFull;
  studentId?: string | null;
}): Promise<QuizResultsDashboardData> {
  const { supabase, quiz, studentId } = params;

  type EmbeddedStudentUser = Pick<
    UserRow,
    'id' | 'first_name' | 'paternal_surname' | 'maternal_surname' | 'group_code'
  >;

  interface SubmissionWithUser extends QuizSubmissionRow {
    users?: EmbeddedStudentUser | EmbeddedStudentUser[] | null;
  }

  const { data: submissionsData } = await supabase
    .from('quiz_submissions')
    .select(
      '*, users(id, first_name, paternal_surname, maternal_surname, group_code)'
    )
    .eq('quiz_id', quiz.id)
    .order('correct_count', { ascending: false })
    .order('elapsed_ms', { ascending: true })
    .order('submitted_at', { ascending: true })
    .returns<SubmissionWithUser[]>();

  const submissions = [...(submissionsData ?? [])].sort((a, b) => {
    const ptsDiff =
      resolveSubmissionEarnedPoints(b) - resolveSubmissionEarnedPoints(a);
    if (Math.abs(ptsDiff) > 1e-6) return ptsDiff;
    if (a.elapsed_ms !== b.elapsed_ms) return a.elapsed_ms - b.elapsed_ms;
    return a.submitted_at.localeCompare(b.submitted_at);
  });

  const totalSubmissions = submissions.length;

  // Hidratar nombres de estudiantes para el Top 3 directamente desde el JOIN
  const topCandidates = submissions.slice(0, 3);
  const topThree: LeaderboardEntry[] = topCandidates.map((sub, idx) => {
    const u = Array.isArray(sub.users) ? sub.users[0] : sub.users;
    return {
      rank: idx + 1,
      student_id: sub.student_id,
      student_name: u ? formatFullName(u) : 'Estudiante',
      group_code: u?.group_code ?? '—',
      earned_points: resolveSubmissionEarnedPoints(sub),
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

  const currentCoinsPerCorrect = Math.max(
    0,
    Number(quiz.coins_per_correct ?? 10) || 0
  );

  // Consultar recompensas reales acreditadas en el ledger + saldo del estudiante en paralelo
  // antes de calcular desglose para respetar el coins_per_correct congelado al momento del pago.
  const submissionIds = submissions.map((s) => s.id);
  const [rewardsRes, walletRes] = await Promise.all([
    submissionIds.length > 0
      ? supabase
          .from('nyancoin_transactions')
          .select('source_submission_id, amount, metadata')
          .eq('kind', 'quiz_reward')
          .in('source_submission_id', submissionIds)
          .returns<
            Array<{
              source_submission_id: string | null;
              amount: number;
              metadata: Record<string, unknown> | null;
            }>
          >()
      : Promise.resolve({
          data: [] as Array<{
            source_submission_id: string | null;
            amount: number;
            metadata: Record<string, unknown> | null;
          }>,
        }),
    studentId
      ? supabase
          .from('nyancoin_wallets')
          .select('balance')
          .eq('student_id', studentId)
          .maybeSingle<{ balance: number }>()
      : Promise.resolve({ data: null as { balance: number } | null }),
  ]);

  const awardedBySubmission = new Map<string, number>();
  const paidCoinsPerCorrectBySubmission = new Map<string, number>();
  for (const row of rewardsRes.data ?? []) {
    if (row.source_submission_id) {
      awardedBySubmission.set(row.source_submission_id, Number(row.amount) || 0);
      const rawPaidRate = Number(row.metadata?.coins_per_correct);
      if (Number.isFinite(rawPaidRate) && rawPaidRate >= 0) {
        paidCoinsPerCorrectBySubmission.set(
          row.source_submission_id,
          Math.floor(rawPaidRate)
        );
      }
    }
  }

  // Si existen pagos en el ledger, usar la tasa congelada de ese pago para la estadística del quiz
  const firstPaidRate = paidCoinsPerCorrectBySubmission.values().next().value;
  const effectiveQuizCoinsPerCorrect =
    typeof firstPaidRate === 'number' ? firstPaidRate : currentCoinsPerCorrect;

  let groupTotalEarnedPoints = 0;
  let groupTotalCorrect = 0;
  let groupTotalIncorrect = 0;

  const questionBreakdown: QuestionBreakdownStat[] = quiz.questions.map((q) => {
    const qType = q.question_type ?? 'single_choice';
    const correctOpt =
      qType === 'single_choice'
        ? q.options.find((o) => o.is_correct) ?? q.options[0]
        : undefined;
    const summaryData = buildCorrectAnswerSummary(q);

    let qCorrect = 0;
    let qPartial = 0;
    let qIncorrect = 0;
    let qScoreSum = 0;
    let qCoinsSum = 0;

    for (const sub of submissions) {
      const storedScore = sub.question_scores?.[q.id];
      const score =
        typeof storedScore === 'number' && Number.isFinite(storedScore)
          ? Math.min(1, Math.max(0, storedScore))
          : gradeQuestion(q, sub.answers?.[q.id]).score;

      const subAwarded = awardedBySubmission.get(sub.id) ?? 0;
      const subRate =
        paidCoinsPerCorrectBySubmission.get(sub.id) ??
        (subAwarded > 0 ? effectiveQuizCoinsPerCorrect : 0);
      const qCoins = subAwarded > 0 ? computeQuestionCoins(score, subRate) : 0;
      qCoinsSum += qCoins;

      qScoreSum += score;
      if (score >= 1) {
        qCorrect += 1;
      } else if (score > 0) {
        qPartial += 1;
      } else {
        qIncorrect += 1;
      }
    }

    groupTotalEarnedPoints += qScoreSum;
    groupTotalCorrect += qCorrect;
    groupTotalIncorrect += qIncorrect + qPartial;

    const qTotal = qCorrect + qPartial + qIncorrect;
    const correctPct =
      qTotal > 0 ? Math.round((qCorrect / qTotal) * 1000) / 10 : 0;
    const partialPct =
      qTotal > 0 ? Math.round((qPartial / qTotal) * 1000) / 10 : 0;
    const incorrectPct =
      qTotal > 0
        ? Math.max(0, Math.round((100 - correctPct - partialPct) * 10) / 10)
        : 0;
    const avgScorePct =
      qTotal > 0 ? Math.round((qScoreSum / qTotal) * 1000) / 10 : 0;
    const avgCoins =
      qTotal > 0 ? Math.round((qCoinsSum / qTotal) * 10) / 10 : 0;

    return {
      question_id: q.id,
      question_type: qType,
      prompt: q.prompt,
      sort_order: q.sort_order,
      correct_option_id: correctOpt?.id ?? '',
      correct_option_label: correctOpt?.label ?? summaryData.summary,
      correct_summary: summaryData.summary,
      hotspot_preview: summaryData.hotspot_preview,
      correct_count: qCorrect,
      partial_count: qPartial,
      incorrect_count: qIncorrect,
      correct_percentage: correctPct,
      partial_percentage: partialPct,
      incorrect_percentage: incorrectPct,
      average_score_percentage: avgScorePct,
      average_nyancoins: avgCoins,
      total_nyancoins: qCoinsSum,
    };
  });

  let totalAwarded = 0;
  let maxAwarded = 0;
  for (const sub of submissions) {
    const coins = awardedBySubmission.get(sub.id) ?? 0;
    totalAwarded += coins;
    if (coins > maxAwarded) maxAwarded = coins;
  }

  const nyancoinsStats: NyancoinQuizStats = {
    coins_per_correct: effectiveQuizCoinsPerCorrect,
    max_possible_per_student:
      effectiveQuizCoinsPerCorrect * quiz.questions.length,
    total_awarded: totalAwarded,
    average_awarded:
      totalSubmissions > 0
        ? Math.round((totalAwarded / totalSubmissions) * 10) / 10
        : 0,
    max_awarded: maxAwarded,
  };

  const groupTotalPossiblePoints = totalSubmissions * quiz.questions.length;
  const roundedEarned = Math.round(groupTotalEarnedPoints * 100) / 100;
  const groupCorrectPct =
    groupTotalPossiblePoints > 0
      ? Math.round((roundedEarned / groupTotalPossiblePoints) * 1000) / 10
      : 0;
  const groupIncorrectPct =
    groupTotalPossiblePoints > 0
      ? Math.max(0, Math.round((100 - groupCorrectPct) * 10) / 10)
      : 0;

  let personal: PersonalQuizSummary | null = null;
  if (studentId) {
    const ownSub = submissions.find((s) => s.student_id === studentId) ?? null;
    const ownCoinsEarned = ownSub
      ? awardedBySubmission.get(ownSub.id) ?? 0
      : 0;
    const ownPaidRate = ownSub
      ? paidCoinsPerCorrectBySubmission.get(ownSub.id) ?? 0
      : 0;

    const personalQuestions: PersonalQuestionReview[] = quiz.questions.map(
      (q) => {
        const review = buildPersonalQuestionReview(
          q,
          ownSub?.answers?.[q.id],
          ownSub?.question_scores?.[q.id]
        );
        return {
          ...review,
          nyancoins_earned:
            ownSub && ownCoinsEarned > 0
              ? computeQuestionCoins(review.score, ownPaidRate)
              : 0,
        };
      }
    );

    personal = {
      participated: Boolean(ownSub),
      earned_points: ownSub ? resolveSubmissionEarnedPoints(ownSub) : 0,
      correct_count: ownSub?.correct_count ?? 0,
      total_questions: quiz.questions.length,
      score_percentage: ownSub ? Number(ownSub.score_percentage) : 0,
      elapsed_ms: ownSub?.elapsed_ms ?? null,
      submitted_at: ownSub?.submitted_at ?? null,
      nyancoins_earned: ownCoinsEarned,
      current_balance: walletRes.data?.balance ?? 0,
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
      coins_per_correct: currentCoinsPerCorrect,
      sort_order: quiz.sort_order,
      was_triggered: quiz.was_triggered,
      created_at: quiz.created_at,
    },
    total_submissions: totalSubmissions,
    average_elapsed_ms: averageElapsedMs,
    group_total_earned_points: roundedEarned,
    group_total_possible_points: groupTotalPossiblePoints,
    group_total_correct: groupTotalCorrect,
    group_total_incorrect: groupTotalIncorrect,
    group_correct_percentage: groupCorrectPct,
    group_incorrect_percentage: groupIncorrectPct,
    top_three: topThree,
    question_breakdown: questionBreakdown,
    nyancoins_stats: nyancoinsStats,
    personal,
  };
}
