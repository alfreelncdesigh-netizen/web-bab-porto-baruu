/**
 * Pure client-side helpers for Secret Lock:
 * 1) Canonical URL normalization & duplicate link detection
 * 2) Local view/click history ranking (stores ONLY opaque item IDs + view counts + timestamps;
 *    never stores secret URLs, captions, titles, or encryption keys in localStorage)
 * 3) Auto-add state guard when a newly pasted link finishes loading & becomes playable
 */

export interface VaultViewHistoryEntry {
  count: number;
  lastViewedAt: string; // ISO timestamp
}

export type VaultViewHistoryMap = Record<string, VaultViewHistoryEntry>;

export interface DuplicateCandidateItem {
  id: string;
  sourceUrl?: string;
  imageUrl?: string;
  imageUrls?: string[];
  media?: Array<{ url?: string; poster?: string }>;
}

const MAX_HISTORY_ENTRIES = 500;

const TRACKING_QUERY_PARAMS = new Set([
  'igsh',
  'igshid',
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'twclid',
  'si',
  'ref',
  'ref_src',
  'ref_url',
  'feature',
  'source',
  'src',
  's',
  't',
  'share_id',
  'app',
  'mc_cid',
  'mc_eid',
  '__tn__',
]);

function viewHistoryStorageKey(publicMode: boolean): string {
  return publicMode ? 'public_video_view_history_v1' : 'secret_lock_view_history_v1';
}

/**
 * Normalizes a URL into a canonical comparison key so identical posts with
 * tracking parameters, mobile/www subdomains, or twitter/x aliases match reliably.
 */
