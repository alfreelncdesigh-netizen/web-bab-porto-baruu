import crypto from 'crypto';
import path from 'path';

export const CLOUDINARY_ONLY_FOLDERS = new Set(['banners', 'hero', 'collaboration']);

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  uploadPreset: string;
  mode: 'signed' | 'unsigned' | 'none';
}

export class CloudinaryUploadError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'CLOUDINARY_UPLOAD_ERROR') {
    super(message);
    this.name = 'CloudinaryUploadError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function cleanEnv(value?: string): string {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getCloudinaryConfig(): CloudinaryConfig {
  const cloudName =
    cleanEnv(process.env.CLOUDINARY_CLOUD_NAME) ||
    cleanEnv(process.env.VITE_CLOUDINARY_CLOUD_NAME);
  const apiKey =
    cleanEnv(process.env.CLOUDINARY_API_KEY) ||
    cleanEnv(process.env.VITE_CLOUDINARY_API_KEY);
  const apiSecret =
    cleanEnv(process.env.CLOUDINARY_API_SECRET) ||
    cleanEnv(process.env.VITE_CLOUDINARY_API_SECRET);
  const uploadPreset =
    cleanEnv(process.env.CLOUDINARY_UPLOAD_PRESET) ||
    cleanEnv(process.env.VITE_CLOUDINARY_UPLOAD_PRESET);

  let mode: CloudinaryConfig['mode'] = 'none';
  if (cloudName && apiKey && apiSecret) {
    mode = 'signed';
  } else if (cloudName && uploadPreset) {
    mode = 'unsigned';
  }

  return { cloudName, apiKey, apiSecret, uploadPreset, mode };
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryConfig().mode !== 'none';
}

export function getCloudinaryConfigStatus(): {
  configured: boolean;
  mode: 'signed' | 'unsigned' | 'none';
  hasCloudName: boolean;
  hasApiKey: boolean;
  hasApiSecret: boolean;
  hasUploadPreset: boolean;
} {
  const cfg = getCloudinaryConfig();
  return {
    configured: cfg.mode !== 'none',
    mode: cfg.mode,
    hasCloudName: Boolean(cfg.cloudName),
    hasApiKey: Boolean(cfg.apiKey),
    hasApiSecret: Boolean(cfg.apiSecret),
    hasUploadPreset: Boolean(cfg.uploadPreset),
  };
}

export function isCloudinaryRequiredFolder(folder: string): boolean {
  return CLOUDINARY_ONLY_FOLDERS.has(String(folder || '').toLowerCase().trim());
}

export function isCloudinaryProviderRequested(
  folder: string,
  providerHint?: string | string[] | null
): boolean {
  if (isCloudinaryRequiredFolder(folder)) return true;
  const raw = Array.isArray(providerHint) ? providerHint[0] : providerHint;
  return String(raw || '').toLowerCase().trim() === 'cloudinary';
}

function buildSignedSignature(params: Record<string, string | number>, apiSecret: string): string {
  const sortedQuery = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sortedQuery}${apiSecret}`).digest('hex');
}

export interface UploadToCloudinaryResult {
  url: string;
  publicId: string;
  pathname: string;
  size: number;
  width?: number;
  height?: number;
  format?: string;
}

export async function uploadBufferToCloudinary(options: {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  folder: string;
  timeoutMs?: number;
}): Promise<UploadToCloudinaryResult> {
  const cfg = getCloudinaryConfig();
  if (cfg.mode === 'none') {
    throw new CloudinaryUploadError(
      'Cloudinary belum dikonfigurasi di server. Tambahkan CLOUDINARY_CLOUD_NAME beserta CLOUDINARY_API_KEY dan CLOUDINARY_API_SECRET (atau CLOUDINARY_UPLOAD_PRESET) di environment variables.',
      503,
      'CLOUDINARY_NOT_CONFIGURED'
    );
  }

  const safeFolder =
    String(options.folder || 'portfolio')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '') || 'portfolio';
  const cloudinaryFolder = `alfreelnc/${safeFolder}`;

  const rawBase =
    path
      .basename(options.filename || 'asset', path.extname(options.filename || ''))
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'asset';
  const publicId = `${Date.now()}-${rawBase}`;

  const dataUri = `data:${options.mimeType || 'image/webp'};base64,${options.buffer.toString('base64')}`;
  const form = new FormData();
  form.append('file', dataUri);
  form.append('folder', cloudinaryFolder);
  form.append('public_id', publicId);

  if (cfg.mode === 'signed') {
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = {
      folder: cloudinaryFolder,
      public_id: publicId,
      timestamp,
    };
    const signature = buildSignedSignature(paramsToSign, cfg.apiSecret);
    form.append('api_key', cfg.apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
  } else {
    form.append('upload_preset', cfg.uploadPreset);
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/upload`;
  const controller = new AbortController();
  const timeoutMs = Math.max(5000, Math.min(60000, options.timeoutMs ?? 25000));
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new CloudinaryUploadError(
        'Batas waktu upload ke Cloudinary terlampaui. Silakan coba lagi.',
        504,
        'CLOUDINARY_TIMEOUT'
      );
    }
    throw new CloudinaryUploadError(
      `Gagal terhubung ke Cloudinary: ${err?.message || 'Koneksi terputus.'}`,
      502,
      'CLOUDINARY_NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }

  const payload = (await response.json().catch(() => null)) as any;
  if (!response.ok) {
    const remoteMsg = String(payload?.error?.message || '').trim();
    throw new CloudinaryUploadError(
      remoteMsg
        ? `Upload ke Cloudinary gagal: ${remoteMsg}`
        : `Upload ke Cloudinary gagal (HTTP ${response.status}).`,
      response.status >= 400 && response.status < 500 ? 400 : 502,
      'CLOUDINARY_REMOTE_ERROR'
    );
  }

  const secureUrl = String(payload?.secure_url || '').trim();
  if (!secureUrl || !/^https:\/\/res\.cloudinary\.com\//i.test(secureUrl)) {
    throw new CloudinaryUploadError(
      'Cloudinary tidak mengembalikan URL https://res.cloudinary.com/ yang valid.',
      502,
      'CLOUDINARY_INVALID_URL'
    );
  }

  return {
    url: secureUrl,
    publicId: String(payload?.public_id || `${cloudinaryFolder}/${publicId}`),
    pathname: String(payload?.public_id || `${cloudinaryFolder}/${publicId}`),
    size: Number(payload?.bytes || options.buffer.length || 0),
    width: typeof payload?.width === 'number' ? payload.width : undefined,
    height: typeof payload?.height === 'number' ? payload.height : undefined,
    format: typeof payload?.format === 'string' ? payload.format : undefined,
  };
}

