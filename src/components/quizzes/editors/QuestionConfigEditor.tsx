'use client';

import {
  formatFillBlanksForEditor,
  parseFillBlanksEditorText,
} from '@/lib/quiz-engine/validate';
import type {
  CategorizeConfig,
  FillBlanksConfig,
  HotspotConfig,
  MatchingConfig,
  MultiSelectConfig,
  OrderingConfig,
  QuizQuestionType,
  QuizQuestionWithAnswers,
  ShortAnswerConfig,
  TrueFalseConfig,
} from '@/types/database';
import {
  CategorizeEditor,
  type CategorizeDraftState,
} from './CategorizeEditor';
import {
  FillBlanksEditor,
  type FillBlanksDraftState,
} from './FillBlanksEditor';
import { HotspotEditor, type HotspotDraftState } from './HotspotEditor';
import { MatchingEditor, type MatchingDraftPair } from './MatchingEditor';
import {
  MultiSelectEditor,
  type MultiSelectDraftOption,
} from './MultiSelectEditor';
import { OrderingEditor, type OrderingDraftItem } from './OrderingEditor';
import {
  ShortAnswerEditor,
  type ShortAnswerDraftState,
} from './ShortAnswerEditor';
import {
  SingleChoiceEditor,
  type SingleChoiceDraftOption,
} from './SingleChoiceEditor';
import { TrueFalseEditor } from './TrueFalseEditor';

export interface DraftQuestion {
  uid: string;
  question_type: QuizQuestionType;
  prompt: string;
  singleChoiceOptions: SingleChoiceDraftOption[];
  trueFalseCorrect: boolean;
  multiSelectOptions: MultiSelectDraftOption[];
  shortAnswer: ShortAnswerDraftState;
  matchingPairs: MatchingDraftPair[];
  fillBlanks: FillBlanksDraftState;
  orderingItems: OrderingDraftItem[];
  categorize: CategorizeDraftState;
  hotspot: HotspotDraftState;
}

