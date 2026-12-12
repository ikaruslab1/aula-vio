'use client';

import type { ComponentType } from 'react';
import {
  ArrowUpDown,
  CheckSquare,
  CircleDot,
  Crosshair,
  FolderKanban,
  GitCompareArrows,
  TextCursorInput,
  ToggleLeft,
  Type,
} from 'lucide-react';
import {
  QUESTION_TYPE_META,
  QUIZ_QUESTION_TYPES,
  type QuizQuestionType,
} from '@/types/quiz-types';

const TYPE_ICONS: Record<
  QuizQuestionType,
  ComponentType<{ className?: string }>
> = {
  single_choice: CircleDot,
  true_false: ToggleLeft,
  multi_select: CheckSquare,
  short_answer: Type,
  matching: GitCompareArrows,
  fill_blanks: TextCursorInput,
  ordering: ArrowUpDown,
  categorize: FolderKanban,
  hotspot: Crosshair,
};

export function QuestionTypeBadge({
  type,
  compact = false,
}: {
  type: QuizQuestionType;
  compact?: boolean;
}) {
  const Icon = TYPE_ICONS[type] ?? CircleDot;
  const meta = QUESTION_TYPE_META[type];
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-zinc-200">
      <Icon className="h-3 w-3 shrink-0 text-zinc-400" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

interface QuestionTypeSelectorProps {
  value: QuizQuestionType;
  onChange: (nextType: QuizQuestionType) => void;
}

export function QuestionTypeSelector({
  value,
  onChange,
}: QuestionTypeSelectorProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-400">
          Tipo de pregunta
        </span>
        {QUESTION_TYPE_META[value].supportsPartialCredit && (
          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            Puntaje parcial automático
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {QUIZ_QUESTION_TYPES.map((type) => {
          const Icon = TYPE_ICONS[type];
          const meta = QUESTION_TYPE_META[type];
          const active = value === type;
          return (
            <button
              key={type}
              type="button"
              onClick={() => onChange(type)}
              title={meta.description}
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition ${
                active
                  ? 'badge-accent border-transparent font-semibold'
                  : 'border-white/8 bg-[#121622] text-zinc-300 hover:border-white/20 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{meta.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
