// Isolated Secret Lock Vault — Zero connection to public site, Firestore, Vercel Blob, or /api/*
// Uses Web Crypto (SHA-256 gate verification, PBKDF2 + AES-256-GCM encrypted storage, RFC 6238 TOTP 2FA).

export type SocialPlatform = 'instagram' | 'threads' | 'x' | 'website';

export interface SecretVaultItem {
  id: string;
  imageUrl: string;
  sourceUrl: string;
  platform: SocialPlatform;
  accountName: string;
  hostname: string;
  title: string;
  note: string;
  createdAt: string;
}

export interface SecretVaultPayload {
  version: 1;
  totpSecret: string;
  items: SecretVaultItem[];
  updatedAt: string;
}

interface EncryptedEnvelope {
  v: 1;
  s: string; // base64 PBKDF2 salt
  iv: string; // base64 AES-GCM IV
  ct: string; // base64 AES-GCM ciphertext
}

const VAULT_STORAGE_KEY = '__sl_v1_blob';
const GATE_SALT = 'sl_v1_9a4f7c2e8b1d';
const EXPECTED_U_HASH = 'd56878b72514edcee3eddcc5cd5ad3c94f23a1177002e7a30f1e1fb031832ed2';
const EXPECTED_P_HASH = '6a9189a36394a96894b3d42c6ec8f2695136d95ea884e585895f4a3c467aee1d';
const PBKDF2_ITERATIONS = 120_000;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return toHex(digest);
}

/** Verify the special Secret Lock entry credential without storing plaintext credentials in code. */
export async function verifySecretGate(rawUser: string, rawPass: string): Promise<boolean> {
  const u = rawUser.trim().toLowerCase();
  const p = rawPass.trim();
  if (!u || !p) return false;
  try {
    const [uHash, pHash] = await Promise.all([
      sha256Hex(`${GATE_SALT}:u:${u}`),
      sha256Hex(`${GATE_SALT}:p:${p}`),
    ]);
    return timingSafeEqualHex(uHash, EXPECTED_U_HASH) && timingSafeEqualHex(pHash, EXPECTED_P_HASH);
  } catch {
    return false;
  }
}

/** Derive a deterministic passphrase token held ONLY in React memory during an active unlock flow. */
export async function deriveSessionMaterial(rawUser: string, rawPass: string): Promise<string> {
  return sha256Hex(`${GATE_SALT}:vault:${rawUser.trim().toLowerCase()}:${rawPass.trim()}`);
}

async function deriveAesKey(material: string, saltBytes: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(material),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function hasStoredVault(): boolean {
  try {
    return Boolean(typeof window !== 'undefined' && window.localStorage.getItem(VAULT_STORAGE_KEY));
  } catch {
    return false;
  }
}

export async function saveEncryptedVault(material: string, payload: SecretVaultPayload): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(material, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  const envelope: EncryptedEnvelope = {
    v: 1,
    s: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
  };
  window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
}

export async function loadEncryptedVault(material: string): Promise<SecretVaultPayload | null> {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return null;
    const envelope = JSON.parse(raw) as EncryptedEnvelope;
    if (!envelope || envelope.v !== 1 || !envelope.s || !envelope.iv || !envelope.ct) return null;
    const salt = base64ToBytes(envelope.s);
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const key = await deriveAesKey(material, salt);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      ct as unknown as BufferSource
    );
    const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as SecretVaultPayload;
    if (!parsed || typeof parsed.totpSecret !== 'string' || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function destroyStoredVault(): void {
  try {
    window.localStorage.removeItem(VAULT_STORAGE_KEY);
  } catch {}
}

// ---------- RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30s period) via Web Crypto ----------

export function generateTotpSecretBase32(byteLength = 20): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32ToBytes(b32: string): Uint8Array {
  const clean = b32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function computeTotpAtCounter(secretBase32: string, counter: number): Promise<string> {
  const keyBytes = base32ToBytes(secretBase32);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, counterBuf));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 1_000_000).padStart(6, '0');
}

export async function verifyTotpCode(secretBase32: string, inputCode: string, windowSteps = 1): Promise<boolean> {
  const clean = inputCode.replace(/\D/g, '');
  if (clean.length !== 6 || !secretBase32) return false;
  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const candidate = await computeTotpAtCounter(secretBase32, currentCounter + offset);
    if (timingSafeEqualHex(candidate, clean)) return true;
  }
  return false;
}

export function buildOtpAuthUri(secretBase32: string, label = 'Vault', issuer = 'SecretLock'): string {
  const encLabel = encodeURIComponent(`${issuer}:${label}`);
  const encIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${encLabel}?secret=${encodeURIComponent(secretBase32)}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`;
}

// ---------- Safe External URL Validation & Social Source Detection ----------

export function sanitizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface ParsedSocialSource {
  safeUrl: string;
  platform: SocialPlatform;
  accountName: string;
  hostname: string;
  platformLabel: string;
}

const IG_RESERVED = new Set([
  'p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts', 'direct', 'about', 'developer', 'share',
]);
const X_RESERVED = new Set([
  'i', 'home', 'explore', 'search', 'messages', 'notifications', 'settings', 'compose', 'hashtag', 'intent', 'share',
]);

export function parseSocialSourceUrl(rawUrl: string): ParsedSocialSource | null {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return null;

  let parsed: URL;
  try {
    parsed = new URL(safeUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^mobile\./, '');
  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  // Instagram
  if (host === 'instagram.com' || host === 'instagr.am' || host.endsWith('.cdninstagram.com')) {
    const first = segments[0] || '';
    let handle = '';
    if (first && !IG_RESERVED.has(first.toLowerCase()) && /^[a-z0-9._]{1,40}$/i.test(first)) {
      handle = `@${first.replace(/^@/, '')}`;
    } else if (first && !IG_RESERVED.has(first.toLowerCase()) && segments[1]) {
      handle = `@${first.replace(/^@/, '')}`;
    }
    return {
      safeUrl,
      platform: 'instagram',
      accountName: handle || 'Instagram',
      hostname: host,
      platformLabel: 'Instagram',
    };
  }

  // Threads
  if (host === 'threads.net' || host === 'threads.com') {
    const first = segments.find((s) => s.startsWith('@')) || '';
    const handle = first && /^@[a-z0-9._]{1,40}$/i.test(first) ? first : '';
    return {
      safeUrl,
      platform: 'threads',
      accountName: handle || 'Threads',
      hostname: host,
      platformLabel: 'Threads',
    };
  }

  // X (formerly Twitter)
  if (host === 'x.com' || host === 'twitter.com' || host === 't.co' || host === 'pbs.twimg.com') {
    const first = segments[0] || '';
    const handle =
      first && !X_RESERVED.has(first.toLowerCase()) && /^[a-z0-9_]{1,25}$/i.test(first)
        ? `@${first.replace(/^@/, '')}`
        : '';
    return {
      safeUrl,
      platform: 'x',
      accountName: handle || 'X',
      hostname: host,
      platformLabel: 'X',
    };
  }

  // Generic Website
  return {
    safeUrl,
    platform: 'website',
    accountName: host,
    hostname: host,
    platformLabel: 'Website',
  };
}
