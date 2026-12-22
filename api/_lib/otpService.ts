import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import {
  readJsonFromServerCache,
  syncJsonToServerCache,
  syncJsonToServerCacheWithStatus,
} from './serverCache.js';

export const OTP_ISSUER = 'Portofolio';
export const OTP_LABEL = 'SecretLock';
export const OTP_STEP_SECONDS = 30;
export const OTP_DIGITS = 6;
export const OTP_ALGORITHM = 'sha1' as const;
export const OTP_WINDOW_STEPS = 2; // ±2 steps ≈ ±60s tolerance
export const BACKUP_CODE_COUNT = 8;

const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const OTP_STATE_CACHE_KEY = 'secret-lock-otp-meta.json';
const VAULT_ENC_CACHE_KEY = 'secret-lock-vault-enc.json';
const OTP_TMP_DIR = path.join(os.tmpdir(), 'alfreelnc-otp-state');
const OTP_TMP_FILE = path.join(OTP_TMP_DIR, 'otp-meta.json');
const VAULT_ENC_TMP_FILE = path.join(OTP_TMP_DIR, 'vault-enc.json');
const MAX_VERIFY_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;
const SETUP_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const VAULT_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_VAULT_ENVELOPE_BYTES = 700_000; // safely under Firestore 1 MiB cap

// Fallback random key generated once per cold start only when no env secret is configured
const FALLBACK_RANDOM_SIGNING_KEY = crypto.randomBytes(32).toString('hex');

/**
 * Derives a consistent HMAC signing key across serverless lambda instances when
 * OTP_SESSION_SECRET or TOTP_SECRET / TOTP_SECRET_BASE32 is configured in env.
 * Never logs or exposes the derived key.
 */
function getTokenSigningKey(): string {
  const explicit = stripSurroundingQuotes(process.env.OTP_SESSION_SECRET);
  if (explicit.length >= 16) return explicit;

  const baseSecret = getConfiguredTotpSecret() || '';
  if (baseSecret.length >= 16) {
    return crypto
      .createHmac('sha256', baseSecret)
      .update('alfreelnc:secret-lock-session-signing:v1')
      .digest('hex');
  }

  return FALLBACK_RANDOM_SIGNING_KEY;
}

interface StoredBackupCodeHash {
  id: string;
  hash: string; // `${saltHex}:${scryptHex}`
  used: boolean;
  usedAt?: string;
}

interface StoredOtpMeta {
  version: 1;
  backupCodes: StoredBackupCodeHash[];
  backupCodesUpdatedAt?: string;
  setupCompletedAt?: string;
  draftSecretEnc?: string; // in-process / tmp draft only when TOTP_SECRET is unset
}

interface RateLimitBucket {
  fails: number;
  lockoutUntil: number;
}

const rateLimitMap = new Map<string, RateLimitBucket>();

// Cached in-memory draft Base32 secret ONLY for first-time /setup-otp when TOTP_SECRET env var is unset
let inMemoryDraftSecret: string | null = null;

function stripSurroundingQuotes(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getRawEnvCaseInsensitive(names: string[]): string {
  for (const name of names) {
    const direct = stripSurroundingQuotes(process.env[name]);
    if (direct) return direct;
  }
  const lowerTargets = new Set(names.map((n) => n.toLowerCase()));
  for (const [key, value] of Object.entries(process.env)) {
    // Strictly never read client-exposed prefixes
    if (/^(VITE_|NEXT_PUBLIC_|PUBLIC_)/i.test(key)) continue;
    if (lowerTargets.has(key.toLowerCase())) {
      const cleaned = stripSurroundingQuotes(value);
      if (cleaned) return cleaned;
    }
  }
  return '';
}

function getRawPrimaryTotpEnv(): string {
  return getRawEnvCaseInsensitive(['TOTP_SECRET']);
}

function getRawFallbackTotpEnv(): string {
  return getRawEnvCaseInsensitive(['TOTP_SECRET_BASE32']);
}

export function normalizeBase32Secret(raw?: string | null): string {
  let value = stripSurroundingQuotes(raw);
  if (!value) return '';

  // Handle pasted otpauth://totp/...?secret=XXXX URIs safely
  if (/^otpauth:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      const fromParam = parsed.searchParams.get('secret');
      if (fromParam) value = fromParam;
    } catch {
      const match = value.match(/[?&]secret=([^&\s]+)/i);
      if (match?.[1]) {
        try {
          value = decodeURIComponent(match[1]);
        } catch {
          value = match[1];
        }
      }
    }
  }

  // Handle pasted "TOTP_SECRET=XXXX" or "TOTP_SECRET: XXXX" snippets
  if (/^(?:totp_secret(?:_base32)?|secret)\s*[:=]\s*/i.test(value)) {
    value = value.replace(/^(?:totp_secret(?:_base32)?|secret)\s*[:=]\s*/i, '');
  }

  return stripSurroundingQuotes(value)
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
}

