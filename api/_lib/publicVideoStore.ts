import {
  readJsonFromServerCache,
  syncJsonToServerCacheWithStatus,
} from './serverCache.js';

/**
 * Isolated backend storage for the public "Video" menu.
 * Completely separate from Secret Lock's encrypted vault document
 * (settings/server_cache_secret_lock_vault_enc).
 */
export const PUBLIC_VIDEOS_CACHE_PATH = 'public-video-hub/items-v1.json';
const MAX_PUBLIC_VIDEO_ITEMS = 500;
const MAX_SERIALIZED_BYTES = 680 * 1024; // safely below Firestore 1 MiB document cap
const MAX_INLINE_IMAGE_BYTES = 2048;

export interface StoredPublicVideoEnvelope {
  version: 1;
  items: StoredPublicVideoItem[];
  updatedAt: string;
  rev: number;
}

export interface StoredPublicVideoMediaItem {
  type: 'image' | 'video';
  url: string;
  poster?: string;
  format?: 'mp4' | 'hls';
  width?: number;
  height?: number;
}

export interface StoredPublicVideoComment {
  id?: string;
  author: string;
  handle?: string;
  avatarUrl?: string;
  text: string;
  createdAt?: string;
  likesCount?: number;
  images?: string[];
}

export interface StoredPublicVideoItem {
  id: string;
  imageUrl: string;
  imageUrls: string[];
  media: StoredPublicVideoMediaItem[];
  sourceUrl: string;
  platform: 'instagram' | 'threads' | 'x' | 'website';
  accountName: string;
  hostname: string;
  title: string;
  caption: string;
  category: string;
  note: string;
  comments: StoredPublicVideoComment[];
  videoFailed?: boolean;
  createdAt: string;
}

