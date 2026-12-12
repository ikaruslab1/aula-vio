export const QUIZ_QUESTION_TYPES = [
  'single_choice',
  'true_false',
  'multi_select',
  'short_answer',
  'matching',
  'fill_blanks',
  'ordering',
  'categorize',
  'hotspot',
] as const;

export type QuizQuestionType = (typeof QUIZ_QUESTION_TYPES)[number];

export function isQuizQuestionType(raw: unknown): raw is QuizQuestionType {
  return (
    typeof raw === 'string' &&
    (QUIZ_QUESTION_TYPES as readonly string[]).includes(raw)
  );
}

export interface QuestionTypeMeta {
  type: QuizQuestionType;
  label: string;
  shortLabel: string;
  description: string;
  supportsPartialCredit: boolean;
}

export const QUESTION_TYPE_META: Record<QuizQuestionType, QuestionTypeMeta> = {
  single_choice: {
    type: 'single_choice',
    label: 'Opción múltiple',
    shortLabel: 'Opción única',
    description: 'Una sola respuesta correcta entre varias opciones.',
    supportsPartialCredit: false,
  },
  true_false: {
    type: 'true_false',
    label: 'Verdadero / Falso',
    shortLabel: 'V / F',
    description: 'Respuesta rápida entre Verdadero y Falso.',
    supportsPartialCredit: false,
  },
  multi_select: {
    type: 'multi_select',
    label: 'Selección múltiple',
    shortLabel: 'Varias correctas',
    description: 'Casillas para marcar todas las respuestas verdaderas.',
    supportsPartialCredit: true,
  },
  short_answer: {
    type: 'short_answer',
    label: 'Respuesta corta / numérica',
    shortLabel: 'Respuesta corta',
    description: 'Texto exacto con variantes o número con tolerancia.',
    supportsPartialCredit: false,
  },
  matching: {
    type: 'matching',
    label: 'Relacionar columnas',
    shortLabel: 'Columnas',
    description: 'Empareja conceptos con la columna derecha barajada.',
    supportsPartialCredit: true,
  },
  fill_blanks: {
    type: 'fill_blanks',
    label: 'Colocar palabras en huecos',
    shortLabel: 'Completar huecos',
    description: 'Coloca palabras del banco en los espacios del texto.',
    supportsPartialCredit: true,
  },
  ordering: {
    type: 'ordering',
    label: 'Ordenar secuencia',
    shortLabel: 'Ordenar pasos',
    description: 'Acomoda pasos o eventos desordenados en secuencia.',
    supportsPartialCredit: true,
  },
  categorize: {
    type: 'categorize',
    label: 'Clasificar en categorías',
    shortLabel: 'Categorías',
    description: 'Asigna cada tarjeta a su grupo o cubeta correspondiente.',
    supportsPartialCredit: true,
  },
  hotspot: {
    type: 'hotspot',
    label: 'Señalar en imagen',
    shortLabel: 'Hotspot',
    description: 'Toca la zona correcta sobre una imagen externa.',
    supportsPartialCredit: false,
  },
};

// ============================================================================
// Configuraciones almacenadas en `quiz_questions.config` (solo servidor)
// ============================================================================

export type SingleChoiceConfig = Record<string, never>;

export interface TrueFalseConfig {
  correct_value: boolean;
}

export interface MultiSelectOptionConfig {
  id: string;
  label: string;
  is_correct: boolean;
}

export interface MultiSelectConfig {
  options: MultiSelectOptionConfig[];
}

export interface ShortAnswerTextConfig {
  mode: 'text';
  accepted_answers: string[];
  case_sensitive: boolean;
  ignore_accents: boolean;
}

export interface ShortAnswerNumberConfig {
  mode: 'number';
  expected_number: number;
  tolerance: number;
}

export type ShortAnswerConfig = ShortAnswerTextConfig | ShortAnswerNumberConfig;

export interface MatchingPairConfig {
  id: string;
  left_id: string;
  left: string;
  right_id: string;
  right: string;
}

export interface MatchingConfig {
  pairs: MatchingPairConfig[];
}

export interface FillBlankSlotConfig {
  slot_id: string;
  answer: string;
}

export interface FillBlankWordConfig {
  id: string;
  label: string;
  is_distractor: boolean;
}

export interface FillBlanksConfig {
  template: string;
  blanks: FillBlankSlotConfig[];
  word_bank: FillBlankWordConfig[];
}

export interface OrderingItemConfig {
  id: string;
  label: string;
}

export interface OrderingConfig {
  items: OrderingItemConfig[];
}

export interface CategorizeBucketConfig {
  id: string;
  label: string;
}

export interface CategorizeItemConfig {
  id: string;
  label: string;
  category_id: string;
}

export interface CategorizeConfig {
  categories: CategorizeBucketConfig[];
  items: CategorizeItemConfig[];
}

