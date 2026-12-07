-- ============================================================================
-- Migración 0004: Optimización de Postgres WAL y Supabase Realtime
-- La aplicación opera 100% mediante Broadcast + Presence (sin postgres_changes),
-- por lo que retirar las tablas de la publicación `supabase_realtime` y restaurar
-- `REPLICA IDENTITY DEFAULT` elimina la sobrecarga de decodificación WAL y
-- evaluaciones RLS por suscriptor en PostgreSQL.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['sessions', 'session_messages', 'hand_raises', 'quizzes', 'session_resources']
    LOOP
      IF EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;

ALTER TABLE public.sessions REPLICA IDENTITY DEFAULT;
ALTER TABLE public.session_messages REPLICA IDENTITY DEFAULT;
ALTER TABLE public.hand_raises REPLICA IDENTITY DEFAULT;
ALTER TABLE public.quizzes REPLICA IDENTITY DEFAULT;

COMMIT;
