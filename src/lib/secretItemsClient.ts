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
  onAuthStateChanged,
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
const FIRESTORE_DATABASE_ID = (firebaseConfig as any).firestoreDatabaseId || '(default)';
const FIRESTORE_PROJECT_ID = firebaseConfig.projectId || 'portofolio-albianfreelnc';

const GOOGLE_SIGNIN_TIMEOUT_MS = 25000;
const AUTH_STATE_READY_TIMEOUT_MS = 3500;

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
            `Verifikasi Google terlalu lama (timeout 25 detik). Pastikan popup tidak diblokir/ditutup di iframe, atau buka website di tab baru` +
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
        'Akses Firestore ditolak untuk akun ini. Pastikan aturan firestore.rules terbaru sudah aktif dan Anda masuk dengan email admin terdaftar.',
    };
  }

  if (code === 'unauthenticated') {
    return {
      code: 'FIRESTORE_AUTH_REQUIRED',
      message:
        'Sesi Google Admin diperlukan untuk mengakses koleksi Secret Lock di Firestore.',
    };
  }

  if (
    code === 'not-found' ||
    (lower.includes('database') && lower.includes('does not exist'))
  ) {
    return {
      code: 'FIRESTORE_ERROR',
      message:
        `Database Firestore "${FIRESTORE_DATABASE_ID}" belum dibuat di proyek "${FIRESTORE_PROJECT_ID}". ` +
        `Buka Firebase Console → Build → Firestore Database → Create database, lalu terbitkan firestore.rules.`,
    };
  }

  return {
    code: 'FIRESTORE_ERROR',
    message: msg || 'Gagal mengakses Cloud Firestore.',
  };
}

function buildAuthRequiredError(): Error {
  const err = new Error(
    'Silakan verifikasi akun Google Admin terdaftar untuk mengakses data Secret Lock di Firestore.'
  );
  (err as any).code = 'unauthenticated';
  return err;
}

export async function listRawSecretItemDocsFromClient(
  maxItems = 500
): Promise<RawSecretItemDoc[]> {
  const currentUser = await waitForSecretLockAuthReady();
  if (!isVerifiedMasterAdminUser(currentUser)) {
    throw buildAuthRequiredError();
  }

  const limitNum = Math.max(1, Math.min(500, maxItems));
  const colRef = collection(db, SECRET_ITEMS_COLLECTION);
  let snap;
  try {
    try {
      snap = await getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(limitNum)));
    } catch (indexErr: any) {
      const code = String(indexErr?.code || '').toLowerCase();
      const msg = String(indexErr?.message || indexErr || '').toLowerCase();
      if (code === 'failed-precondition' || msg.includes('index')) {
        snap = await getDocs(query(colRef, limit(limitNum)));
      } else {
        throw indexErr;
      }
    }
  } catch (err) {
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
  if (!isVerifiedMasterAdminUser(auth.currentUser)) {
    throw buildAuthRequiredError();
  }

  const path = `${SECRET_ITEMS_COLLECTION}/${id}`;
  try {
    await setDoc(doc(db, SECRET_ITEMS_COLLECTION, id), docData, { merge: false });
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

export async function batchWriteEncryptedSecretItemDocsToClient(
  entries: Array<{ id: string; doc: EncryptedSecretItemDoc }>
): Promise<number> {
  if (entries.length === 0) return 0;
  if (!isVerifiedMasterAdminUser(auth.currentUser)) {
    throw buildAuthRequiredError();
  }

  const validEntries = entries.filter((e) => isValidSecretDocId(e.id));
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
      await batch.commit();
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
  if (!isVerifiedMasterAdminUser(auth.currentUser)) {
    throw buildAuthRequiredError();
  }

  const path = `${SECRET_ITEMS_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, SECRET_ITEMS_COLLECTION, id));
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, path);
    throw err;
  }
}

export async function clearAllSecretItemDocsFromClient(): Promise<number> {
  if (!isVerifiedMasterAdminUser(auth.currentUser)) {
    throw buildAuthRequiredError();
  }

  let deleted = 0;
  try {
    while (true) {
      const snap = await getDocs(query(collection(db, SECRET_ITEMS_COLLECTION), limit(200)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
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
  if (!isVerifiedMasterAdminUser(auth.currentUser)) {
    return null;
  }

  const path = `${SECRET_LOCK_META_COLLECTION}/${BACKUP_CODES_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, SECRET_LOCK_META_COLLECTION, BACKUP_CODES_DOC_ID));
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
  if (!isVerifiedMasterAdminUser(auth.currentUser)) {
    return false;
  }

  const path = `${SECRET_LOCK_META_COLLECTION}/${BACKUP_CODES_DOC_ID}`;
  try {
    await setDoc(doc(db, SECRET_LOCK_META_COLLECTION, BACKUP_CODES_DOC_ID), docData, {
      merge: false,
    });
    return true;
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}
