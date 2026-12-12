# Multi-Type Quiz Questions & Partial Scoring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand Aula en Vivo quizzes from single-choice-only to 9 interactive question types (`single_choice`, `true_false`, `multi_select`, `short_answer`, `matching`, `fill_blanks`, `ordering`, `categorize`, `hotspot`) with server-side partial scoring, dual click/tap + drag student interactions, external-URL Hotspot zones, and full backwards compatibility.

**Architecture:** Use a hybrid polymorphic database schema (`question_type` + `config jsonb` on `quiz_questions`, keeping `quiz_options` intact for `single_choice`, and adding `earned_points` + `question_scores` to `quiz_submissions`) paired with a modular TypeScript quiz engine (`src/lib/quiz-engine/`) and dedicated React editor/player/review components per type. All answer keys stay strictly server-side (RLS blocks `anon` on `quiz_questions`/`quiz_options`, and `toPublicQuiz` strips answers and performs deterministic seeded shuffling/derangement before broadcast).

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript 5.8, Tailwind CSS 4, Supabase (PostgreSQL + Realtime Broadcast), `lucide-react`, Node.js built-in test runner (`node --experimental-strip-types --test`).

**Spec:** `docs/superpowers/specs/2026-12-12-quiz-question-types-design.md`

## Global Constraints

- Exact 9 `question_type` identifiers: `'single_choice' | 'true_false' | 'multi_select' | 'short_answer' | 'matching' | 'fill_blanks' | 'ordering' | 'categorize' | 'hotspot'`.
- Partial scoring (`0.00` to `1.00` per question, rounded to 4 decimals internally; `earned_points` stored as `numeric(6, 2)`, `score_percentage` as `Math.round((earned_points / total_questions) * 10000) / 100`).
- Zero third-party drag-and-drop libraries (React 19 compatibility); every manipulative player supports both click/tap and native HTML5/Pointer drag-and-drop.
- Hotspot uses external image URLs (`http://` or `https://`, max 2048 chars) only — NO new Supabase Storage bucket and NO upload endpoint.
- Zero leakage of correct answers (`is_correct`, `correct_value`, `accepted_answers`, `expected_number`, `tolerance`, pair mappings, `is_distractor`, `category_id`, `zone`, or unshuffled ordering indices) in `QuizPublic` or `anon` RLS.
- 100% backwards compatibility with existing `single_choice` questions and legacy `quiz_submissions` (`answers[qId]` as plain `string`, empty `question_scores: {}`, `earned_points` backfilled from `correct_count`).
- All user-facing copy in Spanish (`es-MX`), consistent with existing dark classroom theme (`#090A0F` / `#121622` + `--subject-accent`) and white professor reports theme.
- Commit only task-owned files by path (`git add -- <files>`) so unrelated working-tree modifications remain untouched.

## Review Focus

1. **Anti-cheat & malformed student submissions** — mapping multiple `left_id`s to one `right_id` in `matching`, reusing a `word_id` across slots in `fill_blanks`, duplicate IDs in `ordering`/`multi_select`, or `NaN`/out-of-bounds `[0,1]` coordinates in `hotspot` must never award extra or `NaN` credit (pinned in Task 3).
2. **Untouched `ordering` questions & `N = 2` derangement** — `seededDerangement` must place 0 items in their original index for all `N >= 2` (including `N = 2`), so an untouched submission always scores `0` and never counts toward `X / N respondidas` until reordered (pinned in Task 2 & Task 3).
3. **`es-MX` numeric parsing in `short_answer`** — `"1,600"` → `1600`, `"1,250.5"` → `1250.5`, `"1.250,5"` → `1250.5`, `"1,000,000"` → `1000000`, `"-12,500"` → `-12500`, `"1 600"` → `1600`, `"3,14"` → `3.14`, `"0,5"` → `0.5`, inclusive tolerance `Math.abs(n - expected) <= tolerance` (pinned in Task 2 & Task 3).
4. **Duplicate identical words in `fill_blanks`** — when the same target word appears in two blanks (e.g. `"{{sol}} ... {{sol}}"`), placing either `"sol"` chip in either `"sol"` slot scores full credit while still preventing one `word_id` from filling both slots (pinned in Task 3).
5. **Historical `single_choice` backwards compatibility & zero leakage** — legacy `answers[qId] = "<option_id>"` string format and empty `question_scores` must grade/review cleanly in Dashboard & Reports, and `toPublicQuiz` must leak zero answer fields across all 9 types (pinned in Task 3 & Task 4).

---

## File Structure

### Database
- Create: `supabase/migrations/0005_quiz_question_types_and_partial_scoring.sql` — schema columns, CHECK constraints, trigger update, `save_quiz_atomic` update, `quiz_submissions` partial-scoring columns, backfill, and ranking index.

### Shared Types & Quiz Engine
- Create: `src/types/quiz-types.ts` — discriminated unions for all 9 `QuestionConfig`, `PublicQuestionConfig`, `StudentQuestionAnswer`, `QuestionReviewDetail`, and `QUESTION_TYPE_META` UI metadata.
- Modify: `src/types/database.ts` — extend `QuizQuestionRow`, `QuizQuestionPublic`, `QuizSubmissionRow`, `LeaderboardEntry`, `QuestionBreakdownStat`, `PersonalQuestionReview`, `PersonalQuizSummary`, and `StudentReportRow` with typed quiz fields and partial-scoring metrics.
- Create: `src/lib/quiz-engine/shuffle.ts` — deterministic PRNG (`FNV-1a` + `Mulberry32`), `seededShuffle`, `seededDerangement`, `normalizeTextAnswer`, `parseNumericAnswerEsMx`, and `formatPoints`.
- Create: `src/lib/quiz-engine/validate.ts` — `validateQuestionInput` and `validateQuizPayload` for all 9 types (generates independent opaque IDs, parses `fill_blanks` templates, validates `hotspot` URLs and `[0,1]` zones).
- Create: `src/lib/quiz-engine/public.ts` — `toPublicQuestion` and `toPublicQuiz` (strips all answer keys and applies seeded shuffle/derangement).
- Create: `src/lib/quiz-engine/grade.ts` — `gradeQuestion`, `gradeQuizSubmission`, `buildPersonalQuestionReview`, and `buildCorrectAnswerSummary`.
- Create: `src/lib/quiz-engine/index.ts` — barrel re-exports.

