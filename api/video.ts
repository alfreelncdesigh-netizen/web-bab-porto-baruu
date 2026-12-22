import { Readable } from 'node:stream';
import type { ServerResponse } from 'http';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  openProxiedSocialMediaStream,
  parseAndValidatePublicUrl,
} from './_lib/socialPreviewService.js';

const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024; // 2 MB max for HLS .m3u8 manifest

function sanitizeDownloadFilename(rawName: string | undefined, contentType: string): string {
  const fallbackExt = contentType.includes('webm')
    ? 'webm'
    : contentType.includes('quicktime')
    ? 'mov'
    : 'mp4';

  const cleaned = String(rawName || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  if (!cleaned) return `secret-lock-video.${fallbackExt}`;
  if (/\.(mp4|webm|mov|m4v)$/i.test(cleaned)) return cleaned;
  return `${cleaned}.${fallbackExt}`;
}

function rewriteHlsPlaylist(manifest: string, baseUrl: string): string {
  const toProxy = (uri: string): string => {
    const trimmed = uri.trim();
    if (!trimmed) return trimmed;
    try {
      const abs = new URL(trimmed, baseUrl).toString();
      const validated = parseAndValidatePublicUrl(abs);
      if (!validated) return trimmed;
      return `/api/video?url=${encodeURIComponent(validated.toString())}`;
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
        // Rewrite URI="..." attributes inside #EXT-X-MAP, #EXT-X-KEY, #EXT-X-MEDIA, etc.
        return line.replace(/URI="([^"]+)"/gi, (_m, uri) => `URI="${toProxy(uri)}"`);
      }
      return toProxy(trimmed);
    })
    .join('\n');
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method tidak diizinkan. Gunakan GET.' }, 'no-store');
    return;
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
      sendJson(res, 400, { ok: false, error: 'URL video tidak valid.' }, 'no-store');
      return;
    }

    const rangeHeader =
      typeof req.headers?.range === 'string' ? req.headers.range : undefined;
    const isDownload = getQueryParam(req, 'download') === '1';
    const rawFilename = getQueryParam(req, 'filename') || undefined;

    // Stream video/HLS directly from any validated public host (SSRF-protected DNS check on every hop)
    // without buffering file in memory and without short body timeouts.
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
          { ok: false, error: 'Video tidak dapat diambil dari sumber.' },
          'no-store'
        );
      }
      return;
    }

    // Special case: rewrite HLS .m3u8 manifest URLs to route segments/sub-playlists through /api/video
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
      const rewritten = rewriteHlsPlaylist(rawManifest, streamed.finalUrl);
      const outBuf = Buffer.from(rewritten, 'utf-8');

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Content-Length', String(outBuf.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.end(outBuf);
      return;
    }

    // Direct zero-buffer streaming pipe for MP4 / WebM / MOV / TS / M4S segments
    res.statusCode = streamed.statusCode;
    res.setHeader('Content-Type', streamed.contentType);
    if (streamed.contentLength && streamed.contentLength > 0) {
      res.setHeader('Content-Length', String(streamed.contentLength));
    }
    if (streamed.contentRange) {
      res.setHeader('Content-Range', streamed.contentRange);
    }
    if (streamed.acceptRanges) {
      res.setHeader('Accept-Ranges', streamed.acceptRanges);
    }
    if (isDownload) {
      const safeName = sanitizeDownloadFilename(rawFilename, streamed.contentType);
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
      if (!res.writableEnded) {
        res.destroy();
      }
    });

    res.on('close', () => {
      nodeStream.destroy();
    });

    nodeStream.pipe(res);
  } catch (err) {
    if (res.writableEnded) return;
    logSafeApiError('API VIDEO STREAM ERROR', err);
    if (!res.headersSent) {
      sendJson(
        res,
        500,
        { ok: false, error: 'Gagal mengalirkan video dari sumber.' },
        'no-store'
      );
    } else {
      res.destroy();
    }
  } finally {
    res.once('finish', () => {
      res.off('close', abortUpstream);
    });
  }
}
