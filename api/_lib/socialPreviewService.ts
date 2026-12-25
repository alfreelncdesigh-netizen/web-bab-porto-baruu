import dns from 'dns/promises';
import net from 'net';

export type SocialPlatform = 'instagram' | 'threads' | 'x' | 'website';

export interface SocialMediaItem {
  type: 'image' | 'video';
  url: string;
  format?: 'mp4' | 'hls';
  poster?: string;
  width?: number;
  height?: number;
}

export interface SocialCommentItem {
  id?: string;
  author: string;
  handle?: string;
  avatarUrl?: string;
  text: string;
  createdAt?: string;
  likesCount?: number;
  images?: string[];
}

export interface ExtractMediaResult {
  ok: boolean;
  media: SocialMediaItem[];
  platform: SocialPlatform;
  accountName: string;
  caption: string;
  sourceUrl: string;
  comments?: SocialCommentItem[];
  error?: string;
}

export interface ResolvedSocialImage {
  url: string;
  proxyUrl: string;
  width?: number;
  height?: number;
  alt?: string;
}

export interface SocialPreviewResult {
  ok: boolean;
  platform: SocialPlatform;
  accountName: string;
  title: string;
  caption: string;
  sourceUrl: string;
  images: ResolvedSocialImage[];
  media?: SocialMediaItem[];
  comments?: SocialCommentItem[];
  warning?: string;
}

const MAX_REDIRECTS = 4;
const MAX_HTML_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_PROXY_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_PROXY_VIDEO_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB (streamed directly, never buffered in RAM)
const MAX_COMMENTS_PER_POST = 200;
const EXTRACT_CACHE_MAX_ENTRIES = 150;
const EXTRACT_CACHE_TTL_WITH_COMMENTS_MS = 3 * 60 * 1000;
const EXTRACT_CACHE_TTL_DEFAULT_MS = 60 * 1000;

interface CachedExtractEntry {
  result: ExtractMediaResult;
  expiresAt: number;
}

const extractCache = new Map<string, CachedExtractEntry>();
const inFlightExtracts = new Map<string, Promise<ExtractMediaResult>>();

function readExtractCache(key: string): ExtractMediaResult | null {
  const entry = extractCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    extractCache.delete(key);
    return null;
  }
  // Refresh LRU recency
  extractCache.delete(key);
  extractCache.set(key, entry);
  return entry.result;
}

function writeExtractCache(key: string, result: ExtractMediaResult): void {
  if (!result.ok) return;
  const ttl =
    Array.isArray(result.comments) && result.comments.length > 0
      ? EXTRACT_CACHE_TTL_WITH_COMMENTS_MS
      : EXTRACT_CACHE_TTL_DEFAULT_MS;
  if (extractCache.size >= EXTRACT_CACHE_MAX_ENTRIES) {
    const oldestKey = extractCache.keys().next().value;
    if (oldestKey !== undefined) extractCache.delete(oldestKey);
  }
  extractCache.set(key, { result, expiresAt: Date.now() + ttl });
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
const CRAWLER_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const TWITTERBOT_UA = 'Twitterbot/1.0';

const IG_RESERVED = new Set([
  'p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts', 'direct', 'about', 'developer', 'share',
]);
const X_RESERVED = new Set([
  'i', 'home', 'explore', 'search', 'messages', 'notifications', 'settings', 'compose', 'hashtag', 'intent', 'share', 'media', 'ext_tw_video_thumb', 'tweet_video_thumb', 'card_img', 'profile_images', 'profile_banners',
]);

const ALLOWED_PROXY_EXACT_HOSTS = new Set([
  'pbs.twimg.com',
  'ton.twimg.com',
  'video.twimg.com',
  'abs.twimg.com',
  'i.imgur.com',
  'i.redd.it',
  'preview.redd.it',
  'external-preview.redd.it',
  'instagram.com',
  'www.instagram.com',
  'threads.net',
  'www.threads.net',
  'threads.com',
  'www.threads.com',
]);

const ALLOWED_PROXY_SUFFIXES = [
  '.cdninstagram.com',
  '.fbcdn.net',
  '.fna.fbcdn.net',
  '.fbsbx.com',
  '.twimg.com',
  '.pinimg.com',
  '.threads.net',
  '.threads.com',
  '.instagram.com',
];

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIpAddress(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;

  if (net.isIPv4(clean)) {
    return isPrivateIpv4(clean);
  }

  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    const mappedV4 = clean.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mappedV4) return isPrivateIpv4(mappedV4[1]);
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // Unique local
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (clean.startsWith('ff')) return true; // Multicast
    return false;
  }

  return false;
}

const ALLOWED_EXTRACT_DOMAINS = [
  'instagram.com',
  'threads.net',
  'threads.com',
  'x.com',
  'twitter.com',
] as const;

export function isAllowedExtractHost(hostname: string): boolean {
  const h = hostname.toLowerCase().trim().replace(/\.$/, '');
  if (!h) return false;
  return ALLOWED_EXTRACT_DOMAINS.some((domain) => h === domain || h.endsWith(`.${domain}`));
}

export function isAllowedProxyHost(hostname: string): boolean {
  const h = hostname.toLowerCase().trim().replace(/\.$/, '');
  if (!h) return false;
  if (ALLOWED_PROXY_EXACT_HOSTS.has(h)) return true;
  return ALLOWED_PROXY_SUFFIXES.some((suffix) => h.endsWith(suffix));
}

export function parseAndValidatePublicUrl(raw: string): URL | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.') && !net.isIPv6(host)) return null;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return null;
  }

  if (net.isIP(host) && isPrivateIpAddress(host)) {
    return null;
  }

  return parsed;
}

async function assertPublicDns(hostname: string): Promise<boolean> {
  const clean = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (net.isIP(clean)) {
    return !isPrivateIpAddress(clean);
  }
  try {
    const records = await dns.lookup(clean, { all: true, verbatim: true });
    if (!records || records.length === 0) return false;
    return records.every((rec) => !isPrivateIpAddress(rec.address));
  } catch {
    return false;
  }
}

interface SafeFetchOptions {
  method?: 'GET' | 'HEAD';
  headers?: Record<string, string>;
  timeoutMs?: number;
  requireProxyHost?: boolean;
  signal?: AbortSignal;
  /** When true, clears the timeout once response headers arrive so large media streams don't get cut off mid-body. */
  headerTimeoutOnly?: boolean;
}

async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<{ response: Response; finalUrl: string } | null> {
  let currentUrl = rawUrl;
  const timeoutMs = options.timeoutMs ?? 9000;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = parseAndValidatePublicUrl(currentUrl);
    if (!parsed) return null;
    if (options.requireProxyHost && !isAllowedProxyHost(parsed.hostname)) {
      return null;
    }
    const isPublic = await assertPublicDns(parsed.hostname);
    if (!isPublic) return null;

    let response: Response;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
    const onExternalAbort = () => controller.abort(options.signal?.reason);
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer);
        return null;
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      response = await fetch(parsed.toString(), {
        method: options.method || 'GET',
        redirect: 'manual',
        headers: options.headers,
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
      return null;
    }

    if (options.headerTimeoutOnly) {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) return null;
      try {
        currentUrl = new URL(location, parsed.toString()).toString();
        continue;
      } catch {
        return null;
      }
    }

    return { response, finalUrl: parsed.toString() };
  }

  return null;
}

async function readResponseTextLimited(response: Response, maxBytes = MAX_HTML_BYTES): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          const allowed = value.byteLength - (total - maxBytes);
          if (allowed > 0) chunks.push(value.subarray(0, allowed));
          break;
        }
        chunks.push(value);
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }
  return Buffer.concat(chunks).toString('utf-8');
}

function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*34;/gi, '"')
    .replace(/&#0*39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
}

