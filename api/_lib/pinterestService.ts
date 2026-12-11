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

export type PinterestApiStatus = 'official_api' | 'pending_approval';

export interface PinterestSearchResponse {
  ok: boolean;
  query: string;
  pins: PinterestPinItem[];
  bookmark?: string;
  hasMore: boolean;
  source: 'pinterest.com';
  officialSearchUrl: string;
  apiStatus: PinterestApiStatus;
  oauthConfigured: boolean;
  appIdConfigured: boolean;
  oauthUrl?: string;
  statusMessage?: string;
  categories?: Array<{ label: string; query: string; officialUrl: string }>;
  error?: string;
}

const PINTEREST_CATEGORY_SHORTCUTS = [
  { label: 'Poster Minimalist', query: 'poster graphic design minimalist' },
  { label: 'Swiss Typography', query: 'swiss typography poster grid' },
  { label: 'Editorial Layout', query: 'editorial magazine spread layout' },
  { label: 'Brand Identity', query: 'modern brand identity packaging' },
  { label: 'Packaging Design', query: 'minimalist packaging design bottle box' },
  { label: '3D & Motion', query: '3d chrome typography poster motion' },
  { label: 'Color Palette', query: 'graphic design color palette inspiration' },
  { label: 'UI/UX Clean', query: 'clean minimalist web interface design' },
];

function getPinterestEnvConfig() {
  const appId = (process.env.PINTEREST_APP_ID || '').trim();
  const appSecret = (process.env.PINTEREST_APP_SECRET || '').trim();
  const accessToken = (process.env.PINTEREST_ACCESS_TOKEN || '').trim();
  const redirectUri =
    (process.env.PINTEREST_REDIRECT_URI || '').trim() ||
    (process.env.PUBLIC_URL
      ? `${process.env.PUBLIC_URL.replace(/\/$/, '')}/api/pinterest?action=oauth-callback`
      : '');

  return {
    appIdConfigured: Boolean(appId),
    oauthConfigured: Boolean(appId && appSecret && redirectUri),
    tokenConfigured: Boolean(accessToken),
    appId,
    appSecret,
    accessToken,
    redirectUri,
  };
}

/**
 * Generates the official Pinterest v5 OAuth 2.0 authorization URL without
 * exposing any App Secret to the frontend. Returns null when App ID or
 * Redirect URI is not yet configured.
 */
export function getPinterestOAuthUrl(stateNonce?: string): string | null {
  const cfg = getPinterestEnvConfig();
  if (!cfg.appId || !cfg.redirectUri) return null;

  const url = new URL('https://www.pinterest.com/oauth/');
  url.searchParams.set('client_id', cfg.appId);
  url.searchParams.set('redirect_uri', cfg.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'boards:read,pins:read,user_accounts:read');
  if (stateNonce) url.searchParams.set('state', stateNonce);
  return url.toString();
}

