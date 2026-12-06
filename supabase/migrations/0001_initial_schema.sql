-- ============================================================================
-- Migración Inicial: Plataforma de Clases Interactivas en Vivo (UNAM)
-- Motor: PostgreSQL / Supabase
-- Zona horaria de referencia lógica: America/Mexico_City
-- ============================================================================

BEGIN;

-- Extensión requerida para UUIDs criptográficos
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Función utilitaria para actualizar columna updated_at automáticamente
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. TABLA: users
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_number text NOT NULL UNIQUE,
  first_name text NOT NULL,
  paternal_surname text NOT NULL,
  maternal_surname text NOT NULL,
  group_code text NOT NULL,
  role text NOT NULL DEFAULT 'student',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_users_role CHECK (role IN ('student', 'professor')),
  CONSTRAINT chk_users_account_number CHECK (
    (role = 'professor' AND account_number = '922609')
    OR (role = 'student' AND account_number ~ '^[0-9]{9}$')
  )
);

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_users_group_code ON public.users (group_code);
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users (role);

-- Seed inicial idempotente del usuario profesor titular (cuenta 922609)
INSERT INTO public.users (
  account_number,
  first_name,
  paternal_surname,
  maternal_surname,
  group_code,
  role
)
VALUES (
  '922609',
  'Profesor',
  'Titular',
  'UNAM',
  'DOCENTE',
  'professor'
)
ON CONFLICT (account_number) DO UPDATE
SET role = 'professor';

-- ============================================================================
-- 2. TABLA: subjects (materias)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  group_code text NOT NULL,
  schedule_days text[] NOT NULL DEFAULT '{}'::text[],
  start_time time NOT NULL,
  end_time time NOT NULL,
  accent_color text NOT NULL DEFAULT '#3B82F6',
  professor_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subjects_accent_hex CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$')
);

CREATE INDEX IF NOT EXISTS idx_subjects_active_group ON public.subjects (is_active, group_code);
CREATE INDEX IF NOT EXISTS idx_subjects_professor_id ON public.subjects (professor_id);

-- ============================================================================
-- 3. TABLA: sessions (sesiones de clase)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  title text NOT NULL,
  session_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  google_slides_url text,
  pdf_storage_path text,
  pdf_public_url text,
  total_slides integer NOT NULL DEFAULT 0,
  is_live boolean NOT NULL DEFAULT false,
  has_ended boolean NOT NULL DEFAULT false,
  current_slide_index integer NOT NULL DEFAULT 1,
  active_quiz_id uuid,
  quiz_phase text NOT NULL DEFAULT 'idle',
  quiz_started_at timestamptz,
  quiz_ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_sessions_quiz_phase CHECK (quiz_phase IN ('idle', 'countdown', 'active', 'results')),
  CONSTRAINT chk_sessions_slide_index CHECK (current_slide_index >= 1),
  CONSTRAINT chk_sessions_total_slides CHECK (total_slides >= 0)
);

CREATE INDEX IF NOT EXISTS idx_sessions_subject_date ON public.sessions (subject_id, session_date, start_time);
CREATE INDEX IF NOT EXISTS idx_sessions_is_live ON public.sessions (is_live);

-- ============================================================================
-- 4. TABLA: session_resources (enlaces externos de apoyo)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.session_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  title text NOT NULL,
  url text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_session_resources_session_sort ON public.session_resources (session_id, sort_order);

-- ============================================================================
-- 5. TABLA: quizzes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  after_slide_index integer NOT NULL,
  title text NOT NULL,
  time_limit_seconds integer NOT NULL DEFAULT 60,
  sort_order integer NOT NULL DEFAULT 0,
  was_triggered boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_quizzes_after_slide CHECK (after_slide_index >= 1),
  CONSTRAINT chk_quizzes_time_limit CHECK (time_limit_seconds >= 5 AND time_limit_seconds <= 3600)
);

CREATE INDEX IF NOT EXISTS idx_quizzes_session_slide ON public.quizzes (session_id, after_slide_index, sort_order);