export interface HotspotRectZone {
  shape: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HotspotCircleZone {
  shape: 'circle';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export type HotspotZone = HotspotRectZone | HotspotCircleZone;

export interface HotspotConfig {
  image_url: string;
  zone: HotspotZone;
}

export type QuizQuestionConfig =
  | SingleChoiceConfig
  | TrueFalseConfig
  | MultiSelectConfig
  | ShortAnswerConfig
  | MatchingConfig
  | FillBlanksConfig
  | OrderingConfig
  | CategorizeConfig
  | HotspotConfig
  | Record<string, unknown>;

// ============================================================================
// Payloads públicos enviados al estudiante (SIN respuestas correctas)
// ============================================================================

export type SingleChoicePublicConfig = Record<string, never>;

export type TrueFalsePublicConfig = Record<string, never>;

export interface MultiSelectPublicConfig {
  options: Array<{ id: string; label: string }>;
}

export interface ShortAnswerPublicConfig {
  mode: 'text' | 'number';
}

export interface MatchingPublicConfig {
  left_items: Array<{ id: string; label: string }>;
  right_items: Array<{ id: string; label: string }>;
}

export interface FillBlanksPublicConfig {
  template: string;
  slot_ids: string[];
  word_bank: Array<{ id: string; label: string }>;
}

export interface OrderingPublicConfig {
  items: Array<{ id: string; label: string }>;
}

export interface CategorizePublicConfig {
  categories: Array<{ id: string; label: string }>;
  items: Array<{ id: string; label: string }>;
}

export interface HotspotPublicConfig {
  image_url: string;
}

export type QuizQuestionPublicConfig =
  | SingleChoicePublicConfig
  | TrueFalsePublicConfig
  | MultiSelectPublicConfig
  | ShortAnswerPublicConfig
  | MatchingPublicConfig
  | FillBlanksPublicConfig
  | OrderingPublicConfig
  | CategorizePublicConfig
  | HotspotPublicConfig;

// ============================================================================
// Respuestas del estudiante (`quiz_submissions.answers`)
// ============================================================================

export interface SingleChoiceAnswer {
  option_id: string;
}

export interface TrueFalseAnswer {
  value: boolean;
}

export interface MultiSelectAnswer {
  option_ids: string[];
}

export interface ShortAnswerAnswer {
  value: string;
}

export interface MatchingAnswer {
  matches: Record<string, string>; // left_id -> right_id
}

export interface FillBlanksAnswer {
  placements: Record<string, string>; // slot_id -> word_id
}

export interface OrderingAnswer {
  ordered_ids: string[];
}

export interface CategorizeAnswer {
  assignments: Record<string, string>; // item_id -> category_id
}

export interface HotspotAnswer {
  x: number;
  y: number;
}

export type StudentQuestionAnswer =
  | SingleChoiceAnswer
  | TrueFalseAnswer
  | MultiSelectAnswer
  | ShortAnswerAnswer
  | MatchingAnswer
  | FillBlanksAnswer
  | OrderingAnswer
  | CategorizeAnswer
  | HotspotAnswer;

/**
 * Mapa persistido en `quiz_submissions.answers`.
 * Acepta `string` plano legado (option_id de `single_choice`) por retrocompatibilidad.
 */
export type StoredQuizAnswers = Record<string, StudentQuestionAnswer | string>;

// ============================================================================
// Detalle estructurado de revisión por tipo (Dashboard Post-Quiz / Modo Repaso)
// ============================================================================

export type QuestionReviewDetail =
  | {
      question_type: 'single_choice';
      selected_option_id: string | null;
      selected_option_label: string | null;
      correct_option_id: string;
      correct_option_label: string;
    }
  | {
      question_type: 'true_false';
      selected_value: boolean | null;
      correct_value: boolean;
    }
  | {
      question_type: 'multi_select';
      options: Array<{
        id: string;
        label: string;
        is_correct: boolean;
        selected: boolean;
      }>;
    }
  | {
      question_type: 'short_answer';
      mode: 'text' | 'number';
      student_value: string | null;
      accepted_answers?: string[];
      expected_number?: number;
      tolerance?: number;
    }
  | {
      question_type: 'matching';
      pairs: Array<{
        left_id: string;
        left_label: string;
        correct_right_label: string;
        selected_right_label: string | null;
        is_correct: boolean;
      }>;
    }
  | {
      question_type: 'fill_blanks';
      template: string;
      slots: Array<{
        slot_id: string;
        correct_label: string;
        selected_label: string | null;
        is_correct: boolean;
      }>;
    }
  | {
      question_type: 'ordering';
      correct_items: Array<{ id: string; label: string }>;
      student_items: Array<{
        id: string;
        label: string;
        is_correct_position: boolean;
      }>;
      answered: boolean;
    }
  | {
      question_type: 'categorize';
      categories: Array<{ id: string; label: string }>;
      items: Array<{
        id: string;
        label: string;
        correct_category_id: string;
        correct_category_label: string;
        selected_category_id: string | null;
        selected_category_label: string | null;
        is_correct: boolean;
      }>;
    }
  | {
      question_type: 'hotspot';
      image_url: string;
      zone: HotspotZone;
      student_point: { x: number; y: number } | null;
    };
