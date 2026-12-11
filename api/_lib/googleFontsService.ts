import zlib from 'zlib';

export interface GoogleFontEntry {
  family: string;
  category: 'Sans Serif' | 'Serif' | 'Display' | 'Handwriting' | 'Monospace';
  subsets: string[];
  weights: string[];
  hasItalic: boolean;
  isVariable: boolean;
  variantsCount: number;
  popularity: number;
  dateAdded: string;
  designers: string[];
  stroke?: string;
  specimenUrl: string;
  cssUrl: string;
}

export interface GoogleFontFileRef {
  filename: string;
  url: string;
  format: 'ttf' | 'otf' | 'woff2';
  isVariable: boolean;
}

export interface GoogleFontManifestResponse {
  ok: boolean;
  family: string;
  zipName: string;
  files: GoogleFontFileRef[];
  licenseText?: string;
  specimenUrl: string;
  source: 'fonts.google.com';
  error?: string;
}

export interface GoogleFontSearchResponse {
  ok: boolean;
  query: string;
  category: string;
  sort: string;
  subset: string;
  weight?: string;
  style?: string;
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  catalogMode: 'developer_api' | 'live_metadata' | 'fallback_subset';
  items: GoogleFontEntry[];
  categories: string[];
  officialSearchUrl: string;
  source: 'fonts.google.com';
  error?: string;
}

const METADATA_URL = 'https://fonts.google.com/metadata/fonts';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

let cachedCatalog: {
  items: GoogleFontEntry[];
  mode: 'developer_api' | 'live_metadata';
  fetchedAt: number;
} | null = null;

const FALLBACK_CATALOG: GoogleFontEntry[] = [
  makeFallbackEntry('Plus Jakarta Sans', 'Sans Serif', ['200', '300', '400', '500', '600', '700', '800'], true, ['Tokotype'], 12),
  makeFallbackEntry('Outfit', 'Sans Serif', ['100', '200', '300', '400', '500', '600', '700', '800', '900'], true, ['Rodrigo Fuenzalida'], 18),
  makeFallbackEntry('Inter', 'Sans Serif', ['100', '200', '300', '400', '500', '600', '700', '800', '900'], true, ['Rasmus Andersson'], 2),
  makeFallbackEntry('Space Grotesk', 'Sans Serif', ['300', '400', '500', '600', '700'], true, ['Florian Karsten'], 32),
  makeFallbackEntry('DM Sans', 'Sans Serif', ['300', '400', '500', '600', '700'], true, ['Colophon Foundry'], 14),
  makeFallbackEntry('Syne', 'Display', ['400', '500', '600', '700', '800'], true, ['Bonjour Monde'], 65),
  makeFallbackEntry('Playfair Display', 'Serif', ['400', '500', '600', '700', '800', '900'], true, ['Claus Eggers Sørensen'], 16),
  makeFallbackEntry('Instrument Serif', 'Serif', ['400'], false, ['Instrument'], 74),
  makeFallbackEntry('Fraunces', 'Serif', ['300', '400', '500', '600', '700', '800', '900'], true, ['Undercase Type'], 88),
  makeFallbackEntry('JetBrains Mono', 'Monospace', ['300', '400', '500', '600', '700', '800'], true, ['JetBrains'], 40),
  makeFallbackEntry('IBM Plex Mono', 'Monospace', ['300', '400', '500', '600', '700'], false, ['Mike Abbink'], 46),
  makeFallbackEntry('Manrope', 'Sans Serif', ['200', '300', '400', '500', '600', '700', '800'], true, ['Mikhail Sharanda'], 24),
  makeFallbackEntry('Bebas Neue', 'Display', ['400'], false, ['Ryoichi Tsunekawa'], 22),
  makeFallbackEntry('Caveat', 'Handwriting', ['400', '500', '600', '700'], true, ['Impallari Type'], 55),
];

