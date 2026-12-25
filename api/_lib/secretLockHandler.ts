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
  decryptSecretItemDoc,
  encryptSecretItemDoc,
  getSecretItemEncryptionVersion,
  isSecretItemEncryptionEnabled,
  isValidSecretItemId,
  type EncryptedSecretItemDoc,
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

function sendEncryptionUnavailable(res: ServerResponse): void {
  sendSecretJson(res, 503, {
    ok: false,
    code: 'ENCRYPTION_NOT_CONFIGURED',
    error: 'ADMIN_USERNAME dan ADMIN_PASSWORD_HASH wajib dikonfigurasi untuk enkripsi data Secret Lock.',
  });
}

const LEGACY_PBKDF2_ITERATIONS = 120_000;
const LEGACY_PBKDF2_FALLBACK_ITERATIONS = 100_000;
const LEGACY_PRIORITY_ITERATIONS = [
  120_000,
  100_000,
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
const MAX_TOP_DIRECT_CANDIDATES = 10;
const LEGACY_DECRYPT_BUDGET_MS = 25_000;

export type LegacyEnvelopeSourceId = 'server' | 'localBlob' | 'localLinks';

export interface LegacySourceCheckReport {
  source: LegacyEnvelopeSourceId;
  present: boolean;
  rev?: number | null;
  updatedAt?: string | null;
  bytes?: number;
  testedCount: number;
  matched: boolean;
  matchedMode?: string | null;
  matchedIterations?: number | null;
  budgetExhausted: boolean;
  passesCompleted: string[];
}

export interface LegacyRecoveryResult {
  matchedAny: boolean;
  matchedIterations: number | null;
  matchedMode: string | null;
  recoveredRawItems: any[];
  testedCount: number;
  budgetExhausted: boolean;
  passesCompleted: string[];
  sourcesChecked: LegacySourceCheckReport[];
}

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

function parseEnvelopeParts(
  envelope: StoredVaultEnvelope | null | undefined
): { saltBuf: Buffer; ivBuf: Buffer; authTag: Buffer; ciphertext: Buffer; totalBytes: number } | null {
  if (!envelope || envelope.v !== 1 || !envelope.s || !envelope.iv || !envelope.ct) {
    return null;
  }
  try {
    const saltBuf = Buffer.from(envelope.s, 'base64');
    const ivBuf = Buffer.from(envelope.iv, 'base64');
    const ctFull = Buffer.from(envelope.ct, 'base64');
    if (saltBuf.length < 8 || ivBuf.length < 12 || ctFull.length <= 16) return null;
    return {
      saltBuf,
      ivBuf,
      authTag: ctFull.subarray(ctFull.length - 16),
      ciphertext: ctFull.subarray(0, ctFull.length - 16),
      totalBytes: saltBuf.length + ivBuf.length + ctFull.length,
    };
  } catch {
    return null;
  }
}

function tryAesGcmDecryptWithKey(
  parts: { ivBuf: Buffer; authTag: Buffer; ciphertext: Buffer },
  key: Buffer
): { items: any[]; updatedAt?: string } | null {
  if (key.length !== 32) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, parts.ivBuf);
    decipher.setAuthTag(parts.authTag);
    const plaintext = Buffer.concat([decipher.update(parts.ciphertext), decipher.final()]).toString('utf-8');
    const parsed = JSON.parse(plaintext);
    return extractItemsFromDecryptedPayload(parsed);
  } catch {
    return null;
  }
}

function deriveRawKeyBuffer(material: string): { key: Buffer; mode: 'raw-hex' | 'raw-b64' } | null {
  const trimmed = material.trim();
  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    const buf = Buffer.from(trimmed, 'hex');
    if (buf.length === 32) return { key: buf, mode: 'raw-hex' };
  }
  if (/^[A-Za-z0-9+/=_-]{43,44}$/.test(trimmed)) {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.length % 4 === 0 ? normalized : normalized + '='.repeat(4 - (normalized.length % 4));
    const buf = Buffer.from(padded, 'base64');
    if (buf.length === 32) return { key: buf, mode: 'raw-b64' };
  }
  return null;
}

