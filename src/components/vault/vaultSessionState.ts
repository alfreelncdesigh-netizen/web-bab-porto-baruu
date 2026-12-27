import type { SecretVaultItem } from '../../lib/secretVault';
import { clearSecretVaultMediaCache } from '../../lib/secretVault';

export type VaultTab = 'home' | 'search' | 'history' | 'trash' | 'settings';
export type VaultMediaFilter = 'all' | 'video' | 'image';
export type VaultPlatformRoom = 'all' | 'x' | 'instagram' | 'threads' | 'website';

export interface VaultUiSnapshot {
  activeTab: VaultTab;
  platformRoom: VaultPlatformRoom;
  categoryFilter: string;
  mediaTypeFilter: VaultMediaFilter;
  searchTerm: string;
  scrollY: number;
  openItemId: string | null;
  openSlideIndex: number;
  draftUrl: string;
  draftCategory: string;
  draftTitle: string;
  lastRoute: string;
  savedAt: number;
}

export interface ParsedVaultRoute {
  basePath: string;
  tab: VaultTab;
  itemId: string | null;
}

const DEFAULT_UI_STATE: VaultUiSnapshot = {
  activeTab: 'home',
  platformRoom: 'all',
  categoryFilter: 'all',
  mediaTypeFilter: 'all',
  searchTerm: '',
  scrollY: 0,
  openItemId: null,
  openSlideIndex: 0,
  draftUrl: '',
  draftCategory: '',
  draftTitle: '',
  lastRoute: '',
  savedAt: 0,
};

function uiStorageKey(publicMode: boolean): string {
  return publicMode ? 'public_video_ui_state_v1' : 'secret_lock_ui_state_v1';
}

function itemsCacheKey(publicMode: boolean): string {
  return publicMode ? 'public_video_items_cache_v1' : 'secret_lock_items_cache_v1';
}

function lastRouteStorageKey(publicMode: boolean): string {
  return publicMode ? 'public_video_last_route_v1' : 'secret_lock_last_route_v1';
}

/**
 * Strips known subroutes (/search, /trash, /settings, /item/:id) from the current pathname
 * so Secret Lock preserves whatever secret VAULT_PATH served the page, and publicMode
 * stays under /video.
 */
export function resolveVaultBasePath(publicMode: boolean): string {
  if (publicMode) return '/video';
  if (typeof window === 'undefined') return '/vault';

  const raw = window.location.pathname.replace(/\/+$/, '') || '/vault';
  const stripped = raw
    .replace(/\/item\/[^/]+$/i, '')
    .replace(/\/(?:search|history|trash|settings)$/i, '')
    .replace(/\/+$/, '');
  return stripped || '/vault';
}

