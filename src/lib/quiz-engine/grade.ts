import type {
  PersonalQuestionReview,
  QuizFull,
  QuizQuestionWithAnswers,
} from '../../types/database.ts';
import type {
  CategorizeConfig,
  FillBlanksConfig,
  HotspotConfig,
  HotspotZone,
  MatchingConfig,
  MultiSelectConfig,
  OrderingConfig,
  QuestionReviewDetail,
  QuizQuestionType,
  ShortAnswerConfig,
  StoredQuizAnswers,
  StudentQuestionAnswer,
  TrueFalseConfig,
} from '../../types/quiz-types.ts';
import {
  normalizeTextAnswer,
  parseNumericAnswerEsMx,
} from './shuffle.ts';

function roundScore4(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.min(1, Math.max(0, raw));
  return Math.round(clamped * 10000) / 10000;
}

function asRecord(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

function extractSingleChoiceOptionId(rawAnswer: unknown): string | null {
  if (typeof rawAnswer === 'string' && rawAnswer.trim()) {
    return rawAnswer.trim();
  }
  const rec = asRecord(rawAnswer);
  if (rec && typeof rec.option_id === 'string' && rec.option_id.trim()) {
    return rec.option_id.trim();
  }
  return null;
}

function isPointInsideZone(x: number, y: number, zone: HotspotZone): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
    return false;
  }
  if (zone.shape === 'rect') {
    return (
      x >= zone.x &&
      x <= zone.x + zone.width &&
      y >= zone.y &&
      y <= zone.y + zone.height
    );
  }
  if (zone.rx <= 0 || zone.ry <= 0) return false;
  const dx = (x - zone.cx) / zone.rx;
  const dy = (y - zone.cy) / zone.ry;
  return dx * dx + dy * dy <= 1;
}

function extractStrictHotspotPoint(
  rawAnswer: unknown
): { x: number; y: number } | null {
  const rec = asRecord(rawAnswer);
  if (!rec) return null;
  if (typeof rec.x !== 'number' || typeof rec.y !== 'number') {
    return null;
  }
  const { x, y } = rec;
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
    return null;
  }
  return {
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
  };
}

