// ============================================================================
// Service Worker: Alfreelnc Design Portofolio (Persistent Browser Image & Static Cache)
// - Caches ALL logos, icons, static UI images, fonts, and Vercel Blob / CDN images
//   in persistent Browser Cache Storage (Cache-First).
// - Subsequent visits on the same browser & device serve images 100% from local
//   cache with ZERO data transfer from Vercel Blob.
// - Never caches dynamic /api/* JSON payloads or Firestore requests so data stays live.
// ============================================================================

const APP_VERSION = '4.5.23';
const STATIC_CACHE_NAME = `portfolio-static-v${APP_VERSION}`;
const SHELL_CACHE_NAME = `portfolio-shell-v${APP_VERSION}`;
const IMAGE_CACHE_NAME = 'portfolio-images-v1';
const FONT_CACHE_NAME = 'portfolio-fonts-v8';

const CURRENT_CACHES = [STATIC_CACHE_NAME, SHELL_CACHE_NAME, IMAGE_CACHE_NAME, FONT_CACHE_NAME];

const PRECACHE_ASSETS = [
  '/manifest.json',
  '/favicon.svg',
  '/favicon.png',
  '/favicon-32x32.png',
  '/favicon-16x16.png',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/assets/aistudio/logo_text_hitam_b7dab56d.png',
  '/assets/aistudio/logo_text_putih_60d2d29e.png',
  '/assets/aistudio/image_4bb6ce73.png',
  '/assets/aistudio/gmail-2026-32px_934236e5.webp',
  '/assets/aistudio/instagram-32px_403fbab4.webp',
  '/og-image.jpg'
];

const IMAGE_EXT_REGEX = /\.(?:png|jpe?g|webp|svg|gif|avif|ico|bmp)$/i;

function isExternalStorageHost(url) {
  if (!url || url.origin === self.location.origin) return false;
  const host = url.hostname.toLowerCase();
  return (
    host.endsWith('.vercel-storage.com') ||
    host.includes('res.cloudinary.com') ||
    host.includes('firebasestorage.googleapis.com') ||
    host.includes('storage.googleapis.com') ||
    host.endsWith('.firebasestorage.app')
  );
}

function isServerMediaCacheRequest(url) {
  return (
    url.origin === self.location.origin &&
    url.pathname === '/api/media-cache' &&
    (url.searchParams.has('url') || url.searchParams.has('id'))
  );
}

function isCorsFriendlyImageHost(url) {
  if (url.origin === self.location.origin) return true;
  return isExternalStorageHost(url);
}

function isValidImageResponse(response, allowOpaque) {
  if (!response) return false;
  if (response.type === 'opaque') {
    return Boolean(allowOpaque);
  }
  if (response.status !== 200) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  // Never cache SPA HTML fallback or JSON errors as images
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    return false;
  }
  return true;
}

function isFontRequest(request, url) {
  if (request.destination === 'font') return true;
  if (/\.(?:woff2?|ttf|eot|otf)(\?.*)?$/i.test(url.pathname)) return true;
  const hostname = url.hostname.toLowerCase();
  return hostname.includes('fonts.googleapis.com') || hostname.includes('fonts.gstatic.com');
}

function isImageRequest(request, url) {
  if (isServerMediaCacheRequest(url)) return true;
  if (url.pathname.startsWith('/api/')) return false;
  if (/\.(?:mp4|webm|mov|avi|json|html?|js|css|map|pdf)$/i.test(url.pathname)) return false;
  if (request.destination === 'image') return true;
  if (IMAGE_EXT_REGEX.test(url.pathname)) return true;
  const hostname = url.hostname.toLowerCase();
  if (hostname.endsWith('.vercel-storage.com')) {
    return true;
  }
  return false;
}

