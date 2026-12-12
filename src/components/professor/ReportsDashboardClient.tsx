'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Filter,
  Hand,
  Loader2,
  LogOut,
  MessageSquare,
  RotateCcw,
  Search,
} from 'lucide-react';
import { ShiroLogo } from '@/components/brand/ShiroLogo';
import {
  DashboardBranchedNav,
  type NavSubjectSummary,
} from '@/components/navigation/DashboardBranchedNav';
import { useAuthTransition } from '@/components/transitions/AuthTransitionProvider';
import { formatPoints } from '@/lib/quiz-engine/shuffle';
import { formatElapsedMs } from '@/lib/timezone';
import {
  formatFullName,
  type SessionRow,
  type SessionUser,
  type StudentReportRow,
  type SubjectRow,
  type UserRow,
} from '@/types/database';

interface ReportsDashboardClientProps {
  user: SessionUser;
  allSubjects: NavSubjectSummary[];
  subjects: SubjectRow[];
  sessions: Array<Pick<SessionRow, 'id' | 'subject_id' | 'title' | 'session_date'>>;
  students: Array<
    Pick<
      UserRow,
      | 'id'
      | 'account_number'
      | 'first_name'
      | 'paternal_surname'
      | 'maternal_surname'
      | 'group_code'
    >
  >;
  initialRows: StudentReportRow[];
}

