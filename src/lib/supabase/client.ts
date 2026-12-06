'use client';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicSupabaseEnv } from '@/lib/env';

let browserClient: SupabaseClient | null = null;

/**
 * Devuelve una instancia singleton del cliente Supabase en el navegador
 * dedicada a Supabase Realtime (Broadcast, Postgres Changes y Presence).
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
        eventsPerSecond: 20,
      },
    },
  });

  return browserClient;
}
