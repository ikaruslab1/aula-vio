-- ============================================================================
-- Migración 0005: Tipos de preguntas interactivas y puntaje parcial en quizzes
-- Motor: PostgreSQL / Supabase
-- Retrocompatible al 100% con preguntas `single_choice` y entregas previas.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. EXTENDER `quiz_questions` CON `question_type` Y `config`
-- ============================================================================
ALTER TABLE public.quiz_questions
  ADD COLUMN IF NOT EXISTS question_type text NOT NULL DEFAULT 'single_choice',
  ADD COLUMN IF NOT EXISTS config jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_quiz_questions_type'
  ) THEN
    ALTER TABLE public.quiz_questions
      ADD CONSTRAINT chk_quiz_questions_type CHECK (
        question_type IN (
          'single_choice',
          'true_false',
          'multi_select',
          'short_answer',
          'matching',
          'fill_blanks',
          'ordering',
          'categorize',
          'hotspot'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_quiz_questions_config_object'
  ) THEN
    ALTER TABLE public.quiz_questions
      ADD CONSTRAINT chk_quiz_questions_config_object
      CHECK (jsonb_typeof(config) = 'object');
  END IF;
END;
$$;

-- ============================================================================
-- 2. ACTUALIZAR TRIGGER DE INTEGRIDAD DE `quiz_options`
-- Solo exige >= 2 opciones y exactamente 1 correcta para `single_choice`.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.validate_question_options_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  target_question_id uuid;
  v_question_type text;
  total_opts integer;
  correct_opts integer;
BEGIN
  IF TG_TABLE_NAME = 'quiz_questions' THEN
    target_question_id := COALESCE(NEW.id, OLD.id);
  ELSE
    target_question_id := COALESCE(NEW.question_id, OLD.question_id);
  END IF;

  SELECT question_type
    INTO v_question_type
  FROM public.quiz_questions
  WHERE id = target_question_id;

  -- Si la pregunta fue eliminada (ej. borrado en cascada), no validar
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Solo las preguntas `single_choice` almacenan opciones en `quiz_options`
  IF v_question_type <> 'single_choice' THEN
    RETURN NULL;
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE is_correct = true)
  INTO total_opts, correct_opts
  FROM public.quiz_options
  WHERE question_id = target_question_id;

  IF total_opts < 2 THEN
    RAISE EXCEPTION 'Cada pregunta de opción múltiple debe tener al menos 2 opciones (pregunta % tiene %).', target_question_id, total_opts;
  END IF;

  IF correct_opts <> 1 THEN
    RAISE EXCEPTION 'Cada pregunta de opción múltiple debe tener exactamente 1 opción correcta (pregunta % tiene %).', target_question_id, correct_opts;
  END IF;

  RETURN NULL;
END;
$$;

-- ============================================================================
-- 3. ACTUALIZAR RPC TRANSACCIONAL `save_quiz_atomic`
-- Conserva la firma exacta de 7 parámetros para compatibilidad directa.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.save_quiz_atomic(
  p_quiz_id uuid,
  p_session_id uuid,
  p_after_slide_index integer,
  p_title text,
  p_time_limit_seconds integer,
  p_sort_order integer,
  p_questions jsonb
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
BEGIN
  IF jsonb_typeof(p_questions) <> 'array' OR jsonb_array_length(p_questions) < 1 THEN
    RAISE EXCEPTION 'El quiz debe contener al menos una pregunta.';
  END IF;

  IF p_quiz_id IS NULL THEN
    INSERT INTO public.quizzes (
      session_id,
      after_slide_index,
      title,
      time_limit_seconds,
      sort_order
    )
    VALUES (
      p_session_id,
      p_after_slide_index,
      p_title,
      p_time_limit_seconds,
      COALESCE(p_sort_order, 0)
    )
    RETURNING id INTO v_quiz_id;
  ELSE
    UPDATE public.quizzes
    SET
      after_slide_index = p_after_slide_index,
      title = p_title,
      time_limit_seconds = p_time_limit_seconds,
      sort_order = COALESCE(p_sort_order, sort_order)
    WHERE id = p_quiz_id AND session_id = p_session_id
    RETURNING id INTO v_quiz_id;

    IF v_quiz_id IS NULL THEN
      RAISE EXCEPTION 'No se encontró el quiz solicitado para esta sesión.';
    END IF;

    -- Reemplazar preguntas y opciones de forma limpia dentro de la misma transacción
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

REVOKE ALL ON FUNCTION public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb) TO service_role;

-- ============================================================================
-- 4. EXTENDER `quiz_submissions` PARA PUNTAJE PARCIAL (`earned_points`, `question_scores`)
-- ============================================================================
ALTER TABLE public.quiz_submissions
  ADD COLUMN IF NOT EXISTS earned_points numeric(6, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS question_scores jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_quiz_submissions_earned_points'
  ) THEN
    ALTER TABLE public.quiz_submissions
      ADD CONSTRAINT chk_quiz_submissions_earned_points
      CHECK (earned_points >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_quiz_submissions_question_scores_object'
  ) THEN
    ALTER TABLE public.quiz_submissions
      ADD CONSTRAINT chk_quiz_submissions_question_scores_object
      CHECK (jsonb_typeof(question_scores) = 'object');
  END IF;
END;
$$;

-- Backfill idempotente para entregas históricas previas a esta migración
UPDATE public.quiz_submissions
SET earned_points = correct_count
WHERE earned_points = 0
  AND correct_count > 0;

-- Índice de ranking por puntaje parcial descendente y menor tiempo de respuesta
CREATE INDEX IF NOT EXISTS idx_quiz_submissions_quiz_points_ranking
  ON public.quiz_submissions (quiz_id, earned_points DESC, elapsed_ms ASC, submitted_at ASC);

COMMIT;
