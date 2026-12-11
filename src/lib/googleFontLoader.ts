const injectedFontFamilies = new Set<string>();
const failedFontFamilies = new Set<string>();

export function ensureGoogleFontStylesheet(
  family: string,
  cssUrl?: string,
  onStatus?: (status: 'loaded' | 'error') => void
): void {
  if (typeof document === 'undefined' || !family) return;
  const key = family.trim().toLowerCase();

  if (failedFontFamilies.has(key)) {
    onStatus?.('error');
    return;
  }

  if (injectedFontFamilies.has(key)) {
    onStatus?.('loaded');
    return;
  }

  const encoded = encodeURIComponent(family.trim()).replace(/%20/g, '+');
  const href =
    cssUrl ||
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@300;400;500;600;700&display=swap`;

  const existing = document.querySelector(`link[data-gfont="${key}"]`) as HTMLLinkElement | null;
  if (existing) {
    injectedFontFamilies.add(key);
    onStatus?.('loaded');
    return;
  }

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.setAttribute('data-gfont', key);
  link.onload = () => {
    injectedFontFamilies.add(key);
    onStatus?.('loaded');
  };
  link.onerror = () => {
    failedFontFamilies.add(key);
    onStatus?.('error');
  };
  document.head.appendChild(link);
  injectedFontFamilies.add(key);
}