function buildGoogleFontsCss2Url(family: string, weights: string[], hasItalic: boolean): string {
  const encoded = encodeURIComponent(family).replace(/%20/g, '+');
  const sortedWeights = [...weights].sort((a, b) => Number(a) - Number(b));
  if (hasItalic) {
    const normalTuples = sortedWeights.map((w) => `0,${w}`);
    const italicTuples = sortedWeights.map((w) => `1,${w}`);
    return `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@${[...normalTuples, ...italicTuples].join(';')}&display=swap`;
  }
  return `https://fonts.googleapis.com/css2?family=${encoded}:wght@${sortedWeights.join(';')}&display=swap`;
}

function makeFallbackEntry(
  family: string,
  category: GoogleFontEntry['category'],
  weights: string[],
  isVariable: boolean,
  designers: string[],
  popularity: number
): GoogleFontEntry {
  const encoded = encodeURIComponent(family).replace(/%20/g, '+');
  return {
    family,
    category,
    subsets: ['latin', 'latin-ext'],
    weights,
    hasItalic: true,
    isVariable,
    variantsCount: weights.length * 2,
    popularity,
    dateAdded: '2024-01-01',
    designers,
    specimenUrl: `https://fonts.google.com/specimen/${encoded}`,
    cssUrl: buildGoogleFontsCss2Url(family, weights, true),
  };
}

function stripGoogleJsonPrefix(raw: string): string {
  return raw.replace(/^\)\]\}'\s*/, '').trim();
}

function normalizeCategory(cat: string): GoogleFontEntry['category'] {
  const lower = String(cat || '').toLowerCase();
  if (lower.includes('serif') && !lower.includes('sans')) return 'Serif';
  if (lower.includes('display')) return 'Display';
  if (lower.includes('handwriting')) return 'Handwriting';
  if (lower.includes('monospace')) return 'Monospace';
  return 'Sans Serif';
}

function mapRawFontMetadata(raw: any): GoogleFontEntry | null {
  if (!raw || typeof raw !== 'object' || !raw.family) return null;
  const family = String(raw.family).trim();
  if (!family) return null;

  const fontsMap = raw.fonts && typeof raw.fonts === 'object' ? raw.fonts : {};
  const keys = Object.keys(fontsMap);
  const weightSet = new Set<string>();
  let hasItalic = false;

  for (const k of keys) {
    if (k.endsWith('i')) hasItalic = true;
    const w = k.replace(/i$/i, '');
    if (/^\d{3}$/.test(w)) weightSet.add(w);
  }
  if (weightSet.size === 0) weightSet.add('400');

  const weights = Array.from(weightSet).sort((a, b) => Number(a) - Number(b));
  const axes = Array.isArray(raw.axes) ? raw.axes : [];
  const isVariable = axes.length > 0;
  const encoded = encodeURIComponent(family).replace(/%20/g, '+');

  return {
    family,
    category: normalizeCategory(raw.category),
    subsets: Array.isArray(raw.subsets) ? raw.subsets.map(String) : ['latin'],
    weights,
    hasItalic,
    isVariable,
    variantsCount: Math.max(keys.length, weights.length),
    popularity: typeof raw.popularity === 'number' ? raw.popularity : 9999,
    dateAdded: String(raw.dateAdded || '2020-01-01'),
    designers: Array.isArray(raw.designers) ? raw.designers.map(String) : [],
    stroke: raw.stroke ? String(raw.stroke) : undefined,
    specimenUrl: `https://fonts.google.com/specimen/${encoded}`,
    cssUrl: buildGoogleFontsCss2Url(family, weights, hasItalic),
  };
}

