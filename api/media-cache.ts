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
  isAllowedMediaProxyUrl,
  normalizeCanonicalMediaUrl,
  readMediaByDocIdFromFirestore,
  resolveAndCacheMedia,
} from './_lib/serverCache.js';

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
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Token, Authorization');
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

    const finalBuffer = resolved.buffer;
    const finalMime = resolved.mimeType || 'image/webp';

    res.statusCode = 200;
    applyHotlinkProtectionHeaders(res, hotlink.corsOrigin);
    res.setHeader('Content-Type', finalMime);
    res.setHeader('Content-Length', String(finalBuffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Server-Cache', resolved.source);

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
