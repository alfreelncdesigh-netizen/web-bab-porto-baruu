// Secret Lock Vault — Firestore reads/writes run directly via client Firebase Web SDK
// (src/lib/secretItemsClient.ts); AES-256-GCM encrypt/decrypt and OTP verification stay server-side.
import {
  batchWriteEncryptedSecretItemDocsToClient,
  classifySecretFirestoreError,
  clearAllSecretItemDocsFromClient,
  deleteSecretItemDocFromClient,
  listRawSecretItemDocsFromClient,
  readBackupCodesDocFromClient,
  saveBackupCodesDocToClient,
  writeEncryptedSecretItemDocToClient,
  type EncryptedSecretItemDoc,
  type StoredBackupCodesDoc,
} from './secretItemsClient';

export type SocialPlatform = 'instagram' | 'threads' | 'x' | 'website';

export interface VaultMediaItem {
  type: 'image' | 'video';
  url: string;
  format?: 'mp4' | 'hls';
  poster?: string;
  width?: number;
  height?: number;
}

export interface VaultCommentItem {
  id?: string;
  author: string;
  handle?: string;
  avatarUrl?: string;
  text: string;
  createdAt?: string;
  likesCount?: number;
  images?: string[];
}

export interface SecretVaultItem {
  id: string;
  imageUrl: string;
  imageUrls?: string[];
  media?: VaultMediaItem[];
  sourceUrl: string;
  platform: SocialPlatform;
  accountName: string;
  hostname: string;
  title: string;
  caption?: string;
  category?: string;
  note: string;
  comments?: VaultCommentItem[];
  videoFailed?: boolean;
  createdAt: string;
}

export interface SecretVaultPayload {
  version: 1;
  totpSecret: string;
  items: SecretVaultItem[];
  updatedAt: string;
}

export interface EncryptedEnvelope {
  v: 1;
  s: string; // base64 PBKDF2 salt
  iv: string; // base64 AES-GCM IV
  ct: string; // base64 AES-GCM ciphertext
}

const VAULT_STORAGE_KEY = '__sl_v1_blob';
const VAULT_LINKS_STORAGE_KEY = '__sl_v1_links';
const VAULT_PENDING_TOTP_KEY = '__sl_v1_pending_totp';
const VAULT_BACKEND_MIGRATED_KEY = '__sl_v1_backend_migrated';
const VAULT_LOCAL_DIRTY_KEY = '__sl_v1_local_dirty';
const VAULT_ENCRYPTED_ITEMS_MIRROR_KEY = '__sl_enc_items_v2';
const VAULT_BACKEND_MAX_ENVELOPE_BYTES = 650_000;
const VAULT_MEDIA_CACHE_NAME = 'secret-lock-media-v1';
const MAX_CACHED_MEDIA_ENTRIES = 180;
const MAX_CACHE_FILE_BYTES = 60 * 1024 * 1024; // 60 MB per media file
const MAX_LIVE_OBJECT_URLS = 60; // Keep mobile RAM low while Cache API keeps the bytes
export const SECRET_LOCK_TOTP_ACCOUNT = 'alfreelnc.desigh@gmail.com';
const PBKDF2_ITERATIONS = 120_000;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ---------- Server-Verified Secret Lock Session & Firestore API Helpers ----------

const SECRET_LOCK_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  'X-Requested-With': 'SecretLock',
} as const;

export interface SecretLockStatusResponse {
  ok: boolean;
  stage: 'none' | 'stage1' | 'full';
  otpConfigured: boolean;
  serverTimeMs?: number;
  username?: string;
  expiresAt?: number;
  vaultPath?: string | null;
  remainingBackupCodes?: number;
}

export async function loginSecretLock(username: string, password: string): Promise<{
  ok: boolean;
  status: number;
  stage?: 'stage1' | 'full';
  redirectPath?: string;
  expiresAt?: number;
  otpConfigured?: boolean;
  code?: string;
  error?: string;
  retryAfterSec?: number;
}> {
  try {
    const resp = await fetch('/api/secret-lock/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      body: JSON.stringify({ username, password }),
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => ({}));
    return {
      ok: Boolean(resp.ok && data?.ok),
      status: resp.status,
      stage: data?.stage,
      redirectPath: typeof data?.redirectPath === 'string' ? data.redirectPath : undefined,
      expiresAt: typeof data?.expiresAt === 'number' ? data.expiresAt : undefined,
      otpConfigured: Boolean(data?.otpConfigured),
      code: data?.code,
      error: typeof data?.error === 'string' ? data.error : undefined,
      retryAfterSec: typeof data?.retryAfterSec === 'number' ? data.retryAfterSec : undefined,
    };
  } catch {
    return { ok: false, status: 0, error: 'Tidak dapat terhubung ke server.' };
  }
}

export async function fetchSecretLockStatus(): Promise<SecretLockStatusResponse | null> {
  try {
    const resp = await fetch('/api/secret-lock/status', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => null);
    if (!data || typeof data.stage !== 'string') return null;
    return data as SecretLockStatusResponse;
  } catch {
    return null;
  }
}

export async function verifySecretLockOtp(
  mode: 'totp' | 'backup',
  code: string,
  clientTimeMs = Date.now()
): Promise<{
  ok: boolean;
  status: number;
  stage?: 'full';
  method?: string;
  expiresAt?: number;
  remainingBackupCodes?: number;
  serverTimeMs?: number;
  code?: string;
  error?: string;
  retryAfterSec?: number;
}> {
  try {
    const backupCodesDoc =
      mode === 'backup' ? await readBackupCodesDocFromClient().catch(() => null) : null;
    const resp = await fetch('/api/secret-lock/verify-otp', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      body: JSON.stringify({
        mode,
        code,
        clientTimeMs,
        ...(backupCodesDoc ? { backupCodesDoc } : {}),
      }),
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.ok && data?.updatedBackupCodesDoc) {
      await saveBackupCodesDocToClient(data.updatedBackupCodesDoc as StoredBackupCodesDoc).catch(
        () => false
      );
    }
    return {
      ok: Boolean(resp.ok && data?.ok),
      status: resp.status,
      stage: data?.stage,
      method: data?.method,
      expiresAt: typeof data?.expiresAt === 'number' ? data.expiresAt : undefined,
      remainingBackupCodes:
        typeof data?.remainingBackupCodes === 'number' ? data.remainingBackupCodes : undefined,
      serverTimeMs: typeof data?.serverTimeMs === 'number' ? data.serverTimeMs : undefined,
      code: data?.code,
      error: typeof data?.error === 'string' ? data.error : undefined,
      retryAfterSec: typeof data?.retryAfterSec === 'number' ? data.retryAfterSec : undefined,
    };
  } catch {
    return { ok: false, status: 0, error: 'Gagal menghubungi server verifikasi OTP.' };
  }
}

export async function logoutSecretLock(): Promise<void> {
  try {
    await fetch('/api/secret-lock/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      cache: 'no-store',
    });
  } catch {}
}

export async function regenerateSecretLockBackupCodes(): Promise<
  | { ok: true; codes: string[]; remainingCount: number; persistedToFirestore: boolean }
  | { ok: false; status: number; error: string }
> {
  try {
    const resp = await fetch('/api/secret-lock/backup-codes', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok || !Array.isArray(data.codes)) {
      return {
        ok: false,
        status: resp.status,
        error: data?.error || 'Gagal membuat kode cadangan baru.',
      };
    }
    let persistedToFirestore = false;
    if (data.backupCodesDoc) {
      persistedToFirestore = await saveBackupCodesDocToClient(
        data.backupCodesDoc as StoredBackupCodesDoc
      ).catch(() => false);
    }
    return {
      ok: true,
      codes: data.codes,
      remainingCount: typeof data.remainingCount === 'number' ? data.remainingCount : data.codes.length,
      persistedToFirestore,
    };
  } catch {
    return { ok: false, status: 0, error: 'Tidak dapat terhubung ke server.' };
  }
}

