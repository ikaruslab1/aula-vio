# Economía de Nyancoins — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar la economía de **nyancoins** de punta a punta: recompensas configurables por quiz en vivo (con parciales proporcionales y pago retroactivo único), ícono SVG animable inspirado en Shiro-03, animación de abono y gráfica de nyancoins en resultados de quizzes, pestaña **Banco** del estudiante con transferencias privadas, y panel docente con saldos, libro mayor y regalos.

**Architecture:** Un ledger inmutable (`nyancoin_transactions`) acoplado a una tabla de saldos cacheados (`nyancoin_wallets`) actualizados atómicamente mediante RPCs `SECURITY DEFINER` exclusivos de `service_role`. Todas las lecturas y escrituras pasan por Route Handlers de Next.js con `requireApiAuth`/`requireApiProfessor`, reutilizando el esqueleto visual 2/5 + 3/5 de Materias y las convenciones SVG/CSS de `ShiroLogo`.

**Tech Stack:** Next.js App Router (React 19, TypeScript, Tailwind CSS v4), PostgreSQL / Supabase (`@supabase/supabase-js` con `service_role`), `tsx` (`node --import tsx`) para scripts de verificación.

**Spec:** [docs/superpowers/specs/2026-12-12-nyancoins-economy-design.md](../specs/2026-12-12-nyancoins-economy-design.md)

## Global Constraints

- Moneda llamada **nyancoins**; ícono SVG de 128×128 con la convención de `ShiroLogo` (trazo `#0A0A0A`, relleno blanco, capas `data-part`, animaciones CSS respetando `prefers-reduced-motion`).
- Recompensa configurada por quiz en `quizzes.coins_per_correct` (`integer`, `0..1000`, default `10`). Parcial proporcional por pregunta: `Math.round(score * coins_per_correct)` (`score = 0` → `0`, nunca resta).
- Solo pagan quizzes respondidos en vivo (`quiz_submissions`); el Modo Repaso nunca paga.
- **Privacidad estricta:** el buscador de destinatarios del estudiante (`GET /api/economy/recipients`) y la UI de transferencias muestran **únicamente nombre completo y grupo** (`group_code`); **nunca** exponen `account_number` de otros alumnos.
- Profesor regala (emisión libre, sin billetera propia) a un alumno o a un grupo (`users.group_code`), siempre con nota obligatoria. Sin descuentos ni reversiones.
- Alumnos transfieren a cualquier otro alumno (no a sí mismos ni a profesores) con nota opcional (máx. 140 caracteres), sin límites, bloqueando transferencias mayores a su saldo.
- Historial con categorías diferenciadas: **ganancias/ingresos en verde** (`+`), **transferencias enviadas/egresos en rojo** (`−`).
- RLS activado sin políticas `anon`/`authenticated` en tablas de economía; nunca exponer llaves de `.env.local`.
- **Regla del proyecto (`AGENTS.md`):** toda consulta o RPC nuevo/modificado se verifica **en vivo** contra Supabase (`elwtybslkpfpdzxlpkef`) comprobando `error === null`; cualquier `select` de `sessions` con `quizzes` usa `quizzes!quizzes_session_id_fkey(...)`.
- Pruebas en vivo usan usuarios temporales (`account_number` prefijo `999999`) eliminados en `finally` para no dejar residuos en producción; el backfill retroactivo se corre **una sola vez** al final.

## Review Focus

1. **Fuga de `account_number` en transferencias de estudiantes:** `GET /api/economy/recipients` o metadatos de `transfer_in`/`transfer_out` devolviendo el número de cuenta de la contraparte — debe estar completamente ausente en el JSON y la UI del estudiante.
2. **Transferencias concurrentes o cruzadas (A→B y B→A simultáneas):** deben serializarse sin deadlock (bloqueo en orden de UUID) y sin permitir saldo negativo aunque A envíe dos veces su saldo total al mismo tiempo.
3. **Entregas históricas pre-0005 (`question_scores = '{}'`):** `nyancoin_award_submission` debe hacer fallback a `correct_count * coins_per_correct` sin devolver 0 por error.
4. **Fallo de RPC al enviar un quiz:** si `nyancoin_award_submission` falla o devuelve error en `submit/route.ts`, la entrega en `quiz_submissions` debe permanecer guardada y el endpoint seguir devolviendo `200 OK` (con `nyancoins_earned: 0`).
5. **Empates de `created_at` y notas vacías/largas:** la paginación por cursor no debe omitir ni duplicar filas si dos movimientos comparten timestamp, y las notas con solo espacios deben rechazarse en regalos docentes (obligatoria) y normalizarse a `null` en transferencias de estudiantes (opcional).

---

## File Structure

### Base de datos y scripts
- **Create:** `supabase/migrations/0006_nyancoins_economy.sql` — columna `quizzes.coins_per_correct`, `save_quiz_atomic` (8 parámetros), tablas `nyancoin_wallets` y `nyancoin_transactions`, RLS y 3 RPCs atómicos.
- **Create:** `scripts/verify-economy.mts` — suite de pruebas unitarias (fórmula TS) e integración en vivo contra Supabase (paridad SQL, idempotencia, concurrencia, borrado de quiz, limpieza en `finally`).
- **Create:** `scripts/backfill-nyancoins.mts` — script idempotente de pago retroactivo único sobre entregas en vivo existentes.

### Lógica compartida y tipos
- **Create:** `src/lib/economy/reward.ts` — espejo TS `computeQuizReward()`, `computeQuestionCoins()`, validación de transferencias/regalos y etiquetas/colores de categorías.
- **Modify:** `src/types/database.ts` — `QuizRow.coins_per_correct`, `PersonalQuizSummary.nyancoins_earned`, `PersonalQuizSummary.current_balance`, `QuestionBreakdownStat.average_nyancoins`, `QuizResultsDashboardData.nyancoins_stats`, y tipos de economía (`NyancoinTransactionKind`, `NyancoinWalletSummary`, `NyancoinTransactionView`, `RecipientCandidate`, `ProfessorStudentBalance`).
- **Modify:** `src/lib/quiz-engine/validate.ts` — validar y devolver `coins_per_correct` (default `10`, entero `0..1000`).
- **Modify:** `src/lib/quiz-queries.ts` — incluir `coins_per_correct`, lookup de `nyancoins_earned` + `current_balance` y `nyancoins_stats` (total otorgado, promedio, máximo, desglose por pregunta) en `buildQuizResultsDashboard`.
- **Modify:** `src/middleware.ts` — proteger `/banco/:path*`.

