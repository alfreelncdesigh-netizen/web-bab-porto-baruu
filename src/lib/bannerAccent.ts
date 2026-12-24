import { useEffect, useState } from 'react';

export interface BannerAccentPalette {
  hex: string;
  rgb: [number, number, number];
  primaryBg: string;
  primaryHoverBg: string;
  primaryFg: string;
  primaryShadow: string;
  secondaryBgLight: string;
  secondaryHoverBgLight: string;
  secondaryTextLight: string;
  secondaryBgDark: string;
  secondaryHoverBgDark: string;
  secondaryTextDark: string;
  secondaryBorder: string;
  headerBorder: string;
  headerBorderScrolled: string;
  headerGlow: string;
}

type RGB = [number, number, number];

const paletteCache = new Map<string, BannerAccentPalette | null>();
const inFlightCache = new Map<string, Promise<BannerAccentPalette | null>>();

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex([r, g, b]: RGB): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => clampByte(v).toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixRgb(a: RGB, b: RGB, amountB: number): RGB {
  const t = Math.max(0, Math.min(1, amountB));
  return [
    clampByte(a[0] * (1 - t) + b[0] * t),
    clampByte(a[1] * (1 - t) + b[1] * t),
    clampByte(a[2] * (1 - t) + b[2] * t),
  ];
}

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function relativeLuminance([r, g, b]: RGB): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function ensureContrastText(base: RGB, bg: RGB, target: RGB, minRatio: number): RGB {
  let candidate = base;
  for (let i = 0; i <= 10; i++) {
    candidate = mixRgb(base, target, i / 10);
    if (contrastRatio(candidate, bg) >= minRatio) {
      return candidate;
    }
  }
  return target;
}

function buildPaletteFromRgb(dominant: RGB): BannerAccentPalette {
  const [r, g, b] = dominant.map(clampByte) as RGB;
  const white: RGB = [255, 255, 255];
  const nearBlack: RGB = [10, 10, 12];
  const darkSurface: RGB = [17, 17, 20];

  const primaryFgRgb = contrastRatio(dominant, white) >= contrastRatio(dominant, nearBlack) ? white : nearBlack;
  const isLightPrimary = relativeLuminance(dominant) > 0.45;
  const primaryHoverRgb = isLightPrimary
    ? mixRgb(dominant, nearBlack, 0.14)
    : mixRgb(dominant, white, 0.14);

  // Secondary button ("Kontak"): soft tinted fill + crisp border in the banner's dominant color
  const secBgLightRgb = mixRgb(dominant, white, 0.84);
  const secHoverBgLightRgb = mixRgb(dominant, white, 0.74);
  const secTextLightRgb = ensureContrastText(dominant, secBgLightRgb, nearBlack, 4.8);

  const secBgDarkRgb = mixRgb(dominant, darkSurface, 0.74);
  const secHoverBgDarkRgb = mixRgb(dominant, darkSurface, 0.62);
  const secTextDarkRgb = ensureContrastText(dominant, secBgDarkRgb, white, 4.8);

  return {
    hex: rgbToHex([r, g, b]),
    rgb: [r, g, b],
    primaryBg: `rgb(${r}, ${g}, ${b})`,
    primaryHoverBg: `rgb(${primaryHoverRgb[0]}, ${primaryHoverRgb[1]}, ${primaryHoverRgb[2]})`,
    primaryFg: rgbToHex(primaryFgRgb),
    primaryShadow: `0 6px 20px -4px rgba(${r}, ${g}, ${b}, 0.42)`,
    secondaryBgLight: `rgba(${secBgLightRgb[0]}, ${secBgLightRgb[1]}, ${secBgLightRgb[2]}, 0.94)`,
    secondaryHoverBgLight: `rgba(${secHoverBgLightRgb[0]}, ${secHoverBgLightRgb[1]}, ${secHoverBgLightRgb[2]}, 0.98)`,
    secondaryTextLight: rgbToHex(secTextLightRgb),
    secondaryBgDark: `rgba(${secBgDarkRgb[0]}, ${secBgDarkRgb[1]}, ${secBgDarkRgb[2]}, 0.9)`,
    secondaryHoverBgDark: `rgba(${secHoverBgDarkRgb[0]}, ${secHoverBgDarkRgb[1]}, ${secHoverBgDarkRgb[2]}, 0.96)`,
    secondaryTextDark: rgbToHex(secTextDarkRgb),
    secondaryBorder: `rgba(${r}, ${g}, ${b}, 0.72)`,
    headerBorder: `rgba(${r}, ${g}, ${b}, 0.68)`,
    headerBorderScrolled: `rgba(${r}, ${g}, ${b}, 0.42)`,
    headerGlow: `0 4px 20px -8px rgba(${r}, ${g}, ${b}, 0.35)`,
  };
}

