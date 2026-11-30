import { NextRequest, NextResponse } from 'next/server';
import { parseSafeUrl } from '@/lib/shopee';

// Redirects to the Shopee CDN instead of proxying a large video through Vercel.
export async function GET(request: NextRequest) {
  try {
    const raw = request.nextUrl.searchParams.get('url') || '';
    const url = parseSafeUrl(raw);
    if (!url.hostname.toLowerCase().endsWith('susercontent.com') || !(/\.mp4$/i.test(url.pathname) || /\/mms\//i.test(url.pathname))) {
      return NextResponse.json({ error: 'Only Shopee-hosted video files can be opened here.' }, { status: 400 });
    }
    return NextResponse.redirect(url.toString(), 302);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid video URL.' }, { status: 400 });
  }
}
