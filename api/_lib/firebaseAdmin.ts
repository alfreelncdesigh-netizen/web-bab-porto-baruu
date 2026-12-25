import crypto from 'crypto';

// Pure cryptographic helpers & shared types for Secret Lock envelopes.
// All Firestore reads/writes are performed on the client via the Firebase Web SDK
// (src/lib/secretItemsClient.ts) so this module works on Starter Tier projects
// with zero firebase-admin or IAM permissions required.

export const SECRET_ITEMS_COLLECTION = 'secret_items';
export const SECRET_LOCK_META_COLLECTION = 'secret_lock_meta';
export const BACKUP_CODES_DOC_ID = 'backup_codes';

const SECRET_ITEM_ENC_V1_PREFIX = 'sl-item-enc-v1:';
const SECRET_ITEM_ENC_V2_PREFIX = 'sl-item-enc-v2:';

export interface SecretItemMediaRecord {
  type: 'image' | 'video';
  url: string;
  format?: 'mp4' | 'hls';
  poster?: string;
  width?: number;
  height?: number;
}

export interface SecretItemCommentRecord {
  id?: string;
  author: string;
  handle?: string;
  avatarUrl?: string;
  text: string;
  createdAt?: string;
  likesCount?: number;
  images?: string[];
}

export interface SecretItemRecord {
  id: string;
  imageUrl: string;
  imageUrls?: string[];
  media?: SecretItemMediaRecord[];
  sourceUrl: string;
  platform: 'instagram' | 'threads' | 'x' | 'website';
  accountName: string;
  hostname: string;
  title: string;
  caption?: string;
  category?: string;
  note: string;
  comments?: SecretItemCommentRecord[];
  videoFailed?: boolean;
  createdAt: string;
  updatedAt?: string;
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,120}$/;

function stripEnvQuotes(raw: string | undefined): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  return (s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))
    ? s.slice(1, -1).trim()
    : s;
}

function normalizeEnvHashForKey(raw: string | undefined): string {
  return stripEnvQuotes(raw).replace(/\s+/g, '');
}

function normalizeEnvUsernameForKey(raw: string | undefined): string {
  return stripEnvQuotes(raw).toLowerCase();
}

export function deriveSecretItemEncryptionKey(envHashOverride?: string): Buffer | null {
  const normalized = normalizeEnvHashForKey(
    envHashOverride !== undefined ? envHashOverride : process.env.ADMIN_PASSWORD_HASH
  );
  if (!normalized) return null;
  return crypto
    .createHash('sha256')
    .update(`${SECRET_ITEM_ENC_V1_PREFIX}${normalized}`, 'utf-8')
    .digest();
}

export function deriveSecretItemEncryptionKeyV2(
  envUsernameOverride?: string,
  envHashOverride?: string
): Buffer | null {
  const normalizedUser = normalizeEnvUsernameForKey(
    envUsernameOverride !== undefined ? envUsernameOverride : process.env.ADMIN_USERNAME
  );
  const normalizedHash = normalizeEnvHashForKey(
    envHashOverride !== undefined ? envHashOverride : process.env.ADMIN_PASSWORD_HASH
  );
  if (!normalizedUser || !normalizedHash) return null;
  return crypto
    .createHash('sha256')
    .update(`${SECRET_ITEM_ENC_V2_PREFIX}${normalizedUser}:${normalizedHash}`, 'utf-8')
    .digest();
}

export function getSecretItemEncryptionVersion(): 0 | 1 | 2 {
  if (deriveSecretItemEncryptionKeyV2()) return 2;
  if (deriveSecretItemEncryptionKey()) return 1;
  return 0;
}

export function isSecretItemEncryptionEnabled(): boolean {
  return getSecretItemEncryptionVersion() > 0;
}

export interface EncryptedSecretItemDoc {
  encV: 1 | 2;
  iv: string; // base64 12-byte GCM IV
  tag: string; // base64 16-byte GCM authTag
  ct: string; // base64 ciphertext JSON
  createdAt: string;
  updatedAt: string;
}

export function encryptSecretItemDoc(
  item: SecretItemRecord,
  envHashOverride?: string,
  envUsernameOverride?: string
): EncryptedSecretItemDoc {
  const v2Key = deriveSecretItemEncryptionKeyV2(envUsernameOverride, envHashOverride);
  const v1Key = v2Key ? null : deriveSecretItemEncryptionKey(envHashOverride);
  const key = v2Key || v1Key;
  const encV: 1 | 2 = v2Key ? 2 : 1;

  if (!key) {
    throw new Error(
      'ADMIN_USERNAME dan ADMIN_PASSWORD_HASH belum dikonfigurasi untuk enkripsi data Secret Lock.'
    );
  }
  const nowIso = new Date().toISOString();
  const createdAt = item.createdAt || nowIso;
  const updatedAt = item.updatedAt || nowIso;
  const payload: SecretItemRecord = {
    ...item,
    createdAt,
    updatedAt,
  };
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf-8');
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    encV,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ct.toString('base64'),
    createdAt,
    updatedAt,
  };
}

