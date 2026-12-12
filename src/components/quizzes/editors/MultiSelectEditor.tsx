'use client';

import { Check, Plus, Trash2 } from 'lucide-react';

export interface MultiSelectDraftOption {
  uid: string;
  id?: string;
  label: string;
  is_correct: boolean;
}

interface MultiSelectEditorProps {
  options: MultiSelectDraftOption[];
  onChange: (next: MultiSelectDraftOption[]) => void;
}

function makeUid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function MultiSelectEditor({
  options,
  onChange,
}: MultiSelectEditorProps) {
  function addOption() {
    if (options.length >= 10) return;
    onChange([...options, { uid: makeUid(), label: '', is_correct: false }]);
  }

  function removeOption(idx: number) {
    if (options.length <= 2) return;
    const remaining = options.filter((_, i) => i !== idx);
    if (!remaining.some((o) => o.is_correct) && remaining.length > 0) {
      remaining[0] = { ...remaining[0], is_correct: true };
    }
    onChange(remaining);
  }

  function toggleCorrect(idx: number) {
    const next = options.map((opt, i) =>
      i === idx ? { ...opt, is_correct: !opt.is_correct } : opt
    );
    if (!next.some((o) => o.is_correct)) return;
    onChange(next);
  }

  function updateLabel(idx: number, label: string) {
    onChange(options.map((opt, i) => (i === idx ? { ...opt, label } : opt)));
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-400">
          Marca todas las opciones correctas (mínimo 1; aciertos parciales con penalización a falsos positivos)
        </span>
        <button
          type="button"
          onClick={addOption}
          disabled={options.length >= 10}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#171B28] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          Agregar
        </button>
      </div>

      {options.map((opt, idx) => (
        <div
          key={opt.uid}
          className={`flex items-center gap-2.5 rounded-xl border p-2 transition ${
            opt.is_correct
              ? 'border-emerald-500/45 bg-emerald-500/8'
              : 'border-white/8 bg-[#131722]'
          }`}
        >
          <button
            type="button"
            onClick={() => toggleCorrect(idx)}
            title="Alternar como respuesta correcta"
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition ${
              opt.is_correct
                ? 'border-emerald-400 bg-emerald-500 text-zinc-950'
                : 'border-white/25 bg-[#0C0E15] text-transparent hover:border-white/45'
            }`}
          >
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
          </button>

          <input
            type="text"
            placeholder={`Opción ${idx + 1}...`}
            value={opt.label}
            onChange={(e) => updateLabel(idx, e.target.value)}
            className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-white caret-white placeholder-zinc-600 outline-none"
            required
          />

          {opt.is_correct && (
            <span className="hidden rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline">
              Correcta
            </span>
          )}

          <button
            type="button"
            onClick={() => removeOption(idx)}
            disabled={options.length <= 2}
            title="Quitar opción (mínimo 2)"
            className="rounded-lg p-1.5 text-zinc-500 transition hover:text-red-300 disabled:opacity-25"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
