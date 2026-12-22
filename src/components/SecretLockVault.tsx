import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  ShieldCheck,
  Plus,
  X,
  ExternalLink,
  Copy,
  Check,
  Trash2,
  Edit3,
  Globe,
  Search,
  RotateCcw,
  KeyRound,
  AlertCircle,
} from 'lucide-react';
import {
  type SecretVaultItem,
  type SocialPlatform,
  buildOtpAuthUri,
  destroyStoredVault,
  generateTotpSecretBase32,
  loadEncryptedVault,
  parseSocialSourceUrl,
  sanitizeExternalUrl,
  saveEncryptedVault,
  verifyTotpCode,
} from '../lib/secretVault';

interface SecretLockVaultProps {
  sessionMaterial: string;
  onExit: () => void;
}

const PlatformLogo = ({
  platform,
  className = 'w-4 h-4',
}: {
  platform: SocialPlatform;
  className?: string;
}) => {
  if (platform === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (platform === 'threads') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16.5 11.7c-.2-3-1.9-4.7-4.7-4.7-2.2 0-3.8 1-4.6 2.8" />
        <path d="M16.5 11.7c.1 3.8-1.4 6.3-4.6 6.3-2.9 0-5-2.1-5-5.6 0-3.9 2.4-7.4 6.5-7.4 4.1 0 6.6 2.9 6.6 7.1 0 4.8-3 8.9-8.1 8.9-4.6 0-7.9-3.1-7.9-8.2" />
        <path d="M12.3 15.2c-1.8 0-2.9-.9-2.9-2.2 0-1.3 1.2-2.2 3.1-2.2 1.6 0 2.9.5 4 .9" />
      </svg>
    );
  }
  if (platform === 'x') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  return <Globe className={className} aria-hidden="true" />;
};

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  threads: 'Threads',
  x: 'X',
  website: 'Website',
};

const PLATFORM_BADGE_STYLES: Record<SocialPlatform, string> = {
  instagram: 'bg-pink-500/15 text-pink-200 border-pink-400/25',
  threads: 'bg-zinc-200/15 text-zinc-100 border-zinc-400/30',
  x: 'bg-zinc-100/15 text-white border-zinc-400/30',
  website: 'bg-sky-500/15 text-sky-200 border-sky-400/25',
};

function isLikelyPostPageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.toLowerCase();
    if (/\.(jpe?g|png|webp|gif|avif|bmp|svg)$/i.test(path)) return false;
    if (host === 'instagram.com' || host === 'instagr.am') return true;
    if (host === 'threads.net' || host === 'threads.com') return true;
    if (host === 'x.com' || host === 'twitter.com') return true;
    return false;
  } catch {
    return false;
  }
}

const VaultCardImage = ({
  item,
  fit = 'cover',
}: {
  item: SecretVaultItem;
  fit?: 'cover' | 'contain';
}) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [item.imageUrl]);

  if (failed || !item.imageUrl) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-zinc-900">
        <div className="w-12 h-12 rounded-2xl border border-zinc-700/80 bg-zinc-800/80 flex items-center justify-center text-zinc-200 mb-3">
          <PlatformLogo platform={item.platform} className="w-5 h-5" />
        </div>
        <span className="text-xs font-medium text-zinc-200 truncate max-w-full">
          {item.accountName || PLATFORM_LABELS[item.platform]}
        </span>
        <span className="text-[11px] text-zinc-500 truncate max-w-full mt-0.5">
          {item.hostname}
        </span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-zinc-950">
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-zinc-900">
          <div className="w-5 h-5 rounded-full border-2 border-zinc-700 border-t-zinc-200 animate-spin" />
        </div>
      )}
      <img
        key={item.imageUrl}
        src={item.imageUrl}
        alt={item.title || item.accountName}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => {
          setLoaded(false);
          setFailed(true);
        }}
        className={`w-full h-full ${
          fit === 'contain' ? 'object-contain' : 'object-cover transition-transform duration-500 group-hover:scale-[1.03]'
        } ${loaded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-200`}
      />
    </div>
  );
};