function derivePbkdf2Async(material: string, saltBuf: Buffer, iterations: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(material, saltBuf, iterations, 32, 'sha256', (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

function formatLegacySourceLabel(source: LegacyEnvelopeSourceId): string {
  if (source === 'server') return 'server';
  if (source === 'localBlob') return 'browser __sl_v1_blob';
  return 'browser __sl_v1_links';
}

export async function attemptLegacyEnvelopeRecovery(params: {
  sources: Array<{
    source: LegacyEnvelopeSourceId;
    envelope: StoredVaultEnvelope | null | undefined;
    rev?: number | null;
    updatedAt?: string | null;
  }>;
  candidates: string[];
  budgetMs?: number;
}): Promise<LegacyRecoveryResult> {
  const totalBudgetMs = typeof params.budgetMs === 'number' && params.budgetMs > 0 ? params.budgetMs : LEGACY_DECRYPT_BUDGET_MS;
  const startMs = Date.now();
  const overallDeadlineMs = startMs + totalBudgetMs;

  const sourcesChecked: LegacySourceCheckReport[] = [];
  const activeEntries = params.sources.filter((entry) => Boolean(parseEnvelopeParts(entry.envelope)));
  let remainingActive = activeEntries.length;

  let matchedAny = false;
  let matchedIterations: number | null = null;
  let matchedMode: string | null = null;
  let recoveredRawItems: any[] = [];
  let totalTestedCount = 0;
  let anyBudgetExhausted = false;
  const allPassesSet = new Set<string>();

  const uniqueCandidates = Array.from(new Set(params.candidates.filter((c) => typeof c === 'string' && c.length > 0)));
  const topDirectCandidates = uniqueCandidates.slice(0, MAX_TOP_DIRECT_CANDIDATES);
  const fallbackCandidates = uniqueCandidates.slice(0, MAX_LEGACY_CANDIDATES_FALLBACK);

  for (const entry of params.sources) {
    const parts = parseEnvelopeParts(entry.envelope);
    if (!parts) {
      sourcesChecked.push({
        source: entry.source,
        present: false,
        rev: entry.rev ?? null,
        updatedAt: entry.updatedAt ?? null,
        testedCount: 0,
        matched: false,
        budgetExhausted: false,
        passesCompleted: [],
      });
      continue;
    }

    const now = Date.now();
    const remainingTotalMs = Math.max(250, overallDeadlineMs - now);
    const shareMs = Math.max(250, Math.floor(remainingTotalMs / Math.max(1, remainingActive)));
    const envDeadlineMs = Math.min(overallDeadlineMs, now + shareMs);
    remainingActive -= 1;

    let envTested = 0;
    let envMatched = false;
    let envMatchedMode: string | null = null;
    let envMatchedIterations: number | null = null;
    let envBudgetExhausted = false;
    const envPasses: string[] = [];
    const testedPbkdf2Pairs = new Set<string>();

    const recordHit = (
      items: any[],
      mode: string,
      iterations: number | null
    ) => {
      envMatched = true;
      envMatchedMode = mode;
      envMatchedIterations = iterations;
      matchedAny = true;
      matchedMode = mode;
      matchedIterations = iterations;
      recoveredRawItems = [...recoveredRawItems, ...items];
    };

    // Pass A: Instant direct SHA-256 and raw 32-byte hex/base64 keys across ALL candidates (<2ms total)
    let rawKeyChecked = false;
    for (const candidate of uniqueCandidates) {
      envTested += 1;
      const shaKey = crypto.createHash('sha256').update(candidate, 'utf-8').digest();
      const shaHit = tryAesGcmDecryptWithKey(parts, shaKey);
      if (shaHit && Array.isArray(shaHit.items)) {
        recordHit(shaHit.items, 'sha256', 0);
        break;
      }
      const rawDerived = deriveRawKeyBuffer(candidate);
      if (rawDerived) {
        rawKeyChecked = true;
        envTested += 1;
        const rawHit = tryAesGcmDecryptWithKey(parts, rawDerived.key);
        if (rawHit && Array.isArray(rawHit.items)) {
          recordHit(rawHit.items, rawDerived.mode, 0);
          break;
        }
      }
    }
    envPasses.push('instant-sha256');
    allPassesSet.add('instant-sha256');
    if (rawKeyChecked) {
      envPasses.push('instant-raw-key');
      allPassesSet.add('instant-raw-key');
    }

    // Pass B: Test ALL 11 PBKDF2 iteration counts on the top direct candidates first
    if (!envMatched) {
      let topCompleted = true;
      outerTop: for (const iters of LEGACY_PRIORITY_ITERATIONS) {
        for (const candidate of topDirectCandidates) {
          if (Date.now() > envDeadlineMs) {
            envBudgetExhausted = true;
            topCompleted = false;
            break outerTop;
          }
          const pairKey = `${iters}:${candidate}`;
          if (testedPbkdf2Pairs.has(pairKey)) continue;
          testedPbkdf2Pairs.add(pairKey);
          envTested += 1;
          try {
            const key = await derivePbkdf2Async(candidate, parts.saltBuf, iters);
            const hit = tryAesGcmDecryptWithKey(parts, key);
            if (hit && Array.isArray(hit.items)) {
              recordHit(hit.items, `pbkdf2-${iters}`, iters);
              break outerTop;
            }
          } catch {
            // Skip malformed derivation
          }
        }
      }
      if (topCompleted && !envMatched) {
        envPasses.push('top-all-iterations');
        allPassesSet.add('top-all-iterations');
      }
    }

    // Pass C: Remaining candidates at standard 120,000 PBKDF2 iterations
    if (!envMatched && !envBudgetExhausted) {
      let pass120Completed = true;
      for (const candidate of uniqueCandidates) {
        if (Date.now() > envDeadlineMs) {
          envBudgetExhausted = true;
          pass120Completed = false;
          break;
        }
        const pairKey = `${LEGACY_PBKDF2_ITERATIONS}:${candidate}`;
        if (testedPbkdf2Pairs.has(pairKey)) continue;
        testedPbkdf2Pairs.add(pairKey);
        envTested += 1;
        try {
          const key = await derivePbkdf2Async(candidate, parts.saltBuf, LEGACY_PBKDF2_ITERATIONS);
          const hit = tryAesGcmDecryptWithKey(parts, key);
          if (hit && Array.isArray(hit.items)) {
            recordHit(hit.items, `pbkdf2-${LEGACY_PBKDF2_ITERATIONS}`, LEGACY_PBKDF2_ITERATIONS);
            break;
          }
        } catch {
          // Skip malformed derivation
        }
      }
      if (pass120Completed && !envMatched) {
        envPasses.push('pbkdf2-120k-full');
        allPassesSet.add('pbkdf2-120k-full');
      }
    }

    // Pass D: Priority candidates at 100,000 PBKDF2 iterations fallback
    if (!envMatched && !envBudgetExhausted) {
      let pass100Completed = true;
      for (const candidate of fallbackCandidates) {
        if (Date.now() > envDeadlineMs) {
          envBudgetExhausted = true;
          pass100Completed = false;
          break;
        }
        const pairKey = `${LEGACY_PBKDF2_FALLBACK_ITERATIONS}:${candidate}`;
        if (testedPbkdf2Pairs.has(pairKey)) continue;
        testedPbkdf2Pairs.add(pairKey);
        envTested += 1;
        try {
          const key = await derivePbkdf2Async(candidate, parts.saltBuf, LEGACY_PBKDF2_FALLBACK_ITERATIONS);
          const hit = tryAesGcmDecryptWithKey(parts, key);
          if (hit && Array.isArray(hit.items)) {
            recordHit(hit.items, `pbkdf2-${LEGACY_PBKDF2_FALLBACK_ITERATIONS}`, LEGACY_PBKDF2_FALLBACK_ITERATIONS);
            break;
          }
        } catch {
          // Skip malformed derivation
        }
      }
      if (pass100Completed && !envMatched) {
        envPasses.push('pbkdf2-100k-fallback');
        allPassesSet.add('pbkdf2-100k-fallback');
      }
    }

    totalTestedCount += envTested;
    if (envBudgetExhausted) anyBudgetExhausted = true;

    sourcesChecked.push({
      source: entry.source,
      present: true,
      rev: entry.rev ?? null,
      updatedAt: entry.updatedAt ?? null,
      bytes: parts.totalBytes,
      testedCount: envTested,
      matched: envMatched,
      matchedMode: envMatchedMode,
      matchedIterations: envMatchedIterations,
      budgetExhausted: envBudgetExhausted,
      passesCompleted: envPasses,
    });
  }

  return {
    matchedAny,
    matchedIterations,
    matchedMode,
    recoveredRawItems,
    testedCount: totalTestedCount,
    budgetExhausted: anyBudgetExhausted,
    passesCompleted: Array.from(allPassesSet),
    sourcesChecked,
  };
}

function buildHonestLegacyErrorMessage(params: {
  onlyServerAttempt: boolean;
  recovery: LegacyRecoveryResult;
  serverRev: number | null;
}): string {
  const { onlyServerAttempt, recovery, serverRev } = params;
  const presentSources = recovery.sourcesChecked.filter((s) => s.present);
  const absentSources = recovery.sourcesChecked.filter((s) => !s.present);

  const presentText = presentSources
    .map((s) => {
      const label = formatLegacySourceLabel(s.source);
      const meta =
        s.source === 'server'
          ? `revisi ${serverRev ?? '-'}`
          : `${Math.max(1, Math.round((s.bytes || 0) / 1024))} KB`;
      return `${label} (${meta}: ${s.testedCount} uji)`;
    })
    .join(', ');

  const absentText =
    absentSources.length > 0
      ? ` Tidak ditemukan: ${absentSources.map((s) => formatLegacySourceLabel(s.source)).join(', ')}.`
      : '';

  const passLabels: Record<string, string> = {
    'instant-sha256': 'SHA-256 langsung',
    'instant-raw-key': 'kunci raw hex/base64',
    'top-all-iterations': `${LEGACY_PRIORITY_ITERATIONS.length} variasi iterasi PBKDF2 pada kandidat utama`,
    'pbkdf2-120k-full': 'PBKDF2 120.000 pada seluruh variasi',
    'pbkdf2-100k-fallback': 'PBKDF2 100.000 pada kandidat prioritas',
  };
  const completedLabels = recovery.passesCompleted.map((p) => passLabels[p] || p).join(', ');

  if (recovery.budgetExhausted) {
    return `Waktu pemindaian habis setelah ${recovery.testedCount} pengujian pada ${presentText}.${absentText} Tahap yang tuntas: ${completedLabels || 'awal'}. Kombinasi tambahan belum sempat diuji seluruhnya — pastikan sandi/kunci lama tepat tanpa typo, atau cek apakah link sebenarnya ada di mirror lokal/Firestore encV 1/2.`;
  }

  if (onlyServerAttempt) {
    return `Sudah menguji tuntas ${recovery.testedCount} kombinasi kunci server (${completedLabels || 'semua tahap'}) pada ${presentText}.${absentText} Tidak ada yang cocok. Diperlukan sandi/kunci asli saat arsip AES-256-GCM tersebut dibuat.`;
  }

  return `Tidak ada kecocokan dari ${recovery.testedCount} pengujian tuntas (${completedLabels || 'semua tahap'}) pada ${presentText}.${absentText} Arsip AES-256-GCM membutuhkan kunci/sandi lama yang persis sama saat dibuat (perhatikan huruf besar/kecil dan simbol).`;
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
        backupCodesDoc: body?.backupCodesDoc,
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

      const codes = await loadActiveBackupCodes(result.updatedBackupCodesDoc ?? body?.backupCodesDoc).catch(() => []);
      sendSecretJson(res, 200, {
        ok: true,
        stage: 'full',
        method: result.method,
        expiresAt: upgraded.expiresAt,
        remainingBackupCodes:
          typeof result.remainingBackupCodes === 'number'
            ? result.remainingBackupCodes
            : codes.filter((c) => !c.used).length,
        ...(result.updatedBackupCodesDoc
          ? { updatedBackupCodesDoc: result.updatedBackupCodesDoc }
          : {}),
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

    // 5. Regenerate 8 single-use hashed backup codes (FULL session required; client persists via Web SDK)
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
        backupCodesDoc: generated.backupCodesDoc,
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

      const recovery = await attemptLegacyEnvelopeRecovery({
        sources: [
          {
            source: 'server',
            envelope: stored?.envelope,
            rev: stored?.rev ?? null,
            updatedAt: stored?.updatedAt ?? null,
          },
          {
            source: 'localBlob',
            envelope: localEnvelope,
          },
          {
            source: 'localLinks',
            envelope: localLinksEnvelope,
          },
        ],
        candidates,
        budgetMs: LEGACY_DECRYPT_BUDGET_MS,
      });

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
        matched: recovery.matchedAny,
        matchedMode: recovery.matchedMode,
        matchedIterations: recovery.matchedIterations,
        recoveredCount: recovery.recoveredRawItems.length,
        testedCount: recovery.testedCount,
        budgetExhausted: recovery.budgetExhausted,
        passesCompleted: recovery.passesCompleted,
        hasStoredEnvelope: Boolean(stored?.envelope),
        hasLocalEnvelope: Boolean(localEnvelope),
        hasLocalLinksEnvelope: Boolean(localLinksEnvelope),
        rev: envMeta?.rev ?? null,
        ctBytes: envMeta?.ctBytes ?? null,
      });

      if (!recovery.matchedAny) {
        if (!onlyServerAttempt && passphrase.trim()) {
          recordFailedAttempt(`sl:legacy:${clientIp}`);
        }
        sendSecretJson(res, onlyServerAttempt && autoTryServerKeys && !useLatestCredentials ? 200 : 400, {
          ok: false,
          code: 'NO_MATCHING_KEY',
          hasLegacyVault: Boolean(stored?.envelope),
          updatedAt: stored?.updatedAt ?? null,
          rev: stored?.rev ?? 0,
          testedDerivations: recovery.testedCount,
          budgetExhausted: recovery.budgetExhausted,
          passesCompleted: recovery.passesCompleted,
          sourcesChecked: recovery.sourcesChecked,
          envelopeMeta: envMeta,
          error: buildHonestLegacyErrorMessage({
            onlyServerAttempt,
            recovery,
            serverRev: stored?.rev ?? null,
          }),
        });
        return;
      }

      if (!onlyServerAttempt) {
        clearFailedAttempts(`sl:legacy:${clientIp}`);
      }

      const dedupedById = new Map<string, SecretItemRecord>();
      for (const rawItem of recovery.recoveredRawItems) {
        const sanitized = sanitizeSecretItemInput(rawItem);
        if (!sanitized) continue;
        if (!dedupedById.has(sanitized.id)) {
          dedupedById.set(sanitized.id, sanitized);
        }
      }
      const recoveredItems = Array.from(dedupedById.values());

      // Encrypt recovered items server-side for backward compatibility ONLY if client does not skip legacy encV 1/2 write.
      const skipLegacyEncrypt = body?.skipLegacyEncrypt === true;
      const encryptedWithNewHash = !skipLegacyEncrypt && isSecretItemEncryptionEnabled();
      const encryptedEntries: Array<{
        id: string;
        item: SecretItemRecord;
        doc: EncryptedSecretItemDoc;
      }> = [];
      if (encryptedWithNewHash) {
        const nowIso = new Date().toISOString();
        for (const rec of recoveredItems) {
          const payload: SecretItemRecord = {
            ...rec,
            createdAt: rec.createdAt || nowIso,
            updatedAt: nowIso,
          };
          encryptedEntries.push({
            id: payload.id,
            item: payload,
            doc: encryptSecretItemDoc(payload),
          });
        }
      }

      const sortedItems = [...recoveredItems].sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      );

      sendSecretJson(res, 200, {
        ok: true,
        items: sortedItems,
        encryptedEntries,
        recoveredCount: sortedItems.length,
        encryptedWithNewHash,
        matchedMode: recovery.matchedMode,
        matchedIterations: recovery.matchedIterations,
        testedDerivations: recovery.testedCount,
        budgetExhausted: recovery.budgetExhausted,
        passesCompleted: recovery.passesCompleted,
        sourcesChecked: recovery.sourcesChecked,
      });
      return;
    }

    // 6. Pure crypto & session gate endpoints for client-side Firebase Web SDK CRUD (FULL session strictly required)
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

      const itemSub = subPath.startsWith('items/')
        ? decodeURIComponent(subPath.slice('items/'.length)).trim()
        : '';

      // 6a. Decrypt raw Firestore documents fetched on the client via Firebase Web SDK
      if (method === 'POST' && itemSub === 'decrypt') {
        const body = await readJsonBody(req).catch(() => null);
        const rawDocs = Array.isArray(body?.docs) ? body.docs : [];
        const items: SecretItemRecord[] = [];
        const reencryptDocs: Array<{ id: string; doc: EncryptedSecretItemDoc }> = [];
        const encryptionVersion = getSecretItemEncryptionVersion();
        let undecryptableCount = 0;

        for (const entry of rawDocs.slice(0, 500)) {
          const docId = String(entry?.id || '').trim();
          const data = entry?.data;
          if (!isValidSecretItemId(docId) || !data || typeof data !== 'object') continue;
          const decoded = decryptSecretItemDoc(docId, data as Record<string, any>);
          if (decoded.decryptFailed) {
            undecryptableCount += 1;
            continue;
          }
          if (decoded.item) {
            items.push(decoded.item);
            if (decoded.needsReencrypt && encryptionVersion > 0) {
              try {
                reencryptDocs.push({
                  id: decoded.item.id,
                  doc: encryptSecretItemDoc(decoded.item),
                });
              } catch (err) {
                logSafeApiError('SECRET_LOCK REENCRYPT PREP', err);
              }
            }
          }
        }

        items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        sendSecretJson(res, 200, {
          ok: true,
          items,
          reencryptDocs,
          encryptedAtRest: encryptionVersion > 0,
          encryptionVersion,
          undecryptableCount,
          expiresAt: active.session.expiresAt,
        });
        return;
      }

      // 6b. Sanitize & AES-256-GCM encrypt single or multiple items for client Firebase Web SDK write
      if (method === 'POST' && itemSub === 'encrypt') {
        if (!isSecretItemEncryptionEnabled()) {
          sendEncryptionUnavailable(res);
          return;
        }
        const body = await readJsonBody(req).catch(() => null);
        const nowIso = new Date().toISOString();

        if (Array.isArray(body?.items)) {
          const entries: Array<{
            id: string;
            item: SecretItemRecord;
            doc: EncryptedSecretItemDoc;
          }> = [];
          for (const rawItem of body.items.slice(0, 500)) {
            const sanitized = sanitizeSecretItemInput(rawItem);
            if (!sanitized) continue;
            const payload: SecretItemRecord = {
              ...sanitized,
              createdAt: sanitized.createdAt || nowIso,
              updatedAt: nowIso,
            };
            entries.push({
              id: payload.id,
              item: payload,
              doc: encryptSecretItemDoc(payload),
            });
          }
          sendSecretJson(res, 200, {
            ok: true,
            entries,
            expiresAt: active.session.expiresAt,
          });
          return;
        }

        const forcedId =
          typeof body?.id === 'string' && isValidSecretItemId(body.id.trim())
            ? body.id.trim()
            : undefined;
        const sanitized = sanitizeSecretItemInput(body?.item ?? body, forcedId);
        if (!sanitized) {
          sendSecretJson(res, 400, { ok: false, error: 'Format item tidak valid.' });
          return;
        }
        const payload: SecretItemRecord = {
          ...sanitized,
          createdAt: sanitized.createdAt || nowIso,
          updatedAt: nowIso,
        };
        const encryptedDoc = encryptSecretItemDoc(payload);
        sendSecretJson(res, 200, {
          ok: true,
          item: payload,
          doc: encryptedDoc,
          expiresAt: active.session.expiresAt,
        });
        return;
      }

      // Direct server-side Firestore CRUD endpoints are retired on Starter Tier projects.
      sendSecretJson(res, 410, {
        ok: false,
        code: 'USE_CLIENT_SDK',
        error: 'Akses Firestore dipindahkan ke Firebase Web SDK di sisi klien.',
      });
      return;
    }

    sendSecretJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    logSafeApiError('SECRET_LOCK API ERROR', err);
    sendSecretJson(res, 500, { ok: false, error: 'Terjadi kesalahan pada server.' });
  }
}