export function sanitizeAnswerForQuestion(
  question: QuizQuestionWithAnswers,
  rawAnswer: unknown
): StudentQuestionAnswer | null {
  const type: QuizQuestionType = question.question_type ?? 'single_choice';

  switch (type) {
    case 'single_choice': {
      const optId = extractSingleChoiceOptionId(rawAnswer);
      if (!optId) return null;
      return question.options.some((o) => o.id === optId)
        ? { option_id: optId }
        : null;
    }

    case 'true_false': {
      const rec = asRecord(rawAnswer);
      if (rec && typeof rec.value === 'boolean') {
        return { value: rec.value };
      }
      return null;
    }

    case 'multi_select': {
      const rec = asRecord(rawAnswer);
      if (!rec || !Array.isArray(rec.option_ids)) return null;
      const cfg = (question.config ?? {}) as MultiSelectConfig;
      const validIds = new Set((cfg.options ?? []).map((o) => o.id));
      const unique: string[] = [];
      const seen = new Set<string>();
      for (const item of rec.option_ids) {
        if (typeof item === 'string' && validIds.has(item) && !seen.has(item)) {
          seen.add(item);
          unique.push(item);
        }
      }
      return unique.length > 0 ? { option_ids: unique } : null;
    }

    case 'short_answer': {
      const rec = asRecord(rawAnswer);
      if (rec && typeof rec.value === 'string') {
        const trimmed = rec.value.trim();
        return trimmed.length > 0 ? { value: trimmed.slice(0, 300) } : null;
      }
      return null;
    }

    case 'matching': {
      const rec = asRecord(rawAnswer);
      const rawMatches = rec ? asRecord(rec.matches) : null;
      if (!rawMatches) return null;
      const cfg = (question.config ?? {}) as MatchingConfig;
      const validLeftIds = new Set((cfg.pairs ?? []).map((p) => p.left_id));
      const validRightIds = new Set((cfg.pairs ?? []).map((p) => p.right_id));
      const matches: Record<string, string> = {};
      for (const [lId, rId] of Object.entries(rawMatches)) {
        if (
          validLeftIds.has(lId) &&
          typeof rId === 'string' &&
          validRightIds.has(rId)
        ) {
          matches[lId] = rId;
        }
      }
      return Object.keys(matches).length > 0 ? { matches } : null;
    }

    case 'fill_blanks': {
      const rec = asRecord(rawAnswer);
      const rawPlacements = rec ? asRecord(rec.placements) : null;
      if (!rawPlacements) return null;
      const cfg = (question.config ?? {}) as FillBlanksConfig;
      const validSlots = new Set((cfg.blanks ?? []).map((b) => b.slot_id));
      const validWords = new Set((cfg.word_bank ?? []).map((w) => w.id));
      const placements: Record<string, string> = {};
      for (const [slotId, wordId] of Object.entries(rawPlacements)) {
        if (
          validSlots.has(slotId) &&
          typeof wordId === 'string' &&
          validWords.has(wordId)
        ) {
          placements[slotId] = wordId;
        }
      }
      return Object.keys(placements).length > 0 ? { placements } : null;
    }

    case 'ordering': {
      const rec = asRecord(rawAnswer);
      if (!rec || !Array.isArray(rec.ordered_ids)) return null;
      const cfg = (question.config ?? {}) as OrderingConfig;
      const items = cfg.items ?? [];
      const validIds = new Set(items.map((it) => it.id));
      const seen = new Set<string>();
      // Preservar posiciones originales sin compactar (los inválidos/duplicados quedan como '' para no desplazar índices)
      const ordered: string[] = [];
      let validCount = 0;
      for (let i = 0; i < items.length && i < rec.ordered_ids.length; i++) {
        const id = rec.ordered_ids[i];
        if (typeof id === 'string' && validIds.has(id) && !seen.has(id)) {
          seen.add(id);
          ordered.push(id);
          validCount += 1;
        } else {
          ordered.push('');
        }
      }
      return validCount > 0 ? { ordered_ids: ordered } : null;
    }

    case 'categorize': {
      const rec = asRecord(rawAnswer);
      const rawAssignments = rec ? asRecord(rec.assignments) : null;
      if (!rawAssignments) return null;
      const cfg = (question.config ?? {}) as CategorizeConfig;
      const validItems = new Set((cfg.items ?? []).map((it) => it.id));
      const validCats = new Set((cfg.categories ?? []).map((c) => c.id));
      const assignments: Record<string, string> = {};
      for (const [itemId, catId] of Object.entries(rawAssignments)) {
        if (
          validItems.has(itemId) &&
          typeof catId === 'string' &&
          validCats.has(catId)
        ) {
          assignments[itemId] = catId;
        }
      }
      return Object.keys(assignments).length > 0 ? { assignments } : null;
    }

    case 'hotspot': {
      return extractStrictHotspotPoint(rawAnswer);
    }
  }
}

/**
 * Califica una pregunta individual retornando `score` en `[0, 1]` y `is_correct` (`true` si 100%).
 */
