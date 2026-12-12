import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import {
  computeQuestionCoins,
  computeQuizReward,
  normalizeTransferNote,
  validateGiftNote,
} from '../src/lib/economy/reward.ts';
import { validateQuizPayload } from '../src/lib/quiz-engine/validate.ts';
import {
  buildQuizResultsDashboard,
  fetchSingleQuizFull,
} from '../src/lib/quiz-queries.ts';
import {
  fetchProfessorBalances,
  fetchProfessorLedgerPage,
  fetchStudentWalletPage,
  searchTransferRecipients,
} from '../src/lib/economy/queries.ts';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  throw new Error(
    'Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno (.env.local).'
  );
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const TEST_ACCOUNTS = ['999999901', '999999902'] as const;

async function runUnitChecks() {
  // Fórmula TS por pregunta
  assert.equal(computeQuestionCoins(1, 10), 10);
  assert.equal(computeQuestionCoins(0.5, 10), 5);
  assert.equal(computeQuestionCoins(0.33, 10), 3);
  assert.equal(computeQuestionCoins(0, 10), 0);
  assert.equal(computeQuestionCoins(-0.2, 10), 0);
  assert.equal(computeQuestionCoins(1, 0), 0);

  // Fórmula TS de quiz (paridad exacta con SQL)
  const r1 = computeQuizReward({ q1: 1, q2: 0.5, q3: 0.33, q4: 0 }, 10);
  assert.equal(r1.totalCoins, 18);
  assert.equal(r1.correctCount, 1);
  assert.equal(r1.partialCount, 2);

  // Fallback pre-0005
  const rFallback = computeQuizReward({}, 10, 2);
  assert.equal(rFallback.totalCoins, 20);
  assert.equal(rFallback.correctCount, 2);
  assert.equal(rFallback.partialCount, 0);

  // Notas
  assert.equal(normalizeTransferNote('   '), null);
  assert.equal(normalizeTransferNote(' Hola '), 'Hola');
  assert.equal(validateGiftNote('   ').valid, false);
  assert.equal(validateGiftNote(' Buen trabajo ').valid, true);

  // Validación de payload de quiz
  const basePayload = {
    title: 'Quiz Test',
    after_slide_index: 1,
    time_limit_seconds: 60,
    questions: [
      { prompt: 'P1', question_type: 'true_false', config: { correct_value: true } },
    ],
  };
  const vDefault = validateQuizPayload(basePayload);
  assert.equal(vDefault.valid, true);
  if (vDefault.valid) assert.equal(vDefault.coins_per_correct, 10);

  const vCustom = validateQuizPayload({ ...basePayload, coins_per_correct: 25 });
  assert.equal(vCustom.valid, true);
  if (vCustom.valid) assert.equal(vCustom.coins_per_correct, 25);

  const vNeg = validateQuizPayload({ ...basePayload, coins_per_correct: -1 });
  assert.equal(vNeg.valid, false);

  const vTooHigh = validateQuizPayload({ ...basePayload, coins_per_correct: 1001 });
  assert.equal(vTooHigh.valid, false);
}

