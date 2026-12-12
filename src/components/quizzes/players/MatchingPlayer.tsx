'use client';

import { useMemo, useState } from 'react';
import { Link2, X } from 'lucide-react';
import { seededShuffle } from '@/lib/quiz-engine/shuffle';
import type { MatchingAnswer, MatchingPublicConfig } from '@/types/database';

interface MatchingPlayerProps {
  questionId: string;
  studentId: string;
  config: MatchingPublicConfig;
  value: MatchingAnswer | undefined;
  onChange: (next: MatchingAnswer) => void;
  disabled?: boolean;
}

const PAIR_BADGE_COLORS = [
  'border-sky-400/50 bg-sky-500/20 text-sky-200',
  'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
  'border-amber-400/50 bg-amber-500/20 text-amber-200',
  'border-violet-400/50 bg-violet-500/20 text-violet-200',
  'border-rose-400/50 bg-rose-500/20 text-rose-200',
  'border-cyan-400/50 bg-cyan-500/20 text-cyan-200',
  'border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-200',
  'border-lime-400/50 bg-lime-500/20 text-lime-200',
  'border-orange-400/50 bg-orange-500/20 text-orange-200',
  'border-indigo-400/50 bg-indigo-500/20 text-indigo-200',
] as const;

export function MatchingPlayer({
  questionId,
  studentId,
  config,
  value,
  onChange,
  disabled,
}: MatchingPlayerProps) {
  const [activeLeftId, setActiveLeftId] = useState<string | null>(null);
  const [draggedRightId, setDraggedRightId] = useState<string | null>(null);

  // Barajado determinista por estudiante en la columna derecha
  const shuffledRight = useMemo(
    () =>
      seededShuffle(config.right_items, `${studentId}:${questionId}:matching`),
    [config.right_items, studentId, questionId]
  );

  const matches = value?.matches ?? {};

  // Índice visual 1..N asignado a cada left_id para mostrar etiquetas de color compartidas
  const leftNumberById = useMemo(
    () => new Map(config.left_items.map((item, idx) => [item.id, idx + 1])),
    [config.left_items]
  );

  // Inverso right_id -> left_id actual
  const leftByRightId = useMemo(() => {
    const inv = new Map<string, string>();
    for (const [lId, rId] of Object.entries(matches)) {
      inv.set(rId, lId);
    }
    return inv;
  }, [matches]);

  const rightLabelById = useMemo(
    () => new Map(config.right_items.map((r) => [r.id, r.label])),
    [config.right_items]
  );

  function linkPair(leftId: string, rightId: string) {
    if (disabled) return;
    const next: Record<string, string> = {};
    // Mantener relación 1-a-1: remover vínculos previos del mismo leftId o rightId
    for (const [k, v] of Object.entries(matches)) {
      if (k !== leftId && v !== rightId) {
        next[k] = v;
      }
    }
    next[leftId] = rightId;
    onChange({ matches: next });
    setActiveLeftId(null);
  }

  function unlinkLeft(leftId: string) {
    if (disabled) return;
    const next = { ...matches };
    delete next[leftId];
    onChange({ matches: next });
  }

  function handleRightClick(rightId: string) {
    if (disabled) return;
    if (activeLeftId) {
      linkPair(activeLeftId, rightId);
      return;
    }
    // Si no hay izquierdo seleccionado, vincular al primer izquierdo sin pareja
    const firstUnmatched = config.left_items.find((l) => !matches[l.id]);
    if (firstUnmatched) {
      linkPair(firstUnmatched.id, rightId);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-400">
        Toca un elemento de la izquierda y luego su pareja a la derecha (o arrastra desde la columna derecha).
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Columna Izquierda */}
        <div className="space-y-2">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Columna A
          </span>
          {config.left_items.map((left, idx) => {
            const pairedRightId = matches[left.id];
            const isSelected = activeLeftId === left.id;
            const colorClass =
              PAIR_BADGE_COLORS[idx % PAIR_BADGE_COLORS.length];

            return (
              <div
                key={left.id}
                onDragOver={(e) => {
                  if (!disabled && draggedRightId) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const rId =
                    e.dataTransfer.getData('text/plain') || draggedRightId;
                  if (rId) linkPair(left.id, rId);
                  setDraggedRightId(null);
                }}
                className={`rounded-xl border p-3 transition ${
                  isSelected
                    ? 'card-accent-glow bg-white/[0.08]'
                    : pairedRightId
                      ? 'border-white/15 bg-[#141926]'
                      : 'border-white/8 bg-[#0C0E16] hover:border-white/20'
                }`}
              >
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    setActiveLeftId((prev) =>
                      prev === left.id ? null : left.id
                    )
                  }
                  className="flex w-full items-center gap-2.5 text-left"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold ${colorClass}`}
                  >
                    {idx + 1}
                  </span>
                  <span className="flex-1 text-sm text-zinc-100">
                    {left.label}
                  </span>
                </button>

                {pairedRightId && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0A0C12] px-2.5 py-1.5 text-xs">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-emerald-300">
                      <Link2 className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {rightLabelById.get(pairedRightId)}
                      </span>
                    </span>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={() => unlinkLeft(left.id)}
                        className="rounded p-0.5 text-zinc-400 transition hover:text-white"
                        title="Desvincular par"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Columna Derecha (barajada) */}
        <div className="space-y-2">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Columna B (orden aleatorio)
          </span>
          {shuffledRight.map((right) => {
            const linkedLeftId = leftByRightId.get(right.id);
            const linkedNum = linkedLeftId
              ? leftNumberById.get(linkedLeftId)
              : undefined;
            const colorClass =
              linkedNum !== undefined
                ? PAIR_BADGE_COLORS[(linkedNum - 1) % PAIR_BADGE_COLORS.length]
                : '';

            return (
              <button
                key={right.id}
                type="button"
                disabled={disabled}
                draggable={!disabled}
                onDragStart={(e) => {
                  setDraggedRightId(right.id);
                  e.dataTransfer.setData('text/plain', right.id);
                }}
                onDragEnd={() => setDraggedRightId(null)}
                onClick={() => handleRightClick(right.id)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-xl border p-3 text-left transition ${
                  linkedNum !== undefined
                    ? 'border-white/20 bg-[#151B2A]'
                    : activeLeftId
                      ? 'border-blue-400/35 bg-[#101524] hover:border-blue-400/70'
                      : 'border-white/8 bg-[#0C0E16] hover:border-white/20'
                } disabled:opacity-60`}
              >
                <span className="text-sm text-zinc-100">{right.label}</span>
                {linkedNum !== undefined && (
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold ${colorClass}`}
                  >
                    {linkedNum}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