-- Vincular FK diferida de sessions.active_quiz_id -> quizzes(id) de forma idempotente
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_sessions_active_quiz'
  ) THEN
    ALTER TABLE public.sessions
      ADD CONSTRAINT fk_sessions_active_quiz
      FOREIGN KEY (active_quiz_id)
      REFERENCES public.quizzes(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

-- ============================================================================
-- 6. TABLA: quiz_questions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  prompt text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_quiz_sort ON public.quiz_questions (quiz_id, sort_order);

-- ============================================================================
-- 7. TABLA: quiz_options
-- Regla de negocio: exactamente una opción correcta por pregunta (y mínimo 2 opciones)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.quiz_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  label text NOT NULL,
  is_correct boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_quiz_options_question_sort ON public.quiz_options (question_id, sort_order);

-- Índice único parcial: impide que una pregunta tenga más de 1 opción correcta
CREATE UNIQUE INDEX IF NOT EXISTS idx_quiz_options_single_correct
  ON public.quiz_options (question_id)
  WHERE (is_correct = true);

-- Trigger diferido al cierre de la transacción para garantizar >= 2 opciones y exactamente 1 correcta
CREATE OR REPLACE FUNCTION public.validate_question_options_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  target_question_id uuid;
  question_exists boolean;
  total_opts integer;
  correct_opts integer;
BEGIN
  IF TG_TABLE_NAME = 'quiz_questions' THEN
    target_question_id := COALESCE(NEW.id, OLD.id);
  ELSE
    target_question_id := COALESCE(NEW.question_id, OLD.question_id);
  END IF;

  -- Si la pregunta fue eliminada (ej. borrado en cascada), no validar
  SELECT EXISTS(SELECT 1 FROM public.quiz_questions WHERE id = target_question_id)
    INTO question_exists;

  IF NOT question_exists THEN
    RETURN NULL;
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE is_correct = true)
  INTO total_opts, correct_opts
  FROM public.quiz_options
  WHERE question_id = target_question_id;

  IF total_opts < 2 THEN
    RAISE EXCEPTION 'Cada pregunta del quiz debe tener al menos 2 opciones (pregunta % tiene %).', target_question_id, total_opts;
  END IF;

  IF correct_opts <> 1 THEN
    RAISE EXCEPTION 'Cada pregunta del quiz debe tener exactamente 1 opción correcta (pregunta % tiene %).', target_question_id, correct_opts;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_question_on_questions ON public.quiz_questions;
CREATE CONSTRAINT TRIGGER trg_validate_question_on_questions
  AFTER INSERT OR UPDATE ON public.quiz_questions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_question_options_integrity();

DROP TRIGGER IF EXISTS trg_validate_question_on_options ON public.quiz_options;
CREATE CONSTRAINT TRIGGER trg_validate_question_on_options
  AFTER INSERT OR UPDATE OR DELETE ON public.quiz_options
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_question_options_integrity();

-- RPC transaccional para crear o editar un quiz completo con sus preguntas y opciones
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
    INSERT INTO public.quiz_questions (
      quiz_id,
      prompt,
      sort_order
    )
    VALUES (
      v_quiz_id,
      btrim(v_q->>'prompt'),
      v_q_idx
    )
    RETURNING id INTO v_question_id;

    v_opt_idx := 0;
    FOR v_opt IN SELECT * FROM jsonb_array_elements(v_q->'options')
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

    v_q_idx := v_q_idx + 1;
  END LOOP;

  RETURN v_quiz_id;
END;
$$;

-- Revocar ejecución pública del RPC; únicamente service_role en el servidor puede invocarlo
REVOKE ALL ON FUNCTION public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_quiz_atomic(uuid, uuid, integer, text, integer, integer, jsonb) TO service_role;

-- ============================================================================
-- 8. TABLA: quiz_submissions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.quiz_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  correct_count integer NOT NULL DEFAULT 0,
  total_questions integer NOT NULL DEFAULT 0,
  score_percentage numeric(5, 2) NOT NULL DEFAULT 0,
  elapsed_ms integer NOT NULL DEFAULT 0,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_quiz_submissions_quiz_student UNIQUE (quiz_id, student_id),
  CONSTRAINT chk_quiz_submissions_elapsed CHECK (elapsed_ms >= 0)
);

CREATE INDEX IF NOT EXISTS idx_quiz_submissions_quiz_ranking
  ON public.quiz_submissions (quiz_id, correct_count DESC, elapsed_ms ASC);
CREATE INDEX IF NOT EXISTS idx_quiz_submissions_session_id ON public.quiz_submissions (session_id);
CREATE INDEX IF NOT EXISTS idx_quiz_submissions_student_id ON public.quiz_submissions (student_id);

