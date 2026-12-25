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
