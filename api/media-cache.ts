import fs from 'fs';
import path from 'path';
import type { ServerResponse } from 'http';
import {
  type ApiRequest,
  getQueryParam,
  isAdminAuthorized,
  logSafeApiError,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  applyHotlinkProtectionHeaders,
  evaluateHotlinkRequest,
} from './_lib/hotlinkGuard.js';
import {
  getDecryptedPrivateGalleryItemById,
  validateAndNormalizeGalleryUrl,
} from './_lib/privateGalleryService.js';
import {
  isAllowedMediaProxyUrl,
  normalizeCanonicalMediaUrl,
  readMediaByDocIdFromFirestore,
  resolveAndCacheMedia,
} from './_lib/serverCache.js';
import { applyLargeLogoWatermark } from './_lib/watermarkProcessor.js';

function isPrivateHostHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  );
}

async function fetchPrivateGalleryMedia(
  targetUrl: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (targetUrl.startsWith('/uploads/') || targetUrl.startsWith('/images/')) {
    const publicDir = path.resolve(process.cwd(), 'public');
    const candidate = path.resolve(publicDir, targetUrl.replace(/^\/+/, ''));
    if (candidate.startsWith(publicDir) && fs.existsSync(candidate)) {
      const buf = fs.readFileSync(candidate);
      const ext = path.extname(candidate).toLowerCase();
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.svg'
          ? 'image/svg+xml'
          : ext === '.pdf'
          ? 'application/pdf'
          : 'image/webp';
      return { buffer: buf, mimeType: mime };
    }
    const cached = await resolveAndCacheMedia(targetUrl);
    return cached ? { buffer: cached.buffer, mimeType: cached.mimeType } : null;
  }

  const res = await fetch(targetUrl, {
    method: 'GET',
    headers: { Accept: 'image/*,application/pdf,*/*' },
    signal: AbortSignal.timeout(9000),
  });

  if (!res.ok) return null;

  if (res.url) {
    try {
      const finalParsed = new URL(res.url);
      if (
        (finalParsed.protocol !== 'https:' && finalParsed.protocol !== 'http:') ||
        isPrivateHostHostname(finalParsed.hostname)
      ) {
        return null;
      }
    } catch {
      return null;
    }
  }

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/json')) {
    return null;
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0 || buf.length > 15 * 1024 * 1024) return null;

  const mimeType =
    ct && (ct.startsWith('image/') || ct.includes('pdf'))
      ? ct.split(';')[0].trim()
      : 'image/jpeg';

  return { buffer: buf, mimeType };
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const hotlink = evaluateHotlinkRequest(req);

  if (method === 'OPTIONS') {
    if (!hotlink.allowed) {
      res.statusCode = 403;
      res.end();
      return;
    }
    res.statusCode = 204;
    applyHotlinkProtectionHeaders(res, hotlink.corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Token, Authorization, X-Gallery-Token');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end();
    return;
  }

  if (!hotlink.allowed) {
    sendJson(
      res,
      403,
      {
        error: hotlink.reason || 'Hotlink tidak diizinkan: Gambar ini hanya dapat ditampilkan di situs resmi.',
        code: 'HOTLINK_BLOCKED',
      },
      'no-store'
    );
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method tidak diizinkan. Gunakan GET.' }, 'no-store');
    return;
  }

  try {
    const privateId = getQueryParam(req, 'privateId');
    if (privateId) {
      const headerToken = Array.isArray(req.headers['x-gallery-token'])
        ? req.headers['x-gallery-token'][0]
        : req.headers['x-gallery-token'];
      const galleryToken = headerToken || getQueryParam(req, 'privateToken');
      const adminOk = isAdminAuthorized(req);
      const decrypted = await getDecryptedPrivateGalleryItemById(privateId, galleryToken, adminOk);

      if (!decrypted) {
        sendJson(
          res,
          401,
          { error: 'Password Galeri Privat diperlukan untuk membuka atau mengunduh item ini.' },
          'no-store'
        );
        return;
      }

      const urlCheck = validateAndNormalizeGalleryUrl(decrypted.url, decrypted.item.itemType);
      if (!urlCheck.valid || !urlCheck.normalizedUrl) {
        sendJson(res, 400, { error: 'URL item Galeri Privat tidak valid.' }, 'no-store');
        return;
      }

      const fetched = await fetchPrivateGalleryMedia(urlCheck.normalizedUrl);
      if (!fetched) {
        sendJson(res, 404, { error: 'Media Galeri Privat gagal dimuat.' }, 'no-store');
        return;
      }

      const wantDownload = getQueryParam(req, 'download') === '1';
      res.statusCode = 200;
      applyHotlinkProtectionHeaders(res, hotlink.corsOrigin);
      res.setHeader('Content-Type', fetched.mimeType);
      res.setHeader('Content-Length', String(fetched.buffer.length));
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (wantDownload) {
        const safeName = (decrypted.item.title || 'galeri-privat')
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/gi, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60) || 'galeri-privat';
        const ext = fetched.mimeType.includes('png')
          ? 'png'
          : fetched.mimeType.includes('webp')
          ? 'webp'
          : fetched.mimeType.includes('pdf')
          ? 'pdf'
          : 'jpg';
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}.${ext}"`);
      }
      if (method === 'HEAD') {
        res.end();
        return;
      }
      res.end(fetched.buffer);
      return;
    }

    const rawUrl = getQueryParam(req, 'url');
    const docId = getQueryParam(req, 'id');

    let resolved: { buffer: Buffer; mimeType: string; source: string } | null = null;

    if (rawUrl) {
      const normalized = normalizeCanonicalMediaUrl(rawUrl);
      if (!isAllowedMediaProxyUrl(normalized)) {
        sendJson(
          res,
          400,
          { error: 'URL media tidak diizinkan oleh kebijakan keamanan server cache.' },
          'no-store'
        );
        return;
      }
      resolved = await resolveAndCacheMedia(normalized);
    } else if (docId) {
      resolved = await readMediaByDocIdFromFirestore(docId);
    } else {
      sendJson(
        res,
        400,
        { error: 'Parameter query "url" atau "id" wajib disertakan.' },
        'no-store'
      );
      return;
    }

    if (!resolved || !resolved.buffer || resolved.buffer.length === 0) {
      sendJson(
        res,
        404,
        { error: 'Gambar tidak ditemukan pada origin maupun server cache.' },
        'no-store'
      );
      return;
    }

    const adminAuthorized = isAdminAuthorized(req);
    const wantRaw = getQueryParam(req, 'raw') === '1' && adminAuthorized;
    const wantWatermark = !wantRaw && getQueryParam(req, 'wm') === '1';

    let finalBuffer = resolved.buffer;
    let finalMime = resolved.mimeType || 'image/webp';
    let watermarked = false;

    if (wantWatermark) {
      const wmResult = await applyLargeLogoWatermark(finalBuffer, finalMime);
      finalBuffer = wmResult.buffer;
      finalMime = wmResult.mimeType;
      watermarked = wmResult.watermarked;
    }

    res.statusCode = 200;
    applyHotlinkProtectionHeaders(res, hotlink.corsOrigin);
    res.setHeader('Content-Type', finalMime);
    res.setHeader('Content-Length', String(finalBuffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Server-Cache', resolved.source);
    if (watermarked) {
      res.setHeader('X-Artwork-Watermark', 'alfreelnc-20');
    }

    const cachePolicy = wantRaw
      ? 'private, no-store, max-age=0'
      : 'public, max-age=31536000, s-maxage=31536000, stale-while-revalidate=2592000';
    res.setHeader('Cache-Control', cachePolicy);
    if (!wantRaw) {
      res.setHeader(
        'CDN-Cache-Control',
        'public, max-age=31536000, stale-while-revalidate=2592000'
      );
      res.setHeader(
        'Vercel-CDN-Cache-Control',
        'public, max-age=31536000, stale-while-revalidate=2592000'
      );
    }

    if (method === 'HEAD') {
      res.end();
      return;
    }
    res.end(finalBuffer);
  } catch (err: any) {
    logSafeApiError('API MEDIA CACHE ERROR', err);
    sendJson(
      res,
      500,
      { error: err?.message || 'Gagal membaca media dari server cache.' },
      'no-store'
    );
  }
}
