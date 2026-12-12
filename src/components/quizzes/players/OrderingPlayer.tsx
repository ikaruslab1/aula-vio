'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import type { OrderingAnswer, OrderingPublicConfig } from '@/types/database';

interface OrderingPlayerProps {
  config: OrderingPublicConfig;
  value: OrderingAnswer | undefined;
  touched: boolean;
  onTouched: () => void;
  onChange: (next: OrderingAnswer) => void;
  disabled?: boolean;
}

export function OrderingPlayer({
  config,
  value,
  touched,
  onTouched,
  onChange,
  disabled,
}: OrderingPlayerProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const itemById = useMemo(
    () => new Map(config.items.map((it) => [it.id, it])),
    [config.items]
  );

  // Orden actual: si el alumno ya movió algo, usa ordered_ids; si no, el orden desarreglado inicial del servidor
  const currentIds = useMemo(() => {
    const validIds = config.items.map((it) => it.id);
    if (
      value?.ordered_ids &&
      value.ordered_ids.length === validIds.length &&
      value.ordered_ids.every((id) => itemById.has(id))
    ) {
      return value.ordered_ids;
    }
    return validIds;
  }, [config.items, value, itemById]);

  function commitOrder(nextIds: string[]) {
    if (disabled) return;
    if (!touched) onTouched();
    onChange({ ordered_ids: nextIds });
  }

  function moveBy(idx: number, delta: -1 | 1) {
    const target = idx + delta;
    if (target < 0 || target >= currentIds.length) return;
    const next = [...currentIds];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    commitOrder(next);
  }

  function moveToIndex(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx) return;
    const next = [...currentIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitOrder(next);
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
        <span>
          Arrastra los pasos o usa las flechas ↑ / ↓ para ordenarlos de principio a fin.
        </span>
        {!touched && (
          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
            Sin ordenar aún
          </span>
        )}
      </div>

      <div className="space-y-2">
        {currentIds.map((id, idx) => {
          const item = itemById.get(id);
          if (!item) return null;
          const isDropTarget = dropIndex === idx && dragIndex !== idx;

          return (
            <div
              key={id}
              draggable={!disabled}
              onDragStart={(e) => {
                setDragIndex(idx);
                e.dataTransfer.setData('text/plain', String(idx));
              }}
              onDragOver={(e) => {
                if (disabled) return;
                e.preventDefault();
                setDropIndex(idx);
              }}
              onDragLeave={() => {
                if (dropIndex === idx) setDropIndex(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const rawFrom = e.dataTransfer.getData('text/plain');
                const from =
                  dragIndex !== null ? dragIndex : Number.parseInt(rawFrom, 10);
                if (Number.isInteger(from) && from >= 0 && from < currentIds.length) {
                  moveToIndex(from, idx);
                }
                setDragIndex(null);
                setDropIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDropIndex(null);
              }}
              className={`flex items-center gap-2.5 rounded-xl border p-3 transition ${
                isDropTarget
                  ? 'card-accent-glow bg-white/[0.08]'
                  : touched
                    ? 'border-white/15 bg-[#131826]'
                    : 'border-white/8 bg-[#0C0E16]'
              } ${!disabled ? 'cursor-grab active:cursor-grabbing' : 'opacity-65'}`}
            >
              <GripVertical className="h-4 w-4 shrink-0 text-zinc-500" />
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-[#090B11] font-mono text-xs font-bold text-zinc-300">
                {idx + 1}
              </span>
              <span className="flex-1 text-sm text-zinc-100">{item.label}</span>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={disabled || idx === 0}
                  onClick={() => moveBy(idx, -1)}
                  title="Mover hacia arriba"
                  className="rounded-lg border border-white/10 bg-[#0A0C12] p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={disabled || idx === currentIds.length - 1}
                  onClick={() => moveBy(idx, 1)}
                  title="Mover hacia abajo"
                  className="rounded-lg border border-white/10 bg-[#0A0C12] p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
