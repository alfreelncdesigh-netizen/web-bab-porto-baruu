import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { ServerResponse } from 'http';
import {
  BLOB_PATHS,
  BlobStoreError,
  mutateJsonInBlob,
  readJsonFromBlob,
} from './blobJsonStore.js';
import {
  type ApiRequest,
  getQueryParam,
  isAdminAuthorized,
  logSafeApiError,
  readJsonBody,
  sendJson,
} from './httpHelpers.js';

export type PrivateGalleryItemType = 'gdrive' | 'image';

export interface StoredPrivateGalleryItem {
  id: string;
  title: string;
  itemType: PrivateGalleryItemType;
  description?: string;
  encUrl: string;
  createdAt: string;
  updatedAt?: string;
  addedBy?: string;
}

export interface PublicSafePrivateGalleryItem {
  id: string;
  title: string;
  itemType: PrivateGalleryItemType;
  description?: string;
  createdAt: string;
  updatedAt?: string;
  addedBy?: string;
  locked: boolean;
  url?: string;
  openUrl?: string;
  previewUrl?: string;
  downloadUrl?: string;
  isFolder?: boolean;
}

export interface PrivateGalleryJsonData {
  passwordHash?: string;
  passwordSalt?: string;
  passwordVersion: number;
  items: StoredPrivateGalleryItem[];
  updatedAt: string;
  version: number;
}

function createInitialPrivateGallerySeed(): PrivateGalleryJsonData {
  return {
    passwordHash: '',
    passwordSalt: '',
    passwordVersion: 1,
    items: [],
    updatedAt: new Date().toISOString(),
    version: 1,
  };
}

let cachedServerKey: Buffer | null = null;
function getGalleryCryptoKey(): Buffer {
  if (cachedServerKey) return cachedServerKey;

  let projectSeed = '';
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      projectSeed = [cfg?.projectId, cfg?.firestoreDatabaseId, cfg?.apiKey]
        .filter(Boolean)
        .join(':');
    }
  } catch {}

  const entropy =
    process.env.PRIVATE_GALLERY_SECRET ||
    process.env.BLOB_READ_WRITE_TOKEN ||
    projectSeed ||
    `${process.cwd()}:alfreelnc-gallery`;

  cachedServerKey = crypto
    .createHmac('sha256', entropy)
    .update('alfreelnc-private-gallery-aes-v1')
    .digest();

  return cachedServerKey;
}

