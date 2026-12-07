'use client';

import {
  createClient,
  type RealtimeChannel,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { getPublicSupabaseEnv } from '@/lib/env';

let browserClient: SupabaseClient | null = null;

/**
 * Devuelve una instancia singleton del cliente Supabase en el navegador
 * dedicada a Supabase Realtime (Broadcast y Presence).
 */
export function getBrowserSupabaseClient(): SupabaseClient {
  if (browserClient) {
    return browserClient;
  }

  const { url, anonKey } = getPublicSupabaseEnv();

  browserClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    realtime: {
      params: {
        // Límite conservador por cliente para evitar ráfagas innecesarias
        eventsPerSecond: 5,
      },
    },
  });

  return browserClient;
}

/**
 * Desuscribe uno o varios canales y cierra el WebSocket subyacente en cuanto
 * no queden canales activos, liberando de inmediato la cuota de conexiones concurrentes.
 */
export async function releaseRealtimeChannels(
  channels: Array<RealtimeChannel | null | undefined>
): Promise<void> {
  if (!browserClient) return;
  const supabase = browserClient;

  await Promise.all(
    channels
      .filter((ch): ch is RealtimeChannel => Boolean(ch))
      .map((ch) => supabase.removeChannel(ch).catch(() => undefined))
  );

  if (supabase.getChannels().length === 0) {
    supabase.realtime.disconnect();
  }
}
