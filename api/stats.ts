import type { ServerResponse } from 'http';
import {
  BlobStoreError,
  incrementStatsView,
  readStatsWithCache,
} from './_lib/blobJsonStore.js';
import {
  type ApiRequest,
  getQueryParam,
  logSafeApiError,
  readJsonBody,
  sendJson,
} from './_lib/httpHelpers.js';
import {
  buildCanonicalOtpAuthUri,
  createSetupSessionToken,
  createVaultSessionToken,
  formatSecretGroups,
  generateAndStoreBackupCodes,
  generateQrCodeDataUrl,
  getConfiguredAdminSetupPassword,
  getConfiguredTotpSecret,
  getOrCreateSetupDraftSecret,
  getOtpPublicStatus,
  getRateLimitStatus,
  readEncryptedVaultFromBackend,
  saveEncryptedVaultToBackend,
  verifyAdminSetupPassword,
  verifyOtpOrBackupCode,
  verifySetupSessionToken,
  verifyTotpAgainstSecret,
  verifyVaultSessionToken,
} from './_lib/otpService.js';
import mediaCacheHandler from './_lib/mediaCacheHandler.js';
import secretLockHandler from './_lib/secretLockHandler.js';

function getClientRateKey(req: ApiRequest, scope: string): string {
  const fwd = req.headers['x-forwarded-for'];
  const rawIp = Array.isArray(fwd) ? fwd[0] : String(fwd || req.socket?.remoteAddress || 'local');
  const ip = rawIp.split(',')[0].trim().slice(0, 64) || 'local';
  return `${scope}:${ip}`;
}

