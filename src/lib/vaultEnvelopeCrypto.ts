/**
 * Client-side Envelope Encryption Engine for Secret Lock.
 *
 * Security model:
 * - A random 256-bit Data Encryption Key (DEK) is generated once per vault using CSPRNG.
 * - Every Secret Lock item is encrypted directly with the DEK via AES-256-GCM and a fresh
 *   random 12-byte IV per encryption operation.
 * - The DEK is NEVER stored in plaintext anywhere (not in Firestore, not in localStorage,
 *   not in sessionStorage, not on disk).
 * - The DEK is ONLY stored wrapped (AES-256-GCM encrypted) using Key Encryption Keys (KEKs)
 *   derived via PBKDF2-SHA256 (>= 600,000 iterations) with random 16-byte salts from:
 *     1) The user's Secret Lock vault password
 *     2) A one-time random high-entropy Recovery Key (160-bit Crockford Base32)
 * - Password changes only unwrap and re-wrap the DEK; item ciphertexts are untouched.
 */

export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const MIN_PBKDF2_ITERATIONS = 600_000;
export const ENVELOPE_KEYRING_VERSION = 1;
export const ENVELOPE_ITEM_VERSION = 3;
export const MAX_PREVIOUS_WRAPS = 5;

export interface WrappedDekRecord {
  salt: string; // base64 (16 bytes)
  iv: string; // base64 (12 bytes)
  ct: string; // base64 (AES-256-GCM ciphertext + 16-byte tag)
  wrappedAt: string; // ISO timestamp
}

export interface PreviousWrappedDekRecord extends WrappedDekRecord {
  keyVersion: number;
  retiredAt: string; // ISO timestamp
}

export interface VaultKeyringData {
  version: number;
  keyVersion: number;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  dekFingerprint: string; // SHA-256 hex digest of raw DEK (integrity check only)
  passwordWrap: WrappedDekRecord;
  recoveryWrap: WrappedDekRecord;
  previousPasswordWraps: PreviousWrappedDekRecord[];
}

export interface EncryptedEnvelopePayload {
  encV: 3;
  iv: string; // base64 (12 bytes)
  ct: string; // base64 (AES-256-GCM ciphertext + 16-byte tag)
}

export interface BackupFileFormatV1 {
  format: 'alfreelnc-secret-lock-backup-v1';
  exportedAt: string;
  keyring: VaultKeyringData;
  items: Array<{
    id: string;
    encV: 3;
    iv: string;
    ct: string;
    keyVersion: number;
    revision: number;
    deletedAt: string | null;
    createdAt: string | null;
    updatedAt: string | null;
  }>;
}

const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RECOVERY_PREFIX = 'SLK';

function getSubtle(): SubtleCrypto {
  const g = typeof globalThis !== 'undefined' ? globalThis : undefined;
  const subtle = g?.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) tidak tersedia di lingkungan ini.');
  }
  return subtle;
}

function getRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const cleaned = String(b64 || '').trim();
  if (!cleaned) {
    throw new Error('Data base64 kosong.');
  }
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(cleaned, 'base64'));
  }
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Generates a 160-bit cryptographically random recovery key encoded in Crockford Base32:
 * Format: SLK-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX
 */
