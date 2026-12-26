import fs from 'fs';
import path from 'path';
import {
  readJsonFromServerCache,
  syncJsonToServerCacheWithStatus,
} from './serverCache.js';
import {
  isCloudinaryConfigured,
  readJsonFromCloudinary,
  uploadJsonToCloudinary,
} from './cloudinaryUpload.js';

/**
 * Isolated durable backend storage for Portfolio ("Karya") link items
 * (e.g., Undangan Digital / external link works).
 *
 * Stored in multiple resilient layers without consuming Vercel Blob storage/bandwidth:
 * 1. Cloudinary raw JSON (`alfreelnc/data/karya-links.json`) — primary durable cloud store
 * 2. Cloud Firestore (via serverCache L3 REST) — secondary cloud store
 * 3. Local JSON file (`karya-links-storage.json`) — survives restarts on writable Node hosts
 * 4. L1 memory + L2 /tmp serverCache + last-known-good in-memory mirror
 */
export const KARYA_LINKS_CACHE_PATH = 'karya-links/items-v1.json';
const KARYA_LINKS_CLOUDINARY_SLUG = 'karya-links';
const LOCAL_FILE_PATH = path.resolve(process.cwd(), 'karya-links-storage.json');
const LAST_GOOD_KEY = '__alfreelncKaryaLinksLastGood_v1';

export interface KaryaLinksEnvelope {
  items: any[];
  updatedAt: string;
  version: number;
}

function getLastGoodEnvelope(): KaryaLinksEnvelope | null {
  const g = globalThis as any;
  const cached = g[LAST_GOOD_KEY];
  if (cached && Array.isArray(cached.items)) {
    return {
      items: structuredClone(cached.items),
      updatedAt: String(cached.updatedAt || new Date(0).toISOString()),
      version: Number.isFinite(Number(cached.version)) ? Number(cached.version) : 1,
    };
  }
  return null;
}

function setLastGoodEnvelope(envelope: KaryaLinksEnvelope): void {
  const g = globalThis as any;
  g[LAST_GOOD_KEY] = {
    items: structuredClone(Array.isArray(envelope.items) ? envelope.items : []),
    updatedAt: String(envelope.updatedAt || new Date().toISOString()),
    version: Math.max(1, Number(envelope.version || 1)),
  };
}

function readLocalFileEnvelope(): KaryaLinksEnvelope | null {
  try {
    if (!fs.existsSync(LOCAL_FILE_PATH)) return null;
    const raw = fs.readFileSync(LOCAL_FILE_PATH, 'utf-8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items)) {
      return {
        items: parsed.items,
        updatedAt: String(parsed.updatedAt || new Date(0).toISOString()),
        version:
          typeof parsed.version === 'number' && Number.isFinite(parsed.version)
            ? parsed.version
            : 1,
      };
    }
  } catch {
    // Ignore unreadable local backup
  }
  return null;
}

