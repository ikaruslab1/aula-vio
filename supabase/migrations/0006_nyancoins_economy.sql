-- ============================================================================
-- Migración 0006: Economía de Nyancoins (recompensas por quiz, banco y transferencias)
-- Motor: PostgreSQL / Supabase
-- ============================================================================

-- ============================================================================
-- 1. EXTENDER `quizzes` CON `coins_per_correct`
-- ============================================================================
ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS coins_per_correct integer NOT NULL DEFAULT 10;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_quizzes_coins_per_correct'
  ) THEN
    ALTER TABLE public.quizzes
      ADD CONSTRAINT chk_quizzes_coins_per_correct
      CHECK (coins_per_correct >= 0 AND coins_per_correct <= 1000);
  END IF;
END;
$$;

-- ============================================================================
-- 2. ACTUALIZAR `save_quiz_atomic` PARA ACEPTAR `p_coins_per_correct` OPCIONAL
-- ============================================================================
DROP FUNCTION IF EXISTS public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb);

CREATE OR REPLACE FUNCTION public.save_quiz_atomic(
  p_quiz_id uuid,
  p_session_id uuid,
  p_after_slide_index integer,
  p_title text,
  p_time_limit_seconds integer,
  p_sort_order integer,
  p_questions jsonb,
  p_coins_per_correct integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz_id uuid;
  v_q jsonb;
  v_opt jsonb;
  v_question_id uuid;
  v_question_type text;
  v_config jsonb;
  v_q_idx integer := 0;
  v_opt_idx integer := 0;
  v_coins integer;
BEGIN
  IF jsonb_typeof(p_questions) <> 'array' OR jsonb_array_length(p_questions) < 1 THEN
    RAISE EXCEPTION 'El quiz debe contener al menos una pregunta.';
  END IF;

  IF p_coins_per_correct IS NOT NULL AND (p_coins_per_correct < 0 OR p_coins_per_correct > 1000) THEN
    RAISE EXCEPTION 'Las nyancoins por respuesta correcta deben estar entre 0 y 1000.';
  END IF;

  IF p_quiz_id IS NULL THEN
    v_coins := COALESCE(p_coins_per_correct, 10);

    INSERT INTO public.quizzes (
      session_id,
      after_slide_index,
      title,
      time_limit_seconds,
      sort_order,
      coins_per_correct
    )
    VALUES (
      p_session_id,
      p_after_slide_index,
      p_title,
      p_time_limit_seconds,
      COALESCE(p_sort_order, 0),
      v_coins
    )
    RETURNING id INTO v_quiz_id;
  ELSE
    UPDATE public.quizzes
    SET
      after_slide_index = p_after_slide_index,
      title = p_title,
      time_limit_seconds = p_time_limit_seconds,
      sort_order = COALESCE(p_sort_order, sort_order),
      coins_per_correct = COALESCE(p_coins_per_correct, coins_per_correct)
    WHERE id = p_quiz_id AND session_id = p_session_id
    RETURNING id INTO v_quiz_id;

    IF v_quiz_id IS NULL THEN
      RAISE EXCEPTION 'No se encontró el quiz solicitado para esta sesión.';
    END IF;

    DELETE FROM public.quiz_questions WHERE quiz_id = v_quiz_id;
  END IF;

  FOR v_q IN SELECT * FROM jsonb_array_elements(p_questions)
  LOOP
    v_question_type := COALESCE(NULLIF(btrim(v_q->>'question_type'), ''), 'single_choice');
    v_config := CASE
      WHEN v_q ? 'config' AND jsonb_typeof(v_q->'config') = 'object' THEN v_q->'config'
      ELSE '{}'::jsonb
    END;

    INSERT INTO public.quiz_questions (
      quiz_id,
      prompt,
      question_type,
      config,
      sort_order
    )
    VALUES (
      v_quiz_id,
      btrim(v_q->>'prompt'),
      v_question_type,
      v_config,
      v_q_idx
    )
    RETURNING id INTO v_question_id;

    IF v_question_type = 'single_choice' THEN
      v_opt_idx := 0;
      FOR v_opt IN SELECT * FROM jsonb_array_elements(COALESCE(v_q->'options', '[]'::jsonb))
      LOOP
        INSERT INTO public.quiz_options (
          question_id,
          label,
          is_correct,
          sort_order
        )
        VALUES (
          v_question_id,
          btrim(v_opt->>'label'),
          COALESCE((v_opt->>'is_correct')::boolean, false),
          v_opt_idx
        );
        v_opt_idx := v_opt_idx + 1;
      END LOOP;
    END IF;

    v_q_idx := v_q_idx + 1;
  END LOOP;

  RETURN v_quiz_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb, integer) TO service_role;

