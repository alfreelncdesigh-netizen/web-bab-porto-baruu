import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, db } from './firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  isQuotaError,
  logFirestoreError,
  OperationType,
} from './firestoreErrorHandler';

export const SECRET_ITEMS_COLLECTION = 'secret_items';
export const SECRET_LOCK_META_COLLECTION = 'secret_lock_meta';
export const BACKUP_CODES_DOC_ID = 'backup_codes';

const MASTER_ADMIN_EMAILS = new Set([
  'albianavl.co@gmail.com',
  'alfreelnc.desigh@gmail.com',
]);

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,120}$/;
const FIRESTORE_DATABASE_ID = (firebaseConfig as any).firestoreDatabaseId || 'alfreelncwebsite';
const FIRESTORE_PROJECT_ID = firebaseConfig.projectId || 'portofolio-albianfreelnc';

const GOOGLE_SIGNIN_TIMEOUT_MS = 90000;
const AUTH_STATE_READY_TIMEOUT_MS = 3500;
const FIRESTORE_LOAD_TIMEOUT_MS = 10000;
const FIRESTORE_WRITE_TIMEOUT_MS = 12000;
const ALLOWED_ENVELOPE_KEYS = new Set(['encV', 'iv', 'tag', 'ct', 'createdAt', 'updatedAt']);

let inFlightGoogleSignIn: Promise<
  { ok: true; email: string } | { ok: false; error: string }
> | null = null;

function getCurrentHostname(): string {
  if (typeof window === 'undefined') return '';
  return String(window.location?.hostname || '').trim();
}

export async function waitForSecretLockAuthReady(
  timeoutMs = AUTH_STATE_READY_TIMEOUT_MS
): Promise<User | null> {
  if (typeof auth.authStateReady === 'function') {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        auth.authStateReady(),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
    } catch {
      // ignore and fall back to currentUser
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return auth.currentUser;
}

export function subscribeSecretLockAuthState(
  callback: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

export interface EncryptedSecretItemDoc {
  encV: 1 | 2;
  iv: string;
  tag: string;
  ct: string;
  createdAt: string;
  updatedAt: string;
}

export interface RawSecretItemDoc {
  id: string;
  data: Record<string, any>;
}

export interface BackupCodeHashEntry {
  id: string;
  hash: string;
  used: boolean;
  usedAt?: string;
}

export interface StoredBackupCodesDoc {
  version: 1;
  codes: BackupCodeHashEntry[];
  updatedAt: string;
}

export type SecretFirestoreErrorCode =
  | 'FIRESTORE_AUTH_REQUIRED'
  | 'FIRESTORE_PERMISSION_DENIED'
  | 'FIRESTORE_QUOTA_EXCEEDED'
  | 'FIRESTORE_INVALID_ID'
  | 'FIRESTORE_ERROR';

export interface SecretFirestoreErrorInfo {
  code: SecretFirestoreErrorCode;
  message: string;
}

export function isValidSecretDocId(id: string): boolean {
  return VALID_DOC_ID_RE.test(String(id || '').trim());
}

export function isVerifiedMasterAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.email) return false;
  if (!user.emailVerified) return false;
  return MASTER_ADMIN_EMAILS.has(user.email.trim().toLowerCase());
}

export function getSecretLockGoogleAuthStatus(): {
  signedIn: boolean;
  isMasterAdmin: boolean;
  email: string | null;
  emailVerified: boolean;
} {
  const user = auth.currentUser;
  return {
    signedIn: Boolean(user),
    isMasterAdmin: isVerifiedMasterAdminUser(user),
    email: user?.email ?? null,
    emailVerified: Boolean(user?.emailVerified),
  };
}

export async function signInSecretLockGoogleAdmin(): Promise<
  | { ok: true; email: string }
  | { ok: false; error: string }
