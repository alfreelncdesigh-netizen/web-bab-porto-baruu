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

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
}

function rewriteHlsPlaylist(manifest: string, baseUrl: string): string {
  const toProxy = (uri: string): string => {
    const trimmed = uri.trim();
    if (!trimmed) return trimmed;
    try {
      const abs = new URL(trimmed, baseUrl).toString();
      const validated = parseAndValidatePublicUrl(abs);
      if (!validated) return trimmed;
      return `/api/hls?url=${encodeURIComponent(validated.toString())}`;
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
  setCorsHeaders(res);

  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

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
      sendJson(res, 400, { ok: false, error: 'URL HLS tidak valid.' }, 'no-store');
      return;
    }

    const rangeHeader =
      typeof req.headers?.range === 'string' ? req.headers.range : undefined;

    const streamed = await openProxiedSocialMediaStream(
      parsed.toString(),
      rangeHeader,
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
          { ok: false, error: 'Playlist atau segmen HLS tidak dapat diambil.' },
          'no-store'
        );
      }
      return;
    }

    // Rewrite .m3u8 master/variant playlists so all sub-playlists & segments (.ts/.m4s/.mp4) go through /api/hls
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

    // Stream .ts / .m4s / init .mp4 segments directly with Range header forwarding (zero RAM buffering)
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
        nodeStream.destroy(new Error('segment_size_limit_exceeded'));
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
    logSafeApiError('API HLS PROXY ERROR', err);
    if (!res.headersSent) {
      sendJson(
        res,
        500,
        { ok: false, error: 'Gagal mengalirkan playlist/segmen HLS.' },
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