function pickDominantRgbFromPixels(data: Uint8ClampedArray): RGB | null {
  interface Bucket {
    weight: number;
    freq: number;
    rSum: number;
    gSum: number;
    bSum: number;
  }

  const vibrantBuckets = new Map<number, Bucket>();
  const allBuckets = new Map<number, Bucket>();
  const step = 24;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 180) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const qr = Math.min(255, Math.round(r / step) * step);
    const qg = Math.min(255, Math.round(g / step) * step);
    const qb = Math.min(255, Math.round(b / step) * step);
    const key = (qr << 16) | (qg << 8) | qb;

    const [, s, l] = rgbToHsl([r, g, b]);

    // Track all pixels as fallback for monochrome banners
    const existingAll = allBuckets.get(key);
    if (existingAll) {
      existingAll.freq += 1;
      existingAll.weight += 1;
      existingAll.rSum += r;
      existingAll.gSum += g;
      existingAll.bSum += b;
    } else {
      allBuckets.set(key, { weight: 1, freq: 1, rSum: r, gSum: g, bSum: b });
    }

    // Prioritize visible, saturated colors over pure white/black backgrounds
    const isNearExtreme = l < 0.08 || l > 0.94;
    if (isNearExtreme || s < 0.14) continue;

    // Weight balances true frequency with visual prominence (saturation & mid-luminance)
    const lumScore = 1 - Math.abs(l - 0.5) * 1.1;
    const prominenceWeight = 0.6 + s * 2.4 + Math.max(0.15, lumScore);

    const existing = vibrantBuckets.get(key);
    if (existing) {
      existing.freq += 1;
      existing.weight += prominenceWeight;
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
    } else {
      vibrantBuckets.set(key, { weight: prominenceWeight, freq: 1, rSum: r, gSum: g, bSum: b });
    }
  }

  const pickBest = (map: Map<number, Bucket>): RGB | null => {
    let best: Bucket | null = null;
    for (const bucket of map.values()) {
      if (!best || bucket.weight > best.weight) {
        best = bucket;
      }
    }
    if (!best || best.freq === 0) return null;
    return [
      clampByte(best.rSum / best.freq),
      clampByte(best.gSum / best.freq),
      clampByte(best.bSum / best.freq),
    ];
  };

  return pickBest(vibrantBuckets) || pickBest(allBuckets);
}

export function extractBannerAccentPalette(imageUrl: string): Promise<BannerAccentPalette | null> {
  const url = (imageUrl || '').trim();
  if (!url || typeof window === 'undefined') {
    return Promise.resolve(null);
  }

  if (paletteCache.has(url)) {
    return Promise.resolve(paletteCache.get(url) ?? null);
  }

  const existing = inFlightCache.get(url);
  if (existing) return existing;

  const promise = new Promise<BannerAccentPalette | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    img.onload = () => {
      try {
        const w = 64;
        const h = 36;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          paletteCache.set(url, null);
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const pixels = ctx.getImageData(0, 0, w, h).data;
        const dominantRgb = pickDominantRgbFromPixels(pixels);
        const palette = dominantRgb ? buildPaletteFromRgb(dominantRgb) : null;
        paletteCache.set(url, palette);
        resolve(palette);
      } catch {
        // Cross-origin taint or canvas error: fallback silently to default theme colors
        paletteCache.set(url, null);
        resolve(null);
      }
    };

    img.onerror = () => {
      paletteCache.set(url, null);
      resolve(null);
    };

    img.src = url;
  }).finally(() => {
    inFlightCache.delete(url);
  });

  inFlightCache.set(url, promise);
  return promise;
}

export function useBannerAccent(bannerUrl: string): BannerAccentPalette | null {
  const trimmed = (bannerUrl || '').trim();
  const [palette, setPalette] = useState<BannerAccentPalette | null>(() => {
    if (!trimmed) return null;
    return paletteCache.has(trimmed) ? paletteCache.get(trimmed) ?? null : null;
  });

  useEffect(() => {
    if (!trimmed) {
      setPalette(null);
      return;
    }

    if (paletteCache.has(trimmed)) {
      setPalette(paletteCache.get(trimmed) ?? null);
      return;
    }

    let cancelled = false;
    extractBannerAccentPalette(trimmed).then((result) => {
      if (!cancelled) setPalette(result);
    });

    return () => {
      cancelled = true;
    };
  }, [trimmed]);

  return palette;
}