function readEncryptedItemsMirror(): Record<string, EncryptedSecretItemDoc> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VAULT_ENCRYPTED_ITEMS_MIRROR_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, EncryptedSecretItemDoc> = {};
    for (const [id, doc] of Object.entries(parsed)) {
      if (
        doc &&
        typeof doc === 'object' &&
        ((doc as any).encV === 1 || (doc as any).encV === 2) &&
        typeof (doc as any).iv === 'string' &&
        typeof (doc as any).tag === 'string' &&
        typeof (doc as any).ct === 'string' &&
        typeof (doc as any).createdAt === 'string' &&
        typeof (doc as any).updatedAt === 'string'
      ) {
        out[id] = doc as EncryptedSecretItemDoc;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeEncryptedItemsMirror(map: Record<string, EncryptedSecretItemDoc>): void {
  if (typeof window === 'undefined') return;
  try {
    const keys = Object.keys(map);
    if (keys.length === 0) {
      window.localStorage.removeItem(VAULT_ENCRYPTED_ITEMS_MIRROR_KEY);
      return;
    }
    window.localStorage.setItem(VAULT_ENCRYPTED_ITEMS_MIRROR_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota overflow gracefully
  }
}

function upsertEncryptedItemMirror(id: string, doc: EncryptedSecretItemDoc): void {
  const map = readEncryptedItemsMirror();
  map[id] = doc;
  writeEncryptedItemsMirror(map);
}

function removeEncryptedItemMirror(id: string): void {
  const map = readEncryptedItemsMirror();
  if (Object.prototype.hasOwnProperty.call(map, id)) {
    delete map[id];
    writeEncryptedItemsMirror(map);
  }
}

function clearEncryptedItemsMirror(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(VAULT_ENCRYPTED_ITEMS_MIRROR_KEY);
  } catch {}
}

export async function fetchSecretItems(): Promise<
  | {
      ok: true;
      items: SecretVaultItem[];
      encryptedAtRest?: boolean;
      undecryptableCount?: number;
      expiresAt?: number;
      syncWarning?: string;
    }
  | { ok: false; status: number; code?: string; error: string }
> {
  const mirrorMap = readEncryptedItemsMirror();
  let remoteDocs: Array<{ id: string; data: Record<string, any> }> = [];
  let firestoreError: { status: number; code?: string; message: string } | null = null;

  try {
    remoteDocs = await listRawSecretItemDocsFromClient(500);
  } catch (err) {
    const info = classifySecretFirestoreError(err);
    firestoreError = {
      status:
        info.code === 'FIRESTORE_AUTH_REQUIRED'
          ? 401
          : info.code === 'FIRESTORE_QUOTA_EXCEEDED'
            ? 429
            : 403,
      code: info.code,
      message: info.message,
    };
  }

  // Merge Firestore docs with zero-plaintext AES-256-GCM encrypted local mirror
  const mergedById = new Map<string, { id: string; data: Record<string, any> }>();
  const pendingCloudSync: Array<{ id: string; doc: EncryptedSecretItemDoc }> = [];

  for (const r of remoteDocs) {
    mergedById.set(r.id, r);
  }

  for (const [localId, localDoc] of Object.entries(mirrorMap)) {
    const existingRemote = mergedById.get(localId);
    if (!existingRemote) {
      mergedById.set(localId, { id: localId, data: localDoc });
      if (!firestoreError) {
        pendingCloudSync.push({ id: localId, doc: localDoc });
      }
    } else {
      const localUpdated = String(localDoc.updatedAt || '');
      const remoteUpdated = String(existingRemote.data?.updatedAt || '');
      if (localUpdated && (!remoteUpdated || localUpdated > remoteUpdated)) {
        mergedById.set(localId, { id: localId, data: localDoc });
        if (!firestoreError) {
          pendingCloudSync.push({ id: localId, doc: localDoc });
        }
      }
    }
  }

  const rawDocs = Array.from(mergedById.values());

  // If Firestore failed and there are no encrypted local docs to show, return the real error
  if (firestoreError && rawDocs.length === 0) {
    return {
      ok: false,
      status: firestoreError.status,
      code: firestoreError.code,
      error: firestoreError.message,
    };
  }

  if (rawDocs.length === 0) {
    return {
      ok: true,
      items: [],
      encryptedAtRest: true,
      undecryptableCount: 0,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch('/api/secret-lock/items/decrypt', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      body: JSON.stringify({ docs: rawDocs }),
      cache: 'no-store',
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      console.log('[SecretLock Decrypt] Server error:', {
        status: resp.status,
        code: data?.code,
        error: data?.error,
      });
      return {
        ok: false,
        status: resp.status,
        code: data?.code,
        error: data?.error || 'Gagal mendekripsi data Secret Lock.',
      };
    }

    // Keep local AES-256-GCM mirror updated with any valid encrypted Firestore docs
    const nextMirror: Record<string, EncryptedSecretItemDoc> = { ...mirrorMap };
    for (const r of remoteDocs) {
      const d = r.data;
      if (
        d &&
        (d.encV === 1 || d.encV === 2) &&
        typeof d.iv === 'string' &&
        typeof d.tag === 'string' &&
        typeof d.ct === 'string' &&
        typeof d.createdAt === 'string' &&
        typeof d.updatedAt === 'string'
      ) {
        const localEntry = nextMirror[r.id];
        if (!localEntry || String(d.updatedAt) >= String(localEntry.updatedAt || '')) {
          nextMirror[r.id] = {
            encV: d.encV,
            iv: d.iv,
            tag: d.tag,
            ct: d.ct,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          };
        }
      }
    }
    writeEncryptedItemsMirror(nextMirror);

    // Automatically push any locally-saved encrypted items up to Firestore when healthy
    if (!firestoreError && pendingCloudSync.length > 0) {
      void batchWriteEncryptedSecretItemDocsToClient(pendingCloudSync)
        .then((count) => {
          if (count > 0) {
            console.log('[SecretLock Sync] Synced local encrypted items to Firestore:', count);
          }
        })
        .catch(() => {});
    }

    // Transparently upgrade any legacy plaintext / v1 docs to current v2 encrypted envelope via Web SDK
    const reencryptDocs = Array.isArray(data.reencryptDocs)
      ? (data.reencryptDocs as Array<{ id: string; doc: EncryptedSecretItemDoc }>)
      : [];
    if (reencryptDocs.length > 0 && data.encryptedAtRest) {
      for (const entry of reencryptDocs) {
        upsertEncryptedItemMirror(entry.id, entry.doc);
      }
      if (!firestoreError) {
        void batchWriteEncryptedSecretItemDocsToClient(reencryptDocs).catch(() => {});
      }
    }

    const decryptedItems = Array.isArray(data.items) ? (data.items as SecretVaultItem[]) : [];
    console.log('[SecretLock Decrypt] Decrypted items:', {
      remoteDocs: remoteDocs.length,
      localMirrorDocs: Object.keys(mirrorMap).length,
      items: decryptedItems.length,
      undecryptableCount: data.undecryptableCount || 0,
      hasFirestoreWarning: Boolean(firestoreError),
    });

    return {
      ok: true,
      items: decryptedItems,
      encryptedAtRest: typeof data.encryptedAtRest === 'boolean' ? data.encryptedAtRest : undefined,
      undecryptableCount: typeof data.undecryptableCount === 'number' ? data.undecryptableCount : undefined,
      expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
      ...(firestoreError
        ? {
            syncWarning: `Menampilkan ${decryptedItems.length} link terenkripsi lokal (sinkronisasi Firestore tertunda: ${firestoreError.message})`,
          }
        : {}),
    };
  } catch (err: any) {
    console.log('[SecretLock Decrypt] Request error:', {
      name: err?.name,
      message: err?.message || String(err),
    });
    if (err?.name === 'AbortError') {
      return { ok: false, status: 504, error: 'Batas waktu 10 detik terlampaui saat mendekripsi data Secret Lock.' };
    }
    return { ok: false, status: 0, error: 'Tidak dapat terhubung ke server.' };
  } finally {
    clearTimeout(timer);
  }
}

export interface LegacySourceDiagnostic {
  source: 'server' | 'localBlob' | 'localLinks';
  present: boolean;
  rev?: number | null;
  updatedAt?: string | null;
  bytes?: number;
  testedCount: number;
  matched: boolean;
  matchedMode?: string | null;
  matchedIterations?: number | null;
  budgetExhausted: boolean;
  passesCompleted: string[];
}

export interface LocalLegacyArchivesSnapshot {
  hasBlobEnvelope: boolean;
  blobBytes: number;
  hasLinksEnvelope: boolean;
  linksBytes: number;
  encryptedMirrorCount: number;
  encryptedMirrorIds: string[];
}

export interface LegacyVaultMeta {
  hasLegacyVault: boolean;
  hasLocalBlob: boolean;
  localMirrorCount?: number;
  updatedAt: string | null;
  rev: number;
}

export function inspectLocalLegacyArchives(): LocalLegacyArchivesSnapshot {
  if (typeof window === 'undefined') {
    return {
      hasBlobEnvelope: false,
      blobBytes: 0,
      hasLinksEnvelope: false,
      linksBytes: 0,
      encryptedMirrorCount: 0,
      encryptedMirrorIds: [],
    };
  }
  let hasBlobEnvelope = false;
  let blobBytes = 0;
  let hasLinksEnvelope = false;
  let linksBytes = 0;
  try {
    const rawBlob = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (rawBlob) {
      blobBytes = rawBlob.length;
      const parsed = JSON.parse(rawBlob) as EncryptedEnvelope;
      hasBlobEnvelope = Boolean(parsed && parsed.v === 1 && parsed.s && parsed.iv && parsed.ct);
    }
  } catch {
    hasBlobEnvelope = false;
  }
  try {
    const rawLinks = window.localStorage.getItem(VAULT_LINKS_STORAGE_KEY);
    if (rawLinks) {
      linksBytes = rawLinks.length;
      const parsed = JSON.parse(rawLinks) as EncryptedEnvelope;
      hasLinksEnvelope = Boolean(parsed && parsed.v === 1 && parsed.s && parsed.iv && parsed.ct);
    }
  } catch {
    hasLinksEnvelope = false;
  }
  const mirror = readEncryptedItemsMirror();
  const encryptedMirrorIds = Object.keys(mirror);
  return {
    hasBlobEnvelope,
    blobBytes,
    hasLinksEnvelope,
    linksBytes,
    encryptedMirrorCount: encryptedMirrorIds.length,
    encryptedMirrorIds,
  };
}

export function hasLocalLegacyBlob(): boolean {
  const snap = inspectLocalLegacyArchives();
  return snap.hasBlobEnvelope || snap.hasLinksEnvelope || snap.encryptedMirrorCount > 0;
}

function readLocalLegacyEnvelopeByKey(key: string): EncryptedEnvelope | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EncryptedEnvelope;
    if (parsed && parsed.v === 1 && parsed.s && parsed.iv && parsed.ct) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function recoverEncryptedMirrorItems(
  extraRawDocs: Array<{ id: string; data: Record<string, any> }> = []
): Promise<
  | {
      ok: true;
      items: SecretVaultItem[];
      mirrorInputCount: number;
      firestoreLegacyInputCount: number;
      undecryptableCount: number;
    }
  | {
      ok: false;
      status: number;
      error: string;
    }
> {
  const mirror = readEncryptedItemsMirror();
  const mirrorDocs = Object.entries(mirror).map(([id, data]) => ({
    id,
    data: data as unknown as Record<string, any>,
  }));

  const seenIds = new Set<string>();
  const combined: Array<{ id: string; data: Record<string, any> }> = [];
  for (const doc of extraRawDocs) {
    if (!doc?.id || !doc?.data || seenIds.has(doc.id)) continue;
    seenIds.add(doc.id);
    combined.push(doc);
  }
  for (const doc of mirrorDocs) {
    if (!doc?.id || !doc?.data || seenIds.has(doc.id)) continue;
    seenIds.add(doc.id);
    combined.push(doc);
  }

  if (combined.length === 0) {
    return {
      ok: true,
      items: [],
      mirrorInputCount: 0,
      firestoreLegacyInputCount: 0,
      undecryptableCount: 0,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const resp = await fetch('/api/secret-lock/items/decrypt', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      body: JSON.stringify({ docs: combined }),
      cache: 'no-store',
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        status: resp.status,
        error: data?.error || 'Gagal mendekripsi dokumen format lama (encV 1/2) melalui server.',
      };
    }
    return {
      ok: true,
      items: Array.isArray(data.items) ? (data.items as SecretVaultItem[]) : [],
      mirrorInputCount: mirrorDocs.length,
      firestoreLegacyInputCount: extraRawDocs.length,
      undecryptableCount: Number(data.undecryptableCount || 0),
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ok: false, status: 504, error: 'Batas waktu habis saat mendekripsi dokumen encV 1/2.' };
    }
    return { ok: false, status: 0, error: 'Tidak dapat terhubung ke server.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLegacyVaultMeta(): Promise<LegacyVaultMeta> {
  const snap = inspectLocalLegacyArchives();
  const localBlob = snap.hasBlobEnvelope || snap.hasLinksEnvelope;
  try {
    const resp = await fetch('/api/secret-lock/legacy-vault', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return {
        hasLegacyVault: false,
        hasLocalBlob: localBlob,
        localMirrorCount: snap.encryptedMirrorCount,
        updatedAt: null,
        rev: 0,
      };
    }
    return {
      hasLegacyVault: Boolean(data.hasLegacyVault),
      hasLocalBlob: localBlob,
      localMirrorCount: snap.encryptedMirrorCount,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
      rev: typeof data.rev === 'number' ? data.rev : 0,
    };
  } catch {
    return {
      hasLegacyVault: false,
      hasLocalBlob: localBlob,
      localMirrorCount: snap.encryptedMirrorCount,
      updatedAt: null,
      rev: 0,
    };
  }
}

export async function restoreLegacyVault(options: {
  passphrase?: string;
  oldUsername?: string;
  autoTryServerKeys?: boolean;
  useLatestCredentials?: boolean;
  includeLocalBlob?: boolean;
  skipLegacyFirestoreWrite?: boolean;
}): Promise<
  | {
      ok: true;
      items: SecretVaultItem[];
      recoveredCount: number;
      savedToFirestoreCount: number;
      persistedToFirestore: boolean;
      encryptedWithNewHash?: boolean;
      matchedMode?: string | null;
      matchedIterations?: number | null;
      testedDerivations?: number;
      budgetExhausted?: boolean;
      passesCompleted?: string[];
      sourcesChecked?: LegacySourceDiagnostic[];
      warning?: string;
    }
  | {
      ok: false;
      status: number;
      code?: string;
      testedDerivations?: number;
      budgetExhausted?: boolean;
      passesCompleted?: string[];
      sourcesChecked?: LegacySourceDiagnostic[];
      error: string;
    }
> {
  try {
    const localEnvelope =
      options.includeLocalBlob !== false ? readLocalLegacyEnvelopeByKey(VAULT_STORAGE_KEY) : null;
    const localLinksEnvelope =
      options.includeLocalBlob !== false
        ? readLocalLegacyEnvelopeByKey(VAULT_LINKS_STORAGE_KEY)
        : null;
    const resp = await fetch('/api/secret-lock/legacy-vault/restore', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      body: JSON.stringify({
        ...(options.passphrase ? { passphrase: options.passphrase } : {}),
        ...(options.oldUsername ? { oldUsername: options.oldUsername } : {}),
        ...(options.autoTryServerKeys ? { autoTryServerKeys: true } : {}),
        ...(options.useLatestCredentials ? { useLatestCredentials: true } : {}),
        ...(options.skipLegacyFirestoreWrite ? { skipLegacyEncrypt: true } : {}),
        ...(localEnvelope ? { localEnvelope } : {}),
        ...(localLinksEnvelope ? { localLinksEnvelope } : {}),
      }),
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        status: resp.status,
        code: data?.code,
        testedDerivations:
          typeof data?.testedDerivations === 'number' ? data.testedDerivations : undefined,
        budgetExhausted:
          typeof data?.budgetExhausted === 'boolean' ? data.budgetExhausted : undefined,
        passesCompleted: Array.isArray(data?.passesCompleted) ? data.passesCompleted : undefined,
        sourcesChecked: Array.isArray(data?.sourcesChecked) ? data.sourcesChecked : undefined,
        error: data?.error || 'Gagal memulihkan arsip Secret Lock lama.',
      };
    }
    const recoveredItems = Array.isArray(data.items) ? (data.items as SecretVaultItem[]) : [];
    const encryptedEntries = Array.isArray(data.encryptedEntries)
      ? (data.encryptedEntries as Array<{
          id: string;
          item: SecretVaultItem;
          doc: EncryptedSecretItemDoc;
        }>)
      : [];

    // Caller using encV 3 envelope encryption skips legacy encV 1/2 Firestore writes.
    let savedToFirestoreCount = 0;
    let persistedToFirestore = false;
    let warning: string | undefined;

    if (!options.skipLegacyFirestoreWrite && encryptedEntries.length > 0) {
      try {
        const existingDocs = await listRawSecretItemDocsFromClient(500);
        const existingIds = new Set(existingDocs.map((d) => d.id));
        const toWrite = encryptedEntries
          .filter((e) => !existingIds.has(e.id))
          .map((e) => ({ id: e.id, doc: e.doc }));
        if (toWrite.length > 0) {
          savedToFirestoreCount = await batchWriteEncryptedSecretItemDocsToClient(toWrite);
        }
        persistedToFirestore = true;
      } catch (err) {
        const info = classifySecretFirestoreError(err);
        warning = `Link berhasil dipulihkan, tetapi gagal menyimpan ke Firestore: ${info.message}`;
      }
    }

    return {
      ok: true,
      items: recoveredItems,
      recoveredCount: Number(data.recoveredCount || recoveredItems.length),
      savedToFirestoreCount,
      persistedToFirestore,
      encryptedWithNewHash:
        typeof data.encryptedWithNewHash === 'boolean' ? data.encryptedWithNewHash : undefined,
      matchedMode: typeof data.matchedMode === 'string' ? data.matchedMode : null,
      matchedIterations: typeof data.matchedIterations === 'number' ? data.matchedIterations : null,
      testedDerivations:
        typeof data?.testedDerivations === 'number' ? data.testedDerivations : undefined,
      budgetExhausted:
        typeof data?.budgetExhausted === 'boolean' ? data.budgetExhausted : undefined,
      passesCompleted: Array.isArray(data?.passesCompleted) ? data.passesCompleted : undefined,
      sourcesChecked: Array.isArray(data?.sourcesChecked) ? data.sourcesChecked : undefined,
      warning,
    };
  } catch {
    return { ok: false, status: 0, error: 'Tidak dapat terhubung ke server.' };
  }
}

export async function createSecretItem(item: SecretVaultItem): Promise<
  | { ok: true; item: SecretVaultItem; localOnly?: boolean; syncWarning?: string }
  | { ok: false; status: number; code?: string; error: string }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch('/api/secret-lock/items/encrypt', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      body: JSON.stringify({ item }),
      cache: 'no-store',
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok || !data.item || !data.doc) {
      return {
        ok: false,
        status: resp.status,
        code: data?.code,
        error: data?.error || 'Gagal mengenkripsi item Secret Lock.',
      };
    }
    const savedItem = data.item as SecretVaultItem;
    const encryptedDoc = data.doc as EncryptedSecretItemDoc;
    // Always keep AES-256-GCM encrypted backup locally (zero plaintext)
    upsertEncryptedItemMirror(savedItem.id, encryptedDoc);
    try {
      await writeEncryptedSecretItemDocToClient(savedItem.id, encryptedDoc);
      return { ok: true, item: savedItem };
    } catch (err) {
      const info = classifySecretFirestoreError(err);
      if (info.code === 'FIRESTORE_AUTH_REQUIRED') {
        return { ok: false, status: 403, code: info.code, error: info.message };
      }
      return {
        ok: true,
        item: savedItem,
        localOnly: true,
        syncWarning: `Tersimpan terenkripsi di perangkat ini dan akan disinkronkan ke Firestore saat aktif. (${info.message})`,
      };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ok: false, status: 504, error: 'Batas waktu 15 detik terlampaui saat mengenkripsi item.' };
    }
    return { ok: false, status: 0, error: 'Tidak dapat terhubung ke server.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function updateSecretItem(item: SecretVaultItem): Promise<
  | { ok: true; item: SecretVaultItem; localOnly?: boolean; syncWarning?: string }
  | { ok: false; status: number; code?: string; error: string }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch('/api/secret-lock/items/encrypt', {
      method: 'POST',
      credentials: 'same-origin',
      headers: SECRET_LOCK_HEADERS,
      body: JSON.stringify({ id: item.id, item }),
      cache: 'no-store',
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok || !data.item || !data.doc) {
      return {
        ok: false,
        status: resp.status,
        code: data?.code,
        error: data?.error || 'Gagal mengenkripsi pembaruan item Secret Lock.',
      };
    }
    const savedItem = data.item as SecretVaultItem;
    const encryptedDoc = data.doc as EncryptedSecretItemDoc;
    upsertEncryptedItemMirror(savedItem.id, encryptedDoc);
    try {
      await writeEncryptedSecretItemDocToClient(savedItem.id, encryptedDoc);
      return { ok: true, item: savedItem };
    } catch (err) {
      const info = classifySecretFirestoreError(err);
      if (info.code === 'FIRESTORE_AUTH_REQUIRED') {
        return { ok: false, status: 403, code: info.code, error: info.message };
      }
      return {
        ok: true,
        item: savedItem,
        localOnly: true,
        syncWarning: `Perubahan tersimpan terenkripsi di perangkat ini dan akan disinkronkan ke Firestore saat aktif. (${info.message})`,
      };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ok: false, status: 504, error: 'Batas waktu 15 detik terlampaui saat mengenkripsi pembaruan item.' };
    }
    return { ok: false, status: 0, error: 'Tidak dapat terhubung ke server.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteSecretItem(id: string): Promise<
  | { ok: true; localOnly?: boolean; syncWarning?: string }
  | { ok: false; status: number; code?: string; error: string }
> {
  removeEncryptedItemMirror(id);
  try {
    await deleteSecretItemDocFromClient(id);
    return { ok: true };
  } catch (err) {
    const info = classifySecretFirestoreError(err);
    if (info.code === 'FIRESTORE_AUTH_REQUIRED') {
      return { ok: false, status: 403, code: info.code, error: info.message };
    }
    return {
      ok: true,
      localOnly: true,
      syncWarning: `Item dihapus secara lokal; penghapusan di Firestore tertunda. (${info.message})`,
    };
  }
}

export async function clearAllSecretItems(): Promise<
  | { ok: true; deletedCount: number }
  | { ok: false; status: number; code?: string; error: string }
> {
  clearEncryptedItemsMirror();
  try {
    const deletedCount = await clearAllSecretItemDocsFromClient();
    return { ok: true, deletedCount };
  } catch (err) {
    const info = classifySecretFirestoreError(err);
    return {
      ok: false,
      status: info.code === 'FIRESTORE_QUOTA_EXCEEDED' ? 429 : 403,
      code: info.code,
      error: info.message,
    };
  }
}

async function deriveAesKey(material: string, saltBytes: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(material),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function hasStoredVault(): boolean {
  try {
    return Boolean(typeof window !== 'undefined' && window.localStorage.getItem(VAULT_STORAGE_KEY));
  } catch {
    return false;
  }
}

async function encryptJsonEnvelope(material: string, data: unknown): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(material, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  const envelope: EncryptedEnvelope = {
    v: 1,
    s: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
  };
  return JSON.stringify(envelope);
}

export async function saveEncryptedVault(material: string, payload: SecretVaultPayload): Promise<void> {
  const serializedVault = await encryptJsonEnvelope(material, payload);
  window.localStorage.setItem(VAULT_STORAGE_KEY, serializedVault);

  // Store all saved Secret Lock links separately in a dedicated encrypted local vault slot
  const linkRegistry = {
    version: 1,
    updatedAt: payload.updatedAt,
    entries: payload.items.map((it) => ({
      id: it.id,
      sourceUrl: it.sourceUrl,
      accountName: it.accountName,
      mediaUrls: getVaultItemMedia(it).map((m) => ({ type: m.type, url: m.url })),
      createdAt: it.createdAt,
    })),
  };
  const serializedLinks = await encryptJsonEnvelope(material, linkRegistry);
  window.localStorage.setItem(VAULT_LINKS_STORAGE_KEY, serializedLinks);
}

export async function loadEncryptedVault(material: string): Promise<SecretVaultPayload | null> {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return null;
    const envelope = JSON.parse(raw) as EncryptedEnvelope;
    if (!envelope || envelope.v !== 1 || !envelope.s || !envelope.iv || !envelope.ct) return null;
    const salt = base64ToBytes(envelope.s);
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const key = await deriveAesKey(material, salt);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      ct as unknown as BufferSource
    );
    const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as SecretVaultPayload;
    if (!parsed || typeof parsed.totpSecret !== 'string' || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function decryptJsonEnvelope<T>(material: string, raw: string | null): Promise<T | null> {
  if (!raw) return null;
  try {
    const envelope = JSON.parse(raw) as EncryptedEnvelope;
    if (!envelope || envelope.v !== 1 || !envelope.s || !envelope.iv || !envelope.ct) return null;
    const salt = base64ToBytes(envelope.s);
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const key = await deriveAesKey(material, salt);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      ct as unknown as BufferSource
    );
    return JSON.parse(new TextDecoder().decode(decrypted)) as T;
  } catch {
    return null;
  }
}

export async function savePendingTotpSecret(material: string, secretBase32: string): Promise<void> {
  const normalized = normalizeTotpSecretBase32(secretBase32);
  if (!isValidTotpSecretBase32(normalized)) return;
  try {
    const serialized = await encryptJsonEnvelope(material, {
      version: 1,
      secret: normalized,
      createdAt: new Date().toISOString(),
    });
    window.localStorage.setItem(VAULT_PENDING_TOTP_KEY, serialized);
  } catch {}
}

export async function loadPendingTotpSecret(material: string): Promise<string | null> {
  try {
    const parsed = await decryptJsonEnvelope<{ version?: number; secret?: string }>(
      material,
      window.localStorage.getItem(VAULT_PENDING_TOTP_KEY)
    );
    if (!parsed || typeof parsed.secret !== 'string') return null;
    const normalized = normalizeTotpSecretBase32(parsed.secret);
    return isValidTotpSecretBase32(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

export function clearPendingTotpSecret(): void {
  try {
    window.localStorage.removeItem(VAULT_PENDING_TOTP_KEY);
  } catch {}
}

export function destroyStoredVault(): void {
  try {
    window.localStorage.removeItem(VAULT_STORAGE_KEY);
    window.localStorage.removeItem(VAULT_LINKS_STORAGE_KEY);
    window.localStorage.removeItem(VAULT_PENDING_TOTP_KEY);
    window.localStorage.removeItem(VAULT_BACKEND_MIGRATED_KEY);
    window.localStorage.removeItem(VAULT_LOCAL_DIRTY_KEY);
  } catch {}
  revokeAllVaultObjectUrls();
  void clearSecretVaultMediaCache();
  void clearLocalVideoStore();
}

// ---------- Zero-Knowledge Encrypted Backend Vault Sync ----------

export function isVaultBackendMigrated(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(VAULT_BACKEND_MIGRATED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setVaultBackendMigrated(migrated = true): void {
  try {
    if (migrated) {
      window.localStorage.setItem(VAULT_BACKEND_MIGRATED_KEY, '1');
    } else {
      window.localStorage.removeItem(VAULT_BACKEND_MIGRATED_KEY);
    }
  } catch {}
}

export function isVaultLocalDirty(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(VAULT_LOCAL_DIRTY_KEY) === '1';
  } catch {
    return false;
  }
}

export function setVaultLocalDirty(dirty: boolean): void {
  try {
    if (dirty) {
      window.localStorage.setItem(VAULT_LOCAL_DIRTY_KEY, '1');
    } else {
      window.localStorage.removeItem(VAULT_LOCAL_DIRTY_KEY);
    }
  } catch {}
}

export async function encryptVaultPayload(
  material: string,
  payload: SecretVaultPayload
): Promise<EncryptedEnvelope> {
  const serialized = await encryptJsonEnvelope(material, payload);
  return JSON.parse(serialized) as EncryptedEnvelope;
}

export async function decryptVaultPayload(
  material: string,
  envelope: EncryptedEnvelope | null | undefined
): Promise<SecretVaultPayload | null> {
  if (!envelope || envelope.v !== 1 || !envelope.s || !envelope.iv || !envelope.ct) return null;
  const parsed = await decryptJsonEnvelope<SecretVaultPayload>(material, JSON.stringify(envelope));
  if (!parsed || !Array.isArray(parsed.items)) return null;
  return {
    version: 1,
    totpSecret: typeof parsed.totpSecret === 'string' ? parsed.totpSecret : 'server-managed',
    items: parsed.items,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
  };
}

function stripLargeInlineImagesForBackend(payload: SecretVaultPayload): {
  payload: SecretVaultPayload;
  strippedCount: number;
} {
  let strippedCount = 0;
  const cleanItems: SecretVaultItem[] = payload.items.map((it) => {
    const keepUrl = (u: string) => {
      if (isSafeRasterDataUrl(u) && u.length > 2_000) {
        strippedCount += 1;
        return false;
      }
      return true;
    };

    const nextMedia = Array.isArray(it.media)
      ? it.media
          .filter((m) => keepUrl(m.url))
          .map((m) =>
            m.poster && isSafeRasterDataUrl(m.poster) && m.poster.length > 2_000
              ? { ...m, poster: undefined }
              : m
          )
      : undefined;
    const nextImageUrls = Array.isArray(it.imageUrls) ? it.imageUrls.filter(keepUrl) : undefined;
    const nextImageUrl =
      it.imageUrl && isSafeRasterDataUrl(it.imageUrl) && it.imageUrl.length > 2_000
        ? (nextMedia?.[0]?.url || nextImageUrls?.[0] || '')
        : it.imageUrl;

    return {
      ...it,
      imageUrl: nextImageUrl,
      ...(nextImageUrls ? { imageUrls: nextImageUrls } : {}),
      ...(nextMedia ? { media: nextMedia } : {}),
    };
  });

  return {
    payload: {
      ...payload,
      items: cleanItems,
    },
    strippedCount,
  };
}

export function mergeVaultItems(
  primaryItems: SecretVaultItem[],
  secondaryItems: SecretVaultItem[]
): SecretVaultItem[] {
  const seenIds = new Set<string>();
  const merged: SecretVaultItem[] = [];
  for (const item of primaryItems) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    merged.push(item);
  }
  for (const item of secondaryItems) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    merged.push(item);
  }
  return merged;
}

export async function fetchBackendEncryptedVault(vaultToken: string): Promise<
  | { ok: true; envelope: EncryptedEnvelope | null; updatedAt: string | null; rev: number }
  | { ok: false; statusCode: number; code?: string; error: string }
> {
  try {
    const resp = await fetch('/api/otp/vault', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${vaultToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        statusCode: resp.status,
        code: data?.code,
        error: data?.error || 'Gagal memuat vault terenkripsi dari server.',
      };
    }
    return {
      ok: true,
      envelope: (data.envelope as EncryptedEnvelope | null) ?? null,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
      rev: typeof data.rev === 'number' ? data.rev : 0,
    };
  } catch {
    return {
      ok: false,
      statusCode: 0,
      error: 'Tidak dapat terhubung ke server untuk memuat vault.',
    };
  }
}

export async function saveBackendEncryptedVault(
  vaultToken: string,
  material: string,
  payload: SecretVaultPayload
): Promise<
  | { ok: true; updatedAt: string; rev: number; persistedToCloud: boolean; strippedInlineImages: number }
  | { ok: false; statusCode: number; code?: string; error: string }
> {
  try {
    let strippedInlineImages = 0;
    let envelope = await encryptVaultPayload(material, payload);

    if (JSON.stringify(envelope).length > VAULT_BACKEND_MAX_ENVELOPE_BYTES) {
      const trimmed = stripLargeInlineImagesForBackend(payload);
      strippedInlineImages = trimmed.strippedCount;
      envelope = await encryptVaultPayload(material, trimmed.payload);
    }

    const resp = await fetch('/api/otp/vault', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${vaultToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ envelope }),
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        statusCode: resp.status,
        code: data?.code,
        error: data?.error || 'Gagal menyimpan vault terenkripsi ke server.',
      };
    }
    return {
      ok: true,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
      rev: typeof data.rev === 'number' ? data.rev : 1,
      persistedToCloud: Boolean(data.persistedToCloud),
      strippedInlineImages,
    };
  } catch {
    return {
      ok: false,
      statusCode: 0,
      error: 'Tidak dapat terhubung ke server saat menyimpan vault.',
    };
  }
}

// ---------- RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30s period) via Web Crypto ----------

export function generateTotpSecretBase32(byteLength = 20): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function normalizeTotpSecretBase32(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
}

export function isValidTotpSecretBase32(raw: string): boolean {
  const clean = normalizeTotpSecretBase32(raw);
  return clean.length >= 16 && clean.length <= 128;
}

export function formatTotpSecretGroups(raw: string): string {
  const clean = normalizeTotpSecretBase32(raw);
  return clean.replace(/(.{4})(?=.)/g, '$1 ');
}

function base32ToBytes(b32: string): Uint8Array {
  const clean = normalizeTotpSecretBase32(b32);
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function computeTotpAtCounter(secretBase32: string, counter: number): Promise<string> {
  const keyBytes = base32ToBytes(secretBase32);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, counterBuf));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 1_000_000).padStart(6, '0');
}

export function computeTotpRemainingSeconds(nowMs = Date.now()): number {
  return 30 - (Math.floor(nowMs / 1000) % 30);
}

export async function getTotpClockOffsetMs(): Promise<number | null> {
  try {
    const reqStart = Date.now();
    const resp = await fetch('/api/health', {
      method: 'HEAD',
      cache: 'no-store',
    });
    const reqEnd = Date.now();
    const dateHeader = resp.headers.get('date');
    if (!dateHeader) return null;
    const serverMs = Date.parse(dateHeader);
    if (!Number.isFinite(serverMs)) return null;
    const midpoint = Math.round((reqStart + reqEnd) / 2);
    return serverMs - midpoint;
  } catch {
    return null;
  }
}

export async function verifyTotpCode(
  secretBase32: string,
  inputCode: string,
  windowSteps = 2,
  nowMs = Date.now()
): Promise<boolean> {
  const normalizedSecret = normalizeTotpSecretBase32(secretBase32);
  const clean = String(inputCode || '').replace(/\D/g, '');
  if (clean.length !== 6 || !isValidTotpSecretBase32(normalizedSecret)) return false;
  const currentCounter = Math.floor(nowMs / 1000 / 30);
  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const candidate = await computeTotpAtCounter(normalizedSecret, currentCounter + offset);
    if (timingSafeEqualHex(candidate, clean)) return true;
  }
  return false;
}

export function buildOtpAuthUri(
  secretBase32: string,
  label = SECRET_LOCK_TOTP_ACCOUNT,
  issuer = 'SecretLock'
): string {
  const cleanSecret = normalizeTotpSecretBase32(secretBase32);
  const encIssuer = encodeURIComponent(issuer);
  const encAccount = encodeURIComponent(label);
  return `otpauth://totp/${encIssuer}:${encAccount}?secret=${encodeURIComponent(cleanSecret)}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`;
}

// ---------- Safe External URL Validation & Social Source Detection ----------

export function sanitizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface ParsedSocialSource {
  safeUrl: string;
  platform: SocialPlatform;
  accountName: string;
  hostname: string;
  platformLabel: string;
}

const IG_RESERVED = new Set([
  'p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts', 'direct', 'about', 'developer', 'share',
]);
const X_RESERVED = new Set([
  'i', 'home', 'explore', 'search', 'messages', 'notifications', 'settings', 'compose', 'hashtag', 'intent', 'share', 'media', 'ext_tw_video_thumb', 'tweet_video_thumb', 'card_img', 'profile_images', 'profile_banners',
]);

export function parseSocialSourceUrl(rawUrl: string): ParsedSocialSource | null {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return null;

  let parsed: URL;
  try {
    parsed = new URL(safeUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^mobile\./, '');
  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  // Instagram
  if (
    host === 'instagram.com' ||
    host === 'instagr.am' ||
    host === 'ddinstagram.com' ||
    host === 'kkinstagram.com' ||
    host.endsWith('.cdninstagram.com')
  ) {
    const first = segments[0] || '';
    let handle = '';
    if (first && !IG_RESERVED.has(first.toLowerCase()) && /^[a-z0-9._]{1,40}$/i.test(first)) {
      handle = `@${first.replace(/^@/, '')}`;
    } else if (first && !IG_RESERVED.has(first.toLowerCase()) && segments[1]) {
      handle = `@${first.replace(/^@/, '')}`;
    }
    return {
      safeUrl,
      platform: 'instagram',
      accountName: handle || 'Instagram',
      hostname: host,
      platformLabel: 'Instagram',
    };
  }

  // Threads
  if (host === 'threads.net' || host === 'threads.com') {
    const first = segments.find((s) => s.startsWith('@')) || '';
    const handle = first && /^@[a-z0-9._]{1,40}$/i.test(first) ? first : '';
    return {
      safeUrl,
      platform: 'threads',
      accountName: handle || 'Threads',
      hostname: host,
      platformLabel: 'Threads',
    };
  }

  // X (formerly Twitter)
  if (
    host === 'x.com' ||
    host === 'twitter.com' ||
    host === 'fxtwitter.com' ||
    host === 'vxtwitter.com' ||
    host === 'fixupx.com' ||
    host === 'fixvx.com' ||
    host === 't.co' ||
    host === 'pbs.twimg.com'
  ) {
    const first = segments[0] || '';
    const handle =
      first && !X_RESERVED.has(first.toLowerCase()) && /^[a-z0-9_]{1,25}$/i.test(first)
        ? `@${first.replace(/^@/, '')}`
        : '';
    return {
      safeUrl,
      platform: 'x',
      accountName: handle || 'X',
      hostname: host,
      platformLabel: 'X',
    };
  }

  // Generic Website
  return {
    safeUrl,
    platform: 'website',
    accountName: host,
    hostname: host,
    platformLabel: 'Website',
  };
}

// ---------- Multi-Image & Social Post Resolver Helpers ----------

export interface ResolvedSocialImageItem {
  url: string;
  proxyUrl: string;
  width?: number;
  height?: number;
  alt?: string;
}

export interface ResolvedSocialPostResponse {
  ok: boolean;
  platform: SocialPlatform;
  accountName: string;
  title: string;
  caption: string;
  sourceUrl: string;
  images: ResolvedSocialImageItem[];
  warning?: string;
}

export interface ExtractSocialMediaResponse {
  ok: boolean;
  media: VaultMediaItem[];
  platform: SocialPlatform;
  accountName: string;
  caption: string;
  sourceUrl: string;
  comments?: VaultCommentItem[];
  error?: string;
}

const ALLOWED_EXTRACT_DOMAINS = [
  'instagram.com',
  'threads.net',
  'threads.com',
  'x.com',
  'twitter.com',
] as const;

export function isAllowedSocialExtractUrl(rawUrl: string): boolean {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase().trim().replace(/\.$/, '');
    return ALLOWED_EXTRACT_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function isSafeRasterDataUrl(rawUrl: string): boolean {
  return /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawUrl.trim());
}

export function isLocalVideoRefUrl(rawUrl: string): boolean {
  return /^idb-video:\/\/[a-z0-9_-]+$/i.test(String(rawUrl || '').trim());
}

export function isHlsVideoUrl(rawUrl: string): boolean {
  const s = String(rawUrl || '').trim();
  if (!s || isSafeRasterDataUrl(s) || isLocalVideoRefUrl(s)) return false;
  try {
    return /\.m3u8(\?|$)/i.test(new URL(s).pathname) || /\.m3u8(\?|&|$)/i.test(s);
  } catch {
    return /\.m3u8(\?|&|$)/i.test(s);
  }
}

export function isDirectVideoUrl(rawUrl: string): boolean {
  const s = String(rawUrl || '').trim();
  if (!s || isSafeRasterDataUrl(s)) return false;
  if (isLocalVideoRefUrl(s)) return true;
  try {
    const parsed = new URL(s);
    return /\.(mp4|webm|mov|m4v|m3u8)(\?|$)/i.test(parsed.pathname) || isHlsVideoUrl(s);
  } catch {
    return /\.(mp4|webm|mov|m4v|m3u8)(\?|&|$)/i.test(s);
  }
}

function sanitizeMediaItemUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (isSafeRasterDataUrl(trimmed)) return trimmed;
  if (isLocalVideoRefUrl(trimmed)) return trimmed;
  return sanitizeExternalUrl(trimmed);
}

export function getVaultItemMedia(
  item: Pick<SecretVaultItem, 'imageUrl' | 'imageUrls' | 'media'>
): VaultMediaItem[] {
  const out: VaultMediaItem[] = [];
  const seen = new Set<string>();

  if (Array.isArray(item.media) && item.media.length > 0) {
    for (const m of item.media) {
      const safeUrl = sanitizeMediaItemUrl(m?.url || '');
      if (!safeUrl || seen.has(safeUrl)) continue;
      seen.add(safeUrl);
      const safePoster = m?.poster ? sanitizeMediaItemUrl(m.poster) : null;
      const format =
        m?.format === 'hls' || m?.format === 'mp4'
          ? m.format
          : m?.type === 'video' && isHlsVideoUrl(safeUrl)
          ? 'hls'
          : undefined;
      out.push({
        type: m?.type === 'video' ? 'video' : 'image',
        url: safeUrl,
        ...(format ? { format } : {}),
        ...(safePoster ? { poster: safePoster } : {}),
        ...(m?.width && m.width > 0 ? { width: m.width } : {}),
        ...(m?.height && m.height > 0 ? { height: m.height } : {}),
      });
    }
    return out;
  }

  const rawList =
    Array.isArray(item.imageUrls) && item.imageUrls.length > 0
      ? item.imageUrls
      : item.imageUrl
      ? [item.imageUrl]
      : [];

  for (const raw of rawList) {
    const safeUrl = sanitizeMediaItemUrl(String(raw || ''));
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    const isHls = isHlsVideoUrl(safeUrl);
    const isVideo = isHls || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(safeUrl);
    out.push({
      type: isVideo ? 'video' : 'image',
      url: safeUrl,
      ...(isVideo ? { format: isHls ? 'hls' : 'mp4' } : {}),
    });
  }
  return out;
}

export function getVaultItemImages(item: Pick<SecretVaultItem, 'imageUrl' | 'imageUrls' | 'media'>): string[] {
  return getVaultItemMedia(item).map((m) => m.url);
}

export function isDirectImagePath(rawUrl: string): boolean {
  if (isSafeRasterDataUrl(rawUrl)) return true;
  try {
    const parsed = new URL(rawUrl);
    return /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(parsed.pathname) || parsed.hostname.toLowerCase() === 'pbs.twimg.com';
  } catch {
    return false;
  }
}

export function isLikelySocialPostPageUrl(rawUrl: string): boolean {
  if (isSafeRasterDataUrl(rawUrl)) return false;
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe || isDirectImagePath(safe)) return false;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^mobile\./, '');
    return (
      host === 'instagram.com' ||
      host === 'instagr.am' ||
      host === 'ddinstagram.com' ||
      host === 'kkinstagram.com' ||
      host === 'threads.net' ||
      host === 'threads.com' ||
      host === 'x.com' ||
      host === 'twitter.com' ||
      host === 'fxtwitter.com' ||
      host === 'vxtwitter.com' ||
      host === 'fixupx.com' ||
      host === 'fixvx.com' ||
      host === 't.co'
    );
  } catch {
    return false;
  }
}

