import type { ServerResponse } from 'http';
import {
  BLOB_PATHS,
  BlobStoreError,
  mutateJsonInBlob,
  readJsonFromBlob,
  sanitizeStoredMediaUrl,
} from './_lib/blobJsonStore.js';
import {
  type ApiRequest,
  getQueryParam,
  isAdminAuthorized,
  logSafeApiError,
  readJsonBody,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  createInitialQuickFilterSeed,
  type ItemsJsonData,
} from './_lib/seedDefaults.js';
import {
  getPantoneColorOfTheYearList,
  isPantoneLicensedApiActive,
  lookupPantoneLiveDetail,
  searchPantoneColors,
} from './_lib/pantoneService.js';
import { getPinterestOAuthUrl, searchPinterestPins } from './_lib/pinterestService.js';
import {
  createZipBuffer,
  getGoogleFontFiles,
  searchGoogleFonts,
} from './_lib/googleFontsService.js';
import { searchCosmosReferences } from './_lib/cosmosService.js';
import {
  AiServiceError,
  analyzeDesignImage,
  chatWithAdminAssistant,
  fetchImageAsBase64ForAdmin,
  recommendWorkMetadata,
} from './_lib/aiAssistantService.js';

function normalizeQuickFilterRecord(raw: any, existing?: any): any {
  const id = String(raw?.id ?? existing?.id ?? `qfa_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`).trim();
  const imagesRaw = Array.isArray(raw?.images)
    ? raw.images
    : Array.isArray(existing?.images)
    ? existing.images
    : [];
  const images = imagesRaw
    .map((u: any) => sanitizeStoredMediaUrl(u))
    .filter((u: string) => u.length > 0);

  return {
    ...(existing || {}),
    ...raw,
    id,
    question: String(raw?.question ?? existing?.question ?? '').trim(),
    answer: String(raw?.answer ?? existing?.answer ?? '').trim(),
    category: String(raw?.category ?? existing?.category ?? 'Tren Desain').trim() || 'Tren Desain',
    images,
    tags: Array.isArray(raw?.tags)
      ? raw.tags.map((t: any) => String(t).trim()).filter(Boolean)
      : Array.isArray(existing?.tags)
      ? existing.tags
      : [],
    order: typeof raw?.order === 'number' ? raw.order : existing?.order ?? 0,
    published: raw?.published !== undefined ? raw.published !== false : existing?.published !== false,
    createdAt: existing?.createdAt || raw?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const resource = getQueryParam(req, 'resource');

  try {
    if (resource === 'pantone') {
      if (method !== 'GET') {
        sendJson(res, 405, { error: 'Method tidak diizinkan untuk resource Pantone.' });
        return;
      }
      const mode = (getQueryParam(req, 'mode') || 'overview').toLowerCase();
      if (mode === 'lookup') {
        const slug = getQueryParam(req, 'code') || getQueryParam(req, 'slug') || '';
        if (!slug.trim()) {
          sendJson(res, 400, { error: 'Kode atau slug Pantone wajib diisi.' });
          return;
        }
        const detail = await lookupPantoneLiveDetail(slug);
        sendJson(res, 200, detail, 'public, s-maxage=1800, stale-while-revalidate=3600');
        return;
      }

      if (mode === 'finder') {
        const q = getQueryParam(req, 'q') || '';
        const family = getQueryParam(req, 'family') || 'All';
        const system = getQueryParam(req, 'system') || 'All';
        const hex = getQueryParam(req, 'hex') || '';
        const found = searchPantoneColors({ q, family, system, hex });
        sendJson(res, 200, found, 'public, s-maxage=1800, stale-while-revalidate=3600');
        return;
      }

      const [coty, finder] = await Promise.all([
        getPantoneColorOfTheYearList(),
        Promise.resolve(searchPantoneColors({})),
      ]);
      sendJson(
        res,
        200,
        {
          coty: coty.items,
          liveSyncedCount: coty.liveSyncedCount,
          licensedApiActive: isPantoneLicensedApiActive(),
          source: coty.source,
          finder,
        },
        'public, s-maxage=1800, stale-while-revalidate=3600'
      );
      return;
    }

    if (resource === 'pinterest') {
      if (method !== 'GET') {
        sendJson(res, 405, { error: 'Method tidak diizinkan untuk resource Pinterest.' });
        return;
      }
      const action = (getQueryParam(req, 'action') || '').toLowerCase();
      if (action === 'oauth-url') {
        const oauthUrl = getPinterestOAuthUrl();
        sendJson(
          res,
          200,
          {
            ok: Boolean(oauthUrl),
            oauthUrl,
            appIdConfigured: Boolean((process.env.PINTEREST_APP_ID || '').trim()),
            oauthConfigured: Boolean(
              (process.env.PINTEREST_APP_ID || '').trim() &&
                (process.env.PINTEREST_APP_SECRET || '').trim()
            ),
          },
          'no-store'
        );
        return;
      }

      const q = getQueryParam(req, 'q') || 'poster graphic design';
      const bookmark = getQueryParam(req, 'bookmark') || '';
      const result = await searchPinterestPins({ query: q, bookmark });
      sendJson(res, 200, result, 'public, s-maxage=300, stale-while-revalidate=600');
      return;
    }

    if (resource === 'cosmos') {
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method tidak diizinkan untuk layanan Cosmos.' });
        return;
      }
      const q = getQueryParam(req, 'q') || '';
      const hex = getQueryParam(req, 'hex') || '';
      const colorFamily = getQueryParam(req, 'colorFamily') || getQueryParam(req, 'color') || 'All';
      const character = getQueryParam(req, 'character') || 'All';
      const offset = Number(getQueryParam(req, 'offset') || 0);
      const limit = Number(getQueryParam(req, 'limit') || 24);
      const result = searchCosmosReferences({ q, hex, colorFamily, character, offset, limit });
      sendJson(res, 200, result, 'public, s-maxage=1800, stale-while-revalidate=3600');
      return;
    }

    if (resource === 'fonts') {
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method tidak diizinkan untuk layanan Google Fonts.' });
        return;
      }
      const mode = (getQueryParam(req, 'mode') || 'search').toLowerCase();

      if (mode === 'files') {
        const family = getQueryParam(req, 'family') || '';
        if (!family.trim()) {
          sendJson(res, 400, { error: 'Parameter family wajib diisi.' });
          return;
        }
        const manifest = await getGoogleFontFiles(family);
        sendJson(res, manifest.ok ? 200 : 404, manifest, 'public, s-maxage=3600, stale-while-revalidate=7200');
        return;
      }

      if (mode === 'download-file') {
        const targetUrl = getQueryParam(req, 'url') || '';
        const rawFilename = getQueryParam(req, 'filename') || 'font.ttf';
        let parsed: URL;
        try {
          parsed = new URL(targetUrl);
        } catch {
          sendJson(res, 400, { error: 'URL font tidak valid.' });
          return;
        }

        if (parsed.protocol !== 'https:' || parsed.hostname !== 'fonts.gstatic.com') {
          sendJson(res, 403, { error: 'Hanya unduhan resmi dari fonts.gstatic.com yang diizinkan.' });
          return;
        }

        const fontRes = await fetch(parsed.toString(), { signal: AbortSignal.timeout(10000) });
        if (!fontRes.ok) {
          sendJson(res, 502, { error: `Gagal mengunduh file font (${fontRes.status}).` });
          return;
        }

        const safeFilename = rawFilename.split('/').pop()?.replace(/[^a-zA-Z0-9._-]/g, '_') || 'font.ttf';
        const buffer = Buffer.from(await fontRes.arrayBuffer());

        res.statusCode = 200;
        res.setHeader('Content-Type', 'font/ttf');
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
        res.setHeader('Content-Length', String(buffer.length));
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.end(buffer);
        return;
      }

      if (mode === 'download-zip') {
        const family = getQueryParam(req, 'family') || '';
        if (!family.trim()) {
          sendJson(res, 400, { error: 'Parameter family wajib diisi.' });
          return;
        }

        const manifest = await getGoogleFontFiles(family);
        if (!manifest.ok || manifest.files.length === 0) {
          sendJson(res, 404, { error: manifest.error || 'Berkas font tidak ditemukan.' });
          return;
        }

        const selectedFiles = manifest.files.slice(0, 16);
        const downloadedEntries: Array<{ name: string; data: Buffer }> = [];

        if (manifest.licenseText) {
          downloadedEntries.push({
            name: 'OFL-LICENSE.txt',
            data: Buffer.from(manifest.licenseText, 'utf-8'),
          });
        }

        const fetchedResults = await Promise.all(
          selectedFiles.map(async (fileRef) => {
            try {
              const resp = await fetch(fileRef.url, { signal: AbortSignal.timeout(9000) });
              if (!resp.ok) return null;
              const buf = Buffer.from(await resp.arrayBuffer());
              if (buf.length === 0) return null;
              return { name: fileRef.filename, data: buf };
            } catch {
              return null;
            }
          })
        );

        for (const item of fetchedResults) {
          if (item) downloadedEntries.push(item);
        }

        if (downloadedEntries.length === 0) {
          sendJson(res, 502, { error: 'Gagal mengambil berkas font dari server Google Fonts.' });
          return;
        }

        const zipBuf = createZipBuffer(downloadedEntries);
        const safeZipName = manifest.zipName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'font-package.zip';

        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${safeZipName}"`);
        res.setHeader('Content-Length', String(zipBuf.length));
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.end(zipBuf);
        return;
      }

      const q = getQueryParam(req, 'q') || '';
      const category = getQueryParam(req, 'category') || 'All';
      const sort = getQueryParam(req, 'sort') || 'popularity';
      const subset = getQueryParam(req, 'subset') || 'All';
      const weight = getQueryParam(req, 'weight') || 'All';
      const style = getQueryParam(req, 'style') || 'All';
      const limit = Number(getQueryParam(req, 'limit') || 24);
      const offset = Number(getQueryParam(req, 'offset') || 0);

      const result = await searchGoogleFonts({ q, category, sort, subset, weight, style, limit, offset });
      sendJson(res, 200, result, 'public, s-maxage=1800, stale-while-revalidate=3600');
      return;
    }

    if (resource === 'ai-assistant') {
      if (method !== 'POST') {
        sendJson(res, 405, { error: 'Method tidak diizinkan untuk AI Assistant. Gunakan POST.' });
        return;
      }

      if (!isAdminAuthorized(req)) {
        sendJson(res, 401, {
          error: 'Akses ditolak: AI Assistant hanya tersedia untuk administrator yang terotorisasi.',
          code: 'UNAUTHORIZED',
        });
        return;
      }

      const body = await readJsonBody(req);
      const action = String(body?.action || 'analyze').toLowerCase().trim();

      if (action === 'analyze') {
        const result = await analyzeDesignImage({
          imageBase64: String(body?.imageBase64 || ''),
          mimeType: body?.mimeType ? String(body.mimeType) : undefined,
          context: body?.context,
          currentTitle: body?.currentTitle ? String(body.currentTitle) : undefined,
          fileName: body?.fileName ? String(body.fileName) : undefined,
          includeTitleSuggestion: Boolean(body?.includeTitleSuggestion),
        });
        sendJson(res, 200, { ok: true, result });
        return;
      }

      if (action === 'recommend-meta') {
        const result = await recommendWorkMetadata({
          target: body?.target,
          scope: body?.scope,
          images: Array.isArray(body?.images) ? body.images : [],
          currentTitle: body?.currentTitle ? String(body.currentTitle) : undefined,
          category: body?.category ? String(body.category) : undefined,
          role: body?.role ? String(body.role) : undefined,
          currentDescription: body?.currentDescription ? String(body.currentDescription) : undefined,
        });
        sendJson(res, 200, { ok: true, result });
        return;
      }

      if (action === 'chat') {
        const chatResult = await chatWithAdminAssistant({
          messages: Array.isArray(body?.messages) ? body.messages : [],
          activeSection: body?.activeSection,
          draftContext: body?.draftContext,
          lastAnalysis: body?.lastAnalysis,
          imageBase64: body?.imageBase64 ? String(body.imageBase64) : undefined,
          mimeType: body?.mimeType ? String(body.mimeType) : undefined,
        });
        sendJson(res, 200, { ok: true, ...chatResult });
        return;
      }

      if (action === 'fetch-image') {
        const fetched = await fetchImageAsBase64ForAdmin(String(body?.imageUrl || ''));
        sendJson(res, 200, { ok: true, ...fetched });
        return;
      }

      sendJson(res, 400, { error: `Action AI tidak dikenali: "${action}".` });
      return;
    }

    if (method === 'GET') {
      const { data } = await readJsonFromBlob<ItemsJsonData>(
        BLOB_PATHS.QUICK_FILTER,
        createInitialQuickFilterSeed
      );
      const items = Array.isArray(data?.items) ? data.items : [];
      sendJson(res, 200, {
        items,
        totalCount: items.length,
        updatedAt: data.updatedAt,
        version: data.version || 1,
      });
      return;
    }

    if (!isAdminAuthorized(req)) {
      sendJson(res, 401, {
        error: 'Akses ditolak: Operasi ini membutuhkan otorisasi administrator.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const body = await readJsonBody(req);

    if (method === 'POST' || method === 'PUT') {
      if (Array.isArray(body) || Array.isArray(body?.items)) {
        const list = Array.isArray(body) ? body : body.items;
        const { data } = await mutateJsonInBlob<ItemsJsonData>(
          BLOB_PATHS.QUICK_FILTER,
          (current) => ({
            items: list.map((item: any) => normalizeQuickFilterRecord(item)),
            updatedAt: new Date().toISOString(),
            version: (current.version || 1) + 1,
          }),
          createInitialQuickFilterSeed,
          3
        );
        sendJson(res, 200, { success: true, items: data.items, updatedAt: data.updatedAt });
        return;
      }

      const incoming = body?.item && typeof body.item === 'object' ? body.item : body;
      if (!incoming || typeof incoming !== 'object' || (!incoming.question && !incoming.id)) {
        sendJson(res, 400, { error: 'Data wawasan Quick Filter tidak valid.' });
        return;
      }

      let savedItem: any = null;
      const { data } = await mutateJsonInBlob<ItemsJsonData>(
        BLOB_PATHS.QUICK_FILTER,
        (current) => {
          const items = Array.isArray(current.items) ? [...current.items] : [];
          const targetId = String(
            incoming.id ?? `qfa_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
          ).trim();
          const idx = items.findIndex((q: any) => String(q?.id) === targetId);
          savedItem = normalizeQuickFilterRecord(
            { ...incoming, id: targetId },
            idx >= 0 ? items[idx] : undefined
          );
          if (idx >= 0) {
            items[idx] = savedItem;
          } else {
            items.push(savedItem);
          }
          return {
            items,
            updatedAt: new Date().toISOString(),
            version: (current.version || 1) + 1,
          };
        },
        createInitialQuickFilterSeed,
        3
      );

      sendJson(res, 200, {
        success: true,
        item: savedItem,
        items: data.items,
        updatedAt: data.updatedAt,
      });
      return;
    }

    if (method === 'DELETE') {
      const targetId = getQueryParam(req, 'id') || (body?.id !== undefined ? String(body.id) : undefined);
      if (!targetId) {
        sendJson(res, 400, { error: 'ID item wawasan wajib disertakan.' });
        return;
      }

      const { data } = await mutateJsonInBlob<ItemsJsonData>(
        BLOB_PATHS.QUICK_FILTER,
        (current) => ({
          items: (Array.isArray(current.items) ? current.items : []).filter(
            (q: any) => String(q?.id) !== String(targetId)
          ),
          updatedAt: new Date().toISOString(),
          version: (current.version || 1) + 1,
        }),
        createInitialQuickFilterSeed,
        3
      );

      sendJson(res, 200, {
        success: true,
        items: data.items,
        updatedAt: data.updatedAt,
      });
      return;
    }

    sendJson(res, 405, { error: 'Method tidak diizinkan.' });
  } catch (err: any) {
    const status =
      err instanceof AiServiceError
        ? err.statusCode
        : err instanceof BlobStoreError
        ? err.statusCode
        : 500;
    const code =
      err instanceof AiServiceError
        ? err.code
        : err instanceof BlobStoreError
        ? err.code
        : 'QUICK_FILTER_ERROR';
    logSafeApiError('API QUICK FILTER ERROR', err);
    sendJson(res, status, {
      error: err?.message || 'Gagal mengakses data Quick Filter.',
      code,
    });
  }
}
