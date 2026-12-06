import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getServerSupabaseEnv } from '../env.ts';

/**
 * Crea un cliente Supabase de servidor con `service_role` sin persistencia de sesión.
 * IMPORTANTE: Úsese exclusivamente dentro de Server Components y Route Handlers
 * después de validar la cookie firmada HTTP-only del usuario.
 */
export function createServiceSupabaseClient(): SupabaseClient {
  const { url, serviceRoleKey } = getServerSupabaseEnv();

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Envía un evento Broadcast en tiempo real por HTTP REST desde cualquier Route Handler
 * hacia el canal `session:{sessionId}` sin mantener sockets abiertos en funciones serverless.
 */
export async function broadcastToSessionChannel<TPayload extends object>(
  sessionId: string,
  event: string,
  payload: TPayload
): Promise<void> {
  const supabase = createServiceSupabaseClient();
  const channelName = `session:${sessionId}`;
  const channel = supabase.channel(channelName);

  try {
    await channel.httpSend(event, payload);
  } catch (err) {
    console.error(`[Realtime Broadcast] Error enviando ${event} en ${channelName}:`, err);
  } finally {
    await supabase.removeChannel(channel);
  }
}
