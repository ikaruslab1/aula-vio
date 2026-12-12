'use client';

import type {
  CategorizeAnswer,
  CategorizePublicConfig,
  FillBlanksAnswer,
  FillBlanksPublicConfig,
  HotspotAnswer,
  HotspotPublicConfig,
  MatchingAnswer,
  MatchingPublicConfig,
  MultiSelectAnswer,
  MultiSelectPublicConfig,
  OrderingAnswer,
  OrderingPublicConfig,
  QuizQuestionPublic,
  ShortAnswerAnswer,
  ShortAnswerPublicConfig,
  SingleChoiceAnswer,
  StudentQuestionAnswer,
  TrueFalseAnswer,
} from '@/types/database';
import { CategorizePlayer } from './CategorizePlayer';
import { FillBlanksPlayer } from './FillBlanksPlayer';
import { HotspotPlayer } from './HotspotPlayer';
import { MatchingPlayer } from './MatchingPlayer';
import { MultiSelectPlayer } from './MultiSelectPlayer';
import { OrderingPlayer } from './OrderingPlayer';
import { ShortAnswerPlayer } from './ShortAnswerPlayer';
import { SingleChoicePlayer } from './SingleChoicePlayer';
import { TrueFalsePlayer } from './TrueFalsePlayer';

/**
 * Determina si una pregunta se considera respondida para el contador `X / N respondidas`.
 * Para `ordering`, exige que el estudiante haya movido al menos un elemento (`orderingTouched`).
 */
export function isQuestionAnswered(
  question: QuizQuestionPublic,
  answer: StudentQuestionAnswer | undefined,
  orderingTouched: boolean
): boolean {
  if (!answer) return false;
  switch (question.question_type) {
    case 'single_choice':
      return Boolean((answer as SingleChoiceAnswer).option_id);
    case 'true_false':
      return typeof (answer as TrueFalseAnswer).value === 'boolean';
    case 'multi_select':
      return ((answer as MultiSelectAnswer).option_ids?.length ?? 0) > 0;
    case 'short_answer':
      return ((answer as ShortAnswerAnswer).value ?? '').trim().length > 0;
    case 'matching':
      return Object.keys((answer as MatchingAnswer).matches ?? {}).length > 0;
    case 'fill_blanks':
      return (
        Object.keys((answer as FillBlanksAnswer).placements ?? {}).length > 0
      );
    case 'ordering':
      return (
        orderingTouched &&
        ((answer as OrderingAnswer).ordered_ids?.length ?? 0) > 0
      );
    case 'categorize':
      return (
        Object.keys((answer as CategorizeAnswer).assignments ?? {}).length > 0
      );
    case 'hotspot': {
      const hs = answer as HotspotAnswer;
      return Number.isFinite(hs.x) && Number.isFinite(hs.y);
    }
  }
}

interface QuestionPlayerProps {
  question: QuizQuestionPublic;
  studentId: string;
  answer: StudentQuestionAnswer | undefined;
  orderingTouched: boolean;
  onOrderingTouched: () => void;
  onChange: (next: StudentQuestionAnswer) => void;
  disabled?: boolean;
}

export function QuestionPlayer({
  question,
  studentId,
  answer,
  orderingTouched,
  onOrderingTouched,
  onChange,
  disabled,
}: QuestionPlayerProps) {
  switch (question.question_type) {
    case 'single_choice':
      return (
        <SingleChoicePlayer
          questionId={question.id}
          options={question.options}
          value={answer as SingleChoiceAnswer | undefined}
          onChange={onChange}
          disabled={disabled}
        />
      );

    case 'true_false':
      return (
        <TrueFalsePlayer
          value={answer as TrueFalseAnswer | undefined}
          onChange={onChange}
          disabled={disabled}
        />
      );

    case 'multi_select':
      return (
        <MultiSelectPlayer
          config={question.public_config as MultiSelectPublicConfig}
          value={answer as MultiSelectAnswer | undefined}
          onChange={onChange}
          disabled={disabled}
        />
      );

    case 'short_answer':
      return (
        <ShortAnswerPlayer
          config={question.public_config as ShortAnswerPublicConfig}
          value={answer as ShortAnswerAnswer | undefined}
          onChange={onChange}
          disabled={disabled}
        />
      );

    case 'matching':
      return (
        <MatchingPlayer
          questionId={question.id}
          studentId={studentId}
          config={question.public_config as MatchingPublicConfig}
          value={answer as MatchingAnswer | undefined}
          onChange={onChange}
          disabled={disabled}
        />
      );

    case 'fill_blanks':
      return (
        <FillBlanksPlayer
          questionId={question.id}
          studentId={studentId}
          config={question.public_config as FillBlanksPublicConfig}
          value={answer as FillBlanksAnswer | undefined}
          onChange={onChange}
          disabled={disabled}
        />
      );

    case 'ordering':
      return (
        <OrderingPlayer
          config={question.public_config as OrderingPublicConfig}
          value={answer as OrderingAnswer | undefined}
          touched={orderingTouched}
          onTouched={onOrderingTouched}
          onChange={onChange}
          disabled={disabled}
        />
      );

    case 'categorize':
      return (
        <CategorizePlayer
          questionId={question.id}
          studentId={studentId}
          config={question.public_config as CategorizePublicConfig}
          value={answer as CategorizeAnswer | undefined}
          onChange={onChange}
          disabled={disabled}
        />
      );

    case 'hotspot':
      return (
        <HotspotPlayer
          config={question.public_config as HotspotPublicConfig}
          value={answer as HotspotAnswer | undefined}
          onChange={onChange}
          disabled={disabled}
        />
      );
  }
}
