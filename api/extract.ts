import { Readable } from 'node:stream';
import type { ServerResponse } from 'http';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  readJsonBody,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  readPublicVideosFromBackend,
  savePublicVideosToBackend,
} from './_lib/publicVideoStore.js';
import {
  checkEmbeddableUrl,
  extractSocialMedia,
  fetchProxiedSocialImage,
  isAllowedExtractHost,
  isAllowedProxyHost,
  openProxiedSocialMediaStream,
  parseAndValidatePublicUrl,
  resolveSocialPostPreview,
} from './_lib/socialPreviewService.js';

const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024; // 2 MB max for HLS .m3u8 manifest

function sanitizeDownloadFilename(
  rawName: string | undefined,
  contentType: string,
  kind: 'media' | 'video'
): string {
  const fallbackExt =
    contentType.includes('webm')
      ? 'webm'
      : contentType.includes('quicktime')
      ? 'mov'
      : contentType.startsWith('video/') || kind === 'video'
      ? 'mp4'
      : contentType.includes('png')
      ? 'png'
      : contentType.includes('webp')
      ? 'webp'
      : contentType.includes('gif')
      ? 'gif'
      : 'jpg';

  const cleaned = String(rawName || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  if (!cleaned) return `secret-lock-${kind}.${fallbackExt}`;
  if (/\.(mp4|webm|mov|m4v|jpg|jpeg|png|webp|gif)$/i.test(cleaned)) return cleaned;
  return `${cleaned}.${fallbackExt}`;
}

function setHlsCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
}

function rewriteHlsPlaylist(manifest: string, baseUrl: string, targetRoute: '/api/video' | '/api/hls'): string {
  const toProxy = (uri: string): string => {
    const trimmed = uri.trim();
    if (!trimmed) return trimmed;
    try {
      const abs = new URL(trimmed, baseUrl).toString();
      const validated = parseAndValidatePublicUrl(abs);
      if (!validated) return trimmed;
      return `${targetRoute}?url=${encodeURIComponent(validated.toString())}`;
    } catch {
      return trimmed;
    }
  };

  return manifest
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_m, uri) => `URI="${toProxy(uri)}"`);
      }
      return toProxy(trimmed);
    })
    .join('\n');
}

function detectMode(req: ApiRequest): 'extract' | 'preview' | 'img' | 'video' | 'hls' | 'public-videos' | 'check-embed' {
  const qMode = (getQueryParam(req, 'mode') || '').toLowerCase().trim();
  if (qMode === 'preview' || qMode === 'social-preview') return 'preview';
  if (qMode === 'img' || qMode === 'image') return 'img';
  if (qMode === 'video') return 'video';
  if (qMode === 'hls') return 'hls';
  if (qMode === 'public-videos') return 'public-videos';
  if (qMode === 'check-embed') return 'check-embed';

  const pathname = (req.url || '').split('?')[0].toLowerCase();
  if (pathname.endsWith('/api/social-preview')) return 'preview';
  if (pathname.endsWith('/api/img')) return 'img';
  if (pathname.endsWith('/api/video')) return 'video';
  if (pathname.endsWith('/api/hls')) return 'hls';
  if (pathname.endsWith('/api/public-videos')) return 'public-videos';
  if (pathname.endsWith('/api/check-embed')) return 'check-embed';
  return 'extract';
}