function normalizePlaintextSecretItem(docId: string, data: Record<string, any>): SecretItemRecord {
  return {
    id: docId,
    imageUrl: String(data.imageUrl || ''),
    ...(Array.isArray(data.imageUrls) ? { imageUrls: data.imageUrls.map(String) } : {}),
    ...(Array.isArray(data.media) ? { media: data.media } : {}),
    sourceUrl: String(data.sourceUrl || ''),
    platform:
      data.platform === 'instagram' ||
      data.platform === 'threads' ||
      data.platform === 'x'
        ? data.platform
        : 'website',
    accountName: String(data.accountName || ''),
    hostname: String(data.hostname || ''),
    title: String(data.title || ''),
    ...(typeof data.caption === 'string' ? { caption: data.caption } : {}),
    ...(typeof data.category === 'string' ? { category: data.category } : {}),
    note: String(data.note || ''),
    ...(Array.isArray(data.comments) ? { comments: data.comments } : {}),
    ...(typeof data.videoFailed === 'boolean' ? { videoFailed: data.videoFailed } : {}),
    createdAt: String(data.createdAt || new Date().toISOString()),
    ...(typeof data.updatedAt === 'string' ? { updatedAt: data.updatedAt } : {}),
  };
}

function tryDecryptGcmPayload(
  docId: string,
  data: Record<string, any>,
  iv: Buffer,
  tag: Buffer,
  ct: Buffer,
  key: Buffer
): SecretItemRecord | null {
  try {
    if (iv.length < 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf-8');
    const parsed = JSON.parse(plain);
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizePlaintextSecretItem(docId, {
      ...parsed,
      createdAt: parsed.createdAt || data.createdAt,
      updatedAt: parsed.updatedAt || data.updatedAt,
    });
  } catch {
    return null;
  }
}

export function decryptSecretItemDoc(
  docId: string,
  data: Record<string, any>,
  envHashOverride?: string,
  envUsernameOverride?: string
): {
  item: SecretItemRecord | null;
  wasEncrypted: boolean;
  needsReencrypt: boolean;
  decryptFailed: boolean;
} {
  const hasEnvelope =
    data &&
    (data.encV === 1 || data.encV === 2) &&
    typeof data.iv === 'string' &&
    typeof data.tag === 'string' &&
    typeof data.ct === 'string';

  if (hasEnvelope) {
    const iv = Buffer.from(data.iv, 'base64');
    const tag = Buffer.from(data.tag, 'base64');
    const ct = Buffer.from(data.ct, 'base64');

    const candidateKeys: Array<{ key: Buffer; isCurrentPrimary: boolean }> = [];
    const seenHex = new Set<string>();
    const pushKey = (key: Buffer | null, isCurrentPrimary: boolean) => {
      if (!key) return;
      const sig = key.toString('hex');
      if (seenHex.has(sig)) return;
      seenHex.add(sig);
      candidateKeys.push({ key, isCurrentPrimary });
    };

    const currentV2Key = deriveSecretItemEncryptionKeyV2(envUsernameOverride, envHashOverride);
    const currentV1Key = deriveSecretItemEncryptionKey(envHashOverride);

    if (data.encV === 2) {
      pushKey(currentV2Key, true);
      if (envHashOverride === undefined && envUsernameOverride === undefined) {
        const prevUser = process.env.PREVIOUS_ADMIN_USERNAME;
        const prevHash = process.env.PREVIOUS_ADMIN_PASSWORD_HASH;
        const curUser = process.env.ADMIN_USERNAME;
        const curHash = process.env.ADMIN_PASSWORD_HASH;
        if (prevUser && prevHash) pushKey(deriveSecretItemEncryptionKeyV2(prevUser, prevHash), false);
        if (prevUser && curHash) pushKey(deriveSecretItemEncryptionKeyV2(prevUser, curHash), false);
        if (curUser && prevHash) pushKey(deriveSecretItemEncryptionKeyV2(curUser, prevHash), false);
      }
    } else {
      pushKey(currentV1Key, !currentV2Key);
      if (envHashOverride === undefined && process.env.PREVIOUS_ADMIN_PASSWORD_HASH) {
        pushKey(deriveSecretItemEncryptionKey(process.env.PREVIOUS_ADMIN_PASSWORD_HASH), false);
      }
    }

    for (const candidate of candidateKeys) {
      const normalized = tryDecryptGcmPayload(docId, data, iv, tag, ct, candidate.key);
      if (normalized) {
        return {
          item: normalized,
          wasEncrypted: true,
          needsReencrypt: !candidate.isCurrentPrimary,
          decryptFailed: false,
        };
      }
    }
    return { item: null, wasEncrypted: true, needsReencrypt: false, decryptFailed: true };
  }

  return {
    item: normalizePlaintextSecretItem(docId, data || {}),
    wasEncrypted: false,
    needsReencrypt: true,
    decryptFailed: false,
  };
}

export function isValidSecretItemId(id: string): boolean {
  return VALID_DOC_ID_RE.test(id);
}

export interface BackupCodeHashEntry {
  id: string;
  hash: string; // `${saltHex}:${scryptHex}`
  used: boolean;
  usedAt?: string;
}

export interface StoredBackupCodesDoc {
  version: 1;
  codes: BackupCodeHashEntry[];
  updatedAt: string;
}
