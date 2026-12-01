import { NextRequest, NextResponse } from 'next/server';
import { parseSafeUrl } from '@/lib/shopee';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function isShopeeMediaHost(hostname: string) {
  const host = hostname.toLowerCase();
  return host === 'susercontent.com' || host.endsWith('.susercontent.com');
}

// Same-origin inline stream so the browser can decode the source for local
// 720p conversion without relying on cross-origin canvas permissions.
export async function GET(request: NextRequest) {
  try {
    const raw = request.nextUrl.searchParams.get('url') || '';
    let url = parseSafeUrl(raw);
    if (!isShopeeMediaHost(url.hostname) || !(/\.mp4$/i.test(url.pathname) || /\/mms\//i.test(url.pathname))) {
      return NextResponse.json({ error: 'Only Shopee-hosted video files can be streamed.' }, { status: 400 });
    }

    let upstream: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      if (url.protocol !== 'https:' || !isShopeeMediaHost(url.hostname)) {
        return NextResponse.json({ error: 'The video redirected to an unsupported media host.' }, { status: 400 });
      }
      const headers = new Headers({
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
        'referer': 'https://shopee.ph/',
        'accept': 'video/mp4,video/*;q=0.9,*/*;q=0.8'
      });
      const range = request.headers.get('range');
      if (range) headers.set('range', range);
      upstream = await fetch(url.toString(), { redirect: 'manual', headers });
      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location) return NextResponse.json({ error: 'The video host returned an incomplete redirect.' }, { status: 502 });
        url = new URL(location, url);
        continue;
      }
      break;
    }

    if (!upstream || (upstream.status >= 300 && upstream.status < 400)) {
      return NextResponse.json({ error: 'Too many redirects from the video host.' }, { status: 502 });
    }
    if ((!upstream.ok && upstream.status !== 206) || !upstream.body) {
      return NextResponse.json({ error: `The video host could not provide the file (${upstream.status}).` }, { status: upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502 });
    }
    const contentType = upstream.headers.get('content-type') || 'video/mp4';
    if (!contentType.toLowerCase().startsWith('video/') && !contentType.toLowerCase().includes('octet-stream')) {
      return NextResponse.json({ error: 'The video host did not return a video file.' }, { status: 502 });
    }
    const responseHeaders = new Headers({
      'Content-Type': contentType,
      'Content-Disposition': 'inline; filename="shopee-source-video.mp4"',
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': upstream.headers.get('accept-ranges') || 'bytes'
    });
    for (const name of ['content-length', 'content-range']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not stream this video for conversion.' }, { status: 502 });
  }
}
