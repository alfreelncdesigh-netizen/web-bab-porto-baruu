import type { HubPlatformId } from './hubTypes';

const STORAGE_KEY = 'albian_creative_hub_prefs_v1';
const MAX_RECENT_PER_PLATFORM = 6;
const MAX_FAVORITES = 24;
const MAX_RECENTLY_VIEWED = 12;
const MAX_RESPONSE_CACHE = 30;
const CACHE_TTL_MS = 5 * 60 * 1000;

export interface HubFavoriteItem {
  id: string;
  platform: HubPlatformId;
  label: string;
  sublabel?: string;
  hex?: string;
  url?: string;
  savedAt: number;
}

export interface HubRecentlyViewedItem {
  id: string;
  platform: HubPlatformId;
  label: string;
  hex?: string;
  viewedAt: number;
}

export interface CreativeHubStoredPreferences {
  recentSearches: Record<HubPlatformId, string[]>;
  favorites: HubFavoriteItem[];
  recentlyViewed: HubRecentlyViewedItem[];
}

const DEFAULT_PREFS: CreativeHubStoredPreferences = {
  recentSearches: {
    pinterest: [],
    cosmos: [],
    pantone: [],
    fonts: [],
  },
  favorites: [],
  recentlyViewed: [],
};

// Bounded LRU client response cache (automatically capped at MAX_RESPONSE_CACHE entries)
const clientResponseCache = new Map<string, { value: unknown; cachedAt: number }>();

export function getCachedHubResponse<T>(key: string): T | null {
  const hit = clientResponseCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.cachedAt > CACHE_TTL_MS) {
    clientResponseCache.delete(key);
    return null;
  }
  // Refresh LRU recency
  clientResponseCache.delete(key);
  clientResponseCache.set(key, hit);
  return hit.value as T;
}

export function setCachedHubResponse(key: string, value: unknown): void {
  if (clientResponseCache.has(key)) {
    clientResponseCache.delete(key);
  }
  clientResponseCache.set(key, { value, cachedAt: Date.now() });
  while (clientResponseCache.size > MAX_RESPONSE_CACHE) {
    const oldestKey = clientResponseCache.keys().next().value;
    if (!oldestKey) break;
    clientResponseCache.delete(oldestKey);
  }
}

export function loadHubPreferences(): CreativeHubStoredPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    return {
      recentSearches: {
        pinterest: Array.isArray(parsed?.recentSearches?.pinterest)
          ? parsed.recentSearches.pinterest.slice(0, MAX_RECENT_PER_PLATFORM)
          : [],
        cosmos: Array.isArray(parsed?.recentSearches?.cosmos)
          ? parsed.recentSearches.cosmos.slice(0, MAX_RECENT_PER_PLATFORM)
          : [],
        pantone: Array.isArray(parsed?.recentSearches?.pantone)
          ? parsed.recentSearches.pantone.slice(0, MAX_RECENT_PER_PLATFORM)
          : [],
        fonts: Array.isArray(parsed?.recentSearches?.fonts)
          ? parsed.recentSearches.fonts.slice(0, MAX_RECENT_PER_PLATFORM)
          : [],
      },
      favorites: Array.isArray(parsed?.favorites) ? parsed.favorites.slice(0, MAX_FAVORITES) : [],
      recentlyViewed: Array.isArray(parsed?.recentlyViewed)
        ? parsed.recentlyViewed.slice(0, MAX_RECENTLY_VIEWED)
        : [],
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function saveHubPreferences(prefs: CreativeHubStoredPreferences): CreativeHubStoredPreferences {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  return prefs;
}

export function recordHubSearch(platform: HubPlatformId, query: string): CreativeHubStoredPreferences {
  const clean = query.trim();
  const prefs = loadHubPreferences();
  if (!clean) return prefs;
  const list = prefs.recentSearches[platform] || [];
  const nextList = [clean, ...list.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    MAX_RECENT_PER_PLATFORM
  );
  return saveHubPreferences({
    ...prefs,
    recentSearches: {
      ...prefs.recentSearches,
      [platform]: nextList,
    },
  });
}

export function toggleHubFavorite(item: Omit<HubFavoriteItem, 'savedAt'>): {
  prefs: CreativeHubStoredPreferences;
  saved: boolean;
} {
  const prefs = loadHubPreferences();
  const exists = prefs.favorites.some((f) => f.id === item.id && f.platform === item.platform);
  const nextFavorites = exists
    ? prefs.favorites.filter((f) => !(f.id === item.id && f.platform === item.platform))
    : [{ ...item, savedAt: Date.now() }, ...prefs.favorites].slice(0, MAX_FAVORITES);

  return {
    prefs: saveHubPreferences({ ...prefs, favorites: nextFavorites }),
    saved: !exists,
  };
}

export function recordRecentlyViewed(
  item: Omit<HubRecentlyViewedItem, 'viewedAt'>
): CreativeHubStoredPreferences {
  const prefs = loadHubPreferences();
  const nextViewed = [
    { ...item, viewedAt: Date.now() },
    ...prefs.recentlyViewed.filter((v) => !(v.id === item.id && v.platform === item.platform)),
  ].slice(0, MAX_RECENTLY_VIEWED);
  return saveHubPreferences({ ...prefs, recentlyViewed: nextViewed });
}

export function clearHubPreferences(): CreativeHubStoredPreferences {
  clientResponseCache.clear();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }
  return DEFAULT_PREFS;
}
