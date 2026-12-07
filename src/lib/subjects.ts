import type { SubjectSemester } from '@/types/database';

export interface SemesterOption {
  value: SubjectSemester;
  label: string;
  shortLabel: string;
  numberLabel: string;
  ordinal: string;
}

export const SEMESTER_OPTIONS: readonly SemesterOption[] = [
  {
    value: 2,
    label: 'Segundo semestre',
    shortLabel: 'Segundo',
    numberLabel: '02',
    ordinal: '2º',
  },
  {
    value: 3,
    label: 'Tercer semestre',
    shortLabel: 'Tercero',
    numberLabel: '03',
    ordinal: '3º',
  },
  {
    value: 4,
    label: 'Cuarto semestre',
    shortLabel: 'Cuarto',
    numberLabel: '04',
    ordinal: '4º',
  },
  {
    value: 5,
    label: 'Quinto semestre',
    shortLabel: 'Quinto',
    numberLabel: '05',
    ordinal: '5º',
  },
  {
    value: 6,
    label: 'Sexto semestre',
    shortLabel: 'Sexto',
    numberLabel: '06',
    ordinal: '6º',
  },
] as const;

export const DEFAULT_SEMESTER: SubjectSemester = 2;

export const PHOTOGRAPHY_DEFAULT_BG_URL =
  'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/View_from_the_Window_at_Le_Gras%2C_Joseph_Nic%C3%A9phore_Ni%C3%A9pce.jpg/1920px-View_from_the_Window_at_Le_Gras%2C_Joseph_Nic%C3%A9phore_Ni%C3%A9pce.jpg?utm_source=es.wikipedia.org&utm_campaign=imageinfo&utm_content=thumbnail';

export const DEFAULT_SESSION_CARD_BG_URLS: readonly string[] = [
  'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/View_from_the_Window_at_Le_Gras%2C_Joseph_Nic%C3%A9phore_Ni%C3%A9pce.jpg/1920px-View_from_the_Window_at_Le_Gras%2C_Joseph_Nic%C3%A9phore_Ni%C3%A9pce.jpg',
  'https://www.dzoom.org.es/wp-content/uploads/2018/02/composicion-iluminacion-7-734x393.jpg',
];

/**
 * Respaldo seguro en caso de que la tabla `sessions` aún no haya corrido la migración 0003.
 * Una vez aplicada la migración, los valores de BD siempre tienen prioridad.
 */
export function normalizeSessionBackgroundUrl<
  T extends { background_image_url?: string | null },
>(session: T, index: number): T & { background_image_url: string | null } {
  const background_image_url =
    session.background_image_url !== undefined
      ? session.background_image_url
      : (DEFAULT_SESSION_CARD_BG_URLS[index] ?? null);

  return {
    ...session,
    background_image_url,
  };
}

export function parseSemester(raw: unknown): SubjectSemester | null {
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw.trim())
        : NaN;

  if (Number.isInteger(num) && num >= 2 && num <= 6) {
    return num as SubjectSemester;
  }
  return null;
}

export function getSemesterMeta(semester: number | null | undefined): SemesterOption {
  const found = SEMESTER_OPTIONS.find((opt) => opt.value === semester);
  return found ?? SEMESTER_OPTIONS[0];
}

export function validateBackgroundImageUrl(raw: unknown): {
  valid: boolean;
  value: string | null;
  error?: string;
} {
  if (raw === null || raw === undefined) {
    return { valid: true, value: null };
  }

  if (typeof raw !== 'string') {
    return {
      valid: false,
      value: null,
      error: 'La URL de fondo de pantalla debe ser texto válido.',
    };
  }

  const trimmed = raw.trim();
  if (trimmed === '') {
    return { valid: true, value: null };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        value: null,
        error: 'La URL de fondo de pantalla debe comenzar con http:// o https://.',
      };
    }
    return { valid: true, value: trimmed };
  } catch {
    return {
      valid: false,
      value: null,
      error: 'Ingresa una URL válida para la imagen de fondo.',
    };
  }
}

/**
 * Respaldo seguro en caso de que la tabla `subjects` aún no haya corrido la migración 0002.
 * Una vez aplicada la migración, los valores de BD siempre tienen prioridad.
 */
export function normalizeSubjectDisplayFields<
  T extends {
    name: string;
    semester?: number | null;
    background_image_url?: string | null;
  },
>(subject: T): T & { semester: number; background_image_url: string | null } {
  const normalizedName = subject.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const isPhotography = normalizedName.includes('iniciacion a la fotografia');

  const semester =
    parseSemester(subject.semester) ?? (isPhotography ? 4 : DEFAULT_SEMESTER);

  const background_image_url =
    subject.background_image_url !== undefined
      ? subject.background_image_url
      : isPhotography
        ? PHOTOGRAPHY_DEFAULT_BG_URL
        : null;

  return {
    ...subject,
    semester,
    background_image_url,
  };
}