export function generateRecoveryKey(): string {
  const entropy = getRandomBytes(20); // 160 bits = 32 base32 chars
  let bits = 0;
  let value = 0;
  let encoded = '';

  for (let i = 0; i < entropy.length; i += 1) {
    value = (value << 8) | entropy[i];
    bits += 8;
    while (bits >= 5) {
      encoded += CROCKFORD_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    encoded += CROCKFORD_ALPHABET[(value << (5 - bits)) & 31];
  }
  const groups = encoded.match(/.{1,4}/g) || [encoded];
  return `${RECOVERY_PREFIX}-${groups.join('-')}`;
}

export function normalizeRecoveryKey(input: string): string {
  const raw = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const stripped = raw.startsWith(RECOVERY_PREFIX) ? raw.slice(RECOVERY_PREFIX.length) : raw;
  // Normalize visually ambiguous characters according to Crockford Base32
  return stripped.replace(/O/g, '0').replace(/[IL]/g, '1');
}

export function validatePasswordStrength(password: string): string | null {
  const trimmed = String(password || '');
  if (trimmed.length < 6) {
    return 'Password minimal 6 karakter.';
  }
  if (trimmed.length > 256) {
    return 'Password maksimal 256 karakter.';
  }
  return null;
}

export function generateRandomDek(): Uint8Array {
  return getRandomBytes(32); // 256-bit DEK
}

export async function computeDekFingerprint(rawDek: Uint8Array): Promise<string> {
  if (rawDek.byteLength !== 32) {
    throw new Error('Panjang DEK harus tepat 32 byte (256-bit).');
  }
  const subtle = getSubtle();
  const digest = await subtle.digest('SHA-256', toArrayBuffer(rawDek));
  return bytesToHex(new Uint8Array(digest));
}

async function importDekCryptoKey(rawDek: Uint8Array): Promise<CryptoKey> {
  if (rawDek.byteLength !== 32) {
    throw new Error('Panjang DEK tidak valid (harus 32 byte).');
  }
  const subtle = getSubtle();
  return subtle.importKey(
    'raw',
    toArrayBuffer(rawDek),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function deriveKekFromSecret(
  secret: string,
  salt: Uint8Array,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  if (!secret || typeof secret !== 'string') {
    throw new Error('Password atau recovery key tidak boleh kosong.');
  }
  if (!Number.isInteger(iterations) || iterations < MIN_PBKDF2_ITERATIONS) {
    throw new Error(`Iterasi PBKDF2 tidak memenuhi batas aman (minimal ${MIN_PBKDF2_ITERATIONS}).`);
  }
  const subtle = getSubtle();
  const encoded = new TextEncoder().encode(secret);
  const keyMaterial = await subtle.importKey(
    'raw',
    toArrayBuffer(encoded),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function wrapDekWithSecret(
  rawDek: Uint8Array,
  secret: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<WrappedDekRecord> {
  if (rawDek.byteLength !== 32) {
    throw new Error('DEK harus 32 byte sebelum dibungkus.');
  }
  const salt = getRandomBytes(16);
  const iv = getRandomBytes(12);
  const kek = await deriveKekFromSecret(secret, salt, iterations);
  const subtle = getSubtle();
  const ciphertext = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    kek,
    toArrayBuffer(rawDek)
  );
  return {
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
    wrappedAt: new Date().toISOString(),
  };
}

export async function unwrapDekWithSecret(
  wrapped: WrappedDekRecord,
  secret: string,
  iterations: number,
  expectedFingerprint?: string
): Promise<Uint8Array> {
  if (!wrapped || typeof wrapped.salt !== 'string' || typeof wrapped.iv !== 'string' || typeof wrapped.ct !== 'string') {
    throw new Error('Struktur pembungkus DEK tidak valid.');
  }
  const salt = base64ToBytes(wrapped.salt);
  const iv = base64ToBytes(wrapped.iv);
  const ct = base64ToBytes(wrapped.ct);
  if (salt.byteLength < 16 || iv.byteLength !== 12 || ct.byteLength < 32) {
    throw new Error('Parameter kriptografi pembungkus DEK rusak.');
  }
  const kek = await deriveKekFromSecret(secret, salt, iterations);
  const subtle = getSubtle();
  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      kek,
      toArrayBuffer(ct)
    );
  } catch {
    throw new Error('Password atau recovery key salah — DEK gagal dibuka.');
  }
  const rawDek = new Uint8Array(plainBuffer);
  if (rawDek.byteLength !== 32) {
    throw new Error('Hasil pembukaan DEK tidak valid.');
  }
  if (expectedFingerprint) {
    const actualFp = await computeDekFingerprint(rawDek);
    if (actualFp !== expectedFingerprint) {
      throw new Error('Verifikasi integritas DEK gagal (fingerprint tidak cocok).');
    }
  }
  return rawDek;
}

/**
 * First-time vault setup: creates a fresh 256-bit DEK and a random Recovery Key,
 * wraps the DEK with both password and recovery key, and self-verifies both wraps.
 */
export async function createNewVaultKeyring(
  password: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<{
  keyring: VaultKeyringData;
  rawDek: Uint8Array;
  recoveryKey: string;
}> {
  const pwErr = validatePasswordStrength(password);
  if (pwErr) throw new Error(pwErr);

  const rawDek = generateRandomDek();
  const recoveryKey = generateRecoveryKey();
  const normalizedRecovery = normalizeRecoveryKey(recoveryKey);
  const dekFingerprint = await computeDekFingerprint(rawDek);

  const passwordWrap = await wrapDekWithSecret(rawDek, password, iterations);
  const recoveryWrap = await wrapDekWithSecret(rawDek, normalizedRecovery, iterations);

  // Self-verify both wraps before returning so a broken wrap can never be persisted
  await unwrapDekWithSecret(passwordWrap, password, iterations, dekFingerprint);
  await unwrapDekWithSecret(recoveryWrap, normalizedRecovery, iterations, dekFingerprint);

  const keyring: VaultKeyringData = {
    version: ENVELOPE_KEYRING_VERSION,
    keyVersion: 1,
    kdf: 'PBKDF2-SHA256',
    iterations,
    dekFingerprint,
    passwordWrap,
    recoveryWrap,
    previousPasswordWraps: [],
  };

  return { keyring, rawDek, recoveryKey };
}

/**
 * Attempts to unlock the DEK with the vault password.
 * Checks current passwordWrap first; if it fails, falls back to previousPasswordWraps
 * (so a rotation interrupted mid-flight never locks out the user).
 */
export async function unlockDekWithPassword(
  keyring: VaultKeyringData,
  password: string
): Promise<{ rawDek: Uint8Array; usedPreviousWrap: boolean }> {
  try {
    const rawDek = await unwrapDekWithSecret(
      keyring.passwordWrap,
      password,
      keyring.iterations,
      keyring.dekFingerprint
    );
    return { rawDek, usedPreviousWrap: false };
  } catch (primaryErr) {
    const prevList = Array.isArray(keyring.previousPasswordWraps)
      ? keyring.previousPasswordWraps
      : [];
    for (const prevWrap of prevList) {
      try {
        const rawDek = await unwrapDekWithSecret(
          prevWrap,
          password,
          keyring.iterations,
          keyring.dekFingerprint
        );
        return { rawDek, usedPreviousWrap: true };
      } catch {
        // continue checking older wraps
      }
    }
    throw primaryErr instanceof Error
      ? primaryErr
      : new Error('Password salah — DEK gagal dibuka.');
  }
}

export async function unlockDekWithRecoveryKey(
  keyring: VaultKeyringData,
  recoveryKeyInput: string
): Promise<Uint8Array> {
  const normalized = normalizeRecoveryKey(recoveryKeyInput);
  if (normalized.length < 16) {
    throw new Error('Format recovery key tidak lengkap.');
  }
  return unwrapDekWithSecret(
    keyring.recoveryWrap,
    normalized,
    keyring.iterations,
    keyring.dekFingerprint
  );
}

/**
 * Builds a rotated passwordWrap while keeping the old wrap inside previousPasswordWraps.
 * Self-verifies the new wrap can decrypt back to the exact same DEK before returning.
 */
export async function preparePasswordRotation(
  currentKeyring: VaultKeyringData,
  rawDek: Uint8Array,
  newPassword: string
): Promise<VaultKeyringData> {
  const pwErr = validatePasswordStrength(newPassword);
  if (pwErr) throw new Error(pwErr);

  const fpCheck = await computeDekFingerprint(rawDek);
  if (fpCheck !== currentKeyring.dekFingerprint) {
    throw new Error('DEK aktif tidak cocok dengan keyring Firestore.');
  }

  const iterations = Math.max(MIN_PBKDF2_ITERATIONS, currentKeyring.iterations || DEFAULT_PBKDF2_ITERATIONS);
  const newPasswordWrap = await wrapDekWithSecret(rawDek, newPassword, iterations);

  // Critical safety check: prove the new wrap unwraps back to the exact same DEK
  await unwrapDekWithSecret(
    newPasswordWrap,
    newPassword,
    iterations,
    currentKeyring.dekFingerprint
  );

  const retiredEntry: PreviousWrappedDekRecord = {
    ...currentKeyring.passwordWrap,
    keyVersion: currentKeyring.keyVersion,
    retiredAt: new Date().toISOString(),
  };
  const nextPrev = [
    retiredEntry,
    ...(Array.isArray(currentKeyring.previousPasswordWraps)
      ? currentKeyring.previousPasswordWraps
      : []),
  ].slice(0, MAX_PREVIOUS_WRAPS);

  return {
    ...currentKeyring,
    keyVersion: currentKeyring.keyVersion + 1,
    iterations,
    passwordWrap: newPasswordWrap,
    previousPasswordWraps: nextPrev,
  };
}

/**
 * Generates a brand new Recovery Key and wraps the SAME DEK with it.
 * Self-verifies the new wrap before returning.
 */
export async function prepareRecoveryKeyRotation(
  currentKeyring: VaultKeyringData,
  rawDek: Uint8Array
): Promise<{ nextKeyring: VaultKeyringData; recoveryKey: string }> {
  const fpCheck = await computeDekFingerprint(rawDek);
  if (fpCheck !== currentKeyring.dekFingerprint) {
    throw new Error('DEK aktif tidak cocok dengan keyring Firestore.');
  }
  const iterations = Math.max(MIN_PBKDF2_ITERATIONS, currentKeyring.iterations || DEFAULT_PBKDF2_ITERATIONS);
  const recoveryKey = generateRecoveryKey();
  const normalizedRecovery = normalizeRecoveryKey(recoveryKey);
  const recoveryWrap = await wrapDekWithSecret(rawDek, normalizedRecovery, iterations);

  await unwrapDekWithSecret(
    recoveryWrap,
    normalizedRecovery,
    iterations,
    currentKeyring.dekFingerprint
  );

  return {
    recoveryKey,
    nextKeyring: {
      ...currentKeyring,
      iterations,
      recoveryWrap,
    },
  };
}

/**
 * Encrypts a JSON-serializable object using the DEK via AES-256-GCM with a fresh random 12-byte IV.
 */
export async function encryptItemWithDek<T>(
  rawDek: Uint8Array,
  payload: T
): Promise<EncryptedEnvelopePayload> {
  const key = await importDekCryptoKey(rawDek);
  const iv = getRandomBytes(12); // Fresh random IV per item
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const subtle = getSubtle();
  const cipherBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintext)
  );
  const ctBase64 = bytesToBase64(new Uint8Array(cipherBuffer));
  if (ctBase64.length > 950_000) {
    throw new Error(
      'Ukuran data terenkripsi item melebihi batas 950 KB Firestore. Kurangi ukuran gambar/teks inline.'
    );
  }
  return {
    encV: ENVELOPE_ITEM_VERSION,
    iv: bytesToBase64(iv),
    ct: ctBase64,
  };
}

/**
 * Decrypts an encV: 3 item payload using the DEK via AES-256-GCM.
 * Never throws silently — caller must handle failures without deleting data.
 */
export async function decryptItemWithDek<T>(
  rawDek: Uint8Array,
  envelope: { encV: number; iv: string; ct: string }
): Promise<T> {
  if (!envelope || envelope.encV !== ENVELOPE_ITEM_VERSION) {
    throw new Error(`Versi amplop tidak didukung (encV=${String(envelope?.encV)}).`);
  }
  const key = await importDekCryptoKey(rawDek);
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  if (iv.byteLength !== 12 || ct.byteLength < 16) {
    throw new Error('IV atau ciphertext item tidak valid.');
  }
  const subtle = getSubtle();
  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ct)
    );
  } catch {
    throw new Error('Dekripsi item gagal — data mungkin rusak atau kunci tidak cocok.');
  }
  const text = new TextDecoder().decode(plainBuffer);
  return JSON.parse(text) as T;
}