async function fetchAndCacheImage(cache, canonicalUrl, originalRequest, preferServerCacheFirst = false) {
  let parsedUrl = null;
  try {
    parsedUrl = new URL(canonicalUrl);
  } catch {}

  const externalStorage = Boolean(parsedUrl && isExternalStorageHost(parsedUrl));
  const serverProxyUrl = externalStorage
    ? `${self.location.origin}/api/media-cache?url=${encodeURIComponent(canonicalUrl)}`
    : null;

  if (preferServerCacheFirst && serverProxyUrl) {
    try {
      const proxyRes = await fetch(serverProxyUrl, { method: 'GET', credentials: 'same-origin' });
      if (isValidImageResponse(proxyRes, false)) {
        await cache.put(canonicalUrl, proxyRes.clone());
        return proxyRes;
      }
    } catch {
      // Fall through to direct fetch
    }
  }

  let response = null;

  if (parsedUrl && isCorsFriendlyImageHost(parsedUrl)) {
    const isSameOriginProxy = isServerMediaCacheRequest(parsedUrl);
    try {
      const corsReq = new Request(canonicalUrl, {
        method: 'GET',
        mode: isSameOriginProxy ? 'same-origin' : 'cors',
        credentials: isSameOriginProxy ? 'same-origin' : 'omit',
      });
      const corsRes = await fetch(corsReq);
      if (isValidImageResponse(corsRes, false)) {
        await cache.put(canonicalUrl, corsRes.clone());
        return corsRes;
      }
      response = corsRes;
    } catch {
      // Fall through to Website Server Cache failover below
    }
  }

  if (serverProxyUrl) {
    try {
      const proxyRes = await fetch(serverProxyUrl, { method: 'GET', credentials: 'same-origin' });
      if (isValidImageResponse(proxyRes, false)) {
        await cache.put(canonicalUrl, proxyRes.clone());
        return proxyRes;
      }
    } catch {
      // Fall through to original request below
    }
  }

  if (originalRequest) {
    try {
      const fallbackRes = await fetch(originalRequest);
      if (isValidImageResponse(fallbackRes, true)) {
        await cache.put(canonicalUrl, fallbackRes.clone());
      }
      return fallbackRes;
    } catch (err) {
      if (response) return response;
      throw err;
    }
  }

  if (response) return response;

  const finalRes = await fetch(canonicalUrl, { mode: 'no-cors', credentials: 'omit' });
  if (isValidImageResponse(finalRes, true)) {
    await cache.put(canonicalUrl, finalRes.clone());
  }
  return finalRes;
}

async function handleImageRequest(request, url) {
  const canonicalUrl = url.href;
  const imageCache = await caches.open(IMAGE_CACHE_NAME);
  const proxiedTarget = isServerMediaCacheRequest(url) ? url.searchParams.get('url') : null;

  let cached =
    (await imageCache.match(request, { ignoreVary: true })) ||
    (await imageCache.match(canonicalUrl, { ignoreVary: true })) ||
    (proxiedTarget ? await imageCache.match(proxiedTarget, { ignoreVary: true }) : undefined);

  if (!cached) {
    const staticCache = await caches.open(STATIC_CACHE_NAME);
    cached =
      (await staticCache.match(request, { ignoreVary: true })) ||
      (await staticCache.match(canonicalUrl, { ignoreVary: true })) ||
      (url.origin === self.location.origin
        ? await staticCache.match(url.pathname, { ignoreVary: true })
        : undefined);
  }

  if (cached && isValidImageResponse(cached, true)) {
    // Do not satisfy a CORS request with an opaque response; upgrade to CORS instead
    if (!(request.mode === 'cors' && cached.type === 'opaque')) {
      return cached;
    }
  }

  try {
    return await fetchAndCacheImage(imageCache, canonicalUrl, request, false);
  } catch (err) {
    if (cached) return cached;
    throw err;
  }
}

