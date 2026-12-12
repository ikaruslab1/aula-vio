'use client';

import { Plus, Trash2 } from 'lucide-react';

export interface ShortAnswerDraftState {
  mode: 'text' | 'number';
  accepted_answers: string[];
  case_sensitive: boolean;
  ignore_accents: boolean;
  expected_number: string;
  tolerance: string;
}

interface ShortAnswerEditorProps {
  value: ShortAnswerDraftState;
  onChange: (next: ShortAnswerDraftState) => void;
}

export function ShortAnswerEditor({ value, onChange }: ShortAnswerEditorProps) {
  function updateAccepted(idx: number, text: string) {
    onChange({
      ...value,
      accepted_answers: value.accepted_answers.map((v, i) =>
        i === idx ? text : v
      ),
    });
  }

  function addAccepted() {
    if (value.accepted_answers.length >= 20) return;
    onChange({
      ...value,
      accepted_answers: [...value.accepted_answers, ''],
    });
  }

  function removeAccepted(idx: number) {
    if (value.accepted_answers.length <= 1) return;
    onChange({
      ...value,
      accepted_answers: value.accepted_answers.filter((_, i) => i !== idx),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-zinc-400">Modo:</span>
        <div className="inline-flex rounded-xl border border-white/10 bg-[#0B0D14] p-1">
          <button
            type="button"
            onClick={() => onChange({ ...value, mode: 'text' })}
            className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
              value.mode === 'text'
                ? 'badge-accent'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Texto exacto
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...value, mode: 'number' })}
            className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
              value.mode === 'number'
                ? 'badge-accent'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Numérica
          </button>
        </div>
      </div>

      {value.mode === 'text' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">
              Respuestas válidas aceptadas (sinónimos o variantes)
            </span>
            <button
              type="button"
              onClick={addAccepted}
              disabled={value.accepted_answers.length >= 20}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#171B28] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
              Agregar variante
            </button>
          </div>

          <div className="space-y-2">
            {value.accepted_answers.map((ans, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 rounded-xl border border-white/8 bg-[#131722] p-2"
              >
                <input
                  type="text"
                  placeholder={
                    idx === 0
                      ? 'Ej. Fotosíntesis'
                      : `Variante aceptada #${idx + 1}...`
                  }
                  value={ans}
                  onChange={(e) => updateAccepted(idx, e.target.value)}
                  className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-white caret-white placeholder-zinc-600 outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => removeAccepted(idx)}
                  disabled={value.accepted_answers.length <= 1}
                  className="rounded-lg p-1.5 text-zinc-500 transition hover:text-red-300 disabled:opacity-25"
                  title="Eliminar variante"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={!value.case_sensitive}
                onChange={(e) =>
                  onChange({ ...value, case_sensitive: !e.target.checked })
                }
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Ignorar mayúsculas/minúsculas
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={value.ignore_accents}
                onChange={(e) =>
                  onChange({ ...value, ignore_accents: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Ignorar acentos
            </label>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Valor numérico esperado *
            </label>
            <input
              type="number"
              step="any"
              placeholder="Ej. 9.81"
              value={value.expected_number}
              onChange={(e) =>
                onChange({ ...value, expected_number: e.target.value })
              }
              className="w-full rounded-xl border border-white/12 bg-[#141824] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-blue-500"
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Margen de tolerancia (±)
            </label>
            <input
              type="number"
              min={0}
              step="any"
              placeholder="0"
              value={value.tolerance}
              onChange={(e) =>
                onChange({ ...value, tolerance: e.target.value })
              }
              className="w-full rounded-xl border border-white/12 bg-[#141824] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-blue-500"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Deja en 0 para coincidencia exacta (el alumno puede escribir miles con coma o decimales).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
