import { NextRequest, NextResponse } from 'next/server';
import { parseSafeUrl } from '@/lib/shopee';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isShopeeMediaHost(hostname: string) {
  const host = hostname.toLowerCase();
  return host === 'susercontent.com' || host.endsWith('.susercontent.com');
}

// Stream the media through this route with Content-Disposition: attachment.
// A redirect to Shopee's CDN lets the CDN choose inline playback, which is why
// some browsers open a video page instead of downloading the file.
export async function GET(request: NextRequest) {
  try {
    const raw = request.nextUrl.searchParams.get('url') || '';
    let url = parseSafeUrl(raw);
    if (!isShopeeMediaHost(url.hostname) || !(/\.mp4$/i.test(url.pathname) || /\/mms\//i.test(url.pathname))) {
      return NextResponse.json({ error: 'Only Shopee-hosted video files can be downloaded here.' }, { status: 400 });
    }

    let upstream: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      if (url.protocol !== 'https:' || !isShopeeMediaHost(url.hostname)) {
        return NextResponse.json({ error: 'The video redirected to an unsupported media host.' }, { status: 400 });
      }
      upstream = await fetch(url.toString(), {
        redirect: 'manual',
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
          'referer': 'https://shopee.ph/',
          'accept': 'video/mp4,video/*;q=0.9,*/*;q=0.8'
        },
        signal: AbortSignal.timeout(55000)
      });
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
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json({ error: `The video host could not provide the file (${upstream.status}).` }, { status: upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502 });
    }

    const contentType = upstream.headers.get('content-type') || 'video/mp4';
    if (!contentType.toLowerCase().startsWith('video/') && !contentType.toLowerCase().includes('octet-stream')) {
      return NextResponse.json({ error: 'The video host did not return a video file.' }, { status: 502 });
    }

    const disposition = "attachment; filename=\"shopee-video.mp4\"; filename*=UTF-8''shopee-video.mp4";
    const headers = new Headers({
      'Content-Type': contentType,
      'Content-Disposition': disposition,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff'
    });
    const length = upstream.headers.get('content-length');
    if (length) headers.set('Content-Length', length);
    return new Response(upstream.body, { status: 200, headers });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not download this video.' }, { status: 502 });
  }
}