async function main() {
  await runUnitChecks();
  let subjectId: string | null = null;
  let studentAId: string | null = null;
  let studentBId: string | null = null;

  try {
    // Limpieza defensiva previa por si quedó algo de una corrida interrumpida
    await supabase.from('users').delete().in('account_number', [...TEST_ACCOUNTS]);

    // 1. Obtener profesor titular
    const { data: prof, error: profErr } = await supabase
      .from('users')
      .select('id')
      .eq('role', 'professor')
      .limit(1)
      .single<{ id: string }>();
    assert.equal(profErr, null, `Error cargando profesor: ${profErr?.message}`);
    assert.ok(prof?.id, 'Debe existir un usuario profesor.');

    // 2. Crear 2 estudiantes temporales
    const { data: createdUsers, error: usersErr } = await supabase
      .from('users')
      .insert([
        {
          account_number: TEST_ACCOUNTS[0],
          first_name: 'Prueba',
          paternal_surname: 'Economia',
          maternal_surname: 'Uno',
          group_code: 'TEST_ECO',
          role: 'student',
        },
        {
          account_number: TEST_ACCOUNTS[1],
          first_name: 'Prueba',
          paternal_surname: 'Economia',
          maternal_surname: 'Dos',
          group_code: 'TEST_ECO',
          role: 'student',
        },
      ])
      .select('id, account_number');
    assert.equal(usersErr, null, `Error creando alumnos de prueba: ${usersErr?.message}`);
    assert.equal(createdUsers?.length, 2);

    studentAId = createdUsers.find((u) => u.account_number === TEST_ACCOUNTS[0])!.id;
    studentBId = createdUsers.find((u) => u.account_number === TEST_ACCOUNTS[1])!.id;

    // 3. Crear materia, sesión y quiz temporales (via save_quiz_atomic de 8 parámetros)
    const { data: subj, error: subjErr } = await supabase
      .from('subjects')
      .insert({
        name: '__TEST_ECO_MATERIA__',
        group_code: 'TEST_ECO',
        schedule_days: ['Lunes'],
        start_time: '09:00',
        end_time: '11:00',
        accent_color: '#3B82F6',
        professor_id: prof.id,
        is_active: false,
      })
      .select('id')
      .single<{ id: string }>();
    assert.equal(subjErr, null, `Error creando materia temporal: ${subjErr?.message}`);
    subjectId = subj.id;

    const { data: sess, error: sessErr } = await supabase
      .from('sessions')
      .insert({
        subject_id: subjectId,
        title: '__TEST_ECO_SESION__',
        session_date: '2026-12-12',
        start_time: '09:00',
        end_time: '11:00',
      })
      .select('id')
      .single<{ id: string }>();
    assert.equal(sessErr, null, `Error creando sesión temporal: ${sessErr?.message}`);

    const { data: quizId, error: quizErr } = await supabase.rpc('save_quiz_atomic', {
      p_quiz_id: null,
      p_session_id: sess.id,
      p_after_slide_index: 1,
      p_title: '__TEST_ECO_QUIZ__',
      p_time_limit_seconds: 60,
      p_sort_order: 0,
      p_questions: [
        {
          prompt: 'Pregunta 1',
          question_type: 'true_false',
          config: { correct_value: true },
        },
      ],
      p_coins_per_correct: 10,
    });
    assert.equal(quizErr, null, `Error en save_quiz_atomic: ${quizErr?.message}`);
    assert.ok(quizId);

    // Verificar consulta sessions -> quizzes desambiguada (regla AGENTS.md)
    const { data: sessionWithQuiz, error: joinErr } = await supabase
      .from('sessions')
      .select('id, quizzes!quizzes_session_id_fkey(id, coins_per_correct)')
      .eq('id', sess.id)
      .single();
    assert.equal(joinErr, null, `Error en join sessions->quizzes: ${joinErr?.message}`);
    assert.ok(sessionWithQuiz);

    // 4. Entrega con puntaje parcial: { q1: 1, q2: 0.5, q3: 0.33, q4: 0 } -> 10 + 5 + 3 + 0 = 18
    const { data: subA, error: subAErr } = await supabase
      .from('quiz_submissions')
      .insert({
        quiz_id: quizId,
        session_id: sess.id,
        student_id: studentAId,
        answers: {},
        question_scores: { q1: 1, q2: 0.5, q3: 0.33, q4: 0 },
        earned_points: 1.83,
        correct_count: 1,
        total_questions: 4,
        score_percentage: 45.75,
        elapsed_ms: 12000,
      })
      .select('id')
      .single<{ id: string }>();
    assert.equal(subAErr, null, `Error insertando subA: ${subAErr?.message}`);

    const { data: awarded1, error: award1Err } = await supabase.rpc(
      'nyancoin_award_submission',
      { p_submission_id: subA.id }
    );
    assert.equal(award1Err, null, `Error en nyancoin_award_submission: ${award1Err?.message}`);
    assert.equal(awarded1, 18, 'Debe otorgar 10 + 5 + 3 + 0 = 18 nyancoins');

    // Idempotencia: segunda llamada devuelve 0
    const { data: awarded2, error: award2Err } = await supabase.rpc(
      'nyancoin_award_submission',
      { p_submission_id: subA.id }
    );
    assert.equal(award2Err, null);
    assert.equal(awarded2, 0, 'Segunda llamada debe ser idempotente y devolver 0');

    // 5. Fallback pre-0005 (question_scores = {}, correct_count = 2 -> 20)
    const { data: subB, error: subBErr } = await supabase
      .from('quiz_submissions')
      .insert({
        quiz_id: quizId,
        session_id: sess.id,
        student_id: studentBId,
        answers: {},
        question_scores: {},
        earned_points: 2,
        correct_count: 2,
        total_questions: 4,
        score_percentage: 50,
        elapsed_ms: 15000,
      })
      .select('id')
      .single<{ id: string }>();
    assert.equal(subBErr, null);

    const { data: awardedB, error: awardBErr } = await supabase.rpc(
      'nyancoin_award_submission',
      { p_submission_id: subB.id }
    );
    assert.equal(awardBErr, null);
    assert.equal(awardedB, 20, 'Fallback pre-0005 debe otorgar 2 * 10 = 20 nyancoins');

    // 5b. Verificar buildQuizResultsDashboard con métricas de nyancoins en vivo
    const loadedQuiz = await fetchSingleQuizFull(supabase, String(quizId));
    assert.ok(loadedQuiz, 'fetchSingleQuizFull debe cargar el quiz temporal');
    assert.equal(loadedQuiz.coins_per_correct, 10);
    const dashboard = await buildQuizResultsDashboard({
      supabase,
      quiz: loadedQuiz,
      studentId: studentAId,
    });
    assert.equal(dashboard.personal?.nyancoins_earned, 18);
    assert.equal(dashboard.personal?.current_balance, 18);
    assert.equal(dashboard.nyancoins_stats?.coins_per_correct, 10);
    assert.equal(dashboard.nyancoins_stats?.total_awarded, 38);
    assert.equal(dashboard.nyancoins_stats?.max_awarded, 20);

    // 6. Transferencia fallida por saldo insuficiente
    const { error: overdraftErr } = await supabase.rpc('nyancoin_transfer', {
      p_from: studentAId,
      p_to: studentBId,
      p_amount: 999,
      p_note: 'Demasiado',
    });
    assert.ok(overdraftErr, 'Debe rechazar transferencia mayor al saldo');
    assert.match(overdraftErr.message, /Saldo insuficiente/i);

    // Transferencia válida A -> B por 8 nyancoins
    const { data: groupId, error: transferErr } = await supabase.rpc('nyancoin_transfer', {
      p_from: studentAId,
      p_to: studentBId,
      p_amount: 8,
      p_note: 'Gracias por los apuntes',
    });
    assert.equal(transferErr, null, `Error en transferencia válida: ${transferErr?.message}`);
    assert.ok(groupId);

    // Comprobar privacidad en metadata de transferencia (sin account_number)
    const { data: transferTxs, error: txErr } = await supabase
      .from('nyancoin_transactions')
      .select('id, kind, amount, metadata')
      .eq('transfer_group_id', groupId);
    assert.equal(txErr, null);
    assert.equal(transferTxs?.length, 2);
    for (const tx of transferTxs ?? []) {
      const metaJson = JSON.stringify(tx.metadata);
      assert.equal(metaJson.includes(TEST_ACCOUNTS[0]), false, 'No debe incluir account_number A');
      assert.equal(metaJson.includes(TEST_ACCOUNTS[1]), false, 'No debe incluir account_number B');
    }

    // 7. Concurrencia: doble gasto (A tiene 10) + transferencias cruzadas sin deadlock
    const [r1, r2, r3] = await Promise.all([
      supabase.rpc('nyancoin_transfer', {
        p_from: studentAId,
        p_to: studentBId,
        p_amount: 10,
        p_note: 'Concurrente 1',
      }),
      supabase.rpc('nyancoin_transfer', {
        p_from: studentAId,
        p_to: studentBId,
        p_amount: 10,
        p_note: 'Concurrente 2',
      }),
      supabase.rpc('nyancoin_transfer', {
        p_from: studentBId,
        p_to: studentAId,
        p_amount: 5,
        p_note: 'Cruzada B->A',
      }),
    ]);

    const { data: walletsAfterConc, error: wErr } = await supabase
      .from('nyancoin_wallets')
      .select('student_id, balance')
      .in('student_id', [studentAId, studentBId]);
    assert.equal(wErr, null);
    const balA = walletsAfterConc!.find((w) => w.student_id === studentAId)!.balance;
    const balB = walletsAfterConc!.find((w) => w.student_id === studentBId)!.balance;
    assert.ok(balA >= 0 && balB >= 0, 'Ningún saldo puede ser negativo');
    assert.equal(balA + balB, 38, 'La suma total de nyancoins debe conservarse (18 + 20 = 38)');
    const succeededAtoB = [r1, r2].filter((r) => !r.error).length;
    assert.ok(succeededAtoB >= 1 && succeededAtoB <= 2);
    assert.equal(r3.error, null, `La transferencia cruzada B->A no debe fallar: ${r3.error?.message}`);

    // 8. Regalo docente: nota vacía falla; nota válida acredita a ambos
    const { error: badGiftErr } = await supabase.rpc('nyancoin_professor_gift', {
      p_professor: prof.id,
      p_student_ids: [studentAId, studentBId],
      p_amount: 15,
      p_note: '   ',
    });
    assert.ok(badGiftErr, 'Regalo docente sin nota debe fallar');

    const { data: giftedCount, error: giftErr } = await supabase.rpc('nyancoin_professor_gift', {
      p_professor: prof.id,
      p_student_ids: [studentAId, studentBId],
      p_amount: 15,
      p_note: 'Participación destacada',
    });
    assert.equal(giftErr, null, `Error en regalo docente: ${giftErr?.message}`);
    assert.equal(giftedCount, 2);

    // 9. Borrar el quiz temporal y verificar que las recompensas e historial persisten
    const { error: delQuizErr } = await supabase.from('quizzes').delete().eq('id', quizId);
    assert.equal(delQuizErr, null);

    const { data: persistedRewards, error: persErr } = await supabase
      .from('nyancoin_transactions')
      .select('id, amount, metadata')
      .eq('student_id', studentAId)
      .eq('kind', 'quiz_reward');
    assert.equal(persErr, null);
    assert.equal(persistedRewards?.length, 1);
    assert.equal(persistedRewards![0].amount, 18);
    assert.equal(
      (persistedRewards![0].metadata as Record<string, unknown>).quiz_title,
      '__TEST_ECO_QUIZ__'
    );

    // 10. Verificar helpers de API (wallet + paginación cursor + recipients sin account_number + panel docente)
    const walletPage1 = await fetchStudentWalletPage(supabase, studentAId, { limit: 2 });
    assert.ok(walletPage1.balance > 0);
    assert.equal(walletPage1.totals.quiz_earned, 18);
    assert.ok(walletPage1.transactions.length === 2);
    assert.ok(walletPage1.next_cursor, 'Debe haber segunda página con limit=2');

    const walletPage2 = await fetchStudentWalletPage(supabase, studentAId, {
      limit: 2,
      cursor: walletPage1.next_cursor,
    });
    const page1Ids = new Set(walletPage1.transactions.map((t) => t.id));
    for (const tx of walletPage2.transactions) {
      assert.equal(page1Ids.has(tx.id), false, 'Cursor compuesto no debe duplicar filas');
    }

    const recipients = await searchTransferRecipients(supabase, studentAId, 'Economia Dos');
    assert.equal(recipients.length, 1);
    assert.equal(recipients[0].id, studentBId);
    assert.equal(recipients[0].group_code, 'TEST_ECO');
    assert.equal('account_number' in recipients[0], false, 'Recipients nunca debe exponer account_number');

    const profBalances = await fetchProfessorBalances(supabase, { group: 'TEST_ECO' });
    assert.equal(profBalances.students.length, 2);
    assert.ok(profBalances.groups.includes('TEST_ECO'));

    const profLedger = await fetchProfessorLedgerPage(supabase, { studentId: studentAId, limit: 10 });
    assert.ok(profLedger.transactions.length >= 3);
    assert.equal(profLedger.transactions[0].student_id, studentAId);

    // 11. Regresión cursor con microsegundos (regalo grupal comparte created_at)
    const ledgerPage1 = await fetchProfessorLedgerPage(supabase, { kind: 'professor_gift', limit: 1 });
    assert.equal(ledgerPage1.transactions.length, 1);
    assert.ok(ledgerPage1.next_cursor, 'Debe existir segunda página de regalos grupales');
    const ledgerPage2 = await fetchProfessorLedgerPage(supabase, {
      kind: 'professor_gift',
      limit: 1,
      cursor: ledgerPage1.next_cursor,
    });
    assert.equal(ledgerPage2.transactions.length, 1, 'No debe saltarse filas con mismo created_at');
    assert.notEqual(ledgerPage2.transactions[0].id, ledgerPage1.transactions[0].id);

    console.log('PASS: Todas las verificaciones SQL, RPC y API de economía pasaron en vivo.');
  } finally {
    if (subjectId) {
      await supabase.from('subjects').delete().eq('id', subjectId);
    }
    await supabase.from('users').delete().in('account_number', [...TEST_ACCOUNTS]);

    // Confirmar 0 residuos
    if (studentAId && studentBId) {
      const { count: wCount } = await supabase
        .from('nyancoin_wallets')
        .select('student_id', { count: 'exact', head: true })
        .in('student_id', [studentAId, studentBId]);
      const { count: tCount } = await supabase
        .from('nyancoin_transactions')
        .select('id', { count: 'exact', head: true })
        .in('student_id', [studentAId, studentBId]);
      assert.equal(wCount ?? 0, 0, 'No deben quedar billeteras temporales');
      assert.equal(tCount ?? 0, 0, 'No deben quedar transacciones temporales');
    }
    console.log('CLEANUP: 0 residuos temporales confirmados en Supabase.');
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