function unescapeJsonUrl(raw: string): string {
  if (!raw) return '';
  let out = raw.trim();
  try {
    if (out.includes('\\/') || out.includes('\\u')) {
      out = out
        .replace(/\\\\\//g, '/')
        .replace(/\\\//g, '/')
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
  } catch {}
  return decodeHtmlEntities(out).trim();
}

function buildProxyUrl(imageUrl: string): string {
  return `/api/social-preview?proxy=${encodeURIComponent(imageUrl)}`;
}

function toResolvedImage(
  rawUrl: string,
  meta?: { width?: number; height?: number; alt?: string }
): ResolvedSocialImage | null {
  const clean = unescapeJsonUrl(rawUrl);
  const parsed = parseAndValidatePublicUrl(clean);
  if (!parsed) return null;
  if (parsed.protocol === 'http:' && isAllowedProxyHost(parsed.hostname)) {
    parsed.protocol = 'https:';
  }
  const finalUrl = parsed.toString();
  return {
    url: finalUrl,
    proxyUrl: isAllowedProxyHost(parsed.hostname) ? buildProxyUrl(finalUrl) : finalUrl,
    ...(meta?.width && meta.width > 0 ? { width: Math.round(meta.width) } : {}),
    ...(meta?.height && meta.height > 0 ? { height: Math.round(meta.height) } : {}),
    ...(meta?.alt ? { alt: meta.alt } : {}),
  };
}

function canonicalMediaDedupKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    // Twitter/X images: dedup by pathname without :small/:large/:orig suffixes
    if (host.includes('twimg.com')) {
      return `${host}${u.pathname.replace(/:(orig|large|medium|small|thumb)$/i, '')}`;
    }
    // Instagram / Threads CDN: dedup by filename stem
    const lastSeg = u.pathname.split('/').filter(Boolean).pop() || u.pathname;
    if (host.includes('cdninstagram.com') || host.includes('fbcdn.net') || host.includes('fbsbx.com')) {
      return lastSeg.toLowerCase();
    }
    return `${host}${u.pathname}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function isLikelyAvatarOrUiAsset(url: string): boolean {
  const lower = url.toLowerCase();
  if (lower.includes('static.cdninstagram.com/rsrc.php')) return true;
  if (lower.includes('static.xx.fbcdn.net/rsrc.php')) return true;
  if (lower.includes('profile_images/')) return true;
  if (lower.includes('abs.twimg.com/')) return true;
  if (lower.includes('emoji')) return true;
  if (/\/(s|p)(150x150|100x100|64x64|48x48|32x32)\//i.test(lower)) return true;
  if (/dst-jpg_s(150x150|100x100|64x64|32x32)/i.test(lower)) return true;
  if (/[?&]stp=[^&]*_s(150x150|100x100|64x64|32x32)/i.test(lower)) return true;
  if (/\.svg(\?|$)/i.test(lower) && (lower.includes('instagram') || lower.includes('threads') || lower.includes('facebook'))) {
    return true;
  }
  return false;
}

function dedupeImages(list: ResolvedSocialImage[]): ResolvedSocialImage[] {
  const map = new Map<string, ResolvedSocialImage>();
  for (const item of list) {
    if (!item?.url || isLikelyAvatarOrUiAsset(item.url)) continue;
    const key = canonicalMediaDedupKey(item.url);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, item);
      continue;
    }
    const prevArea = (prev.width || 0) * (prev.height || 0);
    const curArea = (item.width || 0) * (item.height || 0);
    if (curArea > prevArea) {
      map.set(key, item);
    }
  }
  return Array.from(map.values());
}

function isDirectImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function extractMetaContents(html: string): {
  ogImages: string[];
  ogVideos: string[];
  twitterImages: string[];
  ogTitle: string;
  ogDescription: string;
  ogSiteName: string;
  pageTitle: string;
} {
  const ogImages: string[] = [];
  const ogVideoExact: string[] = [];
  const ogVideoSecure: string[] = [];
  const ogVideoOther: string[] = [];
  const twitterImages: string[] = [];
  let ogTitle = '';
  let ogDescription = '';
  let ogSiteName = '';

  const metaRegex = /<meta\s+[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const propMatch = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i);
    const contentMatch = tag.match(/content\s*=\s*["']([^"']*)["']/i);
    if (!propMatch || !contentMatch) continue;

    const prop = propMatch[1].toLowerCase().trim();
    const content = decodeHtmlEntities(contentMatch[1]).trim();
    if (!content) continue;

    if (prop === 'og:image' || prop === 'og:image:url' || prop === 'og:image:secure_url') {
      if (!ogImages.includes(content)) ogImages.push(content);
    } else if (prop === 'og:video') {
      if (!ogVideoExact.includes(content)) ogVideoExact.push(content);
    } else if (prop === 'og:video:secure_url') {
      if (!ogVideoSecure.includes(content)) ogVideoSecure.push(content);
    } else if (prop === 'og:video:url' || prop === 'twitter:player:stream') {
      if (!ogVideoOther.includes(content)) ogVideoOther.push(content);
    } else if (prop === 'twitter:image' || prop === 'twitter:image:src') {
      if (!twitterImages.includes(content)) twitterImages.push(content);
    } else if (prop === 'og:title' && !ogTitle) {
      ogTitle = content;
    } else if ((prop === 'og:description' || prop === 'description') && !ogDescription) {
      ogDescription = content;
    } else if (prop === 'og:site_name' && !ogSiteName) {
      ogSiteName = content;
    }
  }

  // Exact priority: og:video -> og:video:secure_url -> other meta video tags
  const ogVideos: string[] = [];
  for (const v of [...ogVideoExact, ...ogVideoSecure, ...ogVideoOther]) {
    if (!ogVideos.includes(v)) ogVideos.push(v);
  }

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const pageTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : '';

  return { ogImages, ogVideos, twitterImages, ogTitle, ogDescription, ogSiteName, pageTitle };
}

function cleanSocialCaption(raw: string, platform?: SocialPlatform): string {
  if (!raw) return '';
  let text = decodeHtmlEntities(String(raw)).replace(/\r\n/g, '\n').trim();
  if (!text) return '';

  // Strip Instagram boilerplate prefix like: 1,234 likes, 56 comments - user on Jan 1, 2026: "caption..."
  if (platform === 'instagram') {
    const igQuoted = text.match(/^\s*[\d.,KMkm]+\s+likes?(?:,\s*[\d.,KMkm]+\s+comments?)?\s*-\s*[^:]+:\s*["“]([\s\S]*?)["”]\.?\s*$/i);
    if (igQuoted?.[1]) {
      text = igQuoted[1].trim();
    } else if (/^[\d.,KMkm]+\s+likes?(?:,\s*[\d.,KMkm]+\s+comments?)?\s*-\s*/i.test(text) && text.includes(':')) {
      const idx = text.indexOf(':');
      const rest = text.slice(idx + 1).trim().replace(/^["“]|["”]$/g, '').trim();
      if (rest) text = rest;
    }
  }

  // Collapse excessive blank lines while keeping intentional line breaks
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text.slice(0, 1200);
}

export function isHlsPlaylistUrl(rawUrl: string): boolean {
  try {
    return /\.m3u8(\?|$)/i.test(new URL(rawUrl).pathname) || /\.m3u8(\?|&|$)/i.test(rawUrl);
  } catch {
    return /\.m3u8(\?|&|$)/i.test(rawUrl);
  }
}

function toSafeVideoUrl(rawUrl: string): string | null {
  const clean = unescapeJsonUrl(rawUrl);
  const parsed = parseAndValidatePublicUrl(clean);
  if (!parsed) return null;
  if (parsed.protocol === 'http:' && isAllowedProxyHost(parsed.hostname)) {
    parsed.protocol = 'https:';
  }
  return parsed.toString();
}

function pickBestXVideoUrl(item: any): { url: string; format: 'mp4' | 'hls' } | null {
  if (!item || typeof item !== 'object') return null;

  // Collect every candidate variant from fxtwitter / vxtwitter / syndication
  const lists = [item.variants, item.formats, item.video_info?.variants];
  let bestMp4: { url: string; bitrate: number } | null = null;
  let bestHls: { url: string; bitrate: number } | null = null;

  const consider = (rawUrl: unknown, rawType?: unknown, rawBitrate?: unknown, rawWidth?: unknown, rawHeight?: unknown) => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return;
    const safe = toSafeVideoUrl(rawUrl);
    if (!safe) return;
    const ctype = String(rawType || '').toLowerCase();
    const isHls =
      isHlsPlaylistUrl(safe) ||
      ctype.includes('mpegurl') ||
      ctype.includes('application/vnd.apple.mpegurl') ||
      ctype.includes('application/x-mpegurl');
    const score =
      Number(rawBitrate || 0) ||
      Number(rawWidth || 0) * Number(rawHeight || 0) ||
      0;

    if (isHls) {
      if (!bestHls || score > bestHls.bitrate) {
        bestHls = { url: safe, bitrate: score };
      }
      return;
    }

    if (!ctype || ctype.includes('mp4') || /\.mp4(\?|$)/i.test(safe)) {
      if (!bestMp4 || score > bestMp4.bitrate) {
        bestMp4 = { url: safe, bitrate: score };
      }
    }
  };

  for (const list of lists) {
    if (!Array.isArray(list) || list.length === 0) continue;
    for (const v of list) {
      if (!v || typeof v !== 'object') continue;
      consider(
        v.url,
        v.content_type || v.mimeType || v.mime_type || v.type,
        v.bitrate ?? v.bandwidth ?? v.tbr,
        v.width,
        v.height
      );
    }
  }

  // Also inspect direct URL / HLS fields on the media object itself
  consider(item.url, item.content_type || item.mimeType, item.bitrate, item.width, item.height);
  consider(item.hls_url, 'application/x-mpegURL', item.bitrate, item.width, item.height);
  consider(item.m3u8_url, 'application/x-mpegURL', item.bitrate, item.width, item.height);
  consider(item.playlist_url, 'application/x-mpegURL', item.bitrate, item.width, item.height);

  // Prefer highest-bitrate MP4; if no MP4 exists, return HLS (.m3u8)
  if (bestMp4) return { url: (bestMp4 as { url: string }).url, format: 'mp4' };
  if (bestHls) return { url: (bestHls as { url: string }).url, format: 'hls' };
  return null;
}

function pickBestVideoUrl(node: any): { url: string; format: 'mp4' | 'hls' } | null {
  if (!node || typeof node !== 'object') return null;

  // Priority: video_versions -> playback URL (MP4 preferred, HLS .m3u8 accepted)
  const versions = node?.video_versions;
  if (Array.isArray(versions) && versions.length > 0) {
    const sorted = [...versions]
      .filter((v) => typeof v?.url === 'string' && v.url.length > 0)
      .sort(
        (a, b) =>
          Number(b.width || 0) * Number(b.height || 0) -
          Number(a.width || 0) * Number(a.height || 0)
      );
    for (const v of sorted) {
      const safe = toSafeVideoUrl(v.url);
      if (safe && !isHlsPlaylistUrl(safe)) return { url: safe, format: 'mp4' };
    }
    for (const v of sorted) {
      const safe = toSafeVideoUrl(v.url);
      if (safe) return { url: safe, format: isHlsPlaylistUrl(safe) ? 'hls' : 'mp4' };
    }
  }

  for (const field of [node?.video_url, node?.playback_url]) {
    if (typeof field === 'string' && field.length > 0) {
      const safe = toSafeVideoUrl(field);
      if (safe) return { url: safe, format: isHlsPlaylistUrl(safe) ? 'hls' : 'mp4' };
    }
  }

  return null;
}

function dedupeMediaItems(list: SocialMediaItem[]): SocialMediaItem[] {
  const map = new Map<string, SocialMediaItem>();
  for (const item of list) {
    if (!item?.url) continue;
    if (item.type === 'image' && isLikelyAvatarOrUiAsset(item.url)) continue;
    const key = `${item.type}:${canonicalMediaDedupKey(item.url)}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, item);
      continue;
    }
    const prevArea = (prev.width || 0) * (prev.height || 0);
    const curArea = (item.width || 0) * (item.height || 0);
    if (curArea > prevArea) {
      map.set(key, item);
    }
  }
  return Array.from(map.values());
}

function extractRichMediaFromPostObject(obj: any): SocialMediaItem[] {
  const results: SocialMediaItem[] = [];
  if (!obj || typeof obj !== 'object') return results;

  const pushNode = (node: any) => {
    if (!node || typeof node !== 'object') return;
    const bestImg = pickBestCandidate(node);
    const posterImg = bestImg?.url ? toResolvedImage(bestImg.url, { width: bestImg.width, height: bestImg.height }) : null;
    const videoPick = pickBestVideoUrl(node);
    if (videoPick) {
      results.push({
        type: 'video',
        url: videoPick.url,
        format: videoPick.format,
        ...(posterImg?.url ? { poster: posterImg.url } : {}),
        ...(bestImg?.width ? { width: Math.round(bestImg.width) } : {}),
        ...(bestImg?.height ? { height: Math.round(bestImg.height) } : {}),
      });
      return;
    }
    if (posterImg?.url) {
      results.push({
        type: 'image',
        url: posterImg.url,
        ...(posterImg.width ? { width: posterImg.width } : {}),
        ...(posterImg.height ? { height: posterImg.height } : {}),
      });
    }
  };

  // 1. IG GraphQL sidecar carousel
  const sidecarEdges = obj?.edge_sidecar_to_children?.edges;
  if (Array.isArray(sidecarEdges) && sidecarEdges.length > 0) {
    for (const edge of sidecarEdges) {
      pushNode(edge?.node || edge);
    }
    if (results.length > 0) return dedupeMediaItems(results);
  }

  // 2. IG / Threads REST v1 carousel_media
  if (Array.isArray(obj?.carousel_media) && obj.carousel_media.length > 0) {
    for (const slide of obj.carousel_media) {
      pushNode(slide);
    }
    if (results.length > 0) return dedupeMediaItems(results);
  }

  // 3. Single post media
  pushNode(obj);
  return dedupeMediaItems(results);
}

function pickBestCandidate(node: any): { url: string; width?: number; height?: number } | null {
  if (!node || typeof node !== 'object') return null;

  // image_versions2.candidates (IG v1 / Threads)
  const candidates = node?.image_versions2?.candidates;
  if (Array.isArray(candidates) && candidates.length > 0) {
    const sorted = [...candidates]
      .filter((c) => typeof c?.url === 'string' && c.url.length > 0)
      .sort((a, b) => (Number(b.width || 0) * Number(b.height || 0)) - (Number(a.width || 0) * Number(a.height || 0)));
    if (sorted[0]) {
      return {
        url: sorted[0].url,
        width: Number(sorted[0].width || 0) || undefined,
        height: Number(sorted[0].height || 0) || undefined,
      };
    }
  }

  // display_resources (IG GraphQL)
  const resources = node?.display_resources;
  if (Array.isArray(resources) && resources.length > 0) {
    const sorted = [...resources]
      .filter((r) => typeof r?.src === 'string' && r.src.length > 0)
      .sort((a, b) => (Number(b.config_width || 0) * Number(b.config_height || 0)) - (Number(a.config_width || 0) * Number(a.config_height || 0)));
    if (sorted[0]) {
      return {
        url: sorted[0].src,
        width: Number(sorted[0].config_width || 0) || undefined,
        height: Number(sorted[0].config_height || 0) || undefined,
      };
    }
  }

  if (typeof node?.display_url === 'string' && node.display_url.length > 0) {
    return {
      url: node.display_url,
      width: Number(node?.dimensions?.width || node?.original_width || 0) || undefined,
      height: Number(node?.dimensions?.height || node?.original_height || 0) || undefined,
    };
  }

  if (typeof node?.thumbnail_src === 'string' && node.thumbnail_src.length > 0) {
    return { url: node.thumbnail_src };
  }

  return null;
}

function extractMediaFromPostObject(obj: any): ResolvedSocialImage[] {
  const results: ResolvedSocialImage[] = [];
  if (!obj || typeof obj !== 'object') return results;

  // 1. IG GraphQL sidecar carousel
  const sidecarEdges = obj?.edge_sidecar_to_children?.edges;
  if (Array.isArray(sidecarEdges) && sidecarEdges.length > 0) {
    for (const edge of sidecarEdges) {
      const best = pickBestCandidate(edge?.node || edge);
      if (best?.url) {
        const resolved = toResolvedImage(best.url, { width: best.width, height: best.height });
        if (resolved) results.push(resolved);
      }
    }
    if (results.length > 0) return dedupeImages(results);
  }

  // 2. IG / Threads REST v1 carousel_media
  if (Array.isArray(obj?.carousel_media) && obj.carousel_media.length > 0) {
    for (const slide of obj.carousel_media) {
      const best = pickBestCandidate(slide);
      if (best?.url) {
        const resolved = toResolvedImage(best.url, { width: best.width, height: best.height });
        if (resolved) results.push(resolved);
      }
    }
    if (results.length > 0) return dedupeImages(results);
  }

  // 3. Single post media
  const single = pickBestCandidate(obj);
  if (single?.url) {
    const resolved = toResolvedImage(single.url, { width: single.width, height: single.height });
    if (resolved) results.push(resolved);
  }

  return dedupeImages(results);
}