export function gradeQuestion(
  question: QuizQuestionWithAnswers,
  rawAnswer: unknown
): { score: number; is_correct: boolean } {
  const type: QuizQuestionType = question.question_type ?? 'single_choice';

  switch (type) {
    case 'single_choice': {
      const selectedId = extractSingleChoiceOptionId(rawAnswer);
      const correctOption = question.options.find((opt) => opt.is_correct);
      const ok = Boolean(correctOption && selectedId && selectedId === correctOption.id);
      return { score: ok ? 1 : 0, is_correct: ok };
    }

    case 'true_false': {
      const cfg = (question.config ?? {}) as TrueFalseConfig;
      const rec = asRecord(rawAnswer);
      const ok =
        typeof cfg.correct_value === 'boolean' &&
        rec !== null &&
        typeof rec.value === 'boolean' &&
        rec.value === cfg.correct_value;
      return { score: ok ? 1 : 0, is_correct: ok };
    }

    case 'multi_select': {
      const cfg = (question.config ?? {}) as MultiSelectConfig;
      const options = cfg.options ?? [];
      const correctSet = new Set(
        options.filter((o) => o.is_correct).map((o) => o.id)
      );
      const validSet = new Set(options.map((o) => o.id));
      if (correctSet.size === 0) return { score: 0, is_correct: false };

      const rec = asRecord(rawAnswer);
      if (!rec || !Array.isArray(rec.option_ids)) {
        return { score: 0, is_correct: false };
      }

      const selected = new Set<string>();
      for (const id of rec.option_ids) {
        if (typeof id === 'string' && validSet.has(id)) {
          selected.add(id);
        }
      }

      let hits = 0;
      let wrong = 0;
      for (const id of selected) {
        if (correctSet.has(id)) hits += 1;
        else wrong += 1;
      }

      const score = roundScore4((hits - wrong) / correctSet.size);
      const isCorrect = hits === correctSet.size && wrong === 0;
      return { score, is_correct: isCorrect };
    }

    case 'short_answer': {
      const cfg = (question.config ?? {}) as ShortAnswerConfig;
      const rec = asRecord(rawAnswer);
      const rawVal = rec && typeof rec.value === 'string' ? rec.value : '';
      if (!rawVal.trim()) return { score: 0, is_correct: false };

      if (cfg.mode === 'number') {
        const parsed = parseNumericAnswerEsMx(rawVal);
        if (parsed === null || !Number.isFinite(cfg.expected_number)) {
          return { score: 0, is_correct: false };
        }
        const tol = Math.max(0, Number(cfg.tolerance) || 0);
        const ok = Math.abs(parsed - cfg.expected_number) <= tol + 1e-9;
        return { score: ok ? 1 : 0, is_correct: ok };
      }

      const opts = {
        caseSensitive: Boolean(cfg.case_sensitive),
        ignoreAccents: cfg.ignore_accents !== false,
      };
      const normalizedStudent = normalizeTextAnswer(rawVal, opts);
      const ok = (cfg.accepted_answers ?? []).some(
        (acc) => normalizeTextAnswer(acc, opts) === normalizedStudent
      );
      return { score: ok ? 1 : 0, is_correct: ok };
    }

    case 'matching': {
      const cfg = (question.config ?? {}) as MatchingConfig;
      const pairs = cfg.pairs ?? [];
      if (pairs.length === 0) return { score: 0, is_correct: false };

      const rec = asRecord(rawAnswer);
      const matches = rec ? asRecord(rec.matches) : null;
      if (!matches) return { score: 0, is_correct: false };

      // Cada right_id solo puede acreditarse una vez (anti-trampa 1-a-1)
      const consumedRights = new Set<string>();
      let correctPairs = 0;

      for (const pair of pairs) {
        const chosenRight = matches[pair.left_id];
        if (
          typeof chosenRight === 'string' &&
          chosenRight === pair.right_id &&
          !consumedRights.has(chosenRight)
        ) {
          consumedRights.add(chosenRight);
          correctPairs += 1;
        }
      }

      const score = roundScore4(correctPairs / pairs.length);
      return { score, is_correct: correctPairs === pairs.length };
    }

    case 'fill_blanks': {
      const cfg = (question.config ?? {}) as FillBlanksConfig;
      const blanks = cfg.blanks ?? [];
      const wordBank = cfg.word_bank ?? [];
      if (blanks.length === 0) return { score: 0, is_correct: false };

      const rec = asRecord(rawAnswer);
      const placements = rec ? asRecord(rec.placements) : null;
      if (!placements) return { score: 0, is_correct: false };

      const wordMap = new Map(wordBank.map((w) => [w.id, w.label]));
      const consumedWordIds = new Set<string>();
      let correctBlanks = 0;

      for (const blank of blanks) {
        const wordId = placements[blank.slot_id];
        if (
          typeof wordId === 'string' &&
          !consumedWordIds.has(wordId) &&
          wordMap.has(wordId)
        ) {
          consumedWordIds.add(wordId);
          if (wordMap.get(wordId) === blank.answer) {
            correctBlanks += 1;
          }
        }
      }

      const score = roundScore4(correctBlanks / blanks.length);
      return { score, is_correct: correctBlanks === blanks.length };
    }

    case 'ordering': {
      const cfg = (question.config ?? {}) as OrderingConfig;
      const items = cfg.items ?? [];
      if (items.length === 0) return { score: 0, is_correct: false };

      const rec = asRecord(rawAnswer);
      if (!rec || !Array.isArray(rec.ordered_ids)) {
        return { score: 0, is_correct: false };
      }

      const validIds = new Set(items.map((it) => it.id));
      const seen = new Set<string>();
      let correctPositions = 0;

      for (let i = 0; i < items.length && i < rec.ordered_ids.length; i++) {
        const submittedId = rec.ordered_ids[i];
        if (
          typeof submittedId === 'string' &&
          validIds.has(submittedId) &&
          !seen.has(submittedId)
        ) {
          seen.add(submittedId);
          if (submittedId === items[i].id) {
            correctPositions += 1;
          }
        }
      }

      const score = roundScore4(correctPositions / items.length);
      return { score, is_correct: correctPositions === items.length };
    }

    case 'categorize': {
      const cfg = (question.config ?? {}) as CategorizeConfig;
      const items = cfg.items ?? [];
      if (items.length === 0) return { score: 0, is_correct: false };

      const rec = asRecord(rawAnswer);
      const assignments = rec ? asRecord(rec.assignments) : null;
      if (!assignments) return { score: 0, is_correct: false };

      let correctItems = 0;
      for (const item of items) {
        if (assignments[item.id] === item.category_id) {
          correctItems += 1;
        }
      }

      const score = roundScore4(correctItems / items.length);
      return { score, is_correct: correctItems === items.length };
    }

    case 'hotspot': {
      const cfg = (question.config ?? {}) as HotspotConfig;
      const pt = extractStrictHotspotPoint(rawAnswer);
      if (!pt || !cfg.zone) return { score: 0, is_correct: false };
      const ok = isPointInsideZone(pt.x, pt.y, cfg.zone);
      return { score: ok ? 1 : 0, is_correct: ok };
    }
  }
}