function writeLocalFileEnvelope(envelope: KaryaLinksEnvelope): boolean {
  try {
    const tmpPath = `${LOCAL_FILE_PATH}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(envelope, null, 2), 'utf-8');
    try {
      fs.renameSync(tmpPath, LOCAL_FILE_PATH);
    } catch {
      fs.writeFileSync(LOCAL_FILE_PATH, JSON.stringify(envelope, null, 2), 'utf-8');
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
    }
    return true;
  } catch {
    // Expected on Vercel read-only filesystem
    return false;
  }
}

function pickBestEnvelope(candidates: Array<KaryaLinksEnvelope | null>): KaryaLinksEnvelope | null {
  const valid = candidates.filter(
    (c): c is KaryaLinksEnvelope => Boolean(c && Array.isArray(c.items))
  );
  if (valid.length === 0) return null;

  // Prefer the envelope with the highest version; break ties by newest updatedAt, then non-empty items
  valid.sort((a, b) => {
    const verDiff = (b.version || 0) - (a.version || 0);
    if (verDiff !== 0) return verDiff;
    const timeA = Date.parse(a.updatedAt || '') || 0;
    const timeB = Date.parse(b.updatedAt || '') || 0;
    if (timeB !== timeA) return timeB - timeA;
    return b.items.length - a.items.length;
  });

  // Guard: if the winning envelope is empty with default version=1 and epoch timestamp,
  // prefer a non-empty fallback envelope if one exists.
  const best = valid[0];
  if (best.items.length === 0 && (best.version || 0) <= 1) {
    const nonEmpty = valid.find((c) => c.items.length > 0);
    if (nonEmpty) return nonEmpty;
  }
  return best;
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
  let cloudinaryEnvelope: KaryaLinksEnvelope | null = null;
  if (isCloudinaryConfigured()) {
    const cld = await readJsonFromCloudinary<KaryaLinksEnvelope>(KARYA_LINKS_CLOUDINARY_SLUG);
    if (cld?.data && Array.isArray(cld.data.items)) {
      cloudinaryEnvelope = {
        items: cld.data.items,
        updatedAt: String(cld.data.updatedAt || new Date().toISOString()),
        version:
          typeof cld.data.version === 'number' && Number.isFinite(cld.data.version)
            ? cld.data.version
            : 1,
      };
    }
  }

  const cached = await readJsonFromServerCache<KaryaLinksEnvelope>(KARYA_LINKS_CACHE_PATH, {
    preferFirestore: !cloudinaryEnvelope,
  });

  const serverEnvelope: KaryaLinksEnvelope | null =
    cached?.data && Array.isArray(cached.data.items)
      ? {
          items: cached.data.items,
          updatedAt: String(cached.data.updatedAt || new Date().toISOString()),
          version:
            typeof cached.data.version === 'number' && Number.isFinite(cached.data.version)
              ? cached.data.version
              : 1,
        }
      : null;

  const localEnvelope = readLocalFileEnvelope();
  const lastGood = getLastGoodEnvelope();
  const best = pickBestEnvelope([cloudinaryEnvelope, serverEnvelope, localEnvelope, lastGood]);

  if (best) {
    setLastGoodEnvelope(best);
    // Self-heal missing/stale local backup quietly
    if (
      best.items.length > 0 &&
      (!localEnvelope || (localEnvelope.version || 0) < (best.version || 0))
    ) {
      writeLocalFileEnvelope(best);
    }
    return best;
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
  cloudinarySynced: boolean;
  firestoreSynced: boolean;
  localSaved: boolean;
  ok: boolean;
  skippedTooLarge: boolean;
}> {
  const envelope: KaryaLinksEnvelope = {
    items: Array.isArray(items) ? items : [],
    updatedAt: new Date().toISOString(),
    version: Math.max(1, Number(previousVersion || 0) + 1),
  };

  setLastGoodEnvelope(envelope);
  const localSaved = writeLocalFileEnvelope(envelope);

  let cloudinarySynced = false;
  let etag = `"karya-links-v${envelope.version}-${Date.now()}"`;
  if (isCloudinaryConfigured()) {
    const cldPut = await uploadJsonToCloudinary(KARYA_LINKS_CLOUDINARY_SLUG, envelope);
    if (cldPut) {
      cloudinarySynced = true;
      etag = cldPut.etag;
    }
  }

  const status = await syncJsonToServerCacheWithStatus(KARYA_LINKS_CACHE_PATH, envelope, etag, {
    awaitFirestore: !cloudinarySynced,
  });

  const isVercelRuntime = Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV === 'production' ||
      process.env.VERCEL_ENV === 'preview'
  );
  // On Vercel serverless, Cloudinary or Firestore MUST confirm persistence so links never vanish after cold start.
  const ok =
    cloudinarySynced ||
    (!status.skippedTooLarge && (status.firestoreSynced || (!isVercelRuntime && localSaved)));

  if (!cloudinarySynced && !status.firestoreSynced) {
    console.warn('[KaryaLinkStore] Cloud sync failed or skipped:', {
      cloudinarySynced,
      skippedTooLarge: status.skippedTooLarge,
      localSaved,
      isVercelRuntime,
      itemCount: envelope.items.length,
    });
  }

  return {
    envelope,
    cloudinarySynced,
    firestoreSynced: status.firestoreSynced,
    localSaved,
    ok,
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
