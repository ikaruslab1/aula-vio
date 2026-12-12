import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatPoints,
  normalizeTextAnswer,
  parseNumericAnswerEsMx,
  seededDerangement,
  seededShuffle,
} from '../src/lib/quiz-engine/shuffle.ts';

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