### API Route Handlers
- **Modify:** `src/app/api/profesor/sessions/[sessionId]/quizzes/route.ts` y `[quizId]/route.ts` — pasar `p_coins_per_correct` a `save_quiz_atomic`.
- **Modify:** `src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts` — invocar `nyancoin_award_submission` (best-effort) y devolver `nyancoins_earned`.
- **Create:** `src/app/api/economy/wallet/route.ts` — `GET` saldo, totales por categoría e historial paginado del estudiante.
- **Create:** `src/app/api/economy/recipients/route.ts` — `GET` buscador por nombre (solo `id`, `full_name`, `group_code`; sin `account_number`).
- **Create:** `src/app/api/economy/transfer/route.ts` — `POST` transferencia estudiante→estudiante.
- **Create:** `src/app/api/profesor/economy/students/route.ts` — `GET` lista de estudiantes con saldo + grupos distintos.
- **Create:** `src/app/api/profesor/economy/transactions/route.ts` — `GET` libro mayor global paginado con filtros.
- **Create:** `src/app/api/profesor/economy/gift/route.ts` — `POST` regalo docente a estudiante(s) o a un grupo (`users.group_code`).

### UI y páginas
- **Create:** `src/components/brand/NyancoinIcon.tsx` — SVG 128×128 animable inspirado en `ShiroLogo`.
- **Modify:** `src/app/globals.css` — keyframes y clases `.nyancoin-interactive`, `.nyancoin-spin`, `.nyancoin-pop`, `.nyancoin-shine` con `prefers-reduced-motion`.
- **Modify:** `src/components/quizzes/QuizVisualEditorClient.tsx` — campo `coins_per_correct` + presets `5 / 10 / 20 / 50`.
- **Modify:** `src/components/quizzes/QuizResultsDashboard.tsx` — animación de abono a la cuenta (`saldo anterior → saldo nuevo`) + gráfica adicional de nyancoins ganadas en ese quiz (personal y grupal).
- **Modify:** `src/components/navigation/DashboardBranchedNav.tsx` — enlaces `/banco` (estudiante) y `/profesor/banco` (profesor).
- **Create:** `src/app/banco/page.tsx`, `src/app/banco/loading.tsx`, `src/components/economy/StudentBankClient.tsx`, `src/components/economy/TransferModal.tsx`.
- **Create:** `src/app/profesor/banco/page.tsx`, `src/app/profesor/banco/loading.tsx`, `src/components/economy/ProfessorBankClient.tsx`, `src/components/economy/ProfessorGiftModal.tsx`.

---

### Task 1: Migración SQL de economía y pruebas en vivo contra Supabase

**Files:**
- Create: `supabase/migrations/0006_nyancoins_economy.sql`
- Test: `scripts/verify-economy.mts`

**Interfaces:**
- Produces (SQL):
  - `public.quizzes.coins_per_correct integer NOT NULL DEFAULT 10 CHECK (coins_per_correct BETWEEN 0 AND 1000)`
  - `public.save_quiz_atomic(p_quiz_id uuid, p_session_id uuid, p_after_slide_index integer, p_title text, p_time_limit_seconds integer, p_sort_order integer, p_questions jsonb, p_coins_per_correct integer DEFAULT NULL) RETURNS uuid`
  - `public.nyancoin_wallets (student_id uuid PK, balance integer CHECK (balance >= 0), updated_at timestamptz)`
  - `public.nyancoin_transactions (id uuid PK, student_id uuid, amount integer CHECK (amount <> 0), kind text, source_submission_id uuid, counterparty_id uuid, transfer_group_id uuid, created_by uuid, note text, metadata jsonb, created_at timestamptz)`
  - `public.nyancoin_award_submission(p_submission_id uuid) RETURNS integer`
  - `public.nyancoin_transfer(p_from uuid, p_to uuid, p_amount integer, p_note text DEFAULT NULL) RETURNS uuid`
  - `public.nyancoin_professor_gift(p_professor uuid, p_student_ids uuid[], p_amount integer, p_note text) RETURNS integer`

- [ ] **Step 1: Escribir `supabase/migrations/0006_nyancoins_economy.sql`**

Incluir en una sola transacción idempotente (`BEGIN; ... COMMIT;`):
1. `ALTER TABLE public.quizzes ADD COLUMN IF NOT EXISTS coins_per_correct integer NOT NULL DEFAULT 10` + constraint `chk_quizzes_coins_per_correct CHECK (coins_per_correct >= 0 AND coins_per_correct <= 1000)`.
2. `DROP FUNCTION IF EXISTS public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb);` y `CREATE OR REPLACE FUNCTION public.save_quiz_atomic(..., p_coins_per_correct integer DEFAULT NULL)` que en `INSERT` usa `COALESCE(p_coins_per_correct, 10)` y en `UPDATE` usa `COALESCE(p_coins_per_correct, coins_per_correct)`. `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`.
3. Tablas `public.nyancoin_wallets` (con trigger `handle_updated_at`) y `public.nyancoin_transactions`:
   - `kind` con `CHECK (kind IN ('quiz_reward', 'transfer_out', 'transfer_in', 'professor_gift', 'purchase'))`.
   - `source_submission_id uuid` **sin FK** (para sobrevivir borrados en cascada).
   - Índice único parcial `uq_nyancoin_tx_quiz_reward ON public.nyancoin_transactions (source_submission_id) WHERE kind = 'quiz_reward' AND source_submission_id IS NOT NULL`.
   - Índices `(student_id, created_at DESC, id DESC)` y `(created_at DESC, id DESC)`.
   - `ENABLE ROW LEVEL SECURITY` en ambas tablas sin políticas para `anon`/`authenticated`.
