import { NextRequest, NextResponse } from 'next/server';
import { extractShopee } from '@/lib/shopee';

export const runtime = 'nodejs';
export const maxDuration = 25;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const url = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!url || url.length > 3000) return NextResponse.json({ error: 'Please paste a valid Shopee link.' }, { status: 400 });
    const result = await extractShopee(url);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not read this link.';
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