export function ReportsDashboardClient({
  user,
  allSubjects,
  subjects,
  sessions,
  students,
  initialRows,
}: ReportsDashboardClientProps) {
  const { navigateWithTransition } = useAuthTransition();
  const [rows, setRows] = useState<StudentReportRow[]>(initialRows);
  const [subjectId, setSubjectId] = useState<string>('ALL');
  const [sessionId, setSessionId] = useState<string>('ALL');
  const [studentId, setStudentId] = useState<string>('ALL');
  const [groupCode, setGroupCode] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);

  const filteredSessions = useMemo(() => {
    if (subjectId === 'ALL') return sessions;
    return sessions.filter((s) => s.subject_id === subjectId);
  }, [sessions, subjectId]);

  const availableGroups = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.group_code) set.add(s.group_code);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es-MX'));
  }, [students]);

  // Si cambia la materia y la sesión elegida no pertenece a esa materia, reiniciar sesión a ALL
  useEffect(() => {
    if (
      sessionId !== 'ALL' &&
      subjectId !== 'ALL' &&
      !sessions.some((s) => s.id === sessionId && s.subject_id === subjectId)
    ) {
      setSessionId('ALL');
    }
  }, [subjectId, sessionId, sessions]);

  // Recargar métricas al modificar cualquier filtro
  useEffect(() => {
    let cancelled = false;
    const timeout = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          subjectId,
          sessionId,
          studentId,
          groupCode,
          search,
        });
        const res = await fetch(`/api/profesor/reports?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { rows: StudentReportRow[] };
        if (!cancelled) {
          setRows(data.rows);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [subjectId, sessionId, studentId, groupCode, search]);

  const csvDownloadHref = useMemo(() => {
    const params = new URLSearchParams({
      subjectId,
      sessionId,
      studentId,
      groupCode,
      search,
      format: 'csv',
    });
    return `/api/profesor/reports?${params.toString()}`;
  }, [subjectId, sessionId, studentId, groupCode, search]);

  const summaryStats = useMemo(() => {
    const activeRespondents = rows.filter((r) => r.quizzes_answered > 0);
    const groupAvgScore =
      activeRespondents.length > 0
        ? Math.round(
            (activeRespondents.reduce(
              (acc, r) => acc + r.average_score_percentage,
              0
            ) /
              activeRespondents.length) *
              10
          ) / 10
        : 0;

    const totalQuizzesAnswered = rows.reduce(
      (acc, r) => acc + r.quizzes_answered,
      0
    );
    const totalChats = rows.reduce((acc, r) => acc + r.chat_participations, 0);
    const totalHands = rows.reduce((acc, r) => acc + r.hand_raises_count, 0);

    return {
      groupAvgScore,
      totalQuizzesAnswered,
      totalChats,
      totalHands,
    };
  }, [rows]);

  const hasActiveFilters =
    subjectId !== 'ALL' ||
    sessionId !== 'ALL' ||
    studentId !== 'ALL' ||
    groupCode !== 'ALL' ||
    search.trim() !== '';

  function resetAllFilters() {
    setSubjectId('ALL');
    setSessionId('ALL');
    setStudentId('ALL');
    setGroupCode('ALL');
    setSearch('');
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      navigateWithTransition('/');
    } catch {
      window.location.href = '/api/auth/logout';
    }
  }

  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white text-black lg:h-screen lg:grid-cols-6 lg:overflow-hidden">
      {/* ====================================================================
          SECCIÓN IZQUIERDA (2 de 6 espacios en escritorio)
         ==================================================================== */}
      <aside className="flex flex-col justify-between border-b border-neutral-200 bg-white px-6 py-7 sm:px-10 lg:col-span-2 lg:h-full lg:border-b-0 lg:border-r lg:border-neutral-200 lg:px-10 lg:py-9 xl:px-12 xl:py-10">
        {/* Parte superior: Marca + Navegación */}
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/materias"
              className="group inline-flex items-center gap-3 text-black transition hover:opacity-80"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-white">
                <ShiroLogo className="h-7 w-7" aria-hidden="true" />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-sm font-bold tracking-tight text-black">
                  Shiro-03
                </span>
                <span className="text-[11px] font-normal text-neutral-500">
                  Aula interactiva en tiempo real
                </span>
              </span>
            </Link>
          </div>

          <DashboardBranchedNav
            subjects={allSubjects}
            activePath="/profesor/reportes"
            isProfessor={true}
          />
        </div>

        {/* Parte central: Encabezado + Perfil + CTA Exportar CSV */}
        <div className="my-8 space-y-6 lg:my-auto lg:py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-black">
                Herramientas docentes
              </span>
              <span className="text-neutral-300">·</span>
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
                Analítica
              </span>
            </div>

            <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-black xl:text-4xl">
              Historial y Calificaciones
            </h1>

            <p className="mt-3 text-xs leading-relaxed text-neutral-600">
              Filtra por materia, sesión o alumno y descarga el concentrado en
              CSV compatible con Excel (UTF-8 BOM).
            </p>
          </div>

          <div className="border-t border-neutral-200 pt-4">
            <p className="font-mono text-xs text-neutral-500">
              Docente · {user.account_number}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-black">
              {formatFullName(user)}
            </p>
          </div>

          <div className="pt-1">
            <a
              href={csvDownloadHref}
              className="inline-flex items-center gap-2 bg-black px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-neutral-800"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar a CSV
            </a>
          </div>
        </div>

        {/* Parte inferior: Cerrar sesión */}
        <div className="flex items-center justify-between gap-4 border-t border-neutral-100 pt-5">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-2 text-xs font-medium text-neutral-600 transition hover:text-black disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{loggingOut ? 'Saliendo...' : 'Cerrar sesión'}</span>
          </button>
        </div>
      </aside>

      {/* ====================================================================
          ÁREA DERECHA DE ANALÍTICA Y TABLA (4 de 6 espacios en escritorio)
         ==================================================================== */}
      <main className="flex flex-col bg-white px-6 py-8 sm:px-8 lg:col-span-4 lg:h-full lg:overflow-y-auto lg:px-10 lg:py-10 xl:px-12 xl:py-12">
        <div className="space-y-6">
          {/* Tarjetas de resumen global sobre el filtro activo */}
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
                Promedio general
              </span>
              <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-emerald-700">
                {summaryStats.groupAvgScore}%
              </p>
              <span className="mt-1 block text-[11px] text-neutral-500">
                sobre alumnos evaluados
              </span>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
                Entregas de quizzes
              </span>
              <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-black">
                {summaryStats.totalQuizzesAnswered}
              </p>
              <span className="mt-1 block text-[11px] text-neutral-500">
                envíos acumulados
              </span>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
                Participaciones chat
              </span>
              <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-black">
                {summaryStats.totalChats}
              </p>
              <span className="mt-1 block text-[11px] text-neutral-500">
                mensajes públicos
              </span>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
                Manos levantadas
              </span>
              <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-black">
                {summaryStats.totalHands}
              </p>
              <span className="mt-1 block text-[11px] text-neutral-500">
                intervenciones
              </span>
            </div>
          </div>

          {/* Panel de filtros combinables */}
          <div className="space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-600">
                <Filter className="h-3.5 w-3.5 text-neutral-500" />
                Filtros de consulta y exportación
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 transition hover:text-black"
                >
                  <RotateCcw className="h-3 w-3" />
                  Limpiar filtros
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
              {/* Filtro Materia */}
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                aria-label="Filtrar por materia"
                className="rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-xs text-black outline-none transition focus:border-black"
              >
                <option value="ALL">Todas las materias</option>
                {subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.name} (Gpo {subj.group_code})
                  </option>
                ))}
              </select>

              {/* Filtro Sesión */}
              <select
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                aria-label="Filtrar por sesión"
                className="rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-xs text-black outline-none transition focus:border-black"
              >
                <option value="ALL">Todas las sesiones</option>
                {filteredSessions.map((sess) => (
                  <option key={sess.id} value={sess.id}>
                    {sess.session_date} · {sess.title}
                  </option>
                ))}
              </select>

              {/* Filtro Grupo */}
              <select
                value={groupCode}
                onChange={(e) => setGroupCode(e.target.value)}
                aria-label="Filtrar por grupo"
                className="rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-xs text-black outline-none transition focus:border-black"
              >
                <option value="ALL">Todos los grupos</option>
                {availableGroups.map((grp) => (
                  <option key={grp} value={grp}>
                    Grupo {grp}
                  </option>
                ))}
              </select>

              {/* Filtro Estudiante */}
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                aria-label="Filtrar por estudiante"
                className="rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-xs text-black outline-none transition focus:border-black"
              >
                <option value="ALL">Todos los estudiantes</option>
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.paternal_surname} {st.maternal_surname}, {st.first_name}{' '}
                    ({st.account_number})
                  </option>
                ))}
              </select>

              {/* Búsqueda rápida */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Buscar cuenta o nombre..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white py-2.5 pl-8.5 pr-3 text-xs text-black placeholder-neutral-400 outline-none transition focus:border-black"
                />
              </div>
            </div>
          </div>

          {/* Tabla de historial acumulado */}
          <div className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-white">
            {loading && (
              <div className="absolute right-4 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white/95 px-2.5 py-1 text-xs font-medium text-neutral-700 shadow-xs">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-black" />
                Actualizando...
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-[0.1em] text-neutral-500">
                    <th className="px-4 py-3.5 font-semibold">Cuenta</th>
                    <th className="px-4 py-3.5 font-semibold">Estudiante</th>
                    <th className="px-4 py-3.5 font-semibold">Grupo</th>
                    <th className="px-4 py-3.5 text-center font-semibold">
                      Quizzes respondidos
                    </th>
                    <th className="px-4 py-3.5 text-center font-semibold">
                      Puntaje promedio
                    </th>
                    <th className="px-4 py-3.5 text-center font-semibold">
                      Puntos totales
                    </th>
                    <th className="px-4 py-3.5 text-center font-semibold">
                      Tiempo promedio
                    </th>
                    <th className="px-4 py-3.5 text-center font-semibold">
                      Chat
                    </th>
                    <th className="px-4 py-3.5 text-center font-semibold">
                      Manos
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-5 py-16 text-center text-sm text-neutral-500"
                      >
                        No hay registros para mostrar con los filtros
                        seleccionados.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr
                        key={row.student_id}
                        className="transition hover:bg-neutral-50/80"
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-semibold text-black">
                          {row.account_number}
                        </td>
                        <td className="px-4 py-3.5 font-medium text-black">
                          {row.paternal_surname} {row.maternal_surname},{' '}
                          {row.first_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span className="rounded-md border border-neutral-200 bg-neutral-100 px-2 py-0.5 font-mono text-xs font-medium text-neutral-800">
                            {row.group_code}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono text-xs text-neutral-800">
                          {row.quizzes_answered}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono text-xs font-semibold">
                          {row.quizzes_answered > 0 ? (
                            <span
                              className={
                                row.average_score_percentage >= 80
                                  ? 'text-emerald-700'
                                  : row.average_score_percentage >= 60
                                    ? 'text-amber-700'
                                    : 'text-rose-700'
                              }
                            >
                              {row.average_score_percentage.toFixed(1)}%
                            </span>
                          ) : (
                            <span className="text-neutral-300">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono text-xs text-neutral-800">
                          {formatPoints(
                            row.total_earned_points ?? row.total_correct_answers
                          )}{' '}
                          / {row.total_questions_answered}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono text-xs text-neutral-600">
                          {row.quizzes_answered > 0
                            ? formatElapsedMs(row.average_elapsed_ms)
                            : '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center">
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-neutral-700">
                            <MessageSquare className="h-3 w-3 text-neutral-400" />
                            {row.chat_participations}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center">
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-neutral-700">
                            <Hand className="h-3 w-3 text-neutral-400" />
                            {row.hand_raises_count}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

// Re-exportar formatFullName para mantener consistencia en importaciones si se requiere
export { formatFullName };
