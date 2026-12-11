import { FALLBACK_IMAGE, LOADING_IMAGE, resolveImageUrl, unwrapOriginalMediaUrl } from './imageResolver';

export interface DominantGradientPalette {
  primary: string;
  secondary: string;
  accent: string;
  backgroundGradient: string;
  glowPrimary: string;
  glowSecondary: string;
}

const DEFAULT_FALLBACK_PALETTE: DominantGradientPalette = {
  primary: 'rgb(24, 34, 58)',
  secondary: 'rgb(52, 30, 74)',
  accent: 'rgb(18, 48, 62)',
  backgroundGradient:
    'linear-gradient(135deg, rgb(24, 34, 58) 0%, rgb(52, 30, 74) 52%, rgb(18, 48, 62) 100%)',
  glowPrimary: 'rgba(37, 99, 235, 0.42)',
  glowSecondary: 'rgba(124, 58, 237, 0.36)',
};

const PALETTE_STORAGE_KEY = 'portfolio_dominant_palettes_v1';
const paletteCache = new Map<string, DominantGradientPalette>();
const inFlightExtractions = new Map<string, Promise<DominantGradientPalette>>();
const paletteListeners = new Map<string, Set<(palette: DominantGradientPalette) => void>>();

function isValidPaletteObject(val: unknown): val is DominantGradientPalette {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.primary === 'string' &&
    typeof obj.secondary === 'string' &&
    typeof obj.accent === 'string' &&
    typeof obj.backgroundGradient === 'string' &&
    typeof obj.glowPrimary === 'string' &&
    typeof obj.glowSecondary === 'string'
  );
}

// Hydrate precomputed palettes from localStorage (fallback sessionStorage) once on module load
if (typeof window !== 'undefined') {
  try {
    const raw =
      window.localStorage.getItem(PALETTE_STORAGE_KEY) ||
      window.sessionStorage.getItem(PALETTE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [key, val] of Object.entries(parsed)) {
          if (key && isValidPaletteObject(val)) {
            paletteCache.set(key, val);
          }
        }
      }
    }
  } catch {}
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersistPalettes(): void {
  if (typeof window === 'undefined') return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(paletteCache.entries()).slice(-160);
      const obj: Record<string, DominantGradientPalette> = {};
      for (const [k, v] of entries) {
        obj[k] = v;
      }
      const serialized = JSON.stringify(obj);
      try {
        window.localStorage.setItem(PALETTE_STORAGE_KEY, serialized);
      } catch {
        window.sessionStorage.setItem(PALETTE_STORAGE_KEY, serialized);
      }
    } catch {}
  }, 150);
}

export function normalizePaletteCacheKey(url?: string | null): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  const unwrapped = unwrapOriginalMediaUrl(trimmed);
  const resolved = resolveImageUrl(unwrapped || trimmed).trim();
  if (
    !resolved ||
    resolved === FALLBACK_IMAGE ||
    resolved === LOADING_IMAGE ||
    resolved.startsWith('data:image/svg+xml')
  ) {
    return '';
  }
  const lower = resolved.toLowerCase();
  if (lower.includes('.pdf') || lower.includes('.ai') || lower.includes('.eps')) {
    return '';
  }
  return resolved;
}

function storeAndNotifyPalette(key: string, palette: DominantGradientPalette): void {
  paletteCache.set(key, palette);
  schedulePersistPalettes();
  const cbs = paletteListeners.get(key);
  if (cbs) {
    cbs.forEach((cb) => {
      try {
        cb(palette);
      } catch {}
    });
  }
}