export function normalizeCanonicalVaultUrl(rawUrl: string | undefined | null): string {
  const input = String(rawUrl || '').trim();
  if (!input) return '';
  if (/^(data:|blob:|idb-video:|local-video:)/i.test(input)) return '';
  if (!/^https?:\/\//i.test(input)) return '';

  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return '';
  }

  let host = parsed.hostname.toLowerCase().trim();
  // Strip common mobile/www subdomains
  host = host.replace(/^(www|m|mobile)\./, '');
  // Normalize known social aliases
  if (
    host === 'twitter.com' ||
    host === 'fxtwitter.com' ||
    host === 'vxtwitter.com' ||
    host === 'fixupx.com' ||
    host === 'nitter.net'
  ) {
    host = 'x.com';
  } else if (host === 'threads.net') {
    host = 'threads.com';
  } else if (host === 'ddinstagram.com' || host === 'instagr.am') {
    host = 'instagram.com';
  }

  // Normalize pathname (remove trailing slash & redundant /reels -> /reel)
  let pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  if (host === 'instagram.com') {
    pathname = pathname.replace(/^\/reels\//i, '/reel/');
  }
  pathname = pathname.toLowerCase();

  // Strip tracking query parameters and sort remaining deterministically
  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    const k = key.toLowerCase();
    if (k.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(k)) return;
    keptParams.push([k, value]);
  });
  keptParams.sort((a, b) => {
    const kCmp = a[0].localeCompare(b[0]);
    return kCmp !== 0 ? kCmp : a[1].localeCompare(b[1]);
  });

  const search =
    keptParams.length > 0
      ? `?${keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
      : '';

  return `${host}${pathname}${search}`;
}

/**
 * Finds an existing Secret Lock item whose sourceUrl or media URL matches the candidate link.
 */
export function findDuplicateVaultItem<T extends DuplicateCandidateItem>(
  items: T[],
  candidateSourceUrl: string,
  candidateMediaUrls: string[] = [],
  excludeItemId?: string | null
): T | null {
  const keysToCheck = new Set<string>();
  const primaryKey = normalizeCanonicalVaultUrl(candidateSourceUrl);
  if (primaryKey) keysToCheck.add(primaryKey);
  for (const mUrl of candidateMediaUrls) {
    const k = normalizeCanonicalVaultUrl(mUrl);
    if (k) keysToCheck.add(k);
  }
  if (keysToCheck.size === 0) return null;

  for (const item of items) {
    if (!item || (excludeItemId && item.id === excludeItemId)) continue;

    const srcKey = normalizeCanonicalVaultUrl(item.sourceUrl);
    if (srcKey && keysToCheck.has(srcKey)) return item;

    const imgKey = normalizeCanonicalVaultUrl(item.imageUrl);
    if (imgKey && keysToCheck.has(imgKey)) return item;

    if (Array.isArray(item.imageUrls)) {
      for (const u of item.imageUrls) {
        const k = normalizeCanonicalVaultUrl(u);
        if (k && keysToCheck.has(k)) return item;
      }
    }

    if (Array.isArray(item.media)) {
      for (const m of item.media) {
        const mk = normalizeCanonicalVaultUrl(m?.url);
        if (mk && keysToCheck.has(mk)) return item;
      }
    }
  }
  return null;
}

export function sanitizeViewHistoryMap(raw: unknown): VaultViewHistoryMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: VaultViewHistoryMap = {};
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!id || id.length > 160 || !val || typeof val !== 'object') continue;
    const entry = val as Record<string, unknown>;
    const count = Number(entry.count);
    const lastViewedAt = typeof entry.lastViewedAt === 'string' ? entry.lastViewedAt : '';
    if (!Number.isFinite(count) || count < 1) continue;
    const safeIso = Number.isFinite(Date.parse(lastViewedAt))
      ? lastViewedAt
      : new Date(0).toISOString();
    out[id] = {
      count: Math.min(1_000_000, Math.trunc(count)),
      lastViewedAt: safeIso,
    };
  }
  return out;
}

export function loadVaultViewHistory(publicMode: boolean): VaultViewHistoryMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(viewHistoryStorageKey(publicMode));
    if (!raw) return {};
    return sanitizeViewHistoryMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveVaultViewHistory(publicMode: boolean, map: VaultViewHistoryMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(viewHistoryStorageKey(publicMode), JSON.stringify(map));
  } catch {
    // Ignore storage quota issues on restricted mobile browsers
  }
}

export function recordViewInMap(
  current: VaultViewHistoryMap,
  itemId: string,
  nowIso = new Date().toISOString()
): VaultViewHistoryMap {
  const cleanId = String(itemId || '').trim();
  if (!cleanId) return current;
  const prev = current[cleanId];
  const next: VaultViewHistoryMap = {
    ...current,
    [cleanId]: {
      count: (prev?.count || 0) + 1,
      lastViewedAt: Number.isFinite(Date.parse(nowIso)) ? nowIso : new Date().toISOString(),
    },
  };

  // Bound size deterministically by count & recency
  const entries = Object.entries(next);
  if (entries.length > MAX_HISTORY_ENTRIES) {
    entries.sort((a, b) => {
      const cDiff = b[1].count - a[1].count;
      if (cDiff !== 0) return cDiff;
      return b[1].lastViewedAt.localeCompare(a[1].lastViewedAt);
    });
    const trimmed: VaultViewHistoryMap = {};
    for (const [k, v] of entries.slice(0, MAX_HISTORY_ENTRIES)) {
      trimmed[k] = v;
    }
    return trimmed;
  }
  return next;
}

export function recordVaultItemView(publicMode: boolean, itemId: string): VaultViewHistoryMap {
  const current = loadVaultViewHistory(publicMode);
  const updated = recordViewInMap(current, itemId);
  saveVaultViewHistory(publicMode, updated);
  return updated;
}

export function clearVaultViewHistory(publicMode: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(viewHistoryStorageKey(publicMode));
  } catch {
    // Ignore storage errors
  }
}

export interface RankedHistoryItem<T> {
  item: T;
  count: number;
  lastViewedAt: string;
}

/**
 * Returns items ranked by click/watch count DESC, tie-broken by lastViewedAt DESC.
 * Only includes items currently present in `items` (no ghost entries from deleted links).
 */
export function getRankedHistoryItems<T extends { id: string }>(
  items: T[],
  history: VaultViewHistoryMap,
  limitCount?: number
): Array<RankedHistoryItem<T>> {
  const byId = new Map<string, T>();
  for (const it of items) {
    if (it?.id) byId.set(it.id, it);
  }

  const ranked: Array<RankedHistoryItem<T>> = [];
  for (const [id, meta] of Object.entries(history)) {
    const item = byId.get(id);
    if (!item || !meta || meta.count < 1) continue;
    ranked.push({
      item,
      count: meta.count,
      lastViewedAt: meta.lastViewedAt,
    });
  }

  ranked.sort((a, b) => {
    const countDiff = b.count - a.count;
    if (countDiff !== 0) return countDiff;
    return b.lastViewedAt.localeCompare(a.lastViewedAt);
  });

  if (typeof limitCount === 'number' && limitCount >= 0) {
    return ranked.slice(0, limitCount);
  }
  return ranked;
}

export interface AutoSaveGuardInput {
  isAddOpen: boolean;
  isEditing: boolean;
  isExtracting: boolean;
  hasDuplicate: boolean;
  previewMediaCount: number;
  mediaReady: boolean;
  canonicalKey: string;
  lastAutoSavedKey: string;
  isSaving: boolean;
}

/**
 * Pure decision gate ensuring auto-add fires EXACTLY ONCE when a valid,
 * non-duplicate new link finishes loading and becomes playable.
 */
export function shouldAutoSaveLoadedMedia(input: AutoSaveGuardInput): boolean {
  if (!input.isAddOpen) return false;
  if (input.isEditing) return false;
  if (input.isExtracting) return false;
  if (input.hasDuplicate) return false;
  if (input.isSaving) return false;
  if (input.previewMediaCount <= 0) return false;
  if (!input.mediaReady) return false;
  if (!input.canonicalKey) return false;
  if (input.lastAutoSavedKey === input.canonicalKey) return false;
  return true;
}
