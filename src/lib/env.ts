export function getPublicSupabaseEnv(): {
  url: string;
  anonKey: string;
} {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    throw new Error(
      'Faltan variables de entorno públicas de Supabase (NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY).'
    );
  }

  return { url, anonKey };
}

export function getServerSupabaseEnv(): {
  url: string;
  serviceRoleKey: string;
  presentationsBucket: string;
} {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const presentationsBucket =
    process.env.SUPABASE_PRESENTATIONS_BUCKET?.trim() || 'presentations';

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Faltan variables de entorno privadas de Supabase en el servidor (NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY).'
    );
  }

  return { url, serviceRoleKey, presentationsBucket };
}

export function getJwtSecretBytes(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      'La variable de entorno JWT_SECRET debe estar configurada con al menos 16 caracteres.'
    );
  }
  return new TextEncoder().encode(secret);
}

export function getProfessorPin(): string {
  const pin = process.env.PROFESSOR_PIN?.trim();
  if (!pin) {
    throw new Error(
      'La variable de entorno PROFESSOR_PIN no está configurada en el servidor.'
    );
  }
  return pin;
}
