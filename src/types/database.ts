import type {
  HotspotZone,
  QuestionReviewDetail,
  QuizQuestionConfig,
  QuizQuestionPublicConfig,
  QuizQuestionType,
  StoredQuizAnswers,
} from './quiz-types.ts';

export * from './quiz-types.ts';

export type UserRole = 'student' | 'professor';

export type QuizPhase = 'idle' | 'countdown' | 'active' | 'results';

export type HandRaiseStatus = 'raised' | 'resolved' | 'cancelled';

export interface UserRow {
  id: string;
  account_number: string;
  first_name: string;
  paternal_surname: string;
  maternal_surname: string;
  group_code: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface SessionUser {
  id: string;
  account_number: string;
  first_name: string;
  paternal_surname: string;
  maternal_surname: string;
  group_code: string;
  role: UserRole;
}

export type SubjectSemester = 2 | 3 | 4 | 5 | 6;

export interface SubjectRow {
  id: string;
  name: string;
  group_code: string;
  semester: number;
  background_image_url: string | null;
  schedule_days: string[];
  start_time: string;
  end_time: string;
  accent_color: string;
  professor_id: string;
  is_active: boolean;
  created_at: string;
}

export interface SessionRow {
  id: string;
  subject_id: string;
  title: string;
  session_date: string; // YYYY-MM-DD
  start_time: string; // HH:mm:ss or HH:mm
  end_time: string; // HH:mm:ss or HH:mm
  background_image_url: string | null;
  google_slides_url: string | null;
  pdf_storage_path: string | null;
  pdf_public_url: string | null;
  total_slides: number;
  is_live: boolean;
  has_ended: boolean;
  current_slide_index: number;
  active_quiz_id: string | null;
  quiz_phase: QuizPhase;
  quiz_started_at: string | null;
  quiz_ends_at: string | null;
  created_at: string;
}

export interface SessionWithSubject extends SessionRow {
  subject: SubjectRow;
}

export interface SessionResourceRow {
  id: string;
  session_id: string;
  title: string;
  url: string;
  sort_order: number;
  created_at: string;
}

export interface QuizRow {
  id: string;
  session_id: string;
  after_slide_index: number;
  title: string;
  time_limit_seconds: number;
  coins_per_correct?: number;
  sort_order: number;
  was_triggered: boolean;
  created_at: string;
}

export interface QuizQuestionRow {
  id: string;
  quiz_id: string;
  prompt: string;
  question_type?: QuizQuestionType;
  config?: QuizQuestionConfig;
  sort_order: number;
}

export interface QuizOptionRow {
  id: string;
  question_id: string;
  label: string;
  is_correct: boolean;
  sort_order: number;
}

export interface QuizOptionPublic {
  id: string;
  question_id: string;
  label: string;
  sort_order: number;
}

export interface QuizQuestionPublic {
  id: string;
  quiz_id: string;
  prompt: string;
  question_type: QuizQuestionType;
  public_config: QuizQuestionPublicConfig;
  sort_order: number;
  options: QuizOptionPublic[];
}

export interface QuizQuestionWithAnswers extends QuizQuestionRow {
  options: QuizOptionRow[];
}

export interface QuizFull extends QuizRow {
  questions: QuizQuestionWithAnswers[];
}

export interface QuizPublic extends QuizRow {
  questions: QuizQuestionPublic[];
}

export interface QuizSubmissionRow {
  id: string;
  quiz_id: string;
  session_id: string;
  student_id: string;
  answers: StoredQuizAnswers;
  earned_points?: number;
  question_scores?: Record<string, number>;
  correct_count: number;
  total_questions: number;
  score_percentage: number;
  elapsed_ms: number;
  submitted_at: string;
}

export interface SessionMessageRow {
  id: string;
  session_id: string;
  user_id: string;
  content: string;
  is_deleted: boolean;
  created_at: string;
}

export interface SessionMessageWithAuthor extends SessionMessageRow {
  author_name: string;
  author_role: UserRole;
  author_group: string;
}

export interface HandRaiseRow {
  id: string;
  session_id: string;
  student_id: string;
  status: HandRaiseStatus;
  raised_at: string;
  resolved_at: string | null;
}

export interface HandRaiseWithStudent extends HandRaiseRow {
  student_name: string;
  account_number: string;
  group_code: string;
}

// ============================================================================
// Tiempo real (Broadcast + Presence)
// ============================================================================
export interface PresenceParticipant {
  userId: string;
  role: UserRole;
  accountNumber?: string;
  fullName?: string;
  groupCode?: string;
  joinedAt?: string;
}

export interface SessionStateBroadcastPayload {
  session_id: string;
  is_live: boolean;
  has_ended: boolean;
  current_slide_index: number;
  active_quiz_id: string | null;
  quiz_phase: QuizPhase;
  quiz_started_at: string | null;
  quiz_ends_at: string | null;
  server_now: string;
}

export interface QuizSubmissionBroadcastPayload {
  session_id: string;
  quiz_id: string;
  submitted_count: number;
  server_now: string;
}

export interface HandRaiseBroadcastPayload {
  action: 'raised' | 'resolved' | 'cancelled';
  hand_raise: HandRaiseWithStudent;
  server_now: string;
}

export interface ChatBroadcastPayload {
  action: 'created' | 'deleted';
  message: SessionMessageWithAuthor;
  server_now: string;
}

// ============================================================================
// Dashboard Post-Quiz y Modo Repaso
// ============================================================================
export interface LeaderboardEntry {
  rank: number;
  student_id: string;
  student_name: string;
  group_code: string;
  earned_points: number;
  correct_count: number;
  total_questions: number;
  score_percentage: number;
  elapsed_ms: number;
}

export interface QuestionBreakdownStat {
  question_id: string;
  question_type: QuizQuestionType;
  prompt: string;
  sort_order: number;
  correct_option_id: string;
  correct_option_label: string;
  correct_summary: string;
  hotspot_preview: { image_url: string; zone: HotspotZone } | null;
  correct_count: number;
  partial_count: number;
  incorrect_count: number;
  correct_percentage: number;
  partial_percentage: number;
  incorrect_percentage: number;
  average_score_percentage: number;
  average_nyancoins?: number;
  total_nyancoins?: number;
}

export interface PersonalQuestionReview {
  question_id: string;
  question_type: QuizQuestionType;
  prompt: string;
  sort_order: number;
  score: number; // 0..1
  nyancoins_earned?: number;
  selected_option_id: string | null;
  selected_option_label: string | null;
  correct_option_id: string;
  correct_option_label: string;
  is_correct: boolean;
  options: QuizOptionRow[];
  review_detail: QuestionReviewDetail;
}

export interface PersonalQuizSummary {
  participated: boolean;
  earned_points: number;
  correct_count: number;
  total_questions: number;
  score_percentage: number;
  elapsed_ms: number | null;
  submitted_at: string | null;
  nyancoins_earned?: number;
  current_balance?: number;
  questions: PersonalQuestionReview[];
}

export interface NyancoinQuizStats {
  coins_per_correct: number;
  max_possible_per_student: number;
  total_awarded: number;
  average_awarded: number;
  max_awarded: number;
}

export interface QuizResultsDashboardData {
  quiz: QuizRow;
  total_submissions: number;
  average_elapsed_ms: number;
  group_total_earned_points: number;
  group_total_possible_points: number;
  group_total_correct: number;
  group_total_incorrect: number;
  group_correct_percentage: number;
  group_incorrect_percentage: number;
  top_three: LeaderboardEntry[];
  question_breakdown: QuestionBreakdownStat[];
  nyancoins_stats?: NyancoinQuizStats;
  personal: PersonalQuizSummary | null; // null en proyector o profesor
}

// ============================================================================
// Economía de Nyancoins (Banco y transferencias)
// ============================================================================
export type NyancoinTransactionKind =
  | 'quiz_reward'
  | 'transfer_out'
  | 'transfer_in'
  | 'professor_gift'
  | 'purchase';

export interface NyancoinWalletTotals {
  quiz_earned: number;
  gifts_received: number;
  transfers_sent: number;
  spent: number;
}

export interface NyancoinTransactionView {
  id: string;
  student_id: string;
  student_name?: string;
  student_group?: string;
  student_account_number?: string; // Solo presente en endpoints del profesor
  amount: number;
  kind: NyancoinTransactionKind;
  note: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NyancoinWalletPageData {
  balance: number;
  totals: NyancoinWalletTotals;
  transactions: NyancoinTransactionView[];
  next_cursor: string | null;
}

/**
 * Candidato visible en el buscador de transferencias para estudiantes.
 * PRIVACIDAD: nunca incluye `account_number`.
 */
export interface RecipientCandidate {
  id: string;
  full_name: string;
  group_code: string;
}

export interface ProfessorStudentBalance {
  student_id: string;
  account_number: string;
  full_name: string;
  group_code: string;
  balance: number;
  updated_at: string | null;
}

// ============================================================================
// Reportes acumulados e historial CSV
// ============================================================================
export interface StudentReportRow {
  student_id: string;
  account_number: string;
  first_name: string;
  paternal_surname: string;
  maternal_surname: string;
  full_name: string;
  group_code: string;
  quizzes_answered: number;
  average_score_percentage: number;
  total_earned_points?: number;
  total_correct_answers: number;
  total_questions_answered: number;
  average_elapsed_ms: number;
  chat_participations: number;
  hand_raises_count: number;
}

export function formatFullName(user: {
  first_name: string;
  paternal_surname: string;
  maternal_surname: string;
}): string {
  return [user.first_name, user.paternal_surname, user.maternal_surname]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
}