### Server Queries, APIs & Reports
- Modify: `src/lib/quiz-queries.ts` — delegate validation/public sanitization to `quiz-engine`; update `buildQuizResultsDashboard` for `earned_points DESC` ranking, `partial_count`, average accuracy per question, and legacy fallback.
- Modify: `src/lib/session-live.ts` — pass trigger seed (`${quiz.id}:${session.quiz_started_at ?? ''}`) to `toPublicQuiz`; include `question_types` in `QuizMetaWithCount`.
- Modify: `src/app/api/profesor/sessions/[sessionId]/live-control/route.ts` — pass trigger seed to `toPublicQuiz` when triggering a quiz.
- Modify: `src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts` — accept polymorphic `answers`, grade via `gradeQuizSubmission`, and persist `earned_points`, `question_scores`, `correct_count`, `score_percentage`.
- Modify: `src/lib/reports.ts` & `src/components/professor/ReportsDashboardClient.tsx` — aggregate and format `total_earned_points` (fallback to `correct_count` for legacy rows) in UI and CSV.

### Professor Visual Editor UI
- Create: `src/components/quizzes/editors/QuestionTypeSelector.tsx`
- Create: `src/components/quizzes/editors/SingleChoiceEditor.tsx`
- Create: `src/components/quizzes/editors/TrueFalseEditor.tsx`
- Create: `src/components/quizzes/editors/MultiSelectEditor.tsx`
- Create: `src/components/quizzes/editors/ShortAnswerEditor.tsx`
- Create: `src/components/quizzes/editors/MatchingEditor.tsx`
- Create: `src/components/quizzes/editors/FillBlanksEditor.tsx`
- Create: `src/components/quizzes/editors/OrderingEditor.tsx`
- Create: `src/components/quizzes/editors/CategorizeEditor.tsx`
- Create: `src/components/quizzes/editors/HotspotEditor.tsx`
- Create: `src/components/quizzes/editors/QuestionConfigEditor.tsx` — dispatcher + draft helpers (`createDraftForType`, `draftFromQuizQuestion`, `serializeDraftQuestion`, `hasDraftContent`).
- Modify: `src/components/quizzes/QuizVisualEditorClient.tsx` — integrate type selector, `QuestionConfigEditor`, type-switch confirmation, and type badges on slide cards.

### Live Student Players UI
- Create: `src/components/quizzes/players/SingleChoicePlayer.tsx`
- Create: `src/components/quizzes/players/TrueFalsePlayer.tsx`
- Create: `src/components/quizzes/players/MultiSelectPlayer.tsx`
- Create: `src/components/quizzes/players/ShortAnswerPlayer.tsx`
- Create: `src/components/quizzes/players/MatchingPlayer.tsx`
- Create: `src/components/quizzes/players/FillBlanksPlayer.tsx`
- Create: `src/components/quizzes/players/OrderingPlayer.tsx`
- Create: `src/components/quizzes/players/CategorizePlayer.tsx`
- Create: `src/components/quizzes/players/HotspotPlayer.tsx`
- Create: `src/components/quizzes/players/QuestionPlayer.tsx` — dispatcher + `isQuestionAnswered` helper.
- Modify: `src/components/classroom/StudentPresentationClient.tsx` — polymorphic answer state, `touchedOrderingIds`, `X / N respondidas` counter, `<QuestionPlayer />` rendering.

### Results & Review UI
- Create: `src/components/quizzes/review/QuestionReviewCard.tsx` — student personal diff per question type (including Hotspot overlay).
- Create: `src/components/quizzes/review/GroupCorrectAnswerPreview.tsx` — concise group breakdown solution per type (including Hotspot mini preview).
- Modify: `src/components/quizzes/QuizResultsDashboard.tsx` — partial point formatting, 3-state badges (`Correcta` / `Parcial` / `Incorrecta`), 3-segment green/amber/red bars, and modular review cards.

### Automated Tests
- Create: `scripts/verify-quiz-engine.mts` — comprehensive unit tests for shuffle/derangement, `es-MX` numeric parser, validation, anti-leak `toPublicQuiz`, partial grading, anti-cheat, legacy compatibility, and review builders.
- Modify: `package.json` — run both `scripts/verify-edge-cases.mts` and `scripts/verify-quiz-engine.mts` in `npm test`.

---

### Task 1: Database Migration for Polymorphic Questions & Partial Scoring

**Files:**
- Create: `supabase/migrations/0005_quiz_question_types_and_partial_scoring.sql`
- Test: `scripts/verify-quiz-engine.mts` (SQL contract smoke check)

**Interfaces:**
- Consumes: Existing schema in `supabase/migrations/0001_initial_schema.sql` (`quiz_questions`, `quiz_options`, `quiz_submissions`, `validate_question_options_integrity()`, `save_quiz_atomic(...)`).
- Produces:
  - `public.quiz_questions.question_type text NOT NULL DEFAULT 'single_choice'`
  - `public.quiz_questions.config jsonb NOT NULL DEFAULT '{}'::jsonb`
  - `public.quiz_submissions.earned_points numeric(6, 2) NOT NULL DEFAULT 0`
  - `public.quiz_submissions.question_scores jsonb NOT NULL DEFAULT '{}'::jsonb`
  - Updated `public.validate_question_options_integrity()` and `public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb)`.

- [ ] **Step 1: Write `supabase/migrations/0005_quiz_question_types_and_partial_scoring.sql`**

