# Reglas del Proyecto: Aula en Vivo (UNAM)

## Verificación Obligatoria contra Supabase en Vivo

- **Proyecto Supabase:** `elwtybslkpfpdzxlpkef` (`https://elwtybslkpfpdzxlpkef.supabase.co`).
- **Credenciales locales disponibles:** `.env.local` contiene `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` (nunca imprimir ni exponer llaves secretas en consola, logs o respuestas).
- **Regla obligatoria:** Siempre que se modifique, agregue o optimice cualquier consulta de `@supabase/supabase-js`, RPC o esquema SQL:
  1. Verificar la consulta **en vivo** contra Supabase antes de dar por cerrada la tarea (usando `supabase-mcp-server` si está autenticado o un comando rápido `node --env-file=.env.local -e ...` comprobando explícitamente que `error === null` y que los registros reales regresen).
  2. **Relaciones múltiples PostgREST (`PGRST201`):** Entre `public.sessions` y `public.quizzes` existen **dos** llaves foráneas (`quizzes.session_id -> sessions.id` llamada `quizzes_session_id_fkey`, y `sessions.active_quiz_id -> quizzes.id` llamada `fk_sessions_active_quiz`). Nunca usar `.from('sessions').select('..., quizzes(...)')` sin desambiguar explícitamente la FK: usar siempre `quizzes!quizzes_session_id_fkey(...)`.