export function isValidWrappedDekRecord(w: unknown): w is WrappedDekRecord {
  if (!w || typeof w !== 'object') return false;
  const r = w as Record<string, unknown>;
  return (
    typeof r.salt === 'string' &&
    r.salt.length >= 16 &&
    r.salt.length <= 200 &&
    typeof r.iv === 'string' &&
    r.iv.length >= 12 &&
    r.iv.length <= 100 &&
    typeof r.ct === 'string' &&
    r.ct.length >= 32 &&
    r.ct.length <= 500 &&
    typeof r.wrappedAt === 'string' &&
    r.wrappedAt.length >= 1 &&
    r.wrappedAt.length <= 64
  );
}

export function isValidPreviousWrappedDekRecord(w: unknown): w is PreviousWrappedDekRecord {
  if (!isValidWrappedDekRecord(w)) return false;
  const r = w as unknown as Record<string, unknown>;
  return (
    typeof r.keyVersion === 'number' &&
    Number.isInteger(r.keyVersion) &&
    r.keyVersion >= 1 &&
    typeof r.retiredAt === 'string' &&
    r.retiredAt.length >= 1 &&
    r.retiredAt.length <= 64
  );
}

export function isValidVaultKeyringData(raw: unknown): raw is VaultKeyringData {
  if (!raw || typeof raw !== 'object') return false;
  const d = raw as Record<string, unknown>;
  return (
    d.version === ENVELOPE_KEYRING_VERSION &&
    typeof d.keyVersion === 'number' &&
    Number.isInteger(d.keyVersion) &&
    d.keyVersion >= 1 &&
    d.kdf === 'PBKDF2-SHA256' &&
    typeof d.iterations === 'number' &&
    Number.isInteger(d.iterations) &&
    d.iterations >= MIN_PBKDF2_ITERATIONS &&
    typeof d.dekFingerprint === 'string' &&
    /^[a-f0-9]{64}$/i.test(d.dekFingerprint) &&
    isValidWrappedDekRecord(d.passwordWrap) &&
    isValidWrappedDekRecord(d.recoveryWrap) &&
    Array.isArray(d.previousPasswordWraps)
  );
}

