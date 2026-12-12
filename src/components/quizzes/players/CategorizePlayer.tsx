'use client';

import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { seededShuffle } from '@/lib/quiz-engine/shuffle';
import type { CategorizeAnswer, CategorizePublicConfig } from '@/types/database';

interface CategorizePlayerProps {
  questionId: string;
  studentId: string;
  config: CategorizePublicConfig;
  value: CategorizeAnswer | undefined;
  onChange: (next: CategorizeAnswer) => void;
  disabled?: boolean;
}

const BUCKET_STYLES = [
  'border-sky-500/35 bg-sky-500/[0.06]',
  'border-violet-500/35 bg-violet-500/[0.06]',
  'border-amber-500/35 bg-amber-500/[0.06]',
  'border-emerald-500/35 bg-emerald-500/[0.06]',
] as const;

const BUCKET_TITLES = [
  'text-sky-300',
  'text-violet-300',
  'text-amber-300',
  'text-emerald-300',
] as const;

export function CategorizePlayer({
  questionId,
  studentId,
  config,
  value,
  onChange,
  disabled,
}: CategorizePlayerProps) {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);

  const shuffledItems = useMemo(
    () =>
      seededShuffle(config.items, `${studentId}:${questionId}:categorize`),
    [config.items, studentId, questionId]
  );

  const assignments = value?.assignments ?? {};
  const unassigned = shuffledItems.filter((it) => !assignments[it.id]);

  function assignItem(itemId: string, categoryId: string) {
    if (disabled) return;
    onChange({
      assignments: {
        ...assignments,
        [itemId]: categoryId,
      },
    });
    setSelectedItemId(null);
  }

  function unassignItem(itemId: string) {
    if (disabled) return;
    const next = { ...assignments };
    delete next[itemId];
    onChange({ assignments: next });
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-zinc-400">
        Arrastra cada tarjeta a su categoría correspondiente, o toca una tarjeta y luego toca la categoría destino.
      </p>

      {/* Bandeja de tarjetas por clasificar */}
      <div className="rounded-xl border border-white/10 bg-[#0B0D14] p-3">
        <span className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Tarjetas pendientes ({unassigned.length})
        </span>
        {unassigned.length === 0 ? (
          <p className="text-xs text-emerald-300/80">
            Todas las tarjetas fueron asignadas. Toca la × en cualquier tarjeta para moverla.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {unassigned.map((item) => {
              const isSelected = selectedItemId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    setDraggedItemId(item.id);
                    e.dataTransfer.setData('text/plain', item.id);
                  }}
                  onDragEnd={() => setDraggedItemId(null)}
                  onClick={() =>
                    setSelectedItemId((prev) =>
                      prev === item.id ? null : item.id
                    )
                  }
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${
                    isSelected
                      ? 'card-accent-glow bg-white/[0.1] text-white'
                      : 'cursor-grab border-white/15 bg-[#151A28] text-zinc-100 hover:border-white/35 active:cursor-grabbing'
                  } disabled:opacity-60`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Cubetas de categorías */}
      <div
        className={`grid grid-cols-1 gap-3 ${
          config.categories.length === 2
            ? 'sm:grid-cols-2'
            : config.categories.length === 3
              ? 'sm:grid-cols-3'
              : 'sm:grid-cols-2'
        }`}
      >
        {config.categories.map((cat, idx) => {
          const catItems = shuffledItems.filter(
            (it) => assignments[it.id] === cat.id
          );
          const canClickToDrop = Boolean(selectedItemId && !disabled);

          return (
            <div
              key={cat.id}
              onDragOver={(e) => {
                if (!disabled && draggedItemId) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                const itId =
                  e.dataTransfer.getData('text/plain') || draggedItemId;
                if (itId) assignItem(itId, cat.id);
                setDraggedItemId(null);
              }}
              onClick={() => {
                if (canClickToDrop && selectedItemId) {
                  assignItem(selectedItemId, cat.id);
                }
              }}
              className={`min-h-[120px] rounded-xl border p-3 transition ${
                BUCKET_STYLES[idx % BUCKET_STYLES.length]
              } ${canClickToDrop ? 'cursor-pointer ring-1 ring-white/25 hover:ring-white/55' : ''}`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-bold uppercase tracking-wider ${
                    BUCKET_TITLES[idx % BUCKET_TITLES.length]
                  }`}
                >
                  {cat.label}
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {catItems.length}
                </span>
              </div>

              {catItems.length === 0 ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  {selectedItemId
                    ? 'Toca aquí para colocar la tarjeta'
                    : 'Suelta tarjetas aquí'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {catItems.map((it) => (
                    <span
                      key={it.id}
                      draggable={!disabled}
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDraggedItemId(it.id);
                        e.dataTransfer.setData('text/plain', it.id);
                      }}
                      onDragEnd={() => setDraggedItemId(null)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0C0E16]/90 px-2.5 py-1.5 text-xs font-medium text-zinc-100"
                    >
                      <span>{it.label}</span>
                      {!disabled && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            unassignItem(it.id);
                          }}
                          className="text-zinc-400 transition hover:text-white"
                          title="Devolver tarjeta"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
