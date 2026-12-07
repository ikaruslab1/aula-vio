import { cache } from 'react';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
  type AuthJwtClaims,
} from '@/lib/jwt';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';
import type { SessionUser, UserRow } from '@/types/database';

export async function setSessionCookieOnResponse(
  response: NextResponse,
  user: Pick<SessionUser, 'id' | 'account_number' | 'role'>
): Promise<void> {
  const token = await signSessionToken({
    userId: user.id,
    accountNumber: user.account_number,
    role: user.role,
  });

  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookieOnResponse(response: NextResponse): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export const getVerifiedCookieClaims = cache(
  async (): Promise<AuthJwtClaims | null> => {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return await verifySessionToken(token);
  }
);

/**
 * Hidrata los datos del usuario a partir de claims ya verificados (permite correr
 * la consulta de usuario en paralelo con las demás consultas de la página).
 */
export async function hydrateSessionUserFromClaims(
  claims: AuthJwtClaims
): Promise<SessionUser | null> {
  try {
    const supabase = createServiceSupabaseClient();
    const { data, error } = await supabase
      .from('users')
      .select(
        'id, account_number, first_name, paternal_surname, maternal_surname, group_code, role'
      )
      .eq('id', claims.sub)
      .maybeSingle<UserRow>();

    if (error || !data) {
      return null;
    }

    // Defensa extra: el rol de profesor solo es válido para la cuenta 922609
    if (
      claims.role === 'professor' &&
      (data.role !== 'professor' ||
        data.account_number !== PROFESSOR_ACCOUNT_NUMBER)
    ) {
      return null;
    }

    return {
      id: data.id,
      account_number: data.account_number,
      first_name: data.first_name,
      paternal_surname: data.paternal_surname,
      maternal_surname: data.maternal_surname,
      group_code: data.group_code,
      role: data.role,
    };
  } catch {
    return null;
  }
}

/**
 * Obtiene el usuario autenticado hidratando sus datos actuales desde PostgreSQL,
 * memorizado por request con React `cache()` para evitar consultas duplicadas.
 */
export const getCurrentSessionUser = cache(
  async (): Promise<SessionUser | null> => {
    const claims = await getVerifiedCookieClaims();
    if (!claims) {
      return null;
    }
    return hydrateSessionUserFromClaims(claims);
  }
);

export async function requireApiAuth(): Promise<
  | { ok: true; user: SessionUser }
  | { ok: false; response: NextResponse }
> {
  const user = await getCurrentSessionUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Sesión inválida o expirada. Inicia sesión nuevamente.' },
        { status: 401 }
      ),
    };
  }
  return { ok: true, user };
}

export async function requireApiProfessor(): Promise<
  | { ok: true; user: SessionUser }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return auth;
  }

  if (
    auth.user.role !== 'professor' ||
    auth.user.account_number !== PROFESSOR_ACCOUNT_NUMBER
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Acceso restringido exclusivamente al profesor titular.' },
        { status: 403 }
      ),
    };
  }

  return auth;
}
