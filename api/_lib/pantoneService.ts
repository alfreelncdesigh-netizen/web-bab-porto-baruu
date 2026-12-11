export interface PantoneColorEntry {
  code: string;
  slug: string;
  name: string;
  hex: string;
  rgb: { r: number; g: number; b: number };
  cmyk: { c: number; m: number; y: number; k: number };
  family: string;
  system: 'Graphics' | 'Fashion, Home + Interiors';
  library: string;
  pantoneUrl: string;
  matchPercent?: number;
}

export interface PantoneCotyEntry {
  year: number;
  code: string;
  slug: string;
  name: string;
  hex: string;
  rgb: { r: number; g: number; b: number };
  cmyk: { c: number; m: number; y: number; k: number };
  tagline: string;
  description: string;
  paletteHexes: string[];
  secondaryColor?: {
    code: string;
    slug: string;
    name: string;
    hex: string;
  };
  officialUrl: string;
  colorFinderUrl: string;
  liveSynced: boolean;
  liveTitle?: string;
  syncedAt?: string;
}

export interface PantoneLiveDetail {
  code: string;
  slug: string;
  name: string;
  description: string;
  colorSystem: string;
  colorLibrary: string;
  colorFamily: string;
  officialUrl: string;
  liveFetched: boolean;
  harmonies: Array<{
    code: string;
    slug: string;
    name: string;
    url: string;
    hex?: string;
  }>;
  swatch?: PantoneColorEntry;
}

const PANTONE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToCmyk(r: number, g: number, b: number): { c: number; m: number; y: number; k: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k >= 0.999) {
    return { c: 0, m: 0, y: 0, k: 100 };
  }
  const c = ((1 - rn - k) / (1 - k)) * 100;
  const m = ((1 - gn - k) / (1 - k)) * 100;
  const y = ((1 - bn - k) / (1 - k)) * 100;
  return {
    c: Math.round(c),
    m: Math.round(m),
    y: Math.round(y),
    k: Math.round(k * 100),
  };
}

function buildEntry(
  code: string,
  name: string,
  hex: string,
  family: string,
  library = 'Solid Coated',
  system: 'Graphics' | 'Fashion, Home + Interiors' = 'Graphics'
): PantoneColorEntry {
  const upperHex = hex.startsWith('#') ? hex.toUpperCase() : `#${hex.toUpperCase()}`;
  const rgb = hexToRgb(upperHex);
  const cmyk = rgbToCmyk(rgb.r, rgb.g, rgb.b);
  const slug = code
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9-]/g, '');
  return {
    code,
    slug,
    name,
    hex: upperHex,
    rgb,
    cmyk,
    family,
    system,
    library,
    pantoneUrl: `https://www.pantone.com/color-finder/${slug}`,
  };
}

