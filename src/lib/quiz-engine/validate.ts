import {
  isQuizQuestionType,
  type CategorizeConfig,
  type FillBlanksConfig,
  type HotspotConfig,
  type HotspotZone,
  type MatchingConfig,
  type MultiSelectConfig,
  type OrderingConfig,
  type QuizQuestionConfig,
  type QuizQuestionType,
  type ShortAnswerConfig,
  type TrueFalseConfig,
} from '../../types/quiz-types.ts';

export interface ValidatedQuestionInput {
  prompt: string;
  question_type: QuizQuestionType;
  config: QuizQuestionConfig;
  options: Array<{
    label: string;
    is_correct: boolean;
  }>;
}

function generateOpaqueId(prefix: string): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function sanitizeOptionalId(raw: unknown, prefix: string, used: Set<string>): string {
  const candidate =
    typeof raw === 'string' && raw.trim().length > 0 && raw.trim().length <= 64
      ? raw.trim()
      : '';
  if (candidate && !used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  let id = generateOpaqueId(prefix);
  while (used.has(id)) {
    id = generateOpaqueId(prefix);
  }
  used.add(id);
  return id;
}

/**
 * Convierte texto de editor con sintaxis `{{palabra}}` + lista de distractores
 * en la estructura normalizada `FillBlanksConfig` (con slot_ids y word_bank opacos).
 */
export function parseFillBlanksEditorText(
  rawText: string,
  distractors: readonly string[] = []
): FillBlanksConfig {
  const blanks: Array<{ slot_id: string; answer: string }> = [];
  const wordBank: Array<{ id: string; label: string; is_distractor: boolean }> = [];
  const usedIds = new Set<string>();

  let slotIndex = 0;
  const template = rawText.replace(/\{\{([^{}]+)\}\}/g, (_full, inner: string) => {
    const answer = inner.trim();
    if (!answer) return '';
    slotIndex += 1;
    const slotId = `s${slotIndex}`;
    blanks.push({ slot_id: slotId, answer });
    const wordId = sanitizeOptionalId(undefined, 'w', usedIds);
    wordBank.push({ id: wordId, label: answer, is_distractor: false });
    return `{{${slotId}}}`;
  });

  for (const rawD of distractors) {
    const clean = rawD.trim();
    if (!clean) continue;
    const wordId = sanitizeOptionalId(undefined, 'w', usedIds);
    wordBank.push({ id: wordId, label: clean, is_distractor: true });
  }

  return {
    template: template.trim(),
    blanks,
    word_bank: wordBank,
  };
}

/**
 * Reconstruye el texto editable `{{palabra}}` y la lista de distractores a partir de `FillBlanksConfig`.
 */
export function formatFillBlanksForEditor(config: FillBlanksConfig): {
  editorText: string;
  distractors: string[];
} {
  const blankMap = new Map(config.blanks.map((b) => [b.slot_id, b.answer]));
  const editorText = config.template.replace(/\{\{([^{}]+)\}\}/g, (match, slotId: string) => {
    const answer = blankMap.get(slotId.trim());
    return answer !== undefined ? `{{${answer}}}` : match;
  });
  const distractors = config.word_bank
    .filter((w) => w.is_distractor)
    .map((w) => w.label);

  return { editorText, distractors };
}

function validateHotspotUrl(raw: unknown): { valid: true; url: string } | { valid: false; error: string } {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'La URL de imagen del Hotspot es obligatoria.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Ingresa la URL de la imagen para el Hotspot.' };
  }
  if (trimmed.length > 2048) {
    return { valid: false, error: 'La URL de la imagen no puede exceder 2048 caracteres.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        error: 'La URL de imagen debe comenzar con http:// o https://.',
      };
    }
    return { valid: true, url: trimmed };
  } catch {
    return {
      valid: false,
      error: 'La URL de imagen del Hotspot no tiene un formato válido.',
    };
  }
}

function parseStrictFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function validateHotspotZone(raw: unknown): { valid: true; zone: HotspotZone } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'Debes definir la zona objetivo sobre la imagen.' };
  }
  const z = raw as Record<string, unknown>;
  if (z.shape === 'rect') {
    const x = parseStrictFiniteNumber(z.x);
    const y = parseStrictFiniteNumber(z.y);
    const width = parseStrictFiniteNumber(z.width);
    const height = parseStrictFiniteNumber(z.height);
    if (x === null || y === null || width === null || height === null) {
      return { valid: false, error: 'Las coordenadas del rectángulo Hotspot son inválidas.' };
    }
    if (x < 0 || y < 0 || x > 1 || y > 1 || width < 0.02 || height < 0.02) {
      return {
        valid: false,
        error: 'La zona rectangular del Hotspot debe tener al menos 2% de ancho y alto dentro de la imagen.',
      };
    }
    const clampedW = Math.min(width, 1 - x);
    const clampedH = Math.min(height, 1 - y);
    if (clampedW < 0.02 || clampedH < 0.02) {
      return {
        valid: false,
        error: 'La zona rectangular del Hotspot se sale de los límites de la imagen.',
      };
    }
    return {
      valid: true,
      zone: {
        shape: 'rect',
        x: Math.round(x * 10000) / 10000,
        y: Math.round(y * 10000) / 10000,
        width: Math.round(clampedW * 10000) / 10000,
        height: Math.round(clampedH * 10000) / 10000,
      },
    };
  }

  if (z.shape === 'circle') {
    const cx = parseStrictFiniteNumber(z.cx);
    const cy = parseStrictFiniteNumber(z.cy);
    const rx = parseStrictFiniteNumber(z.rx);
    const ry = parseStrictFiniteNumber(z.ry);
    if (cx === null || cy === null || rx === null || ry === null) {
      return { valid: false, error: 'Las coordenadas del círculo Hotspot son inválidas.' };
    }
    if (cx < 0 || cx > 1 || cy < 0 || cy > 1 || rx < 0.01 || ry < 0.01 || rx > 1 || ry > 1) {
      return {
        valid: false,
        error: 'El círculo Hotspot debe estar dentro de la imagen con un radio mínimo del 1%.',
      };
    }
    return {
      valid: true,
      zone: {
        shape: 'circle',
        cx: Math.round(cx * 10000) / 10000,
        cy: Math.round(cy * 10000) / 10000,
        rx: Math.round(rx * 10000) / 10000,
        ry: Math.round(ry * 10000) / 10000,
      },
    };
  }

  return {
    valid: false,
    error: 'La forma de la zona Hotspot debe ser rectángulo ("rect") o círculo ("circle").',
  };
}

