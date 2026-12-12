'use client';

import { CheckCircle2, XCircle } from 'lucide-react';

interface TrueFalseEditorProps {
  correctValue: boolean;
  onChange: (next: boolean) => void;
}

export function TrueFalseEditor({
  correctValue,
  onChange,
}: TrueFalseEditorProps) {
  return (
    <div className="space-y-2.5">
      <span className="block text-xs font-medium text-zinc-400">
        Selecciona la respuesta correcta
      </span>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3.5 text-sm font-semibold transition ${
            correctValue
              ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200'
              : 'border-white/10 bg-[#131722] text-zinc-400 hover:border-white/25 hover:text-white'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          Verdadero
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3.5 text-sm font-semibold transition ${
            !correctValue
              ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200'
              : 'border-white/10 bg-[#131722] text-zinc-400 hover:border-white/25 hover:text-white'
          }`}
        >
          <XCircle className="h-4 w-4" />
          Falso
        </button>
      </div>
    </div>
  );
}