function sanitizeSafeUrl(raw: unknown, allowLocalVideoRef = false): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (allowLocalVideoRef && /^local-video:\/\/[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(png|jpe?g|webp|gif|avif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizePlatform(raw: unknown): 'instagram' | 'threads' | 'x' | 'website' {
  if (raw === 'instagram' || raw === 'threads' || raw === 'x' || raw === 'website') return raw;
  return 'website';
}

function sanitizeString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function sanitizeMediaItem(raw: any): StoredPublicVideoMediaItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const type = raw.type === 'video' ? 'video' : 'image';
  const url = sanitizeSafeUrl(raw.url, type === 'video');
  if (!url) return null;
  const poster = sanitizeSafeUrl(raw.poster, false);
  const format = raw.format === 'hls' ? 'hls' : raw.format === 'mp4' ? 'mp4' : undefined;
  const width =
    typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0
      ? Math.round(raw.width)
      : undefined;
  const height =
    typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height > 0
      ? Math.round(raw.height)
      : undefined;

  return {
    type,
    url,
    ...(poster ? { poster } : {}),
    ...(type === 'video' && format ? { format } : {}),
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
  };
}

function sanitizeCommentItem(raw: any): StoredPublicVideoComment | null {
  if (!raw || typeof raw !== 'object') return null;
  const text = sanitizeString(raw.text, 2000);
  const images = Array.isArray(raw.images)
    ? raw.images
        .map((u: unknown) => sanitizeSafeUrl(u, false))
        .filter((u: string) => Boolean(u))
        .slice(0, 12)
    : [];
  if (!text && images.length === 0) return null;

  const avatarUrl = sanitizeSafeUrl(raw.avatarUrl, false);
  return {
    ...(raw.id ? { id: sanitizeString(String(raw.id), 120) } : {}),
    author: sanitizeString(raw.author, 120) || 'Pengguna',
    ...(raw.handle ? { handle: sanitizeString(raw.handle, 80) } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    text,
    ...(raw.createdAt ? { createdAt: sanitizeString(String(raw.createdAt), 64) } : {}),
    ...(typeof raw.likesCount === 'number' && Number.isFinite(raw.likesCount) && raw.likesCount >= 0
      ? { likesCount: Math.round(raw.likesCount) }
      : {}),
    ...(images.length > 0 ? { images } : {}),
  };
}

function sanitizeItem(raw: any): StoredPublicVideoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeString(raw.id, 120);
  if (!id) return null;

  const rawMedia = Array.isArray(raw.media) ? raw.media : [];
  const media = rawMedia
    .map((m: unknown) => sanitizeMediaItem(m))
    .filter((m): m is StoredPublicVideoMediaItem => Boolean(m))
    .slice(0, 30);

  const rawImageUrls = Array.isArray(raw.imageUrls) ? raw.imageUrls : [];
  const imageUrls = rawImageUrls
    .map((u: unknown) => sanitizeSafeUrl(u, true))
    .filter((u: string) => Boolean(u))
    .slice(0, 30);

  const primaryUrl = sanitizeSafeUrl(raw.imageUrl, true) || media[0]?.url || imageUrls[0] || '';
  const sourceUrl = sanitizeSafeUrl(raw.sourceUrl, false);
  if (!primaryUrl && !sourceUrl) return null;

  const finalImageUrls = imageUrls.length > 0 ? imageUrls : media.length > 0 ? media.map((m) => m.url) : primaryUrl ? [primaryUrl] : [];
  const finalMedia =
    media.length > 0
      ? media
      : finalImageUrls.map((u) => ({
          type: 'image' as const,
          url: u,
        }));

  const comments = Array.isArray(raw.comments)
    ? raw.comments
        .map((c: unknown) => sanitizeCommentItem(c))
        .filter((c): c is StoredPublicVideoComment => Boolean(c))
        .slice(0, 200)
    : [];

  return {
    id,
    imageUrl: primaryUrl || finalImageUrls[0] || sourceUrl,
    imageUrls: finalImageUrls,
    media: finalMedia,
    sourceUrl,
    platform: sanitizePlatform(raw.platform),
    accountName: sanitizeString(raw.accountName, 120),
    hostname: sanitizeString(raw.hostname, 120),
    title: sanitizeString(raw.title, 200),
    caption: sanitizeString(raw.caption, 4000),
    category: sanitizeString(raw.category, 80),
    note: sanitizeString(raw.note, 1000),
    comments,
    ...(raw.videoFailed === true ? { videoFailed: true } : {}),
    createdAt: sanitizeString(raw.createdAt, 64) || new Date().toISOString(),
  };
}

function stripLargeInlineImages(items: StoredPublicVideoItem[]): {
  items: StoredPublicVideoItem[];
  strippedCount: number;
} {
  let strippedCount = 0;
  const cleaned = items
    .map((it) => {
      const keepUrl = (u: string) => {
        if (/^data:image\//i.test(u) && u.length > MAX_INLINE_IMAGE_BYTES) {
          strippedCount += 1;
          return false;
        }
        return true;
      };
      const nextMedia = it.media.filter((m) => keepUrl(m.url)).map((m) => {
        if (m.poster && !keepUrl(m.poster)) {
          return { ...m, poster: undefined };
        }
        return m;
      });
      const nextImageUrls = it.imageUrls.filter((u) => keepUrl(u));
      const nextPrimary = keepUrl(it.imageUrl) ? it.imageUrl : nextMedia[0]?.url || nextImageUrls[0] || it.sourceUrl;
      if (!nextPrimary && !it.sourceUrl) return null;
      return {
        ...it,
        imageUrl: nextPrimary,
        imageUrls: nextImageUrls.length > 0 ? nextImageUrls : nextMedia.map((m) => m.url),
        media: nextMedia,
      };
    })
    .filter((x): x is StoredPublicVideoItem => Boolean(x));
  return { items: cleaned, strippedCount };
}

export async function readPublicVideosFromBackend(): Promise<StoredPublicVideoEnvelope> {
  const cached = await readJsonFromServerCache<StoredPublicVideoEnvelope>(PUBLIC_VIDEOS_CACHE_PATH, {
    preferFirestore: true,
  });
  if (cached?.data && Array.isArray(cached.data.items)) {
    return {
      version: 1,
      items: cached.data.items,
      updatedAt: typeof cached.data.updatedAt === 'string' ? cached.data.updatedAt : new Date().toISOString(),
      rev: typeof cached.data.rev === 'number' ? cached.data.rev : 1,
    };
  }
  return {
    version: 1,
    items: [],
    updatedAt: '',
    rev: 0,
  };
}

export async function savePublicVideosToBackend(rawItems: unknown): Promise<
  | { ok: true; updatedAt: string; rev: number; persistedToCloud: boolean; strippedInlineImages: number; count: number }
  | { ok: false; statusCode: number; code: string; error: string }
> {
  if (!Array.isArray(rawItems)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_ITEMS',
      error: 'Format daftar video tidak valid.',
    };
  }

  let items = rawItems
    .slice(0, MAX_PUBLIC_VIDEO_ITEMS)
    .map((it) => sanitizeItem(it))
    .filter((it): it is StoredPublicVideoItem => Boolean(it));

  let strippedInlineImages = 0;
  let serialized = JSON.stringify({ items });
  if (Buffer.byteLength(serialized, 'utf-8') > MAX_SERIALIZED_BYTES) {
    const trimmed = stripLargeInlineImages(items);
    items = trimmed.items;
    strippedInlineImages = trimmed.strippedCount;
    serialized = JSON.stringify({ items });
  }

  if (Buffer.byteLength(serialized, 'utf-8') > MAX_SERIALIZED_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Ukuran daftar video melebihi batas penyimpanan server.',
    };
  }

  const prev = await readPublicVideosFromBackend();
  const updatedAt = new Date().toISOString();
  const rev = (prev.rev || 0) + 1;
  const envelope: StoredPublicVideoEnvelope = {
    version: 1,
    items,
    updatedAt,
    rev,
  };

  const syncRes = await syncJsonToServerCacheWithStatus(
    PUBLIC_VIDEOS_CACHE_PATH,
    envelope,
    `"pv-${rev}-${Date.now()}"`,
    { awaitFirestore: true }
  );

  return {
    ok: true,
    updatedAt,
    rev,
    persistedToCloud: syncRes.firestoreSynced,
    strippedInlineImages,
    count: items.length,
  };
}
