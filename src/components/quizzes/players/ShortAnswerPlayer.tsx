'use client';

import type {
  ShortAnswerAnswer,
  ShortAnswerPublicConfig,
} from '@/types/database';

interface ShortAnswerPlayerProps {
  config: ShortAnswerPublicConfig;
  value: ShortAnswerAnswer | undefined;
  onChange: (next: ShortAnswerAnswer) => void;
  disabled?: boolean;
}

export function ShortAnswerPlayer({
  config,
  value,
  onChange,
  disabled,
}: ShortAnswerPlayerProps) {
  const isNumber = config.mode === 'number';

  return (
    <div className="space-y-2">
      <input
        type="text"
        inputMode={isNumber ? 'decimal' : 'text'}
        autoComplete="off"
        disabled={disabled}
        placeholder={
          isNumber ? 'Escribe tu resultado numérico...' : 'Escribe tu respuesta...'
        }
        value={value?.value ?? ''}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
          }
        }}
        onChange={(e) => onChange({ value: e.target.value })}
        className={`w-full rounded-xl border border-white/15 bg-[#0C0E16] px-4 py-3 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-blue-500 disabled:opacity-60 ${
          isNumber ? 'font-mono' : ''
        }`}
      />
      {isNumber && (
        <p className="text-[11px] text-zinc-400">
          Usa punto (.) para decimales.
        </p>
      )}
    </div>
  );
}