export function buildOfficialPinterestCategories() {
  return PINTEREST_CATEGORY_SHORTCUTS.map((cat) => ({
    ...cat,
    officialUrl: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(cat.query)}`,
  }));
}

function mapOfficialV5Pin(raw: any): PinterestPinItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  if (!id) return null;

  const images = raw.media?.images || {};
  const img400 = images['400x300'] || images['600x'] || images['150x150'] || {};
  const img600 = images['600x'] || images['1200x'] || img400;
  const img1200 = images['1200x'] || images.originals || img600;

  const imageThumb = String(img400.url || img600.url || '');
  const imageHigh = String(img600.url || img1200.url || imageThumb);
  const imageOrig = String(img1200.url || imageHigh);

  if (!imageThumb) return null;

  return {
    id,
    title: String(raw.title || raw.alt_text || 'Pinterest Pin').trim(),
    description: String(raw.description || '').trim(),
    imageThumb,
    imageHigh,
    imageOrig,
    width: Number(img600.width || img400.width || 474),
    height: Number(img600.height || img400.height || 680),
    dominantColor: String(raw.dominant_color || '#27272a'),
    pinnerName: String(raw.board_owner?.username || 'Pinterest Creator'),
    pinnerUsername: String(raw.board_owner?.username || ''),
    boardName: raw.board_id ? String(raw.board_id) : undefined,
    externalLink: raw.link ? String(raw.link) : undefined,
    pinUrl: `https://www.pinterest.com/pin/${encodeURIComponent(id)}/`,
  };
}

/**
 * Pinterest API v5 Search Adapter.
 * - Uses official `https://api.pinterest.com/v5/search/pins` strictly when
 *   `PINTEREST_ACCESS_TOKEN` is configured via server environment variables.
 * - When Trial Access / App Secret / Access Token are not yet active, returns an
 *   honest `pending_approval` response with official Pinterest search URLs and
 *   curated categories — zero unauthorized private endpoint scraping and zero fake pins.
 */
export async function searchPinterestPins(params: {
  query?: string;
  bookmark?: string;
}): Promise<PinterestSearchResponse> {
  const cleanQuery = (params.query || '').trim() || 'poster graphic design';
  const cleanBookmark = (params.bookmark || '').trim();
  const officialSearchUrl = `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(cleanQuery)}`;
  const cfg = getPinterestEnvConfig();
  const categories = buildOfficialPinterestCategories();
  const oauthUrl = getPinterestOAuthUrl() || undefined;

  if (!cfg.tokenConfigured) {
    return {
      ok: true,
      query: cleanQuery,
      pins: [],
      hasMore: false,
      source: 'pinterest.com',
      officialSearchUrl,
      apiStatus: 'pending_approval',
      oauthConfigured: cfg.oauthConfigured,
      appIdConfigured: cfg.appIdConfigured,
      oauthUrl,
      statusMessage:
        'Integrasi resmi Pinterest API v5 menunggu persetujuan Trial Access dan konfigurasi Access Token di server. Gunakan pencarian resmi Pinterest & kategori referensi di bawah.',
      categories,
    };
  }

  try {
    const endpoint = new URL('https://api.pinterest.com/v5/search/pins');
    endpoint.searchParams.set('query', cleanQuery);
    endpoint.searchParams.set('page_size', '25');
    if (cleanBookmark) {
      endpoint.searchParams.set('bookmark', cleanBookmark);
    }

    const res = await fetch(endpoint.toString(), {
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8500),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return {
        ok: false,
        query: cleanQuery,
        pins: [],
        hasMore: false,
        source: 'pinterest.com',
        officialSearchUrl,
        apiStatus: 'official_api',
        oauthConfigured: cfg.oauthConfigured,
        appIdConfigured: cfg.appIdConfigured,
        oauthUrl,
        categories,
        error: `Pinterest API v5 merespons status ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}.`,
      };
    }

    const json: any = await res.json();
    const rawItems = Array.isArray(json?.items) ? json.items : [];
    const pins = rawItems
      .map(mapOfficialV5Pin)
      .filter((item: PinterestPinItem | null): item is PinterestPinItem => item !== null);
    const nextBookmark = typeof json?.bookmark === 'string' && json.bookmark ? json.bookmark : undefined;

    return {
      ok: true,
      query: cleanQuery,
      pins,
      bookmark: nextBookmark,
      hasMore: Boolean(nextBookmark && pins.length > 0),
      source: 'pinterest.com',
      officialSearchUrl,
      apiStatus: 'official_api',
      oauthConfigured: cfg.oauthConfigured,
      appIdConfigured: cfg.appIdConfigured,
      oauthUrl,
      categories,
    };
  } catch (err: any) {
    return {
      ok: false,
      query: cleanQuery,
      pins: [],
      hasMore: false,
      source: 'pinterest.com',
      officialSearchUrl,
      apiStatus: 'official_api',
      oauthConfigured: cfg.oauthConfigured,
      appIdConfigured: cfg.appIdConfigured,
      oauthUrl,
      categories,
      error:
        err?.message ||
        'Gagal terhubung ke Pinterest API v5. Gunakan tautan pencarian resmi Pinterest.',
    };
  }
}
