'use client';

import { useMemo, useRef, useState } from 'react';
import { Plus, Sparkles, X } from 'lucide-react';
import { parseFillBlanksEditorText } from '@/lib/quiz-engine/validate';

export interface FillBlanksDraftState {
  editorText: string;
  distractors: string[];
}

interface FillBlanksEditorProps {
  value: FillBlanksDraftState;
  onChange: (next: FillBlanksDraftState) => void;
}

export function FillBlanksEditor({ value, onChange }: FillBlanksEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [newDistractor, setNewDistractor] = useState('');

  const parsed = useMemo(
    () => parseFillBlanksEditorText(value.editorText, value.distractors),
    [value.editorText, value.distractors]
  );

  function insertBlankAtSelection() {
    const el = textareaRef.current;
    if (!el) {
      onChange({
        ...value,
        editorText: `${value.editorText}${value.editorText ? ' ' : ''}{{palabra}}`,
      });
      return;
    }

    const start = el.selectionStart ?? value.editorText.length;
    const end = el.selectionEnd ?? value.editorText.length;
    const selected = value.editorText.slice(start, end).trim();
    const token = selected ? `{{${selected}}}` : '{{palabra}}';
    const nextText =
      value.editorText.slice(0, start) + token + value.editorText.slice(end);
    onChange({ ...value, editorText: nextText });

    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + token.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  }

  function addDistractor() {
    const clean = newDistractor.trim();
    if (!clean || value.distractors.length >= 10) return;
    onChange({
      ...value,
      distractors: [...value.distractors, clean],
    });
    setNewDistractor('');
  }

  function removeDistractor(idx: number) {
    onChange({
      ...value,
      distractors: value.distractors.filter((_, i) => i !== idx),
    });
  }

  // Segmentos para vista previa en tiempo real
  const previewParts = useMemo(() => {
    const map = new Map(parsed.blanks.map((b, i) => [b.slot_id, { index: i + 1, answer: b.answer }]));
    return parsed.template.split(/(\{\{[^{}]+\}\})/g).map((part, idx) => {
      const m = part.match(/^\{\{([^{}]+)\}\}$/);
      if (m) {
        const info = map.get(m[1].trim());
        if (info) {
          return (
            <span
              key={idx}
              className="mx-1 inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-200"
            >
              <span className="text-[10px] text-emerald-400">#{info.index}</span>
              {info.answer}
            </span>
          );
        }
      }
      return <span key={idx}>{part}</span>;
    });
  }, [parsed]);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-medium text-zinc-300">
            Texto con huecos (encierra cada palabra objetivo entre{' '}
            <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-emerald-300">
              {'{{palabra}}'}
            </code>
            ) *
          </label>
          <button
            type="button"
            onClick={insertBlankAtSelection}
            className="badge-accent inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold"
          >
            <Sparkles className="h-3 w-3" />
            Insertar hueco
          </button>
        </div>

        <textarea
          ref={textareaRef}
          rows={3}
          placeholder="Ej. La {{fotosíntesis}} transforma la energía {{solar}} en energía química."
          value={value.editorText}
          onChange={(e) => onChange({ ...value, editorText: e.target.value })}
          className="w-full rounded-xl border border-white/12 bg-[#141824] px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 outline-none focus:border-blue-500"
          required
        />

        {/* Vista previa de huecos detectados */}
        <div className="rounded-xl border border-white/8 bg-[#0B0D14] p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-400">
            <span>Vista previa de huecos detectados</span>
            <span
              className={`font-mono font-semibold ${
                parsed.blanks.length >= 1 && parsed.blanks.length <= 10
                  ? 'text-emerald-300'
                  : 'text-amber-300'
              }`}
            >
              {parsed.blanks.length} {parsed.blanks.length === 1 ? 'hueco' : 'huecos'} (1–10)
            </span>
          </div>
          {parsed.blanks.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Selecciona una palabra arriba y pulsa &ldquo;Insertar hueco&rdquo; o escribe{' '}
              <code>{'{{palabra}}'}</code>.
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-zinc-200">{previewParts}</p>
          )}
        </div>
      </div>

      {/* Palabras distractoras opcionales */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-zinc-400">
          Palabras distractoras opcionales (se mezclan en el banco pero no corresponden a ningún hueco)
        </span>

        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Agregar palabra distractora..."
            value={newDistractor}
            onChange={(e) => setNewDistractor(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addDistractor();
              }
            }}
            className="flex-1 rounded-xl border border-white/12 bg-[#141824] px-3 py-2 text-sm text-white placeholder-zinc-600 outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={addDistractor}
            disabled={!newDistractor.trim() || value.distractors.length >= 10}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#171B28] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Añadir
          </button>
        </div>

        {value.distractors.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {value.distractors.map((word, idx) => (
              <span
                key={`${word}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-200"
              >
                {word}
                <button
                  type="button"
                  onClick={() => removeDistractor(idx)}
                  className="text-amber-300/70 transition hover:text-white"
                  title="Quitar distractor"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