const CORP_BLOCKED_CDN_SUFFIXES = ['.cdninstagram.com', '.fbcdn.net', '.fna.fbcdn.net', '.fbsbx.com'];
const PROXY_ALLOWED_EXACT = new Set([
  'pbs.twimg.com',
  'ton.twimg.com',
  'video.twimg.com',
  'abs.twimg.com',
  'i.imgur.com',
  'i.redd.it',
  'preview.redd.it',
  'external-preview.redd.it',
  'instagram.com',
  'www.instagram.com',
  'threads.net',
  'www.threads.net',
  'threads.com',
  'www.threads.com',
]);
const PROXY_ALLOWED_SUFFIXES = [
  ...CORP_BLOCKED_CDN_SUFFIXES,
  '.twimg.com',
  '.pinimg.com',
  '.threads.net',
  '.threads.com',
  '.instagram.com',
];

export function isSocialCdnNeedingProxy(rawUrl: string): boolean {
  if (isSafeRasterDataUrl(rawUrl)) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return CORP_BLOCKED_CDN_SUFFIXES.some((s) => host.endsWith(s));
  } catch {
    return false;
  }
}

export function isSocialCdnProxyEligible(rawUrl: string): boolean {
  if (isSafeRasterDataUrl(rawUrl)) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (PROXY_ALLOWED_EXACT.has(host)) return true;
    return PROXY_ALLOWED_SUFFIXES.some((s) => host.endsWith(s));
  } catch {
    return false;
  }
}