async function precacheImageUrls(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  const imageCache = await caches.open(IMAGE_CACHE_NAME);
  const staticCache = await caches.open(STATIC_CACHE_NAME);

  const uniqueUrls = Array.from(
    new Set(
      urls
        .filter((u) => typeof u === 'string' && u.trim().length > 0)
        .map((u) => {
          try {
            return new URL(u.trim(), self.location.origin).href;
          } catch {
            return '';
          }
        })
        .filter((u) => u.startsWith('http://') || u.startsWith('https://'))
    )
  );

  const concurrency = 3;
  let cursor = 0;

  const worker = async () => {
    while (cursor < uniqueUrls.length) {
      const idx = cursor++;
      const targetUrl = uniqueUrls[idx];
      if (!targetUrl) continue;

      try {
        const parsed = new URL(targetUrl);
        const alreadyInImage = await imageCache.match(targetUrl, { ignoreVary: true });
        if (alreadyInImage && isValidImageResponse(alreadyInImage, false)) {
          continue;
        }
        const alreadyInStatic =
          (await staticCache.match(targetUrl, { ignoreVary: true })) ||
          (parsed.origin === self.location.origin
            ? await staticCache.match(parsed.pathname, { ignoreVary: true })
            : undefined);
        if (alreadyInStatic && isValidImageResponse(alreadyInStatic, false)) {
          continue;
        }

        await fetchAndCacheImage(imageCache, targetUrl, null, true);
      } catch {
        // Ignore individual precache failures so remaining images continue
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, uniqueUrls.length) }, () => worker())
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE_NAME)
      .then(async (cache) => {
        await Promise.allSettled(
          PRECACHE_ASSETS.map(async (assetUrl) => {
            try {
              const existing = await cache.match(assetUrl, { ignoreVary: true });
              if (existing && isValidImageResponse(existing, false)) return;
              const response = await fetch(assetUrl, { cache: 'default' });
              if (response && response.status === 200) {
                const ct = (response.headers.get('content-type') || '').toLowerCase();
                if (!ct.includes('text/html')) {
                  await cache.put(assetUrl, response);
                }
              }
            } catch {}
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((name) => {
            if (!CURRENT_CACHES.includes(name)) {
              return caches.delete(name);
            }
          })
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const hostname = url.hostname.toLowerCase();

  // NEVER intercept API JSON/proxy routes (except cacheable public /api/media-cache images), secret endpoints, Firestore/Auth endpoints, Vite dev modules, videos, or range requests
  if (
    request.headers.has('range') ||
    url.pathname.startsWith('/api/secret-lock') ||
    url.pathname.startsWith('/api/otp') ||
    url.pathname.startsWith('/api/public-videos') ||
    url.pathname.startsWith('/api/hls') ||
    url.pathname.startsWith('/api/video') ||
    url.pathname.startsWith('/api/img') ||
    (url.pathname.startsWith('/api/') && !isServerMediaCacheRequest(url)) ||
    url.pathname.endsWith('.mp4') ||
    url.pathname.endsWith('.webm') ||
    url.pathname.endsWith('.m3u8') ||
    url.pathname.startsWith('/@vite/') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.includes('__vite_ping') ||
    hostname.includes('firestore.googleapis.com') ||
    hostname.includes('firebaseio.com') ||
    hostname.includes('identitytoolkit.googleapis.com') ||
    hostname.includes('securetoken.googleapis.com') ||
    hostname.includes('accounts.google.com') ||
    url.searchParams.has('t') ||
    url.searchParams.has('nocache')
  ) {
    return;
  }

  // 0. App Shell (same-origin JS/CSS bundles): Stale-While-Revalidate (never caches no-store/private)
  if (
    url.origin === self.location.origin &&
    (request.destination === 'script' || request.destination === 'style' || /\.(?:js|mjs|css)$/i.test(url.pathname))
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request, { ignoreVary: true });
        const fetchPromise = fetch(request)
          .then((res) => {
            const cc = (res.headers.get('cache-control') || '').toLowerCase();
            if (res && res.status === 200 && !cc.includes('no-store') && !cc.includes('private')) {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // 0b. Navigation shell (HTML): Network-First with cached shell fallback ONLY for non-no-store responses
  if (
    url.origin === self.location.origin &&
    request.mode === 'navigate' &&
    !url.pathname.startsWith('/api/')
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE_NAME).then(async (cache) => {
        try {
          const networkRes = await fetch(request);
          const cc = (networkRes.headers.get('cache-control') || '').toLowerCase();
          const robots = (networkRes.headers.get('x-robots-tag') || '').toLowerCase();
          if (
            networkRes &&
            networkRes.status === 200 &&
            !cc.includes('no-store') &&
            !cc.includes('private') &&
            !robots.includes('noindex')
          ) {
            cache.put('/', networkRes.clone());
          }
          return networkRes;
        } catch {
          const fallbackShell = await cache.match('/');
          if (fallbackShell) return fallbackShell;
          throw new Error('Offline');
        }
      })
    );
    return;
  }

  // 1. All Images & Logos (same-origin /images, /uploads, /assets, icons + Vercel Blob + CDNs): Cache-First
  if (isImageRequest(request, url)) {
    event.respondWith(handleImageRequest(request, url));
    return;
  }

  // 2. Fonts: Cache-First
  if (isFontRequest(request, url)) {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request, { ignoreVary: true });
        if (cached) return cached;
        const networkRes = await fetch(request);
        if (networkRes && (networkRes.status === 200 || networkRes.type === 'opaque')) {
          cache.put(request, networkRes.clone());
        }
        return networkRes;
      })
    );
  }
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'PRECACHE_IMAGES' && Array.isArray(data.urls)) {
    event.waitUntil(precacheImageUrls(data.urls));
    return;
  }

  if (data.type === 'CLEAR_SECRET_CACHE') {
    event.waitUntil(
      Promise.all([
        caches.delete('secret-vault-media-v1'),
        caches.delete('secret-vault-media'),
      ])
    );
    return;
  }

  if (data.type === 'CLEAR_ALL_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});
