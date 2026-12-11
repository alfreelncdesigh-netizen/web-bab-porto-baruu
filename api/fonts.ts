import type { ServerResponse } from 'http';
import {
  createZipBuffer,
  getGoogleFontFiles,
  searchGoogleFonts,
} from './_lib/googleFontsService.js';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  sendJson,
} from './_lib/httpHelpers.js';

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method tidak diizinkan untuk layanan Google Fonts.' });
    return;
  }

  try {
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
      const arrBuf = await fontRes.arrayBuffer();
      const buffer = Buffer.from(arrBuf);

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

      // Download up to 16 files in parallel to stay fast and memory-safe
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
    const limit = Number(getQueryParam(req, 'limit') || 24);
    const offset = Number(getQueryParam(req, 'offset') || 0);

    const result = await searchGoogleFonts({ q, category, sort, subset, limit, offset });
    sendJson(res, 200, result, 'public, s-maxage=1800, stale-while-revalidate=3600');
  } catch (err: any) {
    logSafeApiError('API GOOGLE FONTS ERROR', err);
    sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Gagal memuat katalog Google Fonts.',
    });
  }
}