function clampChannel(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function colorDistanceSq(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function getSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  if (max === min) return 0;
  const l = (max + min) / 2;
  const d = max - min;
  return l > 0.5 ? d / (2 - max - min) : d / (max + min);
}

function shiftTone(rgb: [number, number, number], delta: number): [number, number, number] {
  return [
    clampChannel(rgb[0] + delta),
    clampChannel(rgb[1] + delta),
    clampChannel(rgb[2] + delta),
  ];
}

function toRgbString(rgb: [number, number, number]): string {
  return `rgb(${clampChannel(rgb[0])}, ${clampChannel(rgb[1])}, ${clampChannel(rgb[2])})`;
}

function toRgbaString(rgb: [number, number, number], alpha: number): string {
  return `rgba(${clampChannel(rgb[0])}, ${clampChannel(rgb[1])}, ${clampChannel(rgb[2])}, ${alpha})`;
}

function sampleImageToPalette(img: HTMLImageElement): DominantGradientPalette {
  const size = 36;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return DEFAULT_FALLBACK_PALETTE;

  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  interface Bucket {
    rSum: number;
    gSum: number;
    bSum: number;
    weight: number;
  }

  const chromaticBuckets = new Map<string, Bucket>();
  const allBuckets = new Map<string, Bucket>();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const a = data[idx + 3];
      if (a < 140) continue;

      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const sat = getSaturation(r, g, b);
      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // Slight preference toward artwork interior over outer margin
      const dx = x / (size - 1) - 0.5;
      const dy = y / (size - 1) - 0.5;
      const centerWeight = 1.25 - Math.sqrt(dx * dx + dy * dy);

      const qR = Math.floor(r / 24) * 24;
      const qG = Math.floor(g / 24) * 24;
      const qB = Math.floor(b / 24) * 24;
      const key = `${qR}_${qG}_${qB}`;

      const baseWeight = centerWeight * (1 + sat * 2.2);
      const existingAll = allBuckets.get(key);
      if (existingAll) {
        existingAll.rSum += r * baseWeight;
        existingAll.gSum += g * baseWeight;
        existingAll.bSum += b * baseWeight;
        existingAll.weight += baseWeight;
      } else {
        allBuckets.set(key, {
          rSum: r * baseWeight,
          gSum: g * baseWeight,
          bSum: b * baseWeight,
          weight: baseWeight,
        });
      }

      // Exclude near-pure black and near-pure white paper borders when rich colors exist
      if (luma > 0.08 && luma < 0.92 && sat > 0.1) {
        const chromWeight = centerWeight * (1 + sat * 3.0);
        const existingChrom = chromaticBuckets.get(key);
        if (existingChrom) {
          existingChrom.rSum += r * chromWeight;
          existingChrom.gSum += g * chromWeight;
          existingChrom.bSum += b * chromWeight;
          existingChrom.weight += chromWeight;
        } else {
          chromaticBuckets.set(key, {
            rSum: r * chromWeight,
            gSum: g * chromWeight,
            bSum: b * chromWeight,
            weight: chromWeight,
          });
        }
      }
    }
  }

  const chosenMap = chromaticBuckets.size >= 2 ? chromaticBuckets : allBuckets;
  if (chosenMap.size === 0) return DEFAULT_FALLBACK_PALETTE;

  const sorted = Array.from(chosenMap.values())
    .sort((a, b) => b.weight - a.weight)
    .map((bucket): [number, number, number] => [
      clampChannel(bucket.rSum / bucket.weight),
      clampChannel(bucket.gSum / bucket.weight),
      clampChannel(bucket.bSum / bucket.weight),
    ]);

  const primary = sorted[0];

  // Pick a distinct secondary color for a genuine multi-tone gradient
  let secondary: [number, number, number] | null = null;
  for (let i = 1; i < sorted.length; i++) {
    if (colorDistanceSq(primary, sorted[i]) >= 42 * 42) {
      secondary = sorted[i];
      break;
    }
  }
  if (!secondary) {
    secondary =
      sorted[1] ||
      shiftTone(primary, primary[0] + primary[1] + primary[2] > 380 ? -36 : 36);
  }

  let accent: [number, number, number] | null = null;
  for (let i = 2; i < sorted.length; i++) {
    if (
      colorDistanceSq(primary, sorted[i]) >= 34 * 34 &&
      colorDistanceSq(secondary, sorted[i]) >= 34 * 34
    ) {
      accent = sorted[i];
      break;
    }
  }
  if (!accent) {
    accent = [
      clampChannel((primary[0] + secondary[0]) / 2 + (primary[0] > 128 ? -18 : 22)),
      clampChannel((primary[1] + secondary[1]) / 2 + (primary[1] > 128 ? -14 : 18)),
      clampChannel((primary[2] + secondary[2]) / 2 + (primary[2] > 128 ? -12 : 24)),
    ];
  }

  const c1 = toRgbString(primary);
  const c2 = toRgbString(secondary);
  const c3 = toRgbString(accent);

  return {
    primary: c1,
    secondary: c2,
    accent: c3,
    backgroundGradient: `linear-gradient(135deg, ${c1} 0%, ${c2} 52%, ${c3} 100%)`,
    glowPrimary: toRgbaString(primary, 0.75),
    glowSecondary: toRgbaString(secondary, 0.72),
  };
}

