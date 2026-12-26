/**
 * Shared client persistence helpers so switching apps or reloading never drops
 * Admin Mode, Order Form progress, or page scroll position.
 * Note: This only remembers an EXPLICIT admin login session (never auto-logins from Firebase Auth).
 */

const ADMIN_USER_KEY = 'admin_auth_user';
const ADMIN_TOKEN_KEY = 'admin_auth_token';
const ADMIN_TAB_KEY = 'admin_active_tab';
const ADMIN_SCROLL_KEY = 'admin_scroll_y';
const VIEW_SCROLL_PREFIX = 'alfreelnc_scroll_y_';

function safeGet(storage: Storage | null, key: string): string | null {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSet(storage: Storage | null, key: string, value: string): void {
  try {
    if (storage) storage.setItem(key, value);
  } catch {
    // ignore quota errors
  }
}

function safeRemove(storage: Storage | null, key: string): void {
  try {
    if (storage) storage.removeItem(key);
  } catch {
    // ignore
  }
}

function getLocal(): Storage | null {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

function getSession(): Storage | null {
  return typeof window !== 'undefined' ? window.sessionStorage : null;
}

export function getAdminAuthUser(): string | null {
  return safeGet(getLocal(), ADMIN_USER_KEY) || safeGet(getSession(), ADMIN_USER_KEY);
}

export function getAdminAuthToken(): string | null {
  return safeGet(getLocal(), ADMIN_TOKEN_KEY) || safeGet(getSession(), ADMIN_TOKEN_KEY);
}

export function hasExplicitAdminSession(): boolean {
  return Boolean(getAdminAuthUser());
}

export function saveAdminSession(user: string, token: string): void {
  safeSet(getLocal(), ADMIN_USER_KEY, user);
  safeSet(getLocal(), ADMIN_TOKEN_KEY, token);
  safeSet(getSession(), ADMIN_USER_KEY, user);
  safeSet(getSession(), ADMIN_TOKEN_KEY, token);
}

export function clearAdminSession(): void {
  safeRemove(getLocal(), ADMIN_USER_KEY);
  safeRemove(getLocal(), ADMIN_TOKEN_KEY);
  safeRemove(getLocal(), ADMIN_TAB_KEY);
  safeRemove(getLocal(), ADMIN_SCROLL_KEY);
  safeRemove(getSession(), ADMIN_USER_KEY);
  safeRemove(getSession(), ADMIN_TOKEN_KEY);
  safeRemove(getSession(), ADMIN_TAB_KEY);
  safeRemove(getSession(), ADMIN_SCROLL_KEY);
}

export function getSavedAdminTab(fallback = 'portfolio'): string {
  return safeGet(getLocal(), ADMIN_TAB_KEY) || safeGet(getSession(), ADMIN_TAB_KEY) || fallback;
}

export function saveAdminTab(tab: string): void {
  safeSet(getLocal(), ADMIN_TAB_KEY, tab);
  safeSet(getSession(), ADMIN_TAB_KEY, tab);
}

export function getSavedAdminScrollY(): number {
  const raw = safeGet(getLocal(), ADMIN_SCROLL_KEY) || safeGet(getSession(), ADMIN_SCROLL_KEY);
  const parsed = Number(raw || '0');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function saveAdminScrollY(y: number): void {
  const val = String(Math.max(0, Math.round(y)));
  safeSet(getLocal(), ADMIN_SCROLL_KEY, val);
  safeSet(getSession(), ADMIN_SCROLL_KEY, val);
}

export function saveViewScrollY(viewName: string, y: number): void {
  const key = `${VIEW_SCROLL_PREFIX}${viewName}`;
  const val = String(Math.max(0, Math.round(y)));
  safeSet(getLocal(), key, val);
  safeSet(getSession(), key, val);
}

export function getSavedViewScrollY(viewName: string): number {
  const key = `${VIEW_SCROLL_PREFIX}${viewName}`;
  const raw = safeGet(getLocal(), key) || safeGet(getSession(), key);
  const parsed = Number(raw || '0');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function readDurableItem(key: string): string | null {
  return safeGet(getLocal(), key) ?? safeGet(getSession(), key);
}

export function writeDurableItem(key: string, value: string): void {
  safeSet(getLocal(), key, value);
  safeSet(getSession(), key, value);
}

export function removeDurableItem(key: string): void {
  safeRemove(getLocal(), key);
  safeRemove(getSession(), key);
}