4. `nyancoin_award_submission(p_submission_id uuid) RETURNS integer`:
   - Lee `quiz_submissions` + `quizzes` + `sessions` + `subjects`. Si no existe, retorna `0`.
   - Si `question_scores` tiene claves (`jsonb_object_keys`), suma `ROUND(LEAST(1, GREATEST(0, (val)::numeric)) * q.coins_per_correct)::integer` por cada pregunta y cuenta `correct_count` (`>= 1`) y `partial_count` (`> 0 AND < 1`).
   - Si `question_scores = '{}'` (entregas pre-0005), usa `sub.correct_count * q.coins_per_correct` y `partial_count = 0`.
   - Si `v_total <= 0`, retorna `0` sin insertar.
   - `INSERT INTO nyancoin_transactions (...) ON CONFLICT DO NOTHING RETURNING id`. Si no insertó (ya premiada), retorna `0`.
   - Upsert en `nyancoin_wallets`: `INSERT ... VALUES (sub.student_id, v_total) ON CONFLICT (student_id) DO UPDATE SET balance = nyancoin_wallets.balance + EXCLUDED.balance`.
   - `metadata` guarda `{ quiz_title, session_title, subject_name, coins_per_correct, correct_count, partial_count, total_questions }`.
   - Retorna `v_total`.
5. `nyancoin_transfer(p_from uuid, p_to uuid, p_amount integer, p_note text DEFAULT NULL) RETURNS uuid`:
   - Valida `p_amount > 0`, `p_from <> p_to`, ambos existen con `role = 'student'`. Normaliza nota (`NULLIF(LEFT(btrim(p_note), 140), '')`).
   - Asegura filas en `nyancoin_wallets` (`INSERT ... VALUES (u, 0) ON CONFLICT DO NOTHING`) y hace `SELECT ... FROM nyancoin_wallets WHERE student_id IN (p_from, p_to) ORDER BY student_id ASC FOR UPDATE` (evita deadlocks).
   - Comprueba saldo de `p_from >= p_amount`; si no alcanza, `RAISE EXCEPTION 'Saldo insuficiente de nyancoins.'`.
   - Genera `v_group_id := gen_random_uuid()`, descuenta a `p_from`, suma a `p_to`, inserta `transfer_out` (`-p_amount`, `metadata` con `counterparty_name` y `counterparty_group`, **sin** `account_number`) y `transfer_in` (`+p_amount`, misma regla). Retorna `v_group_id`.
6. `nyancoin_professor_gift(p_professor uuid, p_student_ids uuid[], p_amount integer, p_note text) RETURNS integer`:
   - Valida `p_professor` con `role = 'professor'`, `p_amount BETWEEN 1 AND 100000`, `NULLIF(btrim(p_note), '') IS NOT NULL` (nota obligatoria, máx. 200 chars), y deduplica `p_student_ids` filtrando solo `role = 'student'`.
   - Para cada estudiante en orden de `id ASC`, inserta `professor_gift` (`+p_amount`, `created_by = p_professor`, `note = v_note`) y actualiza `nyancoin_wallets` con upsert. Retorna el conteo de estudiantes premiados.
7. `REVOKE ALL` y `GRANT EXECUTE ... TO service_role` en los 3 RPCs.

- [ ] **Step 2: Aplicar la migración en Supabase (`elwtybslkpfpdzxlpkef`)**

Usar `supabase` / `supabase-mcp-server` (`apply_migration`) o SQL directo contra el proyecto `elwtybslkpfpdzxlpkef`. Verificar que las tablas, constraints y RPCs existan sin errores.

- [ ] **Step 3: Escribir `scripts/verify-economy.mts` (pruebas en vivo con limpieza garantizada)**

