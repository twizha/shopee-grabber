export type Extracted = {
  inputUrl: string;
  finalUrl: string;
  title: string;
  description: string;
  imageUrl: string;
  videoUrls: string[];
  note: string;
};

const SHOPEE_DOMAINS = [
  'shopee.ph', 'shopee.sg', 'shopee.com.my', 'shopee.co.id', 'shopee.vn',
  'shopee.co.th', 'shopee.tw', 'shopee.com.br', 'shopee.com.mx', 'shopee.cl',
  'shopee.com.co', 'shopee.pl', 'shopee.es', 'shopee.kr'
];

// Shopee app share links in the Philippines use ph.shp.ee short URLs.
// The short link redirects to sv.shopee.ph/share-video/<opaque-id>.
const SHOPEE_SHORT_DOMAINS = ['shp.ee'];

function hostAllowed(host: string) {
  const h = host.toLowerCase();
  return SHOPEE_DOMAINS.some(d => h === d || h.endsWith(`.${d}`))
    || SHOPEE_SHORT_DOMAINS.some(d => h === d || h.endsWith(`.${d}`))
    || h === 'susercontent.com' || h.endsWith('.susercontent.com');
}

export function parseSafeUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new Error('Paste a complete Shopee link beginning with https://'); }
  if (url.protocol !== 'https:') throw new Error('Only secure HTTPS links are supported.');
  if (!hostAllowed(url.hostname)) throw new Error('This does not look like a supported Shopee or Shopee video link.');
  return url;
}

function cleanText(value: unknown) {
  return typeof value === 'string' ? value.replace(/\\u[0-9a-f]{4}/gi, '').replace(/\\n/g, ' ').replace(/\\\//g, '/').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

function findMeta(html: string, key: string) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, 'i')
  ];
  for (const p of patterns) { const m = html.match(p); if (m?.[1]) return cleanText(m[1]); }
  return '';
}

function jsonLd(html: string): any[] {
  const out: any[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      const parsed = JSON.parse(m[1]);
      if (Array.isArray(parsed)) out.push(...parsed); else out.push(parsed);
    } catch { /* ignore malformed structured data */ }
  }
  return out;
}

