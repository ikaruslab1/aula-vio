'use client';

import { ArrowRight, Plus, Shuffle, Trash2 } from 'lucide-react';

export interface MatchingDraftPair {
  uid: string;
  id?: string;
  left_id?: string;
  right_id?: string;
  left: string;
  right: string;
}

interface MatchingEditorProps {
  pairs: MatchingDraftPair[];
  onChange: (next: MatchingDraftPair[]) => void;
}

function makeUid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function MatchingEditor({ pairs, onChange }: MatchingEditorProps) {
  function addPair() {
    if (pairs.length >= 10) return;
    onChange([...pairs, { uid: makeUid(), left: '', right: '' }]);
  }

  function removePair(idx: number) {
    if (pairs.length <= 2) return;
    onChange(pairs.filter((_, i) => i !== idx));
  }

  function updatePair(idx: number, field: 'left' | 'right', val: string) {
    onChange(
      pairs.map((p, i) => (i === idx ? { ...p, [field]: val } : p))
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
          <Shuffle className="h-3.5 w-3.5 text-emerald-400" />
          Escribe cada par correcto; la columna derecha se barajará automáticamente para cada estudiante.
        </span>
        <button
          type="button"
          onClick={addPair}
          disabled={pairs.length >= 10}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#171B28] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          Agregar par ({pairs.length}/10)
        </button>
      </div>

      <div className="space-y-2">
        {pairs.map((pair, idx) => (
          <div
            key={pair.uid}
            className="grid grid-cols-1 items-center gap-2 rounded-xl border border-white/8 bg-[#131722] p-2.5 sm:grid-cols-[1fr_auto_1fr_auto]"
          >
            <input
              type="text"
              placeholder={`Columna A #${idx + 1}...`}
              value={pair.left}
              onChange={(e) => updatePair(idx, 'left', e.target.value)}
              className="w-full rounded-lg border border-white/8 bg-[#0C0E16] px-3 py-2 text-sm text-white placeholder-zinc-600 outline-none focus:border-blue-500"
              required
            />
            <ArrowRight className="hidden h-4 w-4 text-zinc-500 sm:block" />
            <input
              type="text"
              placeholder={`Pareja B #${idx + 1}...`}
              value={pair.right}
              onChange={(e) => updatePair(idx, 'right', e.target.value)}
              className="w-full rounded-lg border border-white/8 bg-[#0C0E16] px-3 py-2 text-sm text-white placeholder-zinc-600 outline-none focus:border-emerald-500"
              required
            />
            <button
              type="button"
              onClick={() => removePair(idx)}
              disabled={pairs.length <= 2}
              title="Quitar par (mínimo 2)"
              className="justify-self-end rounded-lg p-1.5 text-zinc-500 transition hover:text-red-300 disabled:opacity-25"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
