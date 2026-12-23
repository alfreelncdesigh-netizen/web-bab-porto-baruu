import crypto from 'crypto';
import type { ServerResponse } from 'http';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  readJsonBody,
  sendJson,
} from './httpHelpers.js';
import {
  getConfiguredAdminSetupPassword,
  getConfiguredTotpSecret,
  readEncryptedVaultFromBackend,
  verifyTotpAgainstSecret,
  type StoredVaultEnvelope,
} from './otpService.js';
import {
  applySecretLockSecurityHeaders,
  checkLockout,
  clearFailedAttempts,
  createSecretLockSession,
  destroySecretLockSession,
  getClientIp,
  getConfiguredAdminUsername,
  getConfiguredVaultPath,
  getValidSecretLockSession,
  hashScryptValue,
  inspectAdminSecretConfig,
  isSecretLockConfigured,
  loadActiveBackupCodes,
  recordFailedAttempt,
  regenerateEightBackupCodes,
  SCRYPT_KEY_LENGTH,
  upgradeSessionToFull,
  verifyAdminCredentials,
  verifySameOriginMutation,
  verifySecretLockSecondFactor,
} from './secretLockAuth.js';
import {
  clearAllSecretItemsFromFirestore,
  deleteSecretItemFromFirestore,
  isSecretItemEncryptionEnabled,
  isValidSecretItemId,
  listSecretItemsFromFirestore,
  listSecretItemsWithMetaFromFirestore,
  reencryptPlaintextSecretItems,
  saveSecretItemToFirestore,
  updateSecretItemInFirestore,
  type SecretItemRecord,
} from './firebaseAdmin.js';

function sanitizeUrlField(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^javascript:/i.test(s) || /^vbscript:/i.test(s)) return '';
  if (/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,/i.test(s)) {
    return s.length <= 200_000 ? s : '';
  }
  return s.slice(0, 4000);
}

