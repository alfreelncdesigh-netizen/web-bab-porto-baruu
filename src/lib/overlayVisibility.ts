import { useEffect, useState } from 'react';

const activeOverlays = new Set<string>();
const listeners = new Set<(open: boolean) => void>();

function notifyListeners() {
  const isOpen = activeOverlays.size > 0;
  listeners.forEach((listener) => {
    try {
      listener(isOpen);
    } catch {}
  });
}

export function setOverlayVisible(key: string, visible: boolean): void {
  const hadKey = activeOverlays.has(key);
  if (visible && !hadKey) {
    activeOverlays.add(key);
    notifyListeners();
  } else if (!visible && hadKey) {
    activeOverlays.delete(key);
    notifyListeners();
  }
}

export function useHideHeaderWhileOpen(isOpen: boolean, overlayKey: string): void {
  useEffect(() => {
    setOverlayVisible(overlayKey, isOpen);
    return () => {
      setOverlayVisible(overlayKey, false);
    };
  }, [isOpen, overlayKey]);
}

export function useAnyOverlayOpen(): boolean {
  const [hasOpenOverlay, setHasOpenOverlay] = useState<boolean>(() => activeOverlays.size > 0);

  useEffect(() => {
    const sync = (open: boolean) => {
      setHasOpenOverlay((prev) => (prev === open ? prev : open));
    };
    setHasOpenOverlay(activeOverlays.size > 0);
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return hasOpenOverlay;
}
