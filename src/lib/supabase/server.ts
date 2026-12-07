import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getServerSupabaseEnv } from '../env.ts';

let cachedServiceClient: SupabaseClient | null = null;

/**
 * Devuelve un cliente Supabase de servidor singleton con `service_role` sin persistencia de sesión.
 * IMPORTANTE: Úsese exclusivamente dentro de Server Components y Route Handlers
 * después de validar la cookie firmada HTTP-only del usuario.
 */
export function createServiceSupabaseClient(): SupabaseClient {
  if (!cachedServiceClient) {
    const { url, serviceRoleKey } = getServerSupabaseEnv();

    cachedServiceClient = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  return cachedServiceClient;
}

/**
 * Envía un evento Broadcast en tiempo real por HTTP REST hacia un canal arbitrario
 * sin abrir WebSockets desde el servidor.
 */
export async function broadcastToChannel<TPayload extends object>(
  channelName: string,
  event: string,
  payload: TPayload
): Promise<void> {
  const supabase = createServiceSupabaseClient();
  const channel = supabase.channel(channelName);

  try {
    await channel.httpSend(event, payload);
  } catch (err) {
    console.error(`[Realtime Broadcast] Error enviando ${event} en ${channelName}:`, err);
  } finally {
    await supabase.removeChannel(channel);
  }
}

/**
 * Canal principal de la sesión (todos los participantes: estudiantes + docente).
 */
export async function broadcastToSessionChannel<TPayload extends object>(
  sessionId: string,
  event: string,
  payload: TPayload
): Promise<void> {
  return broadcastToChannel(`session:${sessionId}`, event, payload);
}

/**
 * Canal exclusivo del docente (`control` y `proyector`) para métricas que los estudiantes
 * no necesitan recibir (ej. conteo de entregas de quizzes, evitando explosión O(N²) de mensajes).
 */
export async function broadcastToSessionStaffChannel<TPayload extends object>(
  sessionId: string,
  event: string,
  payload: TPayload
): Promise<void> {
  return broadcastToChannel(`session:${sessionId}:staff`, event, payload);
}

/**
 * Canal ligero de materia para avisar únicamente inicio/fin de sesión en vivo al tablero de sesiones.
 */
export async function broadcastToSubjectChannel<TPayload extends object>(
  subjectId: string,
  event: string,
  payload: TPayload
): Promise<void> {
  return broadcastToChannel(`subject:${subjectId}`, event, payload);
}
