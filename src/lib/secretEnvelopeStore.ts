import {
  Timestamp,
  collection,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  SECRET_ITEMS_COLLECTION,
  SECRET_LOCK_META_COLLECTION,
  classifySecretFirestoreError,
  isValidSecretDocId,
  isVerifiedMasterAdminUser,
  waitForSecretLockAuthReady,
} from './secretItemsClient';
import { logFirestoreError, OperationType } from './firestoreErrorHandler';
import {
  ENVELOPE_ITEM_VERSION,
  createNewVaultKeyring,
  decryptItemWithDek,
  encryptItemWithDek,
  isValidVaultKeyringData,
  preparePasswordRotation,
  prepareRecoveryKeyRotation,
  unlockDekWithPassword,
  unlockDekWithRecoveryKey,
  validateBackupJson,
  type BackupFileFormatV1,
  type VaultKeyringData,
} from './vaultEnvelopeCrypto';

export const VAULT_KEYRING_DOC_ID = 'vault_keyring';
export const KEYRING_HISTORY_SUBCOLLECTION = 'history';
export const ITEM_VERSIONS_SUBCOLLECTION = 'versions';
export const ITEM_HISTORY_SUBCOLLECTION = 'history';

const FIRESTORE_OP_TIMEOUT_MS = 12_000;