function validateQuestion(
  rawQ: Record<string, unknown>,
  qNumber: number
): { valid: true; question: ValidatedQuestionInput } | { valid: false; error: string } {
  const prompt = typeof rawQ.prompt === 'string' ? rawQ.prompt.trim() : '';
  if (!prompt) {
    return {
      valid: false,
      error: `La pregunta #${qNumber} requiere un enunciado.`,
    };
  }

  const rawType = rawQ.question_type;
  const questionType: QuizQuestionType =
    rawType === undefined || rawType === null || rawType === ''
      ? 'single_choice'
      : isQuizQuestionType(rawType)
        ? rawType
        : ('__invalid__' as QuizQuestionType);

  if (!isQuizQuestionType(questionType)) {
    return {
      valid: false,
      error: `La pregunta #${qNumber} tiene un tipo inválido ("${String(rawType)}").`,
    };
  }

  const rawConfig =
    rawQ.config && typeof rawQ.config === 'object' && !Array.isArray(rawQ.config)
      ? (rawQ.config as Record<string, unknown>)
      : {};

  switch (questionType) {
    case 'single_choice': {
      if (!Array.isArray(rawQ.options) || rawQ.options.length < 2) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} debe tener al menos 2 opciones de respuesta.`,
        };
      }
      const cleanOptions: Array<{ label: string; is_correct: boolean }> = [];
      let correctCount = 0;
      for (let j = 0; j < rawQ.options.length; j++) {
        const rawOpt = rawQ.options[j] as { label?: unknown; is_correct?: unknown } | null;
        const label =
          rawOpt && typeof rawOpt.label === 'string' ? rawOpt.label.trim() : '';
        if (!label) {
          return {
            valid: false,
            error: `La opción #${j + 1} de la pregunta #${qNumber} no puede estar vacía.`,
          };
        }
        const isCorrect = Boolean(rawOpt?.is_correct);
        if (isCorrect) correctCount += 1;
        cleanOptions.push({ label, is_correct: isCorrect });
      }
      if (correctCount !== 1) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} debe tener exactamente 1 opción marcada como correcta.`,
        };
      }
      return {
        valid: true,
        question: {
          prompt,
          question_type: 'single_choice',
          config: {},
          options: cleanOptions,
        },
      };
    }

    case 'true_false': {
      if (typeof rawConfig.correct_value !== 'boolean') {
        return {
          valid: false,
          error: `La pregunta #${qNumber} (Verdadero / Falso) debe indicar si la respuesta correcta es Verdadero o Falso.`,
        };
      }
      const config: TrueFalseConfig = { correct_value: rawConfig.correct_value };
      return {
        valid: true,
        question: { prompt, question_type: 'true_false', config, options: [] },
      };
    }

    case 'multi_select': {
      const rawOpts = rawConfig.options;
      if (!Array.isArray(rawOpts) || rawOpts.length < 2 || rawOpts.length > 10) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} (Selección múltiple) debe tener entre 2 y 10 opciones.`,
        };
      }
      const used = new Set<string>();
      const options: MultiSelectConfig['options'] = [];
      let correctCount = 0;
      for (let j = 0; j < rawOpts.length; j++) {
        const rawOpt = rawOpts[j] as { id?: unknown; label?: unknown; is_correct?: unknown } | null;
        const label =
          rawOpt && typeof rawOpt.label === 'string' ? rawOpt.label.trim() : '';
        if (!label) {
          return {
            valid: false,
            error: `La opción #${j + 1} de la pregunta #${qNumber} no puede estar vacía.`,
          };
        }
        const isCorrect = Boolean(rawOpt?.is_correct);
        if (isCorrect) correctCount += 1;
        options.push({
          id: sanitizeOptionalId(rawOpt?.id, 'ms', used),
          label,
          is_correct: isCorrect,
        });
      }
      if (correctCount < 1) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} (Selección múltiple) debe marcar al menos 1 opción correcta.`,
        };
      }
      const config: MultiSelectConfig = { options };
      return {
        valid: true,
        question: { prompt, question_type: 'multi_select', config, options: [] },
      };
    }

    case 'short_answer': {
      const mode = rawConfig.mode;
      if (mode === 'text') {
        const rawAccepted = rawConfig.accepted_answers;
        if (!Array.isArray(rawAccepted) || rawAccepted.length < 1 || rawAccepted.length > 20) {
          return {
            valid: false,
            error: `La pregunta #${qNumber} (Respuesta corta) requiere entre 1 y 20 respuestas válidas.`,
          };
        }
        const accepted = rawAccepted
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean);
        if (accepted.length < 1) {
          return {
            valid: false,
            error: `La pregunta #${qNumber} requiere al menos una respuesta textual no vacía.`,
          };
        }
        const config: ShortAnswerConfig = {
          mode: 'text',
          accepted_answers: accepted,
          case_sensitive: Boolean(rawConfig.case_sensitive),
          ignore_accents:
            rawConfig.ignore_accents === undefined
              ? true
              : Boolean(rawConfig.ignore_accents),
        };
        return {
          valid: true,
          question: { prompt, question_type: 'short_answer', config, options: [] },
        };
      }

      if (mode === 'number') {
        const expectedNumber = parseStrictFiniteNumber(rawConfig.expected_number);
        const tolerance =
          rawConfig.tolerance === undefined ||
          rawConfig.tolerance === null ||
          (typeof rawConfig.tolerance === 'string' && rawConfig.tolerance.trim() === '')
            ? 0
            : parseStrictFiniteNumber(rawConfig.tolerance);
        if (expectedNumber === null) {
          return {
            valid: false,
            error: `La pregunta #${qNumber} (Numérica) requiere un valor numérico esperado válido.`,
          };
        }
        if (tolerance === null || tolerance < 0) {
          return {
            valid: false,
            error: `La tolerancia numérica de la pregunta #${qNumber} debe ser mayor o igual a 0.`,
          };
        }
        const config: ShortAnswerConfig = {
          mode: 'number',
          expected_number: expectedNumber,
          tolerance,
        };
        return {
          valid: true,
          question: { prompt, question_type: 'short_answer', config, options: [] },
        };
      }

      return {
        valid: false,
        error: `La pregunta #${qNumber} (Respuesta corta) debe especificar modo "text" o "number".`,
      };
    }

    case 'matching': {
      const rawPairs = rawConfig.pairs;
      if (!Array.isArray(rawPairs) || rawPairs.length < 2 || rawPairs.length > 10) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} (Relacionar columnas) debe tener entre 2 y 10 pares.`,
        };
      }
      const usedPairIds = new Set<string>();
      const usedSideIds = new Set<string>();
      const pairs: MatchingConfig['pairs'] = [];

      for (let j = 0; j < rawPairs.length; j++) {
        const rawPair = rawPairs[j] as {
          id?: unknown;
          left_id?: unknown;
          left?: unknown;
          right_id?: unknown;
          right?: unknown;
        } | null;
        const left =
          rawPair && typeof rawPair.left === 'string' ? rawPair.left.trim() : '';
        const right =
          rawPair && typeof rawPair.right === 'string' ? rawPair.right.trim() : '';
        if (!left || !right) {
          return {
            valid: false,
            error: `El par #${j + 1} de la pregunta #${qNumber} requiere texto en ambas columnas.`,
          };
        }
        const pairId = sanitizeOptionalId(rawPair?.id, 'mp', usedPairIds);
        // left_id y right_id siempre se mantienen disjuntos (comparten usedSideIds)
        const leftId = sanitizeOptionalId(rawPair?.left_id, 'ml', usedSideIds);
        const rightId = sanitizeOptionalId(rawPair?.right_id, 'mr', usedSideIds);
        pairs.push({
          id: pairId,
          left_id: leftId,
          left,
          right_id: rightId,
          right,
        });
      }

      const config: MatchingConfig = { pairs };
      return {
        valid: true,
        question: { prompt, question_type: 'matching', config, options: [] },
      };
    }

    case 'fill_blanks': {
      const template =
        typeof rawConfig.template === 'string' ? rawConfig.template.trim() : '';
      const rawBlanks = rawConfig.blanks;
      if (!template || !Array.isArray(rawBlanks) || rawBlanks.length < 1 || rawBlanks.length > 10) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} (Completar huecos) debe incluir entre 1 y 10 huecos en el texto.`,
        };
      }
      const usedSlotIds = new Set<string>();
      const blanks: FillBlanksConfig['blanks'] = [];

      for (let j = 0; j < rawBlanks.length; j++) {
        const rawBlank = rawBlanks[j] as { slot_id?: unknown; answer?: unknown } | null;
        const slotId =
          rawBlank && typeof rawBlank.slot_id === 'string' ? rawBlank.slot_id.trim() : '';
        const answer =
          rawBlank && typeof rawBlank.answer === 'string' ? rawBlank.answer.trim() : '';
        if (!slotId || !answer || usedSlotIds.has(slotId)) {
          return {
            valid: false,
            error: `El hueco #${j + 1} de la pregunta #${qNumber} tiene un identificador o palabra inválida.`,
          };
        }
        if (!template.includes(`{{${slotId}}}`)) {
          return {
            valid: false,
            error: `El hueco "${slotId}" de la pregunta #${qNumber} no aparece en el texto de la plantilla.`,
          };
        }
        usedSlotIds.add(slotId);
        blanks.push({ slot_id: slotId, answer });
      }

      const usedWordIds = new Set<string>();
      const rawBank = Array.isArray(rawConfig.word_bank) ? rawConfig.word_bank : [];
      const distractors: Array<{ id: string; label: string; is_distractor: true }> = [];
      const nonDistractorIds = new Map<string, string[]>();

      for (const item of rawBank) {
        const rec = item as { id?: unknown; label?: unknown; is_distractor?: unknown } | null;
        const label = rec && typeof rec.label === 'string' ? rec.label.trim() : '';
        if (!label) continue;
        if (rec?.is_distractor) {
          distractors.push({
            id: sanitizeOptionalId(rec.id, 'w', usedWordIds),
            label,
            is_distractor: true,
          });
        } else {
          const list = nonDistractorIds.get(label) ?? [];
          list.push(sanitizeOptionalId(rec?.id, 'w', usedWordIds));
          nonDistractorIds.set(label, list);
        }
      }

      if (distractors.length > 10) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} admite como máximo 10 palabras distractoras.`,
        };
      }

      const wordBank: FillBlanksConfig['word_bank'] = [];
      for (const blank of blanks) {
        const existingIds = nonDistractorIds.get(blank.answer);
        const reusedId = existingIds && existingIds.length > 0 ? existingIds.shift() : undefined;
        wordBank.push({
          id: reusedId ?? sanitizeOptionalId(undefined, 'w', usedWordIds),
          label: blank.answer,
          is_distractor: false,
        });
      }
      for (const d of distractors) {
        wordBank.push(d);
      }

      const config: FillBlanksConfig = { template, blanks, word_bank: wordBank };
      return {
        valid: true,
        question: { prompt, question_type: 'fill_blanks', config, options: [] },
      };
    }

    case 'ordering': {
      const rawItems = rawConfig.items;
      if (!Array.isArray(rawItems) || rawItems.length < 2 || rawItems.length > 10) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} (Ordenar secuencia) debe tener entre 2 y 10 pasos.`,
        };
      }
      const used = new Set<string>();
      const items: OrderingConfig['items'] = [];
      for (let j = 0; j < rawItems.length; j++) {
        const rawItem = rawItems[j] as { id?: unknown; label?: unknown } | null;
        const label =
          rawItem && typeof rawItem.label === 'string' ? rawItem.label.trim() : '';
        if (!label) {
          return {
            valid: false,
            error: `El paso #${j + 1} de la pregunta #${qNumber} no puede estar vacío.`,
          };
        }
        items.push({
          id: sanitizeOptionalId(rawItem?.id, 'ord', used),
          label,
        });
      }
      const config: OrderingConfig = { items };
      return {
        valid: true,
        question: { prompt, question_type: 'ordering', config, options: [] },
      };
    }

    case 'categorize': {
      const rawCategories = rawConfig.categories;
      const rawItems = rawConfig.items;
      if (!Array.isArray(rawCategories) || rawCategories.length < 2 || rawCategories.length > 4) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} (Clasificar en categorías) debe tener entre 2 y 4 categorías.`,
        };
      }
      if (!Array.isArray(rawItems) || rawItems.length < 2 || rawItems.length > 16) {
        return {
          valid: false,
          error: `La pregunta #${qNumber} (Clasificar en categorías) debe tener entre 2 y 16 tarjetas.`,
        };
      }

      const usedCatIds = new Set<string>();
      const categories: CategorizeConfig['categories'] = [];
      for (let j = 0; j < rawCategories.length; j++) {
        const rawCat = rawCategories[j] as { id?: unknown; label?: unknown } | null;
        const label =
          rawCat && typeof rawCat.label === 'string' ? rawCat.label.trim() : '';
        if (!label) {
          return {
            valid: false,
            error: `La categoría #${j + 1} de la pregunta #${qNumber} no puede estar vacía.`,
          };
        }
        categories.push({
          id: sanitizeOptionalId(rawCat?.id, 'cat', usedCatIds),
          label,
        });
      }

      const validCatIds = new Set(categories.map((c) => c.id));
      const usedItemIds = new Set<string>();
      const items: CategorizeConfig['items'] = [];
      for (let j = 0; j < rawItems.length; j++) {
        const rawItem = rawItems[j] as {
          id?: unknown;
          label?: unknown;
          category_id?: unknown;
        } | null;
        const label =
          rawItem && typeof rawItem.label === 'string' ? rawItem.label.trim() : '';
        const catId =
          rawItem && typeof rawItem.category_id === 'string'
            ? rawItem.category_id.trim()
            : '';
        if (!label) {
          return {
            valid: false,
            error: `La tarjeta #${j + 1} de la pregunta #${qNumber} no puede estar vacía.`,
          };
        }
        if (!validCatIds.has(catId)) {
          return {
            valid: false,
            error: `La tarjeta #${j + 1} de la pregunta #${qNumber} debe asignarse a una categoría válida.`,
          };
        }
        items.push({
          id: sanitizeOptionalId(rawItem?.id, 'ci', usedItemIds),
          label,
          category_id: catId,
        });
      }

      const config: CategorizeConfig = { categories, items };
      return {
        valid: true,
        question: { prompt, question_type: 'categorize', config, options: [] },
      };
    }

    case 'hotspot': {
      const urlCheck = validateHotspotUrl(rawConfig.image_url);
      if (!urlCheck.valid) {
        return {
          valid: false,
          error: `Pregunta #${qNumber}: ${urlCheck.error}`,
        };
      }
      const zoneCheck = validateHotspotZone(rawConfig.zone);
      if (!zoneCheck.valid) {
        return {
          valid: false,
          error: `Pregunta #${qNumber}: ${zoneCheck.error}`,
        };
      }
      const config: HotspotConfig = {
        image_url: urlCheck.url,
        zone: zoneCheck.zone,
      };
      return {
        valid: true,
        question: { prompt, question_type: 'hotspot', config, options: [] },
      };
    }
  }
}

