import {
  readJsonFromServerCache,
  syncJsonToServerCacheWithStatus,
} from './serverCache.js';

/**
 * Isolated backend storage for Portfolio ("Karya") link items
 * (e.g., Undangan Digital / external link works).
 *
 * Stored directly in the website backend (L1 memory + L2 /tmp + L3 Cloud Firestore)
 * rather than Vercel Blob so links never consume Vercel Blob storage or bandwidth.
 */
export const KARYA_LINKS_CACHE_PATH = 'karya-links/items-v1.json';

export interface KaryaLinksEnvelope {
  items: any[];
  updatedAt: string;
  version: number;
}

export function isLinkKaryaItem(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  const rawType = String(item.type || '').trim().toLowerCase();
  if (rawType === 'undangan' || rawType === 'link') return true;
  if (rawType === 'image') return false;

  const category = String(item.category || '').trim();
  if (/undangan/i.test(category)) return true;

  const hasUrl =
    (typeof item.url === 'string' && item.url.trim().length > 0) ||
    (typeof item.liveUrl === 'string' && item.liveUrl.trim().length > 0) ||
    (typeof item.link === 'string' && item.link.trim().length > 0);
  if (hasUrl && !String(item.image || '').trim()) return true;

  return false;
}

export async function readKaryaLinksFromBackend(): Promise<KaryaLinksEnvelope> {
  const cached = await readJsonFromServerCache<KaryaLinksEnvelope>(KARYA_LINKS_CACHE_PATH, {
    preferFirestore: true,
  });

  if (cached?.data && Array.isArray(cached.data.items)) {
    return {
      items: cached.data.items,
      updatedAt: String(cached.data.updatedAt || new Date().toISOString()),
      version:
        typeof cached.data.version === 'number' && Number.isFinite(cached.data.version)
          ? cached.data.version
          : 1,
    };
  }

  return {
    items: [],
    updatedAt: new Date(0).toISOString(),
    version: 1,
  };
}

export async function saveKaryaLinksToBackend(
  items: any[],
  previousVersion = 0
): Promise<{
  envelope: KaryaLinksEnvelope;
  firestoreSynced: boolean;
  ok: boolean;
  skippedTooLarge: boolean;
}> {
  const envelope: KaryaLinksEnvelope = {
    items: Array.isArray(items) ? items : [],
    updatedAt: new Date().toISOString(),
    version: Math.max(1, Number(previousVersion || 0) + 1),
  };

  const etag = `"karya-links-v${envelope.version}-${Date.now()}"`;
  const status = await syncJsonToServerCacheWithStatus(KARYA_LINKS_CACHE_PATH, envelope, etag, {
    awaitFirestore: true,
  });

  return {
    envelope,
    firestoreSynced: status.firestoreSynced,
    ok: status.ok || !status.skippedTooLarge,
    skippedTooLarge: status.skippedTooLarge,
  };
}

/**
 * Merges Blob portfolio items (images) with backend link items.
 * Backend link items always take precedence over any legacy duplicate with the same ID.
 */
export function mergePortfolioItems(blobItems: any[], linkItems: any[]): any[] {
  const byId = new Map<string, any>();

  for (const item of Array.isArray(blobItems) ? blobItems : []) {
    if (!item || typeof item !== 'object') continue;
    const key = String(item.id ?? '').trim();
    if (!key) continue;
    byId.set(key, item);
  }

  for (const item of Array.isArray(linkItems) ? linkItems : []) {
    if (!item || typeof item !== 'object') continue;
    const key = String(item.id ?? '').trim();
    if (!key) continue;
    byId.set(key, item);
  }

  return Array.from(byId.values());
}
