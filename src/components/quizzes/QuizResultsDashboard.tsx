'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { NyancoinIcon } from '@/components/brand/NyancoinIcon';
import { QuestionTypeBadge } from '@/components/quizzes/editors/QuestionTypeSelector';
import { GroupCorrectAnswerPreview } from '@/components/quizzes/review/GroupCorrectAnswerPreview';
import { QuestionReviewCard } from '@/components/quizzes/review/QuestionReviewCard';
import { formatNyancoins } from '@/lib/economy/reward';
import { formatPoints } from '@/lib/quiz-engine/shuffle';
import { formatElapsedMs } from '@/lib/timezone';
import type { QuizResultsDashboardData } from '@/types/database';

function AnimatedNyancoinCreditBanner({
  earned,
  currentBalance,
  isLive,
}: {
  earned: number;
  currentBalance: number;
  isLive: boolean;
}) {
  const previousBalance = Math.max(0, currentBalance - earned);
  const [displayedBalance, setDisplayedBalance] = useState(
    isLive ? previousBalance : currentBalance
  );
  const [displayedEarned, setDisplayedEarned] = useState(isLive ? 0 : earned);

  useEffect(() => {
    if (!isLive || earned <= 0) {
      setDisplayedBalance(currentBalance);
      setDisplayedEarned(earned);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setDisplayedBalance(currentBalance);
      setDisplayedEarned(earned);
      return;
    }

    let rafId = 0;
    const durationMs = 1150;
    const startMs = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startMs) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayedEarned(Math.round(earned * eased));
      setDisplayedBalance(
        Math.round(previousBalance + (currentBalance - previousBalance) * eased)
      );
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [earned, currentBalance, previousBalance, isLive]);

  if (earned <= 0) return null;

  if (!isLive) {
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <NyancoinIcon interactive aria-hidden="true" className="h-7 w-7 shrink-0" />
          <span className="text-sm font-semibold text-emerald-200">
            Ganaste +{formatNyancoins(earned)} nyancoins en la sesión en vivo
          </span>
        </div>
        <span className="font-mono text-xs text-emerald-300/80">
          Saldo actual: {formatNyancoins(currentBalance)} nyancoins
        </span>
      </div>
    );
  }

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-400/40 bg-gradient-to-r from-emerald-500/15 via-emerald-500/8 to-transparent px-4 py-3.5">
      <div className="flex items-center gap-3">
        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-emerald-400/40 bg-[#0C0E15]">
          <NyancoinIcon
            animate="pop"
            interactive
            aria-hidden="true"
            className="h-8 w-8"
          />
        </div>
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Recompensa acreditada a tu banco
          </p>
          <p className="mt-0.5 font-mono text-lg font-bold text-white">
            <span className="text-emerald-400">
              +{formatNyancoins(displayedEarned)} nyancoins
            </span>
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-white/10 bg-[#0C0E15] px-3.5 py-2 text-right">
        <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
          Saldo en tu cuenta
        </span>
        <div className="mt-0.5 flex items-center justify-end gap-2 font-mono text-sm">
          <span className="text-zinc-500 line-through">
            {formatNyancoins(previousBalance)}
          </span>
          <span className="text-zinc-500">→</span>
          <span className="font-bold text-emerald-300">
            {formatNyancoins(displayedBalance)}
          </span>
        </div>
      </div>
    </div>
  );
}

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

  const personalPartialCount = data.personal
    ? data.personal.questions.filter((q) => q.score > 0 && q.score < 1).length
    : 0;
  const personalIncorrectCount = data.personal
    ? data.personal.questions.filter((q) => q.score <= 0).length
    : 0;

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
                    ? 'A continuación puedes estudiar todas las preguntas con su solución marcada.'
                    : 'Puedes revisar las soluciones correctas y las estadísticas del grupo abajo.'}
                </p>
              </div>
            </div>
          ) : (
            <>
              {(data.personal.nyancoins_earned ?? 0) > 0 && (
                <AnimatedNyancoinCreditBanner
                  earned={data.personal.nyancoins_earned ?? 0}
                  currentBalance={
                    data.personal.current_balance ??
                    data.personal.nyancoins_earned ??
                    0
                  }
                  isLive={variant === 'student_live'}
                />
              )}
              <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-5">
              <div>
                <span className="badge-accent rounded-full px-2.5 py-0.5 text-xs font-semibold">
                  Tu resultado personal
                </span>
                <h3 className="mt-2 text-xl font-semibold text-white">
                  Obtuviste {formatPoints(data.personal.earned_points)} de{' '}
                  {data.personal.total_questions} puntos (
                  {data.personal.score_percentage}%)
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-white/8 bg-[#0C0E15] px-4 py-2.5">
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-zinc-500">
                    Desempeño por pregunta
                  </span>
                  <span className="font-mono text-sm font-semibold text-white">
                    <span className="text-emerald-400">
                      {data.personal.correct_count} bien
                    </span>
                    {personalPartialCount > 0 && (
                      <>
                        {' '}
                        ·{' '}
                        <span className="text-amber-300">
                          {personalPartialCount} parcial
                        </span>
                      </>
                    )}{' '}
                    ·{' '}
                    <span className="text-rose-400">
                      {personalIncorrectCount} mal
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
            </>
          )}

          {/* Detalle individual pregunta por pregunta */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Revisión de preguntas y soluciones correctas
            </h4>
            {data.personal.questions.map((q, idx) => (
              <QuestionReviewCard
                key={q.question_id}
                review={q}
                index={idx}
                participated={Boolean(data.personal?.participated)}
              />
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
                        {formatPoints(entry.earned_points)}/
                        {entry.total_questions} ({entry.score_percentage}%)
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

          {/* Resumen visual global ponderado por puntaje parcial */}
          <div className="rounded-xl border border-white/8 bg-[#0C0E16] p-4">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-emerald-300">
                Acierto grupal: {data.group_correct_percentage}% (
                {formatPoints(data.group_total_earned_points)} pts)
              </span>
              <span className="text-rose-300">
                Margen de error: {data.group_incorrect_percentage}%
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
              Ponderación global incluyendo créditos parciales sobre{' '}
              {data.group_total_possible_points} puntos posibles del grupo.
            </p>
          </div>
        </section>
      </div>

      {/* 2b. Gráfica adicional: Nyancoins ganadas en este quiz */}
      {data.nyancoins_stats && data.nyancoins_stats.coins_per_correct > 0 && (
        <section
          className={`rounded-2xl border border-emerald-500/20 bg-[#11141F] p-5 ${
            isProjector ? 'p-7' : ''
          }`}
        >
          {(() => {
            const stats = data.nyancoins_stats!;
            const isPersonalChart = Boolean(
              showPersonal && data.personal?.participated
            );
            const maxBarCoins = Math.max(1, stats.coins_per_correct);
            const bars = isPersonalChart
              ? (data.personal?.questions ?? []).map((q, idx) => ({
                  id: q.question_id,
                  label: `P${idx + 1}`,
                  value: q.nyancoins_earned ?? 0,
                  sublabel:
                    q.score >= 1
                      ? 'Completa'
                      : q.score > 0
                        ? 'Parcial'
                        : 'Sin monedas',
                  tone:
                    q.score >= 1
                      ? 'bg-emerald-500'
                      : q.score > 0
                        ? 'bg-amber-400'
                        : 'bg-zinc-700',
                }))
              : data.question_breakdown.map((qb, idx) => ({
                  id: qb.question_id,
                  label: `P${idx + 1}`,
                  value: qb.average_nyancoins ?? 0,
                  sublabel: `Total: ${formatNyancoins(qb.total_nyancoins ?? 0)}`,
                  tone:
                    (qb.average_nyancoins ?? 0) >= stats.coins_per_correct * 0.7
                      ? 'bg-emerald-500'
                      : (qb.average_nyancoins ?? 0) > 0
                        ? 'bg-amber-400'
                        : 'bg-zinc-700',
                }));

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <NyancoinIcon
                      interactive
                      aria-hidden="true"
                      className="h-7 w-7 shrink-0"
                    />
                    <div>
                      <h3
                        className={`font-semibold text-white ${
                          isProjector ? 'text-xl' : 'text-base'
                        }`}
                      >
                        {isPersonalChart
                          ? 'Nyancoins ganadas en este quiz'
                          : 'Nyancoins repartidas en este quiz'}
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {stats.coins_per_correct} nyancoins por pregunta correcta
                        (parciales proporcionales)
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                    {isPersonalChart ? (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/12 px-3 py-1.5 text-emerald-300">
                        Total ganado:{' '}
                        <span className="font-bold text-white">
                          +{formatNyancoins(data.personal?.nyancoins_earned ?? 0)}
                        </span>{' '}
                        / {formatNyancoins(stats.max_possible_per_student)}
                      </div>
                    ) : (
                      <>
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/12 px-3 py-1.5 text-emerald-300">
                          Total grupo:{' '}
                          <span className="font-bold text-white">
                            {formatNyancoins(stats.total_awarded)}
                          </span>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-[#0C0E16] px-3 py-1.5 text-zinc-300">
                          Promedio:{' '}
                          <span className="font-semibold text-white">
                            {stats.average_awarded}
                          </span>
                          /alumno
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Gráfica de barras verticales por pregunta */}
                <div className="mt-5 rounded-xl border border-white/8 bg-[#0C0E16] p-4">
                  <div className="flex h-36 items-end gap-2.5 sm:gap-4">
                    {bars.map((bar) => {
                      const pct = Math.min(
                        100,
                        Math.max(4, Math.round((bar.value / maxBarCoins) * 100))
                      );
                      return (
                        <div
                          key={bar.id}
                          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                        >
                          <span className="font-mono text-[11px] font-semibold text-emerald-300">
                            +{bar.value}
                          </span>
                          <div className="flex h-24 w-full max-w-[52px] items-end rounded-lg bg-zinc-900/90 p-1">
                            <div
                              style={{ height: `${bar.value > 0 ? pct : 6}%` }}
                              className={`w-full rounded-md transition-all duration-500 ${bar.tone}`}
                              title={`${bar.label}: +${bar.value} nyancoins (${bar.sublabel})`}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-medium text-zinc-300">
                            {bar.label}
                          </span>
                          <span className="hidden truncate text-[10px] text-zinc-500 sm:block">
                            {bar.sublabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            );
          })()}
        </section>
      )}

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
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <QuestionTypeBadge type={qb.question_type} compact />
                      <span className="font-mono text-[11px] text-zinc-400">
                        Promedio: {qb.average_score_percentage}%
                      </span>
                    </div>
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
                    <GroupCorrectAnswerPreview
                      stat={qb}
                      isProjector={isProjector}
                    />
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="rounded-md bg-emerald-500/15 px-2 py-1 text-emerald-300">
                      {qb.correct_percentage}% ({qb.correct_count} bien)
                    </span>
                    {qb.partial_count > 0 && (
                      <span className="rounded-md bg-amber-500/15 px-2 py-1 text-amber-300">
                        {qb.partial_percentage}% ({qb.partial_count} parcial)
                      </span>
                    )}
                    <span className="rounded-md bg-rose-500/15 px-2 py-1 text-rose-300">
                      {qb.incorrect_percentage}% ({qb.incorrect_count} mal)
                    </span>
                  </div>
                </div>

                {/* Barra de 3 segmentos: verde (perfectas), ámbar (parciales), rojo (incorrectas) */}
                <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    style={{ width: `${qb.correct_percentage}%` }}
                    className="bg-emerald-500 transition-all duration-500"
                  />
                  <div
                    style={{ width: `${qb.partial_percentage}%` }}
                    className="bg-amber-400 transition-all duration-500"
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
