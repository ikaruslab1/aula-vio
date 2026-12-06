import assert from 'node:assert/strict';
import test from 'node:test';

import { parseGoogleSlidesShareUrl } from '../src/lib/google-slides.ts';
import { signSessionToken, verifySessionToken } from '../src/lib/jwt.ts';
import { validateQuizPayload, toPublicQuiz } from '../src/lib/quiz-queries.ts';
import { serializeReportsToCsvUtf8Bom } from '../src/lib/reports.ts';
import { getAccessibleForegroundForHex } from '../src/lib/theme.ts';
import {
  getMexicoDateISO,
  hasSessionSchedulePassedInMexico,
  isSessionInReviewMode,
  isSessionTodayInMexico,
} from '../src/lib/timezone.ts';
import {
  isProfessorAccountNumber,
  isValidStudentAccountNumber,
  timingSafeStringEqual,
  validateLoginAccountFormat,
} from '../src/lib/validation.ts';

process.env.JWT_SECRET = 'secreto_de_pruebas_automatizadas_unam_2026_seguro';
process.env.PROFESSOR_PIN = '3130';

test('Validación estricta de cuentas UNAM (9 dígitos y excepción docente 922609)', () => {
  assert.equal(isValidStudentAccountNumber('319012345'), true);
  assert.equal(isValidStudentAccountNumber('31901234'), false); // 8 dígitos
  assert.equal(isValidStudentAccountNumber('3190123456'), false); // 10 dígitos
  assert.equal(isValidStudentAccountNumber('31901234A'), false); // letras
  assert.equal(isValidStudentAccountNumber(' 319012345'), false); // espacio inicial
  assert.equal(isValidStudentAccountNumber('319 01234'), false); // espacio intermedio

  assert.equal(isProfessorAccountNumber('922609'), true);
  assert.equal(isProfessorAccountNumber('922608'), false);

  const profCheck = validateLoginAccountFormat('922609');
  assert.equal(profCheck.valid, true);
  assert.equal(profCheck.isProfessor, true);

  const spaceCheck = validateLoginAccountFormat('922609 ');
  assert.equal(spaceCheck.valid, false);

  assert.equal(timingSafeStringEqual('3130', '3130'), true);
  assert.equal(timingSafeStringEqual('3130', '3131'), false);
  assert.equal(timingSafeStringEqual('3130', '313'), false);
});

test('Motor de Google Slides: extrae ID estándar y rechaza enlaces /d/e/2PACX-.../pub', () => {
  const validEdit = parseGoogleSlidesShareUrl(
    'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/edit?usp=sharing'
  );
  assert.equal(validEdit.valid, true);
  if (validEdit.valid) {
    assert.equal(
      validEdit.presentationId,
      '1AbCdEfGhIjKlMnOpQrStUvWxYz12345'
    );
    assert.equal(
      validEdit.exportPdfUrl,
      'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/export/pdf'
    );
  }

  // Caso borde crítico: enlace "Publicar en la web" debe ser rechazado con aviso claro
  const invalidPublished = parseGoogleSlidesShareUrl(
    'https://docs.google.com/presentation/d/e/2PACX-1vQvExamplePublishedId123456789/pub?start=false'
  );
  assert.equal(invalidPublished.valid, false);
  if (!invalidPublished.valid) {
    assert.match(invalidPublished.error, /Publicar en la web/i);
  }
});

test('Zona horaria America/Mexico_City: detección de Hoy, horario vencido y modo repaso', () => {
  // 2026-12-06T20:30:00Z = 14:30:00 en America/Mexico_City (UTC-6)
  const sampleNow = new Date('2026-12-06T20:30:00.000Z');
  assert.equal(getMexicoDateISO(sampleNow), '2026-12-06');
  assert.equal(isSessionTodayInMexico('2026-12-06', sampleNow), true);
  assert.equal(isSessionTodayInMexico('2026-12-07', sampleNow), false);

  // Sesión que terminó a las 13:00 CDMX ya pasó a las 14:30 CDMX
  assert.equal(
    hasSessionSchedulePassedInMexico('2026-12-06', '13:00:00', sampleNow),
    true
  );
  // Sesión que termina a las 16:00 CDMX aún NO ha pasado a las 14:30 CDMX
  assert.equal(
    hasSessionSchedulePassedInMexico('2026-12-06', '16:00:00', sampleNow),
    false
  );

  // Interruptor manual is_live prevalece aunque haya pasado la hora programada
  assert.equal(
    isSessionInReviewMode(
      {
        is_live: true,
        has_ended: false,
        session_date: '2026-12-06',
        end_time: '13:00:00',
      },
      sampleNow
    ),
    false
  );

  // Sesión pasada y no en vivo entra en modo repaso
  assert.equal(
    isSessionInReviewMode(
      {
        is_live: false,
        has_ended: false,
        session_date: '2026-12-06',
        end_time: '13:00:00',
      },
      sampleNow
    ),
    true
  );
});