> {
  if (inFlightGoogleSignIn) {
    return inFlightGoogleSignIn;
  }

  const run = async (): Promise<
    { ok: true; email: string } | { ok: false; error: string }
  > => {
    const existing = await waitForSecretLockAuthReady(2500);
    if (isVerifiedMasterAdminUser(existing) && existing?.email) {
      return { ok: true, email: existing.email };
    }

    const hostname = getCurrentHostname();
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await setPersistence(auth, browserLocalPersistence).catch(async (err) => {
        console.warn('[SecretLock Auth] setPersistence notice:', err?.code || err?.message || err);
        await setPersistence(auth, browserSessionPersistence).catch(() => {});
      });
      if (auth.currentUser && !isVerifiedMasterAdminUser(auth.currentUser)) {
        await signOut(auth).catch(() => {});
      }
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error('Waktu tunggu verifikasi Google habis.');
          (timeoutErr as any).code = 'auth/popup-timeout';
          reject(timeoutErr);
        }, GOOGLE_SIGNIN_TIMEOUT_MS);
      });

      const cred = await Promise.race([
        signInWithPopup(auth, provider),
        timeoutPromise,
      ]);

      const user = cred.user;
      if (!user?.email) {
        await signOut(auth).catch(() => {});
        return { ok: false, error: 'Akun Google tidak memiliki alamat email yang terbaca.' };
      }
      if (!user.emailVerified) {
        await signOut(auth).catch(() => {});
        return { ok: false, error: 'Email akun Google belum terverifikasi.' };
      }
      const lowerEmail = user.email.trim().toLowerCase();
      if (!MASTER_ADMIN_EMAILS.has(lowerEmail)) {
        await signOut(auth).catch(() => {});
        return {
          ok: false,
          error: `Akun ${user.email} bukan akun admin terdaftar untuk Secret Lock.`,
        };
      }
      return { ok: true, email: user.email };
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || err || '');
      if (code === 'auth/popup-timeout') {
        return {
          ok: false,
          error:
            `Verifikasi Google terlalu lama (timeout 90 detik). Pastikan popup tidak diblokir/ditutup di iframe, atau buka website di tab baru` +
            (hostname
              ? ` dan pastikan domain "${hostname}" terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`
              : '.'),
        };
      }
      if (code === 'auth/unauthorized-domain') {
        return {
          ok: false,
          error:
            `Domain "${hostname || 'saat ini'}" belum diizinkan untuk login Google. Tambahkan domain tersebut di Firebase Console → Authentication → Settings → Authorized domains.`,
        };
      }
      if (code === 'auth/operation-not-allowed') {
        return {
          ok: false,
          error:
            'Login Google belum diaktifkan di Firebase Console → Authentication → Sign-in method → Google.',
        };
      }
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        return { ok: false, error: 'Jendela login Google ditutup sebelum selesai.' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          error: 'Popup login Google diblokir oleh browser. Izinkan popup lalu coba lagi.',
        };
      }
      if (code === 'auth/network-request-failed') {
        return {
          ok: false,
          error: 'Koneksi jaringan ke layanan login Google gagal. Periksa internet lalu coba lagi.',
        };
      }
      return { ok: false, error: `Gagal login Google Admin: ${msg || 'Coba lagi.'}` };
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  inFlightGoogleSignIn = run().finally(() => {
    inFlightGoogleSignIn = null;
  });
  return inFlightGoogleSignIn;
}

