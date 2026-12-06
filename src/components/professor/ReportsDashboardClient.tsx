'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  Filter,
  Hand,
  Loader2,
  MessageSquare,
  RotateCcw,
  Search,
} from 'lucide-react';
import { formatElapsedMs } from '@/lib/timezone';
import {
  formatFullName,
  type SessionRow,
  type StudentReportRow,
  type SubjectRow,
  type UserRow,
} from '@/types/database';

interface ReportsDashboardClientProps {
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
  subjects,
  sessions,
  students,
  initialRows,
}: ReportsDashboardClientProps) {
  const [rows, setRows] = useState<StudentReportRow[]>(initialRows);
  const [subjectId, setSubjectId] = useState<string>('ALL');
  const [sessionId, setSessionId] = useState<string>('ALL');
  const [studentId, setStudentId] = useState<string>('ALL');
  const [groupCode, setGroupCode] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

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

  function resetAllFilters() {
    setSubjectId('ALL');
    setSessionId('ALL');
    setStudentId('ALL');
    setGroupCode('ALL');
    setSearch('');
  }

  return (
    <div className="space-y-6">
      {/* Encabezado y botón Exportar a CSV (UTF-8 con BOM) */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <BarChart3 className="h-3.5 w-3.5" />
            Analítica Académica Docente
          </span>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Historial Acumulado y Calificaciones
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Filtra por materia, sesión o alumno y descarga el concentrado en CSV compatible con Excel (UTF-8 BOM).
          </p>
        </div>

        <a
          href={csvDownloadHref}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:bg-emerald-500"
        >
          <Download className="h-4 w-4" />
          Exportar a CSV
        </a>
      </div>

      {/* Tarjetas de resumen global sobre el filtro activo */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/8 bg-[#11131A] p-4">
          <span className="text-xs text-zinc-400">Promedio general</span>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-400">
            {summaryStats.groupAvgScore}%
          </p>
          <span className="text-[11px] text-zinc-500">
            sobre alumnos evaluados
          </span>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#11131A] p-4">
          <span className="text-xs text-zinc-400">Entregas de quizzes</span>
          <p className="mt-1 font-mono text-2xl font-semibold text-white">
            {summaryStats.totalQuizzesAnswered}
          </p>
          <span className="text-[11px] text-zinc-500">envíos acumulados</span>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#11131A] p-4">
          <span className="text-xs text-zinc-400">Participaciones en chat</span>
          <p className="mt-1 font-mono text-2xl font-semibold text-blue-400">
            {summaryStats.totalChats}
          </p>
          <span className="text-[11px] text-zinc-500">mensajes públicos</span>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#11131A] p-4">
          <span className="text-xs text-zinc-400">Manos levantadas</span>
          <p className="mt-1 font-mono text-2xl font-semibold text-amber-300">
            {summaryStats.totalHands}
          </p>
          <span className="text-[11px] text-zinc-500">intervenciones</span>
        </div>
      </div>

      {/* Panel de filtros combinables */}
      <div className="space-y-3 rounded-2xl border border-white/8 bg-[#11131A] p-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Filter className="h-3.5 w-3.5" />
            Filtros de consulta y exportación
          </span>
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center gap-1 text-xs text-zinc-400 transition hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Limpiar filtros
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          {/* Filtro Materia */}
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            aria-label="Filtrar por materia"
            className="rounded-xl border border-white/10 bg-[#0B0D13] px-3 py-2.5 text-xs text-white outline-none focus:border-blue-500"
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
            className="rounded-xl border border-white/10 bg-[#0B0D13] px-3 py-2.5 text-xs text-white outline-none focus:border-blue-500"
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
            className="rounded-xl border border-white/10 bg-[#0B0D13] px-3 py-2.5 text-xs text-white outline-none focus:border-blue-500"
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
            className="rounded-xl border border-white/10 bg-[#0B0D13] px-3 py-2.5 text-xs text-white outline-none focus:border-blue-500"
          >
            <option value="ALL">Todos los estudiantes</option>
            {students.map((st) => (
              <option key={st.id} value={st.id}>
                {st.paternal_surname} {st.maternal_surname}, {st.first_name} (
                {st.account_number})
              </option>
            ))}
          </select>

          {/* Búsqueda rápida */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Buscar cuenta o nombre..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0D13] py-2.5 pl-8.5 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Tabla de historial acumulado */}
      <div className="relative overflow-hidden rounded-2xl border border-white/8 bg-[#11131A]">
        {loading && (
          <div className="absolute right-4 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg bg-[#1A1F2E] px-2.5 py-1 text-xs text-zinc-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Actualizando...
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/8 bg-[#151823] text-[11px] uppercase tracking-wider text-zinc-400">
                <th className="px-4 py-3.5 font-medium">Cuenta</th>
                <th className="px-4 py-3.5 font-medium">Estudiante</th>
                <th className="px-4 py-3.5 font-medium">Grupo</th>
                <th className="px-4 py-3.5 text-center font-medium">
                  Quizzes respondidos
                </th>
                <th className="px-4 py-3.5 text-center font-medium">
                  Puntaje promedio
                </th>
                <th className="px-4 py-3.5 text-center font-medium">
                  Aciertos totales
                </th>
                <th className="px-4 py-3.5 text-center font-medium">
                  Tiempo promedio
                </th>
                <th className="px-4 py-3.5 text-center font-medium">Chat</th>
                <th className="px-4 py-3.5 text-center font-medium">Manos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-5 py-12 text-center text-sm text-zinc-500"
                  >
                    No hay registros para mostrar con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.student_id}
                    className="transition hover:bg-white/[0.025]"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-medium text-blue-300">
                      {row.account_number}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-white">
                      {row.paternal_surname} {row.maternal_surname},{' '}
                      {row.first_name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-xs text-zinc-200">
                        {row.group_code}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono text-xs text-zinc-200">
                      {row.quizzes_answered}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono text-xs font-semibold">
                      {row.quizzes_answered > 0 ? (
                        <span
                          className={
                            row.average_score_percentage >= 80
                              ? 'text-emerald-400'
                              : row.average_score_percentage >= 60
                                ? 'text-amber-300'
                                : 'text-rose-300'
                          }
                        >
                          {row.average_score_percentage.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono text-xs text-zinc-200">
                      {row.total_correct_answers} /{' '}
                      {row.total_questions_answered}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono text-xs text-zinc-300">
                      {row.quizzes_answered > 0
                        ? formatElapsedMs(row.average_elapsed_ms)
                        : '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center">
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-300">
                        <MessageSquare className="h-3 w-3 text-blue-400" />
                        {row.chat_participations}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center">
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-300">
                        <Hand className="h-3 w-3 text-amber-400" />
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
  );
}

// Re-exportar formatFullName para mantener consistencia en importaciones si se requiere
export { formatFullName };
