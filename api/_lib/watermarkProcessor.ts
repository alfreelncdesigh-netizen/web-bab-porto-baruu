import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const WHITE_LOGO_REL = 'public/assets/aistudio/logo_text_putih_60d2d29e.png';
const BLACK_LOGO_REL = 'public/assets/aistudio/logo_text_hitam_b7dab56d.png';

interface WatermarkCacheEntry {
  buffer: Buffer;
  mimeType: string;
  size: number;
}

const GLOBAL_WM_KEY = '__alfreelncWatermarkCache_v1';
const MAX_WM_CACHE_BYTES = 24 * 1024 * 1024;

function getWatermarkCache(): { map: Map<string, WatermarkCacheEntry>; totalBytes: number } {
  const g = globalThis as any;
  if (!g[GLOBAL_WM_KEY]) {
    g[GLOBAL_WM_KEY] = {
      map: new Map<string, WatermarkCacheEntry>(),
      totalBytes: 0,
    };
  }
  return g[GLOBAL_WM_KEY];
}

let cachedWhiteLogo: Buffer | null = null;
let cachedBlackLogo: Buffer | null = null;

function loadBrandLogoBuffers(): { white: Buffer | null; black: Buffer | null } {
  if (!cachedWhiteLogo) {
    const candidates = [
      path.resolve(process.cwd(), WHITE_LOGO_REL),
      path.resolve(process.cwd(), 'dist/assets/aistudio/logo_text_putih_60d2d29e.png'),
    ];
    for (const p of candidates) {
      try {
        if (fs.existsSync(p)) {
          cachedWhiteLogo = fs.readFileSync(p);
          break;
        }
      } catch {}
    }
  }
  if (!cachedBlackLogo) {
    const candidates = [
      path.resolve(process.cwd(), BLACK_LOGO_REL),
      path.resolve(process.cwd(), 'dist/assets/aistudio/logo_text_hitam_b7dab56d.png'),
    ];
    for (const p of candidates) {
      try {
        if (fs.existsSync(p)) {
          cachedBlackLogo = fs.readFileSync(p);
          break;
        }
      } catch {}
    }
  }
  return { white: cachedWhiteLogo, black: cachedBlackLogo };
}

function getCacheKey(sourceBuffer: Buffer, mimeType: string): string {
  const hash = crypto.createHash('sha1').update(sourceBuffer).digest('hex').slice(0, 24);
  return `${hash}:${mimeType}`;
}

async function scaleLogoWithOpacity(
  sharpFn: any,
  logoBuffer: Buffer,
  targetWidth: number,
  opacity: number
): Promise<{ raw: Buffer; width: number; height: number } | null> {
  const resized = await sharpFn(logoBuffer)
    .ensureAlpha()
    .resize({ width: Math.max(110, Math.round(targetWidth)), fit: 'inside', withoutEnlargement: false })
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (!resized?.data || !resized?.info?.width || !resized?.info?.height) {
    return null;
  }

  const out = Buffer.from(resized.data);
  const clampedOpacity = Math.max(0.05, Math.min(1, opacity));
  for (let i = 3; i < out.length; i += 4) {
    out[i] = Math.round(out[i] * clampedOpacity);
  }

  return {
    raw: out,
    width: resized.info.width,
    height: resized.info.height,
  };
}

/**
 * Menambahkan watermark logo ALFREELNC berukuran besar dengan opacity 20% ke buffer gambar
 * agar tangkapan layar maupun unduhan tidak resmi tetap membawa identitas pemilik karya.
 */