test('JWT HTTP-only (jose): firma, verificación y rechazo de manipulación', async () => {
  const token = await signSessionToken({
    userId: '11111111-2222-3333-4444-555555555555',
    accountNumber: '922609',
    role: 'professor',
  });

  const verified = await verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.sub, '11111111-2222-3333-4444-555555555555');
  assert.equal(verified.accountNumber, '922609');
  assert.equal(verified.role, 'professor');

  // Manipular un carácter de la firma debe invalidar el JWT
  const tampered = `${token.slice(0, -2)}ab`;
  const rejected = await verifySessionToken(tampered);
  assert.equal(rejected, null);
});

test('Reglas de negocio de Quizzes: exactamente 1 respuesta correcta y ocultamiento en vista pública', () => {
  const twoCorrect = validateQuizPayload({
    title: 'Quiz inválido',
    after_slide_index: 2,
    time_limit_seconds: 60,
    questions: [
      {
        prompt: '¿Pregunta con dos correctas?',
        options: [
          { label: 'Opción A', is_correct: true },
          { label: 'Opción B', is_correct: true },
        ],
      },
    ],
  });
  assert.equal(twoCorrect.valid, false);

  const validQuiz = validateQuizPayload({
    title: 'Quiz Unidad 1',
    after_slide_index: 3,
    time_limit_seconds: 45,
    questions: [
      {
        prompt: '¿Qué principio rige la jerarquía tipográfica?',
        options: [
          { label: 'Contraste y escala', is_correct: true },
          { label: 'Saturación aleatoria', is_correct: false },
        ],
      },
    ],
  });
  assert.equal(validQuiz.valid, true);

  // Verificar que toPublicQuiz jamás filtre is_correct al cliente estudiante durante fase activa
  const sanitized = toPublicQuiz({
    id: 'q1',
    session_id: 's1',
    after_slide_index: 3,
    title: 'Quiz',
    time_limit_seconds: 45,
    sort_order: 0,
    was_triggered: true,
    created_at: new Date().toISOString(),
    questions: [
      {
        id: 'qq1',
        quiz_id: 'q1',
        prompt: 'Pregunta',
        sort_order: 0,
        options: [
          {
            id: 'opt1',
            question_id: 'qq1',
            label: 'Correcta',
            is_correct: true,
            sort_order: 0,
          },
          {
            id: 'opt2',
            question_id: 'qq1',
            label: 'Incorrecta',
            is_correct: false,
            sort_order: 1,
          },
        ],
      },
    ],
  });

  assert.equal('is_correct' in sanitized.questions[0].options[0], false);
});

test('Contraste accesible sobre --subject-accent y exportación CSV UTF-8 con BOM', () => {
  // Amarillo brillante requiere texto oscuro; azul profundo requiere texto blanco
  assert.equal(getAccessibleForegroundForHex('#FACC15'), '#090A0F');
  assert.equal(getAccessibleForegroundForHex('#1D4ED8'), '#FFFFFF');

  const csv = serializeReportsToCsvUtf8Bom([
    {
      student_id: 'st-1',
      account_number: '319098765',
      first_name: 'María José',
      paternal_surname: 'Hernández',
      maternal_surname: 'Muñoz',
      full_name: 'María José Hernández Muñoz',
      group_code: '1501',
      quizzes_answered: 3,
      average_score_percentage: 91.67,
      total_correct_answers: 11,
      total_questions_answered: 12,
      average_elapsed_ms: 14250,
      chat_participations: 4,
      hand_raises_count: 2,
    },
  ]);

  // Debe iniciar con UTF-8 BOM (\uFEFF) y preservar acentos/eñes
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /Hernández,Muñoz,María José/);
  assert.match(csv, /14\.25/);
});
