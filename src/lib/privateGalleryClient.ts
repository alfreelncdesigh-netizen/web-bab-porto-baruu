export type PrivateGalleryItemType = 'gdrive' | 'image';

export interface PrivateGalleryItem {
  id: string;
  title: string;
  itemType: PrivateGalleryItemType;
  description?: string;
  createdAt: string;
  updatedAt?: string;
  addedBy?: string;
  locked: boolean;
  url?: string;
  openUrl?: string;
  previewUrl?: string;
  downloadUrl?: string;
  isFolder?: boolean;
}

export interface PrivateGalleryResponse {
  hasPassword: boolean;
  unlocked: boolean;
  totalItems: number;
  items: PrivateGalleryItem[];
  updatedAt?: string;
  version?: number;
}

export function getAdminAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const user = sessionStorage.getItem('admin_auth_user');
    const token = sessionStorage.getItem('admin_auth_token');
    if (user && token) {
      return { 'x-admin-token': token };
    }
  } catch {}
  return {};
}

export async function fetchPrivateGallery(options?: {
  token?: string | null;
  asAdmin?: boolean;
}): Promise<PrivateGalleryResponse> {
  const headers: Record<string, string> = {};
  if (options?.token) {
    headers['x-gallery-token'] = options.token;
  }
  if (options?.asAdmin) {
    Object.assign(headers, getAdminAuthHeaders());
  }

  const res = await fetch('/api/private-gallery', {
    method: 'GET',
    cache: 'no-store',
    headers,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || `Gagal memuat Galeri Privat (HTTP ${res.status}).`);
  }

  return {
    hasPassword: Boolean(data?.hasPassword),
    unlocked: Boolean(data?.unlocked),
    totalItems: Number(data?.totalItems ?? (Array.isArray(data?.items) ? data.items.length : 0)),
    items: Array.isArray(data?.items) ? data.items : [],
    updatedAt: data?.updatedAt,
    version: data?.version,
  };
}

export async function verifyPrivateGalleryPassword(password: string): Promise<{
  token: string;
  items: PrivateGalleryItem[];
}> {
  const res = await fetch('/api/private-gallery', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'verify',
      password,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.token) {
    throw new Error(data?.error || 'Password Galeri Privat tidak valid.');
  }

  return {
    token: String(data.token),
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

export async function openPrivateGalleryItem(
  id: string,
  options?: {
    password?: string;
    token?: string | null;
    asAdmin?: boolean;
  }
): Promise<{
  token: string;
  item: PrivateGalleryItem;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options?.token) {
    headers['x-gallery-token'] = options.token;
  }
  if (options?.asAdmin) {
    Object.assign(headers, getAdminAuthHeaders());
  }

  const res = await fetch('/api/private-gallery', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'open_item',
      id,
      password: options?.password || '',
      token: options?.token || '',
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.item) {
    throw new Error(data?.error || 'Gagal membuka item Galeri Privat.');
  }

  return {
    token: String(data?.token || options?.token || ''),
    item: data.item as PrivateGalleryItem,
  };
}

export async function addPrivateGalleryItem(payload: {
  title: string;
  itemType: PrivateGalleryItemType;
  url: string;
  description?: string;
  password?: string;
  token?: string | null;
  asAdmin?: boolean;
}): Promise<{
  token?: string;
  item?: PrivateGalleryItem;
  items: PrivateGalleryItem[];
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (payload.token) {
    headers['x-gallery-token'] = payload.token;
  }
  if (payload.asAdmin) {
    Object.assign(headers, getAdminAuthHeaders());
  }

  const res = await fetch('/api/private-gallery', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'add',
      title: payload.title,
      itemType: payload.itemType,
      url: payload.url,
      description: payload.description || '',
      password: payload.password || '',
      token: payload.token || '',
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal menambahkan item ke Galeri Privat.');
  }

  return {
    token: data?.token ? String(data.token) : undefined,
    item: data?.item,
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

export async function updatePrivateGalleryItem(payload: {
  id: string;
  title: string;
  itemType: PrivateGalleryItemType;
  url: string;
  description?: string;
}): Promise<{
  item?: PrivateGalleryItem;
  items: PrivateGalleryItem[];
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...getAdminAuthHeaders(),
  };

  const res = await fetch('/api/private-gallery', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'update',
      ...payload,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal memperbarui item Galeri Privat.');
  }

  return {
    item: data?.item,
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

export async function deletePrivateGalleryItem(id: string): Promise<PrivateGalleryItem[]> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...getAdminAuthHeaders(),
  };

  const res = await fetch(`/api/private-gallery?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal menghapus item Galeri Privat.');
  }

  return Array.isArray(data?.items) ? data.items : [];
}

export async function setPrivateGalleryPassword(newPassword: string): Promise<{
  hasPassword: boolean;
  updatedAt?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...getAdminAuthHeaders(),
  };

  const res = await fetch('/api/private-gallery', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'set_password',
      newPassword,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal menyimpan password Galeri Privat.');
  }

  return {
    hasPassword: Boolean(data?.hasPassword),
    updatedAt: data?.updatedAt,
  };
}

export function getPrivateMediaProxyUrl(
  id: string,
  token?: string | null,
  download = false
): string {
  const params = new URLSearchParams();
  params.set('privateId', id);
  if (token) {
    params.set('privateToken', token);
  }
  if (download) {
    params.set('download', '1');
  }
  return `/api/media-cache?${params.toString()}`;
}

export async function downloadPrivateDirectImage(
  id: string,
  title: string,
  options?: {
    token?: string | null;
    asAdmin?: boolean;
  }
): Promise<void> {
  const url = getPrivateMediaProxyUrl(id, options?.token, true);
  const headers: Record<string, string> = {};
  if (options?.token) {
    headers['x-gallery-token'] = options.token;
  }
  if (options?.asAdmin) {
    Object.assign(headers, getAdminAuthHeaders());
  }

  const res = await fetch(url, {
    method: 'GET',
    credentials: 'same-origin',
    headers,
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.error || 'Gagal mengunduh file gambar dari Galeri Privat.');
  }

  const blob = await res.blob();
  const ct = (blob.type || res.headers.get('content-type') || '').toLowerCase();
  const ext = ct.includes('png')
    ? 'png'
    : ct.includes('webp')
    ? 'webp'
    : ct.includes('pdf')
    ? 'pdf'
    : 'jpg';
  const safeBase =
    (title || 'galeri-privat')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'galeri-privat';

  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = `${safeBase}.${ext}`;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}