-- ============================================================================
-- 9. TABLA: session_messages (chat en vivo persistente)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.session_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  content text NOT NULL,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_session_messages_session_created
  ON public.session_messages (session_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_session_messages_user_id
  ON public.session_messages (user_id);

-- ============================================================================
-- 10. TABLA: hand_raises (cola FIFO de manos levantadas persistente)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.hand_raises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'raised',
  raised_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT chk_hand_raises_status CHECK (status IN ('raised', 'resolved', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS idx_hand_raises_session_fifo
  ON public.hand_raises (session_id, status, raised_at ASC);
CREATE INDEX IF NOT EXISTS idx_hand_raises_student_id
  ON public.hand_raises (student_id);

-- Evita duplicar una mano activamente levantada por el mismo alumno en la misma sesión
CREATE UNIQUE INDEX IF NOT EXISTS idx_hand_raises_one_active_per_student
  ON public.hand_raises (session_id, student_id)
  WHERE (status = 'raised');

-- ============================================================================
-- POLÍTICAS DE SEGURIDAD RLS ESTRICTAS
-- Nota arquitectónica:
-- - Todas las operaciones de lectura sensible y TODAS las escrituras pasan por
--   Route Handlers de Next.js que verifican la cookie HTTP-only firmada (jose)
--   y se conectan a Supabase mediante `service_role`.
-- - Para `anon`/`authenticated` en cliente (Supabase Realtime Postgres Changes),
--   solo se habilita SELECT sobre estado público de sesión, ocultando por completo
--   `quiz_options` (para no filtrar `is_correct` en DevTools), `users` y escrituras directas.
-- ============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hand_raises ENABLE ROW LEVEL SECURITY;

-- Limpiar políticas previas si se re-ejecuta la migración
DROP POLICY IF EXISTS "public_read_active_subjects" ON public.subjects;
DROP POLICY IF EXISTS "public_read_sessions" ON public.sessions;
DROP POLICY IF EXISTS "public_read_session_resources" ON public.session_resources;
DROP POLICY IF EXISTS "public_read_quizzes_meta" ON public.quizzes;
DROP POLICY IF EXISTS "public_read_session_messages" ON public.session_messages;
DROP POLICY IF EXISTS "public_read_hand_raises" ON public.hand_raises;

-- Lectura de materias activas
CREATE POLICY "public_read_active_subjects"
  ON public.subjects
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- Lectura del estado de sesiones (necesario para suscripción Realtime Postgres Changes)
CREATE POLICY "public_read_sessions"
  ON public.sessions
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Lectura de enlaces de apoyo
CREATE POLICY "public_read_session_resources"
  ON public.session_resources
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Lectura de metadatos de quizzes (sin preguntas ni opciones correctas expuestas al rol anon)
CREATE POLICY "public_read_quizzes_meta"
  ON public.quizzes
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Lectura de mensajes de sesión no eliminados o eventos de actualización para Realtime
CREATE POLICY "public_read_session_messages"
  ON public.session_messages
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Lectura de estado de manos levantadas para cola en tiempo real
CREATE POLICY "public_read_hand_raises"
  ON public.hand_raises
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- `users`, `quiz_questions`, `quiz_options` y `quiz_submissions` NO tienen política SELECT/WRITE
-- para `anon`, por lo que están 100% blindadas contra inspección o manipulación desde el navegador.

-- ============================================================================
-- SUPABASE STORAGE: Bucket `presentations` para PDFs de clases
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'presentations',
  'presentations',
  true,
  52428800, -- 50 MB por presentación PDF
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "public_read_presentations_pdf" ON storage.objects;
CREATE POLICY "public_read_presentations_pdf"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'presentations');

-- Escritura/borrado en Storage exclusiva para service_role desde el backend Next.js

-- ============================================================================
-- SUPABASE REALTIME: REPLICA IDENTITY + PUBLICACIÓN
-- ============================================================================
ALTER TABLE public.sessions REPLICA IDENTITY FULL;
ALTER TABLE public.session_messages REPLICA IDENTITY FULL;
ALTER TABLE public.hand_raises REPLICA IDENTITY FULL;
ALTER TABLE public.quizzes REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['sessions', 'session_messages', 'hand_raises', 'quizzes', 'session_resources']
    LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;

COMMIT;
