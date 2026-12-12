export const DEFAULT_COINS_PER_CORRECT = 10;
export const MIN_COINS_PER_CORRECT = 0;
export const MAX_COINS_PER_CORRECT = 1000;
export const MAX_TRANSFER_NOTE_LENGTH = 140;
export const MAX_GIFT_NOTE_LENGTH = 200;
export const MAX_PROFESSOR_GIFT_AMOUNT = 100000;

/**
 * Calcula las nyancoins ganadas en una pregunta individual.
 * Espejo exacto de la fórmula SQL `ROUND(LEAST(1, GREATEST(0, score)) * coins_per_correct)`.
 * - Respuesta correcta (score = 1) -> coinsPerCorrect
 * - Parcial (0 < score < 1) -> proporcional redondeado al entero más cercano
 * - Incorrecta (score <= 0) -> 0 (nunca resta)
 */
export function computeQuestionCoins(
  score: number,
  coinsPerCorrect: number
): number {
  if (!Number.isFinite(score) || !Number.isFinite(coinsPerCorrect)) {
    return 0;
  }
  const safeCoins = Math.max(0, Math.floor(coinsPerCorrect));
  if (safeCoins === 0) return 0;
  const clamped = Math.min(1, Math.max(0, score));
  if (clamped <= 0) return 0;
  return Math.round(clamped * safeCoins);
}

/**
 * Calcula la recompensa total de un quiz a partir de `question_scores` (`{ [questionId]: 0..1 }`).
 * Si `questionScores` está vacío (entregas históricas pre-0005), usa `fallbackCorrectCount * coinsPerCorrect`.
 */
export function computeQuizReward(
  questionScores: Record<string, number> | null | undefined,
  coinsPerCorrect: number,
  fallbackCorrectCount = 0
): {
  totalCoins: number;
  correctCount: number;
  partialCount: number;
  perQuestionCoins: Record<string, number>;
} {
  const safeCoins = Math.max(0, Math.floor(Number(coinsPerCorrect) || 0));
  const entries =
    questionScores && typeof questionScores === 'object'
      ? Object.entries(questionScores)
      : [];

  if (safeCoins === 0) {
    return {
      totalCoins: 0,
      correctCount: 0,
      partialCount: 0,
      perQuestionCoins: {},
    };
  }

  if (entries.length === 0) {
    const safeCorrect = Math.max(0, Math.floor(Number(fallbackCorrectCount) || 0));
    return {
      totalCoins: safeCorrect * safeCoins,
      correctCount: safeCorrect,
      partialCount: 0,
      perQuestionCoins: {},
    };
  }

  let totalCoins = 0;
  let correctCount = 0;
  let partialCount = 0;
  const perQuestionCoins: Record<string, number> = {};

  for (const [questionId, rawScore] of entries) {
    const num = Number(rawScore);
    const clamped = Number.isFinite(num) ? Math.min(1, Math.max(0, num)) : 0;
    const coins = computeQuestionCoins(clamped, safeCoins);
    perQuestionCoins[questionId] = coins;
    totalCoins += coins;

    if (clamped >= 1) {
      correctCount += 1;
    } else if (clamped > 0) {
      partialCount += 1;
    }
  }

  return {
    totalCoins,
    correctCount,
    partialCount,
    perQuestionCoins,
  };
}

/**
 * Normaliza la nota opcional de una transferencia entre estudiantes (máx. 140 chars).
 */
export function normalizeTransferNote(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_TRANSFER_NOTE_LENGTH);
}

/**
 * Valida la nota obligatoria para regalos docentes (máx. 200 chars).
 */
export function validateGiftNote(
  raw: unknown
): { valid: true; note: string } | { valid: false; error: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return {
      valid: false,
      error: 'La nota o motivo es obligatorio para regalar nyancoins.',
    };
  }
  return {
    valid: true,
    note: trimmed.slice(0, MAX_GIFT_NOTE_LENGTH),
  };
}

export function formatNyancoins(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  return new Intl.NumberFormat('es-MX').format(safe);
}