export function pathnameToCloudinaryJsonSlug(pathname: string): string {
  const clean = String(pathname || '')
    .replace(/^\/+/, '')
    .replace(/^data\//i, '')
    .replace(/\.json$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, '-')
    .replace(/\/+/g, '__')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return clean || 'store';
}

function getCloudinaryRawPublicId(slug: string): string {
  const safeSlug = pathnameToCloudinaryJsonSlug(slug);
  return `alfreelnc/data/${safeSlug}.json`;
}

export async function uploadJsonToCloudinary(
  slug: string,
  data: unknown,
  options?: { timeoutMs?: number }
): Promise<{ url: string; publicId: string; version: number; etag: string } | null> {
  const cfg = getCloudinaryConfig();
  if (cfg.mode === 'none') return null;

  const publicId = getCloudinaryRawPublicId(slug);
  const jsonString = JSON.stringify(data, null, 2);
  const base64 = Buffer.from(jsonString, 'utf-8').toString('base64');
  const dataUri = `data:application/json;base64,${base64}`;

  const form = new FormData();
  form.append('file', dataUri);
  form.append('public_id', publicId);

  if (cfg.mode === 'signed') {
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = {
      invalidate: 'true',
      overwrite: 'true',
      public_id: publicId,
      timestamp,
    };
    const signature = buildSignedSignature(paramsToSign, cfg.apiSecret);
    form.append('invalidate', 'true');
    form.append('overwrite', 'true');
    form.append('api_key', cfg.apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
  } else {
    form.append('upload_preset', cfg.uploadPreset);
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/raw/upload`;
  const controller = new AbortController();
  const timeoutMs = Math.max(5000, Math.min(30000, options?.timeoutMs ?? 15000));
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
  } catch (err: any) {
    console.warn('[CloudinaryJsonStore] Upload network error:', err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }

  const payload = (await response.json().catch(() => null)) as any;
  if (!response.ok) {
    const remoteMsg = String(payload?.error?.message || '').trim();
    console.warn('[CloudinaryJsonStore] Upload failed:', response.status, remoteMsg || 'unknown');
    return null;
  }

  const secureUrl = String(payload?.secure_url || '').trim();
  if (!secureUrl) return null;

  const hash = crypto.createHash('sha1').update(jsonString).digest('hex').slice(0, 16);
  const version = Number(payload?.version || Math.floor(Date.now() / 1000));
  return {
    url: secureUrl,
    publicId: String(payload?.public_id || publicId),
    version,
    etag: `"cld-${version}-${hash}"`,
  };
}

export async function readJsonFromCloudinary<T>(
  slug: string,
  options?: { timeoutMs?: number }
): Promise<{ data: T; etag: string; url: string; version?: number } | null> {
  const cfg = getCloudinaryConfig();
  if (cfg.mode === 'none') return null;

  const publicId = getCloudinaryRawPublicId(slug);
  const timeoutMs = Math.max(4000, Math.min(20000, options?.timeoutMs ?? 10000));

  let targetUrl = '';
  let resourceVersion: number | undefined;

  if (cfg.mode === 'signed') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const authHeader = `Basic ${Buffer.from(`${cfg.apiKey}:${cfg.apiSecret}`).toString('base64')}`;
      const lookupUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/resources/raw/upload/${publicId}`;
      const res = await fetch(lookupUrl, {
        method: 'GET',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
        },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (res.status === 404) return null;
      if (res.ok) {
        const meta = (await res.json().catch(() => null)) as any;
        if (meta?.secure_url) {
          targetUrl = String(meta.secure_url);
          if (typeof meta.version === 'number') resourceVersion = meta.version;
        }
      } else {
        // Admin API might be rate-limited or blocked; fall back to direct public CDN URL
        console.warn('[CloudinaryJsonStore] Admin lookup HTTP', res.status, 'falling back to CDN for', slug);
      }
    } catch {
      // Fall back to direct CDN URL below
    } finally {
      clearTimeout(timer);
    }
  }

  if (!targetUrl) {
    targetUrl = `https://res.cloudinary.com/${encodeURIComponent(cfg.cloudName)}/raw/upload/${publicId}?_t=${Date.now()}`;
  } else if (!targetUrl.includes('?')) {
    targetUrl = `${targetUrl}?_t=${Date.now()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
      signal: controller.signal,
    });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    const rawText = await res.text();
    if (!rawText.trim()) return null;
    const parsed = JSON.parse(rawText) as T;
    const hash = crypto.createHash('sha1').update(rawText).digest('hex').slice(0, 16);
    const etag = `"cld-${resourceVersion || 0}-${hash}"`;
    return {
      data: parsed,
      etag,
      url: targetUrl,
      version: resourceVersion,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

