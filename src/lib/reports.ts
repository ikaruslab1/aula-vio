import type { SupabaseClient } from '@supabase/supabase-js';
import { formatPoints } from './quiz-engine/shuffle.ts';
import {
  formatFullName,
  type QuizSubmissionRow,
  type SessionRow,
  type StudentReportRow,
  type UserRow,
} from '../types/database.ts';

export interface ReportFilterParams {
  subjectId?: string;
  sessionId?: string;
  studentId?: string;
  groupCode?: string;
  search?: string;
}

/**
 * Calcula las métricas acumuladas por estudiante aplicando los filtros activos
 * de materia, sesión, estudiante, grupo y texto de búsqueda.
 */
export async function computeStudentReports(
  supabase: SupabaseClient,
  filters: ReportFilterParams
): Promise<StudentReportRow[]> {
  let studentsQuery = supabase
    .from('users')
    .select(
      'id, account_number, first_name, paternal_surname, maternal_surname, group_code, role'
    )
    .eq('role', 'student')
    .order('paternal_surname', { ascending: true })
    .order('maternal_surname', { ascending: true })
    .order('first_name', { ascending: true });

  if (filters.studentId && filters.studentId !== 'ALL') {
    studentsQuery = studentsQuery.eq('id', filters.studentId);
  }

  if (filters.groupCode && filters.groupCode !== 'ALL') {
    studentsQuery = studentsQuery.eq('group_code', filters.groupCode);
  }

  const { data: studentsData } = await studentsQuery.returns<UserRow[]>();
  let students = studentsData ?? [];

  if (filters.search && filters.search.trim() !== '') {
    const q = filters.search.trim().toLowerCase();
    students = students.filter((st) => {
      const full = formatFullName(st).toLowerCase();
      return (
        full.includes(q) ||
        st.account_number.toLowerCase().includes(q) ||
        st.group_code.toLowerCase().includes(q)
      );
    });
  }

  if (students.length === 0) {
    return [];
  }

  // Determinar el universo de sesiones aplicables según los filtros
  let scopedSessionIds: string[] | null = null;

  if (filters.sessionId && filters.sessionId !== 'ALL') {
    scopedSessionIds = [filters.sessionId];
  } else if (filters.subjectId && filters.subjectId !== 'ALL') {
    const { data: subjSessions } = await supabase
      .from('sessions')
      .select('id')
      .eq('subject_id', filters.subjectId)
      .returns<Array<Pick<SessionRow, 'id'>>>();

    scopedSessionIds = (subjSessions ?? []).map((s) => s.id);
  }

  // Si se filtró por una materia que aún no tiene sesiones, todas las métricas son 0
  if (scopedSessionIds !== null && scopedSessionIds.length === 0) {
    return students.map((st) => ({
      student_id: st.id,
      account_number: st.account_number,
      first_name: st.first_name,
      paternal_surname: st.paternal_surname,
      maternal_surname: st.maternal_surname,
      full_name: formatFullName(st),
      group_code: st.group_code,
      quizzes_answered: 0,
      average_score_percentage: 0,
      total_earned_points: 0,
      total_correct_answers: 0,
      total_questions_answered: 0,
      average_elapsed_ms: 0,
      chat_participations: 0,
      hand_raises_count: 0,
    }));
  }

  const studentIds = students.map((s) => s.id);

  let subsQuery = supabase
    .from('quiz_submissions')
    .select(
      'student_id, session_id, earned_points, correct_count, total_questions, score_percentage, elapsed_ms'
    )
    .in('student_id', studentIds);

  let msgsQuery = supabase
    .from('session_messages')
    .select('user_id, session_id')
    .eq('is_deleted', false)
    .in('user_id', studentIds);

  let handsQuery = supabase
    .from('hand_raises')
    .select('student_id, session_id, status')
    .in('student_id', studentIds)
    .in('status', ['raised', 'resolved']);

  if (scopedSessionIds !== null) {
    subsQuery = subsQuery.in('session_id', scopedSessionIds);
    msgsQuery = msgsQuery.in('session_id', scopedSessionIds);
    handsQuery = handsQuery.in('session_id', scopedSessionIds);
  }

  const [subsRes, msgsRes, handsRes] = await Promise.all([
    subsQuery.returns<
      Array<
        Pick<
          QuizSubmissionRow,
          | 'student_id'
          | 'session_id'
          | 'earned_points'
          | 'correct_count'
          | 'total_questions'
          | 'score_percentage'
          | 'elapsed_ms'
        >
      >
    >(),
    msgsQuery.returns<Array<{ user_id: string; session_id: string }>>(),
    handsQuery.returns<
      Array<{ student_id: string; session_id: string; status: string }>
    >(),
  ]);

  const subsByStudent = new Map<
    string,
    Array<{
      earned_points?: number;
      correct_count: number;
      total_questions: number;
      score_percentage: number;
      elapsed_ms: number;
    }>
  >();

  for (const sub of subsRes.data ?? []) {
    const arr = subsByStudent.get(sub.student_id) ?? [];
    arr.push(sub);
    subsByStudent.set(sub.student_id, arr);
  }

  const chatCountByStudent = new Map<string, number>();
  for (const m of msgsRes.data ?? []) {
    chatCountByStudent.set(
      m.user_id,
      (chatCountByStudent.get(m.user_id) ?? 0) + 1
    );
  }

  const handCountByStudent = new Map<string, number>();
  for (const h of handsRes.data ?? []) {
    handCountByStudent.set(
      h.student_id,
      (handCountByStudent.get(h.student_id) ?? 0) + 1
    );
  }

  return students.map((st) => {
    const subs = subsByStudent.get(st.id) ?? [];
    const quizzesAnswered = subs.length;

    const avgScore =
      quizzesAnswered > 0
        ? Math.round(
            (subs.reduce((acc, s) => acc + Number(s.score_percentage), 0) /
              quizzesAnswered) *
              100
          ) / 100
        : 0;

    const totalEarnedPoints =
      Math.round(
        subs.reduce(
          (acc, s) => acc + Number(s.earned_points ?? s.correct_count),
          0
        ) * 100
      ) / 100;
    const totalCorrect = subs.reduce((acc, s) => acc + s.correct_count, 0);
    const totalQuestions = subs.reduce((acc, s) => acc + s.total_questions, 0);
    const avgElapsedMs =
      quizzesAnswered > 0
        ? Math.round(
            subs.reduce((acc, s) => acc + s.elapsed_ms, 0) / quizzesAnswered
          )
        : 0;

    return {
      student_id: st.id,
      account_number: st.account_number,
      first_name: st.first_name,
      paternal_surname: st.paternal_surname,
      maternal_surname: st.maternal_surname,
      full_name: formatFullName(st),
      group_code: st.group_code,
      quizzes_answered: quizzesAnswered,
      average_score_percentage: avgScore,
      total_earned_points: totalEarnedPoints,
      total_correct_answers: totalCorrect,
      total_questions_answered: totalQuestions,
      average_elapsed_ms: avgElapsedMs,
      chat_participations: chatCountByStudent.get(st.id) ?? 0,
      hand_raises_count: handCountByStudent.get(st.id) ?? 0,
    };
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  // Prevenir inyección de fórmulas en hojas de cálculo (Excel / Calc)
  const safeStr = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

/**
 * Genera el contenido CSV codificado en UTF-8 con BOM (`\uFEFF`) para preservar
 * acentos y caracteres del español intactos en Microsoft Excel.
 */
export function serializeReportsToCsvUtf8Bom(rows: StudentReportRow[]): string {
  const headers = [
    'Número de Cuenta UNAM',
    'Apellido Paterno',
    'Apellido Materno',
    'Nombre(s)',
    'Grupo',
    'Quizzes Respondidos',
    'Puntaje Promedio (%)',
    'Aciertos Totales',
    'Preguntas Totales Respondidas',
    'Tiempo Promedio de Respuesta (s)',
    'Participaciones en Chat',
    'Manos Levantadas',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const avgSeconds =
      row.quizzes_answered > 0
        ? (row.average_elapsed_ms / 1000).toFixed(2)
        : '0.00';

    const earnedPoints =
      row.total_earned_points ?? row.total_correct_answers;

    lines.push(
      [
        row.account_number,
        row.paternal_surname,
        row.maternal_surname,
        row.first_name,
        row.group_code,
        row.quizzes_answered,
        row.average_score_percentage.toFixed(2),
        formatPoints(earnedPoints),
        row.total_questions_answered,
        avgSeconds,
        row.chat_participations,
        row.hand_raises_count,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
