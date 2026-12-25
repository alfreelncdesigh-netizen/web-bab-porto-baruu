import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from '../lib/firebase';

const MASTER_ADMIN_EMAILS = new Set([
  'albianavl.co@gmail.com',
  'alfreelnc.desigh@gmail.com',
]);

const GOOGLE_SIGNIN_TIMEOUT_MS = 25000;

export function isVerifiedMasterAdmin(user: User | null | undefined): boolean {
  if (!user || !user.email) return false;
  if (!user.emailVerified) return false;
  return MASTER_ADMIN_EMAILS.has(user.email.trim().toLowerCase());
}

function getCurrentHostname(): string {
  if (typeof window === 'undefined') return '';
  return String(window.location?.hostname || '').trim();
}

let persistencePromise: Promise<void> | null = null;
export function ensureBrowserLocalPersistence(): Promise<void> {
  if (!persistencePromise) {
    persistencePromise = setPersistence(auth, browserLocalPersistence).catch((err) => {
      console.warn('[SecretLock Auth] setPersistence warning:', err?.code || err?.message || err);
    });
  }
  return persistencePromise;
}

export interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  isMasterAdmin: boolean;
  isSigningIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<
    { ok: true; email: string } | { ok: false; error: string }
  >;
  signOutGoogle: () => Promise<void>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

export function FirebaseAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const inFlightRef = useRef<Promise<
    { ok: true; email: string } | { ok: false; error: string }
  > | null>(null);

  useEffect(() => {
    let active = true;
    void ensureBrowserLocalPersistence();

    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!active) return;
        const verifiedAdmin = isVerifiedMasterAdmin(nextUser);
        console.log('[SecretLock Auth] onAuthStateChanged:', {
          authReady: true,
          signedIn: Boolean(nextUser),
          email: nextUser?.email || null,
          emailVerified: Boolean(nextUser?.emailVerified),
          isMasterAdmin: verifiedAdmin,
          uid: nextUser?.uid || null,
        });
        setUser(nextUser);
        setAuthReady(true);
        if (verifiedAdmin) {
          setAuthError(null);
        }
      },
      (err) => {
        if (!active) return;
        console.log('[SecretLock Auth] onAuthStateChanged error:', {
          code: (err as any)?.code || 'unknown',
          message: err?.message || String(err),
        });
        setAuthReady(true);
        setAuthError(err?.message || 'Gagal memeriksa sesi login Google.');
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<
    { ok: true; email: string } | { ok: false; error: string }
  > => {
    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const current = auth.currentUser;
    if (isVerifiedMasterAdmin(current) && current?.email) {
      console.log('[SecretLock Auth] Reusing existing persisted session:', {
        email: current.email,
      });
      setUser(current);
      setAuthReady(true);
      setAuthError(null);
      return { ok: true, email: current.email };
    }

    const run = async (): Promise<
      { ok: true; email: string } | { ok: false; error: string }
    > => {
      setIsSigningIn(true);
      setAuthError(null);
      let timer: ReturnType<typeof setTimeout> | null = null;
      const hostname = getCurrentHostname();

      try {
        await ensureBrowserLocalPersistence();

        const provider = new GoogleAuthProvider();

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

        const signedInUser = cred.user;
        if (!signedInUser?.email) {
          await signOut(auth).catch(() => {});
          const msg = 'Akun Google tidak memiliki alamat email yang terbaca.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        if (!signedInUser.emailVerified) {
          await signOut(auth).catch(() => {});
          const msg = 'Email akun Google belum terverifikasi.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        if (!isVerifiedMasterAdmin(signedInUser)) {
          await signOut(auth).catch(() => {});
          const msg = `Akun ${signedInUser.email} bukan akun admin terdaftar untuk Secret Lock.`;
          setAuthError(msg);
          return { ok: false, error: msg };
        }

        console.log('[SecretLock Auth] signInWithPopup success:', {
          email: signedInUser.email,
        });
        setUser(signedInUser);
        setAuthReady(true);
        setAuthError(null);
        return { ok: true, email: signedInUser.email };
      } catch (err: any) {
        const code = String(err?.code || '');
        const rawMsg = String(err?.message || err || '');
        console.log('[SecretLock Auth] signInWithPopup error:', {
          code,
          message: rawMsg,
        });

        let msg = `Gagal login Google Admin (${code || 'error'}): ${rawMsg || 'Coba lagi.'}`;
        if (code === 'auth/popup-timeout') {
          msg =
            `Verifikasi Google terlalu lama (timeout 25 detik). Pastikan popup tidak diblokir/ditutup di iframe, atau buka website di tab baru` +
            (hostname
              ? ` dan pastikan domain "${hostname}" terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`
              : '.');
        } else if (code === 'auth/unauthorized-domain') {
          msg = `Domain "${hostname || 'saat ini'}" belum diizinkan untuk login Google (${code}). Tambahkan domain tersebut di Firebase Console → Authentication → Settings → Authorized domains.`;
        } else if (code === 'auth/operation-not-allowed') {
          msg = `Login Google belum diaktifkan (${code}) di Firebase Console → Authentication → Sign-in method → Google.`;
        } else if (
          code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request'
        ) {
          msg = 'Jendela login Google ditutup sebelum selesai.';
        } else if (code === 'auth/popup-blocked') {
          msg = 'Popup login Google diblokir oleh browser. Izinkan popup lalu coba lagi.';
        } else if (code === 'auth/network-request-failed') {
          msg = 'Koneksi jaringan ke layanan login Google gagal. Periksa internet lalu coba lagi.';
        }

        setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        if (timer) clearTimeout(timer);
        setIsSigningIn(false);
      }
    };

    inFlightRef.current = run().finally(() => {
      inFlightRef.current = null;
    });
    return inFlightRef.current;
  }, []);

  const signOutGoogle = useCallback(async () => {
    try {
      await signOut(auth);
      setAuthError(null);
      console.log('[SecretLock Auth] Signed out from Google');
    } catch (err: any) {
      console.log('[SecretLock Auth] signOut error:', err?.message || err);
    }
  }, []);

  const value = useMemo<FirebaseAuthContextValue>(
    () => ({
      user,
      authReady,
      isMasterAdmin: isVerifiedMasterAdmin(user),
      isSigningIn,
      authError,
      clearAuthError,
      signInWithGoogle,
      signOutGoogle,
    }),
    [user, authReady, isSigningIn, authError, clearAuthError, signInWithGoogle, signOutGoogle]
  );

  return (
    <FirebaseAuthContext.Provider value={value}>
      {children}
    </FirebaseAuthContext.Provider>
  );
}

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used within a FirebaseAuthProvider');
  }
  return ctx;
}
