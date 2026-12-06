import type { JWTPayload } from 'jose';
import { SignJWT } from 'jose/jwt/sign';
import { jwtVerify } from 'jose/jwt/verify';
import type { UserRole } from '../types/database.ts';
import { getJwtSecretBytes } from './env.ts';

export const SESSION_COOKIE_NAME = 'aula_unam_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 días

export interface AuthJwtClaims extends JWTPayload {
  sub: string; // UUID en tabla users
  accountNumber: string;
  role: UserRole;
}

export async function signSessionToken(claims: {
  userId: string;
  accountNumber: string;
  role: UserRole;
}): Promise<string> {
  const secret = getJwtSecretBytes();

  return await new SignJWT({
    accountNumber: claims.accountNumber,
    role: claims.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(secret);
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<AuthJwtClaims | null> {
  if (!token) {
    return null;
  }

  try {
    const secret = getJwtSecretBytes();
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
    });

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.accountNumber !== 'string' ||
      (payload.role !== 'student' && payload.role !== 'professor')
    ) {
      return null;
    }

    return payload as AuthJwtClaims;
  } catch {
    return null;
  }
}
