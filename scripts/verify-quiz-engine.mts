import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCorrectAnswerSummary,
  buildPersonalQuestionReview,
  gradeQuestion,
  gradeQuizSubmission,
  parseFillBlanksEditorText,
  toPublicQuiz,
  validateQuizPayload,
} from '../src/lib/quiz-engine/index.ts';
import {
  formatPoints,
  normalizeTextAnswer,
  parseNumericAnswerEsMx,
  seededDerangement,
  seededShuffle,
} from '../src/lib/quiz-engine/shuffle.ts';
import type {
  FillBlanksConfig,
  MatchingConfig,
  QuizFull,
} from '../src/types/database.ts';

test('seededDerangement garantiza 0 elementos en su posición original para N=2..10', () => {
  for (let n = 2; n <= 10; n++) {
    const items = Array.from({ length: n }, (_, i) => `item-${i}`);
    for (let trial = 0; trial < 25; trial++) {
      const result = seededDerangement(items, `seed-${n}-${trial}`);
      assert.equal(result.length, n);
      assert.deepEqual([...result].sort(), [...items].sort());
      for (let i = 0; i < n; i++) {
        assert.notEqual(
          result[i],
          items[i],
          `Punto fijo en índice ${i} para N=${n} (trial=${trial})`
        );
      }
    }
  }

  assert.deepEqual(
    seededShuffle(['a', 'b', 'c', 'd'], 'fixed-seed'),
    seededShuffle(['a', 'b', 'c', 'd'], 'fixed-seed')
  );
});

test('parseNumericAnswerEsMx maneja miles mexicanos, decimales con coma/punto y entradas inválidas', () => {
  assert.equal(parseNumericAnswerEsMx('1,600'), 1600);
  assert.equal(parseNumericAnswerEsMx('-12,500'), -12500);
  assert.equal(parseNumericAnswerEsMx('1,250.5'), 1250.5);
  assert.equal(parseNumericAnswerEsMx('1.250,5'), 1250.5);
  assert.equal(parseNumericAnswerEsMx('1,000,000'), 1000000);
  assert.equal(parseNumericAnswerEsMx('1 600'), 1600);
  assert.equal(parseNumericAnswerEsMx('3,14'), 3.14);
  assert.equal(parseNumericAnswerEsMx('0,5'), 0.5);
  assert.equal(parseNumericAnswerEsMx('42.75'), 42.75);
  assert.equal(parseNumericAnswerEsMx(''), null);
  assert.equal(parseNumericAnswerEsMx('   '), null);
  assert.equal(parseNumericAnswerEsMx('abc'), null);
  assert.equal(parseNumericAnswerEsMx('Infinity'), null);
  assert.equal(parseNumericAnswerEsMx('NaN'), null);
});

test('normalizeTextAnswer y formatPoints', () => {
  assert.equal(
    normalizeTextAnswer('  Árbol   de  Decisión ', {
      caseSensitive: false,
      ignoreAccents: true,
    }),
    'arbol de decision'
  );
  assert.equal(
    normalizeTextAnswer('Árbol', {
      caseSensitive: true,
      ignoreAccents: false,
    }),
    'Árbol'
  );
  assert.equal(formatPoints(4), '4');
  assert.equal(formatPoints(4.5), '4.5');
  assert.equal(formatPoints(4.25), '4.25');
  assert.equal(formatPoints(4.001), '4');
  assert.equal(formatPoints(0), '0');
});