async function handleCheckEmbed(req: ApiRequest, res: ServerResponse): Promise<void> {
  const rawTargetUrl = (getQueryParam(req, 'url') || '').trim();
  if (!rawTargetUrl) {
    sendJson(res, 400, { ok: false, embeddable: false, error: 'Parameter query "url" wajib disertakan.' }, 'no-store');
    return;
  }

  if (!/^https:\/\//i.test(rawTargetUrl)) {
    sendJson(
      res,
      400,
      { ok: false, embeddable: false, error: 'Hanya tautan HTTPS yang valid yang diperbolehkan.' },
      'no-store'
    );
    return;
  }

  const parsed = parseAndValidatePublicUrl(rawTargetUrl);
  if (!parsed || parsed.protocol !== 'https:') {
    sendJson(
      res,
      400,
      { ok: false, embeddable: false, error: 'Format URL tidak valid atau domain tidak diperbolehkan.' },
      'no-store'
    );
    return;
  }

  const originHeader = typeof req.headers?.origin === 'string' ? req.headers.origin : undefined;
  const hostHeader = typeof req.headers?.host === 'string' ? req.headers.host : undefined;
  const requestOrigin = originHeader || (hostHeader ? `https://${hostHeader}` : undefined);

  const result = await checkEmbeddableUrl(parsed.toString(), requestOrigin);
  sendJson(res, result.ok ? 200 : 400, result, 'private, no-store, max-age=0');
}

