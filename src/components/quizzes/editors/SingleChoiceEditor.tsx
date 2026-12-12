'use client';

import { CheckCircle2, Plus, Trash2 } from 'lucide-react';

export interface SingleChoiceDraftOption {
  uid: string;
  label: string;
  is_correct: boolean;
}

interface SingleChoiceEditorProps {
  options: SingleChoiceDraftOption[];
  onChange: (next: SingleChoiceDraftOption[]) => void;
}

function makeUid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function SingleChoiceEditor({
  options,
  onChange,
}: SingleChoiceEditorProps) {
  function addOption() {
    onChange([...options, { uid: makeUid(), label: '', is_correct: false }]);
  }

  function removeOption(idx: number) {
    if (options.length <= 2) return;
    const removedWasCorrect = options[idx]?.is_correct;
    const remaining = options.filter((_, i) => i !== idx);
    if (removedWasCorrect && remaining.length > 0) {
      remaining[0] = { ...remaining[0], is_correct: true };
    }
    onChange(remaining);
  }

  function updateLabel(idx: number, label: string) {
    onChange(options.map((opt, i) => (i === idx ? { ...opt, label } : opt)));
  }

  function selectCorrect(idx: number) {
    onChange(
      options.map((opt, i) => ({
        ...opt,
        is_correct: i === idx,
      }))
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-400">
          Opciones de respuesta (marca el círculo de la única correcta)
        </span>
        <button
          type="button"
          onClick={addOption}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#171B28] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10"
        >
          <Plus className="h-3 w-3" />
          Agregar opción
        </button>
      </div>

      {options.map((opt, optIndex) => {
        const letter = String.fromCharCode(65 + optIndex);
        return (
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
              onClick={() => selectCorrect(optIndex)}
              title="Marcar como respuesta correcta única"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold transition ${
                opt.is_correct
                  ? 'border-emerald-400 bg-emerald-500 text-zinc-950'
                  : 'border-white/20 bg-[#0C0E15] text-zinc-400 hover:border-white/40'
              }`}
            >
              {opt.is_correct ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                letter
              )}
            </button>

            <input
              type="text"
              placeholder={`Opción ${letter}...`}
              value={opt.label}
              onChange={(e) => updateLabel(optIndex, e.target.value)}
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
              onClick={() => removeOption(optIndex)}
              disabled={options.length <= 2}
              title="Quitar opción (mínimo 2)"
              className="rounded-lg p-1.5 text-zinc-500 transition hover:text-red-300 disabled:opacity-25"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