const TwoStepLinkButtons = ({
  itemId,
  sourceUrl,
  armedId,
  onArm,
  onDisarm,
  compact = false,
}: {
  itemId: string;
  sourceUrl: string;
  armedId: string | null;
  onArm: (id: string) => void;
  onDisarm: () => void;
  compact?: boolean;
}) => {
  const isArmed = armedId === itemId;
  return (
    <div
      className={`flex items-center gap-1.5 ${compact ? 'w-full pt-1.5' : ''}`}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => (isArmed ? onDisarm() : onArm(itemId))}
        className={`inline-flex items-center justify-center gap-1 rounded-lg border font-medium transition-colors cursor-pointer ${
          compact ? 'flex-1 px-2 py-1.5 text-[10px]' : 'px-2.5 py-2 text-xs'
        } ${
          isArmed
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            : 'bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-zinc-500 hover:text-white'
        }`}
        aria-pressed={isArmed}
        title="Langkah 1: Aktifkan akses link"
      >
        <Lock size={compact ? 10 : 12} />
        <span className="truncate">{isArmed ? '1. Siap' : '1. Buka'}</span>
      </button>

      {isArmed ? (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          referrerPolicy="no-referrer"
          onClick={() => {
            window.setTimeout(() => onDisarm(), 120);
          }}
          className={`inline-flex items-center justify-center gap-1 rounded-lg bg-white text-black hover:bg-zinc-200 font-bold transition-colors ${
            compact ? 'flex-1 px-2 py-1.5 text-[10px]' : 'px-3 py-2 text-xs'
          }`}
          title="Langkah 2: Masuk ke link sumber"
        >
          <span className="truncate">2. Masuk</span>
          <ExternalLink size={compact ? 10 : 12} />
        </a>
      ) : (
        <button
          type="button"
          disabled
          className={`inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-800/70 text-zinc-500 border border-zinc-800 font-medium cursor-not-allowed ${
            compact ? 'flex-1 px-2 py-1.5 text-[10px]' : 'px-3 py-2 text-xs'
          }`}
          title="Klik tombol 1 terlebih dahulu untuk membuka link"
        >
          <span className="truncate">2. Masuk</span>
          <ExternalLink size={compact ? 10 : 12} />
        </button>
      )}
    </div>
  );
};