export function classifySecretFirestoreError(err: unknown): SecretFirestoreErrorInfo {
  const code = String((err as any)?.code || '').toLowerCase();
  const msg = String((err as Error)?.message || err || '');
  const lower = msg.toLowerCase();

  if (isQuotaError(err)) {
    return {
      code: 'FIRESTORE_QUOTA_EXCEEDED',
      message:
        `Kuota harian Firestore sudah habis. Kuota akan direset besok (tengah malam Pacific). ` +
        `Detail: https://console.firebase.google.com/project/${FIRESTORE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`,
    };
  }

  if (
    code === 'permission-denied' ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission_denied')
  ) {
    if (!isVerifiedMasterAdminUser(auth.currentUser)) {
      return {
        code: 'FIRESTORE_AUTH_REQUIRED',
        message:
          'Silakan verifikasi akun Google Admin terdaftar untuk membaca dan menyimpan data terenkripsi Secret Lock langsung ke Firestore.',
      };
    }
    return {
      code: 'FIRESTORE_PERMISSION_DENIED',
      message:
        `Akses Firestore ditolak (${code || 'permission-denied'}). ` +
        `Pastikan aturan firestore.rules terbaru sudah aktif di proyek "${FIRESTORE_PROJECT_ID}" dan Anda masuk dengan email admin terdaftar.` +
        (msg ? ` Detail: ${msg}` : ''),
    };
  }

  if (code === 'unauthenticated') {
    return {
      code: 'FIRESTORE_AUTH_REQUIRED',
      message:
        'Sesi Google Admin diperlukan untuk mengakses koleksi Secret Lock di Firestore.',
    };
  }

  if (code === 'failed-precondition') {
    return {
      code: 'FIRESTORE_ERROR',
      message:
        `Gagal memuat (failed-precondition — indeks Firestore mungkin belum dibuat atau query membutuhkan indeks): ${msg}`,
    };
  }

  if (code === 'deadline-exceeded' || lower.includes('timeout')) {
    return {
      code: 'FIRESTORE_ERROR',
      message:
        `Gagal memuat: batas waktu 10 detik terlampaui saat menghubungi Firestore (${FIRESTORE_PROJECT_ID} / ${FIRESTORE_DATABASE_ID}). Periksa koneksi dan pastikan database "${FIRESTORE_DATABASE_ID}" aktif.`,
    };
  }

  if (
    code === 'not-found' ||
    (lower.includes('database') && lower.includes('does not exist'))
  ) {
    return {
      code: 'FIRESTORE_ERROR',
      message:
        `Database Firestore "${FIRESTORE_DATABASE_ID}" belum dibuat di proyek "${FIRESTORE_PROJECT_ID}" (${code || 'not-found'}). ` +
        `Buka Firebase Console → Build → Firestore Database → Create database, lalu terbitkan firestore.rules.` +
        (msg ? ` Detail: ${msg}` : ''),
    };
  }

  if (code === 'unavailable') {
    return {
      code: 'FIRESTORE_ERROR',
      message:
        `Layanan Firestore sedang tidak terjangkau (${code}). Periksa koneksi internet lalu coba lagi.`,
    };
  }

  if (code === 'invalid-argument') {
    return {
      code: 'FIRESTORE_ERROR',
      message:
        msg || `Data item tidak valid untuk disimpan ke Firestore (${code}).`,
    };
  }

  return {
    code: 'FIRESTORE_ERROR',
    message: `${code ? `[${code}] ` : ''}${msg || 'Gagal mengakses Cloud Firestore.'}`,
  };
}

function assertValidEncryptedEnvelope(docData: EncryptedSecretItemDoc): void {
  if (!docData || typeof docData !== 'object') {
    const err = new Error('Format amplop terenkripsi Secret Lock tidak valid.');
    (err as any).code = 'invalid-argument';
    throw err;
  }
  const keys = Object.keys(docData);
  const invalidKey = keys.find((k) => !ALLOWED_ENVELOPE_KEYS.has(k));
  if (invalidKey || keys.length !== ALLOWED_ENVELOPE_KEYS.size) {
    const err = new Error('Skema dokumen terenkripsi Secret Lock tidak sesuai dengan firestore.rules.');
    (err as any).code = 'invalid-argument';
    throw err;
  }
  if (docData.encV !== 1 && docData.encV !== 2) {
    const err = new Error('Versi enkripsi item Secret Lock tidak dikenali.');
    (err as any).code = 'invalid-argument';
    throw err;
  }
  if (typeof docData.iv !== 'string' || docData.iv.length < 12 || docData.iv.length > 200) {
    const err = new Error('IV enkripsi item Secret Lock tidak valid.');
    (err as any).code = 'invalid-argument';
    throw err;
  }
  if (typeof docData.tag !== 'string' || docData.tag.length < 16 || docData.tag.length > 200) {
    const err = new Error('Tag autentikasi enkripsi item Secret Lock tidak valid.');
    (err as any).code = 'invalid-argument';
    throw err;
  }
  if (typeof docData.ct !== 'string' || docData.ct.length < 1 || docData.ct.length > 950000) {
    const err = new Error(
      'Ukuran data terenkripsi item terlalu besar (melebihi batas 950 KB Firestore). Kurangi ukuran gambar inline atau teks.'
    );
    (err as any).code = 'invalid-argument';
    throw err;
  }
  if (
    typeof docData.createdAt !== 'string' ||
    docData.createdAt.length < 1 ||
    docData.createdAt.length > 64 ||
    typeof docData.updatedAt !== 'string' ||
    docData.updatedAt.length < 1 ||
    docData.updatedAt.length > 64
  ) {
    const err = new Error('Timestamp item Secret Lock tidak valid.');
    (err as any).code = 'invalid-argument';
    throw err;
  }
}