function loadAndSampleUrl(url: string): Promise<DominantGradientPalette> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    const timer = setTimeout(() => {
      reject(new Error('Image load timeout for dominant color sampling'));
    }, 10000);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const palette = sampleImageToPalette(img);
        resolve(palette);
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Image load failed for dominant color sampling'));
    };

    img.src = url;
  });
}

export function getFallbackDominantPalette(): DominantGradientPalette {
  return DEFAULT_FALLBACK_PALETTE;
}

/**
 * Ambil format warna dominan secara sinkron (0ms delay) jika sudah disiapkan sebelumnya.
 */
export function getCachedDominantGradient(
  imageUrl?: string | null
): DominantGradientPalette | undefined {
  const key = normalizePaletteCacheKey(imageUrl);
  if (!key) return undefined;
  return paletteCache.get(key);
}

/**
 * Subscribe pembaruan palet untuk URL gambar tertentu jika kebetulan baru selesai diekstrak.
 */
export function subscribeDominantGradient(
  imageUrl: string | undefined | null,
  callback: (palette: DominantGradientPalette) => void
): () => void {
  const key = normalizePaletteCacheKey(imageUrl);
  if (!key) return () => {};
  let set = paletteListeners.get(key);
  if (!set) {
    set = new Set();
    paletteListeners.set(key, set);
  }
  set.add(callback);
  return () => {
    set?.delete(callback);
    if (set && set.size === 0) {
      paletteListeners.delete(key);
    }
  };
}

/**
 * Ekstrak langsung secara sinkron dari elemen <img> yang sudah termuat (jika origin mengizinkan baca piksel).
 */
export function extractDominantGradientFromElement(
  img: HTMLImageElement,
  rawUrl?: string | null
): DominantGradientPalette | null {
  if (typeof window === 'undefined' || !img.complete || img.naturalWidth <= 0) {
    return null;
  }
  const key = normalizePaletteCacheKey(rawUrl || img.currentSrc || img.src);
  if (!key) return null;

  const existing = paletteCache.get(key);
  if (existing) return existing;

  try {
    const palette = sampleImageToPalette(img);
    storeAndNotifyPalette(key, palette);
    return palette;
  } catch {
    return null;
  }
}

export async function extractDominantGradient(
  imageUrl?: string | null
): Promise<DominantGradientPalette> {
  if (typeof window === 'undefined') {
    return DEFAULT_FALLBACK_PALETTE;
  }

  const key = normalizePaletteCacheKey(imageUrl);
  if (!key) {
    return DEFAULT_FALLBACK_PALETTE;
  }

  const cached = paletteCache.get(key);
  if (cached) return cached;

  const existingFlight = inFlightExtractions.get(key);
  if (existingFlight) return existingFlight;

  const task = (async (): Promise<DominantGradientPalette> => {
    try {
      const palette = await loadAndSampleUrl(key);
      storeAndNotifyPalette(key, palette);
      return palette;
    } catch {
      // Retry remote URLs through same-origin CORS-enabled media-cache if direct canvas access is blocked
      if (/^https?:\/\//i.test(key) && !key.includes('/api/media-cache?')) {
        try {
          const proxiedUrl = `/api/media-cache?url=${encodeURIComponent(key)}`;
          const palette = await loadAndSampleUrl(proxiedUrl);
          storeAndNotifyPalette(key, palette);
          return palette;
        } catch {
          // Ignore and return fallback below
        }
      }
      return DEFAULT_FALLBACK_PALETTE;
    } finally {
      inFlightExtractions.delete(key);
    }
  })();

  inFlightExtractions.set(key, task);
  return task;
}

/**
 * Siapkan format warna dominan untuk banyak gambar karya secara paralel di latar belakang
 * sebelum pengguna memilih atau mengklik gambar karya.
 */
export async function prewarmDominantGradients(
  urls: Array<string | undefined | null>,
  concurrency = 4
): Promise<void> {
  if (typeof window === 'undefined') return;

  const queue: string[] = [];
  const seen = new Set<string>();

  for (const raw of urls) {
    const key = normalizePaletteCacheKey(raw);
    if (!key || seen.has(key) || paletteCache.has(key)) continue;
    seen.add(key);
    queue.push(key);
  }

  if (queue.length === 0) return;

  let cursor = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      const idx = cursor++;
      const url = queue[idx];
      if (!url || paletteCache.has(url)) continue;
      await extractDominantGradient(url);
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, () => worker());
  await Promise.all(workers);
}
