import type { BrowserCaptureCapabilities } from './types';

/**
 * Memeriksa mekanisme deteksi tangkapan layar / cetak yang benar-benar didukung oleh browser saat ini.
 * Tidak melakukan simulasi palsu: secara jujur melaporkan bahwa Web API browser standar
 * belum menyediakan deteksi screenshot OS/hardware (seperti tombol fisik HP atau Snipping Tool OS).
 */
export function detectBrowserScreenshotCapabilities(): BrowserCaptureCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      printCaptureSupported: false,
      keyboardPrintScreenBestEffort: false,
      nativeOsScreenshotApiSupported: false,
      hardwareScreenshotPreventable: false,
      screenCaptureApiPresent: false,
    };
  }

  const printCaptureSupported =
    typeof window.matchMedia === 'function' ||
    'onbeforeprint' in window;

  const screenCaptureApiPresent = Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function'
  );

  return {
    printCaptureSupported,
    keyboardPrintScreenBestEffort: true,
    nativeOsScreenshotApiSupported: false,
    hardwareScreenshotPreventable: false,
    screenCaptureApiPresent,
  };
}