export function buildSocialProxyUrl(rawUrl: string): string {
  return `/api/img?url=${encodeURIComponent(rawUrl)}`;
}

export function buildSocialVideoProxyUrl(rawUrl: string): string {
  return `/api/video?url=${encodeURIComponent(rawUrl)}`;
}

export function buildSocialHlsProxyUrl(rawUrl: string): string {
  return `/api/hls?url=${encodeURIComponent(rawUrl)}`;
}

export function buildSocialDownloadUrl(rawUrl: string, filename: string): string {
  return `/api/img?url=${encodeURIComponent(rawUrl)}&download=1&filename=${encodeURIComponent(filename)}`;
}

export function buildSocialVideoDownloadUrl(rawUrl: string, filename: string): string {
  return `/api/video?url=${encodeURIComponent(rawUrl)}&download=1&filename=${encodeURIComponent(filename)}`;
}

/**
 * Extracts a safe YouTube video ID and returns the official privacy-enhanced embed URL.
 */
export function getYoutubeEmbedUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v') || '';
      } else {
        const match = parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/i);
        if (match?.[1]) videoId = match[1];
      }
    }

    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
    return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&playsinline=1`;
  } catch {
    return null;
  }
}

export async function extractSocialPostMedia(
  rawUrl: string,
  signal?: AbortSignal
): Promise<ExtractSocialMediaResponse> {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) {
    return {
      ok: false,
      media: [],
      platform: 'website',
      accountName: '',
      caption: '',
      sourceUrl: '',
      error: 'Format URL tidak valid. Gunakan link diawali https:// atau http://.',
    };
  }

  if (!isAllowedSocialExtractUrl(safe)) {
    return {
      ok: false,
      media: [],
      platform: 'website',
      accountName: '',
      caption: '',
      sourceUrl: safe,
      error:
        'Domain tidak didukung. Hanya link dari instagram.com, threads.net, threads.com, x.com, atau twitter.com yang diterima.',
    };
  }

  const resp = await fetch(`/api/extract?url=${encodeURIComponent(safe)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  const parsedBody = (await resp.json().catch(() => null)) as ExtractSocialMediaResponse | null;
  if (parsedBody && Array.isArray(parsedBody.media)) {
    return {
      ok: Boolean(parsedBody.ok && parsedBody.media.length > 0),
      media: parsedBody.media,
      platform: parsedBody.platform || parseSocialSourceUrl(safe)?.platform || 'website',
      accountName: parsedBody.accountName || parseSocialSourceUrl(safe)?.accountName || '',
      caption: typeof parsedBody.caption === 'string' ? parsedBody.caption.trim() : '',
      sourceUrl: parsedBody.sourceUrl || safe,
      comments: Array.isArray(parsedBody.comments) ? parsedBody.comments : [],
      ...(parsedBody.error ? { error: parsedBody.error } : {}),
    };
  }

  throw new Error(`HTTP ${resp.status}`);
}

