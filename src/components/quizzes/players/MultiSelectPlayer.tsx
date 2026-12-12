'use client';

import { Check } from 'lucide-react';
import type {
  MultiSelectAnswer,
  MultiSelectPublicConfig,
} from '@/types/database';

interface MultiSelectPlayerProps {
  config: MultiSelectPublicConfig;
  value: MultiSelectAnswer | undefined;
  onChange: (next: MultiSelectAnswer) => void;
  disabled?: boolean;
}

export function MultiSelectPlayer({
  config,
  value,
  onChange,
  disabled,
}: MultiSelectPlayerProps) {
  const selected = new Set(value?.option_ids ?? []);

  function toggleOption(id: string) {
    if (disabled) return;
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ option_ids: Array.from(next) });
  }

  return (
    <div className="space-y-2.5">
      <p className="text-xs text-zinc-400">
        Puedes seleccionar una o varias opciones correctas.
      </p>
      {config.options.map((opt) => {
        const isSelected = selected.has(opt.id);
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => toggleOption(opt.id)}
            className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left transition ${
              isSelected
                ? 'card-accent-glow bg-white/[0.06]'
                : 'border-white/8 bg-[#0C0E16] hover:border-white/20'
            } disabled:opacity-60`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition ${
                isSelected
                  ? 'btn-accent border-transparent'
                  : 'border-white/25 bg-[#141722] text-transparent'
              }`}
            >
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            </span>
            <span className="text-sm text-zinc-100">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