function sanitizeSecretItemInput(raw: any, forcedId?: string): SecretItemRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = String(forcedId || raw.id || `sl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!isValidSecretItemId(id)) return null;

  const platform =
    raw.platform === 'instagram' || raw.platform === 'threads' || raw.platform === 'x'
      ? raw.platform
      : 'website';

  const media = Array.isArray(raw.media)
    ? raw.media
        .slice(0, 30)
        .map((m: any) => {
          const url = sanitizeUrlField(m?.url);
          if (!url) return null;
          const poster = m?.poster ? sanitizeUrlField(m.poster) : undefined;
          return {
            type: m?.type === 'video' ? ('video' as const) : ('image' as const),
            url,
            ...(m?.format === 'hls' || m?.format === 'mp4' ? { format: m.format } : {}),
            ...(poster ? { poster } : {}),
            ...(typeof m?.width === 'number' && Number.isFinite(m.width) ? { width: Math.round(m.width) } : {}),
            ...(typeof m?.height === 'number' && Number.isFinite(m.height) ? { height: Math.round(m.height) } : {}),
          };
        })
        .filter(Boolean)
    : undefined;

  const imageUrls = Array.isArray(raw.imageUrls)
    ? raw.imageUrls
        .slice(0, 30)
        .map((u: unknown) => sanitizeUrlField(u))
        .filter(Boolean)
    : undefined;

  const comments = Array.isArray(raw.comments)
    ? raw.comments.slice(0, 200).map((c: any) => ({
        ...(typeof c?.id === 'string' ? { id: c.id.slice(0, 100) } : {}),
        author: String(c?.author || '').slice(0, 120),
        ...(typeof c?.handle === 'string' ? { handle: c.handle.slice(0, 120) } : {}),
        ...(typeof c?.avatarUrl === 'string' ? { avatarUrl: sanitizeUrlField(c.avatarUrl) } : {}),
        text: String(c?.text || '').slice(0, 2500),
        ...(typeof c?.createdAt === 'string' ? { createdAt: c.createdAt.slice(0, 64) } : {}),
        ...(typeof c?.likesCount === 'number' && Number.isFinite(c.likesCount)
          ? { likesCount: Math.max(0, Math.round(c.likesCount)) }
          : {}),
        ...(Array.isArray(c?.images)
          ? { images: c.images.slice(0, 8).map((u: unknown) => sanitizeUrlField(u)).filter(Boolean) }
          : {}),
      }))
    : undefined;

  return {
    id,
    imageUrl: sanitizeUrlField(raw.imageUrl) || imageUrls?.[0] || (media?.[0] as any)?.url || '',
    ...(imageUrls ? { imageUrls } : {}),
    ...(media ? { media: media as SecretItemRecord['media'] } : {}),
    sourceUrl: sanitizeUrlField(raw.sourceUrl),
    platform,
    accountName: String(raw.accountName || '').slice(0, 150),
    hostname: String(raw.hostname || '').slice(0, 200),
    title: String(raw.title || '').slice(0, 300),
    ...(typeof raw.caption === 'string' ? { caption: raw.caption.slice(0, 10000) } : {}),
    ...(typeof raw.category === 'string' ? { category: raw.category.slice(0, 100) } : {}),
    note: String(raw.note || '').slice(0, 10000),
    ...(comments ? { comments } : {}),
    ...(typeof raw.videoFailed === 'boolean' ? { videoFailed: raw.videoFailed } : {}),
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt.trim()
        ? raw.createdAt.trim().slice(0, 64)
        : new Date().toISOString(),
  };
}

function sendSecretJson(res: ServerResponse, statusCode: number, data: unknown): void {
  applySecretLockSecurityHeaders(res);
  sendJson(res, statusCode, data, 'no-store, no-cache, must-revalidate, private');
}

function handleFirestorePermissionError(err: any, res: ServerResponse, fallbackMsg: string): void {
  const msg = String(err?.message || err || '');
  const code = String(err?.code ?? '');
  if (code === '7' || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    sendSecretJson(res, 503, {
      ok: false,
      code: 'FIRESTORE_PERMISSION_DENIED',
      error:
        'Akses Firestore backend ditolak (PERMISSION_DENIED). Pastikan akun layanan preview sudah diberi role roles/datastore.user di IAM proyek Firebase Anda, atau pasang FIREBASE_SERVICE_ACCOUNT valid di Vercel.',
    });
    return;
  }
  if (
    code === '16' ||
    msg.includes('UNAUTHENTICATED') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('FIREBASE_SERVICE_ACCOUNT') ||
    msg.includes('FIREBASE_PROJECT_ID') ||
    msg.includes('invalid_grant')
  ) {
    sendSecretJson(res, 503, {
      ok: false,
      code: 'FIRESTORE_AUTH_ERROR',
      error:
        'Kredensial backend Firestore belum valid atau belum dikonfigurasi. Periksa environment variable FIREBASE_SERVICE_ACCOUNT (JSON/base64 JSON lengkap) dan FIRESTORE_DATABASE_ID di server lalu redeploy.',
    });
    return;
  }
  if (code === '5' || msg.includes('NOT_FOUND') || msg.toLowerCase().includes('database does not exist')) {
    sendSecretJson(res, 503, {
      ok: false,
      code: 'FIRESTORE_DB_NOT_FOUND',
      error:
        'Database Firestore tidak ditemukan. Pastikan FIRESTORE_DATABASE_ID cocok dengan ID database di Firebase Console (ai-studio-portofoliodesain-16b96d08-efff-4e76-af75-1c33dc5adab7).',
    });
    return;
  }
  if (code === '8' || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota exceeded')) {
    sendSecretJson(res, 429, {
      ok: false,
      code: 'FIRESTORE_QUOTA_EXCEEDED',
      error:
        'Kuota harian Firestore sudah habis. Kuota akan direset otomatis keesokan harinya (tengah malam waktu Pacific).',
    });
    return;
  }
  if (code === '9' || msg.includes('FAILED_PRECONDITION')) {
    sendSecretJson(res, 503, {
      ok: false,
      code: 'FIRESTORE_PRECONDITION_FAILED',
      error:
        'Query Firestore memerlukan indeks atau kondisi database belum siap. Coba muat ulang beberapa saat lagi.',
    });
    return;
  }
  sendSecretJson(res, 500, { ok: false, error: fallbackMsg });
}

const LEGACY_PBKDF2_ITERATIONS = 120_000;
const LEGACY_PBKDF2_FALLBACK_ITERATIONS = 100_000;
const LEGACY_EXTRA_ITERATIONS = [
  150_000,
  200_000,
  210_000,
  250_000,
  310_000,
  600_000,
  50_000,
  10_000,
  1_000,
];
const MAX_LEGACY_CANDIDATES_PRIMARY = 340;
const MAX_LEGACY_CANDIDATES_FALLBACK = 90;
const LEGACY_DECRYPT_BUDGET_MS = 15_000;

function extractItemsFromDecryptedPayload(parsed: any): { items: any[]; updatedAt?: string } | null {
  if (!parsed) return null;
  if (Array.isArray(parsed)) {
    return { items: parsed };
  }
  if (typeof parsed !== 'object') return null;
  const list = Array.isArray(parsed.items)
    ? parsed.items
    : Array.isArray(parsed.entries)
    ? parsed.entries
    : Array.isArray(parsed.links)
    ? parsed.links
    : Array.isArray(parsed.data?.items)
    ? parsed.data.items
    : Array.isArray(parsed.payload?.items)
    ? parsed.payload.items
    : null;
  if (!list) return null;
  return {
    items: list,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
  };
}

function decryptLegacyEnvelopeNode(
  envelope: StoredVaultEnvelope | null | undefined,
  material: string,
  iterations = LEGACY_PBKDF2_ITERATIONS
): { items: any[]; updatedAt?: string } | null {
  if (!envelope || envelope.v !== 1 || !envelope.s || !envelope.iv || !envelope.ct || !material) {
    return null;
  }
  try {
    const saltBuf = Buffer.from(envelope.s, 'base64');
    const ivBuf = Buffer.from(envelope.iv, 'base64');
    const ctFull = Buffer.from(envelope.ct, 'base64');
    if (saltBuf.length < 8 || ivBuf.length < 12 || ctFull.length <= 16) return null;

    const authTag = ctFull.subarray(ctFull.length - 16);
    const ciphertext = ctFull.subarray(0, ctFull.length - 16);
    const key =
      iterations === 0
        ? crypto.createHash('sha256').update(material, 'utf-8').digest()
        : crypto.pbkdf2Sync(material, saltBuf, iterations, 32, 'sha256');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, ivBuf);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf-8');
    const parsed = JSON.parse(plaintext);
    return extractItemsFromDecryptedPayload(parsed);
  } catch {
    return null;
  }
}

export function buildExpandedLegacyCandidates(params: {
  passphrase?: string;
  oldUsername?: string;
  autoTryServerKeys?: boolean;
  useLatestCredentials?: boolean;
}): string[] {
  const out = new Set<string>();
  const sha256Hex = (s: string) => crypto.createHash('sha256').update(s, 'utf-8').digest('hex');
  const sha256B64 = (s: string) => crypto.createHash('sha256').update(s, 'utf-8').digest('base64');

  const addDirect = (raw?: string | null) => {
    if (!raw) return;
    const s = String(raw);
    if (!s) return;
    out.add(s);
  };
  const addWithVariants = (raw?: string | null, includeHeavy = false) => {
    if (!raw) return;
    const exact = String(raw);
    const t = exact.trim();
    if (!t) return;
    out.add(exact);
    out.add(t);
    out.add(t.toLowerCase());
    out.add(t.toUpperCase());
    const nfkc = t.normalize('NFKC');
    if (nfkc !== t) out.add(nfkc);
    const h = sha256Hex(t);
    out.add(h);
    out.add(h.toUpperCase());
    out.add(sha256Hex(t.toLowerCase()));
    out.add(sha256Hex(t.toUpperCase()));
    if (includeHeavy) {
      out.add(sha256B64(t));
      out.add(sha256Hex(h)); // double SHA-256
      out.add(sha256Hex(sha256Hex(t.toLowerCase())));
      if (exact !== t) out.add(sha256Hex(exact));
      const noSpace = t.replace(/\s+/g, '');
      if (noSpace && noSpace !== t) {
        out.add(noSpace);
        out.add(sha256Hex(noSpace));
      }
      const b32 = t.toUpperCase().replace(/[^A-Z2-7]/g, '');
      if (b32.length >= 16) {
        out.add(b32);
        out.add(sha256Hex(b32));
      }
    } else {
      const b32 = t.toUpperCase().replace(/[^A-Z2-7]/g, '');
      if (b32.length >= 16) out.add(b32);
    }
  };
  const addWithDigest = (compound: string) => {
    if (!compound) return;
    out.add(compound);
    out.add(sha256Hex(compound));
  };

  const passExact = params.passphrase || '';
  const passRaw = passExact.trim();
  const userRaw = (params.oldUsername || '').trim();
  const includeServerLatest = Boolean(params.autoTryServerKeys || params.useLatestCredentials);
  const totpRaw = (getConfiguredTotpSecret() || '').trim();
  const totpB32Env = (process.env.TOTP_SECRET_BASE32 || '').trim();
  const otpSessionSecret = (process.env.OTP_SESSION_SECRET || '').trim();
  const adminSetupPass = (getConfiguredAdminSetupPassword() || '').trim();
  const adminUserEnv = (getConfiguredAdminUsername() || '').trim();
  const vaultPathEnv = (getConfiguredVaultPath() || '').trim();
  const adminHashEnv = (process.env.ADMIN_PASSWORD_HASH || '').trim().replace(/^["']|["']$/g, '').trim();
  const prevAdminHashEnv = (process.env.PREVIOUS_ADMIN_PASSWORD_HASH || '').trim().replace(/^["']|["']$/g, '').trim();

  // Priority 1: Direct user-supplied password & namespace/prefix variants (highest hit probability)
  if (passRaw) {
    addWithVariants(passExact, true);
    const namespaces = [
      'secret-lock',
      'secret-lock-v1',
      'secret_lock',
      'sl-v1',
      'sl',
      '__sl_v1',
      'vault',
      'alfreelnc',
      'alfreelnc:secret-lock',
      'alfreelnc:secret-lock-vault',
      'alfreelnc:vault',
    ];
    for (const ns of namespaces) {
      addWithDigest(`${ns}:${passRaw}`);
      addWithDigest(`${ns}:${passRaw.toLowerCase()}`);
      addWithDigest(`${passRaw}:${ns}`);
    }
  }
  if (userRaw) addWithVariants(userRaw, true);

  // Priority 2: Compound user + passphrase across common separators (explicit user + latest ADMIN_USERNAME)
  const priorityUsers = Array.from(
    new Set(
      [userRaw, userRaw.toLowerCase(), includeServerLatest ? adminUserEnv : '', includeServerLatest ? adminUserEnv.toLowerCase() : ''].filter(
        Boolean
      )
    )
  );
  const separators = [':', '|', '::', '', '/', '-', '_', ' '];
  if (passRaw && priorityUsers.length > 0) {
    for (const u of priorityUsers) {
      for (const p of Array.from(new Set([passRaw, passRaw.toLowerCase()]))) {
        for (const sep of separators) {
          addWithDigest(`${u}${sep}${p}`);
        }
        addWithDigest(`${p}:${u}`);
        addWithDigest(`${p}|${u}`);
        addWithDigest(`${p}${u}`);
      }
    }
  }

  // Priority 2b: Passphrase + server TOTP_SECRET combinations (always tested before cap)
  const serverTotps = Array.from(
    new Set(
      [totpRaw, totpB32Env]
        .filter(Boolean)
        .flatMap((t) => {
          const norm = t.toUpperCase().replace(/[^A-Z2-7]/g, '');
          return norm.length >= 16 ? [t, norm] : [t];
        })
    )
  );
  if (passRaw && serverTotps.length > 0) {
    const pHash = sha256Hex(passRaw);
    for (const t of serverTotps) {
      for (const sep of [':', '|', '::', '', '-']) {
        addWithDigest(`${passRaw}${sep}${t}`);
        addWithDigest(`${t}${sep}${passRaw}`);
        addWithDigest(`${pHash}${sep}${t}`);
      }
      for (const u of priorityUsers.slice(0, 2)) {
        addWithDigest(`${u}:${passRaw}:${t}`);
        addWithDigest(`${u}|${passRaw}|${t}`);
        addWithDigest(`${u}${passRaw}${t}`);
      }
    }
  }

  // Priority 3: Latest server credentials (ADMIN_USERNAME + ADMIN_PASSWORD_HASH + PREVIOUS_ADMIN_PASSWORD_HASH)
  const latestHashes = [adminHashEnv, prevAdminHashEnv].filter(Boolean);
  if (includeServerLatest) {
    addWithVariants(adminUserEnv);
    for (const h of latestHashes) {
      addWithVariants(h);
      const compact = h.replace(/\s+/g, '');
      addWithVariants(compact);
      if (compact.includes(':')) {
        const [, hexPart] = compact.split(':');
        if (hexPart) addDirect(hexPart);
      }
    }
    if (adminUserEnv && adminHashEnv) {
      addWithDigest(`${adminUserEnv}:${adminHashEnv}`);
      addWithDigest(`${adminUserEnv.toLowerCase()}:${adminHashEnv}`);
      addWithDigest(`${adminUserEnv}|${adminHashEnv}`);
    }
    if (passRaw && adminHashEnv) {
      addWithDigest(`${passRaw}:${adminHashEnv}`);
      addWithDigest(`${adminHashEnv}:${passRaw}`);
    }
    if (adminUserEnv && passRaw && adminHashEnv) {
      addWithDigest(`${adminUserEnv}:${passRaw}:${adminHashEnv}`);
      addWithDigest(`${adminUserEnv}|${passRaw}|${adminHashEnv}`);
    }
  }

  // Build unique pools for legacy compound derivation
  const usersSet = new Set<string>();
  const addPool = (set: Set<string>, val?: string | null) => {
    if (!val) return;
    const t = String(val).trim();
    if (!t) return;
    set.add(t);
    set.add(t.toLowerCase());
  };
  addPool(usersSet, userRaw);
  addPool(usersSet, adminUserEnv);
  for (const legacyUser of ['albian', 'alfreelnc', 'secret', 'admin', 'alfreelnc.desigh@gmail.com']) {
    addPool(usersSet, legacyUser);
  }

  const passesSet = new Set<string>();
  if (passRaw) addPool(passesSet, passRaw);
  if (includeServerLatest || !passRaw) {
    addPool(passesSet, adminSetupPass);
    addPool(passesSet, '31102008');
  } else if (adminSetupPass) {
    addPool(passesSet, adminSetupPass);
  }

  const totpsSet = new Set<string>();
  for (const t of [totpRaw, totpB32Env]) {
    if (!t) continue;
    totpsSet.add(t);
    const norm = t.toUpperCase().replace(/[^A-Z2-7]/g, '');
    if (norm.length >= 16) totpsSet.add(norm);
  }

  const users = Array.from(usersSet);
  const passes = Array.from(passesSet);
  const totps = Array.from(totpsSet);

  for (const u of users) {
    for (const p of passes) {
      addWithDigest(`${u}:${p}`);
      addWithDigest(`${u}|${p}`);
      addWithDigest(`${u}${p}`);
      addWithDigest(`${u}::${p}`);
      if (out.size >= 250) break;
    }
    if (out.size >= 250) break;
  }

  // Priority 4: Server key materials & HMAC derivations (never logged)
  if (includeServerLatest || totps.length > 0) {
    for (const t of totps) {
      addWithVariants(t, true);
      addDirect(
        crypto
          .createHmac('sha256', t)
          .update('alfreelnc:secret-lock-session-signing:v1')
          .digest('hex')
      );
      addDirect(crypto.createHmac('sha256', t).update('secret-lock-vault').digest('hex'));
    }
  }

  if (includeServerLatest) {
    addWithVariants(otpSessionSecret);
    addWithVariants(adminSetupPass);
    addWithVariants(vaultPathEnv);
    addWithVariants('31102008');
  }

  // Priority 5: Passphrase/user + TOTP compound derivations
  for (const p of passes.slice(0, 3)) {
    for (const t of totps.slice(0, 2)) {
      addWithDigest(`${p}:${t}`);
      addWithDigest(`${t}:${p}`);
    }
  }
  for (const u of users.slice(0, 4)) {
    for (const t of totps.slice(0, 2)) {
      addWithDigest(`${u}:${t}`);
      addWithDigest(`${t}:${u}`);
    }
  }
  for (const u of users.slice(0, 3)) {
    for (const p of passes.slice(0, 2)) {
      for (const t of totps.slice(0, 1)) {
        addWithDigest(`${u}:${p}:${t}`);
        addWithDigest(`${u}|${p}|${t}`);
      }
    }
  }

  return Array.from(out).slice(0, MAX_LEGACY_CANDIDATES_PRIMARY);
}

function isFirestorePermissionErr(err: any): boolean {
  const msg = String(err?.message || err || '');
  const code = String(err?.code || '');
  return code === '7' || msg.includes('PERMISSION_DENIED') || msg.includes('403');
}

export default async function secretLockHandler(req: ApiRequest, res: ServerResponse): Promise<void> {
  applySecretLockSecurityHeaders(res);

  const method = (req.method || 'GET').toUpperCase();
  const urlPath = (req.url || '').split('?')[0].replace(/\/+$/, '');
  const rawSubpath = req.query?.subpath;
  let querySubpath = Array.isArray(rawSubpath)
    ? rawSubpath.join('/')
    : typeof rawSubpath === 'string'
    ? rawSubpath
    : getQueryParam(req, 'subpath') || '';
  if (querySubpath) {
    try {
      querySubpath = decodeURIComponent(querySubpath);
    } catch {
      // Keep raw string if already malformed
    }
    querySubpath = querySubpath.replace(/^\/+|\/+$/g, '');
  }
  const subPath = querySubpath
    ? querySubpath
    : urlPath.startsWith('/api/secret-lock/')
    ? urlPath.slice('/api/secret-lock/'.length)
    : getQueryParam(req, 'action') || 'status';

  // CSRF check on all mutations
  if (!verifySameOriginMutation(req)) {
    sendSecretJson(res, 403, {
      ok: false,
      code: 'CSRF_BLOCKED',
      error: 'Permintaan lintas domain ditolak.',
    });
    return;
  }

  const clientIp = getClientIp(req);

  try {
    // 1. Session status (never reveals VAULT_PATH unless stage1 or full session exists)
    if (subPath === 'status' && method === 'GET') {
      const active = getValidSecretLockSession(req, res, { allowTouch: true });
      const stage = active ? active.session.stage : 'none';
      const config = isSecretLockConfigured();
      let remainingBackupCodes = 0;

      if (stage !== 'none') {
        const codes = await loadActiveBackupCodes().catch(() => []);
        remainingBackupCodes = codes.filter((c) => !c.used).length;
      }

      sendSecretJson(res, 200, {
        ok: true,
        stage,
        otpConfigured: config.totpSecret,
        serverTimeMs: Date.now(),
        ...(stage !== 'none'
          ? {
              username: active!.session.username,
              expiresAt: active!.session.expiresAt,
              vaultPath: getConfiguredVaultPath(),
              remainingBackupCodes,
            }
          : {}),
      });
      return;
    }

    // 1b. One-time password hash generator status (no secrets leaked)
    if (subPath === 'setup-hash-status' && method === 'GET') {
      const cfg = inspectAdminSecretConfig();
      const otpConfigured = Boolean(getConfiguredTotpSecret());
      const resolvedVaultPath = getConfiguredVaultPath();
      const rawUser = String(process.env.ADMIN_USERNAME || '').trim();
      const rawVault = String(process.env.VAULT_PATH || '').trim();
      sendSecretJson(res, 200, {
        ok: true,
        adminUsernameSet: cfg.hasUsername,
        adminUsernameHasPrefix: /^admin_username\s*=/i.test(rawUser),
        adminUsernameHasWhitespace: /\s/.test(rawUser.replace(/^["']|["']$/g, '').trim()),
        hashConfigured: cfg.hasPasswordHash,
        hashFormatValid: cfg.hashFormatValid,
        hashFormatIssue: cfg.hashFormatIssue,
        detectedHashBytes: cfg.hashByteLength,
        saltLength: cfg.saltLength,
        hashLength: cfg.hashLength,
        partsCount: cfg.partsCount,
        hasInternalWhitespace: cfg.hasInternalWhitespace,
        vaultPathSet: Boolean(resolvedVaultPath),
        vaultPathHasScheme: /:\/\//.test(rawVault),
        vaultPathHasWhitespace: /\s/.test(rawVault.replace(/^["']|["']$/g, '').trim()),
        vaultPathStartsWithSlash: rawVault.replace(/^["']|["']$/g, '').trim().startsWith('/'),
        canGenerateWithoutOtp: !cfg.hasPasswordHash || !cfg.hashFormatValid,
        otpConfigured,
        keyLengthBytes: SCRYPT_KEY_LENGTH,
      });
      return;
    }

    // 1c. One-time server-side scrypt hash generator (never logs, never stores password or hash)
    if (subPath === 'setup-hash' && method === 'POST') {
      const cfg = inspectAdminSecretConfig();
      const body = await readJsonBody(req).catch(() => ({}));
      const password = String(body?.password ?? '').trim();
      const confirmPassword = String(body?.confirmPassword ?? '').trim();

      // When a valid hash already exists in Secrets, require a valid OTP code to generate a replacement hash.
      if (cfg.hasPasswordHash && cfg.hashFormatValid) {
        const otpRateKey = `sl:setuphash:${clientIp}`;
        const lock = checkLockout(otpRateKey);
        if (lock.blocked) {
          res.setHeader('Retry-After', String(lock.retryAfterSec));
          sendSecretJson(res, 429, {
            ok: false,
            error: `Terlalu banyak percobaan. Tunggu ${Math.ceil(lock.retryAfterSec / 60)} menit.`,
          });
          return;
        }
        const totpSecret = getConfiguredTotpSecret();
        if (!totpSecret) {
          sendSecretJson(res, 403, {
            ok: false,
            error: 'Verifikasi OTP diperlukan karena ADMIN_PASSWORD_HASH sudah terpasang dengan format valid.',
          });
          return;
        }
        const otpCheck = verifyTotpAgainstSecret(totpSecret, body?.otpCode ?? '');
        if (!otpCheck.matched) {
          const fail = recordFailedAttempt(otpRateKey);
          sendSecretJson(res, fail.blocked ? 429 : 401, {
            ok: false,
            error: fail.blocked
              ? 'Terlalu banyak percobaan salah (5x). Dikunci 15 menit.'
              : `Kode OTP tidak valid. Sisa percobaan: ${fail.remainingAttempts}.`,
          });
          return;
        }
        clearFailedAttempts(otpRateKey);
      }

      if (password.length < 8 || password.length > 256) {
        sendSecretJson(res, 400, {
          ok: false,
          error: 'Password harus terdiri dari 8 sampai 256 karakter.',
        });
        return;
      }
      if (password !== confirmPassword) {
        sendSecretJson(res, 400, {
          ok: false,
          error: 'Konfirmasi password tidak cocok.',
        });
        return;
      }

      const generatedHash = hashScryptValue(password);
      sendSecretJson(res, 200, {
        ok: true,
        hash: generatedHash,
        algorithm: 'scrypt',
        keyLengthBytes: SCRYPT_KEY_LENGTH,
      });
      return;
    }

    // 2. Stage 1 Login (ADMIN_USERNAME + ADMIN_PASSWORD_HASH from Secrets)
    if (subPath === 'login' && method === 'POST') {
      const rateKey = `sl:login:${clientIp}`;
      const lock = checkLockout(rateKey);
      if (lock.blocked) {
        res.setHeader('Retry-After', String(lock.retryAfterSec));
        const mins = Math.ceil(lock.retryAfterSec / 60);
        sendSecretJson(res, 429, {
          ok: false,
          code: 'RATE_LIMITED',
          error: `Terlalu banyak percobaan gagal. Dikunci sementara selama ${mins} menit.`,
          retryAfterSec: lock.retryAfterSec,
        });
        return;
      }

      const body = await readJsonBody(req).catch(() => ({}));
      const username = String(body?.username || '').trim();
      const password = String(body?.password || '').trim();

      const check = verifyAdminCredentials(username, password);
      if (!check.configured) {
        // Specific reason ("variabel belum diatur" / "format hash salah") is logged ONLY on server.
        sendSecretJson(res, 503, {
          ok: false,
          code: 'AUTH_UNAVAILABLE',
          error: 'Layanan autentikasi belum siap.',
        });
        return;
      }

      if (!check.valid) {
        const fail = recordFailedAttempt(rateKey);
        if (fail.blocked) {
          res.setHeader('Retry-After', String(fail.retryAfterSec));
        }
        sendSecretJson(res, fail.blocked ? 429 : 401, {
          ok: false,
          code: fail.blocked ? 'RATE_LIMITED' : 'INVALID_CREDENTIALS',
          error: fail.blocked
            ? 'Terlalu banyak percobaan salah (5x). Dikunci selama 15 menit.'
            : `Username atau kata sandi tidak valid. Sisa percobaan: ${fail.remainingAttempts}.`,
          retryAfterSec: fail.retryAfterSec || undefined,
        });
        return;
      }

      const vaultPath = getConfiguredVaultPath();
      if (!vaultPath) {
        console.warn('[SECRET_LOCK:LOGIN] Gagal: variabel belum diatur (VAULT_PATH kosong atau bertabrakan dengan route publik).');
        sendSecretJson(res, 503, {
          ok: false,
          code: 'AUTH_UNAVAILABLE',
          error: 'Layanan autentikasi belum siap.',
        });
        return;
      }

      clearFailedAttempts(rateKey);
      const session = createSecretLockSession(res, check.canonicalUsername || username, 'stage1');
      sendSecretJson(res, 200, {
        ok: true,
        stage: session.stage,
        redirectPath: vaultPath,
        expiresAt: session.expiresAt,
        otpConfigured: Boolean(getConfiguredTotpSecret()),
      });
      return;
    }

    // 3. Stage 2 Verification (Google Authenticator OTP or 1 of 8 hashed backup codes)
    if (subPath === 'verify-otp' && method === 'POST') {
      const active = getValidSecretLockSession(req, res, { allowTouch: false });
      if (!active) {
        sendSecretJson(res, 404, { ok: false, error: 'Not found' });
        return;
      }

      const body = await readJsonBody(req).catch(() => ({}));
      const mode = body?.mode === 'backup' ? 'backup' : 'totp';
      const result = await verifySecretLockSecondFactor({
        mode,
        rawCode: body?.code ?? body?.token ?? '',
        clientTimeMs: typeof body?.clientTimeMs === 'number' ? body.clientTimeMs : undefined,
        rateLimitKey: `sl:otp:${clientIp}`,
      });

      if (result.ok === false) {
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        sendSecretJson(res, result.statusCode, {
          ok: false,
          code: result.code,
          error: result.error,
          retryAfterSec: result.retryAfterSec,
          serverTimeMs: Date.now(),
        });
        return;
      }

      const upgraded = upgradeSessionToFull(req, res);
      if (!upgraded.ok) {
        sendSecretJson(res, 401, { ok: false, error: 'Sesi kedaluwarsa. Silakan login kembali.' });
        return;
      }

      const codes = await loadActiveBackupCodes().catch(() => []);
      sendSecretJson(res, 200, {
        ok: true,
        stage: 'full',
        method: result.method,
        expiresAt: upgraded.expiresAt,
        remainingBackupCodes:
          typeof result.remainingBackupCodes === 'number'
            ? result.remainingBackupCodes
            : codes.filter((c) => !c.used).length,
        serverTimeMs: Date.now(),
      });
      return;
    }

    // 4. Logout (destroys server session & clears HttpOnly cookie)
    if (subPath === 'logout' && method === 'POST') {
      destroySecretLockSession(req, res);
      sendSecretJson(res, 200, { ok: true });
      return;
    }

    // 5. Regenerate 8 single-use hashed backup codes (FULL session required)
    if (subPath === 'backup-codes' && method === 'POST') {
      const active = getValidSecretLockSession(req, res, { allowTouch: true });
      if (!active || active.session.stage !== 'full') {
        sendSecretJson(res, 401, { ok: false, error: 'Sesi penuh diperlukan.' });
        return;
      }
      const generated = await regenerateEightBackupCodes();
      sendSecretJson(res, 200, {
        ok: true,
        codes: generated.plainCodes,
        remainingCount: generated.remainingCount,
        persistedToFirestore: generated.persistedToFirestore,
      });
      return;
    }

    // 5b. Legacy encrypted vault metadata (FULL session strictly required, never modifies backup)
    if (subPath === 'legacy-vault' && method === 'GET') {
      const active = getValidSecretLockSession(req, res, { allowTouch: true });
      if (!active || active.session.stage !== 'full') {
        sendSecretJson(res, 401, { ok: false, code: 'UNAUTHORIZED', error: 'Sesi penuh diperlukan.' });
        return;
      }
      const stored = await readEncryptedVaultFromBackend().catch(() => null);
      sendSecretJson(res, 200, {
        ok: true,
        hasLegacyVault: Boolean(stored?.envelope),
        updatedAt: stored?.updatedAt ?? null,
        rev: stored?.rev ?? 0,
      });
      return;
    }

    // 5c. Recover & merge items from legacy encrypted vault into Firestore secret_items (FULL session required)
    if (subPath === 'legacy-vault/restore' && method === 'POST') {
      const active = getValidSecretLockSession(req, res, { allowTouch: true });
      if (!active || active.session.stage !== 'full') {
        sendSecretJson(res, 401, { ok: false, code: 'UNAUTHORIZED', error: 'Sesi penuh diperlukan.' });
        return;
      }

      const body = await readJsonBody(req).catch(() => ({}));
      const passphrase = typeof body?.passphrase === 'string' ? body.passphrase : '';
      const oldUsername = typeof body?.oldUsername === 'string' ? body.oldUsername : '';
      const autoTryServerKeys = body?.autoTryServerKeys === true;
      const useLatestCredentials = body?.useLatestCredentials === true;
      const onlyServerAttempt = (autoTryServerKeys || useLatestCredentials) && !passphrase.trim();

      if (!onlyServerAttempt && passphrase.trim().length > 0) {
        const rateKey = `sl:legacy:${clientIp}`;
        const lock = checkLockout(rateKey);
        if (lock.blocked) {
          res.setHeader('Retry-After', String(lock.retryAfterSec));
          sendSecretJson(res, 429, {
            ok: false,
            code: 'RATE_LIMITED',
            error: `Terlalu banyak percobaan. Tunggu ${Math.ceil(lock.retryAfterSec / 60)} menit.`,
          });
          return;
        }
      }

      const stored = await readEncryptedVaultFromBackend().catch(() => null);
      const localEnvRaw = body?.localEnvelope;
      const localEnvelope: StoredVaultEnvelope | null =
        localEnvRaw &&
        typeof localEnvRaw === 'object' &&
        localEnvRaw.v === 1 &&
        typeof localEnvRaw.s === 'string' &&
        typeof localEnvRaw.iv === 'string' &&
        typeof localEnvRaw.ct === 'string'
          ? (localEnvRaw as StoredVaultEnvelope)
          : null;
      const localLinksEnvRaw = body?.localLinksEnvelope;
      const localLinksEnvelope: StoredVaultEnvelope | null =
        localLinksEnvRaw &&
        typeof localLinksEnvRaw === 'object' &&
        localLinksEnvRaw.v === 1 &&
        typeof localLinksEnvRaw.s === 'string' &&
        typeof localLinksEnvRaw.iv === 'string' &&
        typeof localLinksEnvRaw.ct === 'string'
          ? (localLinksEnvRaw as StoredVaultEnvelope)
          : null;

      if (!stored?.envelope && !localEnvelope && !localLinksEnvelope) {
        sendSecretJson(res, 200, {
          ok: false,
          code: 'NO_LEGACY_VAULT',
          hasLegacyVault: false,
          error: 'Tidak ada arsip Secret Lock lama yang ditemukan di server atau browser ini.',
        });
        return;
      }

      const candidates = buildExpandedLegacyCandidates({
        passphrase,
        oldUsername,
        autoTryServerKeys,
        useLatestCredentials,
      });

      const deadlineMs = Date.now() + LEGACY_DECRYPT_BUDGET_MS;
      let recoveredRawItems: any[] = [];
      let matchedAny = false;
      let matchedIterations: number | null = null;
      let testedCount = 0;
      let budgetExhausted = false;

      const tryEnvelope = (env: StoredVaultEnvelope | null | undefined) => {
        if (!env) return;
        // Pass 1: 120,000 PBKDF2 iterations (standard legacy SecretVault format)
        for (const candidate of candidates) {
          if (Date.now() > deadlineMs) {
            budgetExhausted = true;
            return;
          }
          testedCount += 1;
          const decrypted = decryptLegacyEnvelopeNode(env, candidate, LEGACY_PBKDF2_ITERATIONS);
          if (decrypted && Array.isArray(decrypted.items)) {
            matchedAny = true;
            matchedIterations = LEGACY_PBKDF2_ITERATIONS;
            recoveredRawItems = [...recoveredRawItems, ...decrypted.items];
            return;
          }
        }
        // Pass 2: 100,000 PBKDF2 iterations fallback on priority candidates
        const fallbackCandidates = candidates.slice(0, MAX_LEGACY_CANDIDATES_FALLBACK);
        for (const candidate of fallbackCandidates) {
          if (Date.now() > deadlineMs) {
            budgetExhausted = true;
            return;
          }
          testedCount += 1;
          const decrypted = decryptLegacyEnvelopeNode(env, candidate, LEGACY_PBKDF2_FALLBACK_ITERATIONS);
          if (decrypted && Array.isArray(decrypted.items)) {
            matchedAny = true;
            matchedIterations = LEGACY_PBKDF2_FALLBACK_ITERATIONS;
            recoveredRawItems = [...recoveredRawItems, ...decrypted.items];
            return;
          }
        }
        // Pass 3: Extra common PBKDF2 iteration counts on top 6 direct candidates
        const topDirectCandidates = candidates.slice(0, 6);
        for (const iters of LEGACY_EXTRA_ITERATIONS) {
          for (const candidate of topDirectCandidates) {
            if (Date.now() > deadlineMs) {
              budgetExhausted = true;
              return;
            }
            testedCount += 1;
            const decrypted = decryptLegacyEnvelopeNode(env, candidate, iters);
            if (decrypted && Array.isArray(decrypted.items)) {
              matchedAny = true;
              matchedIterations = iters;
              recoveredRawItems = [...recoveredRawItems, ...decrypted.items];
              return;
            }
          }
        }
        // Pass 4: Instant direct SHA-256 key fallback (no PBKDF2 overhead)
        for (const candidate of candidates) {
          testedCount += 1;
          const decrypted = decryptLegacyEnvelopeNode(env, candidate, 0);
          if (decrypted && Array.isArray(decrypted.items)) {
            matchedAny = true;
            matchedIterations = 0;
            recoveredRawItems = [...recoveredRawItems, ...decrypted.items];
            return;
          }
        }
      };

      tryEnvelope(stored?.envelope);
      tryEnvelope(localEnvelope);
      tryEnvelope(localLinksEnvelope);

      const envMeta = stored?.envelope
        ? {
            rev: stored.rev,
            updatedAt: stored.updatedAt,
            saltBytes: Buffer.from(stored.envelope.s, 'base64').length,
            ivBytes: Buffer.from(stored.envelope.iv, 'base64').length,
            ctBytes: Buffer.from(stored.envelope.ct, 'base64').length,
          }
        : null;

      // Safe structural log only (NEVER logs passphrase, hash, plaintext, or URLs)
      console.info('[SECRET_LOCK:LEGACY_RESTORE]', {
        matched: matchedAny,
        matchedIterations,
        recoveredCount: recoveredRawItems.length,
        testedCount,
        budgetExhausted,
        hasStoredEnvelope: Boolean(stored?.envelope),
        hasLocalEnvelope: Boolean(localEnvelope),
        hasLocalLinksEnvelope: Boolean(localLinksEnvelope),
        rev: envMeta?.rev ?? null,
        ctBytes: envMeta?.ctBytes ?? null,
      });

      if (!matchedAny) {
        if (!onlyServerAttempt && passphrase.trim()) {
          recordFailedAttempt(`sl:legacy:${clientIp}`);
        }
        sendSecretJson(res, onlyServerAttempt && autoTryServerKeys && !useLatestCredentials ? 200 : 400, {
          ok: false,
          code: 'NO_MATCHING_KEY',
          hasLegacyVault: Boolean(stored?.envelope),
          updatedAt: stored?.updatedAt ?? null,
          rev: stored?.rev ?? 0,
          testedDerivations: testedCount,
          envelopeMeta: envMeta,
          error: onlyServerAttempt
            ? `Sudah menguji ${testedCount} kombinasi (termasuk username, hash terbaru, dan TOTP_SECRET) pada arsip revisi ${stored?.rev ?? '-'}, belum ada yang cocok. Diperlukan kata sandi/kunci asli saat arsip AES-256-GCM tersebut dibuat.`
            : `Tidak ada kecocokan dari ${testedCount} kombinasi (termasuk SHA-256, prefix, pemisah user:sandi, dan 10 variasi iterasi PBKDF2) pada arsip revisi ${stored?.rev ?? '-'}. Pastikan tidak ada typo huruf besar/kecil atau simbol pada sandi lama asli.`,
        });
        return;
      }

      if (!onlyServerAttempt) {
        clearFailedAttempts(`sl:legacy:${clientIp}`);
      }

      const dedupedById = new Map<string, SecretItemRecord>();
      for (const rawItem of recoveredRawItems) {
        const sanitized = sanitizeSecretItemInput(rawItem);
        if (!sanitized) continue;
        if (!dedupedById.has(sanitized.id)) {
          dedupedById.set(sanitized.id, sanitized);
        }
      }
      const recoveredItems = Array.from(dedupedById.values());

      // Safely merge into Firestore secret_items (encrypted at rest using ADMIN_PASSWORD_HASH)
      // without deleting any existing items or the legacy backup archive.
      let existingItems: SecretItemRecord[] = [];
      let plaintextDocIds: string[] = [];
      let permissionDenied = false;
      let firestoreFailed = false;
      try {
        const existingMeta = await listSecretItemsWithMetaFromFirestore(500);
        existingItems = existingMeta.items;
        plaintextDocIds = existingMeta.plaintextDocIds;
      } catch (err) {
        logSafeApiError('SECRET_LOCK LEGACY LIST', err);
        if (isFirestorePermissionErr(err)) permissionDenied = true;
        else firestoreFailed = true;
      }

      const existingIds = new Set(existingItems.map((it) => it.id));
      let savedToFirestoreCount = 0;

      if (!permissionDenied && !firestoreFailed) {
        // Re-encrypt any older plaintext docs in secret_items with current ADMIN_PASSWORD_HASH
        if (plaintextDocIds.length > 0 && isSecretItemEncryptionEnabled()) {
          try {
            await reencryptPlaintextSecretItems(existingItems, plaintextDocIds);
          } catch (err) {
            logSafeApiError('SECRET_LOCK LEGACY REENCRYPT', err);
          }
        }
        for (const rec of recoveredItems) {
          if (existingIds.has(rec.id)) continue;
          try {
            await saveSecretItemToFirestore(rec);
            savedToFirestoreCount += 1;
            existingIds.add(rec.id);
          } catch (err) {
            logSafeApiError('SECRET_LOCK LEGACY SAVE', err);
            if (isFirestorePermissionErr(err)) {
              permissionDenied = true;
              break;
            }
            firestoreFailed = true;
            break;
          }
        }
      }

      const mergedMap = new Map<string, SecretItemRecord>();
      for (const it of existingItems) mergedMap.set(it.id, it);
      for (const it of recoveredItems) {
        if (!mergedMap.has(it.id)) mergedMap.set(it.id, it);
      }
      const mergedItems = Array.from(mergedMap.values()).sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      );

      const encryptedWithNewHash = isSecretItemEncryptionEnabled();

      sendSecretJson(res, 200, {
        ok: true,
        items: mergedItems,
        recoveredCount: recoveredItems.length,
        savedToFirestoreCount,
        persistedToFirestore: !permissionDenied && !firestoreFailed,
        encryptedWithNewHash,
        permissionDenied,
        warning: permissionDenied
          ? 'Link berhasil dipulihkan ke layar, tetapi penyimpanan permanen terenkripsi ke koleksi Firestore secret_items ditolak (PERMISSION_DENIED). Beri role roles/datastore.user ke akun layanan preview di IAM Firebase Anda agar tersimpan permanen.'
          : firestoreFailed
          ? 'Link berhasil dipulihkan ke layar, tetapi sebagian gagal disimpan ke Firestore.'
          : undefined,
      });
      return;
    }

    // 6. Firestore `secret_items` CRUD (FULL session strictly required)
    if (subPath === 'items' || subPath.startsWith('items/')) {
      const active = getValidSecretLockSession(req, res, { allowTouch: true });
      if (!active || active.session.stage !== 'full') {
        sendSecretJson(res, 401, {
          ok: false,
          code: 'UNAUTHORIZED',
          error: 'Sesi penuh Secret Lock diperlukan.',
        });
        return;
      }

      const itemId = subPath.startsWith('items/')
        ? decodeURIComponent(subPath.slice('items/'.length)).trim()
        : '';

      if (method === 'POST' && itemId === 'bulk') {
        const body = await readJsonBody(req).catch(() => null);
        const rawList = Array.isArray(body?.items) ? body.items : [];
        if (rawList.length === 0) {
          sendSecretJson(res, 400, { ok: false, error: 'Daftar item kosong.' });
          return;
        }
        try {
          const existing = await listSecretItemsFromFirestore(500);
          const existingIds = new Set(existing.map((it) => it.id));
          let importedCount = 0;
          for (const rawItem of rawList.slice(0, 500)) {
            const sanitized = sanitizeSecretItemInput(rawItem);
            if (!sanitized || existingIds.has(sanitized.id)) continue;
            await saveSecretItemToFirestore(sanitized);
            existingIds.add(sanitized.id);
            importedCount += 1;
          }
          const finalItems = await listSecretItemsFromFirestore(500);
          sendSecretJson(res, 200, {
            ok: true,
            importedCount,
            items: finalItems,
            expiresAt: active.session.expiresAt,
          });
        } catch (err) {
          logSafeApiError('SECRET_LOCK BULK IMPORT', err);
          handleFirestorePermissionError(err, res, 'Gagal mengimpor item Secret Lock ke Firestore.');
        }
        return;
      }

      if (method === 'GET' && !itemId) {
        try {
          const meta = await listSecretItemsWithMetaFromFirestore(500);
          // Await transparent encryption upgrade (plaintext/v1/previous credentials -> current v2 key)
          // so Vercel serverless functions finish re-encrypting before terminating.
          let reencryptedCount = 0;
          if (meta.reencryptDocIds.length > 0 && meta.encryptedAtRest) {
            try {
              reencryptedCount = await reencryptPlaintextSecretItems(meta.items, meta.reencryptDocIds);
            } catch (err) {
              logSafeApiError('SECRET_LOCK AUTO REENCRYPT', err);
            }
          }
          sendSecretJson(res, 200, {
            ok: true,
            items: meta.items,
            encryptedAtRest: meta.encryptedAtRest,
            encryptionVersion: meta.encryptionVersion,
            reencryptedCount,
            undecryptableCount: meta.undecryptableCount,
            expiresAt: active.session.expiresAt,
          });
        } catch (err) {
          logSafeApiError('SECRET_LOCK LIST ITEMS', err);
          handleFirestorePermissionError(err, res, 'Gagal membaca data Secret Lock dari Firestore.');
        }
        return;
      }

      if (method === 'POST' && !itemId) {
        const body = await readJsonBody(req).catch(() => null);
        const sanitized = sanitizeSecretItemInput(body?.item ?? body);
        if (!sanitized) {
          sendSecretJson(res, 400, { ok: false, error: 'Format item tidak valid.' });
          return;
        }
        try {
          const saved = await saveSecretItemToFirestore(sanitized);
          sendSecretJson(res, 201, { ok: true, item: saved, expiresAt: active.session.expiresAt });
        } catch (err) {
          logSafeApiError('SECRET_LOCK CREATE ITEM', err);
          handleFirestorePermissionError(err, res, 'Gagal menyimpan item ke Firestore.');
        }
        return;
      }

      if ((method === 'PUT' || method === 'PATCH') && itemId) {
        if (!isValidSecretItemId(itemId)) {
          sendSecretJson(res, 400, { ok: false, error: 'ID item tidak valid.' });
          return;
        }
        const body = await readJsonBody(req).catch(() => null);
        const sanitized = sanitizeSecretItemInput(body?.item ?? body, itemId);
        if (!sanitized) {
          sendSecretJson(res, 400, { ok: false, error: 'Format pembaruan item tidak valid.' });
          return;
        }
        try {
          const updated = await updateSecretItemInFirestore(itemId, sanitized);
          if (!updated) {
            const saved = await saveSecretItemToFirestore(sanitized);
            sendSecretJson(res, 200, { ok: true, item: saved, expiresAt: active.session.expiresAt });
            return;
          }
          sendSecretJson(res, 200, { ok: true, item: updated, expiresAt: active.session.expiresAt });
        } catch (err) {
          logSafeApiError('SECRET_LOCK UPDATE ITEM', err);
          handleFirestorePermissionError(err, res, 'Gagal memperbarui item di Firestore.');
        }
        return;
      }

      if (method === 'DELETE' && itemId) {
        if (!isValidSecretItemId(itemId)) {
          sendSecretJson(res, 400, { ok: false, error: 'ID item tidak valid.' });
          return;
        }
        try {
          await deleteSecretItemFromFirestore(itemId);
          sendSecretJson(res, 200, { ok: true, deletedId: itemId, expiresAt: active.session.expiresAt });
        } catch (err) {
          logSafeApiError('SECRET_LOCK DELETE ITEM', err);
          handleFirestorePermissionError(err, res, 'Gagal menghapus item dari Firestore.');
        }
        return;
      }

      if (method === 'DELETE' && !itemId) {
        try {
          const count = await clearAllSecretItemsFromFirestore();
          sendSecretJson(res, 200, { ok: true, deletedCount: count, expiresAt: active.session.expiresAt });
        } catch (err) {
          logSafeApiError('SECRET_LOCK CLEAR ITEMS', err);
          handleFirestorePermissionError(err, res, 'Gagal membersihkan koleksi secret_items.');
        }
        return;
      }

      sendSecretJson(res, 405, { ok: false, error: 'Method tidak diizinkan.' });
      return;
    }

    sendSecretJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    logSafeApiError('SECRET_LOCK API ERROR', err);
    sendSecretJson(res, 500, { ok: false, error: 'Terjadi kesalahan pada server.' });
  }
}