Crear `scripts/verify-economy.mts` usando `node:assert/strict` y `createClient` con `.env.local` (`SUPABASE_SERVICE_ROLE_KEY`, sin imprimir llaves). En un bloque `try { ... } finally { ... }` crea 2 estudiantes temporales (`999999901`, `999999902`, grupo `TEST_ECO`), 1 materia + sesión + quiz temporal (`coins_per_correct = 10`) y verifica:
1. `nyancoin_award_submission` con `question_scores = { q1: 1, q2: 0.5, q3: 0.33, q4: 0 }` acredita `10 + 5 + 3 + 0 = 18` nyancoins; segunda llamada devuelve `0` (idempotencia) y el saldo sigue en `18`.
2. Fallback pre-0005 (`question_scores = {}`, `correct_count = 2`) acredita `20`.
3. `nyancoin_transfer` con monto > saldo falla con `'Saldo insuficiente'`; con monto válido descuenta al emisor, acredita al receptor, genera `transfer_out` y `transfer_in` con el mismo `transfer_group_id` y **ninguno** contiene `account_number` en `metadata`.
4. **Concurrencia (Review Focus #2):** dos transferencias simultáneas del saldo completo y dos transferencias cruzadas (`A→B` y `B→A`) vía `Promise.allSettled`: sin deadlock, suma total de saldos conservada, ningún saldo negativo.
5. `nyancoin_professor_gift` con nota vacía (`"   "`) falla; con nota válida acredita a ambos estudiantes y devuelve `2`.
6. Borrar el quiz temporal elimina `quiz_submissions`, pero la fila `quiz_reward` y el saldo del estudiante **persisten** con `metadata.quiz_title` intacto.
7. En `finally`: borrar la materia temporal y los 2 usuarios temporales (`999999901`, `999999902`), y verificar que no quede ningún registro en `nyancoin_wallets` ni `nyancoin_transactions` para ellos.

- [ ] **Step 4: Ejecutar las pruebas en vivo**

Run: `node --env-file=.env.local --import tsx scripts/verify-economy.mts`
Expected: `PASS` en todos los casos y `0` residuos confirmados.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0006_nyancoins_economy.sql scripts/verify-economy.mts
git commit -m "feat(economy): add nyancoins schema, atomic RPCs, and live verification"
```

---

### Task 2: Motor TypeScript de recompensas, tipos y validación de quizzes

**Files:**
- Create: `src/lib/economy/reward.ts`
- Modify: `src/types/database.ts`
- Modify: `src/lib/quiz-engine/validate.ts`
- Modify: `src/app/api/profesor/sessions/[sessionId]/quizzes/route.ts`
- Modify: `src/app/api/profesor/sessions/[sessionId]/quizzes/[quizId]/route.ts`
- Test: `scripts/verify-economy.mts`

**Interfaces:**
- Produces (`src/lib/economy/reward.ts`):
  - `DEFAULT_COINS_PER_CORRECT = 10`, `MAX_COINS_PER_CORRECT = 1000`
  - `computeQuestionCoins(score: number, coinsPerCorrect: number): number`
  - `computeQuizReward(questionScores: Record<string, number>, coinsPerCorrect: number, fallbackCorrectCount?: number): { totalCoins: number; correctCount: number; partialCount: number; perQuestionCoins: Record<string, number> }`
  - `normalizeTransferNote(raw: unknown): string | null`
  - `validateGiftNote(raw: unknown): { valid: true; note: string } | { valid: false; error: string }`
- Produces (`src/types/database.ts`):
  - `NyancoinTransactionKind = 'quiz_reward' | 'transfer_out' | 'transfer_in' | 'professor_gift' | 'purchase'`
  - `QuizRow.coins_per_correct?: number`
  - `NyancoinQuizStats`, `NyancoinWalletTotals`, `NyancoinTransactionView`, `RecipientCandidate`, `ProfessorStudentBalance`

- [ ] **Step 1: Agregar casos unitarios de `computeQuizReward` y `validateQuizPayload` en `scripts/verify-economy.mts`**

Aserciones:
- `computeQuestionCoins(1, 10) === 10`, `computeQuestionCoins(0.5, 10) === 5`, `computeQuestionCoins(0.33, 10) === 3`, `computeQuestionCoins(0, 10) === 0`, `computeQuestionCoins(-0.2, 10) === 0`.
- `computeQuizReward({ q1: 1, q2: 0.5, q3: 0.33, q4: 0 }, 10).totalCoins === 18` (coincide con el RPC SQL).
- `computeQuizReward({}, 10, 2).totalCoins === 20` (fallback pre-0005).
- `validateQuizPayload` sin `coins_per_correct` devuelve `coins_per_correct: 10`; con `-1` o `1001` devuelve `valid: false`; con `25` devuelve `coins_per_correct: 25`.
- `normalizeTransferNote('   ') === null`; `validateGiftNote('   ').valid === false`.

- [ ] **Step 2: Implementar `src/lib/economy/reward.ts` y extender `src/types/database.ts`**

En `src/lib/economy/reward.ts` implementar la fórmula espejo exacta de SQL (`Math.round(clampedScore * coinsPerCorrect)`).
En `src/types/database.ts`:
- Agregar `coins_per_correct?: number;` a `QuizRow`.
- Agregar `average_nyancoins?: number;` y `total_nyancoins?: number;` a `QuestionBreakdownStat`.
- Agregar `nyancoins_earned?: number;` a `PersonalQuestionReview` y `nyancoins_earned?: number; current_balance?: number;` a `PersonalQuizSummary`.
- Agregar `nyancoins_stats?: NyancoinQuizStats;` a `QuizResultsDashboardData`, donde:
  ```ts
  export interface NyancoinQuizStats {
    coins_per_correct: number;
    max_possible_per_student: number;
    total_awarded: number;
    average_awarded: number;
    max_awarded: number;
  }
  ```
- Exportar `NyancoinTransactionKind`, `NyancoinWalletTotals`, `NyancoinTransactionView`, `RecipientCandidate` (estrictamente `{ id: string; full_name: string; group_code: string }`, sin `account_number`), `ProfessorStudentBalance`.

- [ ] **Step 3: Actualizar `validateQuizPayload` y las rutas `POST`/`PUT` de quizzes**

En `src/lib/quiz-engine/validate.ts`: leer `body.coins_per_correct`; si es `undefined`/`null`, usar `10`; validar entero en `[0, 1000]`.
En `src/app/api/profesor/sessions/[sessionId]/quizzes/route.ts` y `[quizId]/route.ts`: pasar `p_coins_per_correct: validation.coins_per_correct` a `supabase.rpc('save_quiz_atomic', ...)`.

- [ ] **Step 4: Verificar pruebas y paridad TS === SQL en vivo**

Run: `node --env-file=.env.local --import tsx scripts/verify-economy.mts`
Expected: PASS (paridad TS === SQL y validación de payload).

- [ ] **Step 5: Commit**

```bash
git add src/lib/economy/reward.ts src/types/database.ts src/lib/quiz-engine/validate.ts src/app/api/profesor/sessions/ scripts/verify-economy.mts
git commit -m "feat(economy): add TS reward engine, types, and quiz coins_per_correct validation"
```

---

### Task 3: Pago en `submit` y métricas de nyancoins en `buildQuizResultsDashboard`

**Files:**
- Modify: `src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts`
- Modify: `src/lib/quiz-queries.ts`
- Test: `scripts/verify-economy.mts`

**Interfaces:**
- Consumes: `nyancoin_award_submission` (Task 1), `computeQuestionCoins` y tipos `NyancoinQuizStats` (Task 2).
- Produces:
  - `POST /api/sessions/[sessionId]/quizzes/[quizId]/submit` incluye `nyancoins_earned: number` en el JSON de respuesta.
  - `buildQuizResultsDashboard` llena `nyancoins_stats`, `question_breakdown[i].average_nyancoins` / `total_nyancoins`, y para estudiante `personal.nyancoins_earned`, `personal.current_balance` y `personal.questions[i].nyancoins_earned`.

- [ ] **Step 1: Integrar `nyancoin_award_submission` en `submit/route.ts`**

Justo después de insertar `submission` en `quiz_submissions`, envolver en `try/catch`:
```ts
let nyancoinsEarned = 0;
try {
  const { data: awarded, error: awardError } = await supabase.rpc(
    'nyancoin_award_submission',
    { p_submission_id: submission.id }
  );
  if (awardError) {
    console.error('[quiz/submit] Error otorgando nyancoins:', awardError);
  } else if (typeof awarded === 'number' && Number.isFinite(awarded)) {
    nyancoinsEarned = awarded;
  }
} catch (err) {
  console.error('[quiz/submit] Excepción otorgando nyancoins:', err);
}
```
Devolver `nyancoins_earned: nyancoinsEarned` en el JSON `200 OK` (Review Focus #4: nunca bloquear la entrega si falla el pago).

- [ ] **Step 2: Extender `buildQuizResultsDashboard` en `src/lib/quiz-queries.ts`**

- Incluir `coins_per_correct: quiz.coins_per_correct ?? 10` en `quiz` de retorno.
- Calcular `coinsPerCorrect = quiz.coins_per_correct ?? 10`.
- Para cada pregunta en `questionBreakdown`, acumular `qCoinsSum += computeQuestionCoins(score, coinsPerCorrect)` sobre las entregas y exponer `total_nyancoins: qCoinsSum` y `average_nyancoins: qTotal > 0 ? Math.round((qCoinsSum / qTotal) * 10) / 10 : 0`.
- Calcular `nyancoins_stats` sobre todas las entregas del quiz (`total_awarded`, `average_awarded`, `max_awarded`, `coins_per_correct`, `max_possible_per_student: coinsPerCorrect * quiz.questions.length`).
- Si `studentId` está presente y existe `ownSub`:
  - Consultar en paralelo: (a) `nyancoin_transactions` por `source_submission_id = ownSub.id` y `kind = 'quiz_reward'` para obtener `nyancoins_earned` exacto acreditado (si aún no existe o fue 0, `0`); (b) `nyancoin_wallets` por `student_id = studentId` para `current_balance` (0 si no tiene billetera).
  - En cada elemento de `personalQuestions`, agregar `nyancoins_earned: computeQuestionCoins(review.score, coinsPerCorrect)`.

- [ ] **Step 3: Verificar `buildQuizResultsDashboard` en vivo en `scripts/verify-economy.mts`**

Agregar prueba que ejecute `buildQuizResultsDashboard` sobre el quiz temporal (con estudiante premiado) y compruebe que `personal.nyancoins_earned === 18`, `personal.current_balance >= 18`, `nyancoins_stats.total_awarded >= 18` y cada `question_breakdown[i].average_nyancoins` sea coherente.

Run: `node --env-file=.env.local --import tsx scripts/verify-economy.mts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts src/lib/quiz-queries.ts scripts/verify-economy.mts
git commit -m "feat(economy): award nyancoins on live submit and expose stats in results"
```

---

### Task 4: Endpoints de Banco (estudiante y profesor) + Middleware

**Files:**
- Modify: `src/middleware.ts`
- Create: `src/app/api/economy/wallet/route.ts`
- Create: `src/app/api/economy/recipients/route.ts`
- Create: `src/app/api/economy/transfer/route.ts`
- Create: `src/app/api/profesor/economy/students/route.ts`
- Create: `src/app/api/profesor/economy/transactions/route.ts`
- Create: `src/app/api/profesor/economy/gift/route.ts`
- Create: `src/lib/economy/queries.ts` (helpers compartidos de consulta para SSR y API)

**Interfaces:**
- Consumes: `requireApiAuth`, `requireApiProfessor`, `createServiceSupabaseClient`, RPCs de Task 1, tipos y validadores de Task 2.
- Produces:
  - `GET /api/economy/wallet?cursor=<iso>|<uuid>` → `{ balance, totals, transactions, next_cursor }`
  - `GET /api/economy/recipients?q=<text>` → `{ recipients: RecipientCandidate[] }` (**sin `account_number`**)
  - `POST /api/economy/transfer` (`{ to_student_id, amount, note? }`) → `{ ok: true, transfer_group_id, balance }`
  - `GET /api/profesor/economy/students?group=&q=` → `{ students: ProfessorStudentBalance[], groups: string[], total_circulation: number }`
  - `GET /api/profesor/economy/transactions?student=&kind=&from=&to=&cursor=` → `{ transactions, next_cursor }`
  - `POST /api/profesor/economy/gift` (`{ student_ids?, group_code?, amount, note }`) → `{ ok: true, gifted_count }`

- [ ] **Step 1: Proteger `/banco/:path*` en `src/middleware.ts`**

Agregar `pathname.startsWith('/banco')` a `isProtectedPage` y `'/banco/:path*'` a `config.matcher`.

- [ ] **Step 2: Crear `src/lib/economy/queries.ts`**

Funciones de servidor:
- `fetchStudentWalletPage(supabase, studentId, cursor?, limit = 20)`: lee `nyancoin_wallets` (default `0`), agrega totales (`quiz_earned`, `gifts_received` = `professor_gift + transfer_in`, `transfers_sent` = `abs(transfer_out)`, `spent` = `abs(purchase)`), y consulta `nyancoin_transactions` ordenado por `created_at DESC, id DESC` con cursor compuesto `created_at|id` (Review Focus #5: sin duplicados ni omisiones ante empates).
- `fetchProfessorBalances(supabase, filters)`: lista todos los `users` con `role = 'student'` y une sus saldos desde `nyancoin_wallets` (0 si no existe), filtra por `group` (`users.group_code`) y búsqueda `q`, devuelve `students`, `groups` distintos ordenados y `total_circulation`.
- `fetchProfessorLedgerPage(supabase, filters)`: consulta `nyancoin_transactions` con join a `users` (dueño) y paginación por cursor compuesto `created_at|id`, filtros por `student_id`, `kind`, `from`/`to`.

- [ ] **Step 3: Implementar los 3 Route Handlers del estudiante**

- `GET /api/economy/wallet`: `requireApiAuth()` + exigir `role === 'student'`. Llama a `fetchStudentWalletPage`.
- `GET /api/economy/recipients`: `requireApiAuth()` + exigir `role === 'student'`. Requiere `q` con al menos 2 caracteres; busca en `users` con `role = 'student'` y `id <> auth.user.id` coincidiendo por nombre completo (`first_name`, `paternal_surname`, `maternal_surname`), límite 10. **Selecciona explícitamente** `id, first_name, paternal_surname, maternal_surname, group_code` y devuelve `{ id, full_name, group_code }` (**nunca** `account_number`, Review Focus #1).
- `POST /api/economy/transfer`: `requireApiAuth()` + `role === 'student'`. Valida `to_student_id` (UUID), `amount` (entero `> 0`), `note` (`normalizeTransferNote`). Llama a `supabase.rpc('nyancoin_transfer', ...)`; traduce error de saldo insuficiente a `400` con mensaje claro en español. Devuelve nuevo saldo.

- [ ] **Step 4: Implementar los 3 Route Handlers del profesor**

- `GET /api/profesor/economy/students`: `requireApiProfessor()` → `fetchProfessorBalances`.
- `GET /api/profesor/economy/transactions`: `requireApiProfessor()` → `fetchProfessorLedgerPage`.
- `POST /api/profesor/economy/gift`: `requireApiProfessor()`. Valida `amount` (entero `1..100000`), `validateGiftNote(body.note)` (nota obligatoria). Si viene `group_code`, resuelve todos los `id` de `users` con `role = 'student'` y `group_code = group_code`; si viene `student_ids`, usa ese arreglo. Si queda vacío, retorna `400`. Llama a `supabase.rpc('nyancoin_professor_gift', ...)`.

- [ ] **Step 5: Verificar consultas en vivo en `scripts/verify-economy.mts`**

Añadir pruebas en `scripts/verify-economy.mts` que invoquen `fetchStudentWalletPage`, `fetchProfessorBalances`, `fetchProfessorLedgerPage` y la consulta de `recipients` comprobando `error === null`, cursor compuesto sin duplicados y ausencia total de `account_number` en candidatos de destinatario.

Run: `node --env-file=.env.local --import tsx scripts/verify-economy.mts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/middleware.ts src/lib/economy/queries.ts src/app/api/economy/ src/app/api/profesor/economy/ scripts/verify-economy.mts
git commit -m "feat(economy): add student and professor bank API routes and middleware guard"
```

---

### Task 5: Ícono SVG animable `NyancoinIcon`

**Files:**
- Create: `src/components/brand/NyancoinIcon.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Produces (`src/components/brand/NyancoinIcon.tsx`):
  ```ts
  export interface NyancoinIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
    interactive?: boolean;
    animate?: 'none' | 'spin' | 'pop' | 'idle';
    title?: string;
  }
  export function NyancoinIcon(props: NyancoinIconProps): JSX.Element;
  ```

- [ ] **Step 1: Crear `src/components/brand/NyancoinIcon.tsx`**

Siguiendo exactamente las convenciones de `ShiroLogo.tsx`:
- `viewBox="0 0 128 128"`, `fill="none"`, soporte `aria-hidden` / `role="img"` / `<title>`.
- Trazo `#0A0A0A` (`strokeWidth` `3.2–3.6`, `strokeLinejoin="round"`, `strokeLinecap="round"`) y relleno blanco (`#FFFFFF`) con acento sutil dorado/ámbar opcional solo en el destello o canto para lectura clara sobre fondos claros y oscuros.
- Capas semánticas `data-part`:
  - `edge` (canto 3D de la moneda),
  - `rim` (anillo exterior y borde interno acuñado),
  - `ear-left` y `ear-right` (las dos orejas piramidales de Shiro sobresaliendo del borde superior),
  - `face-plate` (disco central),
  - `face` (`eye-left`, `eye-right`, `nose-mouth` `:3`, `whiskers-left`, `whiskers-right`),
  - `shine` (franja diagonal de brillo animable).

- [ ] **Step 2: Agregar animaciones CSS en `src/app/globals.css`**

Keyframes:
- `nyancoin-hover-flip` (giro 3D suave en `rotateY` + ligero salto al hacer hover cuando `.nyancoin-interactive`).
- `nyancoin-ear-perk` (movimiento sutil de orejas en `[data-part="ear-left"]` y `[data-part="ear-right"]`).
- `nyancoin-pop` (rebote de celebración para `.nyancoin-pop` al ganar monedas).
- `nyancoin-spin` (giro continuo para `.nyancoin-spin`).
- `nyancoin-shine-sweep` (destello en `[data-part="shine"]`).
- Regla `@media (prefers-reduced-motion: reduce)` desactivando las animaciones.

- [ ] **Step 3: Verificar compilación de TypeScript**

Run: `npx tsc --noEmit`
Expected: `0` errores.

- [ ] **Step 4: Commit**

```bash
git add src/components/brand/NyancoinIcon.tsx src/app/globals.css
git commit -m "feat(brand): add animatable NyancoinIcon SVG inspired by Shiro-03"
```

---

### Task 6: Editor de quiz (`coins_per_correct`) + Animación y Gráfica de Nyancoins en Resultados

**Files:**
- Modify: `src/components/quizzes/QuizVisualEditorClient.tsx`
- Modify: `src/components/quizzes/QuizResultsDashboard.tsx`

**Interfaces:**
- Consumes: `NyancoinIcon` (Task 5), `QuizResultsDashboardData.nyancoins_stats`, `PersonalQuizSummary.nyancoins_earned`, `PersonalQuizSummary.current_balance`, `QuestionBreakdownStat.average_nyancoins` / `total_nyancoins` (Tasks 2–3).

- [ ] **Step 1: Agregar configuración de `coins_per_correct` en `QuizVisualEditorClient.tsx`**

- Estado `coinsPerCorrect` (default `10`), hidratado al editar un quiz (`quiz.coins_per_correct ?? 10`) y reseteado a `10` al crear uno nuevo.
- Campo numérico "Nyancoins por respuesta correcta" junto al bloque de tiempo límite (`time_limit_seconds`), con `min={0}` `max={1000}`, botones de atajo (`5`, `10`, `20`, `50`) con el mismo estilo de los atajos de tiempo, e ícono `NyancoinIcon`.
- Mostrar una nota breve: *"Parciales proporcionales · Incorrectas = 0"* y el máximo del quiz (`questions.length * coinsPerCorrect` nyancoins).
- Enviar `coins_per_correct: coinsPerCorrect` en el body de `POST` y `PUT`; mostrar badge de nyancoins en la lista lateral de quizzes.

- [ ] **Step 2: Agregar animación de abono a cuenta en `QuizResultsDashboard.tsx`**

Cuando `variant === 'student_live'` y `personal?.participated` y `(personal.nyancoins_earned ?? 0) > 0`:
- Calcular `previousBalance = Math.max(0, (personal.current_balance ?? earned) - earned)`.
- Animar un contador (`requestAnimationFrame`, ~1.1 s, respetando `prefers-reduced-motion`) que sube desde `previousBalance` hasta `current_balance` mientras se muestra `NyancoinIcon` con `animate="pop"` y el badge **"+{earned} nyancoins agregadas a tu cuenta"**.
- Cuando `variant === 'student_review'` y `(personal?.nyancoins_earned ?? 0) > 0`: mostrar insignia estática `"Ganaste {earned} nyancoins en vivo"`.

- [ ] **Step 3: Agregar gráfica adicional de Nyancoins ganadas en ese quiz en `QuizResultsDashboard.tsx`**

Añadir una tarjeta dedicada **"Nyancoins ganadas en este quiz"** visible en todas las variantes cuando `data.nyancoins_stats` esté presente (y `coins_per_correct > 0`):
- Encabezado con `NyancoinIcon`, total otorgado (en vista grupal: total repartido en el quiz + promedio por estudiante; en vista de estudiante: tus nyancoins ganadas vs. máximo posible del quiz).
- **Gráfica de barras por pregunta (P1..Pn):**
  - En `student_live` / `student_review` (si `personal.participated`): barra por cada pregunta mostrando las nyancoins que ganó el estudiante frente a `coins_per_correct` (verde si completa, ámbar si parcial, gris/vacía si 0), con etiqueta `+{n}` en cada barra.
  - En `projector` / `control_compact` (o estudiante que no participó): barra por cada pregunta mostrando `average_nyancoins` vs. `coins_per_correct` y total otorgado en esa pregunta.

- [ ] **Step 4: Verificar compilación de TypeScript**

Run: `npx tsc --noEmit`
Expected: `0` errores.

- [ ] **Step 5: Commit**

```bash
git add src/components/quizzes/QuizVisualEditorClient.tsx src/components/quizzes/QuizResultsDashboard.tsx
git commit -m "feat(quizzes): add nyancoins config, credit animation, and earnings chart"
```

---

### Task 7: Navegación y pestaña Banco del estudiante (`/banco`)

**Files:**
- Modify: `src/components/navigation/DashboardBranchedNav.tsx`
- Create: `src/app/banco/page.tsx`
- Create: `src/app/banco/loading.tsx`
- Create: `src/components/economy/TransferModal.tsx`
- Create: `src/components/economy/StudentBankClient.tsx`

**Interfaces:**
- Consumes: `fetchStudentWalletPage` (Task 4), `NyancoinIcon` (Task 5), `GET /api/economy/wallet`, `GET /api/economy/recipients`, `POST /api/economy/transfer`, `DashboardBranchedNav`, `useAuthTransition`, `formatFullName`.

- [ ] **Step 1: Agregar rutas de Banco en `DashboardBranchedNav.tsx`**

- Si `!isProfessor`: añadir sección `'Banco'` con `value: '/banco'` e ícono de moneda/billetera (`Coins` o `Landmark`), manteniendo `defaultOpen` coherente.
- Si `isProfessor`: añadir `{ value: '/profesor/banco', label: 'Banco de nyancoins', icon: <Coins className="h-3.5 w-3.5" /> }` dentro de `'Herramientas docentes'`.

- [ ] **Step 2: Crear `src/components/economy/TransferModal.tsx`**

Modal con el mismo estilo que los modales de `SubjectsBoardClient`:
- Buscador por nombre (`debounce` 250 ms → `GET /api/economy/recipients?q=...`).
- Lista de sugerencias mostrando **únicamente `full_name` y `Grupo {group_code}`** (sin número de cuenta).
- Campo de monto (`min={1}`, `max={currentBalance}`) con botón rápido de validación contra el saldo disponible; deshabilita envío si `amount > currentBalance` o `amount <= 0`.
- Campo de nota opcional (`maxLength={140}`).
- Al confirmar: `POST /api/economy/transfer`, manejo de errores en línea, y callback `onSuccess(newBalance)` para refrescar saldo e historial.

- [ ] **Step 3: Crear `src/components/economy/StudentBankClient.tsx`, `src/app/banco/page.tsx` y `src/app/banco/loading.tsx`**

- `page.tsx` (Server Component, `force-dynamic`): verifica claims, redirige a `/profesor/banco` si el usuario es profesor, carga en paralelo `user`, `subjects` (para `DashboardBranchedNav`) y `fetchStudentWalletPage(supabase, user.id)`.
- `StudentBankClient.tsx`: mismo layout `grid lg:h-screen lg:grid-cols-5 bg-white text-black`:
  - **Aside izquierdo (`lg:col-span-2`):** logo `ShiroLogo`, `DashboardBranchedNav` (`activePath="/banco"`), encabezado editorial (`ESTUDIANTE · GRUPO ...` / `Banco` / subtítulo), perfil del alumno y botón `Cerrar sesión`, más `notifyDestinationReady('/banco')`.
  - **Contenido derecho (`lg:col-span-3`, scroll interno en desktop):**
    - Cabecera con saldo en tipografía editorial (`text-6xl font-bold tracking-tighter`) junto a `NyancoinIcon` (`interactive`), botón negro `"Transferir nyancoins"` (abre `TransferModal`).
    - Tarjetas/resumen de totales por categoría: **Ganado en quizzes**, **Regalos recibidos** y **Transferencias enviadas**.
    - **Historial de movimientos** con filtros rápidos por categoría (Todos / Quizzes / Regalos / Transferencias), fecha formateada en zona horaria `America/Mexico_City`, badge de categoría, título/nota y monto coloreado: **verde** (`text-emerald-600`) para ingresos (`quiz_reward`, `professor_gift`, `transfer_in`) y **rojo** (`text-rose-600`) para transferencias enviadas/egresos (`transfer_out`, `purchase`). Botón `"Ver más"` usando `next_cursor`.

- [ ] **Step 4: Verificar compilación de TypeScript**

Run: `npx tsc --noEmit`
Expected: `0` errores.

- [ ] **Step 5: Commit**

```bash
git add src/components/navigation/DashboardBranchedNav.tsx src/components/economy/TransferModal.tsx src/components/economy/StudentBankClient.tsx src/app/banco/
git commit -m "feat(economy): add student Bank page, colored history, and private transfers"
```

---

### Task 8: Panel docente del banco (`/profesor/banco`)

**Files:**
- Create: `src/app/profesor/banco/page.tsx`
- Create: `src/app/profesor/banco/loading.tsx`
- Create: `src/components/economy/ProfessorGiftModal.tsx`
- Create: `src/components/economy/ProfessorBankClient.tsx`

**Interfaces:**
- Consumes: `fetchProfessorBalances`, `fetchProfessorLedgerPage` (Task 4), `POST /api/profesor/economy/gift`, `GET /api/profesor/economy/students`, `GET /api/profesor/economy/transactions`, `NyancoinIcon` (Task 5), `DashboardBranchedNav`.

- [ ] **Step 1: Crear `src/components/economy/ProfessorGiftModal.tsx`**

Modal docente para regalar nyancoins:
- Selector de modo: **Estudiante** (buscador/selector entre los alumnos cargados, puede preseleccionarse desde un botón "Regalar" en la fila) o **Grupo completo** (select de `users.group_code` existentes mostrando cuántos alumnos pertenecen a ese grupo).
- Campo de monto (`1..100000`) por estudiante + vista previa del total si es grupo (`N alumnos × M = total`).
- Campo de **nota obligatoria** (`maxLength={200}`, ej. `"Participación en clase"`, `"Exposición"`).
- `POST /api/profesor/economy/gift` y callback `onSuccess()` para recargar saldos y movimientos.

- [ ] **Step 2: Crear `src/components/economy/ProfessorBankClient.tsx`, `src/app/profesor/banco/page.tsx` y `src/app/profesor/banco/loading.tsx`**

- `page.tsx`: verifica `professor` (`PROFESSOR_ACCOUNT_NUMBER`), carga en paralelo `user`, `subjects`, `fetchProfessorBalances` y `fetchProfessorLedgerPage`.
- `ProfessorBankClient.tsx`: mismo esqueleto 2/5 + 3/5 blanco/negro editorial (`activePath="/profesor/banco"`):
  - En aside izquierdo: encabezado `"Banco de nyancoins"`, total en circulación y botón negro `"Regalar nyancoins"`.
  - En contenido derecho: dos pestañas claras (**Saldos** y **Movimientos**):
    - **Saldos:** barra de búsqueda (nombre o cuenta) + filtro por grupo (`users.group_code`), tabla con alumno, cuenta, grupo, saldo con `NyancoinIcon` y acción rápida `"Regalar"`.
    - **Movimientos:** filtros por tipo (`Todos`, `Quiz`, `Regalo docente`, `Transferencias`), búsqueda/filtro por alumno y paginación `"Ver más"`; montos positivos en verde (`+`) y negativos en rojo (`−`), mostrando nota y detalles.

- [ ] **Step 3: Verificar compilación de TypeScript**

Run: `npx tsc --noEmit`
Expected: `0` errores.

- [ ] **Step 4: Commit**

```bash
git add src/components/economy/ProfessorGiftModal.tsx src/components/economy/ProfessorBankClient.tsx src/app/profesor/banco/
git commit -m "feat(economy): add professor bank dashboard with balances, ledger, and gifts"
```

---

### Task 9: Backfill retroactivo único y verificación integral

**Files:**
- Create: `scripts/backfill-nyancoins.mts`

**Interfaces:**
- Consumes: `nyancoin_award_submission` (Task 1).

- [ ] **Step 1: Crear `scripts/backfill-nyancoins.mts`**

Script CLI que:
1. Lista todas las filas de `quiz_submissions` ordenadas por `submitted_at ASC`.
2. Para cada `id`, llama a `supabase.rpc('nyancoin_award_submission', { p_submission_id: id })`.
3. Imprime únicamente un resumen agregado (sin llaves ni datos sensibles): entregas procesadas, entregas recién premiadas, entregas ya premiadas (omitidas) y total de nyancoins acreditadas.

- [ ] **Step 2: Correr suite de pruebas en vivo + build + lint ANTES del backfill**

Run:
1. `node --env-file=.env.local --import tsx scripts/verify-economy.mts`
2. `npm run lint`
3. `npm run build`
Expected: todos pasan con `exit code 0`.

- [ ] **Step 3: Ejecutar el backfill retroactivo (una sola vez) y verificar idempotencia**

Run: `node --env-file=.env.local --import tsx scripts/backfill-nyancoins.mts`
Expected: acredita las entregas en vivo existentes con `error === null`.
Confirmar con una segunda ejecución inmediata que reporta `0` entregas nuevas y `0` nyancoins adicionales (idempotencia comprobada).

- [ ] **Step 4: Verificación final en vivo contra Supabase (`AGENTS.md`)**

Comprobar con un comando rápido `node --env-file=.env.local -e ...` que las consultas reales de `nyancoin_wallets`, `nyancoin_transactions` y `quizzes` (incluyendo `sessions` con `quizzes!quizzes_session_id_fkey(...)`) regresan `error === null` y registros coherentes.

- [ ] **Step 5: Commit**

```bash
git add scripts/backfill-nyancoins.mts
git commit -m "feat(economy): add idempotent retroactive nyancoins backfill script"
```
