import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export const SECRET_ITEMS_COLLECTION = 'secret_items';
export const SECRET_LOCK_META_COLLECTION = 'secret_lock_meta';
export const BACKUP_CODES_DOC_ID = 'backup_codes';
const SECRET_ITEM_ENC_V1_PREFIX = 'sl-item-enc-v1:';
const SECRET_ITEM_ENC_V2_PREFIX = 'sl-item-enc-v2:';

interface ServerFirebaseConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: ServerFirebaseConfig | null = null;
let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;

function parseServiceAccountFromEnv(): { serviceAccount: ServiceAccount; projectId?: string } | null {
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) return null;

  const unwrapped =
    (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))
      ? raw.slice(1, -1).trim()
      : raw;

  let jsonText = unwrapped;
  if (!unwrapped.startsWith('{')) {
    try {
      const decoded = Buffer.from(unwrapped, 'base64').toString('utf-8').trim();
      if (decoded.startsWith('{')) {
        jsonText = decoded;
      }
    } catch {
      // Keep original text to fail with generic error below
    }
  }

  let parsed: any;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Format FIREBASE_SERVICE_ACCOUNT tidak valid (harus JSON atau base64 JSON).');
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.private_key || !parsed.client_email) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT tidak lengkap (membutuhkan client_email dan private_key).');
  }

  const normalizedPrivateKey = String(parsed.private_key).replace(/\\n/g, '\n');
  const serviceAccount: ServiceAccount = {
    projectId: typeof parsed.project_id === 'string' ? parsed.project_id.trim() : undefined,
    clientEmail: String(parsed.client_email).trim(),
    privateKey: normalizedPrivateKey,
  };

  return {
    serviceAccount,
    projectId: serviceAccount.projectId,
  };
}

function readServerFirebaseConfig(): ServerFirebaseConfig {
  if (cachedConfig) return cachedConfig;

  let projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  let firestoreDatabaseId = (process.env.FIRESTORE_DATABASE_ID || '').trim();

  if (!projectId) {
    try {
      const fromSa = parseServiceAccountFromEnv();
      if (fromSa?.projectId) projectId = fromSa.projectId;
    } catch {
      // Validation error will be surfaced in getAdminApp()
    }
  }

  if (!projectId || !firestoreDatabaseId) {
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
        if (!projectId && typeof parsed?.projectId === 'string') {
          projectId = parsed.projectId.trim();
        }
        if (!firestoreDatabaseId && typeof parsed?.firestoreDatabaseId === 'string') {
          firestoreDatabaseId = parsed.firestoreDatabaseId.trim();
        }
      }
    } catch {
      // Fall through with env values only
    }
  }

  cachedConfig = {
    projectId,
    firestoreDatabaseId:
      firestoreDatabaseId && firestoreDatabaseId !== '(default)' ? firestoreDatabaseId : undefined,
  };
  return cachedConfig;
}

export function getAdminApp(): App {
  if (cachedApp) return cachedApp;
  if (getApps().length) {
    cachedApp = getApp();
    return cachedApp;
  }

  const parsedSa = parseServiceAccountFromEnv();
  const cfg = readServerFirebaseConfig();
  const resolvedProjectId = cfg.projectId || parsedSa?.projectId || '';

  if (!resolvedProjectId) {
    throw new Error('FIREBASE_PROJECT_ID atau FIREBASE_SERVICE_ACCOUNT belum dikonfigurasi pada Secrets server.');
  }

  cachedApp = parsedSa
    ? initializeApp({
        credential: cert(parsedSa.serviceAccount),
        projectId: resolvedProjectId,
      })
    : initializeApp({
        projectId: resolvedProjectId,
      });

  return cachedApp;
}

export function getAdminFirestore(): Firestore {
  if (cachedDb) return cachedDb;
  const app = getAdminApp();
  const cfg = readServerFirebaseConfig();
  cachedDb = cfg.firestoreDatabaseId
    ? getFirestore(app, cfg.firestoreDatabaseId)
    : getFirestore(app);
  return cachedDb;
}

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
      // encV === 1 fallback: decrypt cleanly and mark for transparent upgrade to v2 when available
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

