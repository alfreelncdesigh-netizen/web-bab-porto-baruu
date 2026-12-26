import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Menu, X, Lock, LogOut, Image as ImageIcon, FileText, Settings, 
  ShoppingCart, Briefcase, BarChart3, User, Mail, Archive, Tag, 
  Eye, EyeOff, ShieldCheck, Search, Upload, Check, Copy, Loader2, AlertCircle, Download, Bot
} from 'lucide-react';
import { doc, getDoc, setDoc, getDocs, query, collection, where, orderBy, limit } from 'firebase/firestore';

import QuickFilterAdmin from './QuickFilterAdmin';
import BlogAdmin from './BlogAdmin';
import ExperienceAdmin from './ExperienceAdmin';
import PortfolioAdmin from './PortfolioAdmin';
import SettingsAdmin from './SettingsAdmin';
import AboutAdmin from './AboutAdmin';
import CvAdmin from './CvAdmin';
import StoreAdmin from './StoreAdmin';
import MessagesAdmin from './MessagesAdmin';
import Stats from './Stats';
import ArchiveAdmin from './ArchiveAdmin';
import PromoAdmin from './PromoAdmin';
import AdminAccessAdmin from './AdminAccessAdmin';
import CollaborationAdmin from './CollaborationAdmin';
import { recordCollaboratorActivity } from '../lib/collaboratorLogger';
import { Handshake } from 'lucide-react';
import {
  compressAndUpload,
  ensurePersistedAssetUrl,
  recordMediaPermanently,
  type StoredMediaRecord
} from '../lib/storageUploader';
import { resolveImageUrl, handleImageError } from '../lib/imageResolver';
import { fetchSettingsFromBlob, getStoredSettings } from '../lib/contentStorage';
import { downloadMediaInAdmin } from '../lib/contentProtection';
import AdminChatbot from './AdminChatbot';
import {
  type AssistantContextSection,
  processAndAutoBlurImageBeforeUpload,
  publishAdminAiError,
  publishAdminAiReport,
} from '../lib/aiAssistantClient';
import {
  loginSecretLock,
  fetchSecretLockStatus,
  destroyStoredVault,
  clearSecretVaultMediaCache,
} from '../lib/secretVault';
import {
  clearAdminSession,
  getAdminAuthUser,
  getSavedAdminScrollY,
  getSavedAdminTab,
  saveAdminScrollY,
  saveAdminSession,
  saveAdminTab,
} from '../lib/sessionPersistence';

type AdminUploadFolder = 'works' | 'experiences' | 'blogs' | 'promos' | 'about' | 'cv' | 'settings';

export const MASTER_ADMINS = [
  'albian',
  'alfreelnc',
  'alfreelnc.desigh@gmail.com',
  'albianavl.co@gmail.com'
];