export async function resolveSocialPostMedia(
  rawUrl: string,
  signal?: AbortSignal
): Promise<ResolvedSocialPostResponse> {
  const extracted = await extractSocialPostMedia(rawUrl, signal);
  return {
    ok: extracted.ok,
    platform: extracted.platform,
    accountName: extracted.accountName,
    title: '',
    caption: extracted.caption || '',
    sourceUrl: extracted.sourceUrl,
    images: extracted.media
      .filter((m) => m.type === 'image')
      .map((m) => ({
        url: m.url,
        proxyUrl: buildSocialProxyUrl(m.url),
        width: m.width,
        height: m.height,
      })),
    ...(extracted.error ? { warning: extracted.error } : {}),
  };
}

const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB source file limit
const MAX_COMPRESSED_SIDE = 1280;

export async function compressUploadedImageFile(file: File): Promise<VaultMediaItem> {
  if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
    throw new Error('Format file tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran file terlalu besar (maksimal 10 MB per gambar).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  if (!isSafeRasterDataUrl(rawDataUrl)) {
    throw new Error('Data gambar tidak valid.');
  }

  // Keep small animated GIFs intact as long as they fit safely in localStorage
  if (file.type === 'image/gif' && rawDataUrl.length < 700_000) {
    return { type: 'image', url: rawDataUrl };
  }

  return new Promise<VaultMediaItem>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const natW = img.naturalWidth || 1;
        const natH = img.naturalHeight || 1;
        const scale = Math.min(1, MAX_COMPRESSED_SIDE / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ type: 'image', url: rawDataUrl, width: natW, height: natH });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let compressed = canvas.toDataURL('image/webp', 0.8);
        if (!compressed.startsWith('data:image/webp')) {
          compressed = canvas.toDataURL('image/jpeg', 0.8);
        }
        resolve({
          type: 'image',
          url: isSafeRasterDataUrl(compressed) ? compressed : rawDataUrl,
          width: targetW,
          height: targetH,
        });
      } catch {
        resolve({ type: 'image', url: rawDataUrl });
      }
    };
    img.onerror = () => resolve({ type: 'image', url: rawDataUrl });
    img.src = rawDataUrl;
  });
}

