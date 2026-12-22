import { Readable } from 'node:stream';
import type { ServerResponse } from 'http';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  isAllowedProxyHost,
  openProxiedSocialMediaStream,
  parseAndValidatePublicUrl,
} from './_lib/socialPreviewService.js';

function sanitizeDownloadFilename(rawName: string | undefined, contentType: string): string {
  const fallbackExt =
    contentType.includes('webm')
      ? 'webm'
      : contentType.includes('quicktime')
      ? 'mov'
      : contentType.startsWith('video/')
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

  if (!cleaned) return `secret-lock-media.${fallbackExt}`;
  if (/\.(mp4|webm|mov|m4v|jpg|jpeg|png|webp|gif)$/i.test(cleaned)) return cleaned;
  return `${cleaned}.${fallbackExt}`;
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
    if (!parsed || !isAllowedProxyHost(parsed.hostname)) {
      sendJson(
        res,
        403,
        { ok: false, error: 'Domain media tidak diizinkan oleh proxy.' },
        'no-store'
      );
      return;
    }

    const rangeHeader =
      typeof req.headers?.range === 'string' ? req.headers.range : undefined;
    const isDownload = getQueryParam(req, 'download') === '1';
    const rawFilename = getQueryParam(req, 'filename') || undefined;

    const streamed = await openProxiedSocialMediaStream(
      parsed.toString(),
      isDownload ? undefined : rangeHeader,
      upstreamAbort.signal
    );

    if (!streamed) {
      if (!res.headersSent && !res.writableEnded) {
        sendJson(
          res,
          404,
          { ok: false, error: 'Media tidak dapat dimuat dari sumber.' },
          'no-store'
        );
      }
      return;
    }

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

    // Stream directly from upstream CDN to client so long videos load and seek smoothly with minimal RAM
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
    logSafeApiError('API IMG PROXY ERROR', err);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: 'Gagal memuat media.' }, 'no-store');
    } else {
      res.destroy();
    }
  } finally {
    // Keep 'close' listener active while stream pipes; detach only when finished
    res.once('finish', () => {
      res.off('close', abortUpstream);
    });
  }
}
