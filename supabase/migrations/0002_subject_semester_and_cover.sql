-- ============================================================================
-- Migración 0002: Semestre y URL de fondo de pantalla para materias
-- ============================================================================

BEGIN;

ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS semester smallint NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS background_image_url text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_subjects_semester_range'
  ) THEN
    ALTER TABLE public.subjects
      ADD CONSTRAINT chk_subjects_semester_range
      CHECK (semester >= 2 AND semester <= 6);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_subjects_active_semester
  ON public.subjects (is_active, semester ASC, created_at ASC);

-- Actualizar la materia existente "Iniciación a la fotografía" con 4º semestre y su fondo
UPDATE public.subjects
SET
  semester = 4,
  background_image_url = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/View_from_the_Window_at_Le_Gras%2C_Joseph_Nic%C3%A9phore_Ni%C3%A9pce.jpg/1920px-View_from_the_Window_at_Le_Gras%2C_Joseph_Nic%C3%A9phore_Ni%C3%A9pce.jpg?utm_source=es.wikipedia.org&utm_campaign=imageinfo&utm_content=thumbnail'
WHERE lower(name) LIKE '%iniciaci%n a la fotograf%a%';

COMMIT;