function mapDeveloperApiFont(raw: any, index: number): GoogleFontEntry | null {
  if (!raw || typeof raw !== 'object' || !raw.family) return null;
  const family = String(raw.family).trim();
  if (!family) return null;

  const variants = Array.isArray(raw.variants) ? raw.variants.map(String) : ['regular'];
  const weightSet = new Set<string>();
  let hasItalic = false;

  for (const v of variants) {
    if (v.includes('italic')) hasItalic = true;
    if (v === 'regular' || v === 'italic') {
      weightSet.add('400');
    } else {
      const w = v.replace('italic', '').trim();
      if (/^\d{3}$/.test(w)) weightSet.add(w);
    }
  }
  if (weightSet.size === 0) weightSet.add('400');

  const weights = Array.from(weightSet).sort((a, b) => Number(a) - Number(b));
  const encoded = encodeURIComponent(family).replace(/%20/g, '+');

  return {
    family,
    category: normalizeCategory(raw.category),
    subsets: Array.isArray(raw.subsets) ? raw.subsets.map(String) : ['latin'],
    weights,
    hasItalic,
    isVariable: Array.isArray(raw.axes) && raw.axes.length > 0,
    variantsCount: variants.length,
    popularity: index + 1,
    dateAdded: String(raw.lastModified || '2024-01-01'),
    designers: [],
    specimenUrl: `https://fonts.google.com/specimen/${encoded}`,
    cssUrl: buildGoogleFontsCss2Url(family, weights, hasItalic),
  };
}

export async function getGoogleFontsCatalog(forceRefresh = false): Promise<{
  items: GoogleFontEntry[];
  mode: 'developer_api' | 'live_metadata' | 'fallback_subset';
}> {
  const now = Date.now();
  if (!forceRefresh && cachedCatalog && now - cachedCatalog.fetchedAt < CACHE_TTL_MS) {
    return { items: cachedCatalog.items, mode: cachedCatalog.mode };
  }

  // Optional upgrade path: official Google Fonts Developer API when GOOGLE_FONTS_API_KEY is set
  const devApiKey = (process.env.GOOGLE_FONTS_API_KEY || '').trim();
  if (devApiKey) {
    try {
      const apiRes = await fetch(
        `https://www.googleapis.com/webfonts/v1/webfonts?sort=popularity&key=${encodeURIComponent(devApiKey)}`,
        { signal: AbortSignal.timeout(9000) }
      );
      if (apiRes.ok) {
        const json: any = await apiRes.json();
        const rawList = Array.isArray(json?.items) ? json.items : [];
        const mapped = rawList
          .map((item: any, idx: number) => mapDeveloperApiFont(item, idx))
          .filter((item: GoogleFontEntry | null): item is GoogleFontEntry => item !== null);
        if (mapped.length > 0) {
          cachedCatalog = { items: mapped, mode: 'developer_api', fetchedAt: now };
          return { items: mapped, mode: 'developer_api' };
        }
      }
    } catch (err) {
      console.warn('[GoogleFontsService] Developer API unavailable, falling back to public metadata:', (err as any)?.message || err);
    }
  }

  // Primary keyless live catalog via public Google Fonts metadata + CSS2 API
  try {
    const res = await fetch(METADATA_URL, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Alfreelnc-CreativeHub/1.0',
      },
      signal: AbortSignal.timeout(9000),
    });

    if (!res.ok) {
      throw new Error(`Google Fonts metadata returned HTTP ${res.status}`);
    }

    const text = await res.text();
    const parsed = JSON.parse(stripGoogleJsonPrefix(text));
    const list = Array.isArray(parsed?.familyMetadataList) ? parsed.familyMetadataList : [];
    const mapped = list
      .map(mapRawFontMetadata)
      .filter((item: GoogleFontEntry | null): item is GoogleFontEntry => item !== null);

    if (mapped.length > 0) {
      cachedCatalog = { items: mapped, mode: 'live_metadata', fetchedAt: now };
      return { items: mapped, mode: 'live_metadata' };
    }
  } catch (err) {
    console.warn('[GoogleFontsService] Falling back to offline subset catalog:', (err as any)?.message || err);
  }

  if (cachedCatalog) {
    return { items: cachedCatalog.items, mode: cachedCatalog.mode };
  }
  return { items: FALLBACK_CATALOG, mode: 'fallback_subset' };
}

