'use client';

import {
  CheckCircle2,
  Crosshair,
  MinusCircle,
  XCircle,
} from 'lucide-react';
import { QuestionTypeBadge } from '@/components/quizzes/editors/QuestionTypeSelector';
import type {
  HotspotZone,
  PersonalQuestionReview,
} from '@/types/database';

interface QuestionReviewCardProps {
  review: PersonalQuestionReview;
  index: number;
  participated: boolean;
}

function HotspotOverlay({
  imageUrl,
  zone,
  studentPoint,
  isCorrect,
}: {
  imageUrl: string;
  zone: HotspotZone;
  studentPoint: { x: number; y: number } | null;
  isCorrect: boolean;
}) {
  return (
    <div className="mt-3 flex justify-center rounded-xl border border-white/10 bg-[#080A10] p-2">
      <div className="relative inline-block max-w-full overflow-hidden rounded-lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt="Revisión Hotspot"
          className="block max-h-[260px] w-auto max-w-full object-contain"
        />

        {zone.shape === 'rect' ? (
          <div
            style={{
              left: `${zone.x * 100}%`,
              top: `${zone.y * 100}%`,
              width: `${zone.width * 100}%`,
              height: `${zone.height * 100}%`,
            }}
            className="pointer-events-none absolute rounded-md border-2 border-emerald-400 bg-emerald-400/25"
          />
        ) : (
          <div
            style={{
              left: `${(zone.cx - zone.rx) * 100}%`,
              top: `${(zone.cy - zone.ry) * 100}%`,
              width: `${zone.rx * 200}%`,
              height: `${zone.ry * 200}%`,
            }}
            className="pointer-events-none absolute rounded-full border-2 border-emerald-400 bg-emerald-400/25"
          />
        )}

        {studentPoint && (
          <div
            style={{
              left: `${studentPoint.x * 100}%`,
              top: `${studentPoint.y * 100}%`,
            }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-white shadow-lg ${
                isCorrect ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function QuestionReviewCard({
  review,
  index,
  participated,
}: QuestionReviewCardProps) {
  const isPerfect = review.score >= 1;
  const isPartial = review.score > 0 && review.score < 1;
  const scorePct = Math.round(review.score * 100);
  const detail = review.review_detail;

  const containerTone = participated
    ? isPerfect
      ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
      : isPartial
        ? 'border-amber-500/35 bg-amber-500/[0.06]'
        : 'border-rose-500/30 bg-rose-500/[0.06]'
    : 'border-white/8 bg-[#0D1018]';

  return (
    <div className={`rounded-xl border p-4 ${containerTone}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <QuestionTypeBadge type={review.question_type} compact />
          </div>
          <p className="text-sm font-medium text-white">
            <span className="mr-1.5 font-mono text-zinc-400">{index + 1}.</span>
            {review.prompt}
          </p>
        </div>

        {participated &&
          (isPerfect ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Correcta (100%)
            </span>
          ) : isPartial ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
              <MinusCircle className="h-3.5 w-3.5" />
              Parcial ({scorePct}%)
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
              <XCircle className="h-3.5 w-3.5" />
              Incorrecta (0%)
            </span>
          ))}
      </div>

      {/* Detalle visual específico por tipo */}
      <div className="mt-3 text-xs">
        {detail.question_type === 'single_choice' && (
          <div className="space-y-1">
            {participated && !isPerfect && (
              <p className="text-rose-300">
                Tu respuesta:{' '}
                <span className="font-medium">
                  {detail.selected_option_label ?? 'Sin responder'}
                </span>
              </p>
            )}
            <p className="text-emerald-300">
              Respuesta correcta:{' '}
              <span className="font-semibold">{detail.correct_option_label}</span>
            </p>
          </div>
        )}

        {detail.question_type === 'true_false' && (
          <div className="space-y-1">
            {participated && !isPerfect && (
              <p className="text-rose-300">
                Tu respuesta:{' '}
                <span className="font-medium">
                  {detail.selected_value === null
                    ? 'Sin responder'
                    : detail.selected_value
                      ? 'Verdadero'
                      : 'Falso'}
                </span>
              </p>
            )}
            <p className="text-emerald-300">
              Respuesta correcta:{' '}
              <span className="font-semibold">
                {detail.correct_value ? 'Verdadero' : 'Falso'}
              </span>
            </p>
          </div>
        )}

        {detail.question_type === 'multi_select' && (
          <div className="flex flex-wrap gap-1.5">
            {detail.options.map((opt) => {
              let tone = 'border-white/10 bg-[#0B0D14] text-zinc-400';
              let tag = '';
              if (opt.is_correct && opt.selected) {
                tone = 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200';
                tag = '✓';
              } else if (opt.is_correct && !opt.selected) {
                tone = 'border-amber-500/40 bg-amber-500/15 text-amber-200';
                tag = participated ? 'Faltó' : 'Correcta';
              } else if (!opt.is_correct && opt.selected) {
                tone = 'border-rose-500/40 bg-rose-500/15 text-rose-200';
                tag = '✗';
              }
              return (
                <span
                  key={opt.id}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${tone}`}
                >
                  <span>{opt.label}</span>
                  {tag && (
                    <span className="font-mono text-[10px] font-bold opacity-90">
                      {tag}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        )}

        {detail.question_type === 'short_answer' && (
          <div className="space-y-1">
            {participated && (
              <p className={isPerfect ? 'text-emerald-300' : 'text-rose-300'}>
                Tu respuesta:{' '}
                <span className="font-mono font-medium">
                  {detail.student_value ?? 'Sin responder'}
                </span>
              </p>
            )}
            <p className="text-emerald-300">
              {detail.mode === 'number'
                ? 'Valor esperado: '
                : 'Respuestas válidas: '}
              <span className="font-semibold">
                {detail.mode === 'number'
                  ? `${detail.expected_number}${
                      detail.tolerance && detail.tolerance > 0
                        ? ` (± ${detail.tolerance})`
                        : ''
                    }`
                  : (detail.accepted_answers ?? []).join(' / ')}
              </span>
            </p>
          </div>
        )}

        {detail.question_type === 'matching' && (
          <div className="space-y-1.5">
            {detail.pairs.map((p) => (
              <div
                key={p.left_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0B0D14] px-3 py-2"
              >
                <span className="font-medium text-zinc-200">{p.left_label}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {participated && !p.is_correct && (
                    <span className="text-rose-300 line-through">
                      {p.selected_right_label ?? 'Sin pareja'}
                    </span>
                  )}
                  <span className="font-semibold text-emerald-300">
                    → {p.correct_right_label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {detail.question_type === 'fill_blanks' && (
          <div className="rounded-lg border border-white/8 bg-[#0B0D14] p-3 leading-relaxed text-zinc-200">
            {detail.template.split(/(\{\{[^{}]+\}\})/g).map((part, idx) => {
              const m = part.match(/^\{\{([^{}]+)\}\}$/);
              if (!m) return <span key={idx}>{part}</span>;
              const slot = detail.slots.find((s) => s.slot_id === m[1].trim());
              if (!slot) return <span key={idx}>{part}</span>;

              if (!participated) {
                return (
                  <span
                    key={idx}
                    className="mx-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-200"
                  >
                    {slot.correct_label}
                  </span>
                );
              }

              return slot.is_correct ? (
                <span
                  key={idx}
                  className="mx-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-200"
                >
                  {slot.selected_label} ✓
                </span>
              ) : (
                <span
                  key={idx}
                  className="mx-1 inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5"
                >
                  <span className="text-rose-200 line-through">
                    {slot.selected_label ?? 'vacío'}
                  </span>
                  <span className="font-semibold text-emerald-300">
                    ({slot.correct_label})
                  </span>
                </span>
              );
            })}
          </div>
        )}

        {detail.question_type === 'ordering' && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {participated && (
              <div className="rounded-lg border border-white/8 bg-[#0B0D14] p-2.5">
                <span className="mb-1.5 block text-[11px] font-semibold text-zinc-400">
                  Tu secuencia
                </span>
                {!detail.answered ? (
                  <p className="text-rose-300">Sin responder</p>
                ) : (
                  <ol className="space-y-1">
                    {detail.student_items.map((it, idx) => (
                      <li
                        key={it.id}
                        className={
                          it.is_correct_position
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }
                      >
                        <span className="mr-1.5 font-mono">{idx + 1}.</span>
                        {it.label} {it.is_correct_position ? '✓' : '✗'}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}

            <div className="rounded-lg border border-white/8 bg-[#0B0D14] p-2.5">
              <span className="mb-1.5 block text-[11px] font-semibold text-emerald-400">
                Secuencia correcta
              </span>
              <ol className="space-y-1 text-emerald-200">
                {detail.correct_items.map((it, idx) => (
                  <li key={it.id}>
                    <span className="mr-1.5 font-mono">{idx + 1}.</span>
                    {it.label}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}

        {detail.question_type === 'categorize' && (
          <div className="space-y-1.5">
            {detail.items.map((it) => (
              <div
                key={it.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0B0D14] px-3 py-1.5"
              >
                <span className="font-medium text-zinc-200">{it.label}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {participated && !it.is_correct && (
                    <span className="text-rose-300 line-through">
                      {it.selected_category_label ?? 'Sin asignar'}
                    </span>
                  )}
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                    {it.correct_category_label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {detail.question_type === 'hotspot' && detail.image_url && detail.zone && (
          <div>
            {participated && !detail.student_point && (
              <p className="mb-1 text-rose-300">No colocaste ningún marcador.</p>
            )}
            <HotspotOverlay
              imageUrl={detail.image_url}
              zone={detail.zone}
              studentPoint={participated ? detail.student_point : null}
              isCorrect={isPerfect}
            />
          </div>
        )}
      </div>
    </div>
  );
}