export function validateQuizPayload(body: {
  title?: unknown;
  after_slide_index?: unknown;
  time_limit_seconds?: unknown;
  coins_per_correct?: unknown;
  sort_order?: unknown;
  questions?: unknown;
}):
  | {
      valid: true;
      title: string;
      after_slide_index: number;
      time_limit_seconds: number;
      coins_per_correct: number;
      sort_order: number;
      questions: ValidatedQuestionInput[];
    }
  | { valid: false; error: string } {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const afterSlideIndex = Number(body.after_slide_index);
  const timeLimitSeconds = Number(body.time_limit_seconds);
  const coinsPerCorrect =
    body.coins_per_correct === undefined || body.coins_per_correct === null
      ? 10
      : Number(body.coins_per_correct);
  const sortOrder =
    body.sort_order !== undefined ? Number(body.sort_order) || 0 : 0;

  if (!title) {
    return { valid: false, error: 'El título del quiz es obligatorio.' };
  }

  if (!Number.isInteger(afterSlideIndex) || afterSlideIndex < 1) {
    return {
      valid: false,
      error: 'La diapositiva de ubicación debe ser un número entero mayor o igual a 1.',
    };
  }

  if (
    !Number.isInteger(timeLimitSeconds) ||
    timeLimitSeconds < 5 ||
    timeLimitSeconds > 3600
  ) {
    return {
      valid: false,
      error: 'El tiempo límite global debe estar entre 5 y 3600 segundos.',
    };
  }

  if (
    !Number.isInteger(coinsPerCorrect) ||
    coinsPerCorrect < 0 ||
    coinsPerCorrect > 1000
  ) {
    return {
      valid: false,
      error: 'Las nyancoins por respuesta correcta deben ser un entero entre 0 y 1000.',
    };
  }

  if (!Array.isArray(body.questions) || body.questions.length < 1) {
    return {
      valid: false,
      error: 'El quiz debe tener al menos una pregunta.',
    };
  }

  const questions: ValidatedQuestionInput[] = [];
  for (let i = 0; i < body.questions.length; i++) {
    const rawQ = body.questions[i];
    if (!rawQ || typeof rawQ !== 'object' || Array.isArray(rawQ)) {
      return {
        valid: false,
        error: `La pregunta #${i + 1} tiene un formato inválido.`,
      };
    }
    const checked = validateQuestion(rawQ as Record<string, unknown>, i + 1);
    if (!checked.valid) {
      return checked;
    }
    questions.push(checked.question);
  }

  return {
    valid: true,
    title,
    after_slide_index: afterSlideIndex,
    time_limit_seconds: timeLimitSeconds,
    coins_per_correct: coinsPerCorrect,
    sort_order: sortOrder,
    questions,
  };
}
