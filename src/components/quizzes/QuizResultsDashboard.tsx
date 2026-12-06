'use client';

import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { formatElapsedMs } from '@/lib/timezone';
import type { QuizResultsDashboardData } from '@/types/database';

interface QuizResultsDashboardProps {
  data: QuizResultsDashboardData;
  variant: 'student_live' | 'student_review' | 'projector' | 'control_compact';
}

export function QuizResultsDashboard({
  data,
  variant,
}: QuizResultsDashboardProps) {
  const isProjector = variant === 'projector';
  const isCompact = variant === 'control_compact';
  const showPersonal =
    (variant === 'student_live' || variant === 'student_review') &&
    data.personal !== null;

  return (
    <div
      className={`space-y-6 ${
        isProjector ? 'mx-auto max-w-6xl space-y-8' : ''
      }`}
    >
      {/* 1. Resultado personal del estudiante (en vivo o modo repaso) */}
      {showPersonal && data.personal && (
        <section className="rounded-2xl border border-white/12 bg-[#131724] p-5 sm:p-6">
          {!data.personal.participated ? (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/12 p-4 text-amber-100">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <h3 className="text-sm font-semibold text-amber-200">
                  {variant === 'student_review'
                    ? 'No participaste en este quiz'
                    : 'No enviaste respuestas antes de que cerrara el tiempo'}
                </h3>
                <p className="mt-1 text-xs text-amber-200/80">
                  {variant === 'student_review'
                    ? 'A continuación puedes estudiar todas las preguntas con su respuesta correcta marcada.'
                    : 'Puedes revisar las respuestas correctas y las estadísticas del grupo abajo.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-5">
              <div>
                <span className="badge-accent rounded-full px-2.5 py-0.5 text-xs font-semibold">
                  Tu resultado personal
                </span>
                <h3 className="mt-2 text-xl font-semibold text-white">
                  Obtuviste {data.personal.correct_count} de{' '}
                  {data.personal.total_questions} aciertos (
                  {data.personal.score_percentage}%)
                </h3>
              </div>

              <div className="flex items-center gap-4 rounded-xl border border-white/8 bg-[#0C0E15] px-4 py-2.5">
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                    Aciertos / Errores
                  </span>
                  <span className="font-mono text-sm font-semibold text-white">
                    <span className="text-emerald-400">
                      {data.personal.correct_count} bien
                    </span>{' '}
                    ·{' '}
                    <span className="text-rose-400">
                      {data.personal.total_questions -
                        data.personal.correct_count}{' '}
                      mal
                    </span>
                  </span>
                </div>
                {data.personal.elapsed_ms !== null && (
                  <>
                    <div className="h-7 w-px bg-white/8" />
                    <div>
                      <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                        Tu tiempo
                      </span>
                      <span className="font-mono text-sm font-semibold text-zinc-200">
                        {formatElapsedMs(data.personal.elapsed_ms)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Detalle individual pregunta por pregunta */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Revisión de preguntas y respuestas correctas
            </h4>
            {data.personal.questions.map((q, idx) => (
              <div
                key={q.question_id}
                className={`rounded-xl border p-4 ${
                  data.personal?.participated
                    ? q.is_correct
                      ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                      : 'border-rose-500/30 bg-rose-500/[0.06]'
                    : 'border-white/8 bg-[#0D1018]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-white">
                    <span className="mr-1.5 font-mono text-zinc-400">
                      {idx + 1}.
                    </span>
                    {q.prompt}
                  </p>

                  {data.personal?.participated &&
                    (q.is_correct ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Correcta
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                        <XCircle className="h-3.5 w-3.5" />
                        Incorrecta
                      </span>
                    ))}
                </div>

                <div className="mt-2.5 space-y-1 text-xs">
                  {data.personal?.participated && !q.is_correct && (
                    <p className="text-rose-300">
                      Tu respuesta:{' '}
                      <span className="font-medium">
                        {q.selected_option_label ?? 'Sin responder'}
                      </span>
                    </p>
                  )}
                  <p className="text-emerald-300">
                    Respuesta correcta:{' '}
                    <span className="font-semibold">
                      {q.correct_option_label}
                    </span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. Resumen de participación y tiempo promedio grupal + Top 3 */}
      <div
        className={`grid grid-cols-1 gap-5 ${
          isCompact ? '' : 'lg:grid-cols-12'
        }`}
      >
        {/* Top 3 Leaderboard */}
        <section
          className={`rounded-2xl border border-white/10 bg-[#11141F] p-5 ${
            isCompact ? '' : 'lg:col-span-7'
          } ${isProjector ? 'p-7' : ''}`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3
              className={`flex items-center gap-2 font-semibold text-white ${
                isProjector ? 'text-xl' : 'text-base'
              }`}
            >
              <Trophy className="h-5 w-5 text-amber-400" />
              Top 3 del Grupo
            </h3>
            <span className="text-xs text-zinc-400">
              Puntaje y desempate por menor tiempo
            </span>
          </div>

          {data.top_three.length === 0 ? (
            <p className="mt-6 py-6 text-center text-sm text-zinc-500">
              No se registraron entregas en este quiz.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {data.top_three.map((entry) => {
                const medalStyles =
                  entry.rank === 1
                    ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                    : entry.rank === 2
                      ? 'border-zinc-300/35 bg-zinc-300/10 text-zinc-200'
                      : 'border-orange-400/35 bg-orange-400/10 text-orange-300';

                return (
                  <div
                    key={entry.student_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#0C0E16] px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-sm font-bold ${medalStyles}`}
                      >
                        #{entry.rank}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`truncate font-semibold text-white ${
                            isProjector ? 'text-base' : 'text-sm'
                          }`}
                        >
                          {entry.student_name}
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          Grupo {entry.group_code}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`font-mono font-semibold text-emerald-300 ${
                          isProjector ? 'text-base' : 'text-sm'
                        }`}
                      >
                        {entry.correct_count}/{entry.total_questions} (
                        {entry.score_percentage}%)
                      </p>
                      <p className="font-mono text-xs text-zinc-400">
                        {formatElapsedMs(entry.elapsed_ms)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Tiempo promedio + Ponderación global de aciertos vs errores */}
        <section
          className={`flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#11141F] p-5 ${
            isCompact ? '' : 'lg:col-span-5'
          } ${isProjector ? 'p-7' : ''}`}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/8 bg-[#0C0E16] p-3.5">
              <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Users className="h-3.5 w-3.5" />
                Participación
              </span>
              <p
                className={`mt-1.5 font-mono font-semibold text-white ${
                  isProjector ? 'text-2xl' : 'text-xl'
                }`}
              >
                {data.total_submissions}
              </p>
              <span className="text-[11px] text-zinc-500">
                {data.total_submissions === 1
                  ? 'entrega recibida'
                  : 'entregas recibidas'}
              </span>
            </div>

            <div className="rounded-xl border border-white/8 bg-[#0C0E16] p-3.5">
              <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Clock className="h-3.5 w-3.5" />
                Tiempo promedio
              </span>
              <p
                className={`mt-1.5 font-mono font-semibold text-white ${
                  isProjector ? 'text-2xl' : 'text-xl'
                }`}
              >
                {data.total_submissions > 0
                  ? formatElapsedMs(data.average_elapsed_ms)
                  : '—'}
              </p>
              <span className="text-[11px] text-zinc-500">media del grupo</span>
            </div>
          </div>

          {/* Resumen visual global de aciertos vs errores */}
          <div className="rounded-xl border border-white/8 bg-[#0C0E16] p-4">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-emerald-300">
                Aciertos: {data.group_correct_percentage}% (
                {data.group_total_correct})
              </span>
              <span className="text-rose-300">
                Errores: {data.group_incorrect_percentage}% (
                {data.group_total_incorrect})
              </span>
            </div>

            <div className="mt-2.5 flex h-3.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                style={{ width: `${data.group_correct_percentage}%` }}
                className="bg-emerald-500 transition-all duration-500"
              />
              <div
                style={{ width: `${data.group_incorrect_percentage}%` }}
                className="bg-rose-500 transition-all duration-500"
              />
            </div>

            <p className="mt-2 text-[11px] text-zinc-500">
              Ponderación global sobre todas las respuestas enviadas por el grupo.
            </p>
          </div>
        </section>
      </div>

      {/* 3. Desglose rápido grupal por pregunta */}
      {!isCompact && (
        <section
          className={`rounded-2xl border border-white/10 bg-[#11141F] p-5 ${
            isProjector ? 'p-7' : ''
          }`}
        >
          <h3
            className={`flex items-center gap-2 font-semibold text-white ${
              isProjector ? 'text-xl' : 'text-base'
            }`}
          >
            <BarChart3
              className="h-5 w-5"
              style={{ color: 'var(--subject-accent)' }}
            />
            Desglose Grupal por Pregunta
          </h3>

          <div className="mt-4 space-y-3.5">
            {data.question_breakdown.map((qb, idx) => (
              <div
                key={qb.question_id}
                className="rounded-xl border border-white/8 bg-[#0C0E16] p-4"
              >
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div>
                    <p
                      className={`font-medium text-white ${
                        isProjector ? 'text-base' : 'text-sm'
                      }`}
                    >
                      <span className="mr-1.5 font-mono text-zinc-400">
                        P{idx + 1}.
                      </span>
                      {qb.prompt}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-300">
                      <Award className="h-3.5 w-3.5 shrink-0" />
                      Respuesta correcta:{' '}
                      <span className="font-semibold">
                        {qb.correct_option_label}
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 font-mono text-xs">
                    <span className="rounded-md bg-emerald-500/15 px-2 py-1 text-emerald-300">
                      {qb.correct_percentage}% ({qb.correct_count} bien)
                    </span>
                    <span className="rounded-md bg-rose-500/15 px-2 py-1 text-rose-300">
                      {qb.incorrect_percentage}% ({qb.incorrect_count} mal)
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    style={{ width: `${qb.correct_percentage}%` }}
                    className="bg-emerald-500 transition-all duration-500"
                  />
                  <div
                    style={{ width: `${qb.incorrect_percentage}%` }}
                    className="bg-rose-500 transition-all duration-500"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