function getBearerToken(req: ApiRequest): string | null {
  const auth = req.headers['authorization'] || req.headers['x-otp-setup-token'];
  const val = Array.isArray(auth) ? auth[0] : auth;
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

async function handleOtpRequest(req: ApiRequest, res: ServerResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const urlPath = (req.url || '').split('?')[0].replace(/\/+$/, '');
  const action =
    getQueryParam(req, 'action') ||
    (urlPath.startsWith('/api/otp/') ? urlPath.slice('/api/otp/'.length) : 'status');

  // Always prevent caching of any OTP response
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');

  try {
    // 1. Public non-sensitive status
    if (action === 'status' && (method === 'GET' || method === 'HEAD')) {
      const status = await getOtpPublicStatus();
      if (method === 'HEAD') {
        res.statusCode = 200;
        res.end();
        return;
      }
      sendJson(res, 200, status);
      return;
    }

    // 2. Server-side OTP or single-use backup code verification
    if (action === 'verify' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => ({}));
      const mode = body?.mode === 'backup' ? 'backup' : 'totp';
      const rawCode = body?.code ?? body?.token ?? '';
      const clientTimeMs = typeof body?.clientTimeMs === 'number' ? body.clientTimeMs : undefined;
      const result = await verifyOtpOrBackupCode({
        rawCode,
        mode,
        clientTimeMs,
        rateLimitKey: getClientRateKey(req, 'verify'),
      });
      if (result.ok === false) {
        const fail = result as Extract<typeof result, { ok: false }>;
        sendJson(res, fail.statusCode, {
          ok: false,
          code: fail.code,
          error: fail.error,
          retryAfterSec: fail.retryAfterSec,
          clockOffsetSec: fail.clockOffsetSec,
          serverTimeMs: fail.serverTimeMs,
        });
        return;
      }
      const vaultSession = createVaultSessionToken();
      sendJson(res, 200, {
        ...result,
        vaultToken: vaultSession.token,
        vaultExpiresAt: vaultSession.expiresAt,
      });
      return;
    }

    // 3. Unlock /setup-otp when TOTP_SECRET is already configured (via ADMIN_SETUP_PASSWORD or valid current OTP/backup code)
    if (action === 'setup-auth' && method === 'POST') {
      const configuredSecret = getConfiguredTotpSecret();
      if (!configuredSecret) {
        // First-time setup does not require unlocking
        const issued = createSetupSessionToken();
        sendJson(res, 200, { ok: true, mode: 'initial', ...issued });
        return;
      }

      const rateKey = getClientRateKey(req, 'setup-auth');
      const limit = getRateLimitStatus(rateKey);
      if (limit.blocked) {
        sendJson(res, 429, {
          ok: false,
          error: `Terlalu banyak percobaan. Tunggu ${limit.retryAfterSec} detik.`,
        });
        return;
      }

      const body = await readJsonBody(req).catch(() => ({}));
      const methodUsed = body?.method === 'otp' ? 'otp' : body?.method === 'backup' ? 'backup' : 'password';

      if (methodUsed === 'password') {
        const hasAdminEnv = Boolean(getConfiguredAdminSetupPassword());
        if (!hasAdminEnv) {
          sendJson(res, 503, {
            ok: false,
            code: 'ADMIN_PASSWORD_UNSET',
            error:
              'ADMIN_SETUP_PASSWORD belum diatur di panel Secrets server. Atur ADMIN_SETUP_PASSWORD atau verifikasi dengan kode OTP/cadangan aktif.',
          });
          return;
        }
        if (!verifyAdminSetupPassword(String(body?.password || ''))) {
          console.warn('[OTP_SETUP_AUTH] Password admin /setup-otp salah.', {
            at: new Date().toISOString(),
          });
          sendJson(res, 401, {
            ok: false,
            code: 'INVALID_PASSWORD',
            error: 'Password admin salah.',
          });
          return;
        }
        const issued = createSetupSessionToken();
        console.info('[OTP_SETUP_AUTH] Akses /setup-otp dibuka dengan password admin.', {
          at: new Date().toISOString(),
        });
        sendJson(res, 200, { ok: true, mode: 'password', ...issued });
        return;
      }

      // Allow unlocking /setup-otp with a valid current 6-digit OTP or single-use backup code
      const verified = await verifyOtpOrBackupCode({
        rawCode: body?.code ?? '',
        mode: methodUsed === 'backup' ? 'backup' : 'totp',
        clientTimeMs: typeof body?.clientTimeMs === 'number' ? body.clientTimeMs : undefined,
        rateLimitKey: rateKey,
      });
      if (verified.ok === false) {
        const fail = verified as Extract<typeof verified, { ok: false }>;
        sendJson(res, fail.statusCode, {
          ok: false,
          code: fail.code,
          error: fail.error,
        });
        return;
      }
      const issued = createSetupSessionToken();
      sendJson(res, 200, { ok: true, mode: verified.method, ...issued });
      return;
    }

    // 4. Reveal QR code + Base32 secret (ONLY if unconfigured OR valid short-lived admin setup token)
    if (action === 'setup-data' && (method === 'GET' || method === 'POST')) {
      const configuredSecret = getConfiguredTotpSecret();
      const hasValidSetupToken = verifySetupSessionToken(getBearerToken(req));
      const body = method === 'POST' ? await readJsonBody(req).catch(() => ({})) : {};

      if (configuredSecret && !hasValidSetupToken) {
        sendJson(res, 401, {
          ok: false,
          code: 'SETUP_LOCKED',
          error: 'Halaman setup dikunci. Masukkan password admin atau kode OTP/cadangan aktif.',
        });
        return;
      }

      const isDraft = !configuredSecret;
      const secretToDisplay = isDraft
        ? getOrCreateSetupDraftSecret(Boolean(body?.rotate))
        : configuredSecret;
      const otpauthUri = buildCanonicalOtpAuthUri(secretToDisplay);
      const qrDataUrl = await generateQrCodeDataUrl(otpauthUri);
      const status = await getOtpPublicStatus();

      sendJson(res, 200, {
        ok: true,
        isDraft,
        secret: secretToDisplay,
        secretFormatted: formatSecretGroups(secretToDisplay),
        otpauthUri,
        qrDataUrl,
        issuer: status.issuer,
        label: status.label,
        algorithm: status.algorithm,
        digits: status.digits,
        period: status.period,
        window: status.window,
        hasBackupCodes: status.hasBackupCodes,
        remainingBackupCodes: status.remainingBackupCodes,
        serverTimeMs: Date.now(),
      });
      return;
    }

    // 5. Generate 8 single-use hashed backup codes (ONLY if unconfigured OR valid setup token)
    if (action === 'backup-codes' && method === 'POST') {
      const configuredSecret = getConfiguredTotpSecret();
      const hasValidSetupToken = verifySetupSessionToken(getBearerToken(req));

      if (configuredSecret && !hasValidSetupToken) {
        sendJson(res, 401, {
          ok: false,
          code: 'SETUP_LOCKED',
          error: 'Otorisasi diperlukan untuk membuat ulang kode cadangan.',
        });
        return;
      }

      const generated = await generateAndStoreBackupCodes();
      sendJson(res, 200, {
        ok: true,
        codes: generated.plainCodes,
        remainingCount: generated.remainingCount,
        updatedAt: generated.updatedAt,
      });
      return;
    }

    // 6. Test a 6-digit OTP inside /setup-otp (without unlocking Secret Lock)
    if (action === 'setup-test' && method === 'POST') {
      const configuredSecret = getConfiguredTotpSecret();
      const hasValidSetupToken = verifySetupSessionToken(getBearerToken(req));
      if (configuredSecret && !hasValidSetupToken) {
        sendJson(res, 401, {
          ok: false,
          code: 'SETUP_LOCKED',
          error: 'Buka kunci /setup-otp terlebih dahulu.',
        });
        return;
      }

      const body = await readJsonBody(req).catch(() => ({}));
      const targetSecret = configuredSecret || getOrCreateSetupDraftSecret(false);
      const check = verifyTotpAgainstSecret(
        targetSecret,
        body?.code ?? '',
        typeof body?.clientTimeMs === 'number' ? body.clientTimeMs : undefined
      );

      console.info('[OTP_SETUP_TEST] Uji kode OTP di /setup-otp.', {
        at: new Date().toISOString(),
        isDraft: !configuredSecret,
        inputDigitsLength: check.cleanedLength,
        matched: check.matched,
        clockOffsetSec: check.clockOffsetSec,
      });

      if (check.cleanedLength !== 6) {
        sendJson(res, 400, {
          ok: false,
          code: 'BAD_INPUT',
          error: 'Masukkan tepat 6 digit angka kode OTP.',
        });
        return;
      }

      if (check.matched) {
        sendJson(res, 200, {
          ok: true,
          delta: check.delta,
          isDraft: !configuredSecret,
          message: configuredSecret
            ? 'Kode OTP valid dan cocok dengan TOTP_SECRET di server!'
            : 'Kode OTP cocok dengan QR draft! Sekarang simpan TOTP_SECRET ini di panel Secrets lalu restart server.',
        });
        return;
      }

      const skewed =
        typeof check.wideMatchedDelta === 'number' ||
        (check.clockOffsetSec !== null && Math.abs(check.clockOffsetSec) > 60);
      sendJson(res, 400, {
        ok: false,
        code: skewed ? 'CLOCK_SKEW' : 'INVALID_CODE',
        error: skewed ? 'waktu server tidak sinkron' : 'kode salah',
      });
      return;
    }

    // 7. Authenticated encrypted Secret Lock vault storage (zero-knowledge AES-256-GCM ciphertext only)
    if (action === 'vault') {
      const hasValidVaultToken = verifyVaultSessionToken(getBearerToken(req));
      if (!hasValidVaultToken) {
        sendJson(res, 401, {
          ok: false,
          code: 'VAULT_LOCKED',
          error: 'Sesi Secret Lock belum terbuka atau sudah kedaluwarsa. Masukkan kode OTP terlebih dahulu.',
        });
        return;
      }

      if (method === 'GET' || method === 'HEAD') {
        const stored = await readEncryptedVaultFromBackend();
        if (method === 'HEAD') {
          res.statusCode = 200;
          res.end();
          return;
        }
        sendJson(res, 200, {
          ok: true,
          envelope: stored?.envelope ?? null,
          updatedAt: stored?.updatedAt ?? null,
          rev: stored?.rev ?? 0,
        });
        return;
      }

      if (method === 'PUT' || method === 'POST') {
        const body = await readJsonBody(req).catch(() => null);
        if (!body || typeof body !== 'object') {
          sendJson(res, 400, {
            ok: false,
            code: 'INVALID_BODY',
            error: 'Body JSON tidak valid.',
          });
          return;
        }
        const saved = await saveEncryptedVaultToBackend((body as any).envelope);
        if (saved.ok === false) {
          const fail = saved as Extract<typeof saved, { ok: false }>;
          sendJson(res, fail.statusCode, {
            ok: false,
            code: fail.code,
            error: fail.error,
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          updatedAt: saved.updatedAt,
          rev: saved.rev,
          persistedToCloud: saved.persistedToCloud,
        });
        return;
      }

      sendJson(res, 405, { ok: false, error: 'Method tidak diizinkan. Gunakan GET, PUT, atau POST.' });
      return;
    }

    sendJson(res, 404, { error: 'Endpoint OTP tidak ditemukan.' });
  } catch (err: any) {
    logSafeApiError('API OTP ERROR', err);
    sendJson(res, 500, { error: 'Gagal memproses permintaan OTP di server.' });
  }
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  const urlPath = (req.url || '').split('?')[0].replace(/\/+$/, '');
  const resource = getQueryParam(req, 'resource');
  if (resource === 'secret-lock' || urlPath === '/api/secret-lock' || urlPath.startsWith('/api/secret-lock/')) {
    await secretLockHandler(req, res);
    return;
  }
  if (resource === 'media-cache' || urlPath === '/api/media-cache') {
    await mediaCacheHandler(req, res);
    return;
  }
  if (resource === 'otp' || urlPath.startsWith('/api/otp')) {
    await handleOtpRequest(req, res);
    return;
  }

  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const { data, cached, cachedUntil } = await readStatsWithCache();
      sendJson(
        res,
        200,
        {
          totalViews: data.totalViews,
          dailyViews: data.dailyViews,
          updatedAt: data.updatedAt,
          cached,
          cachedUntil,
        },
        'public, max-age=60, s-maxage=300'
      );
      return;
    }

    if (method === 'POST') {
      const { data, cachedUntil } = await incrementStatsView();
      sendJson(res, 200, {
        success: true,
        totalViews: data.totalViews,
        dailyViews: data.dailyViews,
        updatedAt: data.updatedAt,
        cachedUntil,
      });
      return;
    }

    sendJson(res, 405, { error: 'Method tidak diizinkan. Gunakan GET atau POST.' });
  } catch (err: any) {
    const status = err instanceof BlobStoreError ? err.statusCode : 500;
    const code = err instanceof BlobStoreError ? err.code : 'STATS_ERROR';
    const message = err?.message || 'Gagal memproses data statistik di Vercel Blob.';
    logSafeApiError('API STATS ERROR', err);
    sendJson(res, status, { error: message, code });
  }
}
