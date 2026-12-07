/**
 * Utilidades obligatorias de fecha y hora centradas estrictamente en `America/Mexico_City`
 * para garantizar coherencia absoluta entre cliente (cualquier SO) y servidor serverless (UTC).
 */

export const MEXICO_TZ = 'America/Mexico_City' as const;

/**
 * Devuelve la fecha actual (o de `date`) en formato `YYYY-MM-DD` dentro de `America/Mexico_City`.
 */
export function getMexicoDateISO(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MEXICO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';

  return `${year}-${month}-${day}`;
}

/**
 * Devuelve la hora actual (o de `date`) en formato 24h `HH:mm:ss` dentro de `America/Mexico_City`.
 */
export function getMexicoTime24(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: MEXICO_TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const second = parts.find((p) => p.type === 'second')?.value ?? '00';

  return `${hour}:${minute}:${second}`;
}

/**
 * Normaliza una cadena `time` de Postgres (`14:00` o `14:00:00`) a `HH:mm:ss`.
 */
export function normalizeTimeWithSeconds(timeStr: string): string {
  const clean = timeStr.trim();
  const segments = clean.split(':');
  if (segments.length === 2) {
    return `${segments[0].padStart(2, '0')}:${segments[1].padStart(2, '0')}:00`;
  }
  if (segments.length >= 3) {
    return `${segments[0].padStart(2, '0')}:${segments[1].padStart(2, '0')}:${segments[2].slice(0, 2).padStart(2, '0')}`;
  }
  return '00:00:00';
}

/**
 * Formatea una cadena `time` (`14:30:00` -> `14:30`) para visualización limpia.
 */
export function formatShortTime(timeStr: string): string {
  const normalized = normalizeTimeWithSeconds(timeStr);
  return normalized.slice(0, 5);
}

/**
 * Normaliza texto para comparaciones sin acentos ni mayúsculas (ej. "Miércoles" -> "miercoles").
 */
function normalizeSpanishWeekday(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Devuelve el nombre del día actual de la semana en español dentro de `America/Mexico_City`
 * (ej. "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo").
 */
export function getMexicoWeekdayName(date: Date = new Date()): string {
  const weekday = new Intl.DateTimeFormat('es-MX', {
    timeZone: MEXICO_TZ,
    weekday: 'long',
  }).format(date);

  return weekday.charAt(0).toUpperCase() + weekday.slice(1);
}

/**
 * Indica si alguno de los días configurados de una materia coincide con el día actual
 * en `America/Mexico_City`.
 */
export function isScheduleDayTodayInMexico(
  scheduleDays: string[] | null | undefined,
  weekdayName: string = getMexicoWeekdayName()
): boolean {
  if (!scheduleDays || scheduleDays.length === 0) return false;
  const todayNormalized = normalizeSpanishWeekday(weekdayName);
  return scheduleDays.some(
    (day) => normalizeSpanishWeekday(day) === todayNormalized
  );
}

/**
 * Determina si `sessionDate` (`YYYY-MM-DD`) corresponde al día actual en `America/Mexico_City`.
 */
export function isSessionTodayInMexico(
  sessionDate: string,
  now: Date = new Date()
): boolean {
  return sessionDate.slice(0, 10) === getMexicoDateISO(now);
}

/**
 * Determina si la fecha y hora de cierre programadas de una sesión ya transcurrieron
 * respecto al reloj actual en `America/Mexico_City`.
 */
export function hasSessionSchedulePassedInMexico(
  sessionDate: string,
  endTime: string,
  now: Date = new Date()
): boolean {
  const todayMx = getMexicoDateISO(now);
  const cleanDate = sessionDate.slice(0, 10);

  if (cleanDate < todayMx) {
    return true;
  }
  if (cleanDate > todayMx) {
    return false;
  }

  const nowTimeMx = getMexicoTime24(now);
  const sessionEndNormalized = normalizeTimeWithSeconds(endTime);
  return nowTimeMx > sessionEndNormalized;
}

/**
 * Determina si una sesión está en modo repaso (pasada y no en vivo).
 */
export function isSessionInReviewMode(
  session: {
    is_live: boolean;
    has_ended: boolean;
    session_date: string;
    end_time: string;
  },
  now: Date = new Date()
): boolean {
  if (session.is_live) {
    return false;
  }
  if (session.has_ended) {
    return true;
  }
  return hasSessionSchedulePassedInMexico(
    session.session_date,
    session.end_time,
    now
  );
}

/**
 * Formatea una fecha `YYYY-MM-DD` (sin desfase UTC) en español de México.
 */
export function formatSessionDateLong(sessionDate: string): string {
  const [y, m, d] = sessionDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return sessionDate;
  // Usamos mediodía UTC para evitar cualquier salto de día al formatear en America/Mexico_City
  const safeUtcNoon = new Date(Date.UTC(y, m - 1, d, 18, 0, 0));
  const formatted = new Intl.DateTimeFormat('es-MX', {
    timeZone: MEXICO_TZ,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(safeUtcNoon);

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/**
 * Formatea un `timestamptz` ISO en hora local de `America/Mexico_City` (ej. `14:35`).
 */
export function formatTimestampTimeMx(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: MEXICO_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

/**
 * Formatea un `timestamptz` ISO con fecha y hora en `America/Mexico_City`.
 */
export function formatTimestampDateTimeMx(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: MEXICO_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

/**
 * Formatea milisegundos de respuesta en segundos legibles (ej. `12.4 s` o `1m 04.2s`).
 */
export function formatElapsedMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) {
    return '—';
  }
  const clamped = Math.max(0, Math.round(ms));
  if (clamped < 60_000) {
    return `${(clamped / 1000).toFixed(1)} s`;
  }
  const minutes = Math.floor(clamped / 60_000);
  const remSeconds = ((clamped % 60_000) / 1000).toFixed(1);
  return `${minutes}m ${remSeconds}s`;
}
