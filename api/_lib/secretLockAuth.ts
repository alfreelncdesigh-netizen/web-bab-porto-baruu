import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import {
  getConfiguredTotpSecret,
  normalizeBackupCodeInput,
  verifyTotpAgainstSecret,
} from './otpService.js';
import type {
  BackupCodeHashEntry,
  StoredBackupCodesDoc,
} from './firebaseAdmin.js';

export type SecretLockSessionStage = 'none' | 'stage1' | 'full';

export const SECRET_LOCK_COOKIE_NAME = '__sl_session';
export const SESSION_IDLE_TTL_MS = 30 * 60 * 1000; // 30 minutes sliding inactivity timeout
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes lockout after 5 wrong attempts
export const BACKUP_CODES_TOTAL = 8;

const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface StoredSession {
  tokenHash: string;
  stage: 'stage1' | 'full';
  username: string;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

interface LockoutBucket {
  fails: number;
  lockoutUntil: number;
}

const sessionStore = new Map<string, StoredSession>();
const attemptStore = new Map<string, LockoutBucket>();

// Periodically purge expired sessions and stale lockout buckets
setInterval(() => {
  const now = Date.now();
  for (const [key, sess] of sessionStore.entries()) {
    if (now >= sess.expiresAt) {
      sessionStore.delete(key);
    }
  }
  for (const [key, bucket] of attemptStore.entries()) {
    if (bucket.lockoutUntil > 0 && now >= bucket.lockoutUntil) {
      attemptStore.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

function stripQuotes(raw?: string | null): string {
  const s = String(raw || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

export function getConfiguredAdminUsername(): string | null {
  const v = stripQuotes(process.env.ADMIN_USERNAME);
  return v ? v : null;
}

export function getConfiguredAdminPasswordHash(): string | null {
  const v = stripQuotes(process.env.ADMIN_PASSWORD_HASH);
  return v ? v : null;
}

export function getConfiguredVaultPath(): string | null {
  const raw = stripQuotes(process.env.VAULT_PATH);
  if (!raw) return null;
  let cleaned = raw.split('?')[0].split('#')[0].trim();
  if (!cleaned.startsWith('/')) cleaned = `/${cleaned}`;
  cleaned = cleaned.replace(/\/+$/, '');
  if (!cleaned || cleaned === '/') return null;
  // Block accidental collision with public routes
  const lower = cleaned.toLowerCase();
  if (
    lower.startsWith('/api') ||
    lower.startsWith('/uploads') ||
    lower.startsWith('/assets') ||
    lower.startsWith('/images') ||
    lower === '/privacy-policy' ||
    lower === '/setup-otp' ||
    lower === '/video' ||
    lower === '/videos'
  ) {
    return null;
  }
  return cleaned;
}

export function isSecretLockConfigured(): {
  adminUsername: boolean;
  adminPasswordHash: boolean;
  vaultPath: boolean;
  totpSecret: boolean;
} {
  return {
    adminUsername: Boolean(getConfiguredAdminUsername()),
    adminPasswordHash: Boolean(getConfiguredAdminPasswordHash()),
    vaultPath: Boolean(getConfiguredVaultPath()),
    totpSecret: Boolean(getConfiguredTotpSecret()),
  };
}

export function isVaultRequestPath(reqPathname: string): boolean {
  const vaultPath = getConfiguredVaultPath();
  if (!vaultPath) return false;
  const cleanReq = reqPathname.split('?')[0].replace(/\/+$/, '') || '/';
  return cleanReq === vaultPath || cleanReq.startsWith(`${vaultPath}/`);
}

export function applySecretLockSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

export const SCRYPT_KEY_LENGTH = 64;

export function hashScryptValue(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `${salt}:${derived}`;
}

export function normalizeStoredHash(raw?: string | null): string {
  let cleaned = stripQuotes(raw);
  if (/^admin_password_hash\s*=/i.test(cleaned)) {
    cleaned = stripQuotes(cleaned.replace(/^admin_password_hash\s*=/i, ''));
  }
  return cleaned.startsWith('scrypt:') ? cleaned.slice('scrypt:'.length).trim() : cleaned;
}

export type HashFormatIssue =
  | 'ok'
  | 'empty'
  | 'missing_colon'
  | 'too_many_colons'
  | 'empty_salt_or_hash'
  | 'odd_hex_length'
  | 'non_hex_chars'
  | 'wrong_byte_length';

export function isValidScryptHashFormat(raw?: string | null): {
  valid: boolean;
  saltLength: number;
  hashLength: number;
  hashByteLength: number;
  partsCount: number;
  hasInternalWhitespace: boolean;
  issue: HashFormatIssue;
} {
  const normalized = normalizeStoredHash(raw);
  if (!normalized) {
    return {
      valid: false,
      saltLength: 0,
      hashLength: 0,
      hashByteLength: 0,
      partsCount: 0,
      hasInternalWhitespace: false,
      issue: 'empty',
    };
  }
  const hasInternalWhitespace = /\s/.test(normalized);
  const parts = normalized.split(':');
  if (parts.length < 2) {
    return {
      valid: false,
      saltLength: 0,
      hashLength: normalized.length,
      hashByteLength: 0,
      partsCount: parts.length,
      hasInternalWhitespace,
      issue: 'missing_colon',
    };
  }
  if (parts.length > 2) {
    return {
      valid: false,
      saltLength: parts[0].trim().length,
      hashLength: parts.slice(1).join(':').trim().length,
      hashByteLength: 0,
      partsCount: parts.length,
      hasInternalWhitespace,
      issue: 'too_many_colons',
    };
  }
  const [salt, expectedHex] = [parts[0].trim(), parts[1].trim()];
  if (!salt || !expectedHex) {
    return {
      valid: false,
      saltLength: salt.length,
      hashLength: expectedHex.length,
      hashByteLength: 0,
      partsCount: 2,
      hasInternalWhitespace,
      issue: 'empty_salt_or_hash',
    };
  }
  if (!/^[0-9a-f]+$/i.test(expectedHex)) {
    return {
      valid: false,
      saltLength: salt.length,
      hashLength: expectedHex.length,
      hashByteLength: 0,
      partsCount: 2,
      hasInternalWhitespace,
      issue: 'non_hex_chars',
    };
  }
  if (expectedHex.length % 2 !== 0) {
    return {
      valid: false,
      saltLength: salt.length,
      hashLength: expectedHex.length,
      hashByteLength: 0,
      partsCount: 2,
      hasInternalWhitespace,
      issue: 'odd_hex_length',
    };
  }
  const hashByteLength = expectedHex.length / 2;
  return {
    valid: hashByteLength === SCRYPT_KEY_LENGTH,
    saltLength: salt.length,
    hashLength: expectedHex.length,
    hashByteLength,
    partsCount: 2,
    hasInternalWhitespace,
    issue: hashByteLength === SCRYPT_KEY_LENGTH ? 'ok' : 'wrong_byte_length',
  };
}

export function inspectAdminSecretConfig(): {
  hasUsername: boolean;
  hasPasswordHash: boolean;
  hashFormatValid: boolean;
  hashByteLength: number;
  saltLength: number;
  hashLength: number;
  partsCount: number;
  hasInternalWhitespace: boolean;
  hashFormatIssue: HashFormatIssue;
  reason: 'ok' | 'variabel belum diatur' | 'format hash salah';
} {
  const envUser = getConfiguredAdminUsername();
  const envHash = getConfiguredAdminPasswordHash();
  const hasUsername = Boolean(envUser && envUser.trim().length > 0);
  const hasPasswordHash = Boolean(envHash && envHash.trim().length > 0);

  if (!hasUsername || !hasPasswordHash) {
    return {
      hasUsername,
      hasPasswordHash,
      hashFormatValid: false,
      hashByteLength: 0,
      saltLength: 0,
      hashLength: 0,
      partsCount: 0,
      hasInternalWhitespace: false,
      hashFormatIssue: 'empty',
      reason: 'variabel belum diatur',
    };
  }

  const format = isValidScryptHashFormat(envHash);
  if (!format.valid) {
    return {
      hasUsername,
      hasPasswordHash,
      hashFormatValid: false,
      hashByteLength: format.hashByteLength,
      saltLength: format.saltLength,
      hashLength: format.hashLength,
      partsCount: format.partsCount,
      hasInternalWhitespace: format.hasInternalWhitespace,
      hashFormatIssue: format.issue,
      reason: 'format hash salah',
    };
  }

  return {
    hasUsername,
    hasPasswordHash,
    hashFormatValid: true,
    hashByteLength: format.hashByteLength,
    saltLength: format.saltLength,
    hashLength: format.hashLength,
    partsCount: format.partsCount,
    hasInternalWhitespace: format.hasInternalWhitespace,
    hashFormatIssue: 'ok',
    reason: 'ok',
  };
}

export function logAdminSecretStatus(context = 'STARTUP'): void {
  const info = inspectAdminSecretConfig();
  console.info(`[SECRET_LOCK:${context}] Status kredensial env:`, {
    adminUsernameSet: info.hasUsername,
    adminPasswordHashSet: info.hasPasswordHash,
    hashFormatValid: info.hashFormatValid,
    expectedFormat: 'salt:hex (64 byte / 128 hex chars)',
    detectedHashBytes: info.hashByteLength,
    ...(info.reason !== 'ok' ? { reason: info.reason } : {}),
  });
}

export function verifyScryptHash(plain: string, storedHash: string, expectedBytes?: number): boolean {
  const normalized = normalizeStoredHash(storedHash);
  const parts = normalized.split(':');
  if (parts.length !== 2) return false;
  const salt = parts[0].trim();
  const expectedHex = parts[1].trim();
  if (!salt || !expectedHex || expectedHex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(expectedHex)) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (expectedBytes !== undefined && expectedBuf.length !== expectedBytes) return false;
    if (expectedBuf.length < 16) return false;
    const derived = crypto.scryptSync(plain, salt, expectedBuf.length);
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, Buffer.alloc(bufA.length));
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : String(fwd || req.socket?.remoteAddress || 'local');
  return raw.split(',')[0].trim().slice(0, 64) || 'local';
}

export function checkLockout(key: string): { blocked: boolean; retryAfterSec: number; fails: number } {
  const now = Date.now();
  const bucket = attemptStore.get(key);
  if (!bucket) return { blocked: false, retryAfterSec: 0, fails: 0 };
  if (bucket.lockoutUntil > now) {
    return {
      blocked: true,
      retryAfterSec: Math.ceil((bucket.lockoutUntil - now) / 1000),
      fails: MAX_FAILED_ATTEMPTS,
    };
  }
  if (bucket.lockoutUntil > 0 && now >= bucket.lockoutUntil) {
    attemptStore.delete(key);
    return { blocked: false, retryAfterSec: 0, fails: 0 };
  }
  return { blocked: false, retryAfterSec: 0, fails: bucket.fails };
}

export function recordFailedAttempt(key: string): {
  blocked: boolean;
  retryAfterSec: number;
  fails: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  const existing = attemptStore.get(key);
  const currentFails = existing && existing.lockoutUntil <= now ? existing.fails : 0;
  const fails = currentFails + 1;

  if (fails >= MAX_FAILED_ATTEMPTS) {
    const lockoutUntil = now + LOCKOUT_DURATION_MS;
    attemptStore.set(key, { fails: MAX_FAILED_ATTEMPTS, lockoutUntil });
    return {
      blocked: true,
      retryAfterSec: Math.ceil(LOCKOUT_DURATION_MS / 1000),
      fails,
      remainingAttempts: 0,
    };
  }

  attemptStore.set(key, { fails, lockoutUntil: 0 });
  return {
    blocked: false,
    retryAfterSec: 0,
    fails,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - fails),
  };
}

export function clearFailedAttempts(key: string): void {
  attemptStore.delete(key);
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function setSessionCookie(res: ServerResponse, rawToken: string): void {
  const maxAgeSec = Math.floor(SESSION_IDLE_TTL_MS / 1000);
  const cookie = `${SECRET_LOCK_COOKIE_NAME}=${encodeURIComponent(
    rawToken
  )}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`;
  res.setHeader('Set-Cookie', cookie);
}

export function clearSessionCookie(res: ServerResponse): void {
  const cookie = `${SECRET_LOCK_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  res.setHeader('Set-Cookie', cookie);
}

export function createSecretLockSession(
  res: ServerResponse,
  username: string,
  stage: 'stage1' | 'full'
): { expiresAt: number; stage: 'stage1' | 'full' } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const expiresAt = now + SESSION_IDLE_TTL_MS;

  sessionStore.set(tokenHash, {
    tokenHash,
    stage,
    username,
    createdAt: now,
    lastActivityAt: now,
    expiresAt,
  });

  setSessionCookie(res, rawToken);
  return { expiresAt, stage };
}

export function upgradeSessionToFull(
  req: IncomingMessage,
  res: ServerResponse
): { ok: true; expiresAt: number } | { ok: false } {
  const existing = getValidSecretLockSession(req, res, { allowTouch: false });
  if (!existing) return { ok: false };

  // Rotate session ID on privilege elevation (stage1 -> full)
  sessionStore.delete(existing.session.tokenHash);
  const created = createSecretLockSession(res, existing.session.username, 'full');
  return { ok: true, expiresAt: created.expiresAt };
}

export function getValidSecretLockSession(
  req: IncomingMessage,
  res?: ServerResponse,
  options?: { allowTouch?: boolean }
): { rawToken: string; session: StoredSession } | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = cookies[SECRET_LOCK_COOKIE_NAME];
  if (!rawToken || rawToken.length < 20) return null;

  const tokenHash = hashSessionToken(rawToken);
  const sess = sessionStore.get(tokenHash);
  if (!sess) return null;

  const now = Date.now();
  if (now >= sess.expiresAt || now - sess.lastActivityAt >= SESSION_IDLE_TTL_MS) {
    sessionStore.delete(tokenHash);
    if (res) clearSessionCookie(res);
    return null;
  }

  // Sliding 30-minute idle expiration refresh
  if (options?.allowTouch !== false) {
    sess.lastActivityAt = now;
    sess.expiresAt = now + SESSION_IDLE_TTL_MS;
    if (res) {
      setSessionCookie(res, rawToken);
    }
  }

  return { rawToken, session: sess };
}

export function destroySecretLockSession(req: IncomingMessage, res: ServerResponse): void {
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = cookies[SECRET_LOCK_COOKIE_NAME];
  if (rawToken) {
    sessionStore.delete(hashSessionToken(rawToken));
  }
  clearSessionCookie(res);
}

/** Verify Origin matches Host/X-Forwarded-Host or custom header is present on state-changing requests. */
export function verifySameOriginMutation(req: IncomingMessage): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const origin = req.headers.origin;
  const candidateHosts = new Set<string>();
  for (const rawHeader of [req.headers['x-forwarded-host'], req.headers.host]) {
    if (!rawHeader) continue;
    const rawStr = Array.isArray(rawHeader) ? rawHeader.join(',') : String(rawHeader);
    for (const part of rawStr.split(',')) {
      const cleaned = part.trim().toLowerCase();
      if (cleaned) candidateHosts.add(cleaned);
    }
  }

  if (origin && typeof origin === 'string') {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (candidateHosts.has(originHost)) return true;
      return false;
    } catch {
      return false;
    }
  }

  const xrw = String(req.headers['x-requested-with'] || '').trim();
  return xrw === 'SecretLock';
}

export function verifyAdminCredentials(rawUsername: string, rawPassword: string): {
  configured: boolean;
  valid: boolean;
  reason: 'ok' | 'variabel belum diatur' | 'format hash salah' | 'username/password tidak cocok';
  canonicalUsername?: string;
} {
  const config = inspectAdminSecretConfig();
  if (config.reason === 'variabel belum diatur') {
    console.warn('[SECRET_LOCK:LOGIN] Gagal: variabel belum diatur', {
      adminUsernameSet: config.hasUsername,
      adminPasswordHashSet: config.hasPasswordHash,
    });
    return { configured: false, valid: false, reason: 'variabel belum diatur' };
  }

  if (config.reason === 'format hash salah') {
    console.warn('[SECRET_LOCK:LOGIN] Gagal: format hash salah', {
      adminUsernameSet: config.hasUsername,
      adminPasswordHashSet: config.hasPasswordHash,
      hashFormatValid: false,
      detectedHashBytes: config.hashByteLength,
      expectedHashBytes: SCRYPT_KEY_LENGTH,
    });
    return { configured: false, valid: false, reason: 'format hash salah' };
  }

  const envUser = (getConfiguredAdminUsername() || '').trim();
  const envHash = (getConfiguredAdminPasswordHash() || '').trim();
  const inputUser = String(rawUsername ?? '').trim();
  const inputPass = String(rawPassword ?? '').trim();

  if (!inputUser || !inputPass) {
    console.warn('[SECRET_LOCK:LOGIN] Gagal: username/password tidak cocok', {
      adminUsernameSet: true,
      adminPasswordHashSet: true,
      hashFormatValid: true,
      emptyInput: true,
    });
    return { configured: true, valid: false, reason: 'username/password tidak cocok' };
  }

  const userOk = timingSafeStringEqual(inputUser.toLowerCase(), envUser.toLowerCase());
  const passOk = verifyScryptHash(inputPass, envHash, SCRYPT_KEY_LENGTH);
  const valid = userOk && passOk;

  if (!valid) {
    console.warn('[SECRET_LOCK:LOGIN] Gagal: username/password tidak cocok', {
      adminUsernameSet: true,
      adminPasswordHashSet: true,
      hashFormatValid: true,
      userMatched: userOk,
      passwordMatched: passOk,
    });
    return { configured: true, valid: false, reason: 'username/password tidak cocok' };
  }

  console.info('[SECRET_LOCK:LOGIN] Verifikasi kredensial berhasil.', {
    adminUsernameSet: true,
    adminPasswordHashSet: true,
    hashFormatValid: true,
  });

  return {
    configured: true,
    valid: true,
    reason: 'ok',
    canonicalUsername: envUser,
  };
}

// ---------- Single-use Hashed Backup Codes (8 codes, scrypt) ----------

function generateOneBackupCode(): string {
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
  }
  return `${out.slice(0, 4)}-${out.slice(4, 8)}`;
}

function parseEnvBackupCodeHashes(): BackupCodeHashEntry[] {
  const raw = stripQuotes(process.env.TOTP_BACKUP_CODES_HASH);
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

// In-memory backup code cache (client persists canonical copy to Firestore via Web SDK)
let memoryBackupCodes: BackupCodeHashEntry[] | null = null;

function sanitizeBackupCodesDoc(raw: unknown): BackupCodeHashEntry[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const arr = (raw as any).codes;
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const clean: BackupCodeHashEntry[] = [];
  for (let i = 0; i < Math.min(arr.length, 32); i++) {
    const c = arr[i];
    if (!c || typeof c.hash !== 'string' || !c.hash.includes(':')) continue;
    clean.push({
      id: String(c.id || `bc_${i}`).slice(0, 80),
      hash: String(c.hash).slice(0, 260),
      used: Boolean(c.used),
      ...(typeof c.usedAt === 'string' ? { usedAt: c.usedAt.slice(0, 64) } : {}),
    });
  }
  return clean.length > 0 ? clean : null;
}

export async function loadActiveBackupCodes(
  docOverride?: unknown
): Promise<BackupCodeHashEntry[]> {
  const fromClient = sanitizeBackupCodesDoc(docOverride);
  if (fromClient && fromClient.length > 0) {
    memoryBackupCodes = fromClient;
    return fromClient;
  }
  if (memoryBackupCodes && memoryBackupCodes.length > 0) {
    return memoryBackupCodes;
  }
  const envEntries = parseEnvBackupCodeHashes();
  if (envEntries.length > 0) {
    memoryBackupCodes = envEntries;
  }
  return envEntries;
}

export function buildStoredBackupCodesDoc(codes: BackupCodeHashEntry[]): StoredBackupCodesDoc {
  memoryBackupCodes = codes;
  return {
    version: 1,
    codes,
    updatedAt: new Date().toISOString(),
  };
}

export async function regenerateEightBackupCodes(): Promise<{
  plainCodes: string[];
  remainingCount: number;
  backupCodesDoc: StoredBackupCodesDoc;
}> {
  const plainCodes: string[] = [];
  const entries: BackupCodeHashEntry[] = [];
  const seen = new Set<string>();

  while (plainCodes.length < BACKUP_CODES_TOTAL) {
    const code = generateOneBackupCode();
    if (seen.has(code)) continue;
    seen.add(code);
    plainCodes.push(code);
    entries.push({
      id: `bc_${Date.now()}_${plainCodes.length}`,
      hash: hashScryptValue(normalizeBackupCodeInput(code)),
      used: false,
    });
  }

  const backupCodesDoc = buildStoredBackupCodesDoc(entries);
  return {
    plainCodes,
    remainingCount: entries.length,
    backupCodesDoc,
  };
}

export async function verifySecretLockSecondFactor(params: {
  mode: 'totp' | 'backup';
  rawCode: unknown;
  clientTimeMs?: number;
  rateLimitKey: string;
  backupCodesDoc?: unknown;
}): Promise<
  | {
      ok: true;
      method: 'totp' | 'backup';
      remainingBackupCodes?: number;
      updatedBackupCodesDoc?: StoredBackupCodesDoc;
    }
  | {
      ok: false;
      statusCode: number;
      code: string;
      error: string;
      retryAfterSec?: number;
    }
> {
  const lock = checkLockout(params.rateLimitKey);
  if (lock.blocked) {
    const mins = Math.ceil(lock.retryAfterSec / 60);
    return {
      ok: false,
      statusCode: 429,
      code: 'RATE_LIMITED',
      error: `Terlalu banyak percobaan salah. Akun dikunci sementara selama ${mins} menit (${lock.retryAfterSec} detik).`,
      retryAfterSec: lock.retryAfterSec,
    };
  }

  if (params.mode === 'backup') {
    const cleanBackup = normalizeBackupCodeInput(params.rawCode);
    if (cleanBackup.length < 6) {
      return {
        ok: false,
        statusCode: 400,
        code: 'BAD_INPUT',
        error: 'Masukkan kode cadangan 8 karakter dengan benar.',
      };
    }

    const codes = await loadActiveBackupCodes(params.backupCodesDoc);
    const matchedIdx = codes.findIndex((c) => !c.used && verifyScryptHash(cleanBackup, c.hash));
    if (matchedIdx === -1) {
      const fail = recordFailedAttempt(params.rateLimitKey);
      return {
        ok: false,
        statusCode: fail.blocked ? 429 : 401,
        code: fail.blocked ? 'RATE_LIMITED' : 'INVALID_CODE',
        error: fail.blocked
          ? 'Terlalu banyak percobaan salah (5x). Akses dikunci selama 15 menit.'
          : `Kode cadangan tidak valid atau sudah digunakan. Sisa percobaan: ${fail.remainingAttempts}.`,
        retryAfterSec: fail.retryAfterSec || undefined,
      };
    }

    const nextCodes = codes.map((c, idx) =>
      idx === matchedIdx ? { ...c, used: true, usedAt: new Date().toISOString() } : c
    );
    const updatedBackupCodesDoc = buildStoredBackupCodesDoc(nextCodes);
    clearFailedAttempts(params.rateLimitKey);
    return {
      ok: true,
      method: 'backup',
      remainingBackupCodes: nextCodes.filter((c) => !c.used).length,
      updatedBackupCodesDoc,
    };
  }

  const secret = getConfiguredTotpSecret();
  if (!secret) {
    return {
      ok: false,
      statusCode: 503,
      code: 'SECRET_NOT_CONFIGURED',
      error: 'TOTP_SECRET belum dikonfigurasi pada Secrets server.',
    };
  }

  const check = verifyTotpAgainstSecret(secret, params.rawCode, params.clientTimeMs);
  if (check.cleanedLength !== 6) {
    return {
      ok: false,
      statusCode: 400,
      code: 'BAD_INPUT',
      error: 'Masukkan tepat 6 digit kode OTP Google Authenticator.',
    };
  }

  if (check.matched) {
    clearFailedAttempts(params.rateLimitKey);
    return { ok: true, method: 'totp' };
  }

  const fail = recordFailedAttempt(params.rateLimitKey);
  if (fail.blocked) {
    return {
      ok: false,
      statusCode: 429,
      code: 'RATE_LIMITED',
      error: 'Terlalu banyak percobaan salah (5x). Akses dikunci selama 15 menit.',
      retryAfterSec: fail.retryAfterSec,
    };
  }

  const skewed =
    typeof check.wideMatchedDelta === 'number' ||
    (check.clockOffsetSec !== null && Math.abs(check.clockOffsetSec) > 60);
  return {
    ok: false,
    statusCode: 401,
    code: skewed ? 'CLOCK_SKEW' : 'INVALID_CODE',
    error: skewed
      ? `Waktu perangkat/server tidak sinkron. Sisa percobaan: ${fail.remainingAttempts}.`
      : `Kode OTP salah. Sisa percobaan: ${fail.remainingAttempts}.`,
  };
}
