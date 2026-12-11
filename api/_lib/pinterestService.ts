export interface PinterestPinItem {
  id: string;
  title: string;
  description: string;
  imageThumb: string;
  imageHigh: string;
  imageOrig: string;
  width: number;
  height: number;
  dominantColor: string;
  pinnerName: string;
  pinnerUsername: string;
  pinnerAvatar?: string;
  boardName?: string;
  sourceDomain?: string;
  externalLink?: string;
  pinUrl: string;
}

export interface PinterestSearchResponse {
  ok: boolean;
  query: string;
  pins: PinterestPinItem[];
  bookmark?: string;
  hasMore: boolean;
  source: 'pinterest.com';
  officialSearchUrl: string;
  error?: string;
}

const PINTEREST_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface CachedPinterestSession {
  cookieHeader: string;
  csrfToken: string;
  fetchedAt: number;
}

let cachedSession: CachedPinterestSession | null = null;
const SESSION_TTL_MS = 8 * 60 * 1000;

async function bootstrapPinterestSession(forceRefresh = false): Promise<CachedPinterestSession> {
  const now = Date.now();
  if (!forceRefresh && cachedSession && now - cachedSession.fetchedAt < SESSION_TTL_MS) {
    return cachedSession;
  }

  const res = await fetch('https://www.pinterest.com/search/pins/?q=graphic%20design', {
    headers: {
      'User-Agent': PINTEREST_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!res.ok) {
    throw new Error(`Pinterest menolak sesi (${res.status})`);
  }

  const getSetCookie = (res.headers as any).getSetCookie;
  const rawCookies: string[] =
    typeof getSetCookie === 'function'
      ? getSetCookie.call(res.headers)
      : (res.headers.get('set-cookie') || '')
          .split(/,(?=[^;]+?=)/)
          .filter(Boolean);

  const cookiePairs = rawCookies
    .map((c) => c.split(';')[0]?.trim())
    .filter(Boolean);

  const csrfCookie = cookiePairs.find((c) => c.startsWith('csrftoken='));
  const csrfToken = csrfCookie ? csrfCookie.split('=').slice(1).join('=') : '';

  if (cookiePairs.length === 0) {
    throw new Error('Gagal mendapatkan cookie sesi Pinterest.');
  }

  cachedSession = {
    cookieHeader: cookiePairs.join('; '),
    csrfToken,
    fetchedAt: now,
  };
  return cachedSession;
}

function mapRawPinResult(raw: any): PinterestPinItem | null {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.is_promoted) return null;

  const images = raw.images;
  if (!images || typeof images !== 'object') return null;

  const img474 = images['474x'];
  const img236 = images['236x'];
  const img736 = images['736x'];
  const imgOrig = images.orig;

  const imageThumb = img474?.url || img236?.url || img736?.url || imgOrig?.url || '';
  const imageHigh = img736?.url || imgOrig?.url || img474?.url || imageThumb;
  const imageOrig = imgOrig?.url || imageHigh;

  if (!imageThumb) return null;

  const id = String(raw.id || '').trim();
  if (!id) return null;

  const width = Number(img474?.width || img736?.width || imgOrig?.width || 474);
  const height = Number(img474?.height || img736?.height || imgOrig?.height || 680);

  const title = String(raw.grid_title || raw.title || raw.auto_alt_text || '').trim();
  const description = String(raw.description || raw.seo_alt_text || '').trim();

  return {
    id,
    title: title || 'Pinterest Visual Pin',
    description,
    imageThumb,
    imageHigh,
    imageOrig,
    width: Number.isFinite(width) && width > 0 ? width : 474,
    height: Number.isFinite(height) && height > 0 ? height : 680,
    dominantColor: String(raw.dominant_color || '#27272a'),
    pinnerName: String(raw.pinner?.full_name || raw.pinner?.username || 'Pinterest Creator'),
    pinnerUsername: String(raw.pinner?.username || ''),
    pinnerAvatar: raw.pinner?.image_medium_url || raw.pinner?.image_small_url || undefined,
    boardName: raw.board?.name ? String(raw.board.name) : undefined,
    sourceDomain: raw.domain ? String(raw.domain) : undefined,
    externalLink: raw.link && !String(raw.link).includes('pinterest.com') ? String(raw.link) : undefined,
    pinUrl: `https://www.pinterest.com/pin/${encodeURIComponent(id)}/`,
  };
}

export async function searchPinterestPins(params: {
  query?: string;
  bookmark?: string;
}): Promise<PinterestSearchResponse> {
  const cleanQuery = (params.query || '').trim() || 'poster graphic design';
  const cleanBookmark = (params.bookmark || '').trim();
  const officialSearchUrl = `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(cleanQuery)}`;

  const runSearch = async (forceRefreshSession: boolean): Promise<PinterestSearchResponse> => {
    const session = await bootstrapPinterestSession(forceRefreshSession);

    const options: Record<string, any> = {
      query: cleanQuery,
      scope: 'pins',
      page_size: 25,
    };
    if (cleanBookmark) {
      options.bookmarks = [cleanBookmark];
    }

    const sourceUrl = `/search/pins/?q=${encodeURIComponent(cleanQuery)}`;
    const dataParam = JSON.stringify({ options, context: {} });
    const endpoint =
      `https://www.pinterest.com/resource/BaseSearchResource/get/?source_url=${encodeURIComponent(sourceUrl)}` +
      `&data=${encodeURIComponent(dataParam)}`;

    const res = await fetch(endpoint, {
      headers: {
        'User-Agent': PINTEREST_UA,
        Accept: 'application/json, text/javascript, */*, q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Pinterest-AppState': 'active',
        'X-Pinterest-PWS-Handler': 'www/search/[scope].js',
        Referer: officialSearchUrl,
        Cookie: session.cookieHeader,
        ...(session.csrfToken ? { 'X-CSRFToken': session.csrfToken } : {}),
      },
      signal: AbortSignal.timeout(8500),
    });

    if (res.status === 401 || res.status === 403) {
      throw Object.assign(new Error(`Pinterest auth rejected (${res.status})`), { retryable: true });
    }

    if (!res.ok) {
      throw new Error(`Pinterest merespons status ${res.status}`);
    }

    const json: any = await res.json();
    const rawResults = Array.isArray(json?.resource_response?.data?.results)
      ? json.resource_response.data.results
      : [];
    const nextBookmark =
      typeof json?.resource_response?.bookmark === 'string' &&
      json.resource_response.bookmark !== '-end-'
        ? json.resource_response.bookmark
        : undefined;

    const pins = rawResults
      .map(mapRawPinResult)
      .filter((item: PinterestPinItem | null): item is PinterestPinItem => item !== null);

    return {
      ok: true,
      query: cleanQuery,
      pins,
      bookmark: nextBookmark,
      hasMore: Boolean(nextBookmark && pins.length > 0),
      source: 'pinterest.com',
      officialSearchUrl,
    };
  };

  try {
    return await runSearch(false);
  } catch (err: any) {
    if (err?.retryable) {
      try {
        return await runSearch(true);
      } catch (retryErr: any) {
        return {
          ok: false,
          query: cleanQuery,
          pins: [],
          hasMore: false,
          source: 'pinterest.com',
          officialSearchUrl,
          error:
            retryErr?.message ||
            'Pinterest membatasi permintaan sementara. Anda tetap dapat membuka pencarian langsung di Pinterest.',
        };
      }
    }

    return {
      ok: false,
      query: cleanQuery,
      pins: [],
      hasMore: false,
      source: 'pinterest.com',
      officialSearchUrl,
      error:
        err?.message ||
        'Gagal memuat hasil pencarian Pinterest saat ini. Silakan coba lagi atau buka di Pinterest.',
    };
  }
}
