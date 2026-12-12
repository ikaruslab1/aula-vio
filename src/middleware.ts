import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/jwt';
import { PROFESSOR_ACCOUNT_NUMBER } from '@/lib/validation';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const claims = await verifySessionToken(token);

  const isProfessorRoute = pathname.startsWith('/profesor');
  const isProfessorApi = pathname.startsWith('/api/profesor');
  const isProtectedPage =
    pathname.startsWith('/materias') ||
    pathname.startsWith('/sesiones') ||
    pathname.startsWith('/banco') ||
    isProfessorRoute;

  if (isProfessorApi) {
    if (!claims) {
      return NextResponse.json(
        { error: 'No autenticado.' },
        { status: 401 }
      );
    }
    if (
      claims.role !== 'professor' ||
      claims.accountNumber !== PROFESSOR_ACCOUNT_NUMBER
    ) {
      return NextResponse.json(
        { error: 'Permisos insuficientes. Se requiere rol de profesor.' },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  if (isProtectedPage) {
    if (!claims) {
      const loginUrl = new URL('/', request.url);
      return NextResponse.redirect(loginUrl);
    }

    if (
      isProfessorRoute &&
      (claims.role !== 'professor' ||
        claims.accountNumber !== PROFESSOR_ACCOUNT_NUMBER)
    ) {
      return NextResponse.redirect(new URL('/materias', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/materias/:path*',
    '/sesiones/:path*',
    '/banco/:path*',
    '/profesor/:path*',
    '/api/profesor/:path*',
  ],
};