function buildAuthRequiredError(): Error {
  const err = new Error(
    'Silakan verifikasi akun Google Admin terdaftar untuk mengakses data Secret Lock di Firestore.'
  );
  (err as any).code = 'unauthenticated';
  return err;
}

function withFirestoreTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Batas waktu ${Math.round(timeoutMs / 1000)} detik terlampaui saat ${label}.`);
      (err as any).code = 'deadline-exceeded';
      reject(err);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export async function listRawSecretItemDocsFromClient(
  maxItems = 500
): Promise<RawSecretItemDoc[]> {
  const currentUser = await waitForSecretLockAuthReady();
  console.log('[SecretLock Firestore] Auth status before query:', {
    projectId: FIRESTORE_PROJECT_ID,
    databaseId: FIRESTORE_DATABASE_ID,
    signedIn: Boolean(currentUser),
    email: currentUser?.email || null,
    emailVerified: Boolean(currentUser?.emailVerified),
    isMasterAdmin: isVerifiedMasterAdminUser(currentUser),
  });

  if (!isVerifiedMasterAdminUser(currentUser)) {
    throw buildAuthRequiredError();
  }

  const limitNum = Math.max(1, Math.min(500, maxItems));
  const colRef = collection(db, SECRET_ITEMS_COLLECTION);
  let snap;
  try {
    try {
      snap = await withFirestoreTimeout(
        getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(limitNum))),
        FIRESTORE_LOAD_TIMEOUT_MS,
        'membaca secret_items'
      );
    } catch (indexErr: any) {
      const code = String(indexErr?.code || '').toLowerCase();
      const msg = String(indexErr?.message || indexErr || '').toLowerCase();
      if (code === 'failed-precondition' || msg.includes('index')) {
        console.log('[SecretLock Firestore] orderBy index unavailable, falling back to plain query:', {
          code,
          message: indexErr?.message || String(indexErr),
        });
        snap = await withFirestoreTimeout(
          getDocs(query(colRef, limit(limitNum))),
          FIRESTORE_LOAD_TIMEOUT_MS,
          'membaca secret_items (fallback tanpa orderBy)'
        );
      } else {
        throw indexErr;
      }
    }
  } catch (err: any) {
    console.log('[SecretLock Firestore] Query error:', {
      code: err?.code || 'unknown',
      message: err?.message || String(err),
      projectId: FIRESTORE_PROJECT_ID,
      databaseId: FIRESTORE_DATABASE_ID,
    });
    logFirestoreError(err, OperationType.LIST, SECRET_ITEMS_COLLECTION);
    throw err;
  }

  const out: RawSecretItemDoc[] = [];
  snap.forEach((docSnap) => {
    out.push({
      id: docSnap.id,
      data: docSnap.data() as Record<string, any>,
    });
  });
  console.log('[SecretLock Firestore] Docs read count:', out.length);
  return out;
}

export async function writeEncryptedSecretItemDocToClient(
  id: string,
  docData: EncryptedSecretItemDoc
): Promise<void> {
  if (!isValidSecretDocId(id)) {
    const err = new Error('ID item tidak valid.');
    (err as any).code = 'invalid-argument';
    throw err;
  }
  assertValidEncryptedEnvelope(docData);
  const currentUser = await waitForSecretLockAuthReady();
  if (!isVerifiedMasterAdminUser(currentUser)) {
    throw buildAuthRequiredError();
  }

  const path = `${SECRET_ITEMS_COLLECTION}/${id}`;
  try {
    await withFirestoreTimeout(
      setDoc(doc(db, SECRET_ITEMS_COLLECTION, id), docData, { merge: false }),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'menyimpan item ke secret_items'
    );
  } catch (err) {
    console.log('[SecretLock Firestore] Write error:', {
      path,
      code: (err as any)?.code || 'unknown',
      message: (err as any)?.message || String(err),
    });
    logFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function batchWriteEncryptedSecretItemDocsToClient(
  entries: Array<{ id: string; doc: EncryptedSecretItemDoc }>
): Promise<number> {
  if (entries.length === 0) return 0;
  const currentUser = await waitForSecretLockAuthReady();
  if (!isVerifiedMasterAdminUser(currentUser)) {
    throw buildAuthRequiredError();
  }

  const validEntries = entries.filter((e) => {
    if (!isValidSecretDocId(e.id)) return false;
    try {
      assertValidEncryptedEnvelope(e.doc);
      return true;
    } catch {
      return false;
    }
  });
  let written = 0;
  const BATCH_SIZE = 200;

  try {
    for (let i = 0; i < validEntries.length; i += BATCH_SIZE) {
      const chunk = validEntries.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        batch.set(doc(db, SECRET_ITEMS_COLLECTION, entry.id), entry.doc, { merge: false });
        written += 1;
      }
      await withFirestoreTimeout(
        batch.commit(),
        FIRESTORE_WRITE_TIMEOUT_MS,
        'menyimpan batch secret_items'
      );
    }
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, SECRET_ITEMS_COLLECTION);
    throw err;
  }
  return written;
}

export async function deleteSecretItemDocFromClient(id: string): Promise<void> {
  if (!isValidSecretDocId(id)) {
    const err = new Error('ID item tidak valid.');
    (err as any).code = 'invalid-argument';
    throw err;
  }
  const currentUser = await waitForSecretLockAuthReady();
  if (!isVerifiedMasterAdminUser(currentUser)) {
    throw buildAuthRequiredError();
  }

  const path = `${SECRET_ITEMS_COLLECTION}/${id}`;
  try {
    await withFirestoreTimeout(
      deleteDoc(doc(db, SECRET_ITEMS_COLLECTION, id)),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'menghapus item dari secret_items'
    );
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, path);
    throw err;
  }
}

export async function clearAllSecretItemDocsFromClient(): Promise<number> {
  const currentUser = await waitForSecretLockAuthReady();
  if (!isVerifiedMasterAdminUser(currentUser)) {
    throw buildAuthRequiredError();
  }

  let deleted = 0;
  try {
    while (true) {
      const snap = await withFirestoreTimeout(
        getDocs(query(collection(db, SECRET_ITEMS_COLLECTION), limit(200))),
        FIRESTORE_LOAD_TIMEOUT_MS,
        'membaca secret_items untuk reset'
      );
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await withFirestoreTimeout(
        batch.commit(),
        FIRESTORE_WRITE_TIMEOUT_MS,
        'menghapus semua secret_items'
      );
      deleted += snap.size;
      if (snap.size < 200) break;
    }
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, SECRET_ITEMS_COLLECTION);
    throw err;
  }
  return deleted;
}

export async function readBackupCodesDocFromClient(): Promise<StoredBackupCodesDoc | null> {
  const currentUser = await waitForSecretLockAuthReady();
  if (!isVerifiedMasterAdminUser(currentUser)) {
    return null;
  }

  const path = `${SECRET_LOCK_META_COLLECTION}/${BACKUP_CODES_DOC_ID}`;
  try {
    const snap = await withFirestoreTimeout(
      getDoc(doc(db, SECRET_LOCK_META_COLLECTION, BACKUP_CODES_DOC_ID)),
      FIRESTORE_LOAD_TIMEOUT_MS,
      'membaca backup_codes'
    );
    if (!snap.exists()) return null;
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
  } catch (err) {
    logFirestoreError(err, OperationType.GET, path);
    return null;
  }
}

export async function saveBackupCodesDocToClient(
  docData: StoredBackupCodesDoc
): Promise<boolean> {
  const currentUser = await waitForSecretLockAuthReady();
  if (!isVerifiedMasterAdminUser(currentUser)) {
    return false;
  }

  const path = `${SECRET_LOCK_META_COLLECTION}/${BACKUP_CODES_DOC_ID}`;
  try {
    await withFirestoreTimeout(
      setDoc(doc(db, SECRET_LOCK_META_COLLECTION, BACKUP_CODES_DOC_ID), docData, {
        merge: false,
      }),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'menyimpan backup_codes'
    );
    return true;
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}