Wrap in `BEGIN; ... COMMIT;` and make every DDL statement idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`, `DO $$ ... $$` for named constraints):
1. Add `question_type` (`DEFAULT 'single_choice'`) and `config` (`DEFAULT '{}'::jsonb`) to `public.quiz_questions`.
2. Add CHECK constraints `chk_quiz_questions_type` (all 9 exact types) and `chk_quiz_questions_config_object` (`jsonb_typeof(config) = 'object'`).
3. Replace `public.validate_question_options_integrity()`: fetch `question_type` for `target_question_id`; if `NOT FOUND` return `NULL`; if `question_type <> 'single_choice'` return `NULL`; otherwise keep the exact `total_opts >= 2` and `correct_opts = 1` checks.
4. Replace `public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb)` keeping `SECURITY DEFINER`, `SET search_path = public`, and `REVOKE ALL ... / GRANT EXECUTE ... TO service_role`. For each element `v_q` in `p_questions`: extract `v_type := COALESCE(NULLIF(btrim(v_q->>'question_type'), ''), 'single_choice')`, `v_config := COALESCE(v_q->'config', '{}'::jsonb)`, insert into `quiz_questions (quiz_id, prompt, question_type, config, sort_order)`, and insert into `quiz_options` only when `v_type = 'single_choice'`.
5. Add `earned_points numeric(6, 2) NOT NULL DEFAULT 0` and `question_scores jsonb NOT NULL DEFAULT '{}'::jsonb` to `public.quiz_submissions`, with CHECK constraints `chk_quiz_submissions_earned_points` (`earned_points >= 0`) and `chk_quiz_submissions_question_scores_object` (`jsonb_typeof(question_scores) = 'object'`).
6. Backfill historical rows: `UPDATE public.quiz_submissions SET earned_points = correct_count WHERE earned_points = 0 AND correct_count > 0;`.
7. Create index `idx_quiz_submissions_quiz_points_ranking ON public.quiz_submissions (quiz_id, earned_points DESC, elapsed_ms ASC, submitted_at ASC)`.
8. Confirm NO `anon`/`authenticated` RLS policies are added to `quiz_questions`, `quiz_options`, or `quiz_submissions`, and NO `quiz-media` Storage bucket is created.

- [ ] **Step 2: Verify SQL file completeness**

Inspect the file to confirm all 9 type literals match `Global Constraints`, `REVOKE`/`GRANT` matches `0001_initial_schema.sql`, and no syntax errors or missing semicolons exist.

- [ ] **Step 3: Commit**

```powershell
git add -- "supabase/migrations/0005_quiz_question_types_and_partial_scoring.sql"
git commit -m "db: add migration 0005 for multi-type quiz questions and partial scoring" -- "supabase/migrations/0005_quiz_question_types_and_partial_scoring.sql"
```

---

### Task 2: Shared Discriminated Types & Deterministic Shuffle / Parser Utilities

**Files:**
- Create: `src/types/quiz-types.ts`
- Modify: `src/types/database.ts`
- Create: `src/lib/quiz-engine/shuffle.ts`
- Create: `scripts/verify-quiz-engine.mts`
- Modify: `package.json`

**Interfaces:**
- Consumes: `QuizOptionRow`, `QuizOptionPublic` from `src/types/database.ts`.
- Produces:
  - `src/types/quiz-types.ts`:
    - `QUIZ_QUESTION_TYPES` (`readonly` tuple of all 9 string literals) & `QuizQuestionType`
    - `QUESTION_TYPE_META: Record<QuizQuestionType, { label: string; shortLabel: string; description: string; supportsPartialCredit: boolean }>`
    - Config types: `SingleChoiceConfig`, `TrueFalseConfig`, `MultiSelectConfig`, `ShortAnswerConfig`, `MatchingConfig`, `FillBlanksConfig`, `OrderingConfig`, `CategorizeConfig`, `HotspotConfig`, `HotspotZone`, `QuizQuestionConfig`
    - Public config types: `SingleChoicePublicConfig`, `TrueFalsePublicConfig`, `MultiSelectPublicConfig`, `ShortAnswerPublicConfig`, `MatchingPublicConfig`, `FillBlanksPublicConfig`, `OrderingPublicConfig`, `CategorizePublicConfig`, `HotspotPublicConfig`, `QuizQuestionPublicConfig`
    - Answer types: `SingleChoiceAnswer`, `TrueFalseAnswer`, `MultiSelectAnswer`, `ShortAnswerAnswer`, `MatchingAnswer`, `FillBlanksAnswer`, `OrderingAnswer`, `CategorizeAnswer`, `HotspotAnswer`, `StudentQuestionAnswer`, `StoredQuizAnswers` (`Record<string, StudentQuestionAnswer | string>`)
    - Review types: `QuestionReviewDetail` (discriminated union by `question_type`)
  - `src/lib/quiz-engine/shuffle.ts`:
    - `createSeededRng(seed: string): () => number`
    - `seededShuffle<T>(items: readonly T[], seed: string): T[]`
    - `seededDerangement<T>(items: readonly T[], seed: string): T[]`
    - `normalizeTextAnswer(raw: string, opts: { caseSensitive: boolean; ignoreAccents: boolean }): string`
    - `parseNumericAnswerEsMx(raw: string): number | null`
    - `formatPoints(value: number): string`

- [ ] **Step 1: Write failing tests in `scripts/verify-quiz-engine.mts` for Task 2 utilities**

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatPoints,
  normalizeTextAnswer,
  parseNumericAnswerEsMx,
  seededDerangement,
  seededShuffle,
} from '../src/lib/quiz-engine/shuffle.ts';

test('seededDerangement garantiza 0 elementos en su posicion original para N=2..10', () => {
  for (let n = 2; n <= 10; n++) {
    const items = Array.from({ length: n }, (_, i) => `item-${i}`);
    for (let trial = 0; trial < 25; trial++) {
      const result = seededDerangement(items, `seed-${n}-${trial}`);
      assert.equal(result.length, n);
      assert.deepEqual([...result].sort(), [...items].sort());
      for (let i = 0; i < n; i++) {
        assert.notEqual(result[i], items[i], `Fixed point at index ${i} for N=${n}`);
      }
    }
  }
  assert.deepEqual(
    seededShuffle(['a', 'b', 'c', 'd'], 'fixed-seed'),
    seededShuffle(['a', 'b', 'c', 'd'], 'fixed-seed')
  );
});

test('parseNumericAnswerEsMx maneja miles mexicanos, decimales con coma/punto y errores', () => {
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
  assert.equal(parseNumericAnswerEsMx('abc'), null);
  assert.equal(parseNumericAnswerEsMx('Infinity'), null);
});

test('normalizeTextAnswer y formatPoints', () => {
  assert.equal(
    normalizeTextAnswer('  Árbol   de  Decisión ', { caseSensitive: false, ignoreAccents: true }),
    'arbol de decision'
  );
  assert.equal(
    normalizeTextAnswer('Árbol', { caseSensitive: true, ignoreAccents: false }),
    'Árbol'
  );
  assert.equal(formatPoints(4), '4');
  assert.equal(formatPoints(4.5), '4.5');
  assert.equal(formatPoints(4.25), '4.25');
  assert.equal(formatPoints(4.001), '4');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --experimental-strip-types --test scripts/verify-quiz-engine.mts`
Expected: FAIL with module not found for `../src/lib/quiz-engine/shuffle.ts`.