export async function searchGoogleFonts(params: {
  q?: string;
  category?: string;
  sort?: string;
  subset?: string;
  weight?: string;
  style?: string;
  limit?: number;
  offset?: number;
}): Promise<GoogleFontSearchResponse> {
  const q = (params.q || '').trim();
  const category = (params.category || 'All').trim() || 'All';
  const sort = (params.sort || 'popularity').trim().toLowerCase();
  const subset = (params.subset || 'All').trim();
  const weight = (params.weight || 'All').trim();
  const style = (params.style || 'All').trim().toLowerCase();
  const limit = Math.min(Math.max(Number(params.limit) || 24, 1), 60);
  const offset = Math.max(Number(params.offset) || 0, 0);

  const { items: catalog, mode: catalogMode } = await getGoogleFontsCatalog();
  const ql = q.toLowerCase();

  const tokens = ql.split(/\s+/).filter(Boolean);
  const wantsSans = tokens.some((t) => ['sans', 'sans-serif', 'modern', 'minimalis', 'minimalist', 'clean', 'ui', 'editorial'].includes(t));
  const wantsSerif = tokens.some((t) => ['serif', 'editorial', 'majalah', 'magazine', 'klasik', 'classic', 'elegan', 'elegant'].includes(t));
  const wantsDisplay = tokens.some((t) => ['poster', 'display', 'bold', 'judul', 'headline', 'brutalist', 'retro'].includes(t));
  const wantsMono = tokens.some((t) => ['mono', 'monospace', 'code', 'teknis', 'tabular'].includes(t));

  let filtered = catalog.filter((entry) => {
    if (category !== 'All' && entry.category.toLowerCase() !== category.toLowerCase()) {
      return false;
    }
    if (subset !== 'All' && !entry.subsets.includes(subset.toLowerCase())) {
      return false;
    }
    if (weight && weight !== 'All' && !entry.weights.includes(weight)) {
      return false;
    }
    if (style === 'italic' && !entry.hasItalic) {
      return false;
    }
    if (style === 'variable' && !entry.isVariable) {
      return false;
    }
    if (!ql) return true;

    const hay = `${entry.family} ${entry.category} ${entry.designers.join(' ')} ${entry.stroke || ''}`.toLowerCase();
    if (hay.includes(ql)) return true;

    if (wantsSans && entry.category === 'Sans Serif' && entry.weights.length >= 4) return true;
    if (wantsSerif && entry.category === 'Serif') return true;
    if (wantsDisplay && entry.category === 'Display') return true;
    if (wantsMono && entry.category === 'Monospace') return true;

    return tokens.every((tok) => hay.includes(tok));
  });

  if (sort === 'alpha') {
    filtered = [...filtered].sort((a, b) => a.family.localeCompare(b.family));
  } else if (sort === 'date') {
    filtered = [...filtered].sort((a, b) => b.dateAdded.localeCompare(a.dateAdded));
  } else if (sort === 'styles') {
    filtered = [...filtered].sort((a, b) => b.variantsCount - a.variantsCount || a.popularity - b.popularity);
  } else {
    filtered = [...filtered].sort((a, b) => a.popularity - b.popularity);
  }

  const sliced = filtered.slice(offset, offset + limit);
  const officialSearchUrl = q
    ? `https://fonts.google.com/?query=${encodeURIComponent(q)}`
    : 'https://fonts.google.com/';

  return {
    ok: true,
    query: q,
    category,
    sort,
    subset,
    weight,
    style,
    total: filtered.length,
    offset,
    limit,
    hasMore: offset + sliced.length < filtered.length,
    catalogMode,
    items: sliced,
    categories: ['All', 'Sans Serif', 'Serif', 'Display', 'Handwriting', 'Monospace'],
    officialSearchUrl,
    source: 'fonts.google.com',
  };
}