export function parseVaultRoute(publicMode: boolean): ParsedVaultRoute {
  const basePath = resolveVaultBasePath(publicMode);
  if (typeof window === 'undefined') {
    return { basePath, tab: 'home', itemId: null };
  }

  const clean = window.location.pathname.replace(/\/+$/, '');
  const lower = clean.toLowerCase();
  const baseLower = basePath.toLowerCase();
  const suffix = lower.startsWith(baseLower) ? clean.slice(basePath.length) : '';

  const itemMatch = suffix.match(/^\/item\/([^/?#]+)$/i);
  if (itemMatch?.[1]) {
    let decoded = itemMatch[1];
    try {
      decoded = decodeURIComponent(itemMatch[1]);
    } catch {
      // keep raw
    }
    return { basePath, tab: 'home', itemId: decoded };
  }
  if (/^\/search$/i.test(suffix)) {
    return { basePath, tab: 'search', itemId: null };
  }
  if (/^\/history$/i.test(suffix)) {
    return { basePath, tab: 'history', itemId: null };
  }
  if (/^\/trash$/i.test(suffix)) {
    return { basePath, tab: 'trash', itemId: null };
  }
  if (/^\/settings$/i.test(suffix)) {
    return { basePath, tab: 'settings', itemId: null };
  }

  return { basePath, tab: 'home', itemId: null };
}

export function buildVaultRoutePath(
  basePath: string,
  tab: VaultTab,
  itemId: string | null
): string {
  const cleanBase = basePath.replace(/\/+$/, '') || '/vault';
  if (itemId) {
    return `${cleanBase}/item/${encodeURIComponent(itemId)}`;
  }
  if (tab === 'search') return `${cleanBase}/search`;
  if (tab === 'history') return `${cleanBase}/history`;
  if (tab === 'trash') return `${cleanBase}/trash`;
  if (tab === 'settings') return `${cleanBase}/settings`;
  return cleanBase;
}

export function syncVaultHistory(
  targetPath: string,
  mode: 'push' | 'replace' = 'push'
): void {
  if (typeof window === 'undefined' || !window.history) return;
  const current = window.location.pathname.replace(/\/+$/, '');
  const next = targetPath.replace(/\/+$/, '');
  if (current === next) return;

  try {
    if (mode === 'replace') {
      window.history.replaceState({ vaultRoute: next }, '', next);
    } else {
      window.history.pushState({ vaultRoute: next }, '', next);
    }
  } catch {
    // Ignore History API restriction errors
  }
}

export function loadVaultUiState(publicMode: boolean): VaultUiSnapshot {
  if (typeof window === 'undefined') return { ...DEFAULT_UI_STATE };
  try {
    const raw = window.sessionStorage.getItem(uiStorageKey(publicMode));
    if (!raw) return { ...DEFAULT_UI_STATE };
    const parsed = JSON.parse(raw) as Partial<VaultUiSnapshot>;
    const validTab: VaultTab =
      parsed.activeTab === 'search' ||
      parsed.activeTab === 'history' ||
      parsed.activeTab === 'trash' ||
      parsed.activeTab === 'settings'
        ? parsed.activeTab
        : 'home';
    const validRoom: VaultPlatformRoom =
      parsed.platformRoom === 'x' ||
      parsed.platformRoom === 'instagram' ||
      parsed.platformRoom === 'threads' ||
      parsed.platformRoom === 'website'
        ? parsed.platformRoom
        : 'all';
    const validMedia: VaultMediaFilter =
      parsed.mediaTypeFilter === 'video' || parsed.mediaTypeFilter === 'image'
        ? parsed.mediaTypeFilter
        : 'all';
    return {
      activeTab: validTab,
      platformRoom: validRoom,
      categoryFilter:
        typeof parsed.categoryFilter === 'string' && parsed.categoryFilter.trim()
          ? parsed.categoryFilter
          : 'all',
      mediaTypeFilter: validMedia,
      searchTerm: typeof parsed.searchTerm === 'string' ? parsed.searchTerm : '',
      scrollY: typeof parsed.scrollY === 'number' && Number.isFinite(parsed.scrollY) ? Math.max(0, parsed.scrollY) : 0,
      openItemId: typeof parsed.openItemId === 'string' && parsed.openItemId ? parsed.openItemId : null,
      openSlideIndex:
        typeof parsed.openSlideIndex === 'number' && Number.isFinite(parsed.openSlideIndex)
          ? Math.max(0, Math.floor(parsed.openSlideIndex))
          : 0,
      draftUrl: typeof parsed.draftUrl === 'string' ? parsed.draftUrl : '',
      draftCategory: typeof parsed.draftCategory === 'string' ? parsed.draftCategory : '',
      draftTitle: typeof parsed.draftTitle === 'string' ? parsed.draftTitle : '',
      lastRoute: typeof parsed.lastRoute === 'string' ? parsed.lastRoute : '',
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
    };
  } catch {
    return { ...DEFAULT_UI_STATE };
  }
}

export function saveVaultUiState(publicMode: boolean, partial: Partial<VaultUiSnapshot>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = loadVaultUiState(publicMode);
    const merged: VaultUiSnapshot = {
      ...current,
      ...partial,
      savedAt: Date.now(),
    };
    window.sessionStorage.setItem(uiStorageKey(publicMode), JSON.stringify(merged));
    if (merged.lastRoute) {
      window.sessionStorage.setItem(lastRouteStorageKey(publicMode), merged.lastRoute);
    }
  } catch {
    // Ignore sessionStorage quota issues
  }
}

export function getSavedLastRoute(publicMode: boolean): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(lastRouteStorageKey(publicMode));
    return val && val.startsWith('/') ? val : null;
  } catch {
    return null;
  }
}

/**
 * Ephemeral sessionStorage cache for weak-network resilience only.
 * Secret Lock cache is ALWAYS wiped on logout and never stored in localStorage / SW Cache.
 */
export function saveSessionItemsCache(publicMode: boolean, items: SecretVaultItem[]): void {
  // Never persist sensitive Secret Lock decrypted items in sessionStorage/localStorage
  if (!publicMode || typeof window === 'undefined') return;
  try {
    // Keep only compact metadata to avoid sessionStorage quota overflow on large data-URL images
    const trimmed = items.slice(0, 200).map((it) => {
      const safeMedia = Array.isArray(it.media)
        ? it.media.filter((m) => typeof m.url === 'string' && !m.url.startsWith('data:'))
        : undefined;
      if (it.imageUrl?.startsWith('data:')) {
        return { ...it, media: safeMedia };
      }
      return it;
    });
    window.sessionStorage.setItem(
      itemsCacheKey(true),
      JSON.stringify({ items: trimmed, savedAt: Date.now() })
    );
  } catch {
    // Ignore quota overflow silently
  }
}

export function loadSessionItemsCache(publicMode: boolean): SecretVaultItem[] {
  if (!publicMode || typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(itemsCacheKey(true));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { items?: unknown };
    return Array.isArray(parsed?.items) ? (parsed.items as SecretVaultItem[]) : [];
  } catch {
    return [];
  }
}

export function nextBackoffDelayMs(attempt: number): number {
  const base = 2000;
  const max = 30000;
  const computed = base * Math.pow(2, Math.max(0, attempt));
  return Math.min(max, computed);
}

export function notifyServiceWorkerClearSecretCache(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.controller?.postMessage({ type: 'CLEAR_SECRET_CACHE' });
  } catch {
    // Ignore SW messaging failures
  }
}

export async function clearSecretVaultSessionState(preserveLastRoute = false): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const savedRoute = preserveLastRoute
        ? window.sessionStorage.getItem(lastRouteStorageKey(false))
        : null;
      window.sessionStorage.removeItem(uiStorageKey(false));
      window.sessionStorage.removeItem(itemsCacheKey(false));
      if (!preserveLastRoute) {
        window.sessionStorage.removeItem(lastRouteStorageKey(false));
      } else if (savedRoute) {
        window.sessionStorage.setItem(lastRouteStorageKey(false), savedRoute);
      }
    } catch {
      // Ignore storage errors
    }
  }
  notifyServiceWorkerClearSecretCache();
  try {
    await clearSecretVaultMediaCache();
  } catch {
    // Ignore cache clear failures
  }
}