- [ ] **Step 3: Create `src/types/quiz-types.ts`, update `src/types/database.ts`, and implement `src/lib/quiz-engine/shuffle.ts`**

- In `src/types/quiz-types.ts`: define all discriminated unions matching the exact shapes in Spec Section 4 (`HotspotZone` supports `rect` and `circle` with `cx, cy, rx, ry`; `FillBlanksConfig` has `template`, `blanks`, `word_bank`; `MatchingConfig` has `pairs` with independent `left_id` and `right_id`).
- In `src/types/database.ts`:
  - Import & re-export types from `./quiz-types.ts` (note `.ts` extension compatibility with `--experimental-strip-types` — match existing `src/lib/quiz-queries.ts` convention!).
  - Add `question_type: QuizQuestionType` and `config: QuizQuestionConfig` to `QuizQuestionRow`.
  - Add `question_type: QuizQuestionType` and `public_config: QuizQuestionPublicConfig` to `QuizQuestionPublic`.
  - Update `QuizSubmissionRow`: `answers: StoredQuizAnswers`, `earned_points?: number`, `question_scores?: Record<string, number>`.
  - Update `LeaderboardEntry`: add `earned_points: number`.
  - Update `QuestionBreakdownStat`: add `question_type: QuizQuestionType`, `partial_count: number`, `partial_percentage: number`, `average_score_percentage: number`, `correct_summary: string`, `hotspot_preview?: { image_url: string; zone: HotspotZone } | null`.
  - Update `PersonalQuestionReview`: add `question_type: QuizQuestionType`, `score: number`, `review_detail: QuestionReviewDetail`.
  - Update `PersonalQuizSummary`: add `earned_points: number`.
  - Update `QuizResultsDashboardData`: `group_total_earned_points: number`, `group_total_possible_points: number`.
  - Update `StudentReportRow`: add `total_earned_points: number`.
