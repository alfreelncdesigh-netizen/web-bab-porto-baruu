import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, ArrowLeft, Check, Copy, Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from 'lucide-react';

interface SetupPasswordHashPageProps {
  onBackHome: () => void;
}

interface HashSetupStatus {
  adminUsernameSet: boolean;
  hashConfigured: boolean;
  hashFormatValid: boolean;
  canGenerateWithoutOtp: boolean;
  otpConfigured: boolean;
  keyLengthBytes: number;
}

export default function SetupPasswordHashPage({ onBackHome }: SetupPasswordHashPageProps) {
  const [status, setStatus] = useState<HashSetupStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [generatedHash, setGeneratedHash] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    document.head.appendChild(meta);

    let active = true;
    (async () => {
      try {
        const resp = await fetch('/api/secret-lock/setup-hash-status', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        const data = await resp.json().catch(() => null);
        if (active && resp.ok && data?.ok) {
          setStatus(data as HashSetupStatus);
        }
      } catch {
        // Keep form interactive so user can see network feedback on submit
      } finally {
        if (active) setLoadingStatus(false);
      }
    })();

    return () => {
      active = false;
      meta.remove();
    };
  }, []);

  const requiresOtp = Boolean(status && !status.canGenerateWithoutOtp);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setGeneratedHash('');
    setCopied(false);

    const cleanPassword = password.trim();
    const cleanConfirm = confirmPassword.trim();
    if (cleanPassword.length < 8) {
      setError('Password minimal 8 karakter.');
      return;
    }
    if (cleanPassword !== cleanConfirm) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }
    if (requiresOtp && otpCode.replace(/\D/g, '').length !== 6) {
      setError('Masukkan 6 digit kode OTP Google Authenticator.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch('/api/secret-lock/setup-hash', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'SecretLock',
        },
        body: JSON.stringify({
          password: cleanPassword,
          confirmPassword: cleanConfirm,
          ...(requiresOtp ? { otpCode: otpCode.replace(/\D/g, '') } : {}),
        }),
        cache: 'no-store',
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok || typeof data.hash !== 'string') {
        setError(data?.error || 'Gagal membuat hash password.');
        return;
      }
      setGeneratedHash(data.hash);
      setPassword('');
      setConfirmPassword('');
      setOtpCode('');
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedHash) return;
    try {
      await navigator.clipboard.writeText(generatedHash);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div className="min-h-screen bg-black text-[#e7e9ea] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md bg-[#0b0b0c] border border-[#2f3336] rounded-2xl p-6 sm:p-7 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full border border-[#2f3336] flex items-center justify-center shrink-0">
              <KeyRound size={17} strokeWidth={1.75} className="text-[#e7e9ea]" />
            </div>
            <div>
              <h1 className="text-[16px] font-bold tracking-tight text-[#e7e9ea]">
                Buat Hash Password Admin
              </h1>
              <p className="text-xs text-[#71767b]">
                Dihitung langsung di server (scrypt 64 byte), tidak disimpan atau dicatat.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#71767b] hover:text-[#e7e9ea] hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            aria-label="Kembali"
          >
            <ArrowLeft size={16} strokeWidth={1.75} />
          </button>
        </div>

        {loadingStatus ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#71767b]">
            <Loader2 size={14} className="animate-spin" />
            <span>Memeriksa status konfigurasi...</span>
          </div>
        ) : (
          <>
            {status && (
              <div className="rounded-xl border border-[#2f3336] bg-black px-3.5 py-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#71767b]">ADMIN_USERNAME</span>
                  <span className={status.adminUsernameSet ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                    {status.adminUsernameSet ? 'Terbaca' : 'Belum diatur'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#71767b]">ADMIN_PASSWORD_HASH</span>
                  <span
                    className={
                      !status.hashConfigured
                        ? 'text-amber-300 font-semibold'
                        : status.hashFormatValid
                        ? 'text-emerald-400 font-semibold'
                        : 'text-red-400 font-semibold'
                    }
                  >
                    {!status.hashConfigured
                      ? 'Belum diatur'
                      : status.hashFormatValid
                      ? 'Format valid (64 byte)'
                      : 'Format salah'}
                  </span>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
              {requiresOtp && (
                <div>
                  <label className="block text-[11px] font-medium text-[#71767b] mb-1.5">
                    Kode OTP Google Authenticator (verifikasi karena hash valid sudah terpasang)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full bg-black border border-[#2f3336] focus:border-[#e7e9ea] rounded-xl px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.35em] text-[#e7e9ea] placeholder:text-[#2f3336] outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-[#71767b] mb-1.5">
                  Password Baru
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Ketik password (min. 8 karakter)"
                    className="w-full bg-black border border-[#2f3336] focus:border-[#e7e9ea] rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-[#e7e9ea] placeholder:text-[#444] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#71767b] hover:text-[#e7e9ea] p-1 cursor-pointer"
                    aria-label={showPassword ? 'Sembunyikan' : 'Tampilkan'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#71767b] mb-1.5">
                  Konfirmasi Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Ketik ulang password"
                  className="w-full bg-black border border-[#2f3336] focus:border-[#e7e9ea] rounded-xl px-3.5 py-2.5 text-sm text-[#e7e9ea] placeholder:text-[#444] outline-none"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 text-xs text-red-300 bg-red-950/40 border border-red-900/50 px-3.5 py-2.5 rounded-xl">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-10 rounded-full bg-[#e7e9ea] text-black hover:bg-white disabled:opacity-40 text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                <span>{isSubmitting ? 'Membuat Hash...' : 'Buat Hash scrypt'}</span>
              </button>
            </form>

            {generatedHash && (
              <div className="rounded-xl border border-emerald-800/60 bg-emerald-950/25 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <ShieldCheck size={15} />
                  <span>Hash siap ditempel ke ADMIN_PASSWORD_HASH</span>
                </div>
                <div className="bg-black border border-[#2f3336] rounded-lg p-3 font-mono text-[11px] leading-relaxed text-[#e7e9ea] break-all select-all">
                  {generatedHash}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="w-full h-9 rounded-full border border-[#2f3336] hover:bg-white/10 text-[#e7e9ea] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Tersalin!' : 'Salin Hash'}</span>
                </button>
                <p className="text-[11px] text-[#a1a7ad] leading-relaxed">
                  Tempel nilai di atas persis tanpa tanda kutip ke Secret{' '}
                  <code className="font-mono text-[#e7e9ea]">ADMIN_PASSWORD_HASH</code>, lalu restart server agar perubahan aktif.
                </p>
              </div>
            )}
          </>
        )}
      </motion.div>
    </div>
  );
}