/**
 * Califica una entrega completa de quiz con puntaje parcial y respuestas sanitizadas.
 */
export function gradeQuizSubmission(
  quiz: QuizFull,
  rawAnswers: Record<string, unknown>
): {
  cleanAnswers: StoredQuizAnswers;
  questionScores: Record<string, number>;
  earnedPoints: number;
  correctCount: number;
  totalQuestions: number;
  scorePercentage: number;
} {
  const cleanAnswers: StoredQuizAnswers = {};
  const questionScores: Record<string, number> = {};
  let rawSum = 0;
  let correctCount = 0;

  for (const q of quiz.questions) {
    const rawAns = rawAnswers[q.id];
    const clean = sanitizeAnswerForQuestion(q, rawAns);
    if (clean !== null) {
      cleanAnswers[q.id] = clean;
    }

    const graded = gradeQuestion(q, clean ?? rawAns);
    questionScores[q.id] = graded.score;
    rawSum += graded.score;
    if (graded.is_correct) {
      correctCount += 1;
    }
  }

  const totalQuestions = quiz.questions.length;
  const earnedPoints = Math.round(rawSum * 100) / 100;
  const scorePercentage =
    totalQuestions > 0
      ? Math.round((earnedPoints / totalQuestions) * 10000) / 100
      : 0;

  return {
    cleanAnswers,
    questionScores,
    earnedPoints,
    correctCount,
    totalQuestions,
    scorePercentage,
  };
}