function findMatchingPostNodeInJson(
  root: any,
  shortcode: string,
  depth = 0
): { node: any; images: ResolvedSocialImage[] } | null {
  if (!root || typeof root !== 'object' || depth > 24) return null;

  if (Array.isArray(root)) {
    for (const item of root) {
      const found = findMatchingPostNodeInJson(item, shortcode, depth + 1);
      if (found) return found;
    }
    return null;
  }

  const nodeCode =
    typeof root.shortcode === 'string'
      ? root.shortcode
      : typeof root.code === 'string'
      ? root.code
      : '';

  if (nodeCode && nodeCode === shortcode) {
    const imgs = extractMediaFromPostObject(root);
    if (imgs.length > 0) {
      return { node: root, images: imgs };
    }
  }

  // Also match direct shortcode_media objects when shortcode isn't duplicated
  if (root.shortcode_media && typeof root.shortcode_media === 'object') {
    const smCode = root.shortcode_media.shortcode || root.shortcode_media.code || '';
    if (!shortcode || !smCode || smCode === shortcode) {
      const imgs = extractMediaFromPostObject(root.shortcode_media);
      if (imgs.length > 0) {
        return { node: root.shortcode_media, images: imgs };
      }
    }
  }

  for (const key of Object.keys(root)) {
    const val = root[key];
    if (val && typeof val === 'object') {
      const found = findMatchingPostNodeInJson(val, shortcode, depth + 1);
      if (found) return found;
    }
  }

  return null;
}

function sanitizeCommentImages(rawUrls: unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawUrls) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const resolved = toResolvedImage(raw);
    if (!resolved?.url || isLikelyAvatarOrUiAsset(resolved.url)) continue;
    const key = canonicalMediaDedupKey(resolved.url);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(resolved.url);
  }
  return out;
}

