import { NextResponse, type NextRequest } from 'next/server';
import { clearSessionCookieOnResponse } from '@/lib/auth';

export async function POST() {
  const response = NextResponse.json({ ok: true, redirectTo: '/' });
  clearSessionCookieOnResponse(response);
  return response;
}

export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/', request.url));
  clearSessionCookieOnResponse(response);
  return response;
}