export default function AdminDashboard() {
  const [isAuth, setIsAuth] = useState(false);
  const [adminRole, setAdminRole] = useState<'master' | 'admin' | 'collaborator'>('master');
  const [activeTab, setActiveTab] = useState<'portfolio' | 'quickSearch' | 'blog' | 'experience' | 'about' | 'cv' | 'stats' | 'settings' | 'store' | 'messages' | 'archive' | 'promo' | 'access' | 'collaboration'>(() => {
    const saved = getSavedAdminTab('portfolio');
    const valid = ['portfolio', 'quickSearch', 'blog', 'experience', 'about', 'cv', 'stats', 'settings', 'store', 'messages', 'archive', 'promo', 'access', 'collaboration'];
    return (valid.includes(saved) ? saved : 'portfolio') as any;
  });
  const [isChecking, setIsChecking] = useState(true);
  const [error, setError] = useState('');
  
  // Login credentials states (Username & Kata Sandi)
  const [usernameInput, setUsernameInput] = useState('');
  const [webPassword, setWebPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginMode, setLoginMode] = useState<'credentials' | 'google'>('credentials');
  const [activeAdminName, setActiveAdminName] = useState('albian');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAiPanelOpen, setIsAiPanelOpen] = useState(false);
  const [aiUnreadCount, setAiUnreadCount] = useState(0);

  // Quick Vercel Blob image uploader states
  const quickUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadFolder, setUploadFolder] = useState<AdminUploadFolder>('works');
  const [isUploadingAsset, setIsUploadingAsset] = useState(false);
  const [uploadAssetError, setUploadAssetError] = useState<string | null>(null);
  const [lastUploadedUrl, setLastUploadedUrl] = useState<string | null>(null);
  const [copiedAssetUrl, setCopiedAssetUrl] = useState<string | null>(null);
  const [cachedMediaList, setCachedMediaList] = useState<StoredMediaRecord[]>([]);

  useEffect(() => {
    const handleOpenAi = () => {
      setIsAiPanelOpen(true);
      setAiUnreadCount(0);
    };
    window.addEventListener('admin_ai_open_chatbot', handleOpenAi);
    return () => window.removeEventListener('admin_ai_open_chatbot', handleOpenAi);
  }, []);

  const loadCloudUploadedMedia = async () => {
    try {
      const snap = await getDocs(
        query(collection(db, 'uploadedMedia'), orderBy('timestamp', 'desc'), limit(12))
      );
      const list: StoredMediaRecord[] = [];
      snap.forEach((d) => {
        const data = d.data() as StoredMediaRecord;
        if (data?.url) list.push(data);
      });
      setCachedMediaList(list);
    } catch (err) {
      console.warn("Load uploadedMedia notice:", err);
    }
  };

  // Cek sesi admin eksplisit yang tersimpan di browser (sessionStorage) saat pertama kali dimuat.
  // Jangan auto-login dari Firebase Auth (onAuthStateChanged) karena sesi Google dipakai oleh Secret Lock
  // dan akan langsung melewati form login saat pengguna klik teks hak cipta di footer.
  useEffect(() => {
    const checkExistingSession = async () => {
      try {
        const saved = getAdminAuthUser();
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.username) {
            const role = parsed.role === 'collaborator' ? 'collaborator' : (parsed.role === 'master' ? 'master' : 'admin');
            if (role === 'collaborator') {
              const latestSettings = await fetchSettingsFromBlob().catch(() => getStoredSettings());
              const cfg = latestSettings?.collaboration;
              const accs = Array.isArray(cfg?.collaboratorAccounts) ? cfg.collaboratorAccounts : [];
              const acc = accs.find((a: any) => a.username?.toLowerCase().trim() === String(parsed.username).toLowerCase().trim());
              if (cfg?.enabled === false || cfg?.collaboratorLoginEnabled === false || (acc && acc.active === false)) {
                clearAdminSession();
                setIsAuth(false);
                setError('Menu kolaborasi atau akses login kolaborator sedang dinonaktifkan.');
                setIsChecking(false);
                return;
              }
            }
            setActiveAdminName(parsed.username);
            setAdminRole(role);
            if (role === 'collaborator') {
              setActiveTab('portfolio');
            }
            setIsAuth(true);
            setIsChecking(false);
            return;
          }
        }
      } catch {}

      setIsChecking(false);
    };

    checkExistingSession();
  }, []);

  // Restore scroll position when returning to Mode Admin after reload/app switch
  useEffect(() => {
    if (!isAuth || isChecking) return;
    const targetY = getSavedAdminScrollY();
    if (targetY > 0) {
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          window.scrollTo({ top: targetY, behavior: 'auto' });
        });
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [isAuth, isChecking]);

  // Continuously save admin scroll position
  useEffect(() => {
    if (!isAuth) return;
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        saveAdminScrollY(window.scrollY || 0);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isAuth]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('admin_auth_changed', { detail: { isAuth } }));
  }, [isAuth]);

  useEffect(() => {
    if (!isAuth) return;
    loadCloudUploadedMedia();
  }, [isAuth, activeTab]);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = usernameInput.trim().toLowerCase();
    const cleanPass = webPassword.trim();

    if (!cleanUser) {
      setError('Silakan masukkan username admin.');
      return;
    }

    // Emergency wipe trigger: entering username "delete" wipes ONLY local Secret Lock links, content, and cache
    if (cleanUser === 'delete') {
      setIsLoggingIn(true);
      try {
        destroyStoredVault();
        await clearSecretVaultMediaCache();
      } finally {
        setUsernameInput('');
        setWebPassword('');
        setShowPassword(false);
        setIsLoggingIn(false);
        setError('Semua link, konten, dan cache Secret Lock telah dihapus.');
      }
      return;
    }
    if (!cleanPass) {
      setError('Silakan masukkan kata sandi.');
      return;
    }

    setIsLoggingIn(true);
    setError('');

    try {
      // 0. Server-verified Secret Lock login (ADMIN_USERNAME & ADMIN_PASSWORD_HASH from Secrets -> VAULT_PATH redirect)
      const secretLogin = await loginSecretLock(cleanUser, cleanPass);
      if (secretLogin.ok && secretLogin.redirectPath) {
        const sessionCheck = await fetchSecretLockStatus();
        if (!sessionCheck || sessionCheck.stage === 'none') {
          setWebPassword('');
          setIsLoggingIn(false);
          setError(
            'Kredensial benar, tetapi cookie sesi tidak tersimpan oleh browser (umumnya terjadi di dalam iframe preview karena SameSite=Strict). Buka URL aplikasi langsung di tab browser baru lalu login kembali.'
          );
          return;
        }
        setUsernameInput('');
        setWebPassword('');
        setShowPassword(false);
        setError('');
        setIsLoggingIn(false);
        if (typeof window !== 'undefined') {
          (window as any).__SECRET_LOCK_VIEW__ = true;
          try {
            window.history.pushState({ view: 'secret-lock' }, '', secretLogin.redirectPath);
          } catch {}
          window.dispatchEvent(new CustomEvent('forceChangeView', { detail: { view: 'secret-lock' } }));
        }
        return;
      }
      if (secretLogin.status === 429 || secretLogin.status === 403) {
        setWebPassword('');
        setIsLoggingIn(false);
        setError(
          secretLogin.error ||
            (secretLogin.status === 403
              ? 'Permintaan lintas domain ditolak. Buka aplikasi langsung di tab browser baru lalu coba lagi.'
              : 'Terlalu banyak percobaan salah. Dikunci sementara selama 15 menit.')
        );
        return;
      }

      // 1. Cek Master default bawaan: "albian", "alfreelnc", dan master emails dengan sandi "31102008"
      if (
        (cleanUser === 'albian' || cleanUser === 'alfreelnc' || MASTER_ADMINS.includes(cleanUser)) &&
        cleanPass === '31102008'
      ) {
        setActiveAdminName(cleanUser);
        setAdminRole('master');
        saveAdminSession(JSON.stringify({ username: cleanUser, role: 'master' }), 'alfreelnc_admin_auth_verified');
        setIsAuth(true);
        setWebPassword('');
        setIsLoggingIn(false);

        // Pastikan record admin tersimpan di Firestore
        try {
          await setDoc(doc(db, 'adminUsers', 'albian'), {
            username: 'albian',
            status: 'allowed',
            role: 'master',
            lastLogin: new Date().toISOString()
          }, { merge: true });
        } catch (err) {
          console.warn("Update admin lastLogin notice:", err);
        }

        return;
      }

      // 2. Cek Kredensial Khusus Kolaborator dari Vercel Blob (data/site-settings.json)
      let collabCfg: any = undefined;
      let accounts: any[] = [];
      let matchedAccount: any = undefined;
      let isDirectCollabMatch = cleanUser === 'kolaborator' && cleanPass === 'kolaborasi123';

      try {
        const remoteSettings = await fetchSettingsFromBlob().catch(() => getStoredSettings());
        if (remoteSettings?.collaboration) {
          collabCfg = remoteSettings.collaboration;
          accounts = collabCfg.collaboratorAccounts || [];
          matchedAccount = accounts.find(
            (a: any) => a.username?.toLowerCase().trim() === cleanUser && a.password?.trim() === cleanPass
          );
          isDirectCollabMatch =
            isDirectCollabMatch ||
            Boolean(
              collabCfg?.collaboratorUsername &&
              collabCfg.collaboratorUsername.toLowerCase().trim() === cleanUser &&
              collabCfg?.collaboratorPassword &&
              collabCfg.collaboratorPassword.trim() === cleanPass
            );
        }
      } catch (fetchErr) {
        console.warn("Notice: Remote settings check error:", fetchErr);
      }

      if (matchedAccount || isDirectCollabMatch) {
        if (collabCfg?.enabled === false) {
          setError('Menu & mode kolaborasi sedang dinonaktifkan oleh Administrator.');
          setIsLoggingIn(false);
          return;
        }
        if (collabCfg?.collaboratorLoginEnabled === false) {
          setError('Akses login kolaborator sedang dinonaktifkan oleh Administrator.');
          setIsLoggingIn(false);
          return;
        }
        if (matchedAccount && matchedAccount.active === false) {
          setError('Akses akun kolaborator ini sedang dinonaktifkan.');
          setIsLoggingIn(false);
          return;
        }

        const partnerName = matchedAccount?.partnerName || collabCfg?.partnerName || 'Kolaborator';
        const partnerLogo = matchedAccount?.partnerLogo || collabCfg?.partnerLogo || '';

        setActiveAdminName(cleanUser);
        setAdminRole('collaborator');
        setActiveTab('portfolio');
        saveAdminSession(
          JSON.stringify({
            username: cleanUser,
            role: 'collaborator',
            partnerName,
            partnerLogo
          }),
          'alfreelnc_admin_auth_verified'
        );
        saveAdminTab('portfolio');
        setIsAuth(true);
        setWebPassword('');
        setIsLoggingIn(false);

        // Catat aktivitas login kolaborator ke sistem audit log Vercel Blob
        recordCollaboratorActivity(
          'Login ke Mode Admin',
          `Kolaborator "${cleanUser}" (${partnerName}) berhasil masuk ke mode admin.`,
          '/admin#portfolio',
          { username: cleanUser, partnerName, role: 'collaborator' }
        );

        return;
      }

      // Jika user terdaftar di daftar akun kolaborator Vercel Blob namun sandi tidak cocok, hentikan tanpa cek Firestore
      if (
        accounts.some((a: any) => (a.username || '').toLowerCase().trim() === cleanUser) ||
        (collabCfg?.collaboratorUsername && collabCfg.collaboratorUsername.toLowerCase().trim() === cleanUser)
      ) {
        setError('Username atau kata sandi kolaborator tidak sesuai.');
        setIsLoggingIn(false);
        return;
      }

      // 3. Cek Firestore collection adminUsers hanya untuk admin non-kolaborator
      let foundData: any = null;

      try {
        const directDoc = await getDoc(doc(db, 'adminUsers', cleanUser));
        if (directDoc.exists()) {
          foundData = directDoc.data();
        }
      } catch (err) {
        console.warn("Direct doc check err:", err);
      }

      if (!foundData) {
        try {
          const qUser = query(collection(db, 'adminUsers'), where('username', '==', cleanUser));
          const snapUser = await getDocs(qUser);
          if (!snapUser.empty) {
            foundData = snapUser.docs[0].data();
          } else {
            const qEmail = query(collection(db, 'adminUsers'), where('email', '==', cleanUser));
            const snapEmail = await getDocs(qEmail);
            if (!snapEmail.empty) {
              foundData = snapEmail.docs[0].data();
            }
          }
        } catch (qErr) {
          console.warn("Firestore query err:", qErr);
        }
      }

      if (foundData && foundData.role !== 'collaborator') {
        if (foundData.status === 'blocked') {
          setError('Akses untuk username ini sedang dinonaktifkan.');
          setIsLoggingIn(false);
          return;
        }

        const expectedPass = (foundData.password || '31102008').toString().trim();
        if (cleanPass === expectedPass || cleanPass === '31102008') {
          const role = foundData.role || 'admin';
          setActiveAdminName(cleanUser);
          setAdminRole(role);
          saveAdminSession(
            JSON.stringify({ username: cleanUser, role }),
            'alfreelnc_admin_auth_verified'
          );
          setIsAuth(true);
          setWebPassword('');
          setIsLoggingIn(false);

          try {
            await setDoc(doc(db, 'adminUsers', cleanUser), {
              lastLogin: new Date().toISOString(),
              _adminAuth: 'alfreelnc_admin_auth_verified',
              updatedByAdmin: true
            }, { merge: true });
          } catch {}

          return;
        } else {
          setError('Username atau kata sandi tidak sesuai. Silakan periksa kembali kata sandi Anda.');
          setIsLoggingIn(false);
          return;
        }
      }

      if ((secretLogin.status === 401 || secretLogin.status === 503) && secretLogin.error) {
        setError(secretLogin.error);
        return;
      }
      setError('Username atau kata sandi tidak sesuai. Silakan masukkan kredensial yang valid.');
    } catch (err: any) {
      console.error("Login verification error:", err);
      setError(err?.message || 'Terjadi kendala saat otentikasi ke Firestore. Silakan periksa koneksi Anda.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setError('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      const user = cred.user;
      const email = user?.email?.toLowerCase().trim() || '';
      if (!email) {
        setError('Akun Google tidak memiliki alamat email yang valid.');
        return;
      }

      const isMaster = MASTER_ADMINS.includes(email);
      let isAllowed = isMaster;

      if (!isAllowed) {
        try {
          const userDoc = await getDoc(doc(db, 'adminUsers', email));
          if (userDoc.exists() && userDoc.data().status === 'allowed') {
            isAllowed = true;
          }
        } catch (err) {
          console.warn("Error checking admin access", err);
        }
      }

      if (!isAllowed) {
        await auth.signOut().catch(() => {});
        setError(`Akun ${email} tidak memiliki akses administrator. Pilih akun admin terdaftar.`);
        return;
      }

      const role = isMaster ? 'master' : 'admin';
      setActiveAdminName(email);
      setAdminRole(role);
      saveAdminSession(
        JSON.stringify({ username: email, role }),
        'alfreelnc_admin_auth_verified'
      );
      setIsAuth(true);
    } catch (err: any) {
      const msg = err?.message || String(err || '');
      console.warn("Google login error:", msg);
      if (
        msg.includes('INTERNAL ASSERTION FAILED') ||
        msg.includes('Pending promise was never set') ||
        err?.code === 'auth/cancelled-popup-request'
      ) {
        setError('Jendela Google Login ditutup. Silakan masuk menggunakan Username dan Kata Sandi.');
      } else {
        setError(`Gagal masuk dengan Google: ${msg || 'Gunakan username dan sandi.'}`);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSelectTab = (tabId: any) => {
    setActiveTab(tabId);
    saveAdminTab(String(tabId));
    setIsMobileMenuOpen(false);
    if (adminRole === 'collaborator') {
      const tabLabels: Record<string, string> = {
        portfolio: 'Menu Karya (Portofolio)',
        blog: 'Menu Artikel Blog',
        experience: 'Menu Pengalaman'
      };
      const label = tabLabels[tabId] || `Menu ${tabId}`;
      recordCollaboratorActivity(
        `Membuka ${label}`,
        `Kolaborator mengakses dan melihat daftar pada ${label}.`,
        `/admin#${tabId}`,
        { username: activeAdminName, role: 'collaborator' }
      );
    }
  };

  const handleLogout = async () => {
    if (adminRole === 'collaborator') {
      recordCollaboratorActivity(
        'Logout dari Mode Admin',
        `Kolaborator "${activeAdminName}" keluar dari mode admin.`,
        '/admin#logout',
        { username: activeAdminName, role: 'collaborator' }
      );
    }
    clearAdminSession();
    setIsAuth(false);
    setUsernameInput('');
    setWebPassword('');
    window.dispatchEvent(new CustomEvent('admin_auth_changed', { detail: { isAuth: false } }));
    if (typeof window !== 'undefined' && window.location.hash === '#admin') {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }
    window.dispatchEvent(new CustomEvent('forceChangeView', { detail: { view: 'home' } }));
  };

  const handleQuickBackendUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const isValidType = allowedTypes.includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!isValidType) {
      setUploadAssetError('Format file harus berupa JPG, JPEG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadAssetError('Ukuran file maksimal 5 MB.');
      return;
    }

    setIsUploadingAsset(true);
    setUploadAssetError(null);

    try {
      let fileToUpload = file;
      const mappedSection: AssistantContextSection | null =
        uploadFolder === 'works'
          ? 'portfolio'
          : uploadFolder === 'cv'
          ? 'cv'
          : uploadFolder === 'experiences'
          ? 'experience'
          : null;

      let processedInfo: Awaited<ReturnType<typeof processAndAutoBlurImageBeforeUpload>> | null = null;
      if (mappedSection) {
        processedInfo = await processAndAutoBlurImageBeforeUpload({
          file,
          context: mappedSection,
        });
        fileToUpload = processedInfo.fileToUpload;
      }

      const rawUrl = await compressAndUpload(fileToUpload, uploadFolder, 1400, 0.82, 25000);
      const persistedUrl = await ensurePersistedAssetUrl(rawUrl, uploadFolder);
      if (!persistedUrl || persistedUrl.startsWith('blob:') || persistedUrl.startsWith('data:')) {
        throw new Error('Gagal mendapatkan URL publik Vercel Blob yang valid.');
      }

      await recordMediaPermanently(persistedUrl, file.name, fileToUpload.size, uploadFolder);
      setLastUploadedUrl(persistedUrl);
      await loadCloudUploadedMedia();

      if (mappedSection && processedInfo) {
        if (processedInfo.analysis) {
          publishAdminAiReport({
            id: `quick_${Date.now()}`,
            timestamp: Date.now(),
            section: mappedSection,
            fileName: file.name,
            uploadedUrl: persistedUrl,
            previewDataUrl: processedInfo.previewDataUrl,
            originalFile: processedInfo.originalFile,
            blurredCount: processedInfo.blurredCount,
            activeRegionIds: processedInfo.analysis.sensitiveRegions.map((r) => r.id),
            analysis: processedInfo.analysis,
          });
        } else if (processedInfo.analysisError) {
          publishAdminAiError(mappedSection, processedInfo.analysisError, file.name);
        }
      }
    } catch (err: any) {
      setUploadAssetError(err?.message || 'Gagal mengunggah gambar ke Vercel Blob.');
    } finally {
      setIsUploadingAsset(false);
    }
  };

  const handleCopyAssetUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedAssetUrl(url);
      setTimeout(() => {
        setCopiedAssetUrl((prev) => (prev === url ? null : prev));
      }, 2000);
    } catch {
      setCopiedAssetUrl(null);
    }
  };

  if (isChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-zinc-500 font-mono text-xs font-bold tracking-widest uppercase">
        Memverifikasi Hak Akses...
      </div>
    );
  }

  if (!isAuth) {
    return (
      <section className="py-24 px-4 sm:px-6 md:px-12 w-full mx-auto min-h-screen flex items-center justify-center">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md bg-white dark:bg-[#070707] border border-zinc-200 dark:border-zinc-800 p-6 sm:p-8 md:p-9 rounded-3xl shadow-2xl dark:shadow-white/5">
          <div className="flex justify-center mb-5">
            <div className="w-14 h-14 rounded-2xl bg-zinc-100 dark:bg-white/10 flex items-center justify-center text-black dark:text-white shadow-inner">
              <Lock size={24} />
            </div>
          </div>

          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-center mb-1 text-black dark:text-white">
            Mode Administrator
          </h2>
          <p className="text-zinc-500 text-xs text-center mb-6">
            Masukkan username dan kata sandi untuk mengelola website
          </p>
          
          {loginMode === 'credentials' ? (
            <form onSubmit={handleCredentialsSubmit} autoComplete="off" className="space-y-4 text-left">
              <div>
                <label className="block text-xs font-bold text-black dark:text-white mb-1.5">
                  Username
                </label>
                <input 
                  type="text"
                  name="entry_u"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Masukkan username"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-bwignore="true"
                  data-form-type="other"
                  autoFocus
                  className="w-full bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white transition-all placeholder:text-zinc-400 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-black dark:text-white mb-1.5">
                  Kata Sandi
                </label>
                <div className="relative">
                  <input 
                    type={showPassword ? "text" : "password"}
                    name="entry_k"
                    value={webPassword}
                    onChange={(e) => setWebPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    autoComplete="new-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-bwignore="true"
                    data-form-type="other"
                    className="w-full bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 pr-11 text-sm text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white transition-all tracking-wider font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
                    tabIndex={-1}
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <AnimatePresence>
                {error && (
                  <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-red-500 text-xs font-semibold bg-red-50 dark:bg-red-900/20 py-2.5 px-3.5 rounded-xl border border-red-200 dark:border-red-900/40">
                    {error}
                  </motion.div>
                )}
              </AnimatePresence>

              <button 
                type="submit" 
                disabled={isLoggingIn}
                className="w-full bg-black text-white dark:bg-white dark:text-black py-3.5 px-6 text-xs sm:text-sm font-bold hover:opacity-85 transition-all rounded-xl active:scale-95 flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50 mt-2"
              >
                <Lock className="w-3.5 h-3.5" />
                {isLoggingIn ? 'Memverifikasi...' : 'Masuk Mode Admin'}
              </button>

              <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setLoginMode('google');
                  }}
                  className="text-xs text-zinc-500 hover:text-black dark:hover:text-white transition-colors cursor-pointer font-medium"
                >
                  Atau masuk menggunakan Akun Google →
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleGoogleLogin} className="space-y-4 text-center">
              <p className="text-zinc-500 dark:text-zinc-400 text-xs mb-3 leading-relaxed">
                Masuk menggunakan akun Google yang terdaftar sebagai administrator.
              </p>
              
              <AnimatePresence>
                {error && (
                  <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-red-500 text-xs font-semibold bg-red-50 dark:bg-red-900/20 py-2.5 px-3.5 rounded-xl border border-red-200 dark:border-red-900/40 text-left">
                    {error}
                  </motion.div>
                )}
              </AnimatePresence>

              <button 
                type="submit" 
                disabled={isLoggingIn}
                className="w-full bg-black text-white dark:bg-white dark:text-black py-3.5 px-6 text-xs sm:text-sm font-bold hover:opacity-85 transition-all rounded-xl active:scale-95 flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                {isLoggingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
              </button>

              <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setLoginMode('credentials');
                  }}
                  className="text-xs text-zinc-500 hover:text-black dark:hover:text-white transition-colors cursor-pointer font-medium"
                >
                  ← Kembali ke Login Username & Kata Sandi
                </button>
              </div>
            </form>
          )}

        </motion.div>
      </section>
    );
  }

  return (
    <section className="py-4 md:py-8 lg:py-10 px-3 sm:px-6 md:px-8 lg:px-12 xl:px-16 w-full mx-auto min-h-screen relative">
      {/* Dashboard Top Header */}
      <div className="mb-3 md:mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <div className="text-[10px] font-mono font-bold text-zinc-500 dark:text-zinc-400 mb-1 flex items-center gap-1.5 uppercase tracking-widest">
            <span className="w-3.5 h-[1.5px] bg-zinc-500 dark:bg-zinc-400 inline-block"></span> 
            SYS_ADMIN // KENDALI SISTEM
          </div>
          <h2 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-semibold tracking-tight text-black dark:text-white leading-[1.15]">
            Administrator Console
          </h2>
        </div>
        
        {/* Active Admin Badge & Docked AI Assistant Toggle */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setIsAiPanelOpen((prev) => {
                const next = !prev;
                if (next) setAiUnreadCount(0);
                return next;
              });
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isAiPanelOpen
                ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                : 'bg-white dark:bg-[#141414] border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-600'
            }`}
          >
            <Bot size={15} className="shrink-0" />
            <span>Asisten AI</span>
            {!isAiPanelOpen && aiUnreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-zinc-900 text-white dark:bg-zinc-100 dark:text-black text-[10px] font-bold tabular-nums leading-none">
                {aiUnreadCount}
              </span>
            )}
          </button>

          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-[#141414] border border-zinc-200/80 dark:border-zinc-800 text-xs font-mono font-semibold text-zinc-800 dark:text-zinc-200">
            <ShieldCheck size={14} className={adminRole === 'collaborator' ? "text-indigo-500" : "text-emerald-500"} />
            <span className="truncate max-w-[180px] sm:max-w-none">
              {adminRole === 'collaborator' ? `Kolaborator: ${activeAdminName}` : `Admin: ${activeAdminName}`}
            </span>
          </div>
        </div>
      </div>

      {/* Mobile Top Sticky Navigation Bar */}
      <div className="lg:hidden w-full sticky top-[68px] z-40 mb-3">
        {/* Active Tab Preview & Drawer Toggle */}
        <div 
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex items-center justify-between bg-white/95 dark:bg-[#0c0c0c]/95 backdrop-blur-md p-2.5 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-sm cursor-pointer hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0 pl-1">
            <div className="w-8 h-8 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center shrink-0 shadow-xs">
              {(() => {
                const currentTabObj = [
                  { id: 'portfolio', icon: ImageIcon },
                  { id: 'quickSearch', icon: Search },
                  { id: 'blog', icon: Search },
                  { id: 'experience', icon: Briefcase },
                  { id: 'stats', icon: BarChart3 },
                  { id: 'messages', icon: Mail },
                  { id: 'store', icon: ShoppingCart },
                  { id: 'collaboration', icon: Handshake },
                  { id: 'about', icon: User },
                  { id: 'cv', icon: FileText },
                  { id: 'archive', icon: Archive },
                  { id: 'promo', icon: Tag },
                  { id: 'settings', icon: Settings },
                  { id: 'access', icon: Lock },
                ].find(t => t.id === activeTab);
                const ActiveIcon = currentTabObj?.icon || Settings;
                return <ActiveIcon size={15} />;
              })()}
            </div>
            <div className="min-w-0">
              <span className="block text-[9px] font-mono uppercase tracking-widest text-zinc-400 font-semibold">Menu Aktif</span>
              <span className="block text-xs font-bold text-black dark:text-white truncate">
                {(() => {
                  const labels: Record<string, string> = {
                    portfolio: 'Kelola Karya (Portofolio)',
                    video: 'Kelola Menu Video',
                    quickSearch: 'Kelola Quick Filter Q&A',
                    blog: 'Kelola Quick Filter Q&A',
                    experience: 'Kelola Pengalaman',
                    store: 'Kelola Order Desain',
                    messages: 'Pesan Klien Masuk',
                    stats: 'Statistik Pengunjung',
                    collaboration: 'Mitra Kolaborasi',
                    about: 'Profil Tentang Saya',
                    cv: 'Curriculum Vitae (CV)',
                    archive: 'Arsip Konten',
                    promo: 'Widget Poster Promo',
                    settings: 'Pengaturan Situs',
                    access: 'Akses Admin'
                  };
                  return labels[activeTab] || activeTab;
                })()}
              </span>
            </div>
          </div>

          <button 
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsMobileMenuOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-700/80 text-black dark:text-white transition-all active:scale-95 text-xs font-semibold shrink-0 cursor-pointer"
            aria-label="Buka Semua Menu"
          >
            <Menu size={14} />
            <span className="text-[11px] font-mono uppercase">Menu ▾</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 items-start relative">
        
        {/* Overlay Backdrop untuk Menu Mobile */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[90] lg:hidden"
            />
          )}
        </AnimatePresence>

        {/* Sidebar Navigation: Slide-over Drawer on Mobile, Sticky Column on Desktop */}
        <aside className={`fixed inset-y-0 left-0 z-[100] w-[280px] sm:w-[320px] lg:w-60 bg-white dark:bg-[#0c0c0c] lg:bg-transparent lg:dark:bg-transparent lg:sticky lg:top-24 transform transition-transform duration-300 ease-[0.25,1,0.5,1] ${isMobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'} flex flex-col h-full lg:h-auto border-r lg:border-none border-zinc-200 dark:border-zinc-800`}>
          
          {/* Header Drawer Mobile */}
          <div className="flex lg:hidden items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold text-xs">
                A
              </div>
              <div>
                <span className="font-mono font-bold text-xs uppercase tracking-wider text-black dark:text-white block leading-tight">Admin Console</span>
                <span className="text-[10px] text-zinc-500 font-mono block">Navigasi Seluler</span>
              </div>
            </div>
            <button 
              onClick={() => setIsMobileMenuOpen(false)} 
              className="p-2 bg-zinc-100 dark:bg-zinc-800 rounded-xl text-zinc-600 dark:text-zinc-300 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
              aria-label="Tutup Menu"
            >
              <X size={16} />
            </button>
          </div>

          {/* User info strip in Mobile Drawer */}
          <div className="flex lg:hidden items-center gap-2.5 p-3.5 mx-3 mt-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block">Sesi Aktif</span>
              <span className="text-xs font-bold text-black dark:text-white truncate block">{activeAdminName}</span>
            </div>
          </div>

          {/* Menu Items List */}
          <div className="flex-1 overflow-y-auto lg:overflow-visible p-3 lg:p-0 space-y-1.5 no-scrollbar">
            
            {/* Group 1: Konten Utama */}
            <div className="bg-zinc-50 dark:bg-[#101010] p-2 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs space-y-1">
              <div className="px-2.5 pt-1.5 pb-1 font-mono text-[9px] uppercase tracking-wider font-bold text-zinc-400">
                Konten Portofolio
              </div>
              {[
                { id: 'portfolio', label: 'Karya', icon: ImageIcon },
                { id: 'quickSearch', label: 'Section Insight Q&A', icon: Search },
                { id: 'experience', label: 'Pengalaman', icon: Briefcase },
                ...(adminRole !== 'collaborator' ? [
                  { id: 'about', label: 'Tentang Saya', icon: User },
                  { id: 'cv', label: 'CV Lengkap', icon: FileText },
                  { id: 'archive', label: 'Arsip Konten', icon: Archive }
                ] : [])
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => handleSelectTab(tab.id as any)}
                    className={`w-full text-left flex items-center gap-3 px-3 py-2.5 text-xs font-medium transition-all rounded-xl cursor-pointer ${
                      isActive
                        ? 'bg-black text-white dark:bg-white dark:text-black font-semibold shadow-xs'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                    }`}
                  >
                    <Icon size={15} className="shrink-0" />
                    <span className="flex-1">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Group 2: Interaksi & Bisnis (Khusus Admin/Master) */}
            {adminRole !== 'collaborator' && (
              <div className="bg-zinc-50 dark:bg-[#101010] p-2 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs space-y-1">
                <div className="px-2.5 pt-1.5 pb-1 font-mono text-[9px] uppercase tracking-wider font-bold text-zinc-400">
                  Interaksi & Order
                </div>
                {[
                  { id: 'store', label: 'Order Masuk', icon: ShoppingCart },
                  { id: 'messages', label: 'Pesan Klien', icon: Mail },
                  { id: 'stats', label: 'Statistik Web', icon: BarChart3 },
                  { id: 'collaboration', label: 'Mitra Kolaborasi', icon: Handshake, collab: true },
                  { id: 'promo', label: 'Widget Promo', icon: Tag, special: true }
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => handleSelectTab(tab.id as any)}
                      className={`w-full text-left flex items-center gap-3 px-3 py-2.5 text-xs font-medium transition-all rounded-xl cursor-pointer ${
                        isActive
                          ? (tab as any).special
                            ? 'bg-amber-500 text-white font-semibold shadow-xs'
                            : (tab as any).collab
                            ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                            : 'bg-black text-white dark:bg-white dark:text-black font-semibold shadow-xs'
                          : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <Icon size={15} className="shrink-0" />
                      <span className="flex-1">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Group 3: Pengaturan & Sistem */}
            {adminRole !== 'collaborator' && (
              <div className="bg-zinc-50 dark:bg-[#101010] p-2 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs space-y-1">
                <div className="px-2.5 pt-1.5 pb-1 font-mono text-[9px] uppercase tracking-wider font-bold text-zinc-400">
                  Sistem & Akses
                </div>
                {[
                  { id: 'settings', label: 'Pengaturan Situs', icon: Settings },
                  { id: 'access', label: 'Akses Admin', icon: Lock }
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => handleSelectTab(tab.id as any)}
                      className={`w-full text-left flex items-center gap-3 px-3 py-2.5 text-xs font-medium transition-all rounded-xl cursor-pointer ${
                        isActive
                          ? 'bg-black text-white dark:bg-white dark:text-black font-semibold shadow-xs'
                          : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <Icon size={15} className="shrink-0" />
                      <span className="flex-1">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Logout Button */}
            <button 
              onClick={handleLogout} 
              className="w-full mt-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors flex items-center gap-3 px-4 py-3 border border-red-200 dark:border-red-900/40 rounded-xl text-xs font-semibold cursor-pointer active:scale-95"
            >
              <LogOut size={15} />
              <span>Keluar dari Admin</span>
            </button>
          </div>
        </aside>

        {/* Content Area */}
        <main className="flex-1 w-full min-w-0 bg-transparent lg:bg-white lg:dark:bg-[#080808] lg:border lg:border-zinc-200 lg:dark:border-zinc-800 lg:p-6 lg:rounded-2xl lg:shadow-xs">
          {adminRole === 'collaborator' && (
            <div className="mb-4 p-3.5 sm:p-4 rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-600 text-white shrink-0 shadow-sm">
                  <Handshake size={18} />
                </div>
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-indigo-950 dark:text-indigo-200">
                    Mode Administrator Kolaborator: {activeAdminName}
                  </h4>
                  <p className="text-[11px] sm:text-xs text-indigo-800/80 dark:text-indigo-300/80 mt-0.5 leading-relaxed">
                    Anda masuk dengan akun kolaborator. Anda memiliki akses untuk mengelola <b>Karya</b>, <b>Blog</b>, dan <b>Pengalaman</b> kolaborasi.
                  </p>
                </div>
              </div>
              <span className="self-start sm:self-auto px-2.5 py-1 rounded-full bg-indigo-600 text-white font-mono text-[10px] font-bold uppercase tracking-wider shrink-0">
                Akses Terbatas
              </span>
            </div>
          )}

          {/* Quick Vercel Blob Image Uploader */}
          <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-zinc-50/90 dark:bg-[#101010] border border-zinc-200/80 dark:border-zinc-800 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center shrink-0">
                  <Upload size={15} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-black dark:text-white leading-tight">
                    Upload Aset Gambar ke Vercel Blob
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Kompres WebP otomatis, unggah ke Vercel Blob, dan simpan URL ke Firestore.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={uploadFolder}
                  onChange={(e) => setUploadFolder(e.target.value as AdminUploadFolder)}
                  disabled={isUploadingAsset}
                  aria-label="Folder tujuan aset gambar"
                  className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20"
                >
                  <option value="works">Folder: Karya (works)</option>
                  <option value="experiences">Folder: Pengalaman (experiences)</option>
                  <option value="blogs">Folder: Insight (blogs)</option>
                  <option value="promos">Folder: Promo (promos)</option>
                  <option value="about">Folder: Tentang (about)</option>
                  <option value="cv">Folder: CV (cv)</option>
                  <option value="settings">Folder: Situs (settings)</option>
                </select>

                <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  isUploadingAsset
                    ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
                    : 'bg-black text-white dark:bg-white dark:text-black hover:opacity-90 active:scale-95'
                }`}>
                  {isUploadingAsset ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Mengunggah...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={14} />
                      <span>Pilih Gambar</span>
                    </>
                  )}
                  <input
                    ref={quickUploadInputRef}
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp,image/*"
                    onChange={handleQuickBackendUpload}
                    disabled={isUploadingAsset}
                    className="sr-only"
                    aria-label="Upload gambar ke backend"
                  />
                </label>
              </div>
            </div>

            {uploadAssetError && (
              <div className="mt-2.5 flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
                <AlertCircle size={14} className="shrink-0" />
                <span>{uploadAssetError}</span>
              </div>
            )}

            {lastUploadedUrl && (
              <div className="mt-3 p-2.5 rounded-xl bg-white dark:bg-[#161616] border border-zinc-200/80 dark:border-zinc-800 flex items-center gap-3">
                <img
                  src={resolveImageUrl(lastUploadedUrl)}
                  onError={handleImageError}
                  alt="Preview aset terunggah"
                  className="w-12 h-12 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0 bg-zinc-100 dark:bg-zinc-900"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-bold">
                    Tersimpan di Vercel Blob & Firestore
                  </span>
                  <span className="block text-xs font-mono text-zinc-700 dark:text-zinc-300 truncate">
                    {lastUploadedUrl}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      downloadMediaInAdmin(lastUploadedUrl, 'aset-alfreelnc').catch(() => {});
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 shrink-0 cursor-pointer transition-colors"
                    title="Unduh Gambar Aset (Admin)"
                  >
                    <Download size={12} />
                    <span>Unduh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyAssetUrl(lastUploadedUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 shrink-0 cursor-pointer transition-colors"
                  >
                    {copiedAssetUrl === lastUploadedUrl ? (
                      <>
                        <Check size={12} className="text-emerald-500" />
                        <span>Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy size={12} />
                        <span>Salin URL</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {cachedMediaList.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800/80">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 font-semibold">
                    Aset Cloud Terakhir ({cachedMediaList.length})
                  </span>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {cachedMediaList.slice(0, 6).map((item, idx) => (
                    <button
                      key={`${item.url}-${idx}`}
                      type="button"
                      onClick={() => {
                        setLastUploadedUrl(item.url);
                        handleCopyAssetUrl(item.url);
                      }}
                      title={`${item.filename || item.url} — Klik untuk salin URL`}
                      className="group relative w-11 h-11 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 shrink-0 bg-zinc-100 dark:bg-zinc-900 hover:border-black dark:hover:border-white transition-colors cursor-pointer"
                    >
                      <img
                        src={resolveImageUrl(item.url)}
                        onError={handleImageError}
                        alt={item.filename || 'Aset tersimpan'}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                      {copiedAssetUrl === item.url && (
                        <span className="absolute inset-0 bg-black/60 flex items-center justify-center text-white">
                          <Check size={13} />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <AnimatePresence mode="wait">
            <motion.div 
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.15, ease: [0.25, 1, 0.5, 1] }}
            >
              {activeTab === 'portfolio' && <PortfolioAdmin />}
              {(activeTab === 'quickSearch' || activeTab === 'blog') && <QuickFilterAdmin />}
              {activeTab === 'experience' && <ExperienceAdmin />}
              {adminRole !== 'collaborator' && (
                <>
                  {activeTab === 'about' && <AboutAdmin />}
                  {activeTab === 'cv' && <CvAdmin />}
                  {activeTab === 'collaboration' && <CollaborationAdmin />}
                  {activeTab === 'settings' && <SettingsAdmin />}
                  {activeTab === 'promo' && <PromoAdmin />}
                  {activeTab === 'store' && <StoreAdmin />}
                  {activeTab === 'messages' && <MessagesAdmin />}
                  {activeTab === 'archive' && <ArchiveAdmin />}
                  {activeTab === 'stats' && <Stats isAdmin={true} />}
                  {activeTab === 'access' && <AdminAccessAdmin />}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Panel Asisten AI terintegrasi di layout workspace agar tidak menutupi elemen di belakangnya */}
        <AdminChatbot
          activeSection={
            activeTab === 'portfolio'
              ? 'portfolio'
              : activeTab === 'cv'
              ? 'cv'
              : activeTab === 'experience'
              ? 'experience'
              : 'general'
          }
          isOpen={isAiPanelOpen}
          onOpenChange={(open) => {
            setIsAiPanelOpen(open);
            if (open) setAiUnreadCount(0);
          }}
          onUnreadChange={setAiUnreadCount}
        />
      </div>
    </section>
  );
}