export async function applyLargeLogoWatermark(
  sourceBuffer: Buffer,
  mimeType: string
): Promise<{ buffer: Buffer; mimeType: string; watermarked: boolean }> {
  const lowerMime = (mimeType || '').toLowerCase();
  const isProcessableImage =
    lowerMime.startsWith('image/') &&
    !lowerMime.includes('svg') &&
    !lowerMime.includes('gif') &&
    !lowerMime.includes('ico');

  if (!isProcessableImage || sourceBuffer.length === 0) {
    return { buffer: sourceBuffer, mimeType, watermarked: false };
  }

  const cache = getWatermarkCache();
  const cacheKey = getCacheKey(sourceBuffer, lowerMime);
  const hit = cache.map.get(cacheKey);
  if (hit) {
    return { buffer: hit.buffer, mimeType: hit.mimeType, watermarked: true };
  }

  const { white, black } = loadBrandLogoBuffers();
  if (!white && !black) {
    return { buffer: sourceBuffer, mimeType, watermarked: false };
  }

  try {
    const sharpMod: any = await import('sharp');
    const sharpFn = sharpMod.default || sharpMod;

    const base = sharpFn(sourceBuffer).rotate();
    const metadata = await base.metadata();
    const imgW = metadata.width || 0;
    const imgH = metadata.height || 0;
    if (imgW < 80 || imgH < 80) {
      return { buffer: sourceBuffer, mimeType, watermarked: false };
    }

    // Ukur kecerahan rata-rata untuk memilih logo putih/hitam yang tetap terbaca jelas di opacity 20%
    let avgLuma = 128;
    try {
      const stats = await sharpFn(sourceBuffer).stats();
      const ch = stats?.channels || [];
      if (ch.length >= 3) {
        avgLuma = 0.299 * ch[0].mean + 0.587 * ch[1].mean + 0.114 * ch[2].mean;
      }
    } catch {}

    const primaryLogo = avgLuma > 168 ? black || white! : white || black!;
    const secondaryShadowLogo = avgLuma > 168 ? white : black;

    const mainLogoWidth = Math.min(Math.max(140, Math.round(imgW * 0.62)), Math.round(imgW * 0.84));
    const mainScaled = await scaleLogoWithOpacity(sharpFn, primaryLogo, mainLogoWidth, 0.20);
    if (!mainScaled) {
      return { buffer: sourceBuffer, mimeType, watermarked: false };
    }

    const composites: any[] = [];

    if (secondaryShadowLogo) {
      const shadowScaled = await scaleLogoWithOpacity(sharpFn, secondaryShadowLogo, mainLogoWidth, 0.12);
      if (shadowScaled) {
        const left = Math.max(0, Math.round((imgW - shadowScaled.width) / 2) + 2);
        const top = Math.max(0, Math.round((imgH - shadowScaled.height) / 2) + 2);
        if (left + shadowScaled.width <= imgW && top + shadowScaled.height <= imgH) {
          composites.push({
            input: shadowScaled.raw,
            raw: { width: shadowScaled.width, height: shadowScaled.height, channels: 4 },
            left,
            top,
            blend: 'over',
          });
        }
      }
    }

    composites.push({
      input: mainScaled.raw,
      raw: { width: mainScaled.width, height: mainScaled.height, channels: 4 },
      gravity: 'center',
      blend: 'over',
    });

    let pipeline = sharpFn(sourceBuffer).rotate().composite(composites);
    let outMime = lowerMime;

    if (lowerMime.includes('png')) {
      pipeline = pipeline.png({ compressionLevel: 8 });
      outMime = 'image/png';
    } else if (lowerMime.includes('jpeg') || lowerMime.includes('jpg')) {
      pipeline = pipeline.jpeg({ quality: 88, mozjpeg: true });
      outMime = 'image/jpeg';
    } else {
      pipeline = pipeline.webp({ quality: 86 });
      outMime = 'image/webp';
    }

    const outBuffer: Buffer = await pipeline.toBuffer();
    if (!outBuffer || outBuffer.length === 0) {
      return { buffer: sourceBuffer, mimeType, watermarked: false };
    }

    if (outBuffer.length <= 5 * 1024 * 1024) {
      while (cache.totalBytes + outBuffer.length > MAX_WM_CACHE_BYTES && cache.map.size > 0) {
        const firstKey = cache.map.keys().next().value;
        if (!firstKey) break;
        const old = cache.map.get(firstKey);
        cache.map.delete(firstKey);
        if (old) cache.totalBytes = Math.max(0, cache.totalBytes - old.size);
      }
      cache.map.set(cacheKey, {
        buffer: outBuffer,
        mimeType: outMime,
        size: outBuffer.length,
      });
      cache.totalBytes += outBuffer.length;
    }

    return { buffer: outBuffer, mimeType: outMime, watermarked: true };
  } catch {
    return { buffer: sourceBuffer, mimeType, watermarked: false };
  }
}