async function handlePreview(req: ApiRequest, res: ServerResponse, method: string): Promise<void> {
  const proxyUrl = getQueryParam(req, 'proxy');
  if (proxyUrl) {
    const parsed = parseAndValidatePublicUrl(proxyUrl);
    if (!parsed || !isAllowedProxyHost(parsed.hostname)) {
      sendJson(res, 403, { ok: false, error: 'Domain gambar tidak diizinkan oleh proxy.' }, 'no-store');
      return;
    }

    const proxied = await fetchProxiedSocialImage(parsed.toString());
    if (!proxied) {
      sendJson(res, 404, { ok: false, error: 'Gambar tidak dapat dimuat dari sumber.' }, 'no-store');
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
    sendJson(res, 400, { ok: false, error: 'Parameter query "url" wajib disertakan.' }, 'no-store');
    return;
  }

  const result = await resolveSocialPostPreview(rawTargetUrl.trim());
  sendJson(res, 200, result, 'private, no-store, max-age=0');
}

async function handleImg(req: ApiRequest, res: ServerResponse, method: string): Promise<void> {
  const upstreamAbort = new AbortController();
  const abortUpstream = () => {
    if (!res.writableEnded && !upstreamAbort.signal.aborted) {
      upstreamAbort.abort();
    }
  };
  res.on('close', abortUpstream);

  try {
    const rawUrl = getQueryParam(req, 'url');
    if (!rawUrl || !rawUrl.trim()) {
      sendJson(res, 400, { ok: false, error: 'Parameter query "url" wajib diisi.' }, 'no-store');
      return;
    }

    const parsed = parseAndValidatePublicUrl(rawUrl.trim());
    if (!parsed || !isAllowedProxyHost(parsed.hostname)) {
      sendJson(res, 403, { ok: false, error: 'Domain media tidak diizinkan oleh proxy.' }, 'no-store');
      return;
    }

    const rangeHeader = typeof req.headers?.range === 'string' ? req.headers.range : undefined;
    const isDownload = getQueryParam(req, 'download') === '1';
    const rawFilename = getQueryParam(req, 'filename') || undefined;

    const streamed = await openProxiedSocialMediaStream(
      parsed.toString(),
      isDownload ? undefined : rangeHeader,
      upstreamAbort.signal
    );

    if (!streamed) {
      if (!res.headersSent && !res.writableEnded) {
        sendJson(res, 404, { ok: false, error: 'Media tidak dapat dimuat dari sumber.' }, 'no-store');
      }
      return;
    }

    res.statusCode = streamed.statusCode;
    res.setHeader('Content-Type', streamed.contentType);
    if (streamed.contentLength && streamed.contentLength > 0) {
      res.setHeader('Content-Length', String(streamed.contentLength));
    }
    if (streamed.contentRange) res.setHeader('Content-Range', streamed.contentRange);
    if (streamed.acceptRanges) res.setHeader('Accept-Ranges', streamed.acceptRanges);
    if (isDownload) {
      const safeName = sanitizeDownloadFilename(rawFilename, streamed.contentType, 'media');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, max-age=3600');

    if (method === 'HEAD') {
      try {
        await streamed.body.cancel();
      } catch {}
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(streamed.body as any);
    let streamedBytes = 0;
    nodeStream.on('data', (chunk: Buffer) => {
      streamedBytes += chunk.byteLength;
      if (streamedBytes > streamed.maxBytes) {
        nodeStream.destroy(new Error('media_size_limit_exceeded'));
        abortUpstream();
      }
    });
    nodeStream.on('error', () => {
      abortUpstream();
      if (!res.writableEnded) res.destroy();
    });
    res.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.pipe(res);
  } finally {
    res.once('finish', () => {
      res.off('close', abortUpstream);
    });
  }
}

async function handleVideoOrHls(
  req: ApiRequest,
  res: ServerResponse,
  method: string,
  mode: 'video' | 'hls'
): Promise<void> {
  if (mode === 'hls') {
    setHlsCorsHeaders(res);
  }

  const upstreamAbort = new AbortController();
  const abortUpstream = () => {
    if (!res.writableEnded && !upstreamAbort.signal.aborted) {
      upstreamAbort.abort();
    }
  };
  res.on('close', abortUpstream);

  try {
    const rawUrl = getQueryParam(req, 'url');
    if (!rawUrl || !rawUrl.trim()) {
      sendJson(res, 400, { ok: false, error: 'Parameter query "url" wajib diisi.' }, 'no-store');
      return;
    }

    const parsed = parseAndValidatePublicUrl(rawUrl.trim());
    if (!parsed) {
      sendJson(
        res,
        400,
        { ok: false, error: mode === 'hls' ? 'URL HLS tidak valid.' : 'URL video tidak valid.' },
        'no-store'
      );
      return;
    }

    const rangeHeader = typeof req.headers?.range === 'string' ? req.headers.range : undefined;
    const isDownload = mode === 'video' && getQueryParam(req, 'download') === '1';
    const rawFilename = getQueryParam(req, 'filename') || undefined;

    const streamed = await openProxiedSocialMediaStream(
      parsed.toString(),
      isDownload ? undefined : rangeHeader,
      upstreamAbort.signal,
      { allowAnyPublicVideoHost: true }
    );

    if (!streamed || !streamed.isSafeVideo) {
      if (streamed?.body) {
        try {
          await streamed.body.cancel();
        } catch {}
      }
      if (!res.headersSent && !res.writableEnded) {
        sendJson(
          res,
          404,
          {
            ok: false,
            error:
              mode === 'hls'
                ? 'Playlist atau segmen HLS tidak dapat diambil.'
                : 'Video tidak dapat diambil dari sumber.',
          },
          'no-store'
        );
      }
      return;
    }

    if (streamed.isHlsPlaylist) {
      if (method === 'HEAD') {
        try {
          await streamed.body.cancel();
        } catch {}
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.end();
        return;
      }

      const reader = streamed.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > MAX_PLAYLIST_BYTES) {
            try {
              await reader.cancel();
            } catch {}
            sendJson(res, 413, { ok: false, error: 'Playlist HLS terlalu besar.' }, 'no-store');
            return;
          }
          chunks.push(value);
        }
      }
      const rawManifest = Buffer.concat(chunks).toString('utf-8');
      const rewritten = rewriteHlsPlaylist(
        rawManifest,
        streamed.finalUrl,
        mode === 'hls' ? '/api/hls' : '/api/video'
      );
      const outBuf = Buffer.from(rewritten, 'utf-8');

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Content-Length', String(outBuf.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.end(outBuf);
      return;
    }

    res.statusCode = streamed.statusCode;
    res.setHeader('Content-Type', streamed.contentType);
    if (streamed.contentLength && streamed.contentLength > 0) {
      res.setHeader('Content-Length', String(streamed.contentLength));
    }
    if (streamed.contentRange) res.setHeader('Content-Range', streamed.contentRange);
    if (streamed.acceptRanges) res.setHeader('Accept-Ranges', streamed.acceptRanges);
    if (isDownload) {
      const safeName = sanitizeDownloadFilename(rawFilename, streamed.contentType, 'video');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, max-age=3600');

    if (method === 'HEAD') {
      try {
        await streamed.body.cancel();
      } catch {}
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(streamed.body as any);
    let streamedBytes = 0;
    nodeStream.on('data', (chunk: Buffer) => {
      streamedBytes += chunk.byteLength;
      if (streamedBytes > streamed.maxBytes) {
        nodeStream.destroy(new Error('video_size_limit_exceeded'));
        abortUpstream();
      }
    });
    nodeStream.on('error', () => {
      abortUpstream();
      if (!res.writableEnded) res.destroy();
    });
    res.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.pipe(res);
  } finally {
    res.once('finish', () => {
      res.off('close', abortUpstream);
    });
  }
}

async function handlePublicVideos(req: ApiRequest, res: ServerResponse, method: string): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  if (method === 'GET' || method === 'HEAD') {
    const stored = await readPublicVideosFromBackend();
    if (method === 'HEAD') {
      res.statusCode = 200;
      res.end();
      return;
    }
    sendJson(
      res,
      200,
      {
        ok: true,
        items: stored.items,
        updatedAt: stored.updatedAt,
        rev: stored.rev,
      },
      'no-store'
    );
    return;
  }

  if (method === 'PUT' || method === 'POST') {
    const body = await readJsonBody(req).catch(() => null);
    if (!body || typeof body !== 'object') {
      sendJson(res, 400, { ok: false, code: 'INVALID_BODY', error: 'Body JSON tidak valid.' }, 'no-store');
      return;
    }
    const saved = await savePublicVideosToBackend((body as any).items);
    if (saved.ok === false) {
      const fail = saved as Extract<typeof saved, { ok: false }>;
      sendJson(res, fail.statusCode, { ok: false, code: fail.code, error: fail.error }, 'no-store');
      return;
    }
    sendJson(
      res,
      200,
      {
        ok: true,
        updatedAt: saved.updatedAt,
        rev: saved.rev,
        persistedToCloud: saved.persistedToCloud,
        strippedInlineImages: saved.strippedInlineImages,
        count: saved.count,
      },
      'no-store'
    );
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method tidak diizinkan. Gunakan GET, PUT, atau POST.' }, 'no-store');
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const mode = detectMode(req);

  if (mode === 'hls' && method === 'OPTIONS') {
    setHlsCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (mode === 'public-videos') {
    try {
      await handlePublicVideos(req, res, method);
    } catch (err) {
      logSafeApiError('API PUBLIC-VIDEOS ERROR', err);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: 'Gagal memproses data menu Video di server.' }, 'no-store');
      }
    }
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { ok: false, media: [], error: 'Method tidak diizinkan. Gunakan GET.' }, 'no-store');
    return;
  }

  try {
    if (mode === 'check-embed') {
      await handleCheckEmbed(req, res);
      return;
    }
    if (mode === 'preview') {
      await handlePreview(req, res, method);
      return;
    }
    if (mode === 'img') {
      await handleImg(req, res, method);
      return;
    }
    if (mode === 'video' || mode === 'hls') {
      await handleVideoOrHls(req, res, method, mode);
      return;
    }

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
    sendJson(res, result.ok ? 200 : 422, result, 'private, no-store, max-age=0');
  } catch (err) {
    if (res.writableEnded) return;
    logSafeApiError(`API EXTRACT (${mode.toUpperCase()}) ERROR`, err);
    if (!res.headersSent) {
      sendJson(
        res,
        500,
        {
          ok: false,
          ...(mode === 'extract' ? { media: [] } : {}),
          error: 'Gagal mengambil media dari tautan tersebut. Coba lagi atau unggah gambar secara manual.',
        },
        'no-store'
      );
    } else {
      res.destroy();
    }
  }
}