export interface EnvelopeSecretItemRecord {
  id: string;
  imageUrl: string;
  imageUrls?: string[];
  media?: Array<{
    type: 'image' | 'video';
    url: string;
    format?: 'mp4' | 'hls';
    poster?: string;
    width?: number;
    height?: number;
  }>;
  sourceUrl: string;
  platform: 'instagram' | 'threads' | 'x' | 'website';
  accountName: string;
  hostname: string;
  title: string;
  caption?: string;
  category?: string;
  note: string;
  comments?: Array<{
    id?: string;
    author: string;
    handle?: string;
    avatarUrl?: string;
    text: string;
    createdAt?: string;
    likesCount?: number;
    images?: string[];
  }>;
  videoFailed?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface StoredVaultItemMeta {
  revision: number;
  keyVersion: number;
  deletedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface DecryptedVaultItemEntry {
  item: EnvelopeSecretItemRecord;
  meta: StoredVaultItemMeta;
}

export interface UndecryptableVaultDoc {
  id: string;
  reason: string;
  encV?: number;
  deletedAt: string | null;
}

export interface LegacyVaultItemDoc {
  id: string;
  data: Record<string, any>;
}

export interface VaultItemHistoryEntry {
  id: string;
  action: 'create' | 'update' | 'soft_delete' | 'restore' | 'import' | 'migrate';
  revision: number;
  actorEmail: string;
  createdAt: string | null;
}

export interface VaultItemVersionEntry {
  id: string;
  revision: number;
  encV: number;
  iv: string;
  ct: string;
  tag?: string;
  keyVersion?: number;
  deletedAt: string | null;
  archivedAt: string | null;
}

export interface KeyringHistoryEntry {
  id: string;
  action: 'setup' | 'change_password' | 'recover_password' | 'rotate_recovery_key' | 'import_backup';
  keyVersion: number;
  actorEmail: string;
  note?: string;
  createdAt: string | null;
}

export interface VaultLoadResult {
  activeItems: DecryptedVaultItemEntry[];
  trashItems: DecryptedVaultItemEntry[];
  undecryptableDocs: UndecryptableVaultDoc[];
  legacyDocs: LegacyVaultItemDoc[];
  totalDocsRead: number;
  firestoreMs?: number;
  decryptMs?: number;
}

export interface EncryptedDocsIndex {
  activeDocs: QueryDocumentSnapshot<DocumentData>[];
  trashDocs: QueryDocumentSnapshot<DocumentData>[];
  totalDocsRead: number;
  firestoreMs: number;
}

export interface DecryptedBatchResult {
  activeItems: DecryptedVaultItemEntry[];
  trashItems: DecryptedVaultItemEntry[];
  undecryptableDocs: UndecryptableVaultDoc[];
  legacyDocs: LegacyVaultItemDoc[];
  decryptMs: number;
}

export interface BackupImportResult {
  imported: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: string[];
}

function withTimeout<T>(promise: Promise<T>, label: string, ms = FIRESTORE_OP_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Batas waktu ${Math.round(ms / 1000)} detik terlampaui saat ${label}.`);
      (err as any).code = 'deadline-exceeded';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function requireVerifiedAdminEmail(): Promise<string> {
  const user = await waitForSecretLockAuthReady();
  if (!isVerifiedMasterAdminUser(user) || !user?.email) {
    const err = new Error(
      'Silakan masuk dengan akun Google Admin terdaftar untuk mengakses brankas Secret Lock di Firestore.'
    );
    (err as any).code = 'unauthenticated';
    throw err;
  }
  return user.email.trim().toLowerCase();
}

function timestampToIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof (val as any)?.toDate === 'function') {
    try {
      return (val as any).toDate().toISOString();
    } catch {
      return null;
    }
  }
  if (typeof val === 'string' && val.trim()) {
    return val.trim();
  }
  return null;
}

function makeStableHistoryId(prefix: string): string {
  const rand =
    typeof globalThis.crypto?.getRandomValues === 'function'
      ? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

function clampRevision(val: unknown, fallback = 1): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(1_000_000, Math.max(1, Math.trunc(num)));
}

function safeTimestampFromIso(val: unknown): Timestamp | null {
  if (typeof val !== 'string' || !val.trim()) return null;
  const parsedMs = Date.parse(val.trim());
  if (!Number.isFinite(parsedMs)) return null;
  try {
    return Timestamp.fromDate(new Date(parsedMs));
  } catch {
    return null;
  }
}

async function fetchAllSecretItemDocs(
  maxTotal = 5000,
  pageSize = 400
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const colRef = collection(db, SECRET_ITEMS_COLLECTION);
  const all: QueryDocumentSnapshot<DocumentData>[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

  while (all.length < maxTotal) {
    const remaining = maxTotal - all.length;
    const take = Math.min(pageSize, remaining);
    const q = cursor
      ? query(colRef, orderBy(documentId()), startAfter(cursor), limit(take))
      : query(colRef, orderBy(documentId()), limit(take));
    const snap = await withTimeout(getDocs(q), 'membaca daftar link Secret Lock');
    if (snap.empty) break;
    all.push(...snap.docs);
    if (snap.size < take) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return all;
}

export function generateStableSecretItemId(): string {
  const rand =
    typeof globalThis.crypto?.getRandomValues === 'function'
      ? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
      : Math.random().toString(36).slice(2, 10);
  return `sl_${Date.now()}_${rand}`;
}

export function validateVaultItemPayload(item: EnvelopeSecretItemRecord): string | null {
  if (!item || typeof item !== 'object') {
    return 'Data item kosong atau tidak valid.';
  }
  const hasUrl = typeof item.sourceUrl === 'string' && item.sourceUrl.trim().length > 0;
  const hasImage = typeof item.imageUrl === 'string' && item.imageUrl.trim().length > 0;
  const hasMedia = Array.isArray(item.media) && item.media.length > 0;
  const hasTitle = typeof item.title === 'string' && item.title.trim().length > 0;

  if (!hasUrl && !hasImage && !hasMedia && !hasTitle) {
    return 'Minimal isi tautan (URL), judul, atau lampiran media sebelum menyimpan.';
  }
  if (hasUrl) {
    const rawUrl = item.sourceUrl.trim();
    if (!/^https?:\/\//i.test(rawUrl)) {
      return 'URL tautan harus diawali http:// atau https://.';
    }
    try {
      // eslint-disable-next-line no-new
      new URL(rawUrl);
    } catch {
      return 'Format URL tautan tidak valid.';
    }
  }
  if (item.title && item.title.length > 300) {
    return 'Judul maksimal 300 karakter.';
  }
  if (item.note && item.note.length > 10_000) {
    return 'Catatan maksimal 10.000 karakter.';
  }
  return null;
}

function getKeyringDocRef() {
  return doc(db, SECRET_LOCK_META_COLLECTION, VAULT_KEYRING_DOC_ID);
}

function getItemDocRef(itemId: string) {
  return doc(db, SECRET_ITEMS_COLLECTION, itemId);
}

/**
 * Reads vault_keyring directly from Firestore (returns null only if it genuinely does not exist).
 */
export async function fetchVaultKeyring(): Promise<VaultKeyringData | null> {
  await requireVerifiedAdminEmail();
  const path = `${SECRET_LOCK_META_COLLECTION}/${VAULT_KEYRING_DOC_ID}`;
  try {
    let snap;
    try {
      snap = await withTimeout(getDocFromServer(getKeyringDocRef()), 'membaca keyring Secret Lock');
    } catch (serverErr: any) {
      const code = String(serverErr?.code || '').toLowerCase();
      if (code === 'unavailable' || code === 'deadline-exceeded') {
        snap = await withTimeout(getDoc(getKeyringDocRef()), 'membaca keyring Secret Lock');
      } else {
        throw serverErr;
      }
    }
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, any>;
    if (!isValidVaultKeyringData(data)) {
      throw new Error(
        'Struktur dokumen secret_lock_meta/vault_keyring di Firestore tidak valid atau rusak. Jangan menimpa dokumen ini.'
      );
    }
    return {
      version: data.version,
      keyVersion: data.keyVersion,
      kdf: 'PBKDF2-SHA256',
      iterations: data.iterations,
      dekFingerprint: data.dekFingerprint,
      passwordWrap: data.passwordWrap,
      recoveryWrap: data.recoveryWrap,
      previousPasswordWraps: Array.isArray(data.previousPasswordWraps)
        ? data.previousPasswordWraps
        : [],
    };
  } catch (err) {
    logFirestoreError(err, OperationType.GET, path);
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

/**
 * First-time vault keyring creation using a Firestore transaction (refuses to overwrite existing keyring).
 */
export async function setupVaultKeyring(password: string): Promise<{
  keyring: VaultKeyringData;
  rawDek: Uint8Array;
  recoveryKey: string;
}> {
  const actorEmail = await requireVerifiedAdminEmail();
  const { keyring, rawDek, recoveryKey } = await createNewVaultKeyring(password);
  const path = `${SECRET_LOCK_META_COLLECTION}/${VAULT_KEYRING_DOC_ID}`;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getKeyringDocRef();
        const existing = await tx.get(ref);
        if (existing.exists()) {
          throw new Error(
            'Keyring Secret Lock sudah pernah dibuat di Firestore. Gunakan password atau recovery key untuk membukanya.'
          );
        }
        tx.set(ref, {
          ...keyring,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const histRef = doc(
          db,
          SECRET_LOCK_META_COLLECTION,
          VAULT_KEYRING_DOC_ID,
          KEYRING_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('kr')
        );
        tx.set(histRef, {
          action: 'setup',
          keyVersion: keyring.keyVersion,
          actorEmail,
          note: 'Inisialisasi DEK 256-bit dan recovery key',
          createdAt: serverTimestamp(),
        });
      }),
      'membuat keyring Secret Lock'
    );
    return { keyring, rawDek, recoveryKey };
  } catch (err) {
    logFirestoreError(err, OperationType.CREATE, path);
    if (err instanceof Error && err.message.includes('sudah pernah dibuat')) {
      throw err;
    }
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

/**
 * Unlocks DEK using password (checks current wrap + previousPasswordWraps fallback).
 */
export async function verifyAndUnlockWithPassword(
  keyring: VaultKeyringData,
  password: string
): Promise<{ rawDek: Uint8Array; usedPreviousWrap: boolean }> {
  return unlockDekWithPassword(keyring, password);
}

/**
 * Changes the vault password without re-encrypting any item documents.
 * Uses a Firestore transaction, keeps the old wrapped DEK until the new wrap is verified
 * by reading back from the server and unwrapping with the new password.
 */
export async function changeVaultPassword(
  oldPassword: string,
  newPassword: string
): Promise<{ keyring: VaultKeyringData; rawDek: Uint8Array }> {
  const actorEmail = await requireVerifiedAdminEmail();
  const path = `${SECRET_LOCK_META_COLLECTION}/${VAULT_KEYRING_DOC_ID}`;

  const currentKeyring = await fetchVaultKeyring();
  if (!currentKeyring) {
    throw new Error('Keyring Secret Lock belum dibuat di Firestore.');
  }

  // 1. Verify old password and unwrap DEK
  const { rawDek } = await unlockDekWithPassword(currentKeyring, oldPassword);

  // 2. Wrap DEK with new password & self-verify in memory before writing
  const nextKeyring = await preparePasswordRotation(currentKeyring, rawDek, newPassword);

  // 3. Atomic transaction checking keyVersion for optimistic concurrency
  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getKeyringDocRef();
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new Error('Keyring hilang dari Firestore.');
        }
        const liveData = snap.data() as Record<string, any>;
        if (liveData.keyVersion !== currentKeyring.keyVersion) {
          throw new Error('Keyring berubah dari perangkat lain. Muat ulang lalu coba lagi.');
        }
        tx.update(ref, {
          keyVersion: nextKeyring.keyVersion,
          iterations: nextKeyring.iterations,
          passwordWrap: nextKeyring.passwordWrap,
          previousPasswordWraps: nextKeyring.previousPasswordWraps,
          updatedAt: serverTimestamp(),
        });
        const histRef = doc(
          db,
          SECRET_LOCK_META_COLLECTION,
          VAULT_KEYRING_DOC_ID,
          KEYRING_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('kr')
        );
        tx.set(histRef, {
          action: 'change_password',
          keyVersion: nextKeyring.keyVersion,
          actorEmail,
          note: `Password diperbarui ke keyVersion ${nextKeyring.keyVersion} (tanpa enkripsi ulang data)`,
          createdAt: serverTimestamp(),
        });
      }),
      'mengganti password Secret Lock'
    );

    // 4. Read back persisted keyring from Firestore and prove new password unwraps DEK
    const verified = await fetchVaultKeyring();
    if (!verified) {
      throw new Error('Gagal membaca kembali keyring setelah rotasi password.');
    }
    await unlockDekWithPassword(verified, newPassword);

    return { keyring: verified, rawDek };
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    if (err instanceof Error && (err.message.includes('Keyring berubah') || err.message.includes('Password'))) {
      throw err;
    }
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

/**
 * Forgot-password flow: unwraps DEK with Recovery Key, sets a new password,
 * re-wraps DEK atomically, preserves previous password wrap, and verifies read-back.
 */
export async function recoverVaultPasswordWithKey(
  recoveryKeyInput: string,
  newPassword: string
): Promise<{ keyring: VaultKeyringData; rawDek: Uint8Array }> {
  const actorEmail = await requireVerifiedAdminEmail();
  const path = `${SECRET_LOCK_META_COLLECTION}/${VAULT_KEYRING_DOC_ID}`;

  const currentKeyring = await fetchVaultKeyring();
  if (!currentKeyring) {
    throw new Error('Keyring Secret Lock belum dibuat di Firestore.');
  }

  // 1. Verify recovery key and unwrap DEK
  const rawDek = await unlockDekWithRecoveryKey(currentKeyring, recoveryKeyInput);

  // 2. Wrap DEK with new password & self-verify in memory
  const nextKeyring = await preparePasswordRotation(currentKeyring, rawDek, newPassword);

  // 3. Atomic transaction updating passwordWrap while preserving old wrap
  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getKeyringDocRef();
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new Error('Keyring hilang dari Firestore.');
        }
        const liveData = snap.data() as Record<string, any>;
        if (liveData.keyVersion !== currentKeyring.keyVersion) {
          throw new Error('Keyring berubah dari perangkat lain. Muat ulang lalu coba lagi.');
        }
        tx.update(ref, {
          keyVersion: nextKeyring.keyVersion,
          iterations: nextKeyring.iterations,
          passwordWrap: nextKeyring.passwordWrap,
          previousPasswordWraps: nextKeyring.previousPasswordWraps,
          updatedAt: serverTimestamp(),
        });
        const histRef = doc(
          db,
          SECRET_LOCK_META_COLLECTION,
          VAULT_KEYRING_DOC_ID,
          KEYRING_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('kr')
        );
        tx.set(histRef, {
          action: 'recover_password',
          keyVersion: nextKeyring.keyVersion,
          actorEmail,
          note: `Password dipulihkan dengan recovery key (keyVersion ${nextKeyring.keyVersion})`,
          createdAt: serverTimestamp(),
        });
      }),
      'memulihkan password dengan recovery key'
    );

    const verified = await fetchVaultKeyring();
    if (!verified) {
      throw new Error('Gagal membaca kembali keyring setelah pemulihan password.');
    }
    await unlockDekWithPassword(verified, newPassword);

    return { keyring: verified, rawDek };
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    if (err instanceof Error && (err.message.includes('Keyring berubah') || err.message.includes('recovery key') || err.message.includes('Password'))) {
      throw err;
    }
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

export async function rotateVaultRecoveryKey(rawDek: Uint8Array): Promise<{
  keyring: VaultKeyringData;
  recoveryKey: string;
}> {
  const actorEmail = await requireVerifiedAdminEmail();
  const currentKeyring = await fetchVaultKeyring();
  if (!currentKeyring) {
    throw new Error('Keyring Secret Lock belum dibuat di Firestore.');
  }

  const { nextKeyring, recoveryKey } = await prepareRecoveryKeyRotation(currentKeyring, rawDek);
  const path = `${SECRET_LOCK_META_COLLECTION}/${VAULT_KEYRING_DOC_ID}`;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getKeyringDocRef();
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Keyring hilang dari Firestore.');
        tx.update(ref, {
          recoveryWrap: nextKeyring.recoveryWrap,
          updatedAt: serverTimestamp(),
        });
        const histRef = doc(
          db,
          SECRET_LOCK_META_COLLECTION,
          VAULT_KEYRING_DOC_ID,
          KEYRING_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('kr')
        );
        tx.set(histRef, {
          action: 'rotate_recovery_key',
          keyVersion: currentKeyring.keyVersion,
          actorEmail,
          note: 'Recovery key baru dibuat ulang',
          createdAt: serverTimestamp(),
        });
      }),
      'membuat ulang recovery key'
    );
    return { keyring: nextKeyring, recoveryKey };
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

export async function fetchKeyringHistory(): Promise<KeyringHistoryEntry[]> {
  await requireVerifiedAdminEmail();
  const colRef = collection(
    db,
    SECRET_LOCK_META_COLLECTION,
    VAULT_KEYRING_DOC_ID,
    KEYRING_HISTORY_SUBCOLLECTION
  );
  try {
    const snap = await withTimeout(
      getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(25))),
      'membaca riwayat keyring'
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        action: data.action || 'setup',
        keyVersion: Number(data.keyVersion || 1),
        actorEmail: String(data.actorEmail || ''),
        note: typeof data.note === 'string' ? data.note : undefined,
        createdAt: timestampToIso(data.createdAt),
      };
    });
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, `${SECRET_LOCK_META_COLLECTION}/${VAULT_KEYRING_DOC_ID}/history`);
    return [];
  }
}

/**
 * Reads encrypted Secret Lock document metadata from Firestore WITHOUT decrypting payloads.
 * Active and trash docs are partitioned and sorted newest-first using unencrypted timestamps
 * so only visible batches need to be decrypted on unlock.
 */
export async function fetchEncryptedSecretItemDocs(): Promise<EncryptedDocsIndex> {
  await requireVerifiedAdminEmail();
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let docs: QueryDocumentSnapshot<DocumentData>[];
  try {
    docs = await fetchAllSecretItemDocs();
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, SECRET_ITEMS_COLLECTION);
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
  const firestoreMs = Math.max(
    0,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );

  const activeDocs: QueryDocumentSnapshot<DocumentData>[] = [];
  const trashDocs: QueryDocumentSnapshot<DocumentData>[] = [];

  for (const docSnap of docs) {
    const data = docSnap.data() as Record<string, any>;
    const deletedAtIso = timestampToIso(data?.deletedAt);
    if (deletedAtIso) {
      trashDocs.push(docSnap);
    } else {
      activeDocs.push(docSnap);
    }
  }

  activeDocs.sort((a, b) => {
    const ta = timestampToIso((a.data() as Record<string, any>)?.createdAt) || a.id;
    const tb = timestampToIso((b.data() as Record<string, any>)?.createdAt) || b.id;
    return tb.localeCompare(ta);
  });
  trashDocs.sort((a, b) => {
    const ta = timestampToIso((a.data() as Record<string, any>)?.deletedAt) || a.id;
    const tb = timestampToIso((b.data() as Record<string, any>)?.deletedAt) || b.id;
    return tb.localeCompare(ta);
  });

  return {
    activeDocs,
    trashDocs,
    totalDocsRead: docs.length,
    firestoreMs,
  };
}

/**
 * Decrypts ONLY the provided batch of encrypted Firestore document snapshots using the
 * already-unlocked in-memory DEK (no PBKDF2 re-derivation per item).
 * Never deletes or overwrites any document if decryption fails.
 */
export async function decryptSecretItemBatch(
  rawDek: Uint8Array,
  docs: QueryDocumentSnapshot<DocumentData>[]
): Promise<DecryptedBatchResult> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const activeItems: DecryptedVaultItemEntry[] = [];
  const trashItems: DecryptedVaultItemEntry[] = [];
  const undecryptableDocs: UndecryptableVaultDoc[] = [];
  const legacyDocs: LegacyVaultItemDoc[] = [];

  const results = await Promise.all(
    docs.map(async (docSnap) => {
      const id = docSnap.id;
      const data = docSnap.data() as Record<string, any>;
      const encV = Number(data?.encV || 0);
      const deletedAtIso = timestampToIso(data?.deletedAt);
      const createdAtIso = timestampToIso(data?.createdAt);
      const updatedAtIso = timestampToIso(data?.updatedAt);

      if (encV === 1 || encV === 2) {
        return { kind: 'legacy' as const, legacy: { id, data } };
      }

      if (encV !== ENVELOPE_ITEM_VERSION) {
        return {
          kind: 'error' as const,
          error: {
            id,
            encV: encV || undefined,
            deletedAt: deletedAtIso,
            reason: `Format dokumen tidak dikenali (encV=${String(data?.encV)}). Data tetap dipertahankan.`,
          },
        };
      }

      try {
        const decrypted = await decryptItemWithDek<EnvelopeSecretItemRecord>(rawDek, {
          encV: 3,
          iv: String(data.iv || ''),
          ct: String(data.ct || ''),
        });
        const entry: DecryptedVaultItemEntry = {
          item: {
            ...decrypted,
            id,
            createdAt: decrypted.createdAt || createdAtIso || new Date().toISOString(),
            updatedAt:
              updatedAtIso || decrypted.updatedAt || createdAtIso || new Date().toISOString(),
          },
          meta: {
            revision: Number(data.revision || 1),
            keyVersion: Number(data.keyVersion || 1),
            deletedAt: deletedAtIso,
            createdAt: createdAtIso,
            updatedAt: updatedAtIso,
          },
        };
        return { kind: deletedAtIso ? ('trash' as const) : ('active' as const), entry };
      } catch (decErr) {
        // CRITICAL: never delete or overwrite failed documents
        return {
          kind: 'error' as const,
          error: {
            id,
            encV: 3,
            deletedAt: deletedAtIso,
            reason:
              decErr instanceof Error
                ? decErr.message
                : 'Gagal mendekripsi dokumen. Data tetap aman di Firestore.',
          },
        };
      }
    })
  );

  for (const res of results) {
    if (res.kind === 'active') activeItems.push(res.entry);
    else if (res.kind === 'trash') trashItems.push(res.entry);
    else if (res.kind === 'legacy') legacyDocs.push(res.legacy);
    else undecryptableDocs.push(res.error);
  }

  activeItems.sort((a, b) =>
    String(b.meta.createdAt || b.item.createdAt || '').localeCompare(
      String(a.meta.createdAt || a.item.createdAt || '')
    )
  );
  trashItems.sort((a, b) =>
    String(b.meta.deletedAt || '').localeCompare(String(a.meta.deletedAt || ''))
  );

  const decryptMs = Math.max(
    0,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );

  return {
    activeItems,
    trashItems,
    undecryptableDocs,
    legacyDocs,
    decryptMs,
  };
}

/**
 * Loads ALL Secret Lock documents directly from Firestore (single source of truth).
 * Never deletes or overwrites any document if decryption fails.
 */
export async function loadVaultItemsFromFirestore(rawDek: Uint8Array): Promise<VaultLoadResult> {
  const index = await fetchEncryptedSecretItemDocs();
  const batch = await decryptSecretItemBatch(rawDek, [...index.activeDocs, ...index.trashDocs]);

  return {
    activeItems: batch.activeItems,
    trashItems: batch.trashItems,
    undecryptableDocs: batch.undecryptableDocs,
    legacyDocs: batch.legacyDocs,
    totalDocsRead: index.totalDocsRead,
    firestoreMs: index.firestoreMs,
    decryptMs: batch.decryptMs,
  };
}

/**
 * Creates a new item encrypted with DEK in a Firestore transaction (prevents duplicate writes).
 */
export async function createVaultItem(
  rawDek: Uint8Array,
  keyVersion: number,
  item: EnvelopeSecretItemRecord
): Promise<DecryptedVaultItemEntry> {
  const actorEmail = await requireVerifiedAdminEmail();
  const validationErr = validateVaultItemPayload(item);
  if (validationErr) throw new Error(validationErr);

  const id = isValidSecretDocId(item.id) ? item.id : generateStableSecretItemId();
  const payload: EnvelopeSecretItemRecord = {
    ...item,
    id,
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const encrypted = await encryptItemWithDek(rawDek, payload);
  const path = `${SECRET_ITEMS_COLLECTION}/${id}`;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getItemDocRef(id);
        const existing = await tx.get(ref);
        if (existing.exists()) {
          throw new Error(`Dokumen dengan ID "${id}" sudah ada (penulisan ganda dicegah).`);
        }
        tx.set(ref, {
          encV: encrypted.encV,
          iv: encrypted.iv,
          ct: encrypted.ct,
          keyVersion,
          revision: 1,
          deletedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const histRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          id,
          ITEM_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('h')
        );
        tx.set(histRef, {
          action: 'create',
          revision: 1,
          actorEmail,
          createdAt: serverTimestamp(),
        });
      }),
      'menyimpan link baru ke Firestore'
    );

    const nowIso = new Date().toISOString();
    return {
      item: payload,
      meta: {
        revision: 1,
        keyVersion,
        deletedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  } catch (err) {
    logFirestoreError(err, OperationType.CREATE, path);
    if (err instanceof Error && err.message.includes('penulisan ganda')) {
      throw err;
    }
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

/**
 * Updates an item atomically: ALWAYS snapshots the previous document to versions/ before updating.
 */
export async function updateVaultItem(
  rawDek: Uint8Array,
  keyVersion: number,
  item: EnvelopeSecretItemRecord,
  options?: { restoreFromTrash?: boolean }
): Promise<DecryptedVaultItemEntry> {
  const actorEmail = await requireVerifiedAdminEmail();
  const validationErr = validateVaultItemPayload(item);
  if (validationErr) throw new Error(validationErr);
  if (!isValidSecretDocId(item.id)) {
    throw new Error('ID item tidak valid.');
  }

  const payload: EnvelopeSecretItemRecord = {
    ...item,
    updatedAt: new Date().toISOString(),
  };
  const encrypted = await encryptItemWithDek(rawDek, payload);
  const path = `${SECRET_ITEMS_COLLECTION}/${item.id}`;

  let nextRevision = 2;
  let preservedDeletedAt: string | null = null;
  let preservedCreatedAt: string | null = item.createdAt || null;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getItemDocRef(item.id);
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new Error('Link tidak ditemukan di Firestore.');
        }
        const prev = snap.data() as Record<string, any>;
        const prevRev = clampRevision(prev.revision, 1);
        nextRevision = Math.min(1_000_000, prevRev + 1);
        preservedDeletedAt = options?.restoreFromTrash ? null : timestampToIso(prev.deletedAt);
        preservedCreatedAt = timestampToIso(prev.createdAt) || preservedCreatedAt;

        // 1. Archive previous version snapshot BEFORE overwriting (collision-free ID)
        const verRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          item.id,
          ITEM_VERSIONS_SUBCOLLECTION,
          `v${prevRev}_${makeStableHistoryId('s')}`
        );
        const versionDoc: DocumentData = {
          revision: prevRev,
          encV: Number(prev.encV || 3),
          iv: String(prev.iv || ''),
          ct: String(prev.ct || ''),
          keyVersion: clampRevision(prev.keyVersion, 1),
          deletedAt: prev.deletedAt ?? null,
          archivedAt: serverTimestamp(),
        };
        if (typeof prev.tag === 'string') {
          versionDoc.tag = prev.tag;
        }
        tx.set(verRef, versionDoc);

        // 2. Update live doc (preserve createdAt & optionally restore deletedAt -> null)
        const updatePayload: DocumentData = {
          encV: encrypted.encV,
          iv: encrypted.iv,
          ct: encrypted.ct,
          keyVersion: clampRevision(keyVersion, 1),
          revision: nextRevision,
          updatedAt: serverTimestamp(),
        };
        if (options?.restoreFromTrash) {
          updatePayload.deletedAt = null;
        }
        if (Number(prev.encV) === 1 || Number(prev.encV) === 2) {
          updatePayload.createdAt = serverTimestamp();
        }
        tx.update(ref, updatePayload);

        // 3. Append history entry
        const histRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          item.id,
          ITEM_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('h')
        );
        tx.set(histRef, {
          action: 'update',
          revision: nextRevision,
          actorEmail,
          createdAt: serverTimestamp(),
        });
      }),
      'memperbarui link di Firestore'
    );

    return {
      item: payload,
      meta: {
        revision: nextRevision,
        keyVersion,
        deletedAt: preservedDeletedAt,
        createdAt: preservedCreatedAt,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    if (err instanceof Error && err.message.includes('tidak ditemukan')) {
      throw err;
    }
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

/**
 * Soft-deletes an item (sets deletedAt = serverTimestamp()) while archiving its previous version.
 */
export async function softDeleteVaultItem(itemId: string): Promise<void> {
  const actorEmail = await requireVerifiedAdminEmail();
  if (!isValidSecretDocId(itemId)) throw new Error('ID item tidak valid.');
  const path = `${SECRET_ITEMS_COLLECTION}/${itemId}`;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getItemDocRef(itemId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Link tidak ditemukan di Firestore.');
        const prev = snap.data() as Record<string, any>;
        const prevRev = Number(prev.revision || 1);
        const nextRev = prevRev + 1;

        const verRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          itemId,
          ITEM_VERSIONS_SUBCOLLECTION,
          `v${prevRev}_${makeStableHistoryId('s')}`
        );
        const versionDoc: DocumentData = {
          revision: prevRev,
          encV: Number(prev.encV || 3),
          iv: String(prev.iv || ''),
          ct: String(prev.ct || ''),
          keyVersion: Number(prev.keyVersion || 1),
          deletedAt: prev.deletedAt ?? null,
          archivedAt: serverTimestamp(),
        };
        if (typeof prev.tag === 'string') versionDoc.tag = prev.tag;
        tx.set(verRef, versionDoc);

        tx.update(ref, {
          deletedAt: serverTimestamp(),
          revision: nextRev,
          updatedAt: serverTimestamp(),
        });

        const histRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          itemId,
          ITEM_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('h')
        );
        tx.set(histRef, {
          action: 'soft_delete',
          revision: nextRev,
          actorEmail,
          createdAt: serverTimestamp(),
        });
      }),
      'memindahkan link ke tempat sampah'
    );
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

/**
 * Restores a soft-deleted item from Trash (sets deletedAt = null) while saving previous snapshot.
 */
export async function restoreVaultItem(itemId: string): Promise<void> {
  const actorEmail = await requireVerifiedAdminEmail();
  if (!isValidSecretDocId(itemId)) throw new Error('ID item tidak valid.');
  const path = `${SECRET_ITEMS_COLLECTION}/${itemId}`;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getItemDocRef(itemId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Link tidak ditemukan di Firestore.');
        const prev = snap.data() as Record<string, any>;
        const prevRev = Number(prev.revision || 1);
        const nextRev = prevRev + 1;

        const verRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          itemId,
          ITEM_VERSIONS_SUBCOLLECTION,
          `v${prevRev}_${makeStableHistoryId('s')}`
        );
        const versionDoc: DocumentData = {
          revision: prevRev,
          encV: Number(prev.encV || 3),
          iv: String(prev.iv || ''),
          ct: String(prev.ct || ''),
          keyVersion: Number(prev.keyVersion || 1),
          deletedAt: prev.deletedAt ?? null,
          archivedAt: serverTimestamp(),
        };
        if (typeof prev.tag === 'string') versionDoc.tag = prev.tag;
        tx.set(verRef, versionDoc);

        tx.update(ref, {
          deletedAt: null,
          revision: nextRev,
          updatedAt: serverTimestamp(),
        });

        const histRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          itemId,
          ITEM_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('h')
        );
        tx.set(histRef, {
          action: 'restore',
          revision: nextRev,
          actorEmail,
          createdAt: serverTimestamp(),
        });
      }),
      'memulihkan link dari tempat sampah'
    );
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

/**
 * Permanently deletes an item that is ALREADY in Trash (deletedAt != null).
 * Still archives a final immutable snapshot into versions/ before removing the main doc.
 */
export async function permanentlyDeleteTrashItem(itemId: string): Promise<void> {
  await requireVerifiedAdminEmail();
  if (!isValidSecretDocId(itemId)) throw new Error('ID item tidak valid.');
  const path = `${SECRET_ITEMS_COLLECTION}/${itemId}`;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getItemDocRef(itemId);
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const prev = snap.data() as Record<string, any>;
        if (!prev.deletedAt) {
          throw new Error('Item aktif tidak bisa dihapus permanen. Pindahkan ke Tempat Sampah dulu.');
        }
        const prevRev = Number(prev.revision || 1);
        const verRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          itemId,
          ITEM_VERSIONS_SUBCOLLECTION,
          `v${prevRev}_final_${makeStableHistoryId('s')}`
        );
        const versionDoc: DocumentData = {
          revision: prevRev,
          encV: Number(prev.encV || 3),
          iv: String(prev.iv || ''),
          ct: String(prev.ct || ''),
          keyVersion: Number(prev.keyVersion || 1),
          deletedAt: prev.deletedAt,
          archivedAt: serverTimestamp(),
        };
        if (typeof prev.tag === 'string') versionDoc.tag = prev.tag;
        tx.set(verRef, versionDoc);
        tx.delete(ref);
      }),
      'menghapus permanen item dari tempat sampah'
    );
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, path);
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}

/**
 * Moves all active items to Trash via soft delete (never permanently wipes data).
 */
export async function softDeleteAllActiveItems(itemIds: string[]): Promise<number> {
  const actorEmail = await requireVerifiedAdminEmail();
  const validIds = itemIds.filter((id) => isValidSecretDocId(id));
  let count = 0;

  // Snapshot previous state and update revision safely per item so nothing is lost
  for (const id of validIds) {
    try {
      await withTimeout(
        runTransaction(db, async (tx) => {
          const ref = getItemDocRef(id);
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const prev = snap.data() as Record<string, any>;
          if (prev.deletedAt) return;
          const prevRev = clampRevision(prev.revision, 1);
          const nextRev = Math.min(1_000_000, prevRev + 1);

          const verRef = doc(
            db,
            SECRET_ITEMS_COLLECTION,
            id,
            ITEM_VERSIONS_SUBCOLLECTION,
            `v${prevRev}_${makeStableHistoryId('s')}`
          );
          const verDoc: DocumentData = {
            revision: prevRev,
            encV: Number(prev.encV || 3),
            iv: String(prev.iv || ''),
            ct: String(prev.ct || ''),
            keyVersion: clampRevision(prev.keyVersion, 1),
            deletedAt: null,
            archivedAt: serverTimestamp(),
          };
          if (typeof prev.tag === 'string') verDoc.tag = prev.tag;
          tx.set(verRef, verDoc);

          tx.update(ref, {
            deletedAt: serverTimestamp(),
            revision: nextRev,
            updatedAt: serverTimestamp(),
          });

          const histRef = doc(
            db,
            SECRET_ITEMS_COLLECTION,
            id,
            ITEM_HISTORY_SUBCOLLECTION,
            makeStableHistoryId('h')
          );
          tx.set(histRef, {
            action: 'soft_delete',
            revision: nextRev,
            actorEmail,
            createdAt: serverTimestamp(),
          });
          count += 1;
        }),
        'memindahkan link ke tempat sampah'
      );
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `${SECRET_ITEMS_COLLECTION}/${id}`);
    }
  }
  return count;
}

export async function fetchItemHistoryAndVersions(itemId: string): Promise<{
  history: VaultItemHistoryEntry[];
  versions: VaultItemVersionEntry[];
}> {
  await requireVerifiedAdminEmail();
  if (!isValidSecretDocId(itemId)) {
    throw new Error('ID item tidak valid.');
  }
  const histCol = collection(db, SECRET_ITEMS_COLLECTION, itemId, ITEM_HISTORY_SUBCOLLECTION);
  const verCol = collection(db, SECRET_ITEMS_COLLECTION, itemId, ITEM_VERSIONS_SUBCOLLECTION);

  const [histSnap, verSnap] = await Promise.all([
    withTimeout(getDocs(query(histCol, orderBy('createdAt', 'desc'), limit(20))), 'membaca riwayat item'),
    withTimeout(getDocs(query(verCol, orderBy('archivedAt', 'desc'), limit(20))), 'membaca versi item'),
  ]);

  const history: VaultItemHistoryEntry[] = histSnap.docs.map((d) => {
    const data = d.data() as Record<string, any>;
    return {
      id: d.id,
      action: data.action || 'update',
      revision: Number(data.revision || 1),
      actorEmail: String(data.actorEmail || ''),
      createdAt: timestampToIso(data.createdAt),
    };
  });

  const versions: VaultItemVersionEntry[] = verSnap.docs.map((d) => {
    const data = d.data() as Record<string, any>;
    return {
      id: d.id,
      revision: Number(data.revision || 0),
      encV: Number(data.encV || 3),
      iv: String(data.iv || ''),
      ct: String(data.ct || ''),
      ...(typeof data.tag === 'string' ? { tag: data.tag } : {}),
      ...(typeof data.keyVersion === 'number' ? { keyVersion: data.keyVersion } : {}),
      deletedAt: timestampToIso(data.deletedAt),
      archivedAt: timestampToIso(data.archivedAt),
    };
  });

  return { history, versions };
}

export async function restoreItemFromVersionSnapshot(
  rawDek: Uint8Array,
  keyVersion: number,
  itemId: string,
  version: VaultItemVersionEntry
): Promise<EnvelopeSecretItemRecord> {
  if (version.encV !== ENVELOPE_ITEM_VERSION) {
    throw new Error('Versi lama ini memakai format legacy dan perlu dimigrasi terlebih dahulu.');
  }
  const decrypted = await decryptItemWithDek<EnvelopeSecretItemRecord>(rawDek, {
    encV: 3,
    iv: version.iv,
    ct: version.ct,
  });
  await updateVaultItem(
    rawDek,
    keyVersion,
    {
      ...decrypted,
      id: itemId,
      updatedAt: new Date().toISOString(),
    },
    { restoreFromTrash: true }
  );
  return { ...decrypted, id: itemId };
}

/**
 * Exports an encrypted JSON backup straight from Firestore (zero plaintext DEK or links).
 */
export async function exportEncryptedVaultBackup(
  keyring: VaultKeyringData
): Promise<BackupFileFormatV1> {
  await requireVerifiedAdminEmail();
  const docs = await fetchAllSecretItemDocs();

  const items: BackupFileFormatV1['items'] = [];
  for (const docSnap of docs) {
    const data = docSnap.data() as Record<string, any>;
    if (Number(data.encV) !== ENVELOPE_ITEM_VERSION) continue;
    items.push({
      id: docSnap.id,
      encV: 3,
      iv: String(data.iv || ''),
      ct: String(data.ct || ''),
      keyVersion: Number(data.keyVersion || 1),
      revision: Number(data.revision || 1),
      deletedAt: timestampToIso(data.deletedAt),
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    });
  }

  return {
    format: 'alfreelnc-secret-lock-backup-v1',
    exportedAt: new Date().toISOString(),
    keyring: {
      version: keyring.version,
      keyVersion: keyring.keyVersion,
      kdf: keyring.kdf,
      iterations: keyring.iterations,
      dekFingerprint: keyring.dekFingerprint,
      passwordWrap: keyring.passwordWrap,
      recoveryWrap: keyring.recoveryWrap,
      previousPasswordWraps: keyring.previousPasswordWraps || [],
    },
    items,
  };
}

/**
 * Imports an encrypted JSON backup into Firestore safely using writeBatch.
 * - If backup uses the same DEK fingerprint, ciphertexts are imported directly.
 * - If backup uses a different DEK, backupSecret (password or recovery key) is used to decrypt
 *   and re-encrypt every item with the current active DEK.
 * - Existing items with matching IDs have their previous version archived BEFORE updating.
 */
export async function importEncryptedVaultBackup(params: {
  rawJson: unknown;
  activeRawDek: Uint8Array;
  activeKeyring: VaultKeyringData;
  backupSecret?: string;
}): Promise<BackupImportResult> {
  const actorEmail = await requireVerifiedAdminEmail();
  const validation = validateBackupJson(params.rawJson);
  if (validation.ok === false) {
    throw new Error(validation.error);
  }
  const { backup } = validation;
  const sameDek = backup.keyring.dekFingerprint === params.activeKeyring.dekFingerprint;

  let backupDek: Uint8Array | null = null;
  if (!sameDek) {
    const secret = String(params.backupSecret || '').trim();
    if (!secret) {
      throw new Error(
        'Cadangan ini dienkripsi dengan kunci berbeda. Masukkan password cadangan atau recovery key cadangan untuk mengimpor.'
      );
    }
    try {
      const unlocked = await unlockDekWithPassword(backup.keyring, secret);
      backupDek = unlocked.rawDek;
    } catch {
      backupDek = await unlockDekWithRecoveryKey(backup.keyring, secret);
    }
  }

  // Read ALL existing doc IDs & snapshots in paginated passes
  const existingDocs = await fetchAllSecretItemDocs();
  const existingMap = new Map<string, Record<string, any>>();
  existingDocs.forEach((d) => existingMap.set(d.id, d.data() as Record<string, any>));

  const result: BackupImportResult = {
    imported: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };

  interface PreparedImportOp {
    id: string;
    kind: 'create' | 'update';
    applyToBatch: (batch: ReturnType<typeof writeBatch>) => void;
  }

  const CHUNK_SIZE = 80;
  for (let i = 0; i < backup.items.length; i += CHUNK_SIZE) {
    const chunk = backup.items.slice(i, i + CHUNK_SIZE);
    const ops: PreparedImportOp[] = [];

    for (const entry of chunk) {
      try {
        let finalIv = entry.iv;
        let finalCt = entry.ct;

        // Verify decryption integrity before writing anything
        if (sameDek) {
          await decryptItemWithDek<EnvelopeSecretItemRecord>(params.activeRawDek, {
            encV: 3,
            iv: entry.iv,
            ct: entry.ct,
          });
        } else if (backupDek) {
          const decrypted = await decryptItemWithDek<EnvelopeSecretItemRecord>(backupDek, {
            encV: 3,
            iv: entry.iv,
            ct: entry.ct,
          });
          const reenc = await encryptItemWithDek(params.activeRawDek, decrypted);
          finalIv = reenc.iv;
          finalCt = reenc.ct;
        }

        const ref = getItemDocRef(entry.id);
        const existing = existingMap.get(entry.id);
        const safeDeletedTs = safeTimestampFromIso(entry.deletedAt);

        if (existing) {
          const isLegacyDoc = Number(existing.encV) === 1 || Number(existing.encV) === 2;
          // Skip identical ciphertext & deleted state ONLY when already on encV 3
          const existingDeleted = Boolean(existing.deletedAt);
          const backupDeleted = Boolean(safeDeletedTs);
          if (
            !isLegacyDoc &&
            Number(existing.encV) === ENVELOPE_ITEM_VERSION &&
            sameDek &&
            existing.ct === finalCt &&
            existing.iv === finalIv &&
            existingDeleted === backupDeleted
          ) {
            result.skipped += 1;
            continue;
          }

          const prevRev = clampRevision(existing.revision, 1);
          const nextRev = Math.min(1_000_000, prevRev + 1);
          const verDocId = `v${prevRev}_imp_${makeStableHistoryId('s')}`;
          const histDocId = makeStableHistoryId('h');

          ops.push({
            id: entry.id,
            kind: 'update',
            applyToBatch: (b) => {
              const verRef = doc(
                db,
                SECRET_ITEMS_COLLECTION,
                entry.id,
                ITEM_VERSIONS_SUBCOLLECTION,
                verDocId
              );
              const verDoc: DocumentData = {
                revision: prevRev,
                encV: Number(existing.encV || 3),
                iv: String(existing.iv || ''),
                ct: String(existing.ct || ''),
                keyVersion: clampRevision(existing.keyVersion, 1),
                deletedAt: existing.deletedAt ?? null,
                archivedAt: serverTimestamp(),
              };
              if (typeof existing.tag === 'string') verDoc.tag = existing.tag;
              b.set(verRef, verDoc);

              const updatePayload: DocumentData = {
                encV: 3,
                iv: finalIv,
                ct: finalCt,
                keyVersion: clampRevision(params.activeKeyring.keyVersion, 1),
                revision: nextRev,
                deletedAt: safeDeletedTs,
                updatedAt: serverTimestamp(),
              };
              if (isLegacyDoc) {
                updatePayload.createdAt = serverTimestamp();
              }
              b.update(ref, updatePayload);

              const histRef = doc(
                db,
                SECRET_ITEMS_COLLECTION,
                entry.id,
                ITEM_HISTORY_SUBCOLLECTION,
                histDocId
              );
              b.set(histRef, {
                action: 'import',
                revision: nextRev,
                actorEmail,
                createdAt: serverTimestamp(),
              });
            },
          });
        } else {
          const clampedRev = clampRevision(entry.revision, 1);
          const histDocId = makeStableHistoryId('h');
          ops.push({
            id: entry.id,
            kind: 'create',
            applyToBatch: (b) => {
              b.set(ref, {
                encV: 3,
                iv: finalIv,
                ct: finalCt,
                keyVersion: clampRevision(params.activeKeyring.keyVersion, 1),
                revision: clampedRev,
                deletedAt: safeDeletedTs,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              const histRef = doc(
                db,
                SECRET_ITEMS_COLLECTION,
                entry.id,
                ITEM_HISTORY_SUBCOLLECTION,
                histDocId
              );
              b.set(histRef, {
                action: 'import',
                revision: clampedRev,
                actorEmail,
                createdAt: serverTimestamp(),
              });
            },
          });
        }
      } catch (itemErr) {
        result.failed += 1;
        result.errors.push(
          `${entry.id}: ${itemErr instanceof Error ? itemErr.message : String(itemErr)}`
        );
      }
    }

    if (ops.length === 0) continue;

    try {
      const batch = writeBatch(db);
      for (const op of ops) op.applyToBatch(batch);
      await withTimeout(batch.commit(), 'mengimpor cadangan ke Firestore');
      for (const op of ops) {
        if (op.kind === 'create') result.imported += 1;
        else result.updated += 1;
      }
    } catch {
      // Fallback per-item so 1 failing item never blocks recovery of all other items in the chunk
      for (const op of ops) {
        try {
          const single = writeBatch(db);
          op.applyToBatch(single);
          await withTimeout(single.commit(), `mengimpor item ${op.id}`);
          if (op.kind === 'create') result.imported += 1;
          else result.updated += 1;
        } catch (singleErr) {
          result.failed += 1;
          result.errors.push(
            `${op.id}: ${singleErr instanceof Error ? singleErr.message : String(singleErr)}`
          );
        }
      }
    }
  }

  // Record import event in keyring history
  try {
    const histRef = doc(
      db,
      SECRET_LOCK_META_COLLECTION,
      VAULT_KEYRING_DOC_ID,
      KEYRING_HISTORY_SUBCOLLECTION,
      makeStableHistoryId('kr')
    );
    const batch = writeBatch(db);
    batch.set(histRef, {
      action: 'import_backup',
      keyVersion: params.activeKeyring.keyVersion,
      actorEmail,
      note: `Impor: +${result.imported} baru, ${result.updated} diperbarui, ${result.skipped} dilewati, ${result.failed} gagal`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch {
    // non-fatal history log
  }

  // Keep reference to auth currentUser for TS lint clarity
  void auth.currentUser;

  return result;
}

/**
 * Safely upgrades a legacy encV 1/2 document into encV 3 using the active DEK,
 * archiving the original legacy doc into versions/v0_legacy first.
 */
export async function migrateLegacyItemToEnvelope(
  rawDek: Uint8Array,
  keyVersion: number,
  legacyId: string,
  decryptedItem: EnvelopeSecretItemRecord
): Promise<void> {
  const actorEmail = await requireVerifiedAdminEmail();
  if (!isValidSecretDocId(legacyId)) throw new Error('ID item legacy tidak valid.');
  const encrypted = await encryptItemWithDek(rawDek, { ...decryptedItem, id: legacyId });
  const path = `${SECRET_ITEMS_COLLECTION}/${legacyId}`;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = getItemDocRef(legacyId);
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const prev = snap.data() as Record<string, any>;
        if (Number(prev.encV) === ENVELOPE_ITEM_VERSION) return;

        // Archive original legacy envelope before migrating
        const verRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          legacyId,
          ITEM_VERSIONS_SUBCOLLECTION,
          `v0_legacy_${makeStableHistoryId('s')}`
        );
        const verDoc: DocumentData = {
          revision: 0,
          encV: Number(prev.encV || 1),
          iv: String(prev.iv || ''),
          ct: String(prev.ct || ''),
          deletedAt: null,
          archivedAt: serverTimestamp(),
        };
        if (typeof prev.tag === 'string') verDoc.tag = prev.tag;
        tx.set(verRef, verDoc);

        tx.set(ref, {
          encV: 3,
          iv: encrypted.iv,
          ct: encrypted.ct,
          keyVersion,
          revision: 1,
          deletedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const histRef = doc(
          db,
          SECRET_ITEMS_COLLECTION,
          legacyId,
          ITEM_HISTORY_SUBCOLLECTION,
          makeStableHistoryId('h')
        );
        tx.set(histRef, {
          action: 'migrate',
          revision: 1,
          actorEmail,
          createdAt: serverTimestamp(),
        });
      }),
      'memigrasikan dokumen lama ke format envelope'
    );
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    const info = classifySecretFirestoreError(err);
    throw new Error(info.message);
  }
}