// ---------- Dedicated Browser Media Cache (quota saver) & Direct Downloader ----------

const sessionObjectUrlMap = new Map<string, string>();
const inflightMediaCacheMap = new Map<string, Promise<{ blob: Blob; contentType: string } | null>>();
const inflightVideoCacheMap = new Map<string, Promise<string | null>>();

function setBoundedSessionObjectUrl(key: string, objUrl: string): void {
  if (sessionObjectUrlMap.has(key)) {
    sessionObjectUrlMap.delete(key);
  }
  sessionObjectUrlMap.set(key, objUrl);
  while (sessionObjectUrlMap.size > MAX_LIVE_OBJECT_URLS) {
    const oldestKey = sessionObjectUrlMap.keys().next().value;
    if (!oldestKey) break;
    const oldestUrl = sessionObjectUrlMap.get(oldestKey);
    sessionObjectUrlMap.delete(oldestKey);
    if (oldestUrl && oldestUrl !== objUrl) {
      try {
        URL.revokeObjectURL(oldestUrl);
      } catch {}
    }
  }
}

function getCacheFetchUrl(rawUrl: string, useProxyFallback = false): string {
  if (useProxyFallback && isSocialCdnProxyEligible(rawUrl)) {
    return buildSocialProxyUrl(rawUrl);
  }
  return rawUrl;
}

