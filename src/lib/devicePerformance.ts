/**
 * Lightweight device capability & network-saver detection so low-spec phones
 * and constrained browsers get smooth 60fps scrolling and bounded decoding.
 */

let cachedLowSpec: boolean | null = null;

export function isLowSpecDevice(): boolean {
  if (typeof window === 'undefined') return false;
  if (cachedLowSpec !== null) return cachedLowSpec;

  try {
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: {
        saveData?: boolean;
        effectiveType?: string;
      };
    };

    const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
    const memoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
    const saveData = Boolean(nav.connection?.saveData);
    const slowNet =
      nav.connection?.effectiveType === '2g' || nav.connection?.effectiveType === 'slow-2g';

    cachedLowSpec = prefersReducedMotion || saveData || slowNet || cores <= 4 || memoryGb <= 3;
  } catch {
    cachedLowSpec = false;
  }

  return cachedLowSpec;
}

export function getOptimalImageConcurrency(defaultHigh = 6): number {
  if (typeof window === 'undefined') return 2;
  if (isLowSpecDevice()) return 2;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;
  return cores <= 6 ? Math.min(4, defaultHigh) : defaultHigh;
}

export function applyDevicePerformanceAttributes(): void {
  if (typeof document === 'undefined') return;
  try {
    if (isLowSpecDevice()) {
      document.documentElement.setAttribute('data-low-spec', 'true');
    } else {
      document.documentElement.removeAttribute('data-low-spec');
    }
  } catch {}
}