function walkJson(value: any, videos: Set<string>, texts: {title: string; description: string; image: string}, depth = 0) {
  if (!value || depth > 18) return;
  if (typeof value === 'string') {
    const s = value.replace(/\\\//g, '/').replace(/\\u0026/g, '&');
    if (/^https?:\/\//i.test(s) && /susercontent\.com/i.test(s) && (/\.mp4(?:[?#]|$)/i.test(s) || /\/mms\//i.test(s))) videos.add(s);
    return;
  }
  if (Array.isArray(value)) { for (const v of value) walkJson(v, videos, texts, depth + 1); return; }
  if (typeof value !== 'object') return;
  for (const [key, v] of Object.entries(value)) {
    const k = key.toLowerCase();
    if (!texts.title && ['name', 'title', 'product_name', 'item_name'].includes(k) && typeof v === 'string' && v.length > 5) texts.title = cleanText(v).slice(0, 180);
    if (!texts.description && ['description', 'product_description'].includes(k) && typeof v === 'string' && v.length > 15) texts.description = cleanText(v).slice(0, 1200);
    if (!texts.image && ['image', 'image_url', 'cover', 'cover_image'].includes(k)) {
      if (typeof v === 'string' && /^https?:\/\//i.test(v)) texts.image = v;
      else if (Array.isArray(v) && typeof v[0] === 'string') texts.image = v[0];
    }
    walkJson(v, videos, texts, depth + 1);
  }
}

function extractVideoCandidates(html: string) {
  const found = new Set<string>();
  const decoded = html
    .replace(/\\\//g, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/&amp;/g, '&')
    .replace(/\\x2F/gi, '/');
  const re = /https?:[^\s"'<>\\]+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(decoded))) {
    let candidate = m[0].replace(/[),;]+$/g, '');
    try {
      candidate = candidate.replace(/\\u003[fF]/g, '?');
      const u = new URL(candidate);
      const host = u.hostname.toLowerCase();
      const mediaHost = host === 'susercontent.com' || host.endsWith('.susercontent.com');
      if (mediaHost && (/\.mp4$/i.test(u.pathname) || /\/mms\//i.test(u.pathname))) found.add(u.toString());
    } catch { /* not a URL */ }
  }
  return [...found];
}

// Match the original Fetchr downloader's source preference:
// for the same /mms/<asset-id>, try the numbered MP4 first and keep
// the `.default.mp4` rendition as a fallback. The original downloader
// did not strip watermarks; it simply preferred this source variant.
function mediaAssetKey(raw: string) {
  try {
    const url = new URL(raw);
    const match = url.pathname.match(/\/mms\/([^./]+)/i);
    return match?.[1] || `${url.hostname}${url.pathname.replace(/\.default\.mp4$/i, '.mp4')}`;
  } catch {
    return raw;
  }
}

function preferOriginalVariants(urls: string[]) {
  const groups = new Map<string, string[]>();
  for (const url of urls) {
    const key = mediaAssetKey(url);
    const group = groups.get(key) || [];
    if (!group.includes(url)) group.push(url);
    groups.set(key, group);
  }

  const ordered: string[] = [];
  for (const group of groups.values()) {
    // This is the same ordering used by the legacy Python downloader:
    // numbered MP4 first; `.default.mp4` last as a fallback.
    group.sort((a, b) => Number(/\.default\.mp4(?:[?#]|$)/i.test(a)) - Number(/\.default\.mp4(?:[?#]|$)/i.test(b)));
    ordered.push(...group);
  }
  return ordered;
}

export async function extractShopee(raw: string): Promise<Extracted> {
  const initial = parseSafeUrl(raw);
  const isDirectMedia = initial.hostname.toLowerCase().endsWith('susercontent.com') && (/\.mp4$/i.test(initial.pathname) || /\/mms\//i.test(initial.pathname));
  if (isDirectMedia) {
    return { inputUrl: raw, finalUrl: raw, title: 'Shopee video', description: '', imageUrl: '', videoUrls: [raw], note: 'Direct video link detected.' };
  }

  const headers = {
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': 'en-PH,en;q=0.9',
    'referer': 'https://shopee.ph/'
  };
  // Validate every redirect hop to avoid turning the endpoint into an SSRF proxy.
  let current = initial;
  let response: Response | null = null;
  for (let hop = 0; hop < 6; hop++) {
    if (!hostAllowed(current.hostname)) throw new Error('Shopee redirected this link to an unsupported address.');
    response = await fetch(current.toString(), { redirect: 'manual', headers, signal: AbortSignal.timeout(18000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Shopee returned an incomplete redirect.');
      current = new URL(location, current);
      if (current.protocol !== 'https:' || !hostAllowed(current.hostname)) throw new Error('Shopee redirected this link to an unsupported address.');
      continue;
    }
    break;
  }
  if (!response || (response.status >= 300 && response.status < 400)) throw new Error('Too many redirects while opening this Shopee link.');
  const final = current;
  if (!response.ok) throw new Error(`Shopee returned an error (${response.status}). The page may require a Shopee session or may be temporarily unavailable.`);
  const html = (await response.text()).slice(0, 8_000_000);
  const structured = jsonLd(html);
  const texts = {
    title: findMeta(html, 'og:title') || findMeta(html, 'twitter:title'),
    description: findMeta(html, 'og:description') || findMeta(html, 'description'),
    image: findMeta(html, 'og:image')
  };
  const videos = new Set<string>();
  for (const item of structured) walkJson(item, videos, texts);
  for (const url of extractVideoCandidates(html)) videos.add(url);
  if (!texts.title) {
    const slug = final.pathname.match(/\/([^/]+)-i\.\d+\.\d+/)?.[1] || final.pathname.split('/').filter(Boolean).pop() || '';
    try { texts.title = decodeURIComponent(slug.replace(/[-_]/g, ' ')).slice(0, 180); }
    catch { texts.title = slug.replace(/[-_]/g, ' ').slice(0, 180); }
  }
  const isShareVideo = /\/share-video\//i.test(final.pathname) || final.hostname.toLowerCase().startsWith('sv.');
  return {
    inputUrl: raw,
    finalUrl: final.toString(),
    title: texts.title || (isShareVideo ? 'Shopee Video' : 'Shopee product'),
    description: texts.description || '',
    imageUrl: texts.image || '',
    videoUrls: preferOriginalVariants([...videos]).slice(0, 8),
    note: videos.size
      ? 'Found video media links in the page data. Fetchr prioritizes numbered MP4 variants first and keeps .default.mp4 variants as fallbacks, matching the original Fetchr downloader.'
      : isShareVideo
        ? 'Shopee reel link recognized and redirected to its video share page, but Shopee did not expose the actual MP4 in the public page response. The video may be loaded by the Shopee app or require a Shopee session.'
        : 'Shopee did not expose a video link in the public page response. Try opening the product/reel in Shopee and pasting a direct video link if available.'
  };
}