function makeUid(prefix = 'u'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyDraftQuestion(
  type: QuizQuestionType = 'single_choice',
  prompt = ''
): DraftQuestion {
  const catA = makeUid('cat');
  const catB = makeUid('cat');
  return {
    uid: makeUid('q'),
    question_type: type,
    prompt,
    singleChoiceOptions: [
      { uid: makeUid('o'), label: '', is_correct: true },
      { uid: makeUid('o'), label: '', is_correct: false },
      { uid: makeUid('o'), label: '', is_correct: false },
      { uid: makeUid('o'), label: '', is_correct: false },
    ],
    trueFalseCorrect: true,
    multiSelectOptions: [
      { uid: makeUid('m'), label: '', is_correct: true },
      { uid: makeUid('m'), label: '', is_correct: true },
      { uid: makeUid('m'), label: '', is_correct: false },
      { uid: makeUid('m'), label: '', is_correct: false },
    ],
    shortAnswer: {
      mode: 'text',
      accepted_answers: [''],
      case_sensitive: false,
      ignore_accents: true,
      expected_number: '',
      tolerance: '0',
    },
    matchingPairs: [
      { uid: makeUid('p'), left: '', right: '' },
      { uid: makeUid('p'), left: '', right: '' },
      { uid: makeUid('p'), left: '', right: '' },
    ],
    fillBlanks: {
      editorText: '',
      distractors: [],
    },
    orderingItems: [
      { uid: makeUid('s'), label: '' },
      { uid: makeUid('s'), label: '' },
      { uid: makeUid('s'), label: '' },
      { uid: makeUid('s'), label: '' },
    ],
    categorize: {
      categories: [
        { id: catA, label: '' },
        { id: catB, label: '' },
      ],
      items: [
        { uid: makeUid('ci'), label: '', category_id: catA },
        { uid: makeUid('ci'), label: '', category_id: catB },
        { uid: makeUid('ci'), label: '', category_id: catA },
        { uid: makeUid('ci'), label: '', category_id: catB },
      ],
    },
    hotspot: {
      image_url: '',
      zone: { shape: 'rect', x: 0.35, y: 0.35, width: 0.3, height: 0.3 },
    },
  };
}

export function hasDraftQuestionContent(draft: DraftQuestion): boolean {
  switch (draft.question_type) {
    case 'single_choice':
      return draft.singleChoiceOptions.some((o) => o.label.trim().length > 0);
    case 'true_false':
      return false;
    case 'multi_select':
      return draft.multiSelectOptions.some((o) => o.label.trim().length > 0);
    case 'short_answer':
      return draft.shortAnswer.mode === 'text'
        ? draft.shortAnswer.accepted_answers.some((a) => a.trim().length > 0)
        : draft.shortAnswer.expected_number.trim().length > 0;
    case 'matching':
      return draft.matchingPairs.some(
        (p) => p.left.trim().length > 0 || p.right.trim().length > 0
      );
    case 'fill_blanks':
      return (
        draft.fillBlanks.editorText.trim().length > 0 ||
        draft.fillBlanks.distractors.length > 0
      );
    case 'ordering':
      return draft.orderingItems.some((it) => it.label.trim().length > 0);
    case 'categorize':
      return (
        draft.categorize.categories.some((c) => c.label.trim().length > 0) ||
        draft.categorize.items.some((it) => it.label.trim().length > 0)
      );
    case 'hotspot':
      return draft.hotspot.image_url.trim().length > 0;
  }
}

export function draftQuestionFromFull(
  q: QuizQuestionWithAnswers
): DraftQuestion {
  const type = q.question_type ?? 'single_choice';
  const base = createEmptyDraftQuestion(type, q.prompt);
  base.uid = q.id;
  const cfg = (q.config ?? {}) as Record<string, unknown>;

  switch (type) {
    case 'single_choice':
      base.singleChoiceOptions =
        q.options.length >= 2
          ? q.options.map((opt) => ({
              uid: opt.id,
              label: opt.label,
              is_correct: opt.is_correct,
            }))
          : base.singleChoiceOptions;
      break;

    case 'true_false': {
      const tf = cfg as unknown as TrueFalseConfig;
      base.trueFalseCorrect =
        typeof tf.correct_value === 'boolean' ? tf.correct_value : true;
      break;
    }

    case 'multi_select': {
      const ms = cfg as unknown as MultiSelectConfig;
      if (Array.isArray(ms.options) && ms.options.length >= 2) {
        base.multiSelectOptions = ms.options.map((o) => ({
          uid: o.id,
          id: o.id,
          label: o.label,
          is_correct: o.is_correct,
        }));
      }
      break;
    }

    case 'short_answer': {
      const sa = cfg as unknown as ShortAnswerConfig;
      if (sa.mode === 'number') {
        base.shortAnswer = {
          mode: 'number',
          accepted_answers: [''],
          case_sensitive: false,
          ignore_accents: true,
          expected_number: String(sa.expected_number ?? ''),
          tolerance: String(sa.tolerance ?? 0),
        };
      } else {
        base.shortAnswer = {
          mode: 'text',
          accepted_answers:
            Array.isArray(sa.accepted_answers) && sa.accepted_answers.length > 0
              ? sa.accepted_answers
              : [''],
          case_sensitive: Boolean(sa.case_sensitive),
          ignore_accents: sa.ignore_accents !== false,
          expected_number: '',
          tolerance: '0',
        };
      }
      break;
    }

    case 'matching': {
      const m = cfg as unknown as MatchingConfig;
      if (Array.isArray(m.pairs) && m.pairs.length >= 2) {
        base.matchingPairs = m.pairs.map((p) => ({
          uid: p.id,
          id: p.id,
          left_id: p.left_id,
          right_id: p.right_id,
          left: p.left,
          right: p.right,
        }));
      }
      break;
    }

    case 'fill_blanks': {
      const fb = cfg as unknown as FillBlanksConfig;
      if (fb.template && Array.isArray(fb.blanks)) {
        base.fillBlanks = formatFillBlanksForEditor(fb);
      }
      break;
    }

    case 'ordering': {
      const ord = cfg as unknown as OrderingConfig;
      if (Array.isArray(ord.items) && ord.items.length >= 2) {
        base.orderingItems = ord.items.map((it) => ({
          uid: it.id,
          id: it.id,
          label: it.label,
        }));
      }
      break;
    }

    case 'categorize': {
      const cat = cfg as unknown as CategorizeConfig;
      if (Array.isArray(cat.categories) && cat.categories.length >= 2) {
        base.categorize = {
          categories: cat.categories.map((c) => ({ id: c.id, label: c.label })),
          items: (cat.items ?? []).map((it) => ({
            uid: it.id,
            id: it.id,
            label: it.label,
            category_id: it.category_id,
          })),
        };
      }
      break;
    }

    case 'hotspot': {
      const hs = cfg as unknown as HotspotConfig;
      if (hs.image_url && hs.zone) {
        base.hotspot = {
          image_url: hs.image_url,
          zone: hs.zone,
        };
      }
      break;
    }
  }

  return base;
}

export function serializeDraftQuestion(
  draft: DraftQuestion
): Record<string, unknown> {
  switch (draft.question_type) {
    case 'single_choice':
      return {
        prompt: draft.prompt,
        question_type: 'single_choice',
        config: {},
        options: draft.singleChoiceOptions.map((o) => ({
          label: o.label,
          is_correct: o.is_correct,
        })),
      };

    case 'true_false':
      return {
        prompt: draft.prompt,
        question_type: 'true_false',
        config: { correct_value: draft.trueFalseCorrect },
      };

    case 'multi_select':
      return {
        prompt: draft.prompt,
        question_type: 'multi_select',
        config: {
          options: draft.multiSelectOptions.map((o) => ({
            id: o.id,
            label: o.label,
            is_correct: o.is_correct,
          })),
        },
      };

    case 'short_answer':
      return {
        prompt: draft.prompt,
        question_type: 'short_answer',
        config:
          draft.shortAnswer.mode === 'number'
            ? {
                mode: 'number',
                expected_number: Number(draft.shortAnswer.expected_number),
                tolerance:
                  draft.shortAnswer.tolerance.trim() === ''
                    ? 0
                    : Number(draft.shortAnswer.tolerance),
              }
            : {
                mode: 'text',
                accepted_answers: draft.shortAnswer.accepted_answers,
                case_sensitive: draft.shortAnswer.case_sensitive,
                ignore_accents: draft.shortAnswer.ignore_accents,
              },
      };

    case 'matching':
      return {
        prompt: draft.prompt,
        question_type: 'matching',
        config: {
          pairs: draft.matchingPairs.map((p) => ({
            id: p.id,
            left_id: p.left_id,
            left: p.left,
            right_id: p.right_id,
            right: p.right,
          })),
        },
      };

    case 'fill_blanks':
      return {
        prompt: draft.prompt,
        question_type: 'fill_blanks',
        config: parseFillBlanksEditorText(
          draft.fillBlanks.editorText,
          draft.fillBlanks.distractors
        ),
      };

    case 'ordering':
      return {
        prompt: draft.prompt,
        question_type: 'ordering',
        config: {
          items: draft.orderingItems.map((it) => ({
            id: it.id,
            label: it.label,
          })),
        },
      };

    case 'categorize':
      return {
        prompt: draft.prompt,
        question_type: 'categorize',
        config: {
          categories: draft.categorize.categories.map((c) => ({
            id: c.id,
            label: c.label,
          })),
          items: draft.categorize.items.map((it) => ({
            id: it.id,
            label: it.label,
            category_id: it.category_id,
          })),
        },
      };

    case 'hotspot':
      return {
        prompt: draft.prompt,
        question_type: 'hotspot',
        config: {
          image_url: draft.hotspot.image_url,
          zone: draft.hotspot.zone,
        },
      };
  }
}

interface QuestionConfigEditorProps {
  question: DraftQuestion;
  onChange: (next: DraftQuestion) => void;
}

export function QuestionConfigEditor({
  question,
  onChange,
}: QuestionConfigEditorProps) {
  switch (question.question_type) {
    case 'single_choice':
      return (
        <SingleChoiceEditor
          options={question.singleChoiceOptions}
          onChange={(singleChoiceOptions) =>
            onChange({ ...question, singleChoiceOptions })
          }
        />
      );

    case 'true_false':
      return (
        <TrueFalseEditor
          correctValue={question.trueFalseCorrect}
          onChange={(trueFalseCorrect) =>
            onChange({ ...question, trueFalseCorrect })
          }
        />
      );

    case 'multi_select':
      return (
        <MultiSelectEditor
          options={question.multiSelectOptions}
          onChange={(multiSelectOptions) =>
            onChange({ ...question, multiSelectOptions })
          }
        />
      );

    case 'short_answer':
      return (
        <ShortAnswerEditor
          value={question.shortAnswer}
          onChange={(shortAnswer) => onChange({ ...question, shortAnswer })}
        />
      );

    case 'matching':
      return (
        <MatchingEditor
          pairs={question.matchingPairs}
          onChange={(matchingPairs) => onChange({ ...question, matchingPairs })}
        />
      );

    case 'fill_blanks':
      return (
        <FillBlanksEditor
          value={question.fillBlanks}
          onChange={(fillBlanks) => onChange({ ...question, fillBlanks })}
        />
      );

    case 'ordering':
      return (
        <OrderingEditor
          items={question.orderingItems}
          onChange={(orderingItems) => onChange({ ...question, orderingItems })}
        />
      );

    case 'categorize':
      return (
        <CategorizeEditor
          value={question.categorize}
          onChange={(categorize) => onChange({ ...question, categorize })}
        />
      );

    case 'hotspot':
      return (
        <HotspotEditor
          value={question.hotspot}
          onChange={(hotspot) => onChange({ ...question, hotspot })}
        />
      );
  }
}