- In `src/lib/quiz-engine/shuffle.ts`:
  - `createSeededRng(seed)`: FNV-1a 32-bit hash feeding Mulberry32 PRNG.
  - `seededDerangement(items, seed)`: Sattolo's algorithm (single random cycle of length `N`, guaranteed zero fixed points in `O(N)` with zero retry loops for any `N >= 2`).
  - `parseNumericAnswerEsMx(raw)`: implement the exact 4-step rule from Spec Section 4 (#4), rejecting `NaN` and non-finite values.
  - `formatPoints(value)`: round to 2 decimals and strip trailing zeros (`4.00` → `'4'`, `4.50` → `'4.5'`, `4.25` → `'4.25'`).
- Update `package.json` `"test"` script to: `"node --experimental-strip-types --test scripts/verify-edge-cases.mts scripts/verify-quiz-engine.mts"`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS (all existing `verify-edge-cases.mts` tests + new `verify-quiz-engine.mts` tests pass).

- [ ] **Step 5: Commit**

```powershell
git add -- "src/types/quiz-types.ts" "src/types/database.ts" "src/lib/quiz-engine/shuffle.ts" "scripts/verify-quiz-engine.mts" "package.json"
git commit -m "feat(quiz): add polymorphic question types and seeded shuffle/parser utilities" -- "src/types/quiz-types.ts" "src/types/database.ts" "src/lib/quiz-engine/shuffle.ts" "scripts/verify-quiz-engine.mts" "package.json"
```

---

### Task 3: Modular Quiz Engine (`validate`, `public`, `grade`, `review`)

**Files:**
- Create: `src/lib/quiz-engine/validate.ts`
- Create: `src/lib/quiz-engine/public.ts`
- Create: `src/lib/quiz-engine/grade.ts`
- Create: `src/lib/quiz-engine/index.ts`
- Modify: `scripts/verify-quiz-engine.mts`

**Interfaces:**
- Consumes: `src/types/quiz-types.ts`, `src/types/database.ts`, `src/lib/quiz-engine/shuffle.ts`.
- Produces:
  - `validateQuizPayload(body: Record<string, unknown>): { valid: true; title: string; after_slide_index: number; time_limit_seconds: number; sort_order: number; questions: ValidatedQuestionInput[] } | { valid: false; error: string }`
  - `parseFillBlanksEditorText(rawText: string, distractors: string[]): { template: string; blanks: Array<{ slot_id: string; answer: string }>; word_bank: Array<{ id: string; label: string; is_distractor: boolean }> }`
  - `toPublicQuestion(question: QuizQuestionWithAnswers, seed: string): QuizQuestionPublic`
  - `toPublicQuiz(quiz: QuizFull, seed?: string): QuizPublic`
  - `gradeQuestion(question: QuizQuestionWithAnswers, rawAnswer: unknown): { score: number; is_correct: boolean }`
  - `gradeQuizSubmission(quiz: QuizFull, rawAnswers: Record<string, unknown>): { cleanAnswers: StoredQuizAnswers; questionScores: Record<string, number>; earnedPoints: number; correctCount: number; totalQuestions: number; scorePercentage: number }`
  - `buildCorrectAnswerSummary(question: QuizQuestionWithAnswers): { summary: string; hotspot_preview: { image_url: string; zone: HotspotZone } | null }`
  - `buildPersonalQuestionReview(question: QuizQuestionWithAnswers, rawAnswer: unknown, storedScore?: number): PersonalQuestionReview`

- [ ] **Step 1: Append failing tests to `scripts/verify-quiz-engine.mts` covering all 9 types + Review Focus #1–#5**

Add tests pinning:
1. `validateQuizPayload`:
   - Rejects invalid `question_type`, rejects `single_choice` with 2 correct options, rejects `multi_select` with 0 correct options, rejects `short_answer` text with 0 accepted answers or number with negative tolerance, rejects `matching` with <2 or >10 pairs, rejects `fill_blanks` with 0 blanks, rejects `ordering` with <2 items, rejects `categorize` with <2 categories or invalid `category_id`, rejects `hotspot` with `javascript:` URL or zone area below minimum (`width < 0.02` or `rx < 0.01`).
   - Accepts valid mixed 9-type quiz; verifies `matching` generates distinct opaque `left_id !== right_id` for every pair; verifies legacy payload without `question_type` defaults to `'single_choice'`.
2. `toPublicQuiz` anti-leakage across all 9 types:
   - Asserts `JSON.stringify(publicQuiz)` does NOT contain `is_correct`, `correct_value`, `accepted_answers`, `expected_number`, `tolerance`, `is_distractor`, `category_id`, or `zone`.
   - Asserts `matching.left_items` IDs have zero overlap with `matching.right_items` IDs.
   - Asserts `ordering.items` is a derangement (`publicItems[i].id !== originalItems[i].id` for all `i`).
3. `gradeQuizSubmission` & `gradeQuestion` partial scoring + anti-cheat:
   - `single_choice`: works for both `{ option_id }` and legacy plain `string`.
   - `true_false`: exact boolean match.
   - `multi_select`: 2 of 2 correct = `1`, 1 of 2 correct = `0.5`, 2 correct + 1 wrong = `0.5`, selecting all 4 (2 right, 2 wrong) = `0` (clamped at 0).
   - `short_answer`: text case/accent normalization + numeric `es-MX` (`"1,600"` vs `1600`, tolerance boundary `10.05` with expected `10` & tolerance `0.05` = `1`, `10.06` = `0`).
   - `matching`: 3/4 right = `0.75`; anti-cheat: mapping all 4 `left_id`s to the same `right_id` scores at most `0.25` (1/4).
   - `fill_blanks`: duplicate identical words (`"El {{sol}} brilla porque el {{sol}} emite luz"`): swapping the two `"sol"` chip IDs scores `1.0`; anti-cheat: placing the same `word_id` in both slots scores `0.5` (only credited once).
   - `ordering`: 2 of 4 in exact position = `0.5`; untouched deranged order = `0`; anti-cheat: repeating one ID 4 times only counts its first valid occurrence (`<= 0.25`).
   - `categorize`: 3/4 items right = `0.75`.
   - `hotspot`: `rect` inside = `1`, outside = `0`; `circle` (`cx:0.5, cy:0.5, rx:0.1, ry:0.2`) inside `(0.55, 0.6)` = `1`, outside `(0.65, 0.5)` = `0`; `NaN` or `x: 1.5` = `0`.
4. `buildPersonalQuestionReview`: builds accurate `review_detail` for each of the 9 types and handles missing/unanswered responses cleanly.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --experimental-strip-types --test scripts/verify-quiz-engine.mts`
Expected: FAIL with module not found for `validate.ts` / `public.ts` / `grade.ts`.

- [ ] **Step 3: Implement `validate.ts`, `public.ts`, `grade.ts`, and `index.ts`**

- `validate.ts`:
  - Enforce exact bounds from Spec Section 4 (`matching` 2–10 pairs, `fill_blanks` 1–10 blanks + 0–10 distractors, `ordering` 2–10 items, `categorize` 2–4 categories & 2–16 items, `multi_select` 2–10 options, `short_answer` 1–20 text variants, `hotspot` `http:`/`https:` URL ≤ 2048 chars + `[0,1]` bounds + min area).
  - Use `crypto.randomUUID()` for opaque IDs; in `matching`, always assign distinct `left_id` and `right_id` (and reject/regenerate if incoming `left_id === right_id`).
- `public.ts`:
  - `toPublicQuiz(quiz, seed = quiz.id)`: map each question through `toPublicQuestion(q, `${seed}:${q.id}`)`.
  - Use `seededDerangement` for `ordering.items` and `matching.right_items` (when `>= 2` items); use `seededShuffle` for `fill_blanks.word_bank` and `categorize.items`.
- `grade.ts`:
  - Round per-question scores to 4 decimals (`Math.round(raw * 10000) / 10000`); sum into `earnedPoints = Math.round(sum * 100) / 100`; `correctCount` increments only when `is_correct` is `true` (`score >= 1`); `scorePercentage = totalQuestions > 0 ? Math.round((earnedPoints / totalQuestions) * 10000) / 100 : 0`.
  - Sanitize `cleanAnswers` so only valid typed answer shapes (or legacy `single_choice` strings) are persisted to `quiz_submissions.answers`.
- `index.ts`: export all public symbols cleanly.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS (all assertions in `verify-edge-cases.mts` and `verify-quiz-engine.mts` pass).

- [ ] **Step 5: Commit**

```powershell
git add -- "src/lib/quiz-engine/validate.ts" "src/lib/quiz-engine/public.ts" "src/lib/quiz-engine/grade.ts" "src/lib/quiz-engine/index.ts" "scripts/verify-quiz-engine.mts"
git commit -m "feat(quiz): implement modular validation, sanitization, partial grading, and review engine" -- "src/lib/quiz-engine/validate.ts" "src/lib/quiz-engine/public.ts" "src/lib/quiz-engine/grade.ts" "src/lib/quiz-engine/index.ts" "scripts/verify-quiz-engine.mts"
```

---

### Task 4: Wire Server Queries, Submit/Live-Control APIs & Reports

**Files:**
- Modify: `src/lib/quiz-queries.ts`
- Modify: `src/lib/session-live.ts`
- Modify: `src/app/api/profesor/sessions/[sessionId]/live-control/route.ts`
- Modify: `src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts`
- Modify: `src/lib/reports.ts`
- Modify: `src/components/professor/ReportsDashboardClient.tsx`
- Modify: `scripts/verify-quiz-engine.mts`

**Interfaces:**
- Consumes: `src/lib/quiz-engine/index.ts` (`validateQuizPayload`, `toPublicQuiz`, `gradeQuizSubmission`, `gradeQuestion`, `buildPersonalQuestionReview`, `buildCorrectAnswerSummary`, `formatPoints`).
- Produces:
  - Updated `buildQuizResultsDashboard` returning `earned_points`, `partial_count`, `average_score_percentage`, `question_type`, `review_detail`, and `hotspot_preview`.
  - Updated `QuizMetaWithCount` in `src/lib/session-live.ts` including `question_types: QuizQuestionType[]`.
  - Updated `POST /api/sessions/[sessionId]/quizzes/[quizId]/submit` persisting `earned_points` and `question_scores`.
  - Updated `computeStudentReports` & `serializeReportsToCsvUtf8Bom` including `total_earned_points` (falling back to `correct_count` when `earned_points` is null/undefined).

- [ ] **Step 1: Add failing tests in `scripts/verify-quiz-engine.mts` for CSV partial points and legacy submission fallback**

Test `serializeReportsToCsvUtf8Bom` with fractional `total_earned_points` (e.g. `11.75` vs `12`) and verify `validateQuizPayload` / `toPublicQuiz` re-exported from `src/lib/quiz-queries.ts` handle multi-type quizzes while keeping `verify-edge-cases.mts` green.

- [ ] **Step 2: Run tests to verify new assertions fail**

Run: `npm test`
Expected: FAIL on missing `total_earned_points` in CSV/types.

- [ ] **Step 3: Update server modules and API routes**

- `src/lib/quiz-queries.ts`:
  - Re-export `validateQuizPayload` and `toPublicQuiz` from `./quiz-engine/index.ts`.
  - In `mapEmbeddedQuizToFull`: default `question_type` to `'single_choice'` and `config` to `{}` if missing.
  - In `buildQuizResultsDashboard`:
    - Query `quiz_submissions` ordered by `earned_points DESC, elapsed_ms ASC, submitted_at ASC` (with fallback `Number(sub.earned_points ?? sub.correct_count)` when computing totals).
    - Compute per-question `correct_count` (`score === 1`), `partial_count` (`score > 0 && score < 1`), `incorrect_count` (`score === 0`), percentages, `average_score_percentage`, `correct_summary`, and `hotspot_preview` (using stored `sub.question_scores[q.id]` when present, else computing live via `gradeQuestion(q, sub.answers?.[q.id])` for legacy rows).
    - Compute `group_total_earned_points`, `group_total_possible_points`, `group_correct_percentage` (based on earned/possible), and `group_incorrect_percentage`.
    - Populate `personal.earned_points` and `personal.questions` via `buildPersonalQuestionReview`.
- `src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts`:
  - Replace the `single_choice`-only `cleanAnswers` loop with `gradeQuizSubmission(fullQuiz, rawAnswers)`.
  - Insert `answers: graded.cleanAnswers`, `question_scores: graded.questionScores`, `earned_points: graded.earnedPoints`, `correct_count: graded.correctCount`, `total_questions: graded.totalQuestions`, `score_percentage: graded.scorePercentage`.
- `src/lib/session-live.ts` & `src/app/api/profesor/sessions/[sessionId]/live-control/route.ts`:
  - Select `quiz_questions(id, question_type)` in `quizzesMeta` queries to populate `question_types`.
  - Pass `seed = `${fullQuiz.id}:${session.quiz_started_at ?? ''}`` to `toPublicQuiz(fullQuiz, seed)`.
- `src/lib/reports.ts` & `src/components/professor/ReportsDashboardClient.tsx`:
  - Select `earned_points` in `subsQuery`; compute `total_earned_points = Math.round(sum(Number(s.earned_points ?? s.correct_count)) * 100) / 100`.
  - Display `formatPoints(row.total_earned_points)` in the reports table and export `Puntos Obtenidos` (or formatted `total_earned_points`) in CSV UTF-8 BOM.

- [ ] **Step 4: Run tests and typecheck**

Run: `npm test; npm run typecheck`
Expected: PASS (0 test failures, 0 TypeScript errors).

- [ ] **Step 5: Commit**

```powershell
git add -- "src/lib/quiz-queries.ts" "src/lib/session-live.ts" "src/app/api/profesor/sessions/[sessionId]/live-control/route.ts" "src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts" "src/lib/reports.ts" "src/components/professor/ReportsDashboardClient.tsx" "scripts/verify-quiz-engine.mts"
git commit -m "feat(quiz): wire multi-type grading, seeded broadcast, dashboard stats, and reports" -- "src/lib/quiz-queries.ts" "src/lib/session-live.ts" "src/app/api/profesor/sessions/[sessionId]/live-control/route.ts" "src/app/api/sessions/[sessionId]/quizzes/[quizId]/submit/route.ts" "src/lib/reports.ts" "src/components/professor/ReportsDashboardClient.tsx" "scripts/verify-quiz-engine.mts"
```

---

### Task 5: Professor Visual Editor — Sub-Editors for All 9 Question Types

**Files:**
- Create: `src/components/quizzes/editors/QuestionTypeSelector.tsx`
- Create: `src/components/quizzes/editors/SingleChoiceEditor.tsx`
- Create: `src/components/quizzes/editors/TrueFalseEditor.tsx`
- Create: `src/components/quizzes/editors/MultiSelectEditor.tsx`
- Create: `src/components/quizzes/editors/ShortAnswerEditor.tsx`
- Create: `src/components/quizzes/editors/MatchingEditor.tsx`
- Create: `src/components/quizzes/editors/FillBlanksEditor.tsx`
- Create: `src/components/quizzes/editors/OrderingEditor.tsx`
- Create: `src/components/quizzes/editors/CategorizeEditor.tsx`
- Create: `src/components/quizzes/editors/HotspotEditor.tsx`
- Create: `src/components/quizzes/editors/QuestionConfigEditor.tsx`
- Modify: `src/components/quizzes/QuizVisualEditorClient.tsx`

**Interfaces:**
- Consumes: `src/types/quiz-types.ts`, `src/types/database.ts`, `parseFillBlanksEditorText` from `src/lib/quiz-engine/validate.ts`.
- Produces:
  - `DraftQuestion` union/interface in `QuestionConfigEditor.tsx` plus helpers:
    - `createEmptyDraftQuestion(type?: QuizQuestionType): DraftQuestion`
    - `draftQuestionFromFull(q: QuizQuestionWithAnswers): DraftQuestion`
    - `serializeDraftQuestion(draft: DraftQuestion): Record<string, unknown>`
    - `hasDraftQuestionContent(draft: DraftQuestion): boolean`
  - `<QuestionTypeSelector value={...} onChange={...} />`
  - `<QuestionConfigEditor question={...} onChange={...} />`

- [ ] **Step 1: Build `QuestionTypeSelector.tsx` and the 4 core editors (`SingleChoiceEditor`, `TrueFalseEditor`, `MultiSelectEditor`, `ShortAnswerEditor`)**

- `QuestionTypeSelector`: compact 3x3 / responsive pill grid with `lucide-react` icon + short Spanish label for all 9 types, active state styled with `.badge-accent`.
- `SingleChoiceEditor`: preserves existing radio-circle UX (min 2 options, exactly 1 correct).
- `TrueFalseEditor`: two large toggle cards (`Verdadero` / `Falso`) marking `correct_value`.
- `MultiSelectEditor`: checkbox toggles allowing 1..N correct options, min 2 / max 10 options.
- `ShortAnswerEditor`: segmented toggle `Texto` / `Numérica`; in Texto: add/remove accepted answers + checkboxes `"Ignorar mayúsculas"` (checked by default) & `"Ignorar acentos"` (checked by default); in Numérica: `expected_number` + `tolerance` (`±`) inputs.

- [ ] **Step 2: Build the 5 rich interactive editors (`MatchingEditor`, `FillBlanksEditor`, `OrderingEditor`, `CategorizeEditor`, `HotspotEditor`)**

- `MatchingEditor`: 2-column pair rows (`Columna izquierda ↔ Columna derecha`), 2–10 pairs, badge stating *"La columna derecha se barajará automáticamente"*.
- `FillBlanksEditor`: textarea for sentence with `{{palabra}}` syntax + `"Insertar hueco"` button (wraps current textarea selection in `{{...}}` or inserts `{{palabra}}` at cursor), live preview rendering parsed blanks as numbered accent pills, and optional distractor chip list (add/remove 0–10 words).
- `OrderingEditor`: numbered list (`Paso 1`, `Paso 2`, ...) with `↑`/`↓` reorder and add/remove controls (2–10 steps) + info banner *"Escribe los pasos en el orden correcto; el sistema los desordenará para los estudiantes"*.
- `CategorizeEditor`: top section for 2–4 color-tagged categories, bottom section for 2–16 cards each with a fast category selector pill/dropdown.
- `HotspotEditor`: external URL input (`https://...` or `http://...`) with live image preview and explicit error message if the image fails to load; shape toggle (`Rectángulo` / `Círculo`); pointer-event drawing overlay directly over the rendered `<img>` computing normalized `0..1` coordinates (for Circle: reads `img.naturalWidth / img.naturalHeight` on load and stores `ry = rx * (naturalWidth / naturalHeight)` so the visual circle and server hit-test match identically at any screen size).

- [ ] **Step 3: Build `QuestionConfigEditor.tsx` and update `QuizVisualEditorClient.tsx`**

- In `QuizVisualEditorClient.tsx`:
  - Replace hardcoded `options` state with `DraftQuestion` managed via `QuestionConfigEditor`.
  - When switching a question's type, if `hasDraftQuestionContent(q)` is true, confirm via `window.confirm` before resetting its type-specific config (preserving `prompt`).
  - Update subtitle copy from *"Cada pregunta es de opción múltiple..."* to reflect multi-type quizzes with automatic partial credit.
  - Display compact type badges on slide quiz cards in the grid.

- [ ] **Step 4: Run typecheck to verify editor components compile cleanly**

Run: `npm run typecheck`
Expected: PASS (0 errors).

- [ ] **Step 5: Commit**

```powershell
git add -- "src/components/quizzes/editors" "src/components/quizzes/QuizVisualEditorClient.tsx"
git commit -m "feat(quiz-editor): add visual sub-editors for all 9 question types" -- "src/components/quizzes/editors" "src/components/quizzes/QuizVisualEditorClient.tsx"
```

---

### Task 6: Live Student Players for All 9 Question Types (Dual Click/Tap + Drag)

**Files:**
- Create: `src/components/quizzes/players/SingleChoicePlayer.tsx`
- Create: `src/components/quizzes/players/TrueFalsePlayer.tsx`
- Create: `src/components/quizzes/players/MultiSelectPlayer.tsx`
- Create: `src/components/quizzes/players/ShortAnswerPlayer.tsx`
- Create: `src/components/quizzes/players/MatchingPlayer.tsx`
- Create: `src/components/quizzes/players/FillBlanksPlayer.tsx`
- Create: `src/components/quizzes/players/OrderingPlayer.tsx`
- Create: `src/components/quizzes/players/CategorizePlayer.tsx`
- Create: `src/components/quizzes/players/HotspotPlayer.tsx`
- Create: `src/components/quizzes/players/QuestionPlayer.tsx`
- Modify: `src/components/classroom/StudentPresentationClient.tsx`

**Interfaces:**
- Consumes: `QuizQuestionPublic`, `StudentQuestionAnswer` from `src/types/database.ts` / `src/types/quiz-types.ts`; `seededShuffle` from `src/lib/quiz-engine/shuffle.ts`.
- Produces:
  - `<QuestionPlayer question={...} answer={...} studentId={...} onChange={...} onOrderingTouched={...} disabled={...} />`
  - `isQuestionAnswered(question: QuizQuestionPublic, answer: StudentQuestionAnswer | undefined, orderingTouched: boolean): boolean`

- [ ] **Step 1: Build the 4 straightforward players (`SingleChoicePlayer`, `TrueFalsePlayer`, `MultiSelectPlayer`, `ShortAnswerPlayer`)**

- `SingleChoicePlayer`: matches existing radio-card styling, emits `{ option_id }`.
- `TrueFalsePlayer`: 2-column large cards (`Verdadero` / `Falso`), emits `{ value: boolean }`.
- `MultiSelectPlayer`: checkbox cards with hint *"Puedes seleccionar varias opciones"*, emits `{ option_ids: string[] }`.
- `ShortAnswerPlayer`: clean input (`inputMode="decimal"` for number, `inputMode="text"` for text) with hint *"Usa punto (.) para decimales"* in number mode, emits `{ value: string }`.

- [ ] **Step 2: Build the 5 rich interactive players (`MatchingPlayer`, `FillBlanksPlayer`, `OrderingPlayer`, `CategorizePlayer`, `HotspotPlayer`)**

- `MatchingPlayer`:
  - Applies deterministic client-side display shuffle to `right_items` using `seededShuffle(right_items, `${studentId}:${question.id}:match`)`.
  - Tap left item → tap right item (or drag right card onto left card) to link; displays shared numbered color pill on both sides + `×` unlink button; prevents reusing an already-paired right item without automatically moving/relinking it cleanly.
- `FillBlanksPlayer`:
  - Applies deterministic client-side shuffle to `word_bank` using `${studentId}:${question.id}:blanks`.
  - Renders `template` split by `{{slot_id}}` into inline clickable/droppable blank slots + word bank chips below. Clicking a chip fills the currently focused slot (or first empty slot); dragging a chip drops it into a slot; clicking a filled slot returns its chip to the bank.
- `OrderingPlayer`:
  - Initializes displayed list from server-deranged `public_config.items`.
  - Every card supports HTML5 drag-and-drop reordering AND always-visible `↑` / `↓` buttons (accessible on mobile & keyboard). Calls `onOrderingTouched()` and emits `{ ordered_ids }` on first interaction.
- `CategorizePlayer`:
  - Applies deterministic client-side shuffle to `items` using `${studentId}:${question.id}:cat`.
  - Top pool of unassigned cards + 2–4 category buckets below. Supports drag card → bucket AND tap card → tap bucket; clicking a placed card selects it to move or returns it to the pool.
- `HotspotPlayer`:
  - Renders `public_config.image_url` inside a `relative inline-block` container with `cursor-crosshair` (plus fallback notice if the external image URL fails to load).
  - Clicking/tapping computes normalized `(x, y)` clamped to `[0, 1]` via `getBoundingClientRect()` and renders an animated pin marker; tapping again repositions the pin.

- [ ] **Step 3: Build `QuestionPlayer.tsx` and update `StudentPresentationClient.tsx`**

- In `StudentPresentationClient.tsx`:
  - Change `selectedAnswers` state to `Record<string, StudentQuestionAnswer>` and add `touchedOrderingIds: Set<string>` (reset both when `session.active_quiz_id` changes).
  - Display progress indicator (`X / N respondidas`) in the sticky quiz header using `isQuestionAnswered`.
  - Render `<QuestionPlayer />` for each question in `activeQuizPublic.questions`.
  - Update the professor preview message to reflect mixed question types instead of *"preguntas de opción múltiple"*.

- [ ] **Step 4: Run typecheck**

Run: `npm run typecheck`
Expected: PASS (0 errors).

- [ ] **Step 5: Commit**

```powershell
git add -- "src/components/quizzes/players" "src/components/classroom/StudentPresentationClient.tsx"
git commit -m "feat(quiz-player): add live dual-interaction student players for all 9 question types" -- "src/components/quizzes/players" "src/components/classroom/StudentPresentationClient.tsx"
```

---

### Task 7: Post-Quiz Results Dashboard & Type-Specific Review Views

**Files:**
- Create: `src/components/quizzes/review/QuestionReviewCard.tsx`
- Create: `src/components/quizzes/review/GroupCorrectAnswerPreview.tsx`
- Modify: `src/components/quizzes/QuizResultsDashboard.tsx`

**Interfaces:**
- Consumes: `QuizResultsDashboardData`, `PersonalQuestionReview`, `QuestionBreakdownStat`, `formatPoints` from `src/types/database.ts` and `src/lib/quiz-engine/shuffle.ts`.
- Produces:
  - `<QuestionReviewCard review={...} index={...} participated={...} />`
  - `<GroupCorrectAnswerPreview stat={...} isProjector={...} />`

- [ ] **Step 1: Build `QuestionReviewCard.tsx` and `GroupCorrectAnswerPreview.tsx`**

- `QuestionReviewCard`:
  - Header with question number, type badge, prompt, and 3-state score pill when `participated` is true:
    - `score >= 1` → green `"Correcta (100%)"`
    - `score > 0 && score < 1` → amber `"Parcial (${Math.round(score * 100)}%)"`
    - `score <= 0` → rose `"Incorrecta (0%)"`
  - Type-specific visual diff body for all 9 types:
    - `single_choice`, `true_false`, `short_answer`: shows student's answer vs. correct answer.
    - `multi_select`: lists options highlighting hits (green), missed correct (amber), and wrong selections (rose).
    - `matching`: pair-by-pair list showing student match with check/cross and correct right item when wrong.
    - `fill_blanks`: renders sentence inline with each filled blank highlighted green (right) or rose + correct word in parentheses (wrong).
    - `ordering`: numbered list showing student's order side-by-side with correct order and per-position checkmarks.
    - `categorize`: cards grouped or listed with student category vs. correct category.
    - `hotspot`: renders the image with the green target zone (`rect` or `circle` SVG/CSS overlay in `%`) and the student's pin marker (green if inside, rose if outside).
- `GroupCorrectAnswerPreview`:
  - Displays concise `correct_summary` text for text/choice/compound questions, and for `hotspot` renders a compact thumbnail of `image_url` with the green target zone overlay.

- [ ] **Step 2: Update `QuizResultsDashboard.tsx`**

- Personal summary header: show `formatPoints(data.personal.earned_points)` of `total_questions` puntos (`score_percentage%`) alongside exact counts of perfect/partial/incorrect questions.
- Top 3 leaderboard: display `${formatPoints(entry.earned_points)}/${entry.total_questions} (${entry.score_percentage}%)`.
- Group global bar: reflect `group_correct_percentage` / `group_incorrect_percentage` based on earned vs. missed points.
- Group per-question breakdown: render 3-segment bar (green `correct_percentage`, amber `partial_percentage`, rose `incorrect_percentage`), show average accuracy percentage + perfect/partial/incorrect counts, and mount `<GroupCorrectAnswerPreview />`.
- Replace inline personal review loop with `<QuestionReviewCard />`.

- [ ] **Step 3: Run typecheck**

Run: `npm run typecheck`
Expected: PASS (0 errors).

- [ ] **Step 4: Commit**

```powershell
git add -- "src/components/quizzes/review" "src/components/quizzes/QuizResultsDashboard.tsx"
git commit -m "feat(quiz-results): add partial-credit dashboard and type-specific review views" -- "src/components/quizzes/review" "src/components/quizzes/QuizResultsDashboard.tsx"
```

---

### Task 8: Final Verification (Tests, Typecheck, Lint, Production Build)

**Files:**
- Verify all created and modified files across Tasks 1–7.

- [ ] **Step 1: Run full test suite**

Run: `npm test`
Expected: PASS (all tests in `scripts/verify-edge-cases.mts` and `scripts/verify-quiz-engine.mts` pass with 0 failures).

- [ ] **Step 2: Run TypeScript typecheck and ESLint**

Run: `npm run typecheck; npm run lint`
Expected: PASS (0 TypeScript errors, 0 ESLint errors).

- [ ] **Step 3: Run Next.js production build**

Run: `npm run build`
Expected: PASS (production build succeeds cleanly with all App Router pages and API routes compiled).

- [ ] **Step 4: Apply or verify database migration `0005` on Supabase (if requested/connected)**

Verify whether the user wants `0005_quiz_question_types_and_partial_scoring.sql` applied directly to their Supabase project via MCP or run manually in Supabase SQL Editor.

- [ ] **Step 5: Final fixup commit if Step 2–3 required any small adjustment**

```powershell
git status --short
```
Verify no untracked temporary files were left behind and existing user modifications remain untouched.
