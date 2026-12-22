import { type SecretVaultItem } from './secretVault';

const PUBLIC_VIDEO_STORAGE_KEY = 'public_video_hub_items_v1';
const PUBLIC_VIDEO_ENDPOINT = '/api/public-videos';

export function loadLocalPublicVideos(): SecretVaultItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PUBLIC_VIDEO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.items) ? (parsed.items as SecretVaultItem[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalPublicVideos(items: SecretVaultItem[], updatedAt?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PUBLIC_VIDEO_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items,
        updatedAt: updatedAt || new Date().toISOString(),
      })
    );
  } catch {
    // Ignore localStorage quota failures cleanly
  }
}

export async function fetchBackendPublicVideos(): Promise<
  | { ok: true; items: SecretVaultItem[]; updatedAt: string; rev: number }
  | { ok: false; error: string }
> {
  try {
    const resp = await fetch(PUBLIC_VIDEO_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Gagal memuat daftar menu Video dari server.' };
    }
    return {
      ok: true,
      items: Array.isArray(data.items) ? (data.items as SecretVaultItem[]) : [],
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
      rev: typeof data.rev === 'number' ? data.rev : 0,
    };
  } catch {
    return { ok: false, error: 'Tidak dapat terhubung ke server untuk memuat menu Video.' };
  }
}

export async function saveBackendPublicVideos(items: SecretVaultItem[]): Promise<
  | { ok: true; updatedAt: string; rev: number; persistedToCloud: boolean; strippedInlineImages: number }
  | { ok: false; statusCode: number; error: string }
> {
  try {
    const resp = await fetch(PUBLIC_VIDEO_ENDPOINT, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ items }),
      cache: 'no-store',
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        statusCode: resp.status,
        error: data?.error || 'Gagal menyimpan perubahan menu Video ke server.',
      };
    }
    return {
      ok: true,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
      rev: typeof data.rev === 'number' ? data.rev : 1,
      persistedToCloud: Boolean(data.persistedToCloud),
      strippedInlineImages: Number(data.strippedInlineImages || 0),
    };
  } catch {
    return {
      ok: false,
      statusCode: 0,
      error: 'Tidak dapat terhubung ke server saat menyimpan menu Video.',
    };
  }
}
