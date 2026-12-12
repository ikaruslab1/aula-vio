'use client';

import { CheckCircle2, XCircle } from 'lucide-react';
import type { TrueFalseAnswer } from '@/types/database';

interface TrueFalsePlayerProps {
  value: TrueFalseAnswer | undefined;
  onChange: (next: TrueFalseAnswer) => void;
  disabled?: boolean;
}

export function TrueFalsePlayer({
  value,
  onChange,
  disabled,
}: TrueFalsePlayerProps) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange({ value: true })}
        className={`flex items-center justify-center gap-2.5 rounded-xl border px-4 py-4 text-sm font-semibold transition ${
          value?.value === true
            ? 'card-accent-glow bg-white/[0.08] text-white'
            : 'border-white/10 bg-[#0C0E16] text-zinc-300 hover:border-white/25 hover:text-white'
        } disabled:opacity-60`}
      >
        <CheckCircle2 className="h-5 w-5 text-emerald-400" />
        Verdadero
      </button>

      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange({ value: false })}
        className={`flex items-center justify-center gap-2.5 rounded-xl border px-4 py-4 text-sm font-semibold transition ${
          value?.value === false
            ? 'card-accent-glow bg-white/[0.08] text-white'
            : 'border-white/10 bg-[#0C0E16] text-zinc-300 hover:border-white/25 hover:text-white'
        } disabled:opacity-60`}
      >
        <XCircle className="h-5 w-5 text-rose-400" />
        Falso
      </button>
    </div>
  );
}
