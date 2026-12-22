import { useCallback, useEffect, useState, type ClipboardEvent, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

interface OtpStatusResponse {
  configured: boolean;
  secretPresentButInvalid: boolean;
  setupLocked: boolean;
  adminPasswordConfigured: boolean;
  hasBackupCodes: boolean;
  remainingBackupCodes: number;
  serverTimeMs: number;
  serverTimeIso: string;
  issuer: string;
  label: string;
  algorithm: string;
  digits: number;
  period: number;
  window: number;
}

interface SetupDataResponse {
  ok: boolean;
  isDraft: boolean;
  secret: string;
  secretFormatted: string;
  otpauthUri: string;
  qrDataUrl: string;
  issuer: string;
  label: string;
  algorithm: string;
  digits: number;
  period: number;
  window: number;
  hasBackupCodes: boolean;
  remainingBackupCodes: number;
  serverTimeMs: number;
  error?: string;
}

interface SetupOtpPageProps {
  onBackHome: () => void;
}

export default function SetupOtpPage({ onBackHome }: SetupOtpPageProps) {
  const [status, setStatus] = useState<OtpStatusResponse | null>(null);
  const [setupData, setSetupData] = useState<SetupDataResponse | null>(null);
  const [setupToken, setSetupToken] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  // Unlock gate state (when TOTP_SECRET is already configured)
  const [authMethod, setAuthMethod] = useState<'password' | 'otp' | 'backup'>('password');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [authCodeInput, setAuthCodeInput] = useState<string>('');
  const [isUnlocking, setIsUnlocking] = useState<boolean>(false);

  // Copy states
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live OTP test state
  const [testCode, setTestCode] = useState<string>('');
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [isTesting, setIsTesting] = useState<boolean>(false);

  // 8 single-use backup codes state
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [isGeneratingBackup, setIsGeneratingBackup] = useState<boolean>(false);
  const [isRotatingDraft, setIsRotatingDraft] = useState<boolean>(false);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey((prev) => (prev === id ? null : prev)), 1800);
    } catch {}
  };

  const fetchSetupData = useCallback(async (bearerToken?: string, rotate = false) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    const resp = await fetch('/api/otp/setup-data', {
      method: 'POST',
      headers,
      body: JSON.stringify({ rotate }),
      cache: 'no-store',
    });
    const json = (await resp.json().catch(() => null)) as SetupDataResponse | null;
    if (!resp.ok || !json?.ok) {
      throw new Error(json?.error || `HTTP ${resp.status}`);
    }
    setSetupData(json);
    return json;
  }, []);

  const loadInitialState = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const resp = await fetch('/api/otp/status', { cache: 'no-store' });
      const st = (await resp.json()) as OtpStatusResponse;
      setStatus(st);
      if (!st.configured) {
        await fetchSetupData(undefined, false);
      } else if (!st.adminPasswordConfigured) {
        setAuthMethod('otp');
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat status OTP dari server.');
    } finally {
      setLoading(false);
    }
  }, [fetchSetupData]);

  useEffect(() => {
    void loadInitialState();
  }, [loadInitialState]);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    setIsUnlocking(true);
    setError('');
    try {
      const payload =
        authMethod === 'password'
          ? { method: 'password', password: passwordInput }
          : {
              method: authMethod,
              code: authCodeInput,
              clientTimeMs: Date.now(),
            };
      const resp = await fetch('/api/otp/setup-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.ok || !json?.token) {
        setError(json?.error || 'Otorisasi gagal.');
        return;
      }
      setSetupToken(json.token);
      setPasswordInput('');
      setAuthCodeInput('');
      await fetchSetupData(json.token, false);
    } catch (err: any) {
      setError(err?.message || 'Gagal membuka halaman setup.');
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleRotateDraft = async () => {
    if (!setupData?.isDraft || isRotatingDraft) return;
    setIsRotatingDraft(true);
    setTestResult(null);
    setTestCode('');
    try {
      await fetchSetupData(setupToken || undefined, true);
    } catch (err: any) {
      setError(err?.message || 'Gagal membuat kunci baru.');
    } finally {
      setIsRotatingDraft(false);
    }
  };

  const handleGenerateBackupCodes = async () => {
    setIsGeneratingBackup(true);
    setError('');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (setupToken) headers.Authorization = `Bearer ${setupToken}`;
      const resp = await fetch('/api/otp/backup-codes', {
        method: 'POST',
        headers,
        cache: 'no-store',
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.ok || !Array.isArray(json?.codes)) {
        setError(json?.error || 'Gagal membuat 8 kode cadangan.');
        return;
      }
      setBackupCodes(json.codes);
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              hasBackupCodes: true,
              remainingBackupCodes: json.remainingCount ?? json.codes.length,
            }
          : prev
      );
    } catch (err: any) {
      setError(err?.message || 'Gagal membuat kode cadangan.');
    } finally {
      setIsGeneratingBackup(false);
    }
  };

  const handleDownloadBackupCodes = () => {
    if (backupCodes.length === 0) return;
    const content = [
      'Secret Lock — Kode Cadangan Sekali Pakai',
      'Simpan di tempat aman. Setiap kode hanya dapat dipakai 1 kali.',
      '',
      ...backupCodes.map((c, i) => `${i + 1}. ${c}`),
      '',
      `Dibuat: ${new Date().toISOString()}`,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'secret-lock-backup-codes.txt';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleTestOtp = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = testCode.replace(/\D/g, '');
    if (cleaned.length !== 6) {
      setTestResult({ ok: false, text: 'Masukkan tepat 6 digit angka.' });
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (setupToken) headers.Authorization = `Bearer ${setupToken}`;
      const resp = await fetch('/api/otp/setup-test', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: cleaned, clientTimeMs: Date.now() }),
        cache: 'no-store',
      });
      const json = await resp.json().catch(() => ({}));
      if (resp.ok && json?.ok) {
        setTestResult({ ok: true, text: json.message || 'Kode OTP valid!' });
      } else {
        setTestResult({ ok: false, text: json?.error || 'kode salah' });
      }
    } catch {
      setTestResult({ ok: false, text: 'Gagal menghubungi server untuk tes OTP.' });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-[#e7e9ea] px-4 py-10 sm:py-14">
      <div className="max-w-xl mx-auto">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs text-[#71767b] hover:text-[#e7e9ea] transition-colors mb-6 cursor-pointer"
        >
          <ArrowLeft size={14} strokeWidth={1.75} />
          <span>Kembali ke Beranda</span>
        </button>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="bg-[#0b0b0c] border border-[#2f3336] rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-start justify-between gap-4 border-b border-[#2f3336] pb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full border border-[#2f3336] flex items-center justify-center shrink-0">
                <ShieldCheck size={18} strokeWidth={1.75} className="text-[#e7e9ea]" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight">Setup OTP Secret Lock</h1>
                <p className="text-xs text-[#71767b]">
                  Satu sumber tetap: <code className="font-mono text-[#a1a7ad]">TOTP_SECRET</code> · SHA1 · 6 digit · 30 dtk
                </p>
              </div>
            </div>
            {status && (
              <span
                className={`text-[11px] font-medium px-2.5 py-1 rounded-full border shrink-0 ${
                  status.configured
                    ? 'border-emerald-800/60 text-emerald-300 bg-emerald-950/30'
                    : 'border-amber-800/60 text-amber-300 bg-amber-950/30'
                }`}
              >
                {status.configured ? 'Aktif' : 'Belum diatur'}
              </span>
            )}
          </div>

          {loading ? (
            <div className="py-12 text-center text-xs text-[#71767b] font-mono tracking-wider uppercase">
              Memeriksa konfigurasi server...
            </div>
          ) : error && !setupData && !status?.configured ? (
            <div className="flex items-start gap-2.5 text-xs text-red-300 bg-red-950/40 border border-red-900/50 p-4 rounded-xl">
              <AlertCircle size={15} strokeWidth={1.75} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : status?.configured && !setupData ? (
            /* Locked state when TOTP_SECRET is already configured */
            <form onSubmit={handleUnlock} className="space-y-4">
              <p className="text-xs text-[#a1a7ad] leading-relaxed">
                <code className="font-mono text-[#e7e9ea]">TOTP_SECRET</code> sudah terdaftar di server.
                Buka kunci dengan <span className="text-[#e7e9ea] font-medium">Password Admin</span>{' '}
                (<code className="font-mono text-[#a1a7ad]">ADMIN_SETUP_PASSWORD</code>), kode OTP aktif, atau kode cadangan.
              </p>

              <div className="flex border-b border-[#2f3336]">
                {(['password', 'otp', 'backup'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setAuthMethod(tab);
                      setError('');
                    }}
                    className={`relative flex-1 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                      authMethod === tab ? 'text-[#e7e9ea]' : 'text-[#71767b] hover:text-[#e7e9ea]'
                    }`}
                  >
                    {tab === 'password' ? 'Password Admin' : tab === 'otp' ? 'Kode OTP' : 'Kode Cadangan'}
                    {authMethod === tab && (
                      <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#e7e9ea]" />
                    )}
                  </button>
                ))}
              </div>

              {authMethod === 'password' ? (
                <div className="space-y-2">
                  <input
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Masukkan ADMIN_SETUP_PASSWORD"
                    autoFocus
                    className="w-full bg-black border border-[#2f3336] focus:border-[#e7e9ea] rounded-xl px-4 py-3 text-sm text-[#e7e9ea] placeholder:text-[#71767b] outline-none transition-colors"
                  />
                  {!status.adminPasswordConfigured && (
                    <p className="text-[11px] text-amber-300">
                      ADMIN_SETUP_PASSWORD belum diatur di panel Secrets. Gunakan tab Kode OTP / Kode Cadangan atau isi ADMIN_SETUP_PASSWORD terlebih dahulu.
                    </p>
                  )}
                </div>
              ) : (
                <input
                  type="text"
                  value={authCodeInput}
                  onChange={(e) =>
                    setAuthCodeInput(
                      authMethod === 'otp'
                        ? e.target.value.replace(/\D/g, '').slice(0, 6)
                        : e.target.value.toUpperCase().slice(0, 12)
                    )
                  }
                  placeholder={authMethod === 'otp' ? '6 digit kode OTP' : 'XXXX-XXXX'}
                  autoFocus
                  className="w-full bg-black border border-[#2f3336] focus:border-[#e7e9ea] rounded-xl px-4 py-3 text-center text-lg font-mono tracking-[0.25em] text-[#e7e9ea] placeholder:text-[#2f3336] outline-none transition-colors"
                />
              )}

              {error && (
                <div className="flex items-start gap-2 text-xs text-red-300 bg-red-950/40 border border-red-900/50 px-3.5 py-2.5 rounded-xl">
                  <AlertCircle size={14} strokeWidth={1.75} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isUnlocking}
                className="w-full bg-[#e7e9ea] text-black hover:bg-white disabled:opacity-40 py-3 rounded-full text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Lock size={14} strokeWidth={2} />
                <span>{isUnlocking ? 'Memeriksa...' : 'Buka QR & Secret'}</span>
              </button>
            </form>
          ) : setupData ? (
            <div className="space-y-6">
              {setupData.isDraft && (
                <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-800/40 text-xs text-amber-200 leading-relaxed space-y-1.5">
                  <div className="font-semibold">TOTP_SECRET belum ada di server ini</div>
                  <p className="text-amber-200/85">
                    Jika sebelumnya kamu sudah mengatur <code className="font-mono text-white">TOTP_SECRET</code> di Google AI Studio,{' '}
                    <strong>jangan scan QR baru ini</strong> — salin nilai <code className="font-mono text-white">TOTP_SECRET</code> yang sama ke{' '}
                    <strong>Vercel → Settings → Environment Variables</strong> lalu <strong>Redeploy</strong> agar Google Authenticator tetap cocok.
                  </p>
                  <p className="text-amber-200/70">
                    QR di bawah hanya dipakai jika kamu memang ingin mendaftar ulang dari awal.
                  </p>
                </div>
              )}

              {/* Step 1: QR Code & Secret Text */}
              <div className="grid sm:grid-cols-[200px_1fr] gap-5 items-center">
                <div className="bg-white p-3 rounded-2xl w-fit mx-auto sm:mx-0">
                  <img
                    src={setupData.qrDataUrl}
                    alt="QR Code Google Authenticator SecretLock"
                    className="w-44 h-44 block"
                  />
                </div>
                <div className="space-y-3 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#71767b]">
                      TOTP_SECRET (Base32)
                    </span>
                    {setupData.isDraft && (
                      <button
                        type="button"
                        onClick={handleRotateDraft}
                        disabled={isRotatingDraft}
                        className="inline-flex items-center gap-1 text-[11px] text-[#71767b] hover:text-[#e7e9ea] transition-colors cursor-pointer"
                      >
                        <RefreshCw size={11} strokeWidth={1.75} className={isRotatingDraft ? 'animate-spin' : ''} />
                        Acak ulang
                      </button>
                    )}
                  </div>
                  <div className="p-3 rounded-xl bg-black border border-[#2f3336] flex items-center justify-between gap-2">
                    <code className="text-xs font-mono font-semibold text-[#e7e9ea] tracking-wider break-all select-all">
                      {setupData.secretFormatted}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText('secret', setupData.secret)}
                      className="w-8 h-8 rounded-full border border-[#2f3336] hover:bg-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="Salin TOTP_SECRET"
                    >
                      {copiedKey === 'secret' ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  </div>
                  <div className="text-[11px] text-[#71767b] space-y-1">
                    <div>Issuer: <span className="text-[#e7e9ea]">{setupData.issuer}</span> · Label: <span className="text-[#e7e9ea]">{setupData.label}</span></div>
                    <div>Algoritma: <span className="text-[#e7e9ea]">{setupData.algorithm}</span> · {setupData.digits} digit · {setupData.period} dtk · toleransi ±{setupData.window} langkah</div>
                  </div>
                  <a
                    href={setupData.otpauthUri}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#e7e9ea] hover:underline underline-offset-2"
                  >
                    <KeyRound size={13} strokeWidth={1.75} />
                    <span>Buka langsung di Google Authenticator</span>
                  </a>
                </div>
              </div>

              {/* Step 2: Live Test */}
              <form onSubmit={handleTestOtp} className="border-t border-[#2f3336] pt-5 space-y-3">
                <div className="text-xs font-semibold text-[#e7e9ea]">Tes Kode dari Google Authenticator</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={testCode}
                    onChange={(e) => {
                      setTestCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (testResult) setTestResult(null);
                    }}
                    onPaste={(e: ClipboardEvent<HTMLInputElement>) => {
                      const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                      if (digits) {
                        e.preventDefault();
                        setTestCode(digits);
                        if (testResult) setTestResult(null);
                      }
                    }}
                    placeholder="000000"
                    className="flex-1 bg-black border border-[#2f3336] focus:border-[#e7e9ea] rounded-xl px-4 py-2.5 text-center font-mono text-base tracking-[0.35em] text-[#e7e9ea] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isTesting || testCode.length !== 6}
                    className="px-5 py-2.5 rounded-full bg-[#e7e9ea] text-black hover:bg-white disabled:opacity-35 text-xs font-bold transition-colors cursor-pointer"
                  >
                    {isTesting ? 'Cek...' : 'Tes Kode'}
                  </button>
                </div>
                {testResult && (
                  <div
                    className={`text-xs px-3.5 py-2.5 rounded-xl border ${
                      testResult.ok
                        ? 'bg-emerald-950/35 border-emerald-800/50 text-emerald-300'
                        : 'bg-red-950/35 border-red-900/50 text-red-300'
                    }`}
                  >
                    {testResult.text}
                  </div>
                )}
              </form>

              {/* Step 3: 8 Single-Use Backup Codes (hashed on server) */}
              <div className="border-t border-[#2f3336] pt-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#e7e9ea]">8 Kode Cadangan Sekali Pakai</div>
                    <div className="text-[11px] text-[#71767b]">
                      Disimpan dalam bentuk hash di server. Tersisa: {status?.remainingBackupCodes ?? 0} kode.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateBackupCodes}
                    disabled={isGeneratingBackup}
                    className="px-4 py-2 rounded-full border border-[#2f3336] hover:bg-white/[0.08] text-xs font-medium text-[#e7e9ea] transition-colors cursor-pointer shrink-0"
                  >
                    {isGeneratingBackup
                      ? 'Membuat...'
                      : backupCodes.length > 0 || status?.hasBackupCodes
                      ? 'Buat Ulang'
                      : 'Buat 8 Kode'}
                  </button>
                </div>

                {backupCodes.length > 0 && (
                  <div className="p-4 rounded-xl bg-black border border-[#2f3336] space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      {backupCodes.map((code) => (
                        <div
                          key={code}
                          className="font-mono text-xs text-center py-2 rounded-lg border border-[#2f3336] text-[#e7e9ea] tracking-widest select-all"
                        >
                          {code}
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => copyText('backup', backupCodes.join('\n'))}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#2f3336] hover:bg-white/[0.08] text-xs cursor-pointer"
                      >
                        {copiedKey === 'backup' ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copiedKey === 'backup' ? 'Tersalin' : 'Salin Semua'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadBackupCodes}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#2f3336] hover:bg-white/[0.08] text-xs cursor-pointer"
                      >
                        <Download size={13} />
                        <span>Unduh .txt</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-amber-300">
                      Simpan sekarang — kode ini hanya ditampilkan sekali dan tidak disimpan dalam teks asli di server.
                    </p>
                  </div>
                )}

                {error && (
                  <div className="flex items-start gap-2 text-xs text-red-300 bg-red-950/40 border border-red-900/50 px-3.5 py-2.5 rounded-xl">
                    <AlertCircle size={14} strokeWidth={1.75} className="shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </motion.div>
      </div>
    </div>
  );
}