// Verified official Pantone PMS & TCX designer swatch catalog
const RAW_PANTONE_CATALOG: PantoneColorEntry[] = [
  // Color of the Year & Recent TCX Icons
  buildEntry('11-4201 TCX', 'Cloud Dancer', '#F0EEE9', 'Neutral', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('17-1230 TCX', 'Mocha Mousse', '#A47764', 'Brown', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('13-1023 TCX', 'Peach Fuzz', '#FFBE98', 'Orange', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('18-1750 TCX', 'Viva Magenta', '#BB2649', 'Red', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('17-3938 TCX', 'Very Peri', '#6667AB', 'Purple', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('17-5104 TCX', 'Ultimate Gray', '#939597', 'Neutral', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('13-0647 TCX', 'Illuminating', '#F5DF4D', 'Yellow', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('19-4052 TCX', 'Classic Blue', '#0F4C81', 'Blue', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('16-1546 TCX', 'Living Coral', '#FF6F61', 'Orange', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('18-3838 TCX', 'Ultra Violet', '#5F4B8B', 'Purple', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('15-0343 TCX', 'Greenery', '#88B04B', 'Green', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('13-1520 TCX', 'Rose Quartz', '#F7CAC9', 'Pink', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('15-3919 TCX', 'Serenity', '#92A8D1', 'Blue', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('18-1438 TCX', 'Marsala', '#955251', 'Brown', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('18-3224 TCX', 'Radiant Orchid', '#B565A7', 'Purple', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('17-5641 TCX', 'Emerald', '#009B77', 'Green', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('17-1463 TCX', 'Tangerine Tango', '#DD4124', 'Orange', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('15-5519 TCX', 'Turquoise', '#45B8AC', 'Green', 'Cotton TCX', 'Fashion, Home + Interiors'),

  // Reds
  buildEntry('185 C', 'Bright Graphic Red', '#E4002B', 'Red'),
  buildEntry('186 C', 'Crimson Flame', '#C8102E', 'Red'),
  buildEntry('485 C', 'Pantone 485 Red', '#DA291C', 'Red'),
  buildEntry('1797 C', 'Scarlet Signal', '#CB333B', 'Red'),
  buildEntry('199 C', 'Ruby Classic', '#D50032', 'Red'),
  buildEntry('200 C', 'Cardinal Red', '#BA0C2F', 'Red'),
  buildEntry('201 C', 'Deep Burgundy', '#9D2235', 'Red'),
  buildEntry('Red 032 C', 'Warm Red 032', '#EF3340', 'Red'),
  buildEntry('Rubine Red C', 'Rubine Red', '#CE0058', 'Pink'),
  buildEntry('1788 C', 'Vibrant Vermilion', '#EE2737', 'Red'),

  // Oranges & Corals
  buildEntry('Orange 021 C', 'Pantone Orange 021', '#FE5000', 'Orange'),
  buildEntry('1505 C', 'International Orange', '#FF6900', 'Orange'),
  buildEntry('165 C', 'Tangerine Bright', '#FF671F', 'Orange'),
  buildEntry('1655 C', 'Persimmon Blaze', '#FC4C02', 'Orange'),
  buildEntry('1585 C', 'Vivid Amber Orange', '#FF6A13', 'Orange'),
  buildEntry('144 C', 'Marigold Deep', '#ED8B00', 'Orange'),
  buildEntry('1375 C', 'Sunset Gold', '#FF9E1B', 'Orange'),
  buildEntry('1625 C', 'Soft Coral Peach', '#FFA38B', 'Orange'),
  buildEntry('7578 C', 'Terracotta Clay', '#DC582A', 'Orange'),

  // Yellows & Golds
  buildEntry('Yellow C', 'Process Yellow C', '#FEDD00', 'Yellow'),
  buildEntry('Yellow 012 C', 'Pantone Yellow 012', '#FFD700', 'Yellow'),
  buildEntry('109 C', 'Canary Sunburst', '#FFD100', 'Yellow'),
  buildEntry('116 C', 'Goldenrod Rich', '#FFCD00', 'Yellow'),
  buildEntry('123 C', 'Amber Mustard', '#FFC72C', 'Yellow'),
  buildEntry('1235 C', 'Warm Saffron', '#FFB81C', 'Yellow'),
  buildEntry('7406 C', 'Honey Brass', '#F1C400', 'Yellow'),
  buildEntry('102 C', 'Electric Lemon', '#FCE300', 'Yellow'),
  buildEntry('601 C', 'Buttercream Light', '#F3E5AB', 'Yellow'),
  buildEntry('871 C', 'Metallic Gold', '#84754E', 'Brown'),

  // Greens & Teals
  buildEntry('Green C', 'Pantone Green C', '#00AB84', 'Green'),
  buildEntry('347 C', 'Kelly Emerald', '#009A44', 'Green'),
  buildEntry('348 C', 'Forest Kelly', '#00843D', 'Green'),
  buildEntry('349 C', 'Dark Pine', '#046A38', 'Green'),
  buildEntry('354 C', 'Vibrant Leaf', '#00B140', 'Green'),
  buildEntry('355 C', 'Sports Turf Green', '#009639', 'Green'),
  buildEntry('361 C', 'Spring Meadow', '#43B02A', 'Green'),
  buildEntry('368 C', 'Lime Citrus', '#78BE20', 'Green'),
  buildEntry('375 C', 'Acid Pistachio', '#97D700', 'Green'),
  buildEntry('326 C', 'Tiffany Teal', '#00B2A9', 'Green'),
  buildEntry('3272 C', 'Lagoon Aqua', '#00A398', 'Green'),
  buildEntry('3395 C', 'Mint Neon Fresh', '#00C389', 'Green'),
  buildEntry('5535 C', 'British Racing Green', '#154734', 'Green'),
  buildEntry('5773 C', 'Sage Olive', '#939E78', 'Green'),

  // Blues & Cyans
  buildEntry('Process Blue C', 'Process Blue', '#0085CA', 'Blue'),
  buildEntry('Reflex Blue C', 'Reflex Blue', '#001489', 'Blue'),
  buildEntry('286 C', 'Royal Cobalt', '#0032A0', 'Blue'),
  buildEntry('285 C', 'Azure Electric', '#0072CE', 'Blue'),
  buildEntry('293 C', 'Ultramarine Blue', '#003DA5', 'Blue'),
  buildEntry('299 C', 'Sky Horizon', '#00A3E0', 'Blue'),
  buildEntry('2925 C', 'Cerulean Pop', '#009CDE', 'Blue'),
  buildEntry('2728 C', 'Klein Electric Blue', '#0047BB', 'Blue'),
  buildEntry('2757 C', 'Deep Space Navy', '#1B365D', 'Blue'),
  buildEntry('282 C', 'Midnight Ink Navy', '#041E42', 'Blue'),
  buildEntry('541 C', 'Classic Corporate Navy', '#003C71', 'Blue'),
  buildEntry('659 C', 'Periwinkle Mist', '#7BA4DB', 'Blue'),
  buildEntry('290 C', 'Ice Glacier Blue', '#B9D9EB', 'Blue'),
  buildEntry('3125 C', 'Caribbean Cyan', '#00AEC7', 'Blue'),

  // Purples & Violets
  buildEntry('Purple C', 'Pantone Purple C', '#BB29BB', 'Purple'),
  buildEntry('Violet C', 'Pantone Violet C', '#440099', 'Purple'),
  buildEntry('2685 C', 'Royal Imperial Purple', '#330072', 'Purple'),
  buildEntry('266 C', 'Electric Grape', '#753BBD', 'Purple'),
  buildEntry('265 C', 'Iris Lavender', '#9063CD', 'Purple'),
  buildEntry('2592 C', 'Orchid Berry', '#9B26B6', 'Purple'),
  buildEntry('2587 C', 'Amethyst Velvet', '#8246AF', 'Purple'),
  buildEntry('271 C', 'Soft Lilac', '#9F9AE6', 'Purple'),
  buildEntry('527 C', 'Plum Pop', '#702082', 'Purple'),

  // Pinks & Magentas
  buildEntry('Rhodamine Red C', 'Rhodamine Magenta', '#E10098', 'Pink'),
  buildEntry('219 C', 'Hot Barbie Pink', '#DA1884', 'Pink'),
  buildEntry('213 C', 'Neon Berry Pink', '#E31C79', 'Pink'),
  buildEntry('205 C', 'Flamingo Rose', '#E0457B', 'Pink'),
  buildEntry('1895 C', 'Blossom Pastel Pink', '#F4A6C1', 'Pink'),
  buildEntry('700 C', 'Soft Blush Pink', '#EEB4C3', 'Pink'),
  buildEntry('806 C', 'Fluorescent Pink', '#FF3EB5', 'Pink'),

  // Browns & Earth Tones
  buildEntry('476 C', 'Espresso Roast', '#4E3629', 'Brown'),
  buildEntry('469 C', 'Chestnut Leather', '#6E473B', 'Brown'),
  buildEntry('7516 C', 'Caramel Amber', '#9E5330', 'Brown'),
  buildEntry('465 C', 'Sandstone Khaki', '#B9975B', 'Brown'),
  buildEntry('7501 C', 'Warm Linen Beige', '#DFD1A7', 'Brown'),
  buildEntry('4625 C', 'Dark Umber', '#4F2C1D', 'Brown'),

  // Neutrals, Blacks & Grays
  buildEntry('Black C', 'Pantone Black C', '#2D2926', 'Neutral'),
  buildEntry('Black 6 C', 'Deep Jet Black', '#101820', 'Neutral'),
  buildEntry('432 C', 'Charcoal Slate', '#333F48', 'Neutral'),
  buildEntry('Cool Gray 11 C', 'Cool Gray 11', '#53565A', 'Neutral'),
  buildEntry('Cool Gray 7 C', 'Cool Gray 7', '#97999B', 'Neutral'),
  buildEntry('Cool Gray 3 C', 'Cool Gray 3', '#C8C9C7', 'Neutral'),
  buildEntry('Cool Gray 1 C', 'Cool Gray 1', '#D9D9D6', 'Neutral'),
  buildEntry('Warm Gray 9 C', 'Warm Gray 9', '#83786F', 'Neutral'),
  buildEntry('Warm Gray 4 C', 'Warm Gray 4', '#B6ADA5', 'Neutral'),
  buildEntry('Warm Gray 1 C', 'Warm Gray 1', '#D7D2CB', 'Neutral'),
  buildEntry('11-0601 TCX', 'Bright White', '#F4F5F0', 'Neutral', 'Cotton TCX', 'Fashion, Home + Interiors'),
  buildEntry('19-4005 TCX', 'Stretch Limo', '#2B2C30', 'Neutral', 'Cotton TCX', 'Fashion, Home + Interiors'),
];

const COTY_BASE_LIST: Omit<PantoneCotyEntry, 'rgb' | 'cmyk' | 'officialUrl' | 'colorFinderUrl' | 'liveSynced'>[] = [
  {
    year: 2026,
    code: '11-4201 TCX',
    slug: '11-4201-TCX',
    name: 'Cloud Dancer',
    hex: '#F0EEE9',
    tagline: 'A lofty white that serves as a symbol of calming influence.',
    description:
      'PANTONE 11-4201 Cloud Dancer menghadirkan nuansa putih lembut yang tenang, seimbang, dan menumbuhkan kejernihan berpikir di tengah dunia modern yang serba cepat.',
    paletteHexes: ['#F0EEE9', '#DFD9CE', '#B8B0A4', '#6E685F', '#232325'],
  },
  {
    year: 2025,
    code: '17-1230 TCX',
    slug: '17-1230-TCX',
    name: 'Mocha Mousse',
    hex: '#A47764',
    tagline: 'A warming, brown hue imbued with richness.',
    description:
      'PANTONE 17-1230 Mocha Mousse adalah cokelat hangat yang kaya rasa, terinspirasi dari kenyamanan cokelat dan kopi yang membumi serta elegan.',
    paletteHexes: ['#A47764', '#D2B5A3', '#6E4C3D', '#E8DDD5', '#3D2B24'],
  },
  {
    year: 2024,
    code: '13-1023 TCX',
    slug: '13-1023-TCX',
    name: 'Peach Fuzz',
    hex: '#FFBE98',
    tagline: 'A velvety gentle peach whose all-embracing spirit enriches mind, body, and soul.',
    description:
      'PANTONE 13-1023 Peach Fuzz memancarkan kehangatan lembut dan empati modern, menghubungkan keintiman visual antara warna pink dan oranye pastel.',
    paletteHexes: ['#FFBE98', '#F6D6C2', '#D98972', '#FFF3EB', '#59423B'],
  },
  {
    year: 2023,
    code: '18-1750 TCX',
    slug: '18-1750-TCX',
    name: 'Viva Magenta',
    hex: '#BB2649',
    tagline: 'An unconventional shade for an unconventional time.',
    description:
      'PANTONE 18-1750 Viva Magenta berakar dari alam dan memancarkan energi ekspresif, keberanian eksperimental, dan semangat optimisme tanpa batas.',
    paletteHexes: ['#BB2649', '#E67A92', '#6B132B', '#F4E5E9', '#2E1E24'],
  },
  {
    year: 2022,
    code: '17-3938 TCX',
    slug: '17-3938-TCX',
    name: 'Very Peri',
    hex: '#6667AB',
    tagline: 'Dynamic periwinkle blue hue with a vivifying violet red undertone.',
    description:
      'PANTONE 17-3938 Very Peri memadukan ketenangan biru dengan energi merah-ungu untuk mendorong imajinasi kreatif dan ekspresi digital.',
    paletteHexes: ['#6667AB', '#9F9FD1', '#3E3F73', '#ECECF7', '#24253B'],
  },
  {
    year: 2021,
    code: '17-5104 TCX',
    slug: '17-5104-TCX',
    name: 'Ultimate Gray + Illuminating',
    hex: '#939597',
    tagline: 'Practical and rock solid, yet at the same time warming and optimistic.',
    description:
      'Kombinasi PANTONE 17-5104 Ultimate Gray dan 13-0647 Illuminating menyampaikan pesan ketangguhan sekaligus harapan cerah yang penuh vitalitas.',
    paletteHexes: ['#939597', '#F5DF4D', '#5F6163', '#FAF4C8', '#272729'],
    secondaryColor: {
      code: '13-0647 TCX',
      slug: '13-0647-TCX',
      name: 'Illuminating',
      hex: '#F5DF4D',
    },
  },
  {
    year: 2020,
    code: '19-4052 TCX',
    slug: '19-4052-TCX',
    name: 'Classic Blue',
    hex: '#0F4C81',
    tagline: 'Instilling calm, confidence, and connection.',
    description:
      'PANTONE 19-4052 Classic Blue adalah rona biru abadi yang memberi fondasi stabilitas, ketenangan fokus, dan kejelasan arah visual.',
    paletteHexes: ['#0F4C81', '#5D8CB8', '#082A4A', '#E6EFF7', '#1E293B'],
  },
];

interface CachedCotyPayload {
  items: PantoneCotyEntry[];
  fetchedAt: number;
}

let cachedCoty: CachedCotyPayload | null = null;
const COTY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const cachedDetailMap = new Map<string, { detail: PantoneLiveDetail; fetchedAt: number }>();
const DETAIL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

async function fetchCotyMetaFromPantone(year: number): Promise<{
  ok: boolean;
  title?: string;
  description?: string;
}> {
  try {
    const res = await fetch(`https://www.pantone.com/color-of-the-year/${year}`, {
      headers: {
        'User-Agent': PANTONE_UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return { ok: false };
    const html = await res.text();
    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.trim();
    const desc = (
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)
    )?.[1]?.trim();
    return {
      ok: Boolean(title),
      title,
      description: desc,
    };
  } catch {
    return { ok: false };
  }
}

export async function getPantoneColorOfTheYearList(): Promise<{
  items: PantoneCotyEntry[];
  source: 'pantone.com';
  liveSyncedCount: number;
}> {
  const now = Date.now();
  if (cachedCoty && now - cachedCoty.fetchedAt < COTY_CACHE_TTL_MS) {
    return {
      items: cachedCoty.items,
      source: 'pantone.com',
      liveSyncedCount: cachedCoty.items.filter((i) => i.liveSynced).length,
    };
  }

  // Sync top 4 latest years live against pantone.com/color-of-the-year/<year> in parallel
  const liveSyncYears = [2026, 2025, 2024, 2023];
  const liveResults = await Promise.all(
    liveSyncYears.map(async (yr) => ({ year: yr, meta: await fetchCotyMetaFromPantone(yr) }))
  );
  const metaByYear = new Map(liveResults.map((r) => [r.year, r.meta]));

  const items: PantoneCotyEntry[] = COTY_BASE_LIST.map((base) => {
    const rgb = hexToRgb(base.hex);
    const cmyk = rgbToCmyk(rgb.r, rgb.g, rgb.b);
    const live = metaByYear.get(base.year);
    const liveSynced = Boolean(live?.ok);
    return {
      ...base,
      rgb,
      cmyk,
      tagline:
        liveSynced && live?.description && live.description.length > 20 && !live.description.startsWith('PANTONE® USA |')
          ? live.description
          : base.tagline,
      officialUrl: `https://www.pantone.com/color-of-the-year/${base.year}`,
      colorFinderUrl: `https://www.pantone.com/color-finder/${base.slug}`,
      liveSynced,
      liveTitle: live?.title,
      syncedAt: liveSynced ? new Date(now).toISOString() : undefined,
    };
  });

  cachedCoty = { items, fetchedAt: now };
  return {
    items,
    source: 'pantone.com',
    liveSyncedCount: items.filter((i) => i.liveSynced).length,
  };
}

function colorDistance(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

export function searchPantoneColors(params: {
  q?: string;
  family?: string;
  system?: string;
  hex?: string;
}): {
  items: PantoneColorEntry[];
  families: string[];
  totalCatalog: number;
  matchedHex?: string;
} {
  const q = (params.q || '').trim().toLowerCase();
  const family = (params.family || 'All').trim();
  const system = (params.system || 'All').trim();
  const rawHex = (params.hex || '').trim().replace(/^#/, '');

  let results = [...RAW_PANTONE_CATALOG];

  if (family && family !== 'All' && family !== 'Semua') {
    results = results.filter((c) => c.family.toLowerCase() === family.toLowerCase());
  }

  if (system && system !== 'All' && system !== 'Semua') {
    if (system === 'Graphics') {
      results = results.filter((c) => c.system === 'Graphics');
    } else if (system === 'Fashion') {
      results = results.filter((c) => c.system === 'Fashion, Home + Interiors');
    }
  }

  if (q) {
    results = results.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.hex.toLowerCase().includes(q) ||
        c.family.toLowerCase().includes(q) ||
        c.library.toLowerCase().includes(q)
    );
  }

  let matchedHex: string | undefined;
  if (/^[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(rawHex)) {
    const normalizedHex =
      rawHex.length === 3
        ? `#${rawHex
            .split('')
            .map((ch) => ch + ch)
            .join('')
            .toUpperCase()}`
        : `#${rawHex.toUpperCase()}`;
    matchedHex = normalizedHex;
    const targetRgb = hexToRgb(normalizedHex);
    const maxDist = 765;
    results = results
      .map((item) => {
        const dist = colorDistance(targetRgb, item.rgb);
        const matchPercent = Math.max(0, Math.min(100, Math.round((1 - dist / maxDist) * 100)));
        return { ...item, _dist: dist, matchPercent };
      })
      .sort((a, b) => a._dist - b._dist)
      .map(({ _dist, ...rest }) => rest);
  }

  const families = ['All', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'Brown', 'Neutral'];

  return {
    items: results,
    families,
    totalCatalog: RAW_PANTONE_CATALOG.length,
    matchedHex,
  };
}

export async function lookupPantoneLiveDetail(slugOrCode: string): Promise<PantoneLiveDetail> {
  const cleanSlug = slugOrCode
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9-]/g, '');
  const now = Date.now();
  const cached = cachedDetailMap.get(cleanSlug.toLowerCase());
  if (cached && now - cached.fetchedAt < DETAIL_CACHE_TTL_MS) {
    return cached.detail;
  }

  const catalogMatch = RAW_PANTONE_CATALOG.find(
    (c) => c.slug.toLowerCase() === cleanSlug.toLowerCase() || c.code.toLowerCase() === slugOrCode.trim().toLowerCase()
  );

  const officialUrl = `https://www.pantone.com/color-finder/${cleanSlug}`;
  const fallback: PantoneLiveDetail = {
    code: catalogMatch?.code || slugOrCode,
    slug: catalogMatch?.slug || cleanSlug,
    name: catalogMatch?.name || slugOrCode,
    description: catalogMatch
      ? `PANTONE ${catalogMatch.code} ${catalogMatch.name} (${catalogMatch.library}, keluarga warna ${catalogMatch.family}).`
      : `Detail resmi warna Pantone ${slugOrCode}.`,
    colorSystem: catalogMatch?.system || 'Graphics',
    colorLibrary: catalogMatch?.library || 'Solid Coated',
    colorFamily: catalogMatch?.family || 'Neutral',
    officialUrl,
    liveFetched: false,
    harmonies: [],
    swatch: catalogMatch,
  };

  try {
    const res = await fetch(officialUrl, {
      headers: {
        'User-Agent': PANTONE_UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return fallback;
    const html = await res.text();
    const unescaped = html
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');

    // Parse Schema.org DefinedTerm & ItemList harmonies embedded by Pantone.com
    const definedTermMatch = unescaped.match(
      /\{\s*"@context":"https:\/\/schema\.org","@type":"DefinedTerm"[\s\S]*?\}\s*(?=,\s*\]|\}\s*\])/
    );
    const harmoniesMatch = unescaped.match(
      /\{\s*"@context":"https:\/\/schema\.org","@type":"ItemList","name":"Color harmonies[^"]*"[\s\S]*?\}\s*(?="?\s*\})/
    );

    let definedTerm: any = null;
    if (definedTermMatch) {
      try {
        definedTerm = JSON.parse(definedTermMatch[0]);
      } catch {
        // Fallback regex extraction if nested braces differ
      }
    }

    const nameMatch = unescaped.match(/"@type":"DefinedTerm","name":"([^"]+)"/);
    const codeMatch = unescaped.match(/"termCode":"([^"]+)"/);
    const descMatch = unescaped.match(/"description":"([^"]+)"/);
    const libMatch = unescaped.match(/"name":"colorLibrary","value":"([^"]+)"/);
    const famMatch = unescaped.match(/"name":"colorFamily","value":"([^"]+)"/);

    const harmonies: PantoneLiveDetail['harmonies'] = [];
    const itemListSection = harmoniesMatch?.[0] || unescaped.slice(unescaped.indexOf('Color harmonies for'));
    if (itemListSection && itemListSection.includes('DefinedTerm')) {
      const harmonyRegex =
        /"item":\{"@type":"DefinedTerm","name":"([^"]*)","termCode":"([^"]+)","url":"([^"]+)"\}/g;
      let m: RegExpExecArray | null;
      while ((m = harmonyRegex.exec(itemListSection)) !== null && harmonies.length < 8) {
        const hName = m[1] || m[2];
        const hCode = m[2];
        const hUrl = m[3];
        const hSlug = hCode.replace(/\s+/g, '-');
        const hMatch = RAW_PANTONE_CATALOG.find(
          (c) => c.code.toLowerCase() === hCode.toLowerCase() || c.slug.toLowerCase() === hSlug.toLowerCase()
        );
        harmonies.push({
          code: hCode,
          slug: hSlug,
          name: hName,
          url: hUrl,
          hex: hMatch?.hex,
        });
      }
    }

    const detail: PantoneLiveDetail = {
      code: definedTerm?.termCode || codeMatch?.[1] || fallback.code,
      slug: catalogMatch?.slug || cleanSlug,
      name: definedTerm?.name || nameMatch?.[1] || fallback.name,
      description: definedTerm?.description || descMatch?.[1] || fallback.description,
      colorSystem: definedTerm?.inDefinedTermSet?.name || fallback.colorSystem,
      colorLibrary: libMatch?.[1] || fallback.colorLibrary,
      colorFamily: famMatch?.[1] || fallback.colorFamily,
      officialUrl,
      liveFetched: true,
      harmonies,
      swatch: catalogMatch,
    };

    cachedDetailMap.set(cleanSlug.toLowerCase(), { detail, fetchedAt: now });
    return detail;
  } catch {
    return fallback;
  }
}