test('validateQuizPayload valida los 9 tipos, rechaza casos inválidos y mantiene retrocompatibilidad', () => {
  // Legacy sin question_type => single_choice
  const legacy = validateQuizPayload({
    title: 'Quiz legado',
    after_slide_index: 1,
    time_limit_seconds: 60,
    questions: [
      {
        prompt: 'Pregunta clásica',
        options: [
          { label: 'Sí', is_correct: true },
          { label: 'No', is_correct: false },
        ],
      },
    ],
  });
  assert.equal(legacy.valid, true);
  if (legacy.valid) {
    assert.equal(legacy.questions[0].question_type, 'single_choice');
  }

  // Tipo inválido
  const badType = validateQuizPayload({
    title: 'Bad',
    after_slide_index: 1,
    time_limit_seconds: 60,
    questions: [{ prompt: 'P', question_type: 'essay', config: {} }],
  });
  assert.equal(badType.valid, false);

  // Hotspot con protocolo javascript: rechazado
  const badHotspotUrl = validateQuizPayload({
    title: 'Bad Hotspot',
    after_slide_index: 1,
    time_limit_seconds: 60,
    questions: [
      {
        prompt: 'Señala',
        question_type: 'hotspot',
        config: {
          image_url: 'javascript:alert(1)',
          zone: { shape: 'rect', x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
        },
      },
    ],
  });
  assert.equal(badHotspotUrl.valid, false);

  // Hotspot con zona diminuta rechazado
  const badHotspotArea = validateQuizPayload({
    title: 'Small Hotspot',
    after_slide_index: 1,
    time_limit_seconds: 60,
    questions: [
      {
        prompt: 'Señala',
        question_type: 'hotspot',
        config: {
          image_url: 'https://example.com/diagram.png',
          zone: { shape: 'rect', x: 0.1, y: 0.1, width: 0.005, height: 0.2 },
        },
      },
    ],
  });
  assert.equal(badHotspotArea.valid, false);

  // Quiz mixto válido con los 9 tipos
  const parsedBlanks = parseFillBlanksEditorText(
    'El {{sol}} calienta porque el {{sol}} emite {{luz}}.',
    ['luna']
  );

  const mixed = validateQuizPayload({
    title: 'Quiz completo 9 tipos',
    after_slide_index: 2,
    time_limit_seconds: 120,
    questions: [
      {
        prompt: 'Single choice',
        question_type: 'single_choice',
        options: [
          { label: 'Correcta', is_correct: true },
          { label: 'Incorrecta', is_correct: false },
        ],
      },
      {
        prompt: '¿La Tierra orbita al Sol?',
        question_type: 'true_false',
        config: { correct_value: true },
      },
      {
        prompt: 'Selecciona números primos',
        question_type: 'multi_select',
        config: {
          options: [
            { label: '2', is_correct: true },
            { label: '3', is_correct: true },
            { label: '4', is_correct: false },
            { label: '6', is_correct: false },
          ],
        },
      },
      {
        prompt: '¿Cuánto es 40 x 40?',
        question_type: 'short_answer',
        config: { mode: 'number', expected_number: 1600, tolerance: 0 },
      },
      {
        prompt: 'Relaciona capitales',
        question_type: 'matching',
        config: {
          pairs: [
            { left: 'México', right: 'CDMX' },
            { left: 'Francia', right: 'París' },
            { left: 'Japón', right: 'Tokio' },
          ],
        },
      },
      {
        prompt: 'Completa la frase',
        question_type: 'fill_blanks',
        config: parsedBlanks,
      },
      {
        prompt: 'Ordena la receta',
        question_type: 'ordering',
        config: {
          items: [
            { label: 'Amasar' },
            { label: 'Fermentar' },
            { label: 'Hornear' },
          ],
        },
      },
      {
        prompt: 'Clasifica animales',
        question_type: 'categorize',
        config: {
          categories: [
            { id: 'cat-m', label: 'Mamíferos' },
            { id: 'cat-a', label: 'Aves' },
          ],
          items: [
            { label: 'Ballena', category_id: 'cat-m' },
            { label: 'Águila', category_id: 'cat-a' },
          ],
        },
      },
      {
        prompt: 'Señala el objetivo',
        question_type: 'hotspot',
        config: {
          image_url: 'https://example.com/foto.jpg',
          zone: { shape: 'circle', cx: 0.5, cy: 0.5, rx: 0.1, ry: 0.2 },
        },
      },
    ],
  });

  assert.equal(mixed.valid, true);
  if (mixed.valid) {
    assert.equal(mixed.questions.length, 9);
    const matchingCfg = mixed.questions[4].config as MatchingConfig;
    for (const pair of matchingCfg.pairs) {
      assert.ok(pair.left_id && pair.right_id);
      assert.notEqual(pair.left_id, pair.right_id);
    }
  }
});

function buildNineTypeQuizFixture(): QuizFull {
  const blanksCfg: FillBlanksConfig = {
    template: 'El {{s1}} brilla porque el {{s2}} emite luz.',
    blanks: [
      { slot_id: 's1', answer: 'sol' },
      { slot_id: 's2', answer: 'sol' },
    ],
    word_bank: [
      { id: 'w1', label: 'sol', is_distractor: false },
      { id: 'w2', label: 'sol', is_distractor: false },
      { id: 'w3', label: 'luna', is_distractor: true },
    ],
  };

  return {
    id: 'quiz-9',
    session_id: 'sess-1',
    after_slide_index: 1,
    title: 'Quiz 9 Tipos',
    time_limit_seconds: 120,
    sort_order: 0,
    was_triggered: true,
    created_at: '2026-12-12T10:00:00.000Z',
    questions: [
      {
        id: 'q-sc',
        quiz_id: 'quiz-9',
        prompt: 'Opción múltiple',
        question_type: 'single_choice',
        config: {},
        sort_order: 0,
        options: [
          {
            id: 'opt-ok',
            question_id: 'q-sc',
            label: 'Correcta',
            is_correct: true,
            sort_order: 0,
          },
          {
            id: 'opt-bad',
            question_id: 'q-sc',
            label: 'Incorrecta',
            is_correct: false,
            sort_order: 1,
          },
        ],
      },
      {
        id: 'q-tf',
        quiz_id: 'quiz-9',
        prompt: 'Verdadero o Falso',
        question_type: 'true_false',
        config: { correct_value: false },
        sort_order: 1,
        options: [],
      },
      {
        id: 'q-ms',
        quiz_id: 'quiz-9',
        prompt: 'Selección múltiple',
        question_type: 'multi_select',
        config: {
          options: [
            { id: 'ms-1', label: 'A', is_correct: true },
            { id: 'ms-2', label: 'B', is_correct: true },
            { id: 'ms-3', label: 'C', is_correct: false },
            { id: 'ms-4', label: 'D', is_correct: false },
          ],
        },
        sort_order: 2,
        options: [],
      },
      {
        id: 'q-sa-num',
        quiz_id: 'quiz-9',
        prompt: 'Respuesta numérica',
        question_type: 'short_answer',
        config: { mode: 'number', expected_number: 1600, tolerance: 0.5 },
        sort_order: 3,
        options: [],
      },
      {
        id: 'q-sa-txt',
        quiz_id: 'quiz-9',
        prompt: 'Respuesta texto',
        question_type: 'short_answer',
        config: {
          mode: 'text',
          accepted_answers: ['Fotosíntesis'],
          case_sensitive: false,
          ignore_accents: true,
        },
        sort_order: 4,
        options: [],
      },
      {
        id: 'q-match',
        quiz_id: 'quiz-9',
        prompt: 'Relacionar columnas',
        question_type: 'matching',
        config: {
          pairs: [
            { id: 'p1', left_id: 'l1', left: 'Uno', right_id: 'r1', right: '1' },
            { id: 'p2', left_id: 'l2', left: 'Dos', right_id: 'r2', right: '2' },
            { id: 'p3', left_id: 'l3', left: 'Tres', right_id: 'r3', right: '3' },
            { id: 'p4', left_id: 'l4', left: 'Cuatro', right_id: 'r4', right: '4' },
          ],
        },
        sort_order: 5,
        options: [],
      },
      {
        id: 'q-blanks',
        quiz_id: 'quiz-9',
        prompt: 'Completar huecos',
        question_type: 'fill_blanks',
        config: blanksCfg,
        sort_order: 6,
        options: [],
      },
      {
        id: 'q-order',
        quiz_id: 'quiz-9',
        prompt: 'Ordenar pasos',
        question_type: 'ordering',
        config: {
          items: [
            { id: 'o1', label: 'Paso 1' },
            { id: 'o2', label: 'Paso 2' },
            { id: 'o3', label: 'Paso 3' },
            { id: 'o4', label: 'Paso 4' },
          ],
        },
        sort_order: 7,
        options: [],
      },
      {
        id: 'q-cat',
        quiz_id: 'quiz-9',
        prompt: 'Clasificar',
        question_type: 'categorize',
        config: {
          categories: [
            { id: 'c1', label: 'Frutas' },
            { id: 'c2', label: 'Verduras' },
          ],
          items: [
            { id: 'ci1', label: 'Manzana', category_id: 'c1' },
            { id: 'ci2', label: 'Pera', category_id: 'c1' },
            { id: 'ci3', label: 'Espinaca', category_id: 'c2' },
            { id: 'ci4', label: 'Brócoli', category_id: 'c2' },
          ],
        },
        sort_order: 8,
        options: [],
      },
      {
        id: 'q-hot',
        quiz_id: 'quiz-9',
        prompt: 'Hotspot círculo',
        question_type: 'hotspot',
        config: {
          image_url: 'https://example.com/cell.png',
          zone: { shape: 'circle', cx: 0.5, cy: 0.5, rx: 0.1, ry: 0.2 },
        },
        sort_order: 9,
        options: [],
      },
    ],
  };
}

test('toPublicQuiz jamás filtra respuestas correctas y aplica derangement en ordering/matching', () => {
  const full = buildNineTypeQuizFixture();
  const pub = toPublicQuiz(full, 'quiz-9:2026-12-12T10:00:00Z');
  const serialized = JSON.stringify(pub);

  for (const forbidden of [
    'is_correct',
    'correct_value',
    'accepted_answers',
    'expected_number',
    'tolerance',
    'is_distractor',
    'category_id',
    '"zone"',
  ]) {
    assert.equal(
      serialized.includes(forbidden),
      false,
      `El payload público filtró el campo prohibido: ${forbidden}`
    );
  }

  // Ordering derangement: 0 items en su índice original
  const pubOrder = pub.questions.find((q) => q.id === 'q-order')!;
  const origOrder = full.questions.find((q) => q.id === 'q-order')!;
  const pubItems = (pubOrder.public_config as { items: Array<{ id: string }> }).items;
  const origItems = (origOrder.config as { items: Array<{ id: string }> }).items;
  for (let i = 0; i < origItems.length; i++) {
    assert.notEqual(pubItems[i].id, origItems[i].id);
  }

  // Matching left/right IDs completamente disjuntos
  const pubMatch = pub.questions.find((q) => q.id === 'q-match')!;
  const matchCfg = pubMatch.public_config as {
    left_items: Array<{ id: string }>;
    right_items: Array<{ id: string }>;
  };
  const leftSet = new Set(matchCfg.left_items.map((x) => x.id));
  for (const r of matchCfg.right_items) {
    assert.equal(leftSet.has(r.id), false);
  }
});

test('gradeQuestion y gradeQuizSubmission: puntaje parcial, anti-trampa, palabras repetidas y legado', () => {
  const full = buildNineTypeQuizFixture();
  const byId = new Map(full.questions.map((q) => [q.id, q]));

  // Single choice: objeto nuevo y string legado
  assert.equal(gradeQuestion(byId.get('q-sc')!, { option_id: 'opt-ok' }).score, 1);
  assert.equal(gradeQuestion(byId.get('q-sc')!, 'opt-ok').score, 1);
  assert.equal(gradeQuestion(byId.get('q-sc')!, 'opt-bad').score, 0);

  // True/False
  assert.equal(gradeQuestion(byId.get('q-tf')!, { value: false }).score, 1);
  assert.equal(gradeQuestion(byId.get('q-tf')!, { value: true }).score, 0);

  // Multi-select con penalización de falsos positivos
  assert.equal(
    gradeQuestion(byId.get('q-ms')!, { option_ids: ['ms-1', 'ms-2'] }).score,
    1
  );
  assert.equal(
    gradeQuestion(byId.get('q-ms')!, { option_ids: ['ms-1'] }).score,
    0.5
  );
  assert.equal(
    gradeQuestion(byId.get('q-ms')!, { option_ids: ['ms-1', 'ms-2', 'ms-3'] }).score,
    0.5
  );
  assert.equal(
    gradeQuestion(byId.get('q-ms')!, {
      option_ids: ['ms-1', 'ms-2', 'ms-3', 'ms-4'],
    }).score,
    0
  );

  // Short answer numérico es-MX + tolerancia + texto sin acentos
  assert.equal(gradeQuestion(byId.get('q-sa-num')!, { value: '1,600' }).score, 1);
  assert.equal(gradeQuestion(byId.get('q-sa-num')!, { value: '1600.5' }).score, 1);
  assert.equal(gradeQuestion(byId.get('q-sa-num')!, { value: '1600.6' }).score, 0);
  assert.equal(
    gradeQuestion(byId.get('q-sa-txt')!, { value: '  fotosintesis ' }).score,
    1
  );

  // Matching parcial + anti-trampa (mismo right_id repetido)
  assert.equal(
    gradeQuestion(byId.get('q-match')!, {
      matches: { l1: 'r1', l2: 'r2', l3: 'r3', l4: 'r1' },
    }).score,
    0.75
  );
  assert.equal(
    gradeQuestion(byId.get('q-match')!, {
      matches: { l1: 'r1', l2: 'r1', l3: 'r1', l4: 'r1' },
    }).score,
    0.25
  );

  // Fill blanks: palabras repetidas intercambiables ("sol" en w1 y w2) + anti-trampa (mismo word_id)
  assert.equal(
    gradeQuestion(byId.get('q-blanks')!, {
      placements: { s1: 'w2', s2: 'w1' },
    }).score,
    1
  );
  assert.equal(
    gradeQuestion(byId.get('q-blanks')!, {
      placements: { s1: 'w1', s2: 'w1' },
    }).score,
    0.5
  );

  // Ordering parcial + untouched deranged order = 0 + anti-trampa duplicados
  const pubOrder = toPublicQuiz(full, 'seed-x').questions.find(
    (q) => q.id === 'q-order'
  )!;
  const derangedIds = (
    pubOrder.public_config as { items: Array<{ id: string }> }
  ).items.map((x) => x.id);
  assert.equal(
    gradeQuestion(byId.get('q-order')!, { ordered_ids: derangedIds }).score,
    0
  );
  assert.equal(
    gradeQuestion(byId.get('q-order')!, {
      ordered_ids: ['o1', 'o2', 'o4', 'o3'],
    }).score,
    0.5
  );
  assert.equal(
    gradeQuestion(byId.get('q-order')!, {
      ordered_ids: ['o1', 'o1', 'o1', 'o1'],
    }).score,
    0.25
  );

  // Categorize parcial 3/4 = 0.75
  assert.equal(
    gradeQuestion(byId.get('q-cat')!, {
      assignments: { ci1: 'c1', ci2: 'c1', ci3: 'c2', ci4: 'c1' },
    }).score,
    0.75
  );

  // Hotspot elipse normalizada + coordenadas inválidas
  assert.equal(
    gradeQuestion(byId.get('q-hot')!, { x: 0.55, y: 0.6 }).score,
    1
  );
  assert.equal(
    gradeQuestion(byId.get('q-hot')!, { x: 0.65, y: 0.5 }).score,
    0
  );
  assert.equal(
    gradeQuestion(byId.get('q-hot')!, { x: Number.NaN, y: 0.5 }).score,
    0
  );
  assert.equal(
    gradeQuestion(byId.get('q-hot')!, { x: 1.5, y: 0.5 }).score,
    0
  );

  // Calificación de entrega completa
  const sub = gradeQuizSubmission(full, {
    'q-sc': { option_id: 'opt-ok' }, // 1
    'q-tf': { value: false }, // 1
    'q-ms': { option_ids: ['ms-1'] }, // 0.5
    'q-sa-num': { value: '1,600' }, // 1
    'q-sa-txt': { value: 'fotosintesis' }, // 1
    'q-match': { matches: { l1: 'r1', l2: 'r2', l3: 'r3', l4: 'r999' } }, // 0.75
    'q-blanks': { placements: { s1: 'w2', s2: 'w1' } }, // 1
    'q-order': { ordered_ids: ['o1', 'o2', 'o4', 'o3'] }, // 0.5
    'q-cat': { assignments: { ci1: 'c1', ci2: 'c1', ci3: 'c2', ci4: 'c1' } }, // 0.75
    'q-hot': { x: 0.5, y: 0.5 }, // 1
  });

  // Total = 1 + 1 + 0.5 + 1 + 1 + 0.75 + 1 + 0.5 + 0.75 + 1 = 8.5 / 10
  assert.equal(sub.earnedPoints, 8.5);
  assert.equal(sub.correctCount, 6);
  assert.equal(sub.totalQuestions, 10);
  assert.equal(sub.scorePercentage, 85);

  // Review & Summary builders para los 9 tipos sin errores
  for (const q of full.questions) {
    const summary = buildCorrectAnswerSummary(q);
    assert.ok(summary.summary.length > 0);
    const review = buildPersonalQuestionReview(
      q,
      sub.cleanAnswers[q.id],
      sub.questionScores[q.id]
    );
    assert.equal(review.question_type, q.question_type);
    assert.equal(review.review_detail.question_type, q.question_type);
  }
});

import { serializeReportsToCsvUtf8Bom } from '../src/lib/reports.ts';
import {
  toPublicQuiz as queriesToPublicQuiz,
  validateQuizPayload as queriesValidateQuizPayload,
} from '../src/lib/quiz-queries.ts';

test('quiz-queries re-exporta motor multi-tipo y CSV exporta puntajes parciales limpios', () => {
  const checked = queriesValidateQuizPayload({
    title: 'Quiz mixto rápido',
    after_slide_index: 1,
    time_limit_seconds: 30,
    questions: [
      {
        prompt: 'Afirmación verdadera',
        question_type: 'true_false',
        config: { correct_value: true },
      },
    ],
  });
  assert.equal(checked.valid, true);

  const pub = queriesToPublicQuiz(buildNineTypeQuizFixture(), 'seed-reexport');
  assert.equal(pub.questions.length, 10);

  const csv = serializeReportsToCsvUtf8Bom([
    {
      student_id: 's1',
      account_number: '319000001',
      first_name: 'Ana',
      paternal_surname: 'López',
      maternal_surname: 'Ruiz',
      full_name: 'Ana López Ruiz',
      group_code: '1501',
      quizzes_answered: 2,
      average_score_percentage: 87.5,
      total_earned_points: 8.75,
      total_correct_answers: 7,
      total_questions_answered: 10,
      average_elapsed_ms: 12000,
      chat_participations: 1,
      hand_raises_count: 0,
    },
  ]);
  assert.match(csv, /,8\.75,10,/);
});

test('Regresiones de auditoría: ordering sin compactación, hotspot null/"" y single_choice válido', () => {
  const full = buildNineTypeQuizFixture();

  // Ordering: prefijar un ID inválido o duplicar el primero NO debe desplazar posiciones ni inflar puntaje
  const shiftedInvalid = gradeQuizSubmission(full, {
    'q-order': { ordered_ids: ['invalid', 'o1', 'o2', 'o3', 'o4'] },
  });
  assert.equal(shiftedInvalid.questionScores['q-order'], 0);

  const duplicatedFirst = gradeQuizSubmission(full, {
    'q-order': { ordered_ids: ['o1', 'o1', 'o2', 'o3'] },
  });
  assert.equal(duplicatedFirst.questionScores['q-order'], 0.25);

  // Hotspot: null, "" o booleanos jamás se coaccionan a 0
  const topLeftHotspotQuiz: QuizFull = {
    ...full,
    questions: [
      {
        id: 'q-hot-tl',
        quiz_id: 'quiz-9',
        prompt: 'Esquina superior izquierda',
        question_type: 'hotspot',
        config: {
          image_url: 'https://example.com/map.png',
          zone: { shape: 'rect', x: 0, y: 0, width: 0.2, height: 0.2 },
        },
        sort_order: 0,
        options: [],
      },
    ],
  };
  const nullHotspot = gradeQuizSubmission(topLeftHotspotQuiz, {
    'q-hot-tl': { x: null, y: null },
  });
  assert.equal(nullHotspot.questionScores['q-hot-tl'], 0);
  assert.equal(nullHotspot.cleanAnswers['q-hot-tl'], undefined);

  const emptyHotspot = gradeQuizSubmission(topLeftHotspotQuiz, {
    'q-hot-tl': { x: '', y: '' },
  });
  assert.equal(emptyHotspot.questionScores['q-hot-tl'], 0);

  // Validación estricta: short_answer numérico con "" o null es rechazado (no se vuelve 0)
  const emptyExpectedNum = validateQuizPayload({
    title: 'Numérico vacío',
    after_slide_index: 1,
    time_limit_seconds: 60,
    questions: [
      {
        prompt: 'Número',
        question_type: 'short_answer',
        config: { mode: 'number', expected_number: '', tolerance: 0 },
      },
    ],
  });
  assert.equal(emptyExpectedNum.valid, false);

  // single_choice rechaza option_id arbitrario inexistente al sanitizar
  const badSingle = gradeQuizSubmission(full, {
    'q-sc': { option_id: 'no-existe-en-esta-pregunta' },
  });
  assert.equal(badSingle.cleanAnswers['q-sc'], undefined);
  assert.equal(badSingle.questionScores['q-sc'], 0);
});