function getVideoCacheFetchUrl(rawUrl: string, useProxyFallback = false): string {
  if (useProxyFallback && isSocialCdnNeedingProxy(rawUrl)) {
    return buildSocialVideoProxyUrl(rawUrl);
  }
  return rawUrl;
}

export function revokeAllVaultObjectUrls(): void {
  for (const objUrl of sessionObjectUrlMap.values()) {
    try {
      URL.revokeObjectURL(objUrl);
    } catch {}
  }
  sessionObjectUrlMap.clear();
}

export async function clearSecretVaultMediaCache(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    await window.caches.delete(VAULT_MEDIA_CACHE_NAME);
  } catch {}
}

async function pruneVaultCacheIfNeeded(cache: Cache): Promise<void> {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_CACHED_MEDIA_ENTRIES) return;
    const toRemove = keys.length - MAX_CACHED_MEDIA_ENTRIES;
    for (let i = 0; i < toRemove; i++) {
      await cache.delete(keys[i]);
    }
  } catch {}
}

async function getOrStoreMediaBlob(rawUrl: string): Promise<{ blob: Blob; contentType: string } | null> {
  if (!rawUrl) return null;

  if (isSafeRasterDataUrl(rawUrl)) {
    const resp = await fetch(rawUrl);
    const blob = await resp.blob();
    return { blob, contentType: blob.type || 'image/webp' };
  }

  const cacheKeyUrl = getCacheFetchUrl(rawUrl);
  const existingInflight = inflightMediaCacheMap.get(cacheKeyUrl);
  if (existingInflight) return existingInflight;

  const work = (async (): Promise<{ blob: Blob; contentType: string } | null> => {
    const canUseCache = typeof window !== 'undefined' && 'caches' in window;

    if (canUseCache) {
      try {
        const cache = await window.caches.open(VAULT_MEDIA_CACHE_NAME);
        const cached = await cache.match(cacheKeyUrl);
        if (cached && cached.ok) {
          const blob = await cached.blob();
          if (blob.size > 0) {
            return { blob, contentType: cached.headers.get('content-type') || blob.type || '' };
          }
        }

        const resp = await fetch(cacheKeyUrl, {
          method: 'GET',
          credentials: 'same-origin',
        });
        if (!resp.ok) return null;
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (
          contentType.includes('svg') ||
          contentType.includes('text/html') ||
          contentType.includes('application/json')
        ) {
          return null;
        }

        const contentLen = Number(resp.headers.get('content-length') || 0);
        const clone = contentLen <= MAX_CACHE_FILE_BYTES ? resp.clone() : null;
        const blob = await resp.blob();
        if (blob.size === 0) return null;

        if (clone && blob.size <= MAX_CACHE_FILE_BYTES) {
          try {
            await cache.put(cacheKeyUrl, clone);
            await pruneVaultCacheIfNeeded(cache);
          } catch {}
        }
        return { blob, contentType: contentType || blob.type || '' };
      } catch {
        return null;
      }
    }

    try {
      const resp = await fetch(cacheKeyUrl, { method: 'GET' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      if (blob.size === 0) return null;
      return { blob, contentType: resp.headers.get('content-type') || blob.type || '' };
    } catch {
      return null;
    }
  })();

  inflightMediaCacheMap.set(cacheKeyUrl, work);
  try {
    return await work;
  } finally {
    inflightMediaCacheMap.delete(cacheKeyUrl);
  }
}

export async function getCachedMediaObjectUrl(rawUrl: string): Promise<string | null> {
  if (!rawUrl || isSafeRasterDataUrl(rawUrl)) return rawUrl || null;
  const existing = sessionObjectUrlMap.get(rawUrl);
  if (existing) return existing;

  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(VAULT_MEDIA_CACHE_NAME);
    const hit = await cache.match(getCacheFetchUrl(rawUrl));
    if (!hit || !hit.ok) return null;
    const blob = await hit.blob();
    if (blob.size === 0) return null;
    const objUrl = URL.createObjectURL(blob);
    setBoundedSessionObjectUrl(rawUrl, objUrl);
    return objUrl;
  } catch {
    return null;
  }
}

export async function cacheSingleVaultMediaUrl(rawUrl: string): Promise<string | null> {
  if (!rawUrl || isSafeRasterDataUrl(rawUrl)) return rawUrl || null;
  const existing = sessionObjectUrlMap.get(rawUrl);
  if (existing) return existing;
  const stored = await getOrStoreMediaBlob(rawUrl);
  if (!stored) return null;
  const objUrl = URL.createObjectURL(stored.blob);
  setBoundedSessionObjectUrl(rawUrl, objUrl);
  return objUrl;
}

/**
 * Checks browser Cache API for an already-saved video body (0 bytes of internet quota on replay).
 */
export async function getCachedVideoObjectUrl(rawUrl: string): Promise<string | null> {
  if (
    !rawUrl ||
    !/^https?:\/\//i.test(rawUrl.trim()) ||
    isHlsVideoUrl(rawUrl) ||
    isLocalVideoRefUrl(rawUrl) ||
    isSafeRasterDataUrl(rawUrl)
  ) {
    return null;
  }
  const mapKey = `video:${rawUrl}`;
  const existing = sessionObjectUrlMap.get(mapKey);
  if (existing) return existing;

  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(VAULT_MEDIA_CACHE_NAME);
    const cacheKeyUrl = getVideoCacheFetchUrl(rawUrl);
    const hit = await cache.match(cacheKeyUrl);
    if (!hit || !hit.ok) return null;
    const blob = await hit.blob();
    if (blob.size === 0) return null;
    const objUrl = URL.createObjectURL(blob);
    setBoundedSessionObjectUrl(mapKey, objUrl);
    return objUrl;
  } catch {
    return null;
  }
}

/**
 * Downloads & saves an opened MP4 video into the browser Cache API so replaying it
 * uses 0 bytes of mobile/internet quota. Skips HLS playlists and oversized files (>60 MB).
 */
export async function cacheSingleVaultVideoUrl(rawUrl: string): Promise<string | null> {
  if (
    !rawUrl ||
    !/^https?:\/\//i.test(rawUrl.trim()) ||
    isHlsVideoUrl(rawUrl) ||
    isLocalVideoRefUrl(rawUrl) ||
    isSafeRasterDataUrl(rawUrl)
  ) {
    return null;
  }
  const mapKey = `video:${rawUrl}`;
  const existing = sessionObjectUrlMap.get(mapKey);
  if (existing) return existing;
  if (inflightVideoCacheMap.has(rawUrl)) {
    return inflightVideoCacheMap.get(rawUrl)!;
  }

  const work = (async (): Promise<string | null> => {
    if (typeof window === 'undefined' || !('caches' in window)) return null;
    try {
      const cache = await window.caches.open(VAULT_MEDIA_CACHE_NAME);
      const cacheKeyUrl = getVideoCacheFetchUrl(rawUrl);
      const cached = await cache.match(cacheKeyUrl);
      if (cached && cached.ok) {
        const blob = await cached.blob();
        if (blob.size > 0) {
          const objUrl = URL.createObjectURL(blob);
          setBoundedSessionObjectUrl(mapKey, objUrl);
          return objUrl;
        }
      }

      const resp = await fetch(cacheKeyUrl, {
        method: 'GET',
        credentials: 'same-origin',
      });
      if (!resp.ok) return null;
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (
        contentType.includes('text/html') ||
        contentType.includes('application/json') ||
        contentType.includes('mpegurl')
      ) {
        return null;
      }
      const contentLen = Number(resp.headers.get('content-length') || 0);
      if (contentLen > MAX_CACHE_FILE_BYTES) return null;

      const clone = resp.clone();
      const blob = await resp.blob();
      if (blob.size === 0 || blob.size > MAX_CACHE_FILE_BYTES) return null;

      try {
        await cache.put(cacheKeyUrl, clone);
        await pruneVaultCacheIfNeeded(cache);
      } catch {}

      const objUrl = URL.createObjectURL(blob);
      setBoundedSessionObjectUrl(mapKey, objUrl);
      return objUrl;
    } catch {
      return null;
    } finally {
      inflightVideoCacheMap.delete(rawUrl);
    }
  })();

  inflightVideoCacheMap.set(rawUrl, work);
  return work;
}

