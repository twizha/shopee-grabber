import { NextRequest, NextResponse } from 'next/server';

// Middleware runs in the Edge runtime. Use the Web Crypto API here instead
// of importing node:crypto, which cannot be bundled into Edge middleware.
async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function middleware(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();

  const path = request.nextUrl.pathname;
  if (path.startsWith('/api/auth') || path.startsWith('/_next') || path === '/favicon.ico') {
    return NextResponse.next();
  }

  const expectedCookie = await sha256Hex(password);
  if (request.cookies.get('fetchr_access')?.value === expectedCookie) {
    return NextResponse.next();
  }

  if (path.startsWith('/api/')) {
    return NextResponse.json({ error: 'Please unlock Fetchr first.' }, { status: 401 });
  }

  return NextResponse.next();
}

export const config = { matcher: ['/((?!.*\\.).*)'] };