export async function getGoogleFontFiles(familyName: string): Promise<GoogleFontManifestResponse> {
  const family = familyName.trim();
  const encoded = encodeURIComponent(family).replace(/%20/g, '+');
  const specimenUrl = `https://fonts.google.com/specimen/${encoded}`;
  const safeZipName = `${family.replace(/[^a-zA-Z0-9_-]+/g, '_')}.zip`;

  try {
    const res = await fetch(`https://fonts.google.com/download/list?family=${encoded}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Alfreelnc-CreativeHub/1.0',
      },
      signal: AbortSignal.timeout(9000),
    });

    if (res.ok) {
      const raw = await res.text();
      const parsed = JSON.parse(stripGoogleJsonPrefix(raw));
      const fileRefs = Array.isArray(parsed?.manifest?.fileRefs) ? parsed.manifest.fileRefs : [];
      const textFiles = Array.isArray(parsed?.manifest?.files) ? parsed.manifest.files : [];
      const licenseEntry = textFiles.find((f: any) => String(f?.filename || '').toLowerCase().includes('ofl') || String(f?.filename || '').toLowerCase().includes('license'));

      const files: GoogleFontFileRef[] = fileRefs
        .filter((f: any) => typeof f?.url === 'string' && f.url.startsWith('https://fonts.gstatic.com/'))
        .map((f: any) => {
          const filename = String(f.filename || 'font.ttf');
          const lower = filename.toLowerCase();
          const format: 'ttf' | 'otf' | 'woff2' = lower.endsWith('.otf') ? 'otf' : lower.endsWith('.woff2') ? 'woff2' : 'ttf';
          return {
            filename,
            url: f.url,
            format,
            isVariable: lower.includes('variablefont') || !lower.includes('static/'),
          };
        });

      if (files.length > 0) {
        return {
          ok: true,
          family,
          zipName: String(parsed?.zipName || safeZipName),
          files,
          licenseText: licenseEntry?.contents ? String(licenseEntry.contents) : undefined,
          specimenUrl,
          source: 'fonts.google.com',
        };
      }
    }
  } catch (err) {
    console.warn('[GoogleFontsService] download/list fallback to css2:', (err as any)?.message || err);
  }

  // Fallback via CSS2 endpoint (default non-browser UA returns direct .ttf URLs)
  try {
    const cssRes = await fetch(
      `https://fonts.googleapis.com/css2?family=${encoded}:wght@100;200;300;400;500;600;700;800;900`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (cssRes.ok) {
      const css = await cssRes.text();
      const matches = Array.from(css.matchAll(/font-weight:\s*(\d+);[\s\S]*?url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.(?:ttf|otf|woff2))\)/g));
      const files: GoogleFontFileRef[] = matches.map((m) => {
        const w = m[1];
        const url = m[2];
        const ext = url.endsWith('.otf') ? 'otf' : url.endsWith('.woff2') ? 'woff2' : 'ttf';
        return {
          filename: `${family.replace(/\s+/g, '')}-${w}.${ext}`,
          url,
          format: ext,
          isVariable: false,
        };
      });
      if (files.length > 0) {
        return {
          ok: true,
          family,
          zipName: safeZipName,
          files,
          specimenUrl,
          source: 'fonts.google.com',
        };
      }
    }
  } catch {}

  return {
    ok: false,
    family,
    zipName: safeZipName,
    files: [],
    specimenUrl,
    source: 'fonts.google.com',
    error: `File font untuk "${family}" belum dapat diambil saat ini. Gunakan tombol Buka Google Fonts untuk mengunduh langsung.`,
  };
}

// Pure Node CRC32 & ZIP archive builder (no external zip library required)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function createZipBuffer(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf-8');
    const rawData = entry.data;
    const compressed = zlib.deflateRawSync(rawData);
    const useDeflate = compressed.length < rawData.length;
    const payload = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}
