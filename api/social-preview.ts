import type { ServerResponse } from 'http';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  fetchProxiedSocialImage,
  isAllowedProxyHost,
  parseAndValidatePublicUrl,
  resolveSocialPostPreview,
} from './_lib/socialPreviewService.js';

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method tidak diizinkan. Gunakan GET.' }, 'no-store');
    return;
  }

  try {
    const proxyUrl = getQueryParam(req, 'proxy');
    if (proxyUrl) {
      const parsed = parseAndValidatePublicUrl(proxyUrl);
      if (!parsed || !isAllowedProxyHost(parsed.hostname)) {
        sendJson(
          res,
          403,
          { ok: false, error: 'Domain gambar tidak diizinkan oleh proxy.' },
          'no-store'
        );
        return;
      }

      const proxied = await fetchProxiedSocialImage(parsed.toString());
      if (!proxied) {
        sendJson(
          res,
          404,
          { ok: false, error: 'Gambar tidak dapat dimuat dari sumber.' },
          'no-store'
        );
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', proxied.contentType);
      res.setHeader('Content-Length', String(proxied.buffer.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Cache-Control', 'private, max-age=3600');
      if (method === 'HEAD') {
        res.end();
        return;
      }
      res.end(proxied.buffer);
      return;
    }

    const rawTargetUrl = getQueryParam(req, 'url');
    if (!rawTargetUrl || !rawTargetUrl.trim()) {
      sendJson(
        res,
        400,
        { ok: false, error: 'Parameter query "url" wajib disertakan.' },
        'no-store'
      );
      return;
    }

    const result = await resolveSocialPostPreview(rawTargetUrl.trim());
    sendJson(res, 200, result, 'private, no-store, max-age=0');
  } catch (err) {
    logSafeApiError('API SOCIAL PREVIEW ERROR', err);
    sendJson(
      res,
      500,
      { ok: false, error: 'Gagal memproses pratinjau tautan.' },
      'no-store'
    );
  }
}
