-- ============================================================================
-- Migración 0003: URL de imagen de fondo para tarjetas de sesiones
-- ============================================================================

BEGIN;

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS background_image_url text;

-- Asignar fondos iniciales a las sesiones existentes 1 y 2 (ordenadas cronológicamente por materia)
WITH ranked_sessions AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY subject_id
      ORDER BY session_date ASC, start_time ASC, created_at ASC
    ) AS session_num
  FROM public.sessions
)
UPDATE public.sessions AS s
SET background_image_url = CASE rs.session_num
  WHEN 1 THEN 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/View_from_the_Window_at_Le_Gras%2C_Joseph_Nic%C3%A9phore_Ni%C3%A9pce.jpg/1920px-View_from_the_Window_at_Le_Gras%2C_Joseph_Nic%C3%A9phore_Ni%C3%A9pce.jpg'
  WHEN 2 THEN 'https://www.dzoom.org.es/wp-content/uploads/2018/02/composicion-iluminacion-7-734x393.jpg'
  ELSE s.background_image_url
END
FROM ranked_sessions AS rs
WHERE s.id = rs.id
  AND rs.session_num IN (1, 2)
  AND s.background_image_url IS NULL;

COMMIT;