export async function listSecretItemsWithMetaFromFirestore(maxItems = 500): Promise<{
  items: SecretItemRecord[];
  undecryptableCount: number;
  plaintextDocIds: string[];
  reencryptDocIds: string[];
  encryptedAtRest: boolean;
  encryptionVersion: 0 | 1 | 2;
}> {
  const db = getAdminFirestore();
  const limitNum = Math.max(1, Math.min(500, maxItems));
  let snap;
  try {
    snap = await db
      .collection(SECRET_ITEMS_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(limitNum)
      .get();
  } catch (err: any) {
    const code = String(err?.code ?? '');
    const msg = String(err?.message || err || '');
    if (code === '9' || msg.includes('FAILED_PRECONDITION') || msg.toLowerCase().includes('index')) {
      console.warn('[SECRET_LOCK:ITEMS] Fallback query tanpa orderBy karena indeks belum siap.');
      snap = await db.collection(SECRET_ITEMS_COLLECTION).limit(limitNum).get();
    } else {
      throw err;
    }
  }

  const items: SecretItemRecord[] = [];
  const reencryptDocIds: string[] = [];
  let undecryptableCount = 0;

  snap.forEach((docSnap) => {
    const data = docSnap.data() as Record<string, any>;
    const decoded = decryptSecretItemDoc(docSnap.id, data);
    if (decoded.decryptFailed) {
      undecryptableCount += 1;
      return;
    }
    if (decoded.item) {
      items.push(decoded.item);
      if (decoded.needsReencrypt) {
        reencryptDocIds.push(docSnap.id);
      }
    }
  });

  items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  if (undecryptableCount > 0) {
    console.warn(
      '[SECRET_LOCK:ITEMS] Sebagian dokumen terenkripsi gagal didekripsi dengan username/hash saat ini.',
      { undecryptableCount }
    );
  }

  const encryptionVersion = getSecretItemEncryptionVersion();
  return {
    items,
    undecryptableCount,
    plaintextDocIds: reencryptDocIds,
    reencryptDocIds,
    encryptedAtRest: encryptionVersion > 0,
    encryptionVersion,
  };
}

export async function listSecretItemsFromFirestore(maxItems = 500): Promise<SecretItemRecord[]> {
  const res = await listSecretItemsWithMetaFromFirestore(maxItems);
  return res.items;
}

export async function saveSecretItemToFirestore(item: SecretItemRecord): Promise<SecretItemRecord> {
  if (!isValidSecretItemId(item.id)) {
    throw new Error('ID item tidak valid.');
  }
  const db = getAdminFirestore();
  const nowIso = new Date().toISOString();
  const payload: SecretItemRecord = {
    ...item,
    createdAt: item.createdAt || nowIso,
    updatedAt: nowIso,
  };
  if (!isSecretItemEncryptionEnabled()) {
    throw new Error(
      'ADMIN_USERNAME dan ADMIN_PASSWORD_HASH wajib dikonfigurasi agar seluruh link Secret Lock terenkripsi.'
    );
  }
  const docToWrite = encryptSecretItemDoc(payload);
  await db.collection(SECRET_ITEMS_COLLECTION).doc(item.id).set(docToWrite, { merge: false });
  return payload;
}

export async function updateSecretItemInFirestore(
  id: string,
  patch: Partial<SecretItemRecord>
): Promise<SecretItemRecord | null> {
  if (!isValidSecretItemId(id)) {
    throw new Error('ID item tidak valid.');
  }
  const db = getAdminFirestore();
  const ref = db.collection(SECRET_ITEMS_COLLECTION).doc(id);
  const existing = await ref.get();
  if (!existing.exists) return null;

  const decoded = decryptSecretItemDoc(id, existing.data() as Record<string, any>);
  if (decoded.decryptFailed || !decoded.item) {
    return null;
  }

  const nowIso = new Date().toISOString();
  const nextData: SecretItemRecord = {
    ...decoded.item,
    ...patch,
    id,
    createdAt: decoded.item.createdAt || nowIso,
    updatedAt: nowIso,
  };
  if (!isSecretItemEncryptionEnabled()) {
    throw new Error(
      'ADMIN_USERNAME dan ADMIN_PASSWORD_HASH wajib dikonfigurasi agar seluruh link Secret Lock terenkripsi.'
    );
  }
  const docToWrite = encryptSecretItemDoc(nextData);
  await ref.set(docToWrite, { merge: false });
  return nextData;
}

export async function reencryptSecretItems(
  items: SecretItemRecord[],
  docIds: string[]
): Promise<number> {
  if (!isSecretItemEncryptionEnabled() || docIds.length === 0) return 0;
  const targetSet = new Set(docIds);
  const toMigrate = items.filter((item) => targetSet.has(item.id));
  if (toMigrate.length === 0) return 0;

  const db = getAdminFirestore();
  let migrated = 0;
  const BATCH_SIZE = 200;
  for (let i = 0; i < toMigrate.length; i += BATCH_SIZE) {
    const chunk = toMigrate.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    for (const item of chunk) {
      const encryptedDoc = encryptSecretItemDoc(item);
      batch.set(db.collection(SECRET_ITEMS_COLLECTION).doc(item.id), encryptedDoc, { merge: false });
      migrated += 1;
    }
    await batch.commit();
  }
  return migrated;
}

export async function reencryptPlaintextSecretItems(
  items: SecretItemRecord[],
  plaintextDocIds: string[]
): Promise<number> {
  return reencryptSecretItems(items, plaintextDocIds);
}

export async function deleteSecretItemFromFirestore(id: string): Promise<boolean> {
  if (!isValidSecretItemId(id)) {
    throw new Error('ID item tidak valid.');
  }
  const db = getAdminFirestore();
  await db.collection(SECRET_ITEMS_COLLECTION).doc(id).delete();
  return true;
}

export async function clearAllSecretItemsFromFirestore(): Promise<number> {
  const db = getAdminFirestore();
  let deleted = 0;
  while (true) {
    const snap = await db.collection(SECRET_ITEMS_COLLECTION).limit(200).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    deleted += snap.size;
    if (snap.size < 200) break;
  }
  return deleted;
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

export async function readBackupCodesFromFirestore(): Promise<StoredBackupCodesDoc | null> {
  const db = getAdminFirestore();
  const snap = await db
    .collection(SECRET_LOCK_META_COLLECTION)
    .doc(BACKUP_CODES_DOC_ID)
    .get();
  if (!snap.exists) return null;
  const data = snap.data() as Record<string, any>;
  if (!data || !Array.isArray(data.codes)) return null;
  return {
    version: 1,
    codes: data.codes
      .filter((c: any) => c && typeof c.hash === 'string')
      .map((c: any, idx: number) => ({
        id: String(c.id || `bc_${idx}`),
        hash: String(c.hash),
        used: Boolean(c.used),
        ...(typeof c.usedAt === 'string' ? { usedAt: c.usedAt } : {}),
      })),
    updatedAt: String(data.updatedAt || new Date().toISOString()),
  };
}

export async function saveBackupCodesToFirestore(doc: StoredBackupCodesDoc): Promise<void> {
  const db = getAdminFirestore();
  await db
    .collection(SECRET_LOCK_META_COLLECTION)
    .doc(BACKUP_CODES_DOC_ID)
    .set(doc, { merge: false });
}
