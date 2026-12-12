'use client';

import type { QuizOptionPublic, SingleChoiceAnswer } from '@/types/database';

interface SingleChoicePlayerProps {
  questionId: string;
  options: QuizOptionPublic[];
  value: SingleChoiceAnswer | undefined;
  onChange: (next: SingleChoiceAnswer) => void;
  disabled?: boolean;
}

export function SingleChoicePlayer({
  questionId,
  options,
  value,
  onChange,
  disabled,
}: SingleChoicePlayerProps) {
  return (
    <div className="space-y-2.5">
      {options.map((opt, optIdx) => {
        const isSelected = value?.option_id === opt.id;
        const letter = String.fromCharCode(65 + optIdx);

        return (
          <label
            key={opt.id}
            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition ${
              isSelected
                ? 'card-accent-glow bg-white/[0.06]'
                : 'border-white/8 bg-[#0C0E16] hover:border-white/20'
            } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
          >
            <input
              type="radio"
              name={`q-${questionId}`}
              value={opt.id}
              checked={isSelected}
              disabled={disabled}
              onChange={() => onChange({ option_id: opt.id })}
              className="sr-only"
            />
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold ${
                isSelected
                  ? 'btn-accent border-transparent'
                  : 'border-white/20 bg-[#141722] text-zinc-400'
              }`}
            >
              {letter}
            </span>
            <span className="text-sm text-zinc-100">{opt.label}</span>
          </label>
        );
      })}
    </div>
  );
}