/**
 * Genera el resumen legible de respuesta correcta para el desglose grupal.
 */
export function buildCorrectAnswerSummary(question: QuizQuestionWithAnswers): {
  summary: string;
  hotspot_preview: { image_url: string; zone: HotspotZone } | null;
} {
  const type: QuizQuestionType = question.question_type ?? 'single_choice';

  switch (type) {
    case 'single_choice': {
      const correctOpt =
        question.options.find((o) => o.is_correct) ?? question.options[0];
      return { summary: correctOpt?.label ?? '—', hotspot_preview: null };
    }

    case 'true_false': {
      const cfg = (question.config ?? {}) as TrueFalseConfig;
      return {
        summary: cfg.correct_value ? 'Verdadero' : 'Falso',
        hotspot_preview: null,
      };
    }

    case 'multi_select': {
      const cfg = (question.config ?? {}) as MultiSelectConfig;
      const labels = (cfg.options ?? [])
        .filter((o) => o.is_correct)
        .map((o) => o.label);
      return {
        summary: labels.length > 0 ? labels.join(' · ') : '—',
        hotspot_preview: null,
      };
    }

    case 'short_answer': {
      const cfg = (question.config ?? {}) as ShortAnswerConfig;
      if (cfg.mode === 'number') {
        const tolStr = cfg.tolerance > 0 ? ` (± ${cfg.tolerance})` : '';
        return {
          summary: `${cfg.expected_number}${tolStr}`,
          hotspot_preview: null,
        };
      }
      return {
        summary: (cfg.accepted_answers ?? []).join(' / ') || '—',
        hotspot_preview: null,
      };
    }

    case 'matching': {
      const cfg = (question.config ?? {}) as MatchingConfig;
      return {
        summary: (cfg.pairs ?? []).map((p) => `${p.left} → ${p.right}`).join(' · ') || '—',
        hotspot_preview: null,
      };
    }

    case 'fill_blanks': {
      const cfg = (question.config ?? {}) as FillBlanksConfig;
      const map = new Map((cfg.blanks ?? []).map((b) => [b.slot_id, b.answer]));
      const filled = (cfg.template ?? '').replace(/\{\{([^{}]+)\}\}/g, (_m, id: string) => {
        const val = map.get(id.trim());
        return val ? `[${val}]` : '___';
      });
      return { summary: filled || '—', hotspot_preview: null };
    }

    case 'ordering': {
      const cfg = (question.config ?? {}) as OrderingConfig;
      return {
        summary:
          (cfg.items ?? []).map((it, idx) => `${idx + 1}. ${it.label}`).join(' → ') || '—',
        hotspot_preview: null,
      };
    }

    case 'categorize': {
      const cfg = (question.config ?? {}) as CategorizeConfig;
      const byCat = new Map<string, string[]>();
      for (const c of cfg.categories ?? []) {
        byCat.set(c.id, []);
      }
      for (const it of cfg.items ?? []) {
        const list = byCat.get(it.category_id);
        if (list) list.push(it.label);
      }
      const parts = (cfg.categories ?? []).map(
        (c) => `${c.label}: ${(byCat.get(c.id) ?? []).join(', ')}`
      );
      return { summary: parts.join(' | ') || '—', hotspot_preview: null };
    }

    case 'hotspot': {
      const cfg = (question.config ?? {}) as HotspotConfig;
      return {
        summary: 'Zona objetivo marcada sobre la imagen',
        hotspot_preview:
          cfg.image_url && cfg.zone
            ? { image_url: cfg.image_url, zone: cfg.zone }
            : null,
      };
    }
  }
}

/**
 * Construye el detalle estructurado de revisión personal para un estudiante (en vivo o Modo Repaso).
 */
