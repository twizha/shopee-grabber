import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.json({ ok: true, protected: false });
  const body = await request.json().catch(() => ({}));
  if (body.password !== password) return NextResponse.json({ error: 'Incorrect password.' }, { status: 401 });
  const response = NextResponse.json({ ok: true, protected: true });
  response.cookies.set('fetchr_access', createHash('sha256').update(password).digest('hex'), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
  return response;
}

export async function GET(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.json({ authenticated: true, protected: false });
  return NextResponse.json({ authenticated: request.cookies.get('fetchr_access')?.value === createHash('sha256').update(password).digest('hex'), protected: true });
}