function encryptPrivateUrl(plainUrl: string): string {
  const key = getGalleryCryptoKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainUrl, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

function decryptPrivateUrl(encValue: string): string {
  if (!encValue || typeof encValue !== 'string') return '';
  if (!encValue.startsWith('v1:')) {
    return encValue;
  }
  try {
    const parts = encValue.split(':');
    if (parts.length !== 4) return '';
    const key = getGalleryCryptoKey();
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const encrypted = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

function hashGalleryPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyGalleryPassword(password: string, saltHex?: string, hashHex?: string): boolean {
  if (!password || !saltHex || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const stored = Buffer.from(hashHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function signGalleryUnlockToken(passwordVersion: number): string {
  const exp = Date.now() + 2 * 60 * 60 * 1000; // 2 hours
  const payload = Buffer.from(JSON.stringify({ pwv: passwordVersion, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getGalleryCryptoKey())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyGalleryUnlockToken(
  rawToken: string | undefined | null,
  currentPasswordVersion: number
): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getGalleryCryptoKey())
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return false;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof decoded?.exp !== 'number' || Date.now() > decoded.exp) {
      return false;
    }
    return Number(decoded?.pwv) === Number(currentPasswordVersion);
  } catch {
    return false;
  }
}

function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  );
}

export function validateAndNormalizeGalleryUrl(
  rawUrl: unknown,
  itemType: PrivateGalleryItemType
): { valid: boolean; normalizedUrl?: string; error?: string } {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'URL wajib diisi.' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2000) {
    return { valid: false, error: 'URL tidak boleh kosong atau melebihi 2000 karakter.' };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('blob:')
  ) {
    return { valid: false, error: 'Format URL tidak diizinkan untuk alasan keamanan.' };
  }

  if (itemType === 'image' && (trimmed.startsWith('/uploads/') || trimmed.startsWith('/images/'))) {
    if (trimmed.includes('..')) {
      return { valid: false, error: 'Path gambar tidak valid.' };
    }
    return { valid: true, normalizedUrl: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'URL harus diawali dengan https:// atau http://' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Hanya protokol HTTP/HTTPS yang didukung.' };
  }

  if (isPrivateOrLocalHost(parsed.hostname)) {
    return { valid: false, error: 'Host jaringan lokal/privat tidak diizinkan.' };
  }

  if (itemType === 'gdrive') {
    const host = parsed.hostname.toLowerCase();
    const isGoogleDriveHost =
      host === 'drive.google.com' ||
      host === 'docs.google.com' ||
      host === 'drive.usercontent.google.com' ||
      host.endsWith('.googleusercontent.com');
    if (!isGoogleDriveHost) {
      return {
        valid: false,
        error: 'Link Google Drive harus berasal dari domain drive.google.com atau docs.google.com.',
      };
    }
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

function buildGoogleDriveLinks(rawUrl: string): {
  openUrl: string;
  previewUrl?: string;
  downloadUrl: string;
  isFolder: boolean;
} {
  try {
    const parsed = new URL(rawUrl);
    const folderMatch = parsed.pathname.match(/\/drive\/folders\/([a-zA-Z0-9_-]+)/);
    if (folderMatch?.[1]) {
      return {
        openUrl: rawUrl,
        downloadUrl: rawUrl,
        isFolder: true,
      };
    }

    let fileId = '';
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch?.[1]) {
      fileId = fileMatch[1];
    } else if (parsed.searchParams.get('id')) {
      fileId = parsed.searchParams.get('id') || '';
    }

    if (fileId) {
      return {
        openUrl: rawUrl,
        previewUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
        downloadUrl: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
        isFolder: false,
      };
    }
  } catch {}

  return {
    openUrl: rawUrl,
    downloadUrl: rawUrl,
    isFolder: false,
  };
}

function serializeGalleryItem(
  item: StoredPrivateGalleryItem,
  unlocked: boolean
): PublicSafePrivateGalleryItem {
  const base: PublicSafePrivateGalleryItem = {
    id: item.id,
    title: item.title,
    itemType: item.itemType,
    description: item.description || '',
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    addedBy: item.addedBy,
    locked: !unlocked,
  };

  if (!unlocked) {
    return base;
  }

  const plainUrl = decryptPrivateUrl(item.encUrl);
  if (!plainUrl) {
    return { ...base, locked: true };
  }

  if (item.itemType === 'gdrive') {
    const gdrive = buildGoogleDriveLinks(plainUrl);
    return {
      ...base,
      locked: false,
      url: plainUrl,
      openUrl: gdrive.openUrl,
      previewUrl: gdrive.previewUrl,
      downloadUrl: gdrive.downloadUrl,
      isFolder: gdrive.isFolder,
    };
  }

  return {
    ...base,
    locked: false,
    url: plainUrl,
    openUrl: plainUrl,
    previewUrl: plainUrl,
    downloadUrl: plainUrl,
    isFolder: false,
  };
}

export async function getDecryptedPrivateGalleryItemById(
  itemId: string,
  unlockToken?: string | null,
  adminAuthorized = false
): Promise<{ item: PublicSafePrivateGalleryItem; url: string } | null> {
  const { data } = await readJsonFromBlob<PrivateGalleryJsonData>(
    BLOB_PATHS.PRIVATE_GALLERY,
    createInitialPrivateGallerySeed
  );
  const pwVersion = Number(data?.passwordVersion || 1);
  const authorized =
    adminAuthorized || verifyGalleryUnlockToken(unlockToken, pwVersion);
  if (!authorized) return null;

  const found = (Array.isArray(data?.items) ? data.items : []).find(
    (it) => String(it?.id) === String(itemId)
  );
  if (!found) return null;

  const plainUrl = decryptPrivateUrl(found.encUrl);
  if (!plainUrl) return null;

  return {
    item: serializeGalleryItem(found, true),
    url: plainUrl,
  };
}

function getHeaderGalleryToken(req: ApiRequest): string | undefined {
  const h = req.headers['x-gallery-token'];
  const val = Array.isArray(h) ? h[0] : h;
  return val?.trim() || getQueryParam(req, 'token');
}

export async function handlePrivateGallery(
  req: ApiRequest,
  res: ServerResponse
): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const { data } = await readJsonFromBlob<PrivateGalleryJsonData>(
        BLOB_PATHS.PRIVATE_GALLERY,
        createInitialPrivateGallerySeed
      );
      const hasPassword = Boolean(data?.passwordHash && data?.passwordSalt);
      const pwVersion = Number(data?.passwordVersion || 1);
      const adminOk = isAdminAuthorized(req);
      const tokenOk = verifyGalleryUnlockToken(getHeaderGalleryToken(req), pwVersion);
      const unlocked = adminOk || tokenOk;
      const itemsList = Array.isArray(data?.items) ? data.items : [];

      sendJson(res, 200, {
        hasPassword,
        unlocked,
        totalItems: itemsList.length,
        items: itemsList.map((item) => serializeGalleryItem(item, unlocked)),
        updatedAt: data?.updatedAt || new Date().toISOString(),
        version: data?.version || 1,
      });
      return;
    }

    if (method === 'DELETE') {
      if (!isAdminAuthorized(req)) {
        sendJson(res, 401, {
          error: 'Akses ditolak: Menghapus item Galeri Privat membutuhkan Mode Admin.',
          code: 'UNAUTHORIZED',
        });
        return;
      }
      const id = getQueryParam(req, 'id');
      if (!id) {
        sendJson(res, 400, { error: 'ID item Galeri Privat wajib disertakan.' });
        return;
      }

      const { data } = await mutateJsonInBlob<PrivateGalleryJsonData>(
        BLOB_PATHS.PRIVATE_GALLERY,
        (current) => ({
          ...current,
          items: (Array.isArray(current.items) ? current.items : []).filter(
            (it) => String(it?.id) !== String(id)
          ),
          updatedAt: new Date().toISOString(),
          version: (current.version || 1) + 1,
        }),
        createInitialPrivateGallerySeed,
        3
      );

      sendJson(res, 200, {
        success: true,
        hasPassword: Boolean(data.passwordHash && data.passwordSalt),
        items: (data.items || []).map((it) => serializeGalleryItem(it, true)),
      });
      return;
    }

    if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH') {
      sendJson(res, 405, { error: 'Method tidak diizinkan.' });
      return;
    }

    const body = await readJsonBody(req);
    const action = String(body?.action || '').trim().toLowerCase();

    if (action === 'set_password') {
      if (!isAdminAuthorized(req)) {
        sendJson(res, 401, {
          error: 'Akses ditolak: Hanya Admin yang dapat menetapkan atau mengubah password Galeri Privat.',
          code: 'UNAUTHORIZED',
        });
        return;
      }
      const newPassword = String(body?.newPassword || body?.password || '').trim();
      if (newPassword.length < 4 || newPassword.length > 128) {
        sendJson(res, 400, {
          error: 'Password Galeri Privat harus memiliki panjang 4 hingga 128 karakter.',
        });
        return;
      }

      const { salt, hash } = hashGalleryPassword(newPassword);
      const { data } = await mutateJsonInBlob<PrivateGalleryJsonData>(
        BLOB_PATHS.PRIVATE_GALLERY,
        (current) => ({
          ...current,
          passwordSalt: salt,
          passwordHash: hash,
          passwordVersion: Number(current?.passwordVersion || 1) + 1,
          updatedAt: new Date().toISOString(),
          version: (current?.version || 1) + 1,
        }),
        createInitialPrivateGallerySeed,
        3
      );

      sendJson(res, 200, {
        success: true,
        hasPassword: true,
        updatedAt: data.updatedAt,
        version: data.version,
      });
      return;
    }

    if (action === 'verify') {
      const password = String(body?.password || '').trim();
      const { data } = await readJsonFromBlob<PrivateGalleryJsonData>(
        BLOB_PATHS.PRIVATE_GALLERY,
        createInitialPrivateGallerySeed
      );

      if (!data?.passwordHash || !data?.passwordSalt) {
        sendJson(res, 400, {
          error: 'Password Galeri Privat belum ditetapkan oleh Admin. Atur password terlebih dahulu di Mode Admin.',
          code: 'PASSWORD_NOT_SET',
        });
        return;
      }

      if (!verifyGalleryPassword(password, data.passwordSalt, data.passwordHash)) {
        sendJson(res, 401, {
          error: 'Password Galeri Privat salah. Silakan periksa kembali.',
          code: 'INVALID_PASSWORD',
        });
        return;
      }

      const pwVersion = Number(data.passwordVersion || 1);
      const token = signGalleryUnlockToken(pwVersion);
      const items = (Array.isArray(data.items) ? data.items : []).map((it) =>
        serializeGalleryItem(it, true)
      );

      sendJson(res, 200, {
        success: true,
        unlocked: true,
        token,
        items,
      });
      return;
    }

    if (action === 'open_item') {
      const targetId = String(body?.id || '').trim();
      const password = String(body?.password || '').trim();
      const headerOrBodyToken = String(body?.token || getHeaderGalleryToken(req) || '').trim();

      if (!targetId) {
        sendJson(res, 400, { error: 'ID item Galeri Privat wajib disertakan.' });
        return;
      }

      const { data } = await readJsonFromBlob<PrivateGalleryJsonData>(
        BLOB_PATHS.PRIVATE_GALLERY,
        createInitialPrivateGallerySeed
      );

      if (!data?.passwordHash || !data?.passwordSalt) {
        sendJson(res, 400, {
          error: 'Password Galeri Privat belum ditetapkan oleh Admin.',
          code: 'PASSWORD_NOT_SET',
        });
        return;
      }

      const pwVersion = Number(data.passwordVersion || 1);
      const adminOk = isAdminAuthorized(req);
      const tokenOk = verifyGalleryUnlockToken(headerOrBodyToken, pwVersion);
      const passwordOk = verifyGalleryPassword(password, data.passwordSalt, data.passwordHash);

      if (!adminOk && !tokenOk && !passwordOk) {
        sendJson(res, 401, {
          error: password ? 'Password salah. Akses ditolak.' : 'Masukkan password Galeri Privat untuk membuka atau mengunduh item ini.',
          code: 'INVALID_PASSWORD',
        });
        return;
      }

      const found = (Array.isArray(data.items) ? data.items : []).find(
        (it) => String(it?.id) === targetId
      );
      if (!found) {
        sendJson(res, 404, { error: 'Item Galeri Privat tidak ditemukan.' });
        return;
      }

      const issuedToken = tokenOk ? headerOrBodyToken : signGalleryUnlockToken(pwVersion);
      sendJson(res, 200, {
        success: true,
        token: issuedToken,
        item: serializeGalleryItem(found, true),
      });
      return;
    }

    if (action === 'add' || action === 'update') {
      const { data: currentRead } = await readJsonFromBlob<PrivateGalleryJsonData>(
        BLOB_PATHS.PRIVATE_GALLERY,
        createInitialPrivateGallerySeed
      );
      const pwVersion = Number(currentRead?.passwordVersion || 1);
      const adminOk = isAdminAuthorized(req);
      const headerOrBodyToken = String(body?.token || getHeaderGalleryToken(req) || '').trim();
      const tokenOk = verifyGalleryUnlockToken(headerOrBodyToken, pwVersion);
      const password = String(body?.password || '').trim();
      const passwordOk =
        Boolean(currentRead?.passwordHash && currentRead?.passwordSalt) &&
        verifyGalleryPassword(password, currentRead.passwordSalt, currentRead.passwordHash);

      if (action === 'update' && !adminOk) {
        sendJson(res, 401, {
          error: 'Akses ditolak: Mengubah item membutuhkan otorisasi Admin.',
          code: 'UNAUTHORIZED',
        });
        return;
      }

      if (!adminOk && !tokenOk && !passwordOk) {
        const msg = !currentRead?.passwordHash
          ? 'Password Galeri Privat belum ditetapkan di Mode Admin.'
          : 'Masukkan password Galeri Privat terlebih dahulu untuk menambahkan link Google Drive atau gambar.';
        sendJson(res, 401, { error: msg, code: 'UNAUTHORIZED' });
        return;
      }

      const itemType: PrivateGalleryItemType =
        body?.itemType === 'image' ? 'image' : 'gdrive';
      const title = String(body?.title || '').trim().slice(0, 160);
      const description = String(body?.description || '').trim().slice(0, 600);
      const urlCheck = validateAndNormalizeGalleryUrl(body?.url, itemType);

      if (!title) {
        sendJson(res, 400, { error: 'Judul item wajib diisi.' });
        return;
      }
      if (!urlCheck.valid || !urlCheck.normalizedUrl) {
        sendJson(res, 400, { error: urlCheck.error || 'URL tidak valid.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const targetId =
        action === 'update' && body?.id
          ? String(body.id)
          : `pg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const encryptedUrl = encryptPrivateUrl(urlCheck.normalizedUrl);

      let savedEntry: StoredPrivateGalleryItem | null = null;
      const { data: updatedData } = await mutateJsonInBlob<PrivateGalleryJsonData>(
        BLOB_PATHS.PRIVATE_GALLERY,
        (current) => {
          const prevItems = Array.isArray(current?.items) ? current.items : [];
          if (action === 'update') {
            let found = false;
            const mapped = prevItems.map((it) => {
              if (String(it?.id) !== targetId) return it;
              found = true;
              savedEntry = {
                ...it,
                title,
                itemType,
                description,
                encUrl: encryptedUrl,
                updatedAt: nowIso,
              };
              return savedEntry;
            });
            if (!found) {
              throw new BlobStoreError('Item Galeri Privat tidak ditemukan.', 404, 'NOT_FOUND');
            }
            return {
              ...current,
              items: mapped,
              updatedAt: nowIso,
              version: (current?.version || 1) + 1,
            };
          }

          savedEntry = {
            id: targetId,
            title,
            itemType,
            description,
            encUrl: encryptedUrl,
            createdAt: nowIso,
            updatedAt: nowIso,
            addedBy: adminOk ? 'admin' : 'gallery-member',
          };
          return {
            ...current,
            items: [savedEntry, ...prevItems.filter((it) => String(it?.id) !== targetId)].slice(0, 200),
            updatedAt: nowIso,
            version: (current?.version || 1) + 1,
          };
        },
        createInitialPrivateGallerySeed,
        3
      );

      const issuedToken = !adminOk
        ? (tokenOk ? headerOrBodyToken : signGalleryUnlockToken(Number(updatedData.passwordVersion || 1)))
        : undefined;

      sendJson(res, 200, {
        success: true,
        token: issuedToken,
        item: savedEntry ? serializeGalleryItem(savedEntry, true) : undefined,
        items: (updatedData.items || []).map((it) => serializeGalleryItem(it, true)),
      });
      return;
    }

    if (action === 'delete') {
      if (!isAdminAuthorized(req)) {
        sendJson(res, 401, { error: 'Akses ditolak: Operasi membutuhkan otorisasi Admin.' });
        return;
      }
      const targetId = String(body?.id || '').trim();
      if (!targetId) {
        sendJson(res, 400, { error: 'ID item wajib disertakan.' });
        return;
      }
      const { data } = await mutateJsonInBlob<PrivateGalleryJsonData>(
        BLOB_PATHS.PRIVATE_GALLERY,
        (current) => ({
          ...current,
          items: (Array.isArray(current?.items) ? current.items : []).filter(
            (it) => String(it?.id) !== targetId
          ),
          updatedAt: new Date().toISOString(),
          version: (current?.version || 1) + 1,
        }),
        createInitialPrivateGallerySeed,
        3
      );
      sendJson(res, 200, {
        success: true,
        items: (data.items || []).map((it) => serializeGalleryItem(it, true)),
      });
      return;
    }

    sendJson(res, 400, { error: 'Aksi Galeri Privat tidak dikenali.' });
  } catch (err: any) {
    const status = err instanceof BlobStoreError ? err.statusCode : 500;
    const code = err instanceof BlobStoreError ? err.code : 'PRIVATE_GALLERY_ERROR';
    logSafeApiError('API PRIVATE GALLERY ERROR', err);
    sendJson(res, status, {
      error: err?.message || 'Gagal memproses permintaan Galeri Privat.',
      code,
    });
  }
}
