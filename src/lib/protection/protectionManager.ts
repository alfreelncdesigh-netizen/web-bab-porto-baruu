import { flushSync } from 'react-dom';
import { detectBrowserScreenshotCapabilities } from './capabilities';
import { createPrintCaptureDetector, createScreenshotKeyDetector } from './detectors';
import type {
  ProtectionDetector,
  ProtectionDetectorContext,
  ProtectionState,
  ProtectionTriggerReason,
  WatermarkProtectionConfig,
} from './types';

const ADMIN_MODE_ATTR = 'data-admin-mode';
const PROTECTION_ACTIVE_ATTR = 'data-watermark-protection-active';

const DEFAULT_CONFIG: WatermarkProtectionConfig = {
  transientDurationMs: 2400,
  bypassInAdminMode: true,
};

let currentConfig: WatermarkProtectionConfig = { ...DEFAULT_CONFIG };
let resetTimer: number | null = null;
let installedCount = 0;

let state: ProtectionState = {
  active: false,
  reason: null,
  triggeredAt: null,
  capabilities: detectBrowserScreenshotCapabilities(),
};

const stateListeners = new Set<(next: ProtectionState) => void>();
const registeredDetectors = new Map<string, ProtectionDetector>();
const activeTeardowns = new Map<string, () => void>();

function isAdminBypassActive(): boolean {
  if (!currentConfig.bypassInAdminMode || typeof document === 'undefined') {
    return false;
  }
  return document.documentElement.getAttribute(ADMIN_MODE_ATTR) === 'true';
}

function notifyListeners(synchronous = false): void {
  const snapshot = state;
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute(PROTECTION_ACTIVE_ATTR, snapshot.active ? 'true' : 'false');
  }
  const run = () => {
    stateListeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch {}
    });
  };
  if (synchronous && typeof window !== 'undefined') {
    try {
      flushSync(run);
      return;
    } catch {}
  }
  run();
}

function clearPendingReset(): void {
  if (resetTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(resetTimer);
    resetTimer = null;
  }
}

const detectorContext: ProtectionDetectorContext = {
  activate: (reason: ProtectionTriggerReason, autoResetMs?: number) => {
    if (isAdminBypassActive()) return;
    clearPendingReset();

    const changed = !state.active || state.reason !== reason;
    state = {
      ...state,
      active: true,
      reason,
      triggeredAt: Date.now(),
    };

    if (changed) {
      notifyListeners(true);
    }

    if (typeof autoResetMs === 'number' && autoResetMs > 0 && typeof window !== 'undefined') {
      resetTimer = window.setTimeout(() => {
        resetTimer = null;
        if (state.active && state.reason === reason) {
          state = {
            ...state,
            active: false,
            reason: null,
            triggeredAt: null,
          };
          notifyListeners(false);
        }
      }, autoResetMs);
    }
  },
  deactivate: (reason?: ProtectionTriggerReason) => {
    if (reason && state.reason !== reason) return;
    clearPendingReset();
    if (!state.active && state.reason === null) return;
    state = {
      ...state,
      active: false,
      reason: null,
      triggeredAt: null,
    };
    notifyListeners(false);
  },
  isBypassed: isAdminBypassActive,
};

export function getProtectionState(): ProtectionState {
  return state;
}

export function subscribeProtectionState(listener: (next: ProtectionState) => void): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function clearProtectionOverlay(): void {
  detectorContext.deactivate();
}

export function configureWatermarkProtection(partial: Partial<WatermarkProtectionConfig>): void {
  currentConfig = { ...currentConfig, ...partial };
}

/**
 * Mendaftarkan detektor perlindungan tambahan secara modular tanpa mengubah komponen UI galeri/karya.
 */
export function registerProtectionDetector(detector: ProtectionDetector): () => void {
  registeredDetectors.set(detector.id, detector);
  if (installedCount > 0 && typeof window !== 'undefined') {
    const existingTeardown = activeTeardowns.get(detector.id);
    if (existingTeardown) {
      existingTeardown();
    }
    activeTeardowns.set(detector.id, detector.install(detectorContext));
  }
  return () => {
    const teardown = activeTeardowns.get(detector.id);
    if (teardown) {
      teardown();
      activeTeardowns.delete(detector.id);
    }
    registeredDetectors.delete(detector.id);
  };
}

/**
 * Menginstal sistem deteksi perlindungan modular.
 * Pada kondisi tampilan normal, watermark selalu nonaktif (gambar 100% bersih).
 */
export function installProtectionDetectors(): () => void {
  if (typeof window === 'undefined') return () => {};

  if (!registeredDetectors.has('browser-print-capture')) {
    registeredDetectors.set('browser-print-capture', createPrintCaptureDetector());
  }
  if (!registeredDetectors.has('browser-keyboard-printscreen')) {
    registeredDetectors.set(
      'browser-keyboard-printscreen',
      createScreenshotKeyDetector(currentConfig.transientDurationMs)
    );
  }

  installedCount++;
  if (installedCount === 1) {
    state = {
      ...state,
      capabilities: detectBrowserScreenshotCapabilities(),
    };
    registeredDetectors.forEach((detector, id) => {
      if (!activeTeardowns.has(id)) {
        activeTeardowns.set(id, detector.install(detectorContext));
      }
    });
  }

  return () => {
    installedCount = Math.max(0, installedCount - 1);
    if (installedCount === 0) {
      clearPendingReset();
      activeTeardowns.forEach((teardown) => teardown());
      activeTeardowns.clear();
      detectorContext.deactivate();
    }
  };
}