function sanitizePlainCommentText(raw: unknown): string {
  return decodeHtmlEntities(String(raw || ''))
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function dedupeComments(list: SocialCommentItem[]): SocialCommentItem[] {
  const out: SocialCommentItem[] = [];
  const seen = new Set<string>();
  for (const c of list) {
    if (out.length >= MAX_COMMENTS_PER_POST) break;
    const text = sanitizePlainCommentText(c?.text);
    const images = sanitizeCommentImages(Array.isArray(c?.images) ? c.images : []);
    if (!text && images.length === 0) continue;
    const author = sanitizePlainCommentText(c?.author || 'Pengguna') || 'Pengguna';
    const handle = c?.handle ? sanitizePlainCommentText(c.handle) : undefined;
    const avatarUrl = c?.avatarUrl ? toResolvedImage(c.avatarUrl)?.url : undefined;
    const key = c?.id
      ? `id:${c.id}`
      : `${(handle || author).toLowerCase()}|${text.slice(0, 120).toLowerCase()}|${images[0] || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...(c?.id ? { id: String(c.id).slice(0, 100) } : {}),
      author: author.slice(0, 120),
      ...(handle ? { handle: handle.slice(0, 120) } : {}),
      ...(avatarUrl ? { avatarUrl } : {}),
      text: text.slice(0, 2500),
      ...(c?.createdAt ? { createdAt: String(c.createdAt).slice(0, 64) } : {}),
      ...(typeof c?.likesCount === 'number' && Number.isFinite(c.likesCount) && c.likesCount >= 0
        ? { likesCount: Math.round(c.likesCount) }
        : {}),
      ...(images.length > 0 ? { images: images.slice(0, 8) } : {}),
    });
  }
  return out;
}

function formatUnixOrIsoDate(val: unknown): string | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    const ms = val < 1e12 ? val * 1000 : val;
    try {
      return new Date(ms).toISOString();
    } catch {
      return undefined;
    }
  }
  if (typeof val === 'string' && val.trim()) {
    return val.trim();
  }
  return undefined;
}

function extractCommentsFromIgGraphNode(node: any): SocialCommentItem[] {
  const out: SocialCommentItem[] = [];
  if (!node || typeof node !== 'object') return out;

  const edgeGroups = [
    node?.edge_media_to_parent_comment?.edges,
    node?.edge_media_to_comment?.edges,
    node?.edge_media_preview_comment?.edges,
  ];

  const pushIgComment = (cn: any) => {
    if (!cn || typeof cn !== 'object') return;
    const text = typeof cn.text === 'string' ? cn.text.trim() : '';
    const owner = cn.owner || cn.user || {};
    const username = typeof owner.username === 'string' ? owner.username.trim() : '';
    const fullName = typeof owner.full_name === 'string' ? owner.full_name.trim() : '';
    const author = fullName || (username ? `@${username.replace(/^@/, '')}` : 'Instagram User');
    const handle = username ? `@${username.replace(/^@/, '')}` : undefined;
    const avatarUrl =
      typeof owner.profile_pic_url === 'string' ? owner.profile_pic_url : undefined;
    const likesCount =
      typeof cn?.edge_liked_by?.count === 'number'
        ? cn.edge_liked_by.count
        : typeof cn?.comment_like_count === 'number'
        ? cn.comment_like_count
        : undefined;
    const imgCandidates: unknown[] = [];
    if (typeof cn?.display_url === 'string') imgCandidates.push(cn.display_url);
    if (typeof cn?.image_url === 'string') imgCandidates.push(cn.image_url);
    if (typeof cn?.thumbnail_src === 'string') imgCandidates.push(cn.thumbnail_src);
    if (typeof cn?.thumbnail_url === 'string') imgCandidates.push(cn.thumbnail_url);
    if (typeof cn?.gif_url === 'string') imgCandidates.push(cn.gif_url);
    if (typeof cn?.media?.display_url === 'string') imgCandidates.push(cn.media.display_url);
    if (typeof cn?.media?.image_url === 'string') imgCandidates.push(cn.media.image_url);
    if (typeof cn?.sticker?.url === 'string') imgCandidates.push(cn.sticker.url);
    if (typeof cn?.giphy_media_info?.images?.original?.url === 'string') {
      imgCandidates.push(cn.giphy_media_info.images.original.url);
    }
    if (typeof cn?.giphy_media_info?.images?.fixed_height?.url === 'string') {
      imgCandidates.push(cn.giphy_media_info.images.fixed_height.url);
    }
    const mediaBest = pickBestCandidate(cn);
    if (mediaBest?.url) imgCandidates.push(mediaBest.url);
    if (cn?.media && typeof cn.media === 'object') {
      const nestedBest = pickBestCandidate(cn.media);
      if (nestedBest?.url) imgCandidates.push(nestedBest.url);
    }
    if (Array.isArray(cn?.attachments)) {
      for (const att of cn.attachments) {
        const bestAtt = pickBestCandidate(att?.media || att);
        if (bestAtt?.url) imgCandidates.push(bestAtt.url);
        if (typeof att?.url === 'string') imgCandidates.push(att.url);
        if (typeof att?.image_url === 'string') imgCandidates.push(att.image_url);
        if (typeof att?.media?.image_url === 'string') imgCandidates.push(att.media.image_url);
      }
    }
    const images = sanitizeCommentImages(imgCandidates);
    if (text || images.length > 0) {
      out.push({
        id: cn.id ? String(cn.id) : undefined,
        author,
        handle,
        avatarUrl,
        text,
        createdAt: formatUnixOrIsoDate(cn.created_at ?? cn.created_at_utc),
        likesCount,
        images: images.length > 0 ? images : undefined,
      });
    }

    // Nested threaded replies inside Instagram comments
    const threadedEdges = cn?.edge_threaded_comments?.edges;
    if (Array.isArray(threadedEdges)) {
      for (const te of threadedEdges) {
        pushIgComment(te?.node || te);
      }
    }
    if (Array.isArray(cn?.preview_child_comments)) {
      for (const child of cn.preview_child_comments) {
        pushIgComment(child);
      }
    }
    if (Array.isArray(cn?.child_comments)) {
      for (const child of cn.child_comments) {
        pushIgComment(child);
      }
    }
  };

  for (const edges of edgeGroups) {
    if (!Array.isArray(edges)) continue;
    for (const edge of edges) {
      pushIgComment(edge?.node || edge);
    }
  }

  if (Array.isArray(node?.preview_comments)) {
    for (const c of node.preview_comments) {
      pushIgComment(c);
    }
  }
  if (Array.isArray(node?.comments)) {
    for (const c of node.comments) {
      pushIgComment(c);
    }
  }

  return dedupeComments(out);
}

function extractCommentsFromThreadsJson(root: any, mainShortcode: string): SocialCommentItem[] {
  const out: SocialCommentItem[] = [];
  const seenNodes = new WeakSet<object>();

  const pushThreadsPost = (ti: any) => {
    const post = ti?.post || ti;
    if (!post || typeof post !== 'object') return;
    const postCode =
      typeof post.code === 'string'
        ? post.code
        : typeof post.shortcode === 'string'
        ? post.shortcode
        : '';
    if (mainShortcode && postCode === mainShortcode) return;

    const text =
      (typeof post?.caption?.text === 'string'
        ? post.caption.text
        : typeof post?.caption === 'string'
        ? post.caption
        : typeof post?.text === 'string'
        ? post.text
        : '') || '';
    const user = post?.user || post?.owner || {};
    const username = typeof user.username === 'string' ? user.username.trim() : '';

    const replyMedia = extractMediaFromPostObject(post);
    const imgCandidates: unknown[] = replyMedia.map((m) => m.url);
    const giphyUrl =
      post?.giphy_media_info?.images?.original?.url ||
      post?.giphy_media_info?.images?.fixed_height?.url ||
      post?.text_post_app_info?.link_preview_attachment?.image_url;
    if (typeof giphyUrl === 'string') imgCandidates.push(giphyUrl);
    if (post?.text_post_app_info?.share_info?.quoted_post) {
      const qMedia = extractMediaFromPostObject(post.text_post_app_info.share_info.quoted_post);
      imgCandidates.push(...qMedia.map((m) => m.url));
    }
    const images = sanitizeCommentImages(imgCandidates);
    if (!username && !text.trim() && images.length === 0) return;
    if (!text.trim() && images.length === 0) return;

    out.push({
      id: post.id ? String(post.id) : postCode || undefined,
      author:
        (typeof user.full_name === 'string' && user.full_name.trim()) ||
        (username ? `@${username.replace(/^@/, '')}` : 'Threads User'),
      handle: username ? `@${username.replace(/^@/, '')}` : undefined,
      avatarUrl: typeof user.profile_pic_url === 'string' ? user.profile_pic_url : undefined,
      text: text.trim(),
      createdAt: formatUnixOrIsoDate(post.taken_at ?? post.created_at),
      likesCount: typeof post.like_count === 'number' ? post.like_count : undefined,
      images: images.length > 0 ? images : undefined,
    });
  };

  const walk = (node: any, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 28) return;
    if (seenNodes.has(node)) return;
    seenNodes.add(node);

    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }

    // Threads Relay thread_items & reply containers contain the root post followed by replies (with text & images!)
    if (Array.isArray(node.thread_items)) {
      for (const ti of node.thread_items) {
        pushThreadsPost(ti);
      }
    }
    if (Array.isArray(node.reply_threads)) {
      for (const rt of node.reply_threads) {
        if (Array.isArray(rt?.thread_items)) {
          for (const ti of rt.thread_items) pushThreadsPost(ti);
        } else {
          pushThreadsPost(rt);
        }
      }
    }
    if (Array.isArray(node.child_posts)) {
      for (const cp of node.child_posts) {
        pushThreadsPost(cp);
      }
    }
    if (Array.isArray(node.replies)) {
      for (const r of node.replies) {
        if (r && typeof r === 'object' && (r.post || r.caption || r.user)) {
          pushThreadsPost(r);
        }
      }
    }

    for (const key of Object.keys(node)) {
      const val = node[key];
      if (val && typeof val === 'object') {
        walk(val, depth + 1);
      }
    }
  };

  walk(root, 0);
  return dedupeComments(out);
}

function extractAnyJsonScriptMedia(html: string, shortcode: string): {
  images: ResolvedSocialImage[];
  media: SocialMediaItem[];
  comments: SocialCommentItem[];
  username: string;
  caption: string;
} {
  let images: ResolvedSocialImage[] = [];
  let media: SocialMediaItem[] = [];
  const comments: SocialCommentItem[] = [];
  let username = '';
  let caption = '';

  const scriptRegex = /<script\b[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1]?.trim();
    if (!rawJson || rawJson.length < 20) continue;
    const hasCode = shortcode && rawJson.includes(shortcode);
    const hasThreadItems =
      rawJson.includes('"thread_items"') ||
      rawJson.includes('"reply_threads"') ||
      rawJson.includes('"child_posts"') ||
      rawJson.includes('edge_media_to_parent_comment') ||
      rawJson.includes('edge_media_to_comment') ||
      rawJson.includes('"preview_comments"');
    if (!hasCode && !hasThreadItems) continue;

    try {
      const parsed = JSON.parse(rawJson);
      if (hasCode) {
        const found = findMatchingPostNodeInJson(parsed, shortcode);
        if (found) {
          const rich = extractRichMediaFromPostObject(found.node);
          if (rich.length > media.length) {
            media = rich;
          }
          if (found.images.length > images.length) {
            images = found.images;
          }
          comments.push(...extractCommentsFromIgGraphNode(found.node));
          const n = found.node;
          if (!username) {
            username =
              n?.user?.username ||
              n?.owner?.username ||
              '';
          }
          if (!caption) {
            caption =
              (typeof n?.caption === 'string' ? n.caption : n?.caption?.text) ||
              n?.edge_media_to_caption?.edges?.[0]?.node?.text ||
              '';
          }
        }
      }
      if (hasThreadItems) {
        comments.push(...extractCommentsFromThreadsJson(parsed, shortcode));
      }
    } catch {
      // Skip malformed JSON scripts
    }
  }

  return {
    images: dedupeImages(images),
    media: dedupeMediaItems(media),
    comments: dedupeComments(comments),
    username,
    caption,
  };
}

function detectPlatformFromHost(hostname: string): SocialPlatform {
  const h = hostname.toLowerCase().replace(/^www\./, '').replace(/^mobile\./, '');
  if (h === 'instagram.com' || h === 'instagr.am' || h === 'ddinstagram.com' || h === 'kkinstagram.com' || h.endsWith('.cdninstagram.com')) {
    return 'instagram';
  }
  if (h === 'threads.net' || h === 'threads.com') {
    return 'threads';
  }
  if (
    h === 'x.com' ||
    h === 'twitter.com' ||
    h === 'fxtwitter.com' ||
    h === 'vxtwitter.com' ||
    h === 'fixupx.com' ||
    h === 'fixvx.com' ||
    h === 't.co' ||
    h === 'pbs.twimg.com'
  ) {
    return 'x';
  }
  return 'website';
}

function extractHandleFromUrl(url: URL, platform: SocialPlatform): string {
  const segs = url.pathname.split('/').map((s) => s.trim()).filter(Boolean);
  if (platform === 'instagram') {
    const first = segs[0] || '';
    if (first && !IG_RESERVED.has(first.toLowerCase()) && /^[a-z0-9._]{1,40}$/i.test(first)) {
      return `@${first.replace(/^@/, '')}`;
    }
    return 'Instagram';
  }
  if (platform === 'threads') {
    const atSeg = segs.find((s) => s.startsWith('@'));
    if (atSeg && /^@[a-z0-9._]{1,40}$/i.test(atSeg)) return atSeg;
    return 'Threads';
  }
  if (platform === 'x') {
    const first = segs[0] || '';
    if (first && !X_RESERVED.has(first.toLowerCase()) && /^[a-z0-9_]{1,25}$/i.test(first)) {
      return `@${first.replace(/^@/, '')}`;
    }
    return 'X';
  }
  return url.hostname.replace(/^www\./i, '');
}

// ============================================================================
// X (Twitter) Resolver
// ============================================================================
async function resolveXPost(parsedUrl: URL): Promise<SocialPreviewResult> {
  const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '').replace(/^mobile\./, '');
  let workingUrl = parsedUrl;

  if (host === 't.co') {
    const redirected = await safeFetch(parsedUrl.toString(), {
      method: 'HEAD',
      headers: { 'User-Agent': BROWSER_UA },
      timeoutMs: 6000,
    });
    if (redirected) {
      const next = parseAndValidatePublicUrl(redirected.finalUrl);
      if (next) workingUrl = next;
    }
  }

  const statusMatch = workingUrl.pathname.match(/(?:\/([A-Za-z0-9_]{1,25}))?\/status(?:es)?\/(\d+)/i);
  const pathUser = statusMatch?.[1] && !X_RESERVED.has(statusMatch[1].toLowerCase()) ? statusMatch[1] : '';
  const tweetId = statusMatch?.[2] || '';

  let accountName = pathUser ? `@${pathUser}` : extractHandleFromUrl(workingUrl, 'x');
  let caption = '';
  let images: ResolvedSocialImage[] = [];
  let media: SocialMediaItem[] = [];
  let comments: SocialCommentItem[] = [];

  if (tweetId) {
    const token = ((Number(tweetId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
    const fxUrlPrimary = `https://api.fxtwitter.com/status/${tweetId}`;
    const fxUrlUser = pathUser ? `https://api.fxtwitter.com/${pathUser}/status/${tweetId}` : '';
    const vxUrl = `https://api.vxtwitter.com/${pathUser || 'i'}/status/${tweetId}`;
    const synUrl = `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&lang=en&token=${encodeURIComponent(token || 'a')}`;

    const fetchJsonSafe = async (url: string, ua: string, timeoutMs = 6000): Promise<any | null> => {
      if (!url) return null;
      const res = await safeFetch(url, {
        headers: { 'User-Agent': ua, Accept: 'application/json' },
        timeoutMs,
      });
      if (!res?.response.ok) return null;
      try {
        return await res.response.json();
      } catch {
        return null;
      }
    };

    // Fetch FxTwitter, VxTwitter, and Syndication in parallel for speed + maximum reply/media coverage
    const [fxRes, vxRes, synRes] = await Promise.allSettled([
      fetchJsonSafe(fxUrlPrimary, 'AlfreelncSecretVault/1.0 (+preview)', 6500).then(async (d) => {
        if (d?.tweet) return d;
        return fxUrlUser ? fetchJsonSafe(fxUrlUser, 'AlfreelncSecretVault/1.0 (+preview)', 5000) : null;
      }),
      fetchJsonSafe(vxUrl, BROWSER_UA, 6500),
      fetchJsonSafe(synUrl, BROWSER_UA, 6000),
    ]);

    const fxData = fxRes.status === 'fulfilled' ? fxRes.value : null;
    const vxData = vxRes.status === 'fulfilled' ? vxRes.value : null;
    const synData = synRes.status === 'fulfilled' ? synRes.value : null;

    // 1. Parse FxTwitter (preferred for full multi-photo & HD video)
    const tweet = fxData?.tweet;
    if (tweet) {
      if (tweet.author?.screen_name) {
        accountName = `@${tweet.author.screen_name}`;
      }
      if (typeof tweet.text === 'string' && tweet.text.trim()) {
        caption = tweet.text.trim();
      }

      const collectFromMedia = (mediaObj: any) => {
        if (!mediaObj) return;
        if (Array.isArray(mediaObj.all) && mediaObj.all.length > 0) {
          for (const m of mediaObj.all) {
            const width = Number(m?.width || 0) || undefined;
            const height = Number(m?.height || 0) || undefined;
            if (m?.type === 'video' || m?.type === 'gif') {
              const vidPick = pickBestXVideoUrl(m);
              const posterImg = typeof m?.thumbnail_url === 'string' ? toResolvedImage(m.thumbnail_url, { width, height }) : null;
              if (vidPick) {
                media.push({
                  type: 'video',
                  url: vidPick.url,
                  format: vidPick.format,
                  ...(posterImg?.url ? { poster: posterImg.url } : {}),
                  ...(width ? { width: Math.round(width) } : {}),
                  ...(height ? { height: Math.round(height) } : {}),
                });
              }
              if (posterImg) images.push(posterImg);
            } else {
              const mediaUrl = m?.url || m?.thumbnail_url;
              if (typeof mediaUrl === 'string' && !/\.(mp4|m3u8)(\?|$)/i.test(mediaUrl)) {
                const resImg = toResolvedImage(mediaUrl, { width, height });
                if (resImg) {
                  images.push(resImg);
                  media.push({
                    type: 'image',
                    url: resImg.url,
                    ...(resImg.width ? { width: resImg.width } : {}),
                    ...(resImg.height ? { height: resImg.height } : {}),
                  });
                }
              }
            }
          }
        } else {
          if (Array.isArray(mediaObj.photos) && mediaObj.photos.length > 0) {
            for (const p of mediaObj.photos) {
              if (typeof p?.url === 'string') {
                const resImg = toResolvedImage(p.url, {
                  width: Number(p?.width || 0) || undefined,
                  height: Number(p?.height || 0) || undefined,
                });
                if (resImg) {
                  images.push(resImg);
                  media.push({
                    type: 'image',
                    url: resImg.url,
                    ...(resImg.width ? { width: resImg.width } : {}),
                    ...(resImg.height ? { height: resImg.height } : {}),
                  });
                }
              }
            }
          }
          if (Array.isArray(mediaObj.videos) && mediaObj.videos.length > 0) {
            for (const v of mediaObj.videos) {
              const width = Number(v?.width || 0) || undefined;
              const height = Number(v?.height || 0) || undefined;
              const vidPick = pickBestXVideoUrl(v);
              const posterImg = typeof v?.thumbnail_url === 'string' ? toResolvedImage(v.thumbnail_url, { width, height }) : null;
              if (vidPick) {
                media.push({
                  type: 'video',
                  url: vidPick.url,
                  format: vidPick.format,
                  ...(posterImg?.url ? { poster: posterImg.url } : {}),
                  ...(width ? { width: Math.round(width) } : {}),
                  ...(height ? { height: Math.round(height) } : {}),
                });
              }
              if (posterImg) images.push(posterImg);
            }
          }
        }
      };

      collectFromMedia(tweet.media);
      if (media.length === 0 && tweet.quote?.media) {
        collectFromMedia(tweet.quote.media);
      }

      const extractFxReplyImages = (mObj: any): string[] => {
        const imgs: string[] = [];
        if (!mObj) return imgs;
        const list = Array.isArray(mObj.all)
          ? mObj.all
          : [...(Array.isArray(mObj.photos) ? mObj.photos : []), ...(Array.isArray(mObj.videos) ? mObj.videos : [])];
        for (const m of list) {
          const u = m?.type === 'video' || m?.type === 'gif' ? m?.thumbnail_url : m?.url || m?.thumbnail_url;
          if (typeof u === 'string' && u.trim()) imgs.push(u);
        }
        return sanitizeCommentImages(imgs);
      };

      const collectFxReplies = (list: unknown) => {
        if (!Array.isArray(list)) return;
        for (const r of list) {
          if (!r || typeof r !== 'object') continue;
          const rAuthor = r.author?.name || (r.author?.screen_name ? `@${r.author.screen_name}` : 'X User');
          const rHandle = r.author?.screen_name ? `@${r.author.screen_name}` : undefined;
          const rImgs = extractFxReplyImages(r.media);
          const rText = typeof r.text === 'string' ? r.text.trim() : '';
          if (!rText && rImgs.length === 0) continue;
          comments.push({
            id: r.id ? String(r.id) : undefined,
            author: rAuthor,
            handle: rHandle,
            avatarUrl: typeof r.author?.avatar_url === 'string' ? r.author.avatar_url : undefined,
            text: rText,
            createdAt: formatUnixOrIsoDate(r.created_at ?? r.created_timestamp),
            likesCount: typeof r.likes === 'number' ? r.likes : undefined,
            images: rImgs.length > 0 ? rImgs : undefined,
          });
        }
      };

      collectFxReplies(fxData?.replies);
      collectFxReplies(tweet?.replies);
      collectFxReplies(fxData?.thread);
      collectFxReplies(fxData?.conversation);
      collectFxReplies(tweet?.conversation);
      if (tweet.quote && (tweet.quote.text || tweet.quote.media)) {
        const qImgs = extractFxReplyImages(tweet.quote.media);
        comments.push({
          id: tweet.quote.id ? `quote:${tweet.quote.id}` : undefined,
          author:
            tweet.quote.author?.name ||
            (tweet.quote.author?.screen_name ? `@${tweet.quote.author.screen_name}` : 'Kutipan X'),
          handle: tweet.quote.author?.screen_name ? `@${tweet.quote.author.screen_name}` : undefined,
          avatarUrl:
            typeof tweet.quote.author?.avatar_url === 'string' ? tweet.quote.author.avatar_url : undefined,
          text: typeof tweet.quote.text === 'string' ? tweet.quote.text.trim() : '',
          createdAt: formatUnixOrIsoDate(tweet.quote.created_at ?? tweet.quote.created_timestamp),
          likesCount: typeof tweet.quote.likes === 'number' ? tweet.quote.likes : undefined,
          images: qImgs.length > 0 ? qImgs : undefined,
        });
      }
    }

    // 2. Parse VxTwitter (fills missing media AND always merges extra replies/quote tweets)
    if (vxData && typeof vxData === 'object') {
      if (vxData.user_screen_name && (accountName === 'X' || !accountName)) {
        accountName = `@${vxData.user_screen_name}`;
      }
      if (!caption && typeof vxData.text === 'string') caption = vxData.text.trim();
      if (media.length === 0) {
        if (Array.isArray(vxData.media_extended)) {
          for (const m of vxData.media_extended) {
            const width = Number(m?.size?.width || 0) || undefined;
            const height = Number(m?.size?.height || 0) || undefined;
            if (m?.type === 'video' || m?.type === 'gif') {
              const vidPick = pickBestXVideoUrl(m);
              const posterImg = typeof m?.thumbnail_url === 'string' ? toResolvedImage(m.thumbnail_url, { width, height }) : null;
              if (vidPick) {
                media.push({
                  type: 'video',
                  url: vidPick.url,
                  format: vidPick.format,
                  ...(posterImg?.url ? { poster: posterImg.url } : {}),
                  ...(width ? { width: Math.round(width) } : {}),
                  ...(height ? { height: Math.round(height) } : {}),
                });
              }
              if (posterImg) images.push(posterImg);
            } else if (typeof m?.url === 'string') {
              const resImg = toResolvedImage(m.url, { width, height });
              if (resImg) {
                images.push(resImg);
                media.push({
                  type: 'image',
                  url: resImg.url,
                  ...(resImg.width ? { width: resImg.width } : {}),
                  ...(resImg.height ? { height: resImg.height } : {}),
                });
              }
            }
          }
        } else if (Array.isArray(vxData.mediaURLs)) {
          for (const u of vxData.mediaURLs) {
            if (typeof u === 'string') {
              if (/\.(mp4|m3u8)(\?|$)/i.test(u)) {
                const vidUrl = toSafeVideoUrl(u);
                if (vidUrl) {
                  media.push({
                    type: 'video',
                    url: vidUrl,
                    format: isHlsPlaylistUrl(vidUrl) ? 'hls' : 'mp4',
                  });
                }
              } else {
                const resImg = toResolvedImage(u);
                if (resImg) {
                  images.push(resImg);
                  media.push({ type: 'image', url: resImg.url });
                }
              }
            }
          }
        }
      }
      if (Array.isArray(vxData.replies)) {
        for (const r of vxData.replies) {
          if (!r || typeof r !== 'object') continue;
          const rText = typeof r.text === 'string' ? r.text.trim() : '';
          const rImgList: unknown[] = [];
          if (Array.isArray(r.media_extended)) {
            for (const rm of r.media_extended) {
              const u = rm?.type === 'video' || rm?.type === 'gif' ? rm?.thumbnail_url : rm?.url || rm?.thumbnail_url;
              if (typeof u === 'string') rImgList.push(u);
            }
          }
          const rImgs = sanitizeCommentImages(rImgList);
          if (!rText && rImgs.length === 0) continue;
          comments.push({
            id: r.tweetID ? String(r.tweetID) : r.id ? String(r.id) : undefined,
            author: r.user_name || (r.user_screen_name ? `@${r.user_screen_name}` : 'X User'),
            handle: r.user_screen_name ? `@${r.user_screen_name}` : undefined,
            avatarUrl: typeof r.user_profile_image_url === 'string' ? r.user_profile_image_url : undefined,
            text: rText,
            createdAt: formatUnixOrIsoDate(r.date_epoch ?? r.date),
            likesCount: typeof r.likes === 'number' ? r.likes : undefined,
            images: rImgs.length > 0 ? rImgs : undefined,
          });
        }
      }
      if (vxData.qrt && (vxData.qrt.text || Array.isArray(vxData.qrt.media_extended))) {
        const qImgList: unknown[] = [];
        if (Array.isArray(vxData.qrt.media_extended)) {
          for (const qm of vxData.qrt.media_extended) {
            const u = qm?.type === 'video' || qm?.type === 'gif' ? qm?.thumbnail_url : qm?.url || qm?.thumbnail_url;
            if (typeof u === 'string') qImgList.push(u);
          }
        }
        const qImgs = sanitizeCommentImages(qImgList);
        if (vxData.qrt.text || qImgs.length > 0) {
          comments.push({
            id: vxData.qrt.tweetID ? `quote:${vxData.qrt.tweetID}` : undefined,
            author: vxData.qrt.user_name || (vxData.qrt.user_screen_name ? `@${vxData.qrt.user_screen_name}` : 'Kutipan X'),
            handle: vxData.qrt.user_screen_name ? `@${vxData.qrt.user_screen_name}` : undefined,
            avatarUrl: typeof vxData.qrt.user_profile_image_url === 'string' ? vxData.qrt.user_profile_image_url : undefined,
            text: typeof vxData.qrt.text === 'string' ? vxData.qrt.text.trim() : '',
            createdAt: formatUnixOrIsoDate(vxData.qrt.date_epoch ?? vxData.qrt.date),
            likesCount: typeof vxData.qrt.likes === 'number' ? vxData.qrt.likes : undefined,
            images: qImgs.length > 0 ? qImgs : undefined,
          });
        }
      }
    }

    // 3. Parse Twitter Syndication (fills missing media + always merges parent/quoted context)
    if (synData && typeof synData === 'object') {
      if (synData.user?.screen_name && (accountName === 'X' || !accountName)) {
        accountName = `@${synData.user.screen_name}`;
      }
      if (!caption && typeof synData.text === 'string') caption = synData.text.trim();
      if (media.length === 0) {
        const mediaList = Array.isArray(synData.mediaDetails) ? synData.mediaDetails : [];
        for (const m of mediaList) {
          const width = Number(m?.original_info?.width || 0) || undefined;
          const height = Number(m?.original_info?.height || 0) || undefined;
          const mediaUrl = m?.media_url_https || m?.media_url;
          const posterImg = typeof mediaUrl === 'string'
            ? toResolvedImage(mediaUrl.includes('?') ? mediaUrl : `${mediaUrl}?name=large`, { width, height })
            : null;

          const vidPick = pickBestXVideoUrl(m);
          if (vidPick) {
            media.push({
              type: 'video',
              url: vidPick.url,
              format: vidPick.format,
              ...(posterImg?.url ? { poster: posterImg.url } : {}),
              ...(width ? { width: Math.round(width) } : {}),
              ...(height ? { height: Math.round(height) } : {}),
            });
            if (posterImg) images.push(posterImg);
          } else if (posterImg) {
            images.push(posterImg);
            media.push({
              type: 'image',
              url: posterImg.url,
              ...(posterImg.width ? { width: posterImg.width } : {}),
              ...(posterImg.height ? { height: posterImg.height } : {}),
            });
          }
        }
      }
      const pushSynContext = (ctx: any, prefix: string) => {
        if (!ctx || typeof ctx !== 'object') return;
        const cText = typeof ctx.text === 'string' ? ctx.text.trim() : '';
        const cMedia: unknown[] = [];
        if (Array.isArray(ctx.mediaDetails)) {
          for (const cm of ctx.mediaDetails) {
            const u = cm?.media_url_https || cm?.media_url;
            if (typeof u === 'string') {
              cMedia.push(u.includes('?') ? u : `${u}?name=large`);
            }
          }
        }
        const cImgs = sanitizeCommentImages(cMedia);
        if (!cText && cImgs.length === 0) return;
        comments.push({
          id: ctx.id_str ? `${prefix}:${ctx.id_str}` : undefined,
          author: ctx.user?.name || (ctx.user?.screen_name ? `@${ctx.user.screen_name}` : 'X User'),
          handle: ctx.user?.screen_name ? `@${ctx.user.screen_name}` : undefined,
          avatarUrl: typeof ctx.user?.profile_image_url_https === 'string' ? ctx.user.profile_image_url_https : undefined,
          text: cText,
          createdAt: formatUnixOrIsoDate(ctx.created_at),
          likesCount: typeof ctx.favorite_count === 'number' ? ctx.favorite_count : undefined,
          images: cImgs.length > 0 ? cImgs : undefined,
        });
      };
      pushSynContext(synData.parent, 'parent');
      pushSynContext(synData.quoted_tweet, 'quote');
    }

    images = dedupeImages(images);
    media = dedupeMediaItems(media);
    comments = dedupeComments(comments);
  }

  return {
    ok: media.length > 0 || images.length > 0,
    platform: 'x',
    accountName,
    title: '',
    caption: cleanSocialCaption(caption, 'x'),
    sourceUrl: workingUrl.toString(),
    images,
    media: media.length > 0 ? media : images.map((im) => ({ type: 'image' as const, url: im.url, width: im.width, height: im.height })),
    comments: dedupeComments(comments),
    warning:
      media.length === 0 && images.length === 0
        ? 'Media tidak ditemukan pada postingan X/Twitter ini (mungkin akun privat, teks saja, atau postingan dihapus).'
        : undefined,
  };
}

// ============================================================================
// Instagram Resolver
// ============================================================================
function extractInstagramShortcode(url: URL): { kind: string; code: string } | null {
  const m = url.pathname.match(/\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (m) {
    const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
    return { kind, code: m[2] };
  }
  return null;
}

function parseInstagramEmbedHtml(html: string, shortcode: string): {
  images: ResolvedSocialImage[];
  media: SocialMediaItem[];
  comments: SocialCommentItem[];
  username: string;
  caption: string;
} {
  let images: ResolvedSocialImage[] = [];
  let media: SocialMediaItem[] = [];
  const comments: SocialCommentItem[] = [];
  let username = '';
  let caption = '';

  // 1. Parse embedded contextJSON / gql_data (contains full carousel sidecar slides, videos & comments!)
  const ctxMatch = html.match(/"contextJSON"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (ctxMatch?.[1]) {
    try {
      const innerStr = JSON.parse(`"${ctxMatch[1]}"`);
      const parsedCtx = JSON.parse(innerStr);
      const found = findMatchingPostNodeInJson(parsedCtx, shortcode);
      if (found) {
        images.push(...found.images);
        media.push(...extractRichMediaFromPostObject(found.node));
        comments.push(...extractCommentsFromIgGraphNode(found.node));
        const n = found.node;
        username = n?.owner?.username || n?.user?.username || '';
        caption =
          n?.edge_media_to_caption?.edges?.[0]?.node?.text ||
          (typeof n?.caption === 'string' ? n.caption : n?.caption?.text) ||
          '';
      }
      // Fallback: check top-level gql_data.shortcode_media
      const sm = parsedCtx?.gql_data?.shortcode_media;
      if (sm) {
        comments.push(...extractCommentsFromIgGraphNode(sm));
      }
      if (media.length === 0 && sm) {
        media.push(...extractRichMediaFromPostObject(sm));
      }
      if (images.length === 0 && sm) {
        images.push(...extractMediaFromPostObject(sm));
        if (!username && sm?.owner?.username) username = sm.owner.username;
        if (!caption && sm?.edge_media_to_caption?.edges?.[0]?.node?.text) {
          caption = sm.edge_media_to_caption.edges[0].node.text;
        }
      }
    } catch {
      // continue to regex fallback
    }
  }

  // Extract meta tags first so we respect exact video priority:
  // 1. og:video -> 2. og:video:secure_url -> 3. video_versions (JSON) -> 4. playback_url / video_url (MP4 or HLS .m3u8)
  const meta = extractMetaContents(html);
  const posterFromMeta = meta.ogImages[0] ? toResolvedImage(meta.ogImages[0])?.url : undefined;

  if (media.length === 0 && meta.ogVideos.length > 0) {
    for (const v of meta.ogVideos) {
      const safeVid = toSafeVideoUrl(v);
      if (safeVid) {
        media.push({
          type: 'video',
          url: safeVid,
          format: isHlsPlaylistUrl(safeVid) ? 'hls' : 'mp4',
          ...(posterFromMeta ? { poster: posterFromMeta } : {}),
        });
      }
    }
  }

  // 2. Regex fallback for video_versions, video_url, playback_url & display_url inside escaped/unescaped JSON
  if (media.length === 0) {
    const vvRegex = /"video_versions"\s*:\s*(\[[\s\S]{10,4000}?\])/;
    const vvMatch = html.match(vvRegex);
    if (vvMatch?.[1]) {
      try {
        const versions = JSON.parse(vvMatch[1]);
        const vidPick = pickBestVideoUrl({ video_versions: versions });
        if (vidPick) {
          media.push({
            type: 'video',
            url: vidPick.url,
            format: vidPick.format,
            ...(posterFromMeta ? { poster: posterFromMeta } : {}),
          });
        }
      } catch {}
    }
  }

  if (media.length === 0) {
    const playbackRegex = /"(?:video_url|playback_url)"\s*\\?:\s*\\?"(https?:[^"\\]+(?:\\.[^"\\]*)*)"/gi;
    let vm: RegExpExecArray | null;
    while ((vm = playbackRegex.exec(html)) !== null) {
      const safeVid = toSafeVideoUrl(vm[1]);
      if (safeVid && (safeVid.includes('cdninstagram.com') || safeVid.includes('fbcdn.net') || isHlsPlaylistUrl(safeVid))) {
        media.push({
          type: 'video',
          url: safeVid,
          format: isHlsPlaylistUrl(safeVid) ? 'hls' : 'mp4',
          ...(posterFromMeta ? { poster: posterFromMeta } : {}),
        });
      }
    }
  }

  if (images.length === 0) {
    const displayUrlRegex = /"display_url"\s*\\?:\s*\\?"(https?:[^"\\]+(?:\\.[^"\\]*)*)"/gi;
    let m: RegExpExecArray | null;
    while ((m = displayUrlRegex.exec(html)) !== null) {
      const unescaped = unescapeJsonUrl(m[1]);
      if (unescaped && (unescaped.includes('cdninstagram.com') || unescaped.includes('fbcdn.net'))) {
        const resolved = toResolvedImage(unescaped);
        if (resolved) images.push(resolved);
      }
    }
  }

  // 3. EmbeddedMediaImage tag fallback
  if (images.length === 0) {
    const imgMatch = html.match(/<img[^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]+src=["']([^"']+)["']/i)
      || html.match(/<img[^>]+src=["']([^"']+)["'][^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["']/i);
    if (imgMatch?.[1]) {
      const resolved = toResolvedImage(decodeHtmlEntities(imgMatch[1]));
      if (resolved) images.push(resolved);
    }
  }

  if (images.length === 0) {
    for (const u of [...meta.ogImages, ...meta.twitterImages]) {
      const resolved = toResolvedImage(u);
      if (resolved) images.push(resolved);
    }
  }

  // Ensure video items carry a poster thumbnail whenever available
  const fallbackPoster = posterFromMeta || images[0]?.url;
  if (fallbackPoster) {
    media = media.map((m) => (m.type === 'video' && !m.poster ? { ...m, poster: fallbackPoster } : m));
  }

  if (!username) {
    const userMatch = html.match(/class=["'][^"']*(?:UsernameText|CaptionUsername)[^"']*["'][^>]*>([^<]+)</i);
    if (userMatch?.[1]) username = decodeHtmlEntities(userMatch[1]).trim().replace(/^@/, '');
  }
  if (!caption && meta.ogDescription) {
    caption = meta.ogDescription;
  }

  // Parse HTML comment blocks if Instagram embed rendered them directly
  const igCommentRegex = /<(?:div|li)[^>]*class=["'][^"']*(?:CaptionComment|CommentItem|Comment)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|li)>/gi;
  let cmMatch: RegExpExecArray | null;
  while ((cmMatch = igCommentRegex.exec(html)) !== null) {
    const block = cmMatch[1] || '';
    const uMatch = block.match(/<(?:a|span)[^>]*>([^<]+)<\/(?:a|span)>/i);
    const author = uMatch?.[1] ? decodeHtmlEntities(uMatch[1]).trim() : '';
    const textOnly = decodeHtmlEntities(
      block
        .replace(/<(?:a|span)[^>]*>[\s\S]*?<\/(?:a|span)>/i, '')
        .replace(/<[^>]+>/g, ' ')
    ).trim();
    const imgMatches = Array.from(block.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)).map((m) =>
      decodeHtmlEntities(m[1])
    );
    const imgs = sanitizeCommentImages(imgMatches);
    if (author && (textOnly || imgs.length > 0)) {
      comments.push({
        author: `@${author.replace(/^@/, '')}`,
        handle: `@${author.replace(/^@/, '')}`,
        text: textOnly,
        images: imgs.length > 0 ? imgs : undefined,
      });
    }
  }

  // Fallback scan of embedded JSON scripts for comments when embed HTML omits inline comment blocks
  if (comments.length === 0) {
    const extraJson = extractAnyJsonScriptMedia(html, shortcode);
    if (extraJson.comments.length > 0) {
      comments.push(...extraJson.comments);
    }
  }

  const dedupedImages = dedupeImages(images);
  const dedupedMedia = dedupeMediaItems(
    media.length > 0
      ? media
      : dedupedImages.map((im) => ({ type: 'image' as const, url: im.url, width: im.width, height: im.height }))
  );

  return {
    images: dedupedImages,
    media: dedupedMedia,
    comments: dedupeComments(comments),
    username,
    caption,
  };
}

async function resolveInstagramPost(parsedUrl: URL): Promise<SocialPreviewResult> {
  let workingUrl = parsedUrl;

  // Handle /share/p/... or instagr.am redirects
  if (
    workingUrl.hostname.toLowerCase().includes('instagr.am') ||
    /\/share\//i.test(workingUrl.pathname)
  ) {
    const redirected = await safeFetch(workingUrl.toString(), {
      method: 'GET',
      headers: { 'User-Agent': CRAWLER_UA },
      timeoutMs: 7000,
    });
    if (redirected) {
      const next = parseAndValidatePublicUrl(redirected.finalUrl);
      if (next) workingUrl = next;
    }
  }

  const parsedCode = extractInstagramShortcode(workingUrl);
  let accountName = extractHandleFromUrl(workingUrl, 'instagram');
  let caption = '';
  let images: ResolvedSocialImage[] = [];
  let media: SocialMediaItem[] = [];
  let comments: SocialCommentItem[] = [];

  if (parsedCode) {
    const { kind, code } = parsedCode;
    const fetchHtmlSafe = async (targetUrl: string, ua: string, timeoutMs = 6500): Promise<string | null> => {
      const res = await safeFetch(targetUrl, {
        headers: {
          'User-Agent': ua,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
        },
        timeoutMs,
      });
      if (!res?.response.ok) return null;
      return readResponseTextLimited(res.response);
    };

    const embedPrimary = `https://www.instagram.com/${kind}/${code}/embed/captioned/`;
    const embedAlt = `https://www.instagram.com/p/${code}/embed/captioned/`;
    const canonical = `https://www.instagram.com/${kind}/${code}/`;

    // Run embed and direct canonical fetches in parallel to cut latency from ~30s to ~3-6s
    const tasks = [
      fetchHtmlSafe(embedPrimary, BROWSER_UA, 7000),
      ...(embedAlt !== embedPrimary ? [fetchHtmlSafe(embedAlt, BROWSER_UA, 6500)] : []),
      fetchHtmlSafe(canonical, BROWSER_UA, 7000),
      fetchHtmlSafe(canonical, CRAWLER_UA, 6000),
    ];

    const settled = await Promise.allSettled(tasks);
    for (const s of settled) {
      if (s.status !== 'fulfilled' || !s.value) continue;
      const html = s.value;

      const parsedEmbed = parseInstagramEmbedHtml(html, code);
      if (parsedEmbed.username && accountName === 'Instagram') {
        accountName = `@${parsedEmbed.username.replace(/^@/, '')}`;
      }
      if (!caption && parsedEmbed.caption) caption = parsedEmbed.caption;
      if (parsedEmbed.images.length > images.length) images = parsedEmbed.images;
      if (parsedEmbed.media.length > media.length) media = parsedEmbed.media;
      if (parsedEmbed.comments.length > 0) {
        comments = dedupeComments([...comments, ...parsedEmbed.comments]);
      }

      const jsonRes = extractAnyJsonScriptMedia(html, code);
      if (jsonRes.media.length > media.length) media = jsonRes.media;
      if (jsonRes.comments.length > 0) {
        comments = dedupeComments([...comments, ...jsonRes.comments]);
      }
      if (jsonRes.images.length > images.length) {
        images = jsonRes.images;
        if (jsonRes.username && accountName === 'Instagram') {
          accountName = `@${jsonRes.username.replace(/^@/, '')}`;
        }
        if (!caption && jsonRes.caption) caption = jsonRes.caption;
      }

      if (media.length === 0 && images.length === 0) {
        const meta = extractMetaContents(html);
        const metaImgs = [...meta.ogImages, ...meta.twitterImages]
          .map((u) => toResolvedImage(u))
          .filter((x): x is ResolvedSocialImage => Boolean(x));
        const dedupedMeta = dedupeImages(metaImgs);
        if (dedupedMeta.length > 0) images = dedupedMeta;
        if (meta.ogVideos.length > 0) {
          const posterUrl = dedupedMeta[0]?.url;
          for (const v of meta.ogVideos) {
            const safeVid = toSafeVideoUrl(v);
            if (safeVid) media.push({ type: 'video', url: safeVid, ...(posterUrl ? { poster: posterUrl } : {}) });
          }
        } else if (dedupedMeta.length > 0) {
          media = dedupedMeta.map((im) => ({ type: 'image' as const, url: im.url, width: im.width, height: im.height }));
        }
        if (!caption && meta.ogDescription) caption = meta.ogDescription;
        if (accountName === 'Instagram' && meta.ogTitle) {
          const handleMatch = meta.ogTitle.match(/@([a-z0-9._]+)/i);
          if (handleMatch?.[1]) accountName = `@${handleMatch[1]}`;
        }
      }
    }
  } else {
    // Profile or other Instagram page
    const res = await safeFetch(workingUrl.toString(), {
      headers: { 'User-Agent': CRAWLER_UA, Accept: 'text/html' },
      timeoutMs: 7000,
    });
    if (res?.response.ok) {
      const html = await readResponseTextLimited(res.response);
      const meta = extractMetaContents(html);
      const metaImgs = [...meta.ogImages, ...meta.twitterImages]
        .map((u) => toResolvedImage(u))
        .filter((x): x is ResolvedSocialImage => Boolean(x));
      images = dedupeImages(metaImgs);
      media = images.map((im) => ({ type: 'image' as const, url: im.url, width: im.width, height: im.height }));
      caption = meta.ogDescription || '';
    }
  }

  return {
    ok: media.length > 0 || images.length > 0,
    platform: 'instagram',
    accountName,
    title: '',
    caption: cleanSocialCaption(caption, 'instagram'),
    sourceUrl: workingUrl.toString(),
    images,
    media: dedupeMediaItems(media.length > 0 ? media : images.map((im) => ({ type: 'image' as const, url: im.url, width: im.width, height: im.height }))),
    comments: dedupeComments(comments),
    warning:
      media.length === 0 && images.length === 0
        ? 'Instagram membatasi akses otomatis ke postingan ini (mungkin akun privat atau memerlukan login). Gunakan opsi unggah gambar manual sebagai cadangan.'
        : undefined,
  };
}

// ============================================================================
// Threads Resolver
// ============================================================================
async function resolveThreadsPost(parsedUrl: URL): Promise<SocialPreviewResult> {
  const pathStr = parsedUrl.pathname;
  const codeMatch = pathStr.match(/\/(?:post|t)\/([A-Za-z0-9_-]+)/i);
  const code = codeMatch?.[1] || '';
  let accountName = extractHandleFromUrl(parsedUrl, 'threads');
  let caption = '';
  let images: ResolvedSocialImage[] = [];
  let media: SocialMediaItem[] = [];
  let comments: SocialCommentItem[] = [];

  const candidateUrls: string[] = [];
  const rawCanonical = parsedUrl.toString();
  candidateUrls.push(rawCanonical);
  if (parsedUrl.hostname.includes('threads.net')) {
    candidateUrls.push(rawCanonical.replace(/threads\.net/i, 'threads.com'));
  } else if (parsedUrl.hostname.includes('threads.com')) {
    candidateUrls.push(rawCanonical.replace(/threads\.com/i, 'threads.net'));
  }
  if (code) {
    const cleanPath = pathStr.replace(/\/+$/, '');
    candidateUrls.push(`https://www.threads.com${cleanPath}/embed`);
    candidateUrls.push(`https://www.threads.net${cleanPath}/embed`);
  }

  const seenUrls = new Set<string>();
  const uniqueUrls = candidateUrls.filter((u) => {
    if (seenUrls.has(u)) return false;
    seenUrls.add(u);
    return true;
  });

  // Fetch threads.com, threads.net, and /embed in parallel for fast media + maximum replies coverage
  const fetchThreadsHtml = async (targetUrl: string, ua: string) => {
    const res = await safeFetch(targetUrl, {
      headers: {
        'User-Agent': ua,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
      },
      timeoutMs: 7000,
    });
    if (!res?.response.ok) return null;
    const html = await readResponseTextLimited(res.response);
    return { targetUrl, html };
  };

  const parallelRequests = uniqueUrls.map((u) => fetchThreadsHtml(u, BROWSER_UA));
  const settledThreads = await Promise.allSettled(parallelRequests);

  for (const s of settledThreads) {
    if (s.status !== 'fulfilled' || !s.value) continue;
    const { targetUrl, html } = s.value;
    const isEmbed = targetUrl.endsWith('/embed');

    if (code) {
      const jsonRes = extractAnyJsonScriptMedia(html, code);
      if (jsonRes.media.length > media.length) media = jsonRes.media;
      if (jsonRes.comments.length > 0) {
        comments = dedupeComments([...comments, ...jsonRes.comments]);
      }
      if (jsonRes.images.length > images.length) {
        images = jsonRes.images;
        if (jsonRes.username && accountName === 'Threads') {
          accountName = `@${jsonRes.username.replace(/^@/, '')}`;
        }
        if (!caption && jsonRes.caption) caption = jsonRes.caption;
      }
    }

    if (media.length === 0 && isEmbed) {
      const vidRegex = /<(?:video|source)\b[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
      let vm: RegExpExecArray | null;
      while ((vm = vidRegex.exec(html)) !== null) {
        const safeVid = toSafeVideoUrl(vm[1]);
        if (safeVid && (safeVid.includes('cdninstagram.com') || safeVid.includes('fbcdn.net'))) {
          media.push({ type: 'video', url: safeVid });
        }
      }
    }
    if (images.length === 0 && isEmbed) {
      const imgRegex = /<img\b[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
      let m: RegExpExecArray | null;
      const foundImgs: ResolvedSocialImage[] = [];
      while ((m = imgRegex.exec(html)) !== null) {
        const url = decodeHtmlEntities(m[1]);
        if (url.includes('cdninstagram.com') || url.includes('fbcdn.net')) {
          const resolved = toResolvedImage(url);
          if (resolved) foundImgs.push(resolved);
        }
      }
      const deduped = dedupeImages(foundImgs);
      if (deduped.length > 0) images = deduped;
    }

    if (media.length === 0 && images.length === 0) {
      const meta = extractMetaContents(html);
      const metaImgs = [...meta.ogImages, ...meta.twitterImages]
        .filter((u) => {
          const low = u.toLowerCase();
          return !low.includes('threads-logo') && !low.includes('rsrc.php');
        })
        .map((u) => toResolvedImage(u))
        .filter((x): x is ResolvedSocialImage => Boolean(x));
      const dedupedMeta = dedupeImages(metaImgs);
      if (dedupedMeta.length > 0) images = dedupedMeta;
      if (meta.ogVideos.length > 0) {
        const posterUrl = dedupedMeta[0]?.url;
        for (const v of meta.ogVideos) {
          const safeVid = toSafeVideoUrl(v);
          if (safeVid) media.push({ type: 'video', url: safeVid, ...(posterUrl ? { poster: posterUrl } : {}) });
        }
      } else if (dedupedMeta.length > 0) {
        media = dedupedMeta.map((im) => ({ type: 'image' as const, url: im.url, width: im.width, height: im.height }));
      }
      if (!caption && meta.ogDescription) caption = meta.ogDescription;
      if (accountName === 'Threads' && meta.ogTitle) {
        const handleMatch = meta.ogTitle.match(/@([a-z0-9._]+)/i);
        if (handleMatch?.[1]) accountName = `@${handleMatch[1]}`;
      }
    }
  }

  const finalMedia = dedupeMediaItems(
    media.length > 0
      ? media
      : images.map((im) => ({ type: 'image' as const, url: im.url, width: im.width, height: im.height }))
  );

  return {
    ok: finalMedia.length > 0 || images.length > 0,
    platform: 'threads',
    accountName,
    title: '',
    caption: cleanSocialCaption(caption, 'threads'),
    sourceUrl: parsedUrl.toString(),
    images,
    media: finalMedia,
    comments: dedupeComments(comments),
    warning:
      finalMedia.length === 0 && images.length === 0
        ? 'Threads membatasi akses otomatis ke postingan ini (mungkin akun privat atau teks saja). Gunakan opsi unggah gambar manual sebagai cadangan.'
        : undefined,
  };
}

// ============================================================================
// Generic Website & Direct Image Resolver
// ============================================================================
async function resolveGenericUrl(parsedUrl: URL): Promise<SocialPreviewResult> {
  const urlStr = parsedUrl.toString();
  const host = parsedUrl.hostname.replace(/^www\./i, '');

  if (isDirectImageUrl(urlStr)) {
    const resolved = toResolvedImage(urlStr);
    return {
      ok: Boolean(resolved),
      platform: detectPlatformFromHost(parsedUrl.hostname),
      accountName: host,
      title: '',
      caption: '',
      sourceUrl: urlStr,
      images: resolved ? [resolved] : [],
    };
  }

  const res = await safeFetch(urlStr, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,image/*;q=0.9,*/*;q=0.8',
    },
    timeoutMs: 8000,
  });

  if (!res?.response.ok) {
    return {
      ok: false,
      platform: 'website',
      accountName: host,
      title: '',
      caption: '',
      sourceUrl: urlStr,
      images: [],
      warning: 'Tidak dapat membaca gambar dari tautan tersebut.',
    };
  }

  const contentType = (res.response.headers.get('content-type') || '').toLowerCase();
  if (contentType.startsWith('image/')) {
    const resolved = toResolvedImage(res.finalUrl);
    return {
      ok: Boolean(resolved),
      platform: detectPlatformFromHost(parsedUrl.hostname),
      accountName: host,
      title: '',
      caption: '',
      sourceUrl: res.finalUrl,
      images: resolved ? [resolved] : [],
    };
  }

  const html = await readResponseTextLimited(res.response);
  const meta = extractMetaContents(html);

  const resolveCandidates = (list: string[]): ResolvedSocialImage[] =>
    list
      .map((u) => {
        try {
          return new URL(u, res.finalUrl).toString();
        } catch {
          return u;
        }
      })
      .map((u) => toResolvedImage(u))
      .filter((x): x is ResolvedSocialImage => Boolean(x));

  // Priority order: 1. og:image -> 2. twitter:image -> 3. apple-touch-icon / favicon
  let images = dedupeImages(resolveCandidates([...meta.ogImages, ...meta.twitterImages]));

  if (images.length === 0) {
    const touchIcons: string[] = [];
    const regularIcons: string[] = [];
    const linkRegex = /<link\s+[^>]*>/gi;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkRegex.exec(html)) !== null) {
      const tag = linkMatch[0];
      const relMatch = tag.match(/rel\s*=\s*["']([^"']+)["']/i);
      const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
      if (!relMatch || !hrefMatch) continue;
      const rel = relMatch[1].toLowerCase().trim();
      const href = decodeHtmlEntities(hrefMatch[1]).trim();
      if (!href || /^data:/i.test(href) || /^javascript:/i.test(href)) continue;
      if (rel.includes('apple-touch-icon')) {
        touchIcons.push(href);
      } else if (/\bicon\b/.test(rel)) {
        regularIcons.push(href);
      }
    }
    const fallbackIcons = [...touchIcons, ...regularIcons];
    if (fallbackIcons.length > 0) {
      images = dedupeImages(resolveCandidates(fallbackIcons));
    }
  }

  return {
    ok: images.length > 0,
    platform: 'website',
    accountName: meta.ogSiteName || host,
    title: meta.ogTitle || meta.pageTitle || '',
    caption: cleanSocialCaption(meta.ogDescription || '', 'website'),
    sourceUrl: res.finalUrl,
    images,
    warning: images.length === 0 ? 'Tidak ada pratinjau gambar yang ditemukan pada halaman ini.' : undefined,
  };
}

export interface EmbedCheckResult {
  ok: boolean;
  embeddable: boolean;
  finalUrl: string;
  reason?: string;
  statusCode?: number;
}

function isFrameAncestorsBlocked(cspHeader: string, requestOrigin?: string): { blocked: boolean; reason?: string } {
  if (!cspHeader) return { blocked: false };
  const directives = cspHeader.split(';');
  const frameAncestorDir = directives
    .map((d) => d.trim())
    .find((d) => d.toLowerCase().startsWith('frame-ancestors'));
  if (!frameAncestorDir) return { blocked: false };

  const tokens = frameAncestorDir
    .slice('frame-ancestors'.length)
    .trim()
    .split(/\s+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) return { blocked: false };
  if (tokens.includes('*') || tokens.includes('https:')) return { blocked: false };
  if (tokens.includes("'none'")) {
    return { blocked: true, reason: "CSP frame-ancestors 'none' memblokir iframe." };
  }

  const normalizedReqOrigin = (requestOrigin || '').trim().toLowerCase().replace(/\/+$/, '');
  if (normalizedReqOrigin && tokens.some((tok) => tok === normalizedReqOrigin)) {
    return { blocked: false };
  }

  if (normalizedReqOrigin) {
    try {
      const reqHost = new URL(normalizedReqOrigin).hostname.toLowerCase();
      const wildcardMatch = tokens.some((tok) => {
        if (!tok.includes('*.')) return false;
        const suffix = tok.replace(/^https?:\/\//i, '').replace(/^\*\./, '');
        return reqHost === suffix || reqHost.endsWith(`.${suffix}`);
      });
      if (wildcardMatch) return { blocked: false };
    } catch {}
  }

  if (tokens.includes("'self'")) {
    return { blocked: true, reason: "CSP frame-ancestors 'self' memblokir iframe lintas domain." };
  }

  return { blocked: true, reason: 'Kebijakan CSP situs membatasi penampilan di dalam iframe.' };
}

export async function checkEmbeddableUrl(rawUrl: string, requestOrigin?: string): Promise<EmbedCheckResult> {
  const trimmed = String(rawUrl || '').trim();
  if (!/^https:\/\//i.test(trimmed)) {
    return {
      ok: false,
      embeddable: false,
      finalUrl: '',
      reason: 'Hanya URL HTTPS yang valid yang diperbolehkan.',
    };
  }

  const parsed = parseAndValidatePublicUrl(trimmed);
  if (!parsed || parsed.protocol !== 'https:') {
    return {
      ok: false,
      embeddable: false,
      finalUrl: '',
      reason: 'URL tidak valid atau mengarah ke domain/jaringan yang diblokir.',
    };
  }

  const headers = {
    'User-Agent': BROWSER_UA,
    Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
  };

  let fetched = await safeFetch(parsed.toString(), {
    method: 'HEAD',
    headers,
    timeoutMs: 4500,
    headerTimeoutOnly: true,
  });

  if (
    !fetched ||
    fetched.response.status === 405 ||
    fetched.response.status === 403 ||
    fetched.response.status === 400 ||
    fetched.response.status === 501
  ) {
    if (fetched?.response.body) {
      try {
        await fetched.response.body.cancel();
      } catch {}
    }
    fetched = await safeFetch(parsed.toString(), {
      method: 'GET',
      headers,
      timeoutMs: 4500,
      headerTimeoutOnly: true,
    });
  }

  if (!fetched) {
    return {
      ok: true,
      embeddable: true,
      finalUrl: parsed.toString(),
      reason: 'Tidak dapat memverifikasi header situs terlebih dahulu; mencoba memuat iframe langsung.',
    };
  }

  const { response, finalUrl } = fetched;
  if (response.body) {
    try {
      await response.body.cancel();
    } catch {}
  }

  if (!/^https:\/\//i.test(finalUrl)) {
    return {
      ok: false,
      embeddable: false,
      finalUrl,
      statusCode: response.status,
      reason: 'Tautan mengalihkan ke protokol non-HTTPS yang tidak diizinkan.',
    };
  }

  const xfo = (response.headers.get('x-frame-options') || '').trim().toUpperCase();
  if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN') || xfo.includes('ALLOW-FROM')) {
    return {
      ok: true,
      embeddable: false,
      finalUrl,
      statusCode: response.status,
      reason: `Header X-Frame-Options (${xfo}) memblokir tampilan di dalam website.`,
    };
  }

  const csp = (response.headers.get('content-security-policy') || '').trim();
  const cspCheck = isFrameAncestorsBlocked(csp, requestOrigin);
  if (cspCheck.blocked) {
    return {
      ok: true,
      embeddable: false,
      finalUrl,
      statusCode: response.status,
      reason: cspCheck.reason,
    };
  }

  return {
    ok: true,
    embeddable: true,
    finalUrl,
    statusCode: response.status,
  };
}

export async function resolveSocialPostPreview(rawUrl: string): Promise<SocialPreviewResult> {
  const parsed = parseAndValidatePublicUrl(rawUrl);
  if (!parsed) {
    return {
      ok: false,
      platform: 'website',
      accountName: '',
      title: '',
      caption: '',
      sourceUrl: '',
      images: [],
      warning: 'Format URL tidak valid. Gunakan link diawali https:// atau http://',
    };
  }

  const platform = detectPlatformFromHost(parsed.hostname);

  // If user pasted a direct CDN image URL (e.g. pbs.twimg.com or scontent.cdninstagram.com)
  if (isDirectImageUrl(parsed.toString()) || parsed.hostname.toLowerCase() === 'pbs.twimg.com') {
    const resolved = toResolvedImage(parsed.toString());
    return {
      ok: Boolean(resolved),
      platform,
      accountName: extractHandleFromUrl(parsed, platform),
      title: '',
      caption: '',
      sourceUrl: parsed.toString(),
      images: resolved ? [resolved] : [],
    };
  }

  if (platform === 'x') return resolveXPost(parsed);
  if (platform === 'instagram') return resolveInstagramPost(parsed);
  if (platform === 'threads') return resolveThreadsPost(parsed);
  return resolveGenericUrl(parsed);
}

export async function extractSocialMedia(rawUrl: string): Promise<ExtractMediaResult> {
  const parsed = parseAndValidatePublicUrl(rawUrl);
  if (!parsed) {
    return {
      ok: false,
      media: [],
      platform: 'website',
      accountName: '',
      caption: '',
      sourceUrl: '',
      error: 'Format URL tidak valid. Gunakan link diawali https:// atau http://',
    };
  }

  if (!isAllowedExtractHost(parsed.hostname)) {
    return {
      ok: false,
      media: [],
      platform: 'website',
      accountName: '',
      caption: '',
      sourceUrl: parsed.toString(),
      error: 'Domain tidak didukung. Gunakan link dari instagram.com, threads.net, threads.com, x.com, atau twitter.com.',
    };
  }

  const cacheKey = parsed.toString();
  const cached = readExtractCache(cacheKey);
  if (cached) return cached;

  const existingInFlight = inFlightExtracts.get(cacheKey);
  if (existingInFlight) return existingInFlight;

  const platform = detectPlatformFromHost(parsed.hostname);
  const runPromise = (async (): Promise<ExtractMediaResult> => {
    const resolved =
      platform === 'x'
        ? await resolveXPost(parsed)
        : platform === 'instagram'
        ? await resolveInstagramPost(parsed)
        : await resolveThreadsPost(parsed);

    const media: SocialMediaItem[] = dedupeMediaItems(
      resolved.media && resolved.media.length > 0
        ? resolved.media
        : resolved.images.map((im) => ({
            type: 'image' as const,
            url: im.url,
            ...(im.width ? { width: im.width } : {}),
            ...(im.height ? { height: im.height } : {}),
          }))
    );

    const finalResult: ExtractMediaResult = {
      ok: media.length > 0,
      media,
      platform: resolved.platform,
      accountName: resolved.accountName,
      caption: cleanSocialCaption(resolved.caption || '', resolved.platform),
      sourceUrl: resolved.sourceUrl || cacheKey,
      comments: dedupeComments(resolved.comments || []),
      ...(media.length === 0
        ? {
            error:
              resolved.warning ||
              'Tidak ada varian video (MP4 maupun HLS) atau gambar yang ditemukan pada postingan ini (mungkin akun privat atau postingan dihapus).',
          }
        : {}),
    };

    writeExtractCache(cacheKey, finalResult);
    return finalResult;
  })();

  inFlightExtracts.set(cacheKey, runPromise);
  try {
    return await runPromise;
  } finally {
    inFlightExtracts.delete(cacheKey);
  }
}

function resolveSafeMediaContentType(rawContentType: string, parsedUrl: URL): {
  contentType: string;
  isSafeImage: boolean;
  isSafeVideo: boolean;
  isSafeAudio: boolean;
  isHlsPlaylist: boolean;
} {
  const mime = (rawContentType || '').split(';')[0].trim().toLowerCase();
  const isSafeImage = mime.startsWith('image/') && !mime.includes('svg');
  const isHlsPlaylist =
    mime === 'application/vnd.apple.mpegurl' ||
    mime === 'application/x-mpegurl' ||
    mime === 'audio/mpegurl' ||
    isHlsPlaylistUrl(parsedUrl.toString());

  let isSafeVideo =
    isHlsPlaylist ||
    mime === 'video/mp4' ||
    mime === 'video/webm' ||
    mime === 'video/quicktime' ||
    mime === 'video/x-m4v' ||
    mime === 'video/mp2t' ||
    mime === 'video/iso.segment';

  let isSafeAudio =
    !isHlsPlaylist &&
    (mime === 'audio/mp4' ||
      mime === 'audio/mp4a-latm' ||
      mime === 'audio/x-m4a' ||
      mime === 'audio/m4a' ||
      mime === 'audio/aac' ||
      mime === 'audio/x-aac' ||
      mime === 'audio/mpeg' ||
      mime === 'audio/mp3' ||
      mime === 'audio/webm' ||
      mime === 'audio/ogg' ||
      mime === 'audio/opus' ||
      mime === 'audio/mp2t');

  let resolvedMime = isHlsPlaylist ? 'application/vnd.apple.mpegurl' : mime;
  if (
    !isSafeImage &&
    !isSafeVideo &&
    !isSafeAudio &&
    (!mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream')
  ) {
    const extMatch = parsedUrl.pathname.match(/\.(mp4|webm|mov|m4v|ts|m4s|m3u8|m4a|aac|mp3|oga|opus)$/i);
    if (extMatch?.[1]) {
      const ext = extMatch[1].toLowerCase();
      if (ext === 'm4a' || ext === 'aac' || ext === 'mp3' || ext === 'oga' || ext === 'opus') {
        isSafeAudio = true;
        resolvedMime =
          ext === 'm4a'
            ? 'audio/mp4'
            : ext === 'aac'
            ? 'audio/aac'
            : ext === 'mp3'
            ? 'audio/mpeg'
            : 'audio/ogg';
      } else {
        isSafeVideo = true;
        resolvedMime =
          ext === 'm3u8'
            ? 'application/vnd.apple.mpegurl'
            : ext === 'webm'
            ? 'video/webm'
            : ext === 'mov'
            ? 'video/quicktime'
            : ext === 'ts'
            ? 'video/mp2t'
            : 'video/mp4';
      }
    }
  }

  return { contentType: resolvedMime, isSafeImage, isSafeVideo, isSafeAudio, isHlsPlaylist };
}

export async function openProxiedSocialMediaStream(
  rawMediaUrl: string,
  rangeHeader?: string,
  signal?: AbortSignal,
  options?: { allowAnyPublicVideoHost?: boolean }
): Promise<{
  body: ReadableStream<Uint8Array>;
  finalUrl: string;
  contentType: string;
  contentLength?: number;
  statusCode: number;
  contentRange?: string;
  acceptRanges?: string;
  maxBytes: number;
  isSafeVideo: boolean;
  isSafeAudio: boolean;
  isHlsPlaylist: boolean;
} | null> {
  const parsed = parseAndValidatePublicUrl(rawMediaUrl);
  if (!parsed) return null;
  if (!options?.allowAnyPublicVideoHost && !isAllowedProxyHost(parsed.hostname)) {
    return null;
  }

  const reqHeaders: Record<string, string> = {
    'User-Agent': BROWSER_UA,
    Accept:
      'video/mp4,video/webm,audio/mp4,audio/aac,audio/*;q=0.9,application/vnd.apple.mpegurl,image/avif,image/webp,image/*;q=0.8,*/*;q=0.5',
  };
  if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
    reqHeaders.Range = rangeHeader.trim();
  }

  const res = await safeFetch(parsed.toString(), {
    requireProxyHost: !options?.allowAnyPublicVideoHost,
    timeoutMs: 25000,
    headerTimeoutOnly: true,
    headers: reqHeaders,
    signal,
  });

  if (!res || (!res.response.ok && res.response.status !== 206) || !res.response.body) return null;

  const finalParsed = parseAndValidatePublicUrl(res.finalUrl) || parsed;
  const { contentType, isSafeImage, isSafeVideo, isSafeAudio, isHlsPlaylist } = resolveSafeMediaContentType(
    res.response.headers.get('content-type') || '',
    finalParsed
  );
  const allowAudioStream = Boolean(options?.allowAnyPublicVideoHost && isSafeAudio);
  if (!isSafeImage && !isSafeVideo && !allowAudioStream) {
    try {
      await res.response.body.cancel();
    } catch {}
    return null;
  }

  const isStreamMedia = isSafeVideo || allowAudioStream;
  const maxBytes = isStreamMedia ? MAX_PROXY_VIDEO_BYTES : MAX_PROXY_IMAGE_BYTES;
  const rawLen = Number(res.response.headers.get('content-length') || 0);
  if (rawLen > 0 && rawLen > maxBytes) {
    try {
      await res.response.body.cancel();
    } catch {}
    return null;
  }

  const contentRange = res.response.headers.get('content-range') || undefined;
  const acceptRanges =
    res.response.headers.get('accept-ranges') || (isStreamMedia && !isHlsPlaylist ? 'bytes' : undefined);

  return {
    body: res.response.body,
    finalUrl: res.finalUrl,
    contentType,
    ...(rawLen > 0 ? { contentLength: rawLen } : {}),
    statusCode: res.response.status === 206 ? 206 : 200,
    ...(contentRange ? { contentRange } : {}),
    ...(acceptRanges ? { acceptRanges } : {}),
    maxBytes,
    isSafeVideo,
    isSafeAudio,
    isHlsPlaylist,
  };
}

export async function fetchProxiedSocialMedia(
  rawMediaUrl: string,
  rangeHeader?: string
): Promise<{
  buffer: Buffer;
  contentType: string;
  statusCode: number;
  contentRange?: string;
  acceptRanges?: string;
} | null> {
  const streamed = await openProxiedSocialMediaStream(rawMediaUrl, rangeHeader);
  if (!streamed) return null;

  const reader = streamed.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > streamed.maxBytes) {
          try {
            await reader.cancel();
          } catch {}
          return null;
        }
        chunks.push(value);
      }
    }
  } catch {
    return null;
  }
  if (total === 0) return null;

  return {
    buffer: Buffer.concat(chunks),
    contentType: streamed.contentType,
    statusCode: streamed.statusCode,
    ...(streamed.contentRange ? { contentRange: streamed.contentRange } : {}),
    ...(streamed.acceptRanges ? { acceptRanges: streamed.acceptRanges } : {}),
  };
}

export async function fetchProxiedSocialImage(rawImageUrl: string): Promise<{
  buffer: Buffer;
  contentType: string;
} | null> {
  const result = await fetchProxiedSocialMedia(rawImageUrl);
  if (!result || !result.contentType.startsWith('image/')) return null;
  return { buffer: result.buffer, contentType: result.contentType };
}