-- ============================================================================
-- 3. TABLA: nyancoin_wallets (saldo cacheado actualizado atómicamente)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.nyancoin_wallets (
  student_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  balance integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_nyancoin_wallets_balance CHECK (balance >= 0)
);

DROP TRIGGER IF EXISTS trg_nyancoin_wallets_updated_at ON public.nyancoin_wallets;
CREATE TRIGGER trg_nyancoin_wallets_updated_at
  BEFORE UPDATE ON public.nyancoin_wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.nyancoin_wallets ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 4. TABLA: nyancoin_transactions (ledger inmutable de movimientos)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.nyancoin_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  kind text NOT NULL,
  source_submission_id uuid,
  counterparty_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  transfer_group_id uuid,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_nyancoin_tx_amount_nonzero CHECK (amount <> 0),
  CONSTRAINT chk_nyancoin_tx_kind CHECK (
    kind IN ('quiz_reward', 'transfer_out', 'transfer_in', 'professor_gift', 'purchase')
  ),
  CONSTRAINT chk_nyancoin_tx_metadata_object CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_nyancoin_tx_quiz_reward
  ON public.nyancoin_transactions (source_submission_id)
  WHERE (kind = 'quiz_reward' AND source_submission_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_nyancoin_tx_student_created
  ON public.nyancoin_transactions (student_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_nyancoin_tx_created
  ON public.nyancoin_transactions (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_nyancoin_tx_transfer_group
  ON public.nyancoin_transactions (transfer_group_id)
  WHERE (transfer_group_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_nyancoin_tx_kind
  ON public.nyancoin_transactions (kind);

ALTER TABLE public.nyancoin_transactions ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 5. RPC: nyancoin_award_submission (idempotente, también usado en backfill)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.nyancoin_award_submission(
  p_submission_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub RECORD;
  v_coins_per_correct integer;
  v_total integer := 0;
  v_correct_count integer := 0;
  v_partial_count integer := 0;
  v_has_scores boolean := false;
  v_kv RECORD;
  v_score numeric;
  v_tx_id uuid;
BEGIN
  IF p_submission_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT
    sub.id,
    sub.student_id,
    sub.question_scores,
    sub.correct_count,
    sub.total_questions,
    q.title AS quiz_title,
    COALESCE(q.coins_per_correct, 10) AS coins_per_correct,
    s.title AS session_title,
    subj.name AS subject_name
  INTO v_sub
  FROM public.quiz_submissions sub
  JOIN public.quizzes q ON q.id = sub.quiz_id
  JOIN public.sessions s ON s.id = sub.session_id
  JOIN public.subjects subj ON subj.id = s.subject_id
  WHERE sub.id = p_submission_id;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  v_coins_per_correct := GREATEST(0, COALESCE(v_sub.coins_per_correct, 10));
  IF v_coins_per_correct = 0 THEN
    RETURN 0;
  END IF;

  IF v_sub.question_scores IS NOT NULL
     AND jsonb_typeof(v_sub.question_scores) = 'object'
     AND EXISTS (SELECT 1 FROM jsonb_object_keys(v_sub.question_scores) LIMIT 1) THEN
    v_has_scores := true;
  END IF;

  IF v_has_scores THEN
    FOR v_kv IN SELECT key, value FROM jsonb_each_text(v_sub.question_scores)
    LOOP
      BEGIN
        v_score := LEAST(1::numeric, GREATEST(0::numeric, v_kv.value::numeric));
      EXCEPTION WHEN OTHERS THEN
        v_score := 0;
      END;

      IF v_score >= 1 THEN
        v_correct_count := v_correct_count + 1;
      ELSIF v_score > 0 THEN
        v_partial_count := v_partial_count + 1;
      END IF;

      v_total := v_total + ROUND(v_score * v_coins_per_correct)::integer;
    END LOOP;
  ELSE
    -- Fallback retroactivo para entregas previas a la migración 0005
    v_correct_count := GREATEST(0, COALESCE(v_sub.correct_count, 0));
    v_partial_count := 0;
    v_total := v_correct_count * v_coins_per_correct;
  END IF;

  IF v_total <= 0 THEN
    RETURN 0;
  END IF;

  INSERT INTO public.nyancoin_transactions (
    student_id,
    amount,
    kind,
    source_submission_id,
    metadata
  )
  VALUES (
    v_sub.student_id,
    v_total,
    'quiz_reward',
    v_sub.id,
    jsonb_build_object(
      'quiz_title', v_sub.quiz_title,
      'session_title', v_sub.session_title,
      'subject_name', v_sub.subject_name,
      'coins_per_correct', v_coins_per_correct,
      'correct_count', v_correct_count,
      'partial_count', v_partial_count,
      'total_questions', GREATEST(0, COALESCE(v_sub.total_questions, 0))
    )
  )
  ON CONFLICT (source_submission_id)
    WHERE (kind = 'quiz_reward' AND source_submission_id IS NOT NULL)
    DO NOTHING
  RETURNING id INTO v_tx_id;

  IF v_tx_id IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.nyancoin_wallets (student_id, balance)
  VALUES (v_sub.student_id, v_total)
  ON CONFLICT (student_id)
  DO UPDATE SET balance = public.nyancoin_wallets.balance + EXCLUDED.balance;

  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.nyancoin_award_submission(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nyancoin_award_submission(uuid) TO service_role;

-- ============================================================================
-- 6. RPC: nyancoin_transfer (transferencia atómica estudiante -> estudiante)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.nyancoin_transfer(
  p_from uuid,
  p_to uuid,
  p_amount integer,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_from_user RECORD;
  v_to_user RECORD;
  v_from_name text;
  v_to_name text;
  v_note text;
  v_first_id uuid;
  v_second_id uuid;
  v_balance integer;
  v_group_id uuid;
BEGIN
  IF p_from IS NULL OR p_to IS NULL THEN
    RAISE EXCEPTION 'Debes especificar el emisor y el destinatario.';
  END IF;

  IF p_from = p_to THEN
    RAISE EXCEPTION 'No puedes transferir nyancoins a tu propia cuenta.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El monto a transferir debe ser un entero mayor a 0.';
  END IF;

  SELECT id, first_name, paternal_surname, maternal_surname, group_code, role
  INTO v_from_user
  FROM public.users
  WHERE id = p_from;

  IF NOT FOUND OR v_from_user.role <> 'student' THEN
    RAISE EXCEPTION 'Solo los estudiantes pueden realizar transferencias desde su banco.';
  END IF;

  SELECT id, first_name, paternal_surname, maternal_surname, group_code, role
  INTO v_to_user
  FROM public.users
  WHERE id = p_to;

  IF NOT FOUND OR v_to_user.role <> 'student' THEN
    RAISE EXCEPTION 'El destinatario debe ser un estudiante registrado.';
  END IF;

  v_from_name := btrim(concat_ws(' ', v_from_user.first_name, v_from_user.paternal_surname, v_from_user.maternal_surname));
  v_to_name := btrim(concat_ws(' ', v_to_user.first_name, v_to_user.paternal_surname, v_to_user.maternal_surname));
  v_note := NULLIF(LEFT(btrim(COALESCE(p_note, '')), 140), '');

  -- Asegurar filas de billetera en orden determinístico por UUID para evitar deadlocks
  IF p_from < p_to THEN
    v_first_id := p_from;
    v_second_id := p_to;
  ELSE
    v_first_id := p_to;
    v_second_id := p_from;
  END IF;

  INSERT INTO public.nyancoin_wallets (student_id, balance)
  VALUES (v_first_id, 0), (v_second_id, 0)
  ON CONFLICT (student_id) DO NOTHING;

  PERFORM 1
  FROM public.nyancoin_wallets
  WHERE student_id IN (v_first_id, v_second_id)
  ORDER BY student_id ASC
  FOR UPDATE;

  SELECT balance
  INTO v_balance
  FROM public.nyancoin_wallets
  WHERE student_id = p_from;

  IF COALESCE(v_balance, 0) < p_amount THEN
    RAISE EXCEPTION 'Saldo insuficiente de nyancoins.';
  END IF;

  UPDATE public.nyancoin_wallets
  SET balance = balance - p_amount
  WHERE student_id = p_from;

  UPDATE public.nyancoin_wallets
  SET balance = balance + p_amount
  WHERE student_id = p_to;

  v_group_id := gen_random_uuid();

  -- Privacidad: nunca incluir account_number en metadata
  INSERT INTO public.nyancoin_transactions (
    student_id,
    amount,
    kind,
    counterparty_id,
    transfer_group_id,
    created_by,
    note,
    metadata
  )
  VALUES
    (
      p_from,
      -p_amount,
      'transfer_out',
      p_to,
      v_group_id,
      p_from,
      v_note,
      jsonb_build_object(
        'counterparty_name', v_to_name,
        'counterparty_group', v_to_user.group_code
      )
    ),
    (
      p_to,
      p_amount,
      'transfer_in',
      p_from,
      v_group_id,
      p_from,
      v_note,
      jsonb_build_object(
        'counterparty_name', v_from_name,
        'counterparty_group', v_from_user.group_code
      )
    );

  RETURN v_group_id;
END;
$$;

REVOKE ALL ON FUNCTION public.nyancoin_transfer(uuid, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nyancoin_transfer(uuid, uuid, integer, text) TO service_role;

-- ============================================================================
-- 7. RPC: nyancoin_professor_gift (regalo docente a uno o varios estudiantes)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.nyancoin_professor_gift(
  p_professor uuid,
  p_student_ids uuid[],
  p_amount integer,
  p_note text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prof RECORD;
  v_prof_name text;
  v_note text;
  v_student_id uuid;
  v_count integer := 0;
BEGIN
  SELECT id, first_name, paternal_surname, maternal_surname, role
  INTO v_prof
  FROM public.users
  WHERE id = p_professor;

  IF NOT FOUND OR v_prof.role <> 'professor' THEN
    RAISE EXCEPTION 'Únicamente el profesor puede regalar nyancoins.';
  END IF;

  IF p_amount IS NULL OR p_amount < 1 OR p_amount > 100000 THEN
    RAISE EXCEPTION 'El monto del regalo debe ser un entero entre 1 y 100000 nyancoins.';
  END IF;

  v_note := NULLIF(LEFT(btrim(COALESCE(p_note, '')), 200), '');
  IF v_note IS NULL THEN
    RAISE EXCEPTION 'La nota o motivo es obligatorio para regalar nyancoins.';
  END IF;

  IF p_student_ids IS NULL OR array_length(p_student_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Debes seleccionar al menos un estudiante destinatario.';
  END IF;

  v_prof_name := btrim(concat_ws(' ', v_prof.first_name, v_prof.paternal_surname, v_prof.maternal_surname));

  FOR v_student_id IN
    SELECT DISTINCT u.id
    FROM public.users u
    WHERE u.id = ANY(p_student_ids)
      AND u.role = 'student'
    ORDER BY u.id ASC
  LOOP
    INSERT INTO public.nyancoin_transactions (
      student_id,
      amount,
      kind,
      created_by,
      note,
      metadata
    )
    VALUES (
      v_student_id,
      p_amount,
      'professor_gift',
      p_professor,
      v_note,
      jsonb_build_object('professor_name', v_prof_name)
    );

    INSERT INTO public.nyancoin_wallets (student_id, balance)
    VALUES (v_student_id, p_amount)
    ON CONFLICT (student_id)
    DO UPDATE SET balance = public.nyancoin_wallets.balance + EXCLUDED.balance;

    v_count := v_count + 1;
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'No se encontraron estudiantes válidos para recibir el regalo.';
  END IF;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.nyancoin_professor_gift(uuid, uuid[], integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nyancoin_professor_gift(uuid, uuid[], integer, text) TO service_role;
