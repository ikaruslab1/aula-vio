import type {
  QuizFull,
  QuizPublic,
  QuizQuestionPublic,
  QuizQuestionWithAnswers,
} from '../../types/database.ts';
import type {
  CategorizeConfig,
  FillBlanksConfig,
  HotspotConfig,
  MatchingConfig,
  MultiSelectConfig,
  OrderingConfig,
  QuizQuestionPublicConfig,
  QuizQuestionType,
  ShortAnswerConfig,
} from '../../types/quiz-types.ts';
import { seededDerangement, seededShuffle } from './shuffle.ts';

function buildPublicConfig(
  question: QuizQuestionWithAnswers,
  type: QuizQuestionType,
  seed: string
): QuizQuestionPublicConfig {
  const cfg = (question.config ?? {}) as Record<string, unknown>;

  switch (type) {
    case 'single_choice':
      return {};

    case 'true_false':
      return {};

    case 'multi_select': {
      const ms = cfg as unknown as MultiSelectConfig;
      return {
        options: (ms.options ?? []).map((opt) => ({
          id: opt.id,
          label: opt.label,
        })),
      };
    }

    case 'short_answer': {
      const sa = cfg as unknown as ShortAnswerConfig;
      return {
        mode: sa.mode === 'number' ? 'number' : 'text',
      };
    }

    case 'matching': {
      const m = cfg as unknown as MatchingConfig;
      const pairs = m.pairs ?? [];
      const leftItems = pairs.map((p) => ({ id: p.left_id, label: p.left }));
      const rightRaw = pairs.map((p) => ({ id: p.right_id, label: p.right }));
      // Usar barajado uniforme (no Sattolo) para no filtrar restricciones negativas en DevTools;
      // para N >= 3, re-barajar solo si coincide exactamente con el orden original.
      let rightItems = seededShuffle(rightRaw, `${seed}:matching-right:0`);
      if (rightRaw.length >= 3) {
        let attempt = 1;
        while (
          attempt <= 6 &&
          rightItems.every((item, idx) => item.id === rightRaw[idx].id)
        ) {
          rightItems = seededShuffle(
            rightRaw,
            `${seed}:matching-right:${attempt}`
          );
          attempt += 1;
        }
      }
      return {
        left_items: leftItems,
        right_items: rightItems,
      };
    }

    case 'fill_blanks': {
      const fb = cfg as unknown as FillBlanksConfig;
      const wordBankRaw = (fb.word_bank ?? []).map((w) => ({
        id: w.id,
        label: w.label,
      }));
      return {
        template: fb.template ?? '',
        slot_ids: (fb.blanks ?? []).map((b) => b.slot_id),
        word_bank: seededShuffle(wordBankRaw, `${seed}:blanks-bank`),
      };
    }

    case 'ordering': {
      const ord = cfg as unknown as OrderingConfig;
      const items = (ord.items ?? []).map((it) => ({
        id: it.id,
        label: it.label,
      }));
      return {
        items:
          items.length >= 2
            ? seededDerangement(items, `${seed}:ordering`)
            : items,
      };
    }

    case 'categorize': {
      const cat = cfg as unknown as CategorizeConfig;
      const items = (cat.items ?? []).map((it) => ({
        id: it.id,
        label: it.label,
      }));
      return {
        categories: (cat.categories ?? []).map((c) => ({
          id: c.id,
          label: c.label,
        })),
        items: seededShuffle(items, `${seed}:categorize`),
      };
    }

    case 'hotspot': {
      const hs = cfg as unknown as HotspotConfig;
      return {
        image_url: hs.image_url ?? '',
      };
    }
  }
}

/**
 * Sanitiza una pregunta individual para enviarla al navegador del estudiante sin ninguna respuesta correcta.
 */
export function toPublicQuestion(
  question: QuizQuestionWithAnswers,
  seed: string
): QuizQuestionPublic {
  const questionType: QuizQuestionType = question.question_type ?? 'single_choice';

  return {
    id: question.id,
    quiz_id: question.quiz_id,
    prompt: question.prompt,
    question_type: questionType,
    public_config: buildPublicConfig(question, questionType, seed),
    sort_order: question.sort_order,
    options:
      questionType === 'single_choice'
        ? question.options.map((opt) => ({
            id: opt.id,
            question_id: opt.question_id,
            label: opt.label,
            sort_order: opt.sort_order,
          }))
        : [],
  };
}

/**
 * Elimina todas las respuestas correctas de un quiz para enviarlo de forma segura a los estudiantes.
 */
export function toPublicQuiz(quiz: QuizFull, seed?: string): QuizPublic {
  const baseSeed = seed && seed.length > 0 ? seed : quiz.id;

  return {
    id: quiz.id,
    session_id: quiz.session_id,
    after_slide_index: quiz.after_slide_index,
    title: quiz.title,
    time_limit_seconds: quiz.time_limit_seconds,
    sort_order: quiz.sort_order,
    was_triggered: quiz.was_triggered,
    created_at: quiz.created_at,
    questions: quiz.questions.map((q) =>
      toPublicQuestion(q, `${baseSeed}:${q.id}`)
    ),
  };
}