export async function warmSecretVaultMediaCache(
  items: SecretVaultItem[],
  signal?: AbortSignal
): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    for (const m of getVaultItemMedia(item)) {
      // Cache thumbnails/posters only directly from source (never force proxy, never bulk-cache videos)
      if (m.type === 'image' && m.url && !isSafeRasterDataUrl(m.url) && !seen.has(m.url)) {
        seen.add(m.url);
        urls.push(m.url);
      }
      if (m.poster && !isSafeRasterDataUrl(m.poster) && !seen.has(m.poster)) {
        seen.add(m.poster);
        urls.push(m.poster);
      }
    }
  }

  const queue = urls.slice(0, MAX_CACHED_MEDIA_ENTRIES);
  if (queue.length === 0) return;

  let cache: Cache | null = null;
  try {
    cache = await window.caches.open(VAULT_MEDIA_CACHE_NAME);
  } catch {
    return;
  }

  let cursor = 0;
  const workerCount = Math.min(3, queue.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < queue.length) {
      if (signal?.aborted) return;
      const url = queue[cursor++];
      if (!url) continue;
      try {
        const hit = await cache!.match(getCacheFetchUrl(url, false));
        if (hit && hit.ok) continue;
        await getOrStoreMediaBlob(url);
      } catch {}
    }
  });
  await Promise.all(workers);
}

function extensionFromMimeOrUrl(contentType: string, rawUrl: string, mediaType: 'image' | 'video'): string {
  const mime = contentType.toLowerCase();
  if (mime.includes('video/mp4')) return 'mp4';
  if (mime.includes('video/webm')) return 'webm';
  if (mime.includes('video/quicktime')) return 'mov';
  if (mime.includes('image/jpeg') || mime.includes('image/jpg')) return 'jpg';
  if (mime.includes('image/png')) return 'png';
  if (mime.includes('image/webp')) return 'webp';
  if (mime.includes('image/gif')) return 'gif';

  try {
    const extMatch = new URL(rawUrl).pathname.match(/\.(mp4|webm|mov|jpe?g|png|webp|gif)$/i);
    if (extMatch?.[1]) return extMatch[1].toLowerCase().replace('jpeg', 'jpg');
  } catch {}
  return mediaType === 'video' ? 'mp4' : 'jpg';
}

function triggerAnchorDownload(href: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

// ---------- Isolated IndexedDB Video Storage (large manual uploads, wiped on Reset / "delete") ----------

const VIDEO_IDB_NAME = 'secret-lock-videos-v1';
const VIDEO_IDB_STORE = 'videos';
const ALLOWED_VIDEO_UPLOAD_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']);
const MAX_VIDEO_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB local IndexedDB limit

function openVideoIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(VIDEO_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VIDEO_IDB_STORE)) {
          db.createObjectStore(VIDEO_IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearLocalVideoStore(): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const db = await openVideoIdb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(VIDEO_IDB_STORE, 'readwrite');
      tx.objectStore(VIDEO_IDB_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {}
}

export async function deleteLocalVideoFile(refUrl: string): Promise<void> {
  if (!isLocalVideoRefUrl(refUrl)) return;
  const id = refUrl.replace(/^idb-video:\/\//i, '');
  const objUrl = sessionObjectUrlMap.get(refUrl);
  if (objUrl) {
    try {
      URL.revokeObjectURL(objUrl);
    } catch {}
    sessionObjectUrlMap.delete(refUrl);
  }
  const db = await openVideoIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(VIDEO_IDB_STORE, 'readwrite');
      tx.objectStore(VIDEO_IDB_STORE).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function saveLocalVideoFile(file: File): Promise<VaultMediaItem> {
  const mime = (file.type || '').toLowerCase();
  const extOk = /\.(mp4|webm|mov|m4v)$/i.test(file.name || '');
  if (!ALLOWED_VIDEO_UPLOAD_TYPES.has(mime) && !extOk) {
    throw new Error('Format video tidak didukung. Gunakan file MP4, WebM, MOV, atau M4V.');
  }
  if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
    throw new Error('Ukuran video terlalu besar (maksimal 500 MB per file).');
  }
  const db = await openVideoIdb();
  if (!db) {
    throw new Error('Penyimpanan video lokal tidak tersedia di browser ini.');
  }

  const id = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const refUrl = `idb-video://${id}`;
  const storedMime = mime && mime.startsWith('video/') ? mime : 'video/mp4';

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(VIDEO_IDB_STORE, 'readwrite');
    tx.objectStore(VIDEO_IDB_STORE).put({
      id,
      blob: file,
      type: storedMime,
      name: file.name || `${id}.mp4`,
      createdAt: new Date().toISOString(),
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(new Error('Gagal menyimpan video ke penyimpanan lokal (ruang mungkin penuh).'));
    };
  });

  // Prime in-memory object URL so preview plays instantly
  const objUrl = URL.createObjectURL(file);
  sessionObjectUrlMap.set(refUrl, objUrl);

  return { type: 'video', url: refUrl };
}

export async function getLocalVideoBlob(refUrl: string): Promise<{ blob: Blob; contentType: string } | null> {
  if (!isLocalVideoRefUrl(refUrl)) return null;
  const id = refUrl.replace(/^idb-video:\/\//i, '');
  const db = await openVideoIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VIDEO_IDB_STORE, 'readonly');
      const req = tx.objectStore(VIDEO_IDB_STORE).get(id);
      req.onsuccess = () => {
        db.close();
        const rec = req.result;
        if (rec?.blob instanceof Blob) {
          resolve({ blob: rec.blob, contentType: rec.type || rec.blob.type || 'video/mp4' });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function getLocalVideoObjectUrl(refUrl: string): Promise<string | null> {
  if (!isLocalVideoRefUrl(refUrl)) return null;
  const existing = sessionObjectUrlMap.get(refUrl);
  if (existing) return existing;
  const stored = await getLocalVideoBlob(refUrl);
  if (!stored) return null;
  const objUrl = URL.createObjectURL(stored.blob);
  sessionObjectUrlMap.set(refUrl, objUrl);
  return objUrl;
}

export async function downloadVaultMediaItem(
  media: VaultMediaItem,
  label = 'media',
  slideIndex = 0
): Promise<'ok' | 'hls_unsupported' | 'failed'> {
  const safeSlug =
    String(label || 'media')
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'media';

  try {
    // 1. Manually uploaded local video in IndexedDB
    if (isLocalVideoRefUrl(media.url)) {
      const stored = await getLocalVideoBlob(media.url);
      if (!stored) return 'failed';
      const ext = extensionFromMimeOrUrl(stored.contentType, media.url, 'video');
      const filename = `secret-lock-${safeSlug}-${slideIndex + 1}.${ext}`;
      const objectUrl = URL.createObjectURL(stored.blob);
      triggerAnchorDownload(objectUrl, filename);
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {}
      }, 3000);
      return 'ok';
    }

    // 2. Remote HLS (.m3u8) stream cannot be saved as a single file directly without transcoding
    if (media.type === 'video' && (media.format === 'hls' || isHlsVideoUrl(media.url))) {
      return 'hls_unsupported';
    }

    // 3. Remote videos stream directly via /api/video?download=1 so long videos (50 MB–2 GB) never stall RAM
    if (media.type === 'video' && !isSafeRasterDataUrl(media.url)) {
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cache = await window.caches.open(VAULT_MEDIA_CACHE_NAME);
          const hit = await cache.match(getCacheFetchUrl(media.url));
          if (hit && hit.ok) {
            const blob = await hit.blob();
            if (blob.size > 0) {
              const ext = extensionFromMimeOrUrl(hit.headers.get('content-type') || blob.type || '', media.url, 'video');
              const filename = `secret-lock-${safeSlug}-${slideIndex + 1}.${ext}`;
              const objectUrl = URL.createObjectURL(blob);
              triggerAnchorDownload(objectUrl, filename);
              window.setTimeout(() => {
                try {
                  URL.revokeObjectURL(objectUrl);
                } catch {}
              }, 3000);
              return 'ok';
            }
          }
        } catch {}
      }

      const ext = extensionFromMimeOrUrl('', media.url, 'video');
      const filename = `secret-lock-${safeSlug}-${slideIndex + 1}.${ext}`;
      triggerAnchorDownload(buildSocialVideoDownloadUrl(media.url, filename), filename);
      return 'ok';
    }

    const stored = await getOrStoreMediaBlob(media.url);
    if (!stored) return 'failed';
    const ext = extensionFromMimeOrUrl(stored.contentType, media.url, media.type);
    const filename = `secret-lock-${safeSlug}-${slideIndex + 1}.${ext}`;
    const objectUrl = URL.createObjectURL(stored.blob);

    triggerAnchorDownload(objectUrl, filename);

    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }, 3000);
    return 'ok';
  } catch {
    return 'failed';
  }
}



