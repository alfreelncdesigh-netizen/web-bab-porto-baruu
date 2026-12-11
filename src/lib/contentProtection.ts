import { FALLBACK_IMAGE, getServerMediaCacheUrl, resolveImageUrl, unwrapOriginalMediaUrl } from './imageResolver';
import { clearProtectionOverlay, installProtectionDetectors } from './protection';

const ADMIN_MODE_ATTR = 'data-admin-mode';

export function setAdminModeAttribute(isActive: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute(ADMIN_MODE_ATTR, isActive ? 'true' : 'false');
  if (isActive) {
    clearProtectionOverlay();
  }
}

export function isAdminModeActive(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute(ADMIN_MODE_ATTR) === 'true';
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.closest('[contenteditable="true"]')) return true;
  return false;
}

function isMediaOrProtectedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (
    tag === 'IMG' ||
    tag === 'PICTURE' ||
    tag === 'VIDEO' ||
    tag === 'CANVAS' ||
    tag === 'OBJECT'
  ) {
    return true;
  }
  if (target.closest('[data-protected-media="true"]')) return true;
  return Boolean(target.querySelector('img, picture, video, canvas, object'));
}

/**
 * Mengunci seluruh gambar & karya pada tampilan publik agar tidak dapat diunduh
 * lewat menu klik lama (long-press mobile), klik kanan desktop, drag-out, maupun Ctrl/Cmd+S,
 * serta memasang detektor perlindungan modular terpisah (hanya aktif saat event capture didukung browser).
 * Otomatis nonaktif ketika pengguna berada di dalam Mode Admin terautentikasi.
 */
export function installContentProtection(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  // Preload aset watermark terpisah agar siap dirender cepat bila event capture didukung browser terjadi
  try {
    const wmPreload = new Image();
    wmPreload.decoding = 'sync';
    wmPreload.src = '/assets/aistudio/logo_text_putih_60d2d29e.png';
  } catch {}

  const uninstallDetectors = installProtectionDetectors();

  const handleContextMenu = (e: MouseEvent) => {
    if (isAdminModeActive()) return;
    if (isEditableTarget(e.target) && !isMediaOrProtectedTarget(e.target)) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragStart = (e: DragEvent) => {
    if (isAdminModeActive()) return;
    if (isMediaOrProtectedTarget(e.target) || !isEditableTarget(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleSelectStart = (e: Event) => {
    if (isAdminModeActive()) return;
    if (isMediaOrProtectedTarget(e.target)) {
      e.preventDefault();
    }
  };

  const handleCopy = (e: ClipboardEvent) => {
    if (isAdminModeActive()) return;
    if (isMediaOrProtectedTarget(e.target)) {
      e.preventDefault();
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (isAdminModeActive()) return;
    const key = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (key === 's' || key === 'u')) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  document.addEventListener('contextmenu', handleContextMenu, true);
  document.addEventListener('dragstart', handleDragStart, true);
  document.addEventListener('selectstart', handleSelectStart, true);
  document.addEventListener('copy', handleCopy, true);
  window.addEventListener('keydown', handleKeyDown, true);

  return () => {
    uninstallDetectors();
    document.removeEventListener('contextmenu', handleContextMenu, true);
    document.removeEventListener('dragstart', handleDragStart, true);
    document.removeEventListener('selectstart', handleSelectStart, true);
    document.removeEventListener('copy', handleCopy, true);
    window.removeEventListener('keydown', handleKeyDown, true);
  };
}

function sanitizeDownloadBaseName(raw?: string): string {
  const cleaned = (raw || 'karya-alfreelnc')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'karya-alfreelnc';
}

function inferExtension(url: string, mimeType?: string | null): string {
  const ct = (mimeType || '').toLowerCase();
  if (ct.includes('image/webp')) return 'webp';
  if (ct.includes('image/png')) return 'png';
  if (ct.includes('image/jpeg') || ct.includes('image/jpg')) return 'jpg';
  if (ct.includes('image/svg')) return 'svg';
  if (ct.includes('image/gif')) return 'gif';
  if (ct.includes('application/pdf')) return 'pdf';

  const cleanPath = url.split('?')[0].split('#')[0];
  const extMatch = cleanPath.match(/\.([a-z0-9]{2,5})$/i);
  if (extMatch) return extMatch[1].toLowerCase();
  return 'webp';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

/**
 * Mengunduh gambar atau file karya secara langsung, HANYA diizinkan saat Mode Admin aktif.
 */
export async function downloadMediaInAdmin(
  rawUrl?: string | null,
  suggestedBaseName?: string
): Promise<void> {
  if (typeof window === 'undefined') return;

  let hasSession = false;
  try {
    hasSession = Boolean(sessionStorage.getItem('admin_auth_user'));
  } catch {}

  if (!isAdminModeActive() || !hasSession) {
    throw new Error('Unduhan gambar & karya hanya diizinkan melalui Mode Admin.');
  }

  const unwrapped = unwrapOriginalMediaUrl(rawUrl);
  const resolvedUrl = resolveImageUrl(unwrapped || rawUrl);
  if (!resolvedUrl || resolvedUrl === FALLBACK_IMAGE) {
    throw new Error('URL gambar tidak valid atau belum tersedia.');
  }

  const proxyBase = getServerMediaCacheUrl(resolvedUrl);
  const cleanAdminProxyUrl = proxyBase
    ? (proxyBase.includes('raw=1') ? proxyBase : `${proxyBase.replace(/&wm=1/g, '')}&raw=1`)
    : '';

  let res: Response | null = null;
  if (cleanAdminProxyUrl) {
    try {
      const adminToken = sessionStorage.getItem('admin_auth_token') || 'alfreelnc_admin_auth_verified';
      const proxyRes = await fetch(cleanAdminProxyUrl, {
        method: 'GET',
        credentials: 'same-origin',
        headers: {
          'x-admin-token': adminToken,
        },
      });
      if (proxyRes.ok) {
        res = proxyRes;
      }
    } catch {}
  }

  if (!res) {
    try {
      const directRes = await fetch(resolvedUrl, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
      });
      if (directRes.ok) {
        res = directRes;
      }
    } catch {}
  }

  if (!res) {
    throw new Error('Gagal mengunduh file gambar dari penyimpanan cloud.');
  }

  const blob = await res.blob();
  const ext = inferExtension(resolvedUrl, blob.type || res.headers.get('content-type'));
  const baseName = sanitizeDownloadBaseName(suggestedBaseName);
  triggerBlobDownload(blob, `${baseName}.${ext}`);
}

export async function downloadGalleryInAdmin(
  title: string,
  urls: Array<string | undefined | null>
): Promise<number> {
  const uniqueUrls = Array.from(
    new Set(
      urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    )
  );
  if (uniqueUrls.length === 0) {
    throw new Error('Tidak ada gambar untuk diunduh.');
  }

  let downloaded = 0;
  for (let i = 0; i < uniqueUrls.length; i++) {
    const suffix = uniqueUrls.length > 1 ? `-${i + 1}` : '';
    await downloadMediaInAdmin(uniqueUrls[i], `${title || 'karya'}${suffix}`);
    downloaded++;
    if (i < uniqueUrls.length - 1) {
      await new Promise((r) => setTimeout(r, 220));
    }
  }
  return downloaded;
}