export function validateBackupJson(raw: unknown): {
  ok: true;
  backup: BackupFileFormatV1;
} | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'File cadangan bukan objek JSON yang valid.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.format !== 'alfreelnc-secret-lock-backup-v1') {
    return {
      ok: false,
      error: 'Format file cadangan tidak dikenali (harus alfreelnc-secret-lock-backup-v1).',
    };
  }
  if (!isValidVaultKeyringData(obj.keyring)) {
    return { ok: false, error: 'Keyring terenkripsi di file cadangan tidak valid atau rusak.' };
  }
  if (!Array.isArray(obj.items)) {
    return { ok: false, error: 'Daftar item di file cadangan tidak valid.' };
  }
  const sanitizedItems: BackupFileFormatV1['items'] = [];
  for (let i = 0; i < obj.items.length; i += 1) {
    const it = obj.items[i] as Record<string, unknown>;
    if (
      !it ||
      typeof it !== 'object' ||
      typeof it.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,120}$/.test(it.id) ||
      it.encV !== ENVELOPE_ITEM_VERSION ||
      typeof it.iv !== 'string' ||
      it.iv.length < 12 ||
      typeof it.ct !== 'string' ||
      it.ct.length < 16 ||
      typeof it.keyVersion !== 'number' ||
      !Number.isFinite(it.keyVersion) ||
      typeof it.revision !== 'number' ||
      !Number.isFinite(it.revision)
    ) {
      return {
        ok: false,
        error: `Item cadangan pada indeks #${i} tidak valid atau rusak.`,
      };
    }
    const deletedAtRaw =
      typeof it.deletedAt === 'string' && it.deletedAt.trim() && Number.isFinite(Date.parse(it.deletedAt))
        ? it.deletedAt.trim()
        : null;
    sanitizedItems.push({
      id: it.id,
      encV: 3,
      iv: it.iv,
      ct: it.ct,
      keyVersion: Math.min(1_000_000, Math.max(1, Math.trunc(it.keyVersion))),
      revision: Math.min(1_000_000, Math.max(1, Math.trunc(it.revision))),
      deletedAt: deletedAtRaw,
      createdAt: typeof it.createdAt === 'string' ? it.createdAt : null,
      updatedAt: typeof it.updatedAt === 'string' ? it.updatedAt : null,
    });
  }

  const sanitizedKeyring: VaultKeyringData = {
    ...obj.keyring,
    dekFingerprint: obj.keyring.dekFingerprint.toLowerCase(),
    previousPasswordWraps: obj.keyring.previousPasswordWraps
      .filter((w): w is PreviousWrappedDekRecord => isValidPreviousWrappedDekRecord(w))
      .slice(0, MAX_PREVIOUS_WRAPS),
  };

  return {
    ok: true,
    backup: {
      format: 'alfreelnc-secret-lock-backup-v1',
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      keyring: sanitizedKeyring,
      items: sanitizedItems,
    },
  };
}
