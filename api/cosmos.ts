import type { ServerResponse } from 'http';
import { searchCosmosReferences } from './_lib/cosmosService.js';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  sendJson,
} from './_lib/httpHelpers.js';

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method tidak diizinkan untuk layanan Cosmos.' });
    return;
  }

  try {
    const q = getQueryParam(req, 'q') || '';
    const hex = getQueryParam(req, 'hex') || '';
    const colorFamily = getQueryParam(req, 'colorFamily') || getQueryParam(req, 'color') || 'All';
    const character = getQueryParam(req, 'character') || 'All';

    const result = searchCosmosReferences({ q, hex, colorFamily, character });
    sendJson(res, 200, result, 'public, s-maxage=1800, stale-while-revalidate=3600');
  } catch (err: any) {
    logSafeApiError('API COSMOS ERROR', err);
    sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Gagal memuat referensi desain Cosmos.',
    });
  }
}
