'use client';

import { useMemo, useState } from 'react';
import { seededShuffle } from '@/lib/quiz-engine/shuffle';
import type { FillBlanksAnswer, FillBlanksPublicConfig } from '@/types/database';

interface FillBlanksPlayerProps {
  questionId: string;
  studentId: string;
  config: FillBlanksPublicConfig;
  value: FillBlanksAnswer | undefined;
  onChange: (next: FillBlanksAnswer) => void;
  disabled?: boolean;
}

export function FillBlanksPlayer({
  questionId,
  studentId,
  config,
  value,
  onChange,
  disabled,
}: FillBlanksPlayerProps) {
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [draggedWordId, setDraggedWordId] = useState<string | null>(null);

  const shuffledBank = useMemo(
    () =>
      seededShuffle(config.word_bank, `${studentId}:${questionId}:fill_blanks`),
    [config.word_bank, studentId, questionId]
  );

  const placements = value?.placements ?? {};
  const wordLabelById = useMemo(
    () => new Map(config.word_bank.map((w) => [w.id, w.label])),
    [config.word_bank]
  );
  const usedWordIds = useMemo(
    () => new Set(Object.values(placements)),
    [placements]
  );

  const templateTokens = useMemo(
    () => config.template.split(/(\{\{[^{}]+\}\})/g),
    [config.template]
  );

  function placeWordInSlot(slotId: string, wordId: string) {
    if (disabled) return;
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(placements)) {
      if (k !== slotId && v !== wordId) {
        next[k] = v;
      }
    }
    next[slotId] = wordId;
    onChange({ placements: next });
    setActiveSlotId(null);
  }

  function clearSlot(slotId: string) {
    if (disabled) return;
    const next = { ...placements };
    delete next[slotId];
    onChange({ placements: next });
    setActiveSlotId(slotId);
  }

  function handleWordClick(wordId: string) {
    if (disabled || usedWordIds.has(wordId)) return;
    const targetSlot =
      activeSlotId ??
      config.slot_ids.find((sId) => !placements[sId]) ??
      config.slot_ids[0];
    if (targetSlot) {
      placeWordInSlot(targetSlot, wordId);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-zinc-400">
        Toca una palabra del banco o arrástrala al espacio correcto. Toca un espacio lleno para devolver la palabra al banco.
      </p>

      {/* Oración con huecos interactivos */}
      <div className="rounded-xl border border-white/10 bg-[#0C0E16] p-4 text-sm leading-loose text-zinc-100">
        {templateTokens.map((part, idx) => {
          const match = part.match(/^\{\{([^{}]+)\}\}$/);
          if (!match) {
            return <span key={idx}>{part}</span>;
          }

          const slotId = match[1].trim();
          const slotIndex = config.slot_ids.indexOf(slotId);
          const placedWordId = placements[slotId];
          const placedLabel = placedWordId
            ? wordLabelById.get(placedWordId)
            : null;
          const isFocused = activeSlotId === slotId;

          return (
            <button
              key={`${slotId}-${idx}`}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (placedWordId) {
                  clearSlot(slotId);
                } else {
                  setActiveSlotId((prev) => (prev === slotId ? null : slotId));
                }
              }}
              onDragOver={(e) => {
                if (!disabled && draggedWordId) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                const wId =
                  e.dataTransfer.getData('text/plain') || draggedWordId;
                if (wId) placeWordInSlot(slotId, wId);
                setDraggedWordId(null);
              }}
              className={`mx-1 inline-flex min-w-[92px] items-center justify-center rounded-lg border px-2.5 py-0.5 align-middle font-medium transition ${
                placedLabel
                  ? 'badge-accent border-transparent font-semibold'
                  : isFocused
                    ? 'border-blue-400 bg-blue-500/20 text-blue-200 ring-2 ring-blue-500/30'
                    : 'border-dashed border-white/30 bg-white/[0.04] text-zinc-400 hover:border-white/50 hover:text-white'
              }`}
            >
              {placedLabel ?? `Hueco ${slotIndex >= 0 ? slotIndex + 1 : ''}`}
            </button>
          );
        })}
      </div>

      {/* Banco de palabras barajado */}
      <div className="space-y-2">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Banco de palabras
        </span>
        <div className="flex flex-wrap gap-2">
          {shuffledBank.map((word) => {
            const isUsed = usedWordIds.has(word.id);
            return (
              <button
                key={word.id}
                type="button"
                disabled={disabled || isUsed}
                draggable={!disabled && !isUsed}
                onDragStart={(e) => {
                  setDraggedWordId(word.id);
                  e.dataTransfer.setData('text/plain', word.id);
                }}
                onDragEnd={() => setDraggedWordId(null)}
                onClick={() => handleWordClick(word.id)}
                className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                  isUsed
                    ? 'border-white/5 bg-white/[0.02] text-zinc-600 line-through opacity-45'
                    : 'cursor-grab border-white/15 bg-[#151A28] text-zinc-100 hover:border-white/35 hover:bg-[#1B2133] active:cursor-grabbing'
                }`}
              >
                {word.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
