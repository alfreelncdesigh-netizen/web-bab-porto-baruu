import { useState, type ChangeEvent, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  validateBackupJson,
  type VaultKeyringData,
} from '../../lib/vaultEnvelopeCrypto';
import type {
  BackupImportResult,
  KeyringHistoryEntry,
  VaultItemHistoryEntry,
  VaultItemVersionEntry,
} from '../../lib/secretEnvelopeStore';

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* -------------------------------------------------------------------------- */
/* 1. First-Time Vault Keyring Setup Screen (DEK + Password + Recovery Key)    */
/* -------------------------------------------------------------------------- */

interface VaultSetupScreenProps {
  onSetup: (password: string) => Promise<{ recoveryKey: string }>;
  onComplete: () => void;
  onExit: () => void;
}

export function VaultSetupScreen({ onSetup, onComplete, onExit }: VaultSetupScreenProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmedSaved, setConfirmedSaved] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Password brankas minimal 6 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }
    setBusy(true);
    try {
      const res = await onSetup(password);
      setRecoveryKey(res.recoveryKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat kunci enkripsi brankas.');
    } finally {
      setBusy(false);
    }
  };

  if (recoveryKey) {
    return (
      <div className="fixed inset-0 z-[200000] bg-black text-white flex items-center justify-center p-5 overflow-y-auto">
        <div className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-zinc-950 p-6 space-y-5 my-auto">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
              <KeyRound size={22} />
            </div>
            <div>
              <h1 className="text-lg font-bold">Simpan Recovery Key Anda</h1>
              <p className="text-xs text-zinc-400">Hanya ditampilkan satu kali.</p>
            </div>
          </div>

          <p className="text-xs text-zinc-300 leading-relaxed">
            Recovery key ini membungkus kunci data (DEK) Anda secara terpisah. Jika suatu saat
            password Secret Lock lupa, Anda bisa memulihkan seluruh link memakai kode ini.
          </p>

          <div className="rounded-xl border border-amber-500/35 bg-black p-4 font-mono text-sm text-amber-200 tracking-wider break-all select-all text-center">
            {recoveryKey}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(recoveryKey).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1800);
                });
              }}
              className="flex-1 min-h-[44px] rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              <span>{copied ? 'Tersalin' : 'Salin'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `secret-lock-recovery-key-${new Date().toISOString().slice(0, 10)}.txt`,
                  `Alfreelnc Secret Lock - Recovery Key\n\n${recoveryKey}\n\nSimpan file ini di tempat yang aman. Kode ini tidak dapat ditampilkan ulang.\n`
                )
              }
              className="flex-1 min-h-[44px] rounded-xl border border-white/[0.16] hover:bg-white/[0.06] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download size={16} />
              <span>Unduh</span>
            </button>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={confirmedSaved}
              onChange={(e) => setConfirmedSaved(e.target.checked)}
              className="mt-0.5 accent-[#1d9bf0]"
            />
            <span>Saya sudah menyalin atau mengunduh Recovery Key di tempat yang aman.</span>
          </label>

          <button
            type="button"
            disabled={!confirmedSaved}
            onClick={onComplete}
            className="w-full min-h-[46px] rounded-xl bg-white text-black disabled:opacity-40 text-sm font-semibold cursor-pointer"
          >
            Masuk ke Brankas
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200000] bg-black text-white flex items-center justify-center p-5 overflow-y-auto">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-zinc-950 p-6 space-y-5 my-auto"
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[#1d9bf0]/15 text-[#1d9bf0] flex items-center justify-center shrink-0">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 className="text-lg font-bold">Setup Enkripsi Brankas</h1>
            <p className="text-xs text-zinc-400">
              Kunci data 256-bit (DEK) + PBKDF2 600.000 iterasi
            </p>
          </div>
        </div>

        <p className="text-xs text-zinc-300 leading-relaxed">
          Buat password khusus untuk membungkus kunci enkripsi data (DEK) Secret Lock di Firestore.
          Data link Anda akan dienkripsi AES-256-GCM langsung di browser dengan DEK acak.
        </p>

        <div className="space-y-3">
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password brankas baru (min. 6 karakter)"
              autoComplete="new-password"
              required
              className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black pl-4 pr-11 text-sm text-white outline-none focus:border-[#1d9bf0]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <input
            type={showPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Ulangi password brankas"
            autoComplete="new-password"
            required
            className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none focus:border-[#1d9bf0]"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onExit}
            disabled={busy}
            className="min-h-[46px] px-4 rounded-xl border border-white/[0.14] text-sm text-zinc-300 hover:bg-white/[0.06] cursor-pointer"
          >
            Kembali
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 min-h-[46px] rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy && <Loader2 size={16} className="animate-spin" />}
            <span>{busy ? 'Menurunkan kunci (PBKDF2)...' : 'Buat Kunci & Lanjut'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Vault Unlock & Forgot Password (Recovery Key) Screen                     */
/* -------------------------------------------------------------------------- */

interface VaultUnlockScreenProps {
  keyring: VaultKeyringData;
  onUnlockPassword: (password: string) => Promise<void>;
  onRecoverWithKey: (recoveryKey: string, newPassword: string) => Promise<void>;
  onExit: () => void;
}

export function VaultUnlockScreen({
  keyring,
  onUnlockPassword,
  onRecoverWithKey,
  onExit,
}: VaultUnlockScreenProps) {
  const [mode, setMode] = useState<'password' | 'recovery'>('password');
  const [password, setPassword] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Masukkan password brankas Secret Lock.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onUnlockPassword(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka brankas.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!recoveryKeyInput.trim()) {
      setError('Masukkan Recovery Key Anda.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }
    setBusy(true);
    try {
      await onRecoverWithKey(recoveryKeyInput.trim(), newPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulihkan brankas dengan Recovery Key.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200000] bg-black text-white flex items-center justify-center p-5 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-zinc-950 p-6 space-y-5 my-auto">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[#1d9bf0]/15 text-[#1d9bf0] flex items-center justify-center shrink-0">
            {mode === 'password' ? <Lock size={21} /> : <KeyRound size={21} />}
          </div>
          <div>
            <h1 className="text-lg font-bold">
              {mode === 'password' ? 'Buka Brankas Secret Lock' : 'Pulihkan Password'}
            </h1>
            <p className="text-xs text-zinc-400">
              keyVersion #{keyring.keyVersion} · {keyring.kdf} ({keyring.iterations.toLocaleString('id-ID')} iterasi)
            </p>
          </div>
        </div>

        {mode === 'password' ? (
          <form onSubmit={(e) => void handleUnlock(e)} className="space-y-3.5">
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password brankas Secret Lock"
                autoComplete="current-password"
                autoFocus
                className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black pl-4 pr-11 text-sm text-white outline-none focus:border-[#1d9bf0]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy && <Loader2 size={16} className="animate-spin" />}
              <span>{busy ? 'Membuka kunci data...' : 'Buka Brankas'}</span>
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('recovery');
                }}
                className="text-[#1d9bf0] hover:underline cursor-pointer"
              >
                Lupa password? Pakai Recovery Key
              </button>
              <button
                type="button"
                onClick={onExit}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                Keluar
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleRecover(e)} className="space-y-3.5">
            <p className="text-xs text-zinc-300 leading-relaxed">
              Masukkan Recovery Key untuk membuka DEK yang sama, lalu buat password baru tanpa
              kehilangan atau mengenkripsi ulang data link.
            </p>
            <input
              type="text"
              value={recoveryKeyInput}
              onChange={(e) => setRecoveryKeyInput(e.target.value)}
              placeholder="SLK-XXXX-XXXX-XXXX-XXXX-..."
              autoComplete="off"
              className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black px-4 font-mono text-xs text-white outline-none focus:border-[#1d9bf0]"
            />
            <input
              type={showPassword ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Password baru (min. 6 karakter)"
              autoComplete="new-password"
              className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none focus:border-[#1d9bf0]"
            />
            <input
              type={showPassword ? 'text' : 'password'}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Ulangi password baru"
              autoComplete="new-password"
              className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none focus:border-[#1d9bf0]"
            />

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy && <Loader2 size={16} className="animate-spin" />}
              <span>{busy ? 'Memulihkan kunci...' : 'Pulihkan & Atur Password Baru'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('password');
              }}
              className="w-full text-xs text-zinc-400 hover:text-white py-1 cursor-pointer"
            >
              Kembali ke login password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Change Password Modal (Zero Re-encryption)                               */
/* -------------------------------------------------------------------------- */

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (oldPassword: string, newPassword: string) => Promise<void>;
}

export function ChangePasswordModal({ open, onClose, onSubmit }: ChangePasswordModalProps) {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleClose = () => {
    if (busy) return;
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    onClose();
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!oldPassword) {
      setError('Masukkan password lama.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={handleClose}
          className="fixed inset-0 z-[200035] bg-black/85 flex items-end sm:items-center justify-center"
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-zinc-950 border-t sm:border border-white/[0.12] rounded-t-2xl sm:rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-white">Ganti Password Brankas</h3>
              <button
                type="button"
                onClick={handleClose}
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Hanya DEK yang dibungkus ulang dengan password baru dalam satu transaksi Firestore.
              Versi pembungkus lama tetap disimpan sampai yang baru terbukti bisa dibuka.
            </p>
            <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-3">
              <input
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="Password lama"
                className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none focus:border-[#1d9bf0]"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Password baru (min. 6 karakter)"
                className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none focus:border-[#1d9bf0]"
              />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi password baru"
                className="w-full min-h-[46px] rounded-xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none focus:border-[#1d9bf0]"
              />
              {error && <p className="text-xs text-rose-300">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy && <Loader2 size={16} className="animate-spin" />}
                <span>{busy ? 'Membungkus ulang DEK...' : 'Simpan Password Baru'}</span>
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. One-Time Recovery Key Display Modal                                      */
/* -------------------------------------------------------------------------- */

export function RecoveryKeyModal({
  recoveryKey,
  onClose,
}: {
  recoveryKey: string | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <AnimatePresence>
      {recoveryKey && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[200035] bg-black/85 flex items-end sm:items-center justify-center"
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-zinc-950 border-t sm:border border-white/[0.12] rounded-t-2xl sm:rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-white">Recovery Key Baru</h3>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Simpan kode ini sekarang. Hanya ditampilkan satu kali dan menggantikan kode lama.
            </p>
            <div className="rounded-xl border border-amber-500/35 bg-black p-4 font-mono text-sm text-amber-200 tracking-wider break-all select-all text-center">
              {recoveryKey}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(recoveryKey).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  });
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#1d9bf0] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                <span>{copied ? 'Tersalin' : 'Salin'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `secret-lock-recovery-key-${new Date().toISOString().slice(0, 10)}.txt`,
                    `Alfreelnc Secret Lock - Recovery Key\n\n${recoveryKey}\n`
                  )
                }
                className="flex-1 min-h-[44px] rounded-xl border border-white/[0.16] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download size={16} />
                <span>Unduh</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Encrypted Backup Import Modal                                            */
/* -------------------------------------------------------------------------- */

interface ImportBackupModalProps {
  open: boolean;
  activeKeyring: VaultKeyringData | null;
  onClose: () => void;
  onImport: (rawJson: unknown, backupSecret?: string) => Promise<BackupImportResult>;
}

export function ImportBackupModal({
  open,
  activeKeyring,
  onClose,
  onImport,
}: ImportBackupModalProps) {
  const [parsedJson, setParsedJson] = useState<unknown>(null);
  const [fileName, setFileName] = useState('');
  const [itemCount, setItemCount] = useState(0);
  const [needsSecret, setNeedsSecret] = useState(false);
  const [backupSecret, setBackupSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BackupImportResult | null>(null);

  const reset = () => {
    setParsedJson(null);
    setFileName('');
    setItemCount(0);
    setNeedsSecret(false);
    setBackupSecret('');
    setError('');
    setResult(null);
  };

  const handleClose = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    reset();
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const val = validateBackupJson(json);
      if (val.ok === false) {
        setError(val.error);
        return;
      }
      setParsedJson(json);
      setFileName(file.name);
      setItemCount(val.backup.items.length);
      setNeedsSecret(
        Boolean(activeKeyring && val.backup.keyring.dekFingerprint !== activeKeyring.dekFingerprint)
      );
    } catch {
      setError('Gagal membaca file JSON cadangan.');
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedJson) return;
    setBusy(true);
    setError('');
    try {
      const res = await onImport(parsedJson, backupSecret || undefined);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor cadangan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="fixed inset-0 z-[200035] bg-black/85 flex items-end sm:items-center justify-center"
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-zinc-950 border-t sm:border border-white/[0.12] rounded-t-2xl sm:rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-white">Impor Cadangan Terenkripsi</h3>
              <button
                type="button"
                onClick={handleClose}
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {!result ? (
              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.2] bg-black/60 p-5 cursor-pointer hover:border-[#1d9bf0]/70 transition-colors">
                  <Upload size={22} className="text-[#1d9bf0]" />
                  <span className="text-xs text-zinc-300 text-center">
                    {fileName
                      ? `${fileName} (${itemCount} item terenkripsi)`
                      : 'Pilih file secret-lock-backup-*.json'}
                  </span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => void handleFile(e)}
                    className="hidden"
                  />
                </label>

                {needsSecret && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-amber-300">
                      Cadangan ini memakai kunci berbeda. Masukkan password atau recovery key
                      cadangan:
                    </p>
                    <input
                      type="password"
                      value={backupSecret}
                      onChange={(e) => setBackupSecret(e.target.value)}
                      placeholder="Password / Recovery Key cadangan"
                      className="w-full min-h-[44px] rounded-xl border border-white/[0.14] bg-black px-4 text-sm text-white outline-none focus:border-[#1d9bf0]"
                    />
                  </div>
                )}

                {error && <p className="text-xs text-rose-300">{error}</p>}

                <button
                  type="button"
                  disabled={!parsedJson || busy || (needsSecret && !backupSecret.trim())}
                  onClick={() => void handleConfirmImport()}
                  className="w-full min-h-[46px] rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {busy && <Loader2 size={16} className="animate-spin" />}
                  <span>{busy ? 'Memvalidasi & mengimpor...' : 'Mulai Impor ke Firestore'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-zinc-200">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center">
                    <p className="text-lg font-bold text-emerald-300">{result.imported}</p>
                    <p className="text-zinc-400">Baru</p>
                  </div>
                  <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-center">
                    <p className="text-lg font-bold text-sky-300">{result.updated}</p>
                    <p className="text-zinc-400">Diperbarui</p>
                  </div>
                  <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-center">
                    <p className="text-lg font-bold text-zinc-200">{result.skipped}</p>
                    <p className="text-zinc-400">Dilewati (sama)</p>
                  </div>
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-center">
                    <p className="text-lg font-bold text-rose-300">{result.failed}</p>
                    <p className="text-zinc-400">Gagal</p>
                  </div>
                </div>
                {result.errors.length > 0 && (
                  <div className="max-h-24 overflow-y-auto rounded-lg bg-rose-950/50 border border-rose-500/30 p-2 text-rose-200 space-y-1">
                    {result.errors.map((errLine, idx) => (
                      <p key={idx}>{errLine}</p>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full min-h-[44px] rounded-xl bg-white text-black font-semibold text-sm cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Item Version History & Keyring History Modal                             */
/* -------------------------------------------------------------------------- */

interface ItemHistoryModalProps {
  open: boolean;
  title: string;
  history: VaultItemHistoryEntry[];
  versions: VaultItemVersionEntry[];
  loading: boolean;
  onRestoreVersion: (ver: VaultItemVersionEntry) => Promise<void>;
  onClose: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  create: 'Dibuat',
  update: 'Diubah',
  soft_delete: 'Dipindah ke Tempat Sampah',
  restore: 'Dipulihkan',
  import: 'Diimpor',
  migrate: 'Dimigrasi',
  setup: 'Setup Keyring',
  change_password: 'Ganti Password',
  recover_password: 'Pemulihan Password',
  rotate_recovery_key: 'Recovery Key Baru',
  import_backup: 'Impor Cadangan',
};

export function ItemHistoryModal({
  open,
  title,
  history,
  versions,
  loading,
  onRestoreVersion,
  onClose,
}: ItemHistoryModalProps) {
  const [restoringId, setRestoringId] = useState<string | null>(null);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[200035] bg-black/85 flex items-end sm:items-center justify-center"
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[80vh] flex flex-col bg-zinc-950 border-t sm:border border-white/[0.12] rounded-t-2xl sm:rounded-2xl p-5 gap-3"
          >
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <History size={18} className="text-[#1d9bf0] shrink-0" />
                <h3 className="text-[16px] font-bold text-white truncate">
                  Riwayat: {title || 'Link'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {loading ? (
              <div className="py-10 flex items-center justify-center">
                <Loader2 size={20} className="animate-spin text-[#1d9bf0]" />
              </div>
            ) : (
              <div className="overflow-y-auto space-y-4 pr-1 text-xs">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Riwayat Perubahan
                  </p>
                  {history.length === 0 ? (
                    <p className="text-zinc-500">Belum ada riwayat tercatat.</p>
                  ) : (
                    history.map((h) => (
                      <div
                        key={h.id}
                        className="rounded-xl border border-white/[0.08] bg-black/60 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-medium text-white">
                            {ACTION_LABELS[h.action] || h.action} (rev #{h.revision})
                          </p>
                          <p className="text-zinc-500">{formatShortDateTime(h.createdAt)}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Versi Sebelumnya
                  </p>
                  {versions.length === 0 ? (
                    <p className="text-zinc-500">Belum ada arsip versi sebelumnya.</p>
                  ) : (
                    versions.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-xl border border-white/[0.08] bg-black/60 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-medium text-white">
                            Versi #{v.revision} (encV {v.encV})
                          </p>
                          <p className="text-zinc-500">{formatShortDateTime(v.archivedAt)}</p>
                        </div>
                        {v.encV === 3 && (
                          <button
                            type="button"
                            disabled={restoringId === v.id}
                            onClick={async () => {
                              setRestoringId(v.id);
                              try {
                                await onRestoreVersion(v);
                                onClose();
                              } finally {
                                setRestoringId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1d9bf0]/15 text-[#1d9bf0] hover:bg-[#1d9bf0]/25 font-medium cursor-pointer"
                          >
                            {restoringId === v.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <RotateCcw size={12} />
                            )}
                            <span>Pulihkan</span>
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function KeyringHistoryList({ entries }: { entries: KeyringHistoryEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-xs text-zinc-500 px-5 py-3">Belum ada riwayat perubahan kunci.</p>;
  }
  return (
    <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 max-h-56 overflow-y-auto">
      {entries.map((e) => (
        <div key={e.id} className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <p className="font-medium text-zinc-900 dark:text-white truncate">
              {ACTION_LABELS[e.action] || e.action} · v{e.keyVersion}
            </p>
            {e.note && <p className="text-zinc-500 truncate">{e.note}</p>}
          </div>
          <span className="text-zinc-400 shrink-0">{formatShortDateTime(e.createdAt)}</span>
        </div>
      ))}
    </div>
  );
}
