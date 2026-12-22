import type { ServerResponse } from 'http';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  extractSocialMedia,
  isAllowedExtractHost,
  parseAndValidatePublicUrl,
} from './_lib/socialPreviewService.js';

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { ok: false, media: [], error: 'Method tidak diizinkan. Gunakan GET.' }, 'no-store');
    return;
  }

  try {
    const rawTargetUrl = getQueryParam(req, 'url');
    if (!rawTargetUrl || !rawTargetUrl.trim()) {
      sendJson(
        res,
        400,
        { ok: false, media: [], error: 'Parameter query "url" wajib diisi.' },
        'no-store'
      );
      return;
    }

    const parsed = parseAndValidatePublicUrl(rawTargetUrl.trim());
    if (!parsed) {
      sendJson(
        res,
        400,
        { ok: false, media: [], error: 'Format URL tidak valid. Gunakan link diawali https:// atau http://.' },
        'no-store'
      );
      return;
    }

    if (!isAllowedExtractHost(parsed.hostname)) {
      sendJson(
        res,
        400,
        {
          ok: false,
          media: [],
          error:
            'Domain tidak didukung. Hanya link dari instagram.com, threads.net, threads.com, x.com, atau twitter.com yang diterima.',
        },
        'no-store'
      );
      return;
    }

    const result = await extractSocialMedia(parsed.toString());
    sendJson(
      res,
      result.ok ? 200 : 422,
      result,
      'private, no-store, max-age=0'
    );
  } catch (err) {
    logSafeApiError('API EXTRACT ERROR', err);
    sendJson(
      res,
      500,
      {
        ok: false,
        media: [],
        error: 'Gagal mengambil media dari tautan tersebut. Coba lagi atau unggah gambar secara manual.',
      },
      'no-store'
    );
  }
}
