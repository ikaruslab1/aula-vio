'use client';

import { ArrowDown, ArrowUp, Plus, Shuffle, Trash2 } from 'lucide-react';

export interface OrderingDraftItem {
  uid: string;
  id?: string;
  label: string;
}

interface OrderingEditorProps {
  items: OrderingDraftItem[];
  onChange: (next: OrderingDraftItem[]) => void;
}

function makeUid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function OrderingEditor({ items, onChange }: OrderingEditorProps) {
  function addItem() {
    if (items.length >= 10) return;
    onChange([...items, { uid: makeUid(), label: '' }]);
  }

  function removeItem(idx: number) {
    if (items.length <= 2) return;
    onChange(items.filter((_, i) => i !== idx));
  }

  function moveItem(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange(next);
  }

  function updateLabel(idx: number, label: string) {
    onChange(items.map((it, i) => (i === idx ? { ...it, label } : it)));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
          <Shuffle className="h-3.5 w-3.5 text-emerald-400" />
          Escribe los pasos en el orden correcto; el sistema los desordenará completamente en vivo.
        </span>
        <button
          type="button"
          onClick={addItem}
          disabled={items.length >= 10}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#171B28] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          Agregar paso ({items.length}/10)
        </button>
      </div>

      <div className="space-y-2">
        {items.map((item, idx) => (
          <div
            key={item.uid}
            className="flex items-center gap-2 rounded-xl border border-white/8 bg-[#131722] p-2"
          >
            <span className="flex h-7 w-14 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0C0E15] font-mono text-[11px] font-semibold text-zinc-300">
              Paso {idx + 1}
            </span>

            <input
              type="text"
              placeholder={
                idx === 0
                  ? 'Ej. Amasar la harina...'
                  : idx === 1
                    ? 'Ej. Dejar fermentar...'
                    : `Paso ${idx + 1}...`
              }
              value={item.label}
              onChange={(e) => updateLabel(idx, e.target.value)}
              className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-white caret-white placeholder-zinc-600 outline-none"
              required
            />

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => moveItem(idx, -1)}
                disabled={idx === 0}
                title="Subir paso"
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/8 hover:text-white disabled:opacity-25"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => moveItem(idx, 1)}
                disabled={idx === items.length - 1}
                title="Bajar paso"
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/8 hover:text-white disabled:opacity-25"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => removeItem(idx)}
                disabled={items.length <= 2}
                title="Quitar paso (mínimo 2)"
                className="rounded-lg p-1.5 text-zinc-500 transition hover:text-red-300 disabled:opacity-25"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
