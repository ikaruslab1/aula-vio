/**
 * Utilidades deterministas de aleatoriedad, normalización de respuestas y formato numérico.
 */

/**
 * Hash FNV-1a de 32 bits combinado con PRNG Mulberry32.
 * Determinista a partir de una semilla textual.
 */
export function createSeededRng(seed: string): () => number {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }

  let state = hash || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Barajado Fisher-Yates determinista (no muta el arreglo original).
 */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const result = [...items];
  const rng = createSeededRng(seed);

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }

  return result;
}

/**
 * Desarreglo completo (derangement) determinista usando el algoritmo de Sattolo:
 * produce un ciclo aleatorio único de longitud N donde NINGÚN elemento queda en su índice original.
 * Garantizado en O(N) para todo N >= 2.
 */
export function seededDerangement<T>(items: readonly T[], seed: string): T[] {
  if (items.length <= 1) {
    return [...items];
  }

  const result = [...items];
  const rng = createSeededRng(seed);

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * i); // estrictamente menor que i
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }

  return result;
}

/**
 * Normaliza respuestas textuales cortas aplicando recorte, colapso de espacios,
 * sensibilidad a mayúsculas y remoción opcional de acentos/diacríticos.
 */
export function normalizeTextAnswer(
  raw: string,
  opts: { caseSensitive: boolean; ignoreAccents: boolean }
): string {
  let text = raw.trim().replace(/\s+/g, ' ');
  if (!opts.caseSensitive) {
    text = text.toLocaleLowerCase('es-MX');
  }
  if (opts.ignoreAccents) {
    text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return text;
}

/**
 * Parsea respuestas numéricas con soporte inteligente para convenciones `es-MX`:
 * - Elimina espacios internos (`"1 600"` -> `1600`).
 * - Si contiene `,` y `.`: toma el último separador como decimal (`"1,250.5"` y `"1.250,5"` -> `1250.5`).
 * - Si contiene múltiples `,`: los trata como separadores de miles (`"1,000,000"` -> `1000000`).
 * - Si contiene una sola `,`: si coincide con miles mexicanos `/^[+-]?\d{1,3},\d{3}$/` (`"1,600"`),
 *   elimina la coma; en otro caso (`"3,14"`, `"0,5"`), la trata como punto decimal.
 */
export function parseNumericAnswerEsMx(raw: string): number | null {
  if (typeof raw !== 'string') return null;

  const compact = raw.trim().replace(/\s+/g, '');
  if (!compact) return null;

  // Rechazar literales no numéricos o con caracteres fuera de formato estándar
  if (!/^[+-]?[\d.,]+$/.test(compact)) {
    return null;
  }

  const commaMatches = compact.match(/,/g) ?? [];
  const dotMatches = compact.match(/\./g) ?? [];
  let normalized = compact;

  if (commaMatches.length > 0 && dotMatches.length > 0) {
    const lastComma = compact.lastIndexOf(',');
    const lastDot = compact.lastIndexOf('.');
    if (lastDot > lastComma) {
      // Formato es-MX / US: "1,250.5"
      normalized = compact.replace(/,/g, '');
    } else {
      // Formato europeo: "1.250,5"
      normalized = compact.replace(/\./g, '').replace(',', '.');
    }
  } else if (commaMatches.length > 1) {
    // Múltiples comas: miles ("1,000,000")
    normalized = compact.replace(/,/g, '');
  } else if (commaMatches.length === 1) {
    if (/^[+-]?\d{1,3},\d{3}$/.test(compact)) {
      // Miles mexicanos ("1,600", "-12,500")
      normalized = compact.replace(',', '');
    } else {
      // Decimal con coma ("3,14", "0,5")
      normalized = compact.replace(',', '.');
    }
  } else if (dotMatches.length > 1) {
    // Múltiples puntos solo válidos si todos siguen patrón de miles ("1.000.000")
    if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(compact)) {
      normalized = compact.replace(/\./g, '');
    } else {
      return null;
    }
  }

  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Formatea puntajes parciales eliminando ceros decimales innecesarios (`4.00` -> `"4"`, `4.25` -> `"4.25"`).
 */
export function formatPoints(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 100) / 100;
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/\.?0+$/, '');
}