export default function SecretLockVault({ sessionMaterial, onExit }: SecretLockVaultProps) {
  const [stage, setStage] = useState<'loading' | 'setup_2fa' | 'verify_2fa' | 'unlocked'>('loading');
  const [totpSecret, setTotpSecret] = useState<string>('');
  const [items, setItems] = useState<SecretVaultItem[]>([]);
  const [codeInput, setCodeInput] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [failedAttempts, setFailedAttempts] = useState<number>(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Gallery UI states
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeItem, setActiveItem] = useState<SecretVaultItem | null>(null);
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<SecretVaultItem | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [armedLinkId, setArmedLinkId] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState<boolean>(false);
  const armTimerRef = useRef<number | null>(null);

  // Add / Edit form states (link-only)
  const [imageUrlInput, setImageUrlInput] = useState<string>('');
  const [sourceUrlInput, setSourceUrlInput] = useState<string>('');
  const [accountInput, setAccountInput] = useState<string>('');
  const [titleInput, setTitleInput] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  const inactivityRef = useRef<number | null>(null);

  const handleArmLink = (id: string) => {
    if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    setArmedLinkId(id);
    armTimerRef.current = window.setTimeout(() => {
      setArmedLinkId((prev) => (prev === id ? null : prev));
    }, 10_000);
  };

  const handleDisarmLink = () => {
    if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    setArmedLinkId(null);
  };

  useEffect(() => {
    return () => {
      if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setPreviewFailed(false);
  }, [imageUrlInput, sourceUrlInput]);

  // Prevent search engine indexing while mounted
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    meta.setAttribute('data-secret-lock', 'true');
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  // Auto-lock after 10 minutes of inactivity when unlocked
  useEffect(() => {
    if (stage !== 'unlocked') return;
    const resetTimer = () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      inactivityRef.current = window.setTimeout(() => {
        onExit();
      }, 10 * 60 * 1000);
    };
    resetTimer();
    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [stage, onExit]);

  // Load encrypted vault envelope strictly in memory
  useEffect(() => {
    let active = true;
    (async () => {
      const existing = await loadEncryptedVault(sessionMaterial);
      if (!active) return;
      if (existing && existing.totpSecret) {
        setTotpSecret(existing.totpSecret);
        setItems(existing.items);
        setStage('verify_2fa');
      } else {
        setTotpSecret(generateTotpSecretBase32());
        setItems([]);
        setStage('setup_2fa');
      }
    })();
    return () => {
      active = false;
    };
  }, [sessionMaterial]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {}
  };

  const handleVerify2fa = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const now = Date.now();
    if (now < lockoutUntil) {
      const secs = Math.ceil((lockoutUntil - now) / 1000);
      setAuthError(`Terlalu banyak percobaan. Tunggu ${secs} detik.`);
      return;
    }

    const clean = codeInput.replace(/\D/g, '');
    if (clean.length !== 6) {
      setAuthError('Masukkan tepat 6 digit kode autentikasi.');
      return;
    }

    setIsVerifying(true);
    setAuthError('');
    try {
      const valid = await verifyTotpCode(totpSecret, clean, 1);
      if (!valid) {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        setCodeInput('');
        if (nextFails >= 5) {
          setLockoutUntil(Date.now() + 30_000);
          setAuthError('Kode salah 5 kali. Dikunci sementara selama 30 detik.');
        } else {
          setAuthError('Kode autentikasi tidak valid atau sudah kedaluwarsa.');
        }
        return;
      }

      if (stage === 'setup_2fa') {
        await saveEncryptedVault(sessionMaterial, {
          version: 1,
          totpSecret,
          items: [],
          updatedAt: new Date().toISOString(),
        });
      }

      setCodeInput('');
      setFailedAttempts(0);
      setAuthError('');
      setStage('unlocked');
    } finally {
      setIsVerifying(false);
    }
  };

  const liveSourcePreview = useMemo(() => {
    const srcCandidate = sourceUrlInput.trim() || imageUrlInput.trim();
    if (!srcCandidate) return null;
    return parseSocialSourceUrl(srcCandidate);
  }, [sourceUrlInput, imageUrlInput]);

  const openAddModal = () => {
    setEditingItem(null);
    setImageUrlInput('');
    setSourceUrlInput('');
    setAccountInput('');
    setTitleInput('');
    setNoteInput('');
    setFormError('');
    setIsAddOpen(true);
  };

  const openEditModal = (item: SecretVaultItem) => {
    setEditingItem(item);
    setImageUrlInput(item.imageUrl);
    setSourceUrlInput(item.sourceUrl);
    setAccountInput(item.accountName);
    setTitleInput(item.title);
    setNoteInput(item.note);
    setFormError('');
    setActiveItem(null);
    setIsAddOpen(true);
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const rawImg = imageUrlInput.trim();
    const rawSrc = sourceUrlInput.trim();
    if (!rawImg && !rawSrc) {
      setFormError('Tempel minimal satu link gambar atau link postingan.');
      return;
    }

    const safeImg = rawImg ? sanitizeExternalUrl(rawImg) : sanitizeExternalUrl(rawSrc);
    const safeSrc = rawSrc ? sanitizeExternalUrl(rawSrc) : sanitizeExternalUrl(rawImg);
    if (!safeImg || !safeSrc) {
      setFormError('Format URL tidak valid. Gunakan link diawali https:// atau http://');
      return;
    }

    const parsed = parseSocialSourceUrl(safeSrc) || parseSocialSourceUrl(safeImg);
    if (!parsed) {
      setFormError('Tidak dapat membaca sumber tautan.');
      return;
    }

    const cleanAccount = accountInput.trim() || parsed.accountName;
    const newItem: SecretVaultItem = {
      id: editingItem ? editingItem.id : `sl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      imageUrl: safeImg,
      sourceUrl: safeSrc,
      platform: parsed.platform,
      accountName: cleanAccount,
      hostname: parsed.hostname,
      title: titleInput.trim(),
      note: noteInput.trim(),
      createdAt: editingItem ? editingItem.createdAt : new Date().toISOString(),
    };

    const nextItems = editingItem
      ? items.map((it) => (it.id === editingItem.id ? newItem : it))
      : [newItem, ...items];

    setItems(nextItems);
    await saveEncryptedVault(sessionMaterial, {
      version: 1,
      totpSecret,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    });
    setIsAddOpen(false);
  };

  const handleDeleteItem = async (id: string) => {
    const nextItems = items.filter((it) => it.id !== id);
    setItems(nextItems);
    if (activeItem?.id === id) setActiveItem(null);
    await saveEncryptedVault(sessionMaterial, {
      version: 1,
      totpSecret,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleResetVault = () => {
    destroyStoredVault();
    setItems([]);
    setConfirmReset(false);
    onExit();
  };

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((it) => {
      if (platformFilter !== 'all' && it.platform !== platformFilter) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.accountName.toLowerCase().includes(q) ||
        it.hostname.toLowerCase().includes(q) ||
        it.note.toLowerCase().includes(q) ||
        PLATFORM_LABELS[it.platform].toLowerCase().includes(q)
      );
    });
  }, [items, platformFilter, searchTerm]);

  const otpAuthUri = totpSecret ? buildOtpAuthUri(totpSecret) : '';

  if (stage === 'loading') {
    return (
      <div className="fixed inset-0 z-[200000] bg-zinc-950 text-zinc-400 flex items-center justify-center font-mono text-xs tracking-widest uppercase">
        Memuat Ruang Terisolasi...
      </div>
    );
  }

  if (stage === 'setup_2fa' || stage === 'verify_2fa') {
    return (
      <div className="fixed inset-0 z-[200000] bg-zinc-950 text-white flex items-center justify-center p-4 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-zinc-900/90 border border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-2xl"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                <ShieldCheck size={20} className="text-emerald-400" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  {stage === 'setup_2fa' ? 'Aktivasi Autentikasi 2FA' : 'Verifikasi Kode Autentikasi'}
                </h2>
                <p className="text-[11px] font-mono text-zinc-400 uppercase tracking-widest">
                  Ruang Terisolasi
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              aria-label="Kunci & Keluar"
            >
              <X size={18} />
            </button>
          </div>

          {stage === 'setup_2fa' ? (
            <div className="mb-5 space-y-3 text-xs text-zinc-300 leading-relaxed">
              <p>
                Sebelum ruang ini dapat dibuka untuk pertama kali, hubungkan kunci autentikasi di bawah ke aplikasi{' '}
                <span className="font-semibold text-white">Google Authenticator / Authy / Microsoft Authenticator</span>.
              </p>

              <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                  Kunci Setup Manual (Base32)
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="text-xs sm:text-sm font-mono font-semibold text-emerald-300 break-all tracking-wider select-all">
                    {totpSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('totp-key', totpSecret)}
                    className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors cursor-pointer shrink-0"
                    aria-label="Salin kunci setup"
                  >
                    {copiedId === 'totp-key' ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>
                {otpAuthUri && (
                  <a
                    href={otpAuthUri}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400 hover:text-emerald-300 underline underline-offset-2 pt-1"
                  >
                    <KeyRound size={12} />
                    <span>Buka langsung di aplikasi autentikator</span>
                  </a>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-400 leading-relaxed mb-5">
              Masukkan 6 digit kode autentikasi aktif dari aplikasi autentikator Anda untuk membuka akses.
            </p>
          )}

          <form onSubmit={handleVerify2fa} autoComplete="off" className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-widest text-zinc-400 mb-2">
                Kode Autentikasi (6 Digit)
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                name="sl_otp_code"
                autoComplete="one-time-code"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                autoFocus
                className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-4 py-3.5 text-center text-xl font-mono font-bold tracking-[0.45em] text-white outline-none transition-colors"
              />
            </div>

            {authError && (
              <div className="flex items-start gap-2 text-xs text-red-300 bg-red-950/50 border border-red-900/60 px-3.5 py-2.5 rounded-xl">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying || codeInput.length !== 6}
              className="w-full bg-white text-black hover:bg-zinc-200 disabled:opacity-40 py-3.5 px-5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Lock size={14} />
              <span>{isVerifying ? 'Memverifikasi...' : stage === 'setup_2fa' ? 'Aktifkan & Buka Ruang' : 'Verifikasi & Buka'}</span>
            </button>

            <button
              type="button"
              onClick={onExit}
              className="w-full py-2.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              Batal & Kembali
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200000] bg-zinc-950 text-white overflow-y-auto">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
              <Lock size={15} className="text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">Secret Lock</h1>
              <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
                {items.length} tersimpan · terenkripsi lokal
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 bg-white text-black hover:bg-zinc-200 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span className="hidden sm:inline">Tambah Link</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="p-2 rounded-xl border border-zinc-800 text-zinc-400 hover:text-red-300 hover:border-red-900/60 transition-colors cursor-pointer"
              title="Reset Vault & 2FA"
              aria-label="Reset Vault & 2FA"
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 border border-zinc-700 hover:bg-zinc-800 text-zinc-200 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <Lock size={13} />
              <span>Kunci</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Search & Platform Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4 mb-6">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {(['all', 'instagram', 'threads', 'x', 'website'] as const).map((plat) => {
              const active = platformFilter === plat;
              return (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setPlatformFilter(plat)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                    active
                      ? 'bg-white text-black border-white'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
                  }`}
                >
                  {plat !== 'all' && <PlatformLogo platform={plat} className="w-3.5 h-3.5" />}
                  <span>{plat === 'all' ? 'Semua' : PLATFORM_LABELS[plat]}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari akun, judul, situs..."
              className="w-full bg-zinc-900 border border-zinc-800 focus:border-zinc-600 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 outline-none transition-colors"
            />
          </div>
        </div>

        {/* Gallery Grid (Karya Concept) */}
        {filteredItems.length === 0 ? (
          <div className="py-20 text-center border border-dashed border-zinc-800 rounded-3xl">
            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500">
              <Plus size={20} />
            </div>
            <p className="text-sm font-medium text-zinc-300">
              {items.length === 0 ? 'Belum ada gambar tersimpan' : 'Tidak ada hasil yang cocok'}
            </p>
            <p className="text-xs text-zinc-500 mt-1 mb-5">
              Tempel link dari Instagram, Threads, X, atau website lainnya.
            </p>
            {items.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 bg-white text-black hover:bg-zinc-200 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>Tambah Link Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                onClick={() => setActiveItem(item)}
                className="group relative rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800/90 hover:border-zinc-600 transition-colors cursor-pointer flex flex-col"
              >
                <div className="relative aspect-[4/5] overflow-hidden bg-zinc-950">
                  <VaultCardImage item={item} />
                  <div className="absolute top-2.5 left-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-medium backdrop-blur-md ${PLATFORM_BADGE_STYLES[item.platform]}`}
                    >
                      <PlatformLogo platform={item.platform} className="w-3 h-3" />
                      <span className="truncate max-w-[110px]">{PLATFORM_LABELS[item.platform]}</span>
                    </span>
                  </div>
                </div>

                <div className="p-3 space-y-1">
                  {item.title && (
                    <h3 className="text-xs sm:text-[13px] font-semibold text-white truncate">
                      {item.title}
                    </h3>
                  )}
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0">
                    <PlatformLogo platform={item.platform} className="w-3 h-3 shrink-0" />
                    <span className="truncate">{item.accountName}</span>
                  </div>
                  <TwoStepLinkButtons
                    itemId={item.id}
                    sourceUrl={item.sourceUrl}
                    armedId={armedLinkId}
                    onArm={handleArmLink}
                    onDisarm={handleDisarmLink}
                    compact
                  />
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {/* Add / Edit Link Modal */}
      <AnimatePresence>
        {isAddOpen && (
          <div
            onClick={() => setIsAddOpen(false)}
            className="fixed inset-0 z-[200010] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-base font-bold">
                  {editingItem ? 'Edit Link Tersimpan' : 'Tambah Gambar via Link'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                  aria-label="Tutup"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveItem} autoComplete="off" className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Link Gambar (IG / Threads / X / Website)
                  </label>
                  <input
                    type="url"
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    placeholder="https://..."
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Link Postingan / Sumber Asli <span className="text-zinc-500">(opsional jika sama)</span>
                  </label>
                  <input
                    type="url"
                    value={sourceUrlInput}
                    onChange={(e) => setSourceUrlInput(e.target.value)}
                    placeholder="https://instagram.com/namaakun/..."
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none"
                  />
                </div>

                {liveSourcePreview && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border ${PLATFORM_BADGE_STYLES[liveSourcePreview.platform]}`}
                      >
                        <PlatformLogo platform={liveSourcePreview.platform} className="w-3.5 h-3.5" />
                        <span>{liveSourcePreview.platformLabel}</span>
                      </span>
                      <span className="text-zinc-300 truncate">
                        {accountInput.trim() || liveSourcePreview.accountName}
                      </span>
                    </div>

                    {(() => {
                      const previewUrl = sanitizeExternalUrl(imageUrlInput.trim() || sourceUrlInput.trim());
                      if (!previewUrl) return null;
                      return (
                        <div className="rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950">
                          {!previewFailed ? (
                            <img
                              key={previewUrl}
                              src={previewUrl}
                              alt="Pratinjau"
                              loading="eager"
                              referrerPolicy="no-referrer"
                              onError={() => setPreviewFailed(true)}
                              className="w-full max-h-48 object-contain bg-zinc-950"
                            />
                          ) : (
                            <div className="px-3.5 py-3 text-[11px] text-amber-300/90 leading-relaxed">
                              {isLikelyPostPageUrl(previewUrl)
                                ? 'Link ini adalah halaman postingan. Agar gambar tampil langsung, salin alamat gambar langsung (Copy Image Address) ke kolom Link Gambar.'
                                : 'Situs asal memblokir pratinjau langsung. Gambar tetap bisa disimpan bersama logo & link sumbernya.'}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Nama Akun / Sumber <span className="text-zinc-500">(otomatis terdeteksi, bisa diubah)</span>
                  </label>
                  <input
                    type="text"
                    value={accountInput}
                    onChange={(e) => setAccountInput(e.target.value)}
                    placeholder={liveSourcePreview?.accountName || '@namaakun atau domain.com'}
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Judul / Label <span className="text-zinc-500">(opsional)</span>
                  </label>
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="Judul singkat"
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Catatan <span className="text-zinc-500">(opsional)</span>
                  </label>
                  <textarea
                    rows={2}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Catatan pribadi..."
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none resize-none"
                  />
                </div>

                {formError && (
                  <p className="text-xs text-red-300 bg-red-950/50 border border-red-900/60 px-3 py-2 rounded-xl">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAddOpen(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-bold cursor-pointer"
                  >
                    {editingItem ? 'Simpan Perubahan' : 'Simpan ke Vault'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Lightbox Detail Viewer */}
      <AnimatePresence>
        {activeItem && (
          <div
            onClick={() => setActiveItem(null)}
            className="fixed inset-0 z-[200010] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl bg-zinc-900 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
            >
              <div className="relative flex-1 min-h-[260px] max-h-[65vh] bg-zinc-950 flex items-center justify-center overflow-hidden">
                <VaultCardImage item={activeItem} fit="contain" />
                <button
                  type="button"
                  onClick={() => setActiveItem(null)}
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/70 hover:bg-black text-white cursor-pointer"
                  aria-label="Tutup"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 space-y-3 border-t border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${PLATFORM_BADGE_STYLES[activeItem.platform]}`}
                    >
                      <PlatformLogo platform={activeItem.platform} className="w-3.5 h-3.5" />
                      <span>{PLATFORM_LABELS[activeItem.platform]}</span>
                    </span>
                    <span className="text-sm font-semibold text-white truncate">
                      {activeItem.accountName}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(activeItem.id, activeItem.sourceUrl)}
                      className="p-2 rounded-lg border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                      aria-label="Salin link"
                    >
                      {copiedId === activeItem.id ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(activeItem)}
                      className="p-2 rounded-lg border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                      aria-label="Edit"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(activeItem.id)}
                      className="p-2 rounded-lg border border-zinc-800 text-red-400 hover:text-red-300 hover:bg-red-950/40 cursor-pointer"
                      aria-label="Hapus"
                    >
                      <Trash2 size={14} />
                    </button>
                    <TwoStepLinkButtons
                      itemId={activeItem.id}
                      sourceUrl={activeItem.sourceUrl}
                      armedId={armedLinkId}
                      onArm={handleArmLink}
                      onDisarm={handleDisarmLink}
                    />
                  </div>
                </div>

                {(activeItem.title || activeItem.note) && (
                  <div className="space-y-1 pt-1">
                    {activeItem.title && (
                      <h4 className="text-sm font-bold text-white">{activeItem.title}</h4>
                    )}
                    {activeItem.note && (
                      <p className="text-xs text-zinc-400 leading-relaxed">{activeItem.note}</p>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Reset Vault Confirmation */}
      <AnimatePresence>
        {confirmReset && (
          <div
            onClick={() => setConfirmReset(false)}
            className="fixed inset-0 z-[200020] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-4"
            >
              <h3 className="text-base font-bold text-white">Reset Vault & Kunci 2FA?</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Seluruh link tersimpan di perangkat ini dan kunci autentikasi 2FA saat ini akan dihapus permanen.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-4 py-2 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleResetVault}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                >
                  Hapus & Reset
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