export function buildPersonalQuestionReview(
  question: QuizQuestionWithAnswers,
  rawAnswer: unknown,
  storedScore?: number
): PersonalQuestionReview {
  const type: QuizQuestionType = question.question_type ?? 'single_choice';
  const liveGraded = gradeQuestion(question, rawAnswer);
  const score =
    typeof storedScore === 'number' && Number.isFinite(storedScore)
      ? roundScore4(storedScore)
      : liveGraded.score;
  const isCorrect = score >= 1;

  const correctOpt =
    type === 'single_choice'
      ? question.options.find((o) => o.is_correct) ?? question.options[0]
      : undefined;
  const selectedOptId =
    type === 'single_choice' ? extractSingleChoiceOptionId(rawAnswer) : null;
  const selectedOpt = selectedOptId
    ? question.options.find((o) => o.id === selectedOptId) ?? null
    : null;

  let detail: QuestionReviewDetail;

  switch (type) {
    case 'single_choice':
      detail = {
        question_type: 'single_choice',
        selected_option_id: selectedOptId,
        selected_option_label: selectedOpt?.label ?? null,
        correct_option_id: correctOpt?.id ?? '',
        correct_option_label: correctOpt?.label ?? '',
      };
      break;

    case 'true_false': {
      const cfg = (question.config ?? {}) as TrueFalseConfig;
      const rec = asRecord(rawAnswer);
      detail = {
        question_type: 'true_false',
        selected_value: rec && typeof rec.value === 'boolean' ? rec.value : null,
        correct_value: Boolean(cfg.correct_value),
      };
      break;
    }

    case 'multi_select': {
      const cfg = (question.config ?? {}) as MultiSelectConfig;
      const rec = asRecord(rawAnswer);
      const chosenSet = new Set<string>(
        rec && Array.isArray(rec.option_ids)
          ? rec.option_ids.filter((x): x is string => typeof x === 'string')
          : []
      );
      detail = {
        question_type: 'multi_select',
        options: (cfg.options ?? []).map((o) => ({
          id: o.id,
          label: o.label,
          is_correct: o.is_correct,
          selected: chosenSet.has(o.id),
        })),
      };
      break;
    }

    case 'short_answer': {
      const cfg = (question.config ?? {}) as ShortAnswerConfig;
      const rec = asRecord(rawAnswer);
      const val =
        rec && typeof rec.value === 'string' && rec.value.trim()
          ? rec.value.trim()
          : null;
      detail =
        cfg.mode === 'number'
          ? {
              question_type: 'short_answer',
              mode: 'number',
              student_value: val,
              expected_number: cfg.expected_number,
              tolerance: cfg.tolerance,
            }
          : {
              question_type: 'short_answer',
              mode: 'text',
              student_value: val,
              accepted_answers: cfg.accepted_answers ?? [],
            };
      break;
    }

    case 'matching': {
      const cfg = (question.config ?? {}) as MatchingConfig;
      const pairs = cfg.pairs ?? [];
      const rec = asRecord(rawAnswer);
      const matches = rec ? asRecord(rec.matches) : null;
      const rightLabelById = new Map(pairs.map((p) => [p.right_id, p.right]));
      const consumedRights = new Set<string>();

      detail = {
        question_type: 'matching',
        pairs: pairs.map((p) => {
          const chosenRight = matches?.[p.left_id];
          const chosenId = typeof chosenRight === 'string' ? chosenRight : null;
          const ok = Boolean(
            chosenId && chosenId === p.right_id && !consumedRights.has(chosenId)
          );
          if (ok && chosenId) consumedRights.add(chosenId);
          return {
            left_id: p.left_id,
            left_label: p.left,
            correct_right_label: p.right,
            selected_right_label: chosenId ? rightLabelById.get(chosenId) ?? null : null,
            is_correct: ok,
          };
        }),
      };
      break;
    }

    case 'fill_blanks': {
      const cfg = (question.config ?? {}) as FillBlanksConfig;
      const blanks = cfg.blanks ?? [];
      const wordMap = new Map((cfg.word_bank ?? []).map((w) => [w.id, w.label]));
      const rec = asRecord(rawAnswer);
      const placements = rec ? asRecord(rec.placements) : null;
      const consumedWords = new Set<string>();

      detail = {
        question_type: 'fill_blanks',
        template: cfg.template ?? '',
        slots: blanks.map((b) => {
          const rawWordId = placements?.[b.slot_id];
          const wordId = typeof rawWordId === 'string' ? rawWordId : null;
          const label = wordId ? wordMap.get(wordId) ?? null : null;
          const ok = Boolean(
            wordId && !consumedWords.has(wordId) && label === b.answer
          );
          if (wordId && wordMap.has(wordId)) consumedWords.add(wordId);
          return {
            slot_id: b.slot_id,
            correct_label: b.answer,
            selected_label: label,
            is_correct: ok,
          };
        }),
      };
      break;
    }

    case 'ordering': {
      const cfg = (question.config ?? {}) as OrderingConfig;
      const correctItems = cfg.items ?? [];
      const itemMap = new Map(correctItems.map((it) => [it.id, it.label]));
      const rec = asRecord(rawAnswer);
      const submittedIds =
        rec && Array.isArray(rec.ordered_ids) ? rec.ordered_ids : [];
      const seen = new Set<string>();
      const studentItems: Array<{
        id: string;
        label: string;
        is_correct_position: boolean;
      }> = [];
      let validSubmitted = 0;

      for (let i = 0; i < correctItems.length && i < submittedIds.length; i++) {
        const id = submittedIds[i];
        if (typeof id === 'string' && itemMap.has(id) && !seen.has(id)) {
          seen.add(id);
          validSubmitted += 1;
          studentItems.push({
            id,
            label: itemMap.get(id) ?? '',
            is_correct_position: correctItems[i]?.id === id,
          });
        } else {
          studentItems.push({
            id: `invalid-${i}`,
            label: '—',
            is_correct_position: false,
          });
        }
      }

      detail = {
        question_type: 'ordering',
        correct_items: correctItems,
        student_items: validSubmitted > 0 ? studentItems : [],
        answered: validSubmitted > 0,
      };
      break;
    }

    case 'categorize': {
      const cfg = (question.config ?? {}) as CategorizeConfig;
      const categories = cfg.categories ?? [];
      const catLabelMap = new Map(categories.map((c) => [c.id, c.label]));
      const rec = asRecord(rawAnswer);
      const assignments = rec ? asRecord(rec.assignments) : null;

      detail = {
        question_type: 'categorize',
        categories,
        items: (cfg.items ?? []).map((it) => {
          const chosen = assignments?.[it.id];
          const chosenCatId =
            typeof chosen === 'string' && catLabelMap.has(chosen) ? chosen : null;
          return {
            id: it.id,
            label: it.label,
            correct_category_id: it.category_id,
            correct_category_label: catLabelMap.get(it.category_id) ?? '—',
            selected_category_id: chosenCatId,
            selected_category_label: chosenCatId
              ? catLabelMap.get(chosenCatId) ?? null
              : null,
            is_correct: chosenCatId === it.category_id,
          };
        }),
      };
      break;
    }

    case 'hotspot': {
      const cfg = (question.config ?? {}) as HotspotConfig;
      const pt = extractStrictHotspotPoint(rawAnswer);

      detail = {
        question_type: 'hotspot',
        image_url: cfg.image_url ?? '',
        zone: cfg.zone,
        student_point: pt,
      };
      break;
    }
  }

  return {
    question_id: question.id,
    question_type: type,
    prompt: question.prompt,
    sort_order: question.sort_order,
    score,
    selected_option_id: selectedOptId,
    selected_option_label: selectedOpt?.label ?? null,
    correct_option_id: correctOpt?.id ?? '',
    correct_option_label: correctOpt?.label ?? buildCorrectAnswerSummary(question).summary,
    is_correct: isCorrect,
    options: question.options,
    review_detail: detail,
  };
}