export function isValidBase32Secret(raw?: string | null): boolean {
  const clean = normalizeBase32Secret(raw);
  return clean.length >= 16 && clean.length <= 128;
}

export function sanitizeOtpDigits(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '');
}

export function normalizeBackupCodeInput(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** Single fixed source of truth: process.env.TOTP_SECRET (case-insensitive, never VITE_*), with fallback to TOTP_SECRET_BASE32. */
export function getConfiguredTotpSecret(): string | null {
  const primaryNorm = normalizeBase32Secret(getRawPrimaryTotpEnv());
  if (isValidBase32Secret(primaryNorm)) return primaryNorm;

  const altNorm = normalizeBase32Secret(getRawFallbackTotpEnv());
  if (isValidBase32Secret(altNorm)) return altNorm;

  return null;
}

function isAccidentalSixDigitSecret(): boolean {
  const raw = getRawPrimaryTotpEnv().replace(/\s+/g, '');
  return /^\d{6}$/.test(raw);
}

export function getConfiguredAdminSetupPassword(): string | null {
  const pwd = stripSurroundingQuotes(process.env.ADMIN_SETUP_PASSWORD);
  return pwd.length >= 4 ? pwd : null;
}

export function buildCanonicalOtpAuthUri(secretBase32: string): string {
  const clean = normalizeBase32Secret(secretBase32);
  return `otpauth://totp/${encodeURIComponent(OTP_LABEL)}?secret=${encodeURIComponent(
    clean
  )}&issuer=${encodeURIComponent(OTP_ISSUER)}`;
}

export function formatSecretGroups(secretBase32: string): string {
  return normalizeBase32Secret(secretBase32).replace(/(.{4})(?=.)/g, '$1 ');
}

export async function generateQrCodeDataUrl(otpauthUri: string): Promise<string> {
  return QRCode.toDataURL(otpauthUri, {
    width: 280,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

function hashSecretValue(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(value, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyHashedValue(value: string, storedHash: string): boolean {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  try {
    const derived = crypto.scryptSync(value, salt, 32);
    const expected = Buffer.from(hexKey, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    // Still run a dummy equal-length compare to reduce timing variance
    crypto.timingSafeEqual(bufA, Buffer.alloc(bufA.length));
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateOneBackupCode(): string {
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
  }
  return `${out.slice(0, 4)}-${out.slice(4, 8)}`;
}

// ---------- Persistent Storage for ONLY Hashed Backup Codes (NEVER TOTP_SECRET) ----------

function readTmpOtpMeta(): StoredOtpMeta | null {
  try {
    if (!fs.existsSync(OTP_TMP_FILE)) return null;
    const raw = fs.readFileSync(OTP_TMP_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as StoredOtpMeta;
    if (parsed && Array.isArray(parsed.backupCodes)) return parsed;
  } catch {
    // Ignore read error
  }
  return null;
}

function writeTmpOtpMeta(meta: StoredOtpMeta): void {
  try {
    fs.mkdirSync(OTP_TMP_DIR, { recursive: true });
    const tmpPath = `${OTP_TMP_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(meta, null, 2), 'utf-8');
    fs.renameSync(tmpPath, OTP_TMP_FILE);
  } catch {
    // Ignore /tmp write error
  }
}

function parseEnvBackupCodeHashes(): StoredBackupCodeHash[] {
  const raw = stripSurroundingQuotes(process.env.TOTP_BACKUP_CODES_HASH);
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => /^[0-9a-f]+:[0-9a-f]+$/i.test(entry))
    .map((hash, idx) => ({
      id: `env_bc_${idx}`,
      hash,
      used: false,
    }));
}

async function readOtpMeta(): Promise<StoredOtpMeta> {
  const cached = await readJsonFromServerCache<StoredOtpMeta>(OTP_STATE_CACHE_KEY);
  if (cached?.data && Array.isArray(cached.data.backupCodes)) {
    return cached.data;
  }
  const tmp = readTmpOtpMeta();
  if (tmp) return tmp;

  const envHashes = parseEnvBackupCodeHashes();
  return {
    version: 1,
    backupCodes: envHashes,
  };
}

async function saveOtpMeta(meta: StoredOtpMeta): Promise<void> {
  // Never store TOTP_SECRET or plaintext codes — strictly salted scrypt hashes + timestamps
  const sanitized: StoredOtpMeta = {
    version: 1,
    backupCodes: meta.backupCodes.map((bc) => ({
      id: bc.id,
      hash: bc.hash,
      used: Boolean(bc.used),
      ...(bc.usedAt ? { usedAt: bc.usedAt } : {}),
    })),
    ...(meta.backupCodesUpdatedAt ? { backupCodesUpdatedAt: meta.backupCodesUpdatedAt } : {}),
    ...(meta.setupCompletedAt ? { setupCompletedAt: meta.setupCompletedAt } : {}),
  };
  writeTmpOtpMeta(sanitized);
  const etag = `"otp-${crypto.createHash('sha1').update(JSON.stringify(sanitized)).digest('hex').slice(0, 12)}"`;
  await syncJsonToServerCache(OTP_STATE_CACHE_KEY, sanitized, etag, { awaitFirestore: true });
}

/**
 * Returns a stable candidate Base32 secret ONLY while process.env.TOTP_SECRET is unset,
 * so refreshing /setup-otp does not rotate the QR code before the user saves it to Secrets.
 */
export function getOrCreateSetupDraftSecret(forceRotate = false): string {
  if (!forceRotate && inMemoryDraftSecret && isValidBase32Secret(inMemoryDraftSecret)) {
    return inMemoryDraftSecret;
  }
  const draftPath = path.join(OTP_TMP_DIR, 'setup-draft.json');
  if (!forceRotate) {
    try {
      if (fs.existsSync(draftPath)) {
        const parsed = JSON.parse(fs.readFileSync(draftPath, 'utf-8'));
        const existing = normalizeBase32Secret(parsed?.secret);
        if (isValidBase32Secret(existing)) {
          inMemoryDraftSecret = existing;
          return existing;
        }
      }
    } catch {
      // Fall through to generate once
    }
  }

  const generated = speakeasy.generateSecret({
    length: 20,
    name: OTP_LABEL,
    issuer: OTP_ISSUER,
  });
  const normalized = normalizeBase32Secret(generated.base32);
  inMemoryDraftSecret = normalized;
  try {
    fs.mkdirSync(OTP_TMP_DIR, { recursive: true });
    fs.writeFileSync(
      draftPath,
      JSON.stringify({ secret: normalized, createdAt: new Date().toISOString() }),
      'utf-8'
    );
  } catch {
    // Non-fatal
  }
  console.info('[OTP_SETUP] Draft secret baru dibuat untuk konfigurasi awal (belum aktif sampai TOTP_SECRET disimpan di Secrets).', {
    at: new Date().toISOString(),
    secretLength: normalized.length,
  });
  return normalized;
}

export async function generateAndStoreBackupCodes(): Promise<{
  plainCodes: string[];
  remainingCount: number;
  updatedAt: string;
}> {
  const plainCodes: string[] = [];
  const hashedEntries: StoredBackupCodeHash[] = [];
  const usedSet = new Set<string>();

  while (plainCodes.length < BACKUP_CODE_COUNT) {
    const code = generateOneBackupCode();
    if (usedSet.has(code)) continue;
    usedSet.add(code);
    plainCodes.push(code);
    hashedEntries.push({
      id: `bc_${Date.now()}_${plainCodes.length}`,
      hash: hashSecretValue(normalizeBackupCodeInput(code)),
      used: false,
    });
  }

  const nowIso = new Date().toISOString();
  await saveOtpMeta({
    version: 1,
    backupCodes: hashedEntries,
    backupCodesUpdatedAt: nowIso,
    setupCompletedAt: nowIso,
  });

  console.info('[OTP_BACKUP] 8 kode cadangan sekali pakai berhasil dibuat ulang dan disimpan sebagai hash scrypt.', {
    at: nowIso,
    count: hashedEntries.length,
  });

  return {
    plainCodes,
    remainingCount: hashedEntries.length,
    updatedAt: nowIso,
  };
}

// ---------- Short-lived HMAC Session Tokens (setup + vault access) ----------

function createScopedToken(scope: 'otp-setup' | 'vault-access', ttlMs: number): {
  token: string;
  expiresAt: number;
} {
  const expiresAt = Date.now() + ttlMs;
  const payload = Buffer.from(JSON.stringify({ scope, exp: expiresAt })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTokenSigningKey())
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyScopedToken(
  expectedScope: 'otp-setup' | 'vault-access',
  rawToken?: string | null
): boolean {
  if (!rawToken) return false;
  const token = rawToken.replace(/^Bearer\s+/i, '').trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getTokenSigningKey())
    .update(payload)
    .digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    return (
      parsed?.scope === expectedScope &&
      typeof parsed?.exp === 'number' &&
      Date.now() < parsed.exp
    );
  } catch {
    return false;
  }
}

export function createSetupSessionToken(): { token: string; expiresAt: number } {
  return createScopedToken('otp-setup', SETUP_TOKEN_TTL_MS);
}

export function verifySetupSessionToken(rawToken?: string | null): boolean {
  return verifyScopedToken('otp-setup', rawToken);
}

export function createVaultSessionToken(): { token: string; expiresAt: number } {
  return createScopedToken('vault-access', VAULT_TOKEN_TTL_MS);
}

export function verifyVaultSessionToken(rawToken?: string | null): boolean {
  return verifyScopedToken('vault-access', rawToken);
}

// ---------- Persistent Encrypted Secret Lock Vault (Zero-Knowledge Ciphertext Only) ----------

export interface StoredVaultEnvelope {
  v: 1;
  s: string; // base64 PBKDF2 salt
  iv: string; // base64 AES-GCM IV
  ct: string; // base64 AES-GCM ciphertext
}

export interface StoredEncryptedVaultRecord {
  version: 1;
  envelope: StoredVaultEnvelope;
  updatedAt: string;
  rev: number;
}

const STRICT_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function validateEncryptedEnvelope(input: unknown):
  | { ok: true; envelope: StoredVaultEnvelope }
  | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Format envelope terenkripsi tidak valid.' };
  }
  const obj = input as Record<string, unknown>;
  if (obj.v !== 1) {
    return { ok: false, error: 'Versi enkripsi tidak didukung.' };
  }

  const s = typeof obj.s === 'string' ? obj.s.trim() : '';
  const iv = typeof obj.iv === 'string' ? obj.iv.trim() : '';
  const ct = typeof obj.ct === 'string' ? obj.ct.trim() : '';

  if (!s || !iv || !ct) {
    return { ok: false, error: 'Data terenkripsi tidak lengkap.' };
  }
  if (!STRICT_BASE64_RE.test(s) || !STRICT_BASE64_RE.test(iv) || !STRICT_BASE64_RE.test(ct)) {
    return { ok: false, error: 'Encoding data terenkripsi tidak valid.' };
  }

  const saltLen = Buffer.from(s, 'base64').length;
  const ivLen = Buffer.from(iv, 'base64').length;
  const ctLen = Buffer.from(ct, 'base64').length;

  if (saltLen < 8 || saltLen > 64 || ivLen < 12 || ivLen > 16 || ctLen < 16) {
    return { ok: false, error: 'Parameter kriptografi tidak valid.' };
  }

  // Strictly retain ONLY ciphertext fields — never accept or persist plaintext properties
  return {
    ok: true,
    envelope: { v: 1, s, iv, ct },
  };
}

function readTmpEncryptedVault(): StoredEncryptedVaultRecord | null {
  try {
    if (!fs.existsSync(VAULT_ENC_TMP_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(VAULT_ENC_TMP_FILE, 'utf-8')) as StoredEncryptedVaultRecord;
    if (!parsed || !parsed.envelope) return null;
    const check = validateEncryptedEnvelope(parsed.envelope);
    if (check.ok === false) return null;
    return {
      version: 1,
      envelope: check.envelope,
      updatedAt: String(parsed.updatedAt || new Date().toISOString()),
      rev: typeof parsed.rev === 'number' && Number.isFinite(parsed.rev) ? parsed.rev : 1,
    };
  } catch {
    return null;
  }
}

function writeTmpEncryptedVault(record: StoredEncryptedVaultRecord): void {
  try {
    fs.mkdirSync(OTP_TMP_DIR, { recursive: true });
    const tmpPath = `${VAULT_ENC_TMP_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(record), 'utf-8');
    fs.renameSync(tmpPath, VAULT_ENC_TMP_FILE);
  } catch {
    // Non-fatal /tmp error
  }
}

export async function readEncryptedVaultFromBackend(): Promise<StoredEncryptedVaultRecord | null> {
  const cached = await readJsonFromServerCache<StoredEncryptedVaultRecord>(VAULT_ENC_CACHE_KEY, {
    preferFirestore: true,
  });
  if (cached?.data?.envelope) {
    const check = validateEncryptedEnvelope(cached.data.envelope);
    if (check.ok === true) {
      return {
        version: 1,
        envelope: check.envelope,
        updatedAt: String(cached.data.updatedAt || new Date().toISOString()),
        rev:
          typeof cached.data.rev === 'number' && Number.isFinite(cached.data.rev)
            ? cached.data.rev
            : 1,
      };
    }
  }
  return readTmpEncryptedVault();
}

export async function saveEncryptedVaultToBackend(rawEnvelope: unknown): Promise<
  | { ok: true; updatedAt: string; rev: number; persistedToCloud: boolean }
  | { ok: false; statusCode: number; code: string; error: string }
> {
  const check = validateEncryptedEnvelope(rawEnvelope);
  if (check.ok === false) {
    const fail = check as Extract<typeof check, { ok: false }>;
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_ENVELOPE',
      error: fail.error,
    };
  }

  const prev = await readEncryptedVaultFromBackend();
  const nextRev = (prev?.rev || 0) + 1;
  const updatedAt = new Date().toISOString();
  const record: StoredEncryptedVaultRecord = {
    version: 1,
    envelope: check.envelope,
    updatedAt,
    rev: nextRev,
  };

  const serializedBytes = Buffer.byteLength(JSON.stringify(record), 'utf-8');
  if (serializedBytes > MAX_VAULT_ENVELOPE_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      code: 'VAULT_TOO_LARGE',
      error: 'Ukuran data terenkripsi melebihi batas penyimpanan server (700 KB).',
    };
  }

  writeTmpEncryptedVault(record);
  const etag = `"slv-${crypto.createHash('sha1').update(check.envelope.ct).digest('hex').slice(0, 12)}-${nextRev}"`;
  const syncResult = await syncJsonToServerCacheWithStatus(VAULT_ENC_CACHE_KEY, record, etag, {
    awaitFirestore: true,
  });

  if (syncResult.skippedTooLarge) {
    return {
      ok: false,
      statusCode: 413,
      code: 'VAULT_TOO_LARGE',
      error: 'Ukuran data terenkripsi melebihi batas penyimpanan cloud.',
    };
  }

  console.info('[VAULT_SYNC] Vault terenkripsi diperbarui di backend.', {
    at: updatedAt,
    rev: nextRev,
    sizeBytes: serializedBytes,
    persistedToCloud: syncResult.firestoreSynced,
  });

  return {
    ok: true,
    updatedAt,
    rev: nextRev,
    persistedToCloud: syncResult.firestoreSynced,
  };
}

export function verifyAdminSetupPassword(candidate: string): boolean {
  const configured = getConfiguredAdminSetupPassword();
  if (!configured) return false;
  return timingSafeStringEqual(String(candidate || '').trim(), configured);
}

// ---------- Simple In-Memory Rate Limiter ----------

export function getRateLimitStatus(key: string): { blocked: boolean; retryAfterSec: number } {
  const bucket = rateLimitMap.get(key);
  if (!bucket) return { blocked: false, retryAfterSec: 0 };
  if (Date.now() < bucket.lockoutUntil) {
    return {
      blocked: true,
      retryAfterSec: Math.ceil((bucket.lockoutUntil - Date.now()) / 1000),
    };
  }
  return { blocked: false, retryAfterSec: 0 };
}

function recordFailedAttempt(key: string): { blocked: boolean; retryAfterSec: number; fails: number } {
  const now = Date.now();
  const existing = rateLimitMap.get(key);
  const baseFails = existing && now >= existing.lockoutUntil ? existing.fails : 0;
  const fails = baseFails + 1;
  if (fails >= MAX_VERIFY_ATTEMPTS) {
    const lockoutUntil = now + LOCKOUT_MS;
    rateLimitMap.set(key, { fails: 0, lockoutUntil });
    return { blocked: true, retryAfterSec: Math.ceil(LOCKOUT_MS / 1000), fails };
  }
  rateLimitMap.set(key, { fails, lockoutUntil: 0 });
  return { blocked: false, retryAfterSec: 0, fails };
}

function clearRateLimit(key: string): void {
  rateLimitMap.delete(key);
}

// ---------- Status & Verification ----------

export async function getOtpPublicStatus() {
  const secret = getConfiguredTotpSecret();
  const envRawPresent = Boolean(getRawPrimaryTotpEnv() || getRawFallbackTotpEnv());
  const accidentalSixDigitCode = !secret && isAccidentalSixDigitSecret();
  const adminPasswordConfigured = Boolean(getConfiguredAdminSetupPassword());
  const meta = await readOtpMeta();
  const remainingBackupCodes = meta.backupCodes.filter((c) => !c.used).length;

  return {
    configured: Boolean(secret),
    secretPresentButInvalid: envRawPresent && !secret,
    accidentalSixDigitCode,
    setupLocked: Boolean(secret),
    adminPasswordConfigured,
    hasBackupCodes: meta.backupCodes.length > 0,
    remainingBackupCodes,
    serverTimeMs: Date.now(),
    serverTimeIso: new Date().toISOString(),
    issuer: OTP_ISSUER,
    label: OTP_LABEL,
    algorithm: 'SHA1',
    digits: OTP_DIGITS,
    period: OTP_STEP_SECONDS,
    window: OTP_WINDOW_STEPS,
  };
}

export type VerifyOtpResult =
  | {
      ok: true;
      method: 'totp' | 'backup';
      delta?: number;
      remainingBackupCodes?: number;
      serverTimeMs: number;
    }
  | {
      ok: false;
      statusCode: number;
      code: 'SECRET_NOT_CONFIGURED' | 'INVALID_CODE' | 'CLOCK_SKEW' | 'RATE_LIMITED' | 'BAD_INPUT';
      error: string;
      retryAfterSec?: number;
      clockOffsetSec?: number;
      serverTimeMs: number;
    };

export function verifyTotpAgainstSecret(
  secretBase32: string,
  rawToken: unknown,
  clientTimeMs?: number
): {
  matched: boolean;
  delta?: number;
  wideMatchedDelta?: number;
  cleanedLength: number;
  clockOffsetSec: number | null;
} {
  const cleaned = sanitizeOtpDigits(rawToken);
  const serverNowMs = Date.now();
  const clockOffsetSec =
    typeof clientTimeMs === 'number' && Number.isFinite(clientTimeMs)
      ? Math.round((serverNowMs - clientTimeMs) / 1000)
      : null;

  if (cleaned.length !== OTP_DIGITS) {
    return { matched: false, cleanedLength: cleaned.length, clockOffsetSec };
  }

  const normalizedSecret = normalizeBase32Secret(secretBase32);
  const deltaObj = speakeasy.totp.verifyDelta({
    secret: normalizedSecret,
    encoding: 'base32',
    token: cleaned,
    algorithm: OTP_ALGORITHM,
    digits: OTP_DIGITS,
    step: OTP_STEP_SECONDS,
    window: OTP_WINDOW_STEPS,
  });

  if (deltaObj && typeof deltaObj.delta === 'number') {
    return {
      matched: true,
      delta: deltaObj.delta,
      cleanedLength: cleaned.length,
      clockOffsetSec,
    };
  }

  // Diagnostic-only wider window (±10 steps ≈ ±5 minutes) to detect clock skew WITHOUT accepting the code
  const wideDeltaObj = speakeasy.totp.verifyDelta({
    secret: normalizedSecret,
    encoding: 'base32',
    token: cleaned,
    algorithm: OTP_ALGORITHM,
    digits: OTP_DIGITS,
    step: OTP_STEP_SECONDS,
    window: 10,
  });

  return {
    matched: false,
    wideMatchedDelta: wideDeltaObj?.delta,
    cleanedLength: cleaned.length,
    clockOffsetSec,
  };
}

export async function verifyOtpOrBackupCode(params: {
  rawCode: unknown;
  mode?: 'totp' | 'backup';
  clientTimeMs?: number;
  rateLimitKey: string;
}): Promise<VerifyOtpResult> {
  const serverTimeMs = Date.now();
  const limit = getRateLimitStatus(params.rateLimitKey);
  if (limit.blocked) {
    console.warn('[OTP_VERIFY] Dibatasi sementara karena terlalu banyak percobaan gagal.', {
      at: new Date(serverTimeMs).toISOString(),
      retryAfterSec: limit.retryAfterSec,
    });
    return {
      ok: false,
      statusCode: 429,
      code: 'RATE_LIMITED',
      error: `Terlalu banyak percobaan gagal. Tunggu ${limit.retryAfterSec} detik lalu coba lagi.`,
      retryAfterSec: limit.retryAfterSec,
      serverTimeMs,
    };
  }

  // 1. Single-use Backup Code verification
  if (params.mode === 'backup') {
    const cleanBackup = normalizeBackupCodeInput(params.rawCode);
    if (cleanBackup.length < 6) {
      return {
        ok: false,
        statusCode: 400,
        code: 'BAD_INPUT',
        error: 'Masukkan kode cadangan 8 karakter dengan benar.',
        serverTimeMs,
      };
    }

    const meta = await readOtpMeta();
    const matchedIdx = meta.backupCodes.findIndex(
      (entry) => !entry.used && verifyHashedValue(cleanBackup, entry.hash)
    );

    if (matchedIdx === -1) {
      const failState = recordFailedAttempt(params.rateLimitKey);
      console.warn('[OTP_VERIFY] Verifikasi kode cadangan gagal.', {
        at: new Date(serverTimeMs).toISOString(),
        mode: 'backup',
        inputLength: cleanBackup.length,
        remainingAvailable: meta.backupCodes.filter((c) => !c.used).length,
        fails: failState.fails,
      });
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_CODE',
        error: failState.blocked
          ? `Kode cadangan salah. Terlalu banyak percobaan, tunggu ${failState.retryAfterSec} detik.`
          : 'kode salah (kode cadangan tidak valid atau sudah pernah digunakan)',
        retryAfterSec: failState.retryAfterSec || undefined,
        serverTimeMs,
      };
    }

    // Consume backup code atomically (single-use)
    meta.backupCodes[matchedIdx] = {
      ...meta.backupCodes[matchedIdx],
      used: true,
      usedAt: new Date(serverTimeMs).toISOString(),
    };
    await saveOtpMeta(meta);
    clearRateLimit(params.rateLimitKey);

    const remainingBackupCodes = meta.backupCodes.filter((c) => !c.used).length;
    console.info('[OTP_VERIFY] Login berhasil menggunakan kode cadangan sekali pakai.', {
      at: new Date(serverTimeMs).toISOString(),
      mode: 'backup',
      remainingBackupCodes,
    });
    return {
      ok: true,
      method: 'backup',
      remainingBackupCodes,
      serverTimeMs,
    };
  }

  // 2. Standard 6-digit TOTP verification strictly against process.env.TOTP_SECRET (or TOTP_SECRET_BASE32)
  const configuredSecret = getConfiguredTotpSecret();
  if (!configuredSecret) {
    const rawPresent = Boolean(getRawPrimaryTotpEnv() || getRawFallbackTotpEnv());
    const accidentalDigits = isAccidentalSixDigitSecret();
    console.warn('[OTP_VERIFY] Gagal karena TOTP_SECRET belum diatur atau tidak valid base32.', {
      at: new Date(serverTimeMs).toISOString(),
      envVarPresent: rawPresent,
      accidentalSixDigitCode: accidentalDigits,
    });
    return {
      ok: false,
      statusCode: 503,
      code: 'SECRET_NOT_CONFIGURED',
      error: accidentalDigits
        ? 'secret belum diatur dengan benar: TOTP_SECRET berisi kode 6 digit, bukan kunci Base32 (32 karakter)'
        : rawPresent
        ? 'secret belum diatur dengan format base32 yang valid (minimal 16 karakter A-Z dan 2-7)'
        : 'secret belum diatur',
      serverTimeMs,
    };
  }

  const check = verifyTotpAgainstSecret(configuredSecret, params.rawCode, params.clientTimeMs);

  // Never log the secret or the correct OTP code!
  console.info('[OTP_VERIFY] Percobaan verifikasi TOTP.', {
    at: new Date(serverTimeMs).toISOString(),
    serverEpochSec: Math.floor(serverTimeMs / 1000),
    inputDigitsLength: check.cleanedLength,
    clockOffsetSec: check.clockOffsetSec,
    matched: check.matched,
    delta: check.matched ? check.delta : null,
    wideDeltaDetected: !check.matched && typeof check.wideMatchedDelta === 'number',
    secretConfigured: true,
    windowSteps: OTP_WINDOW_STEPS,
  });

  if (check.cleanedLength !== OTP_DIGITS) {
    return {
      ok: false,
      statusCode: 400,
      code: 'BAD_INPUT',
      error: 'Masukkan tepat 6 digit angka kode OTP.',
      serverTimeMs,
    };
  }

  if (check.matched) {
    clearRateLimit(params.rateLimitKey);
    return {
      ok: true,
      method: 'totp',
      delta: check.delta,
      serverTimeMs,
    };
  }

  const failState = recordFailedAttempt(params.rateLimitKey);
  const hasClockSkew =
    typeof check.wideMatchedDelta === 'number' ||
    (check.clockOffsetSec !== null && Math.abs(check.clockOffsetSec) > 60);

  if (hasClockSkew) {
    return {
      ok: false,
      statusCode: 401,
      code: 'CLOCK_SKEW',
      error: 'waktu server tidak sinkron',
      clockOffsetSec: check.clockOffsetSec ?? undefined,
      retryAfterSec: failState.retryAfterSec || undefined,
      serverTimeMs,
    };
  }

  return {
    ok: false,
    statusCode: 401,
    code: 'INVALID_CODE',
    error: failState.blocked
      ? `kode salah (terlalu banyak percobaan, tunggu ${failState.retryAfterSec} detik)`
      : 'kode salah',
    retryAfterSec: failState.retryAfterSec || undefined,
    serverTimeMs,
  };
}
