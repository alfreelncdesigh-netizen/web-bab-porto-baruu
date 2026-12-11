import type { ProtectionDetector } from './types';

function isPrintScreenKey(e: KeyboardEvent): boolean {
  const key = (e.key || '').toLowerCase();
  const code = (e.code || '').toLowerCase();
  return (
    key === 'printscreen' ||
    key === 'snapshot' ||
    code === 'printscreen' ||
    key === 'f13'
  );
}

/**
 * Detektor asli browser untuk Print / Save-as-PDF (beforeprint / afterprint & media query print).
 * Benar-benar didukung secara native oleh Chrome, Edge, Safari, dan Firefox.
 * Di layar normal, watermark tidak aktif sama sekali (100% bersih).
 */
export function createPrintCaptureDetector(): ProtectionDetector {
  return {
    id: 'browser-print-capture',
    install: (ctx) => {
      if (typeof window === 'undefined') return () => {};

      const handleBeforePrint = () => {
        if (ctx.isBypassed()) return;
        ctx.activate('print-media');
      };

      const handleAfterPrint = () => {
        ctx.deactivate('print-media');
      };

      let mediaQuery: MediaQueryList | null = null;
      const handleMediaChange = (e: MediaQueryListEvent) => {
        if (e.matches && !ctx.isBypassed()) {
          ctx.activate('print-media');
        } else if (!e.matches) {
          ctx.deactivate('print-media');
        }
      };

      window.addEventListener('beforeprint', handleBeforePrint, true);
      window.addEventListener('afterprint', handleAfterPrint, true);

      if (typeof window.matchMedia === 'function') {
        mediaQuery = window.matchMedia('print');
        if (typeof mediaQuery.addEventListener === 'function') {
          mediaQuery.addEventListener('change', handleMediaChange);
        }
      }

      return () => {
        window.removeEventListener('beforeprint', handleBeforePrint, true);
        window.removeEventListener('afterprint', handleAfterPrint, true);
        if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', handleMediaChange);
        }
      };
    },
  };
}

/**
 * Detektor best-effort untuk event keyboard PrintScreen / Snapshot jika OS/browser
 * benar-benar meneruskan event tombol tersebut ke halaman web.
 * Tidak memicu watermark pada perpindahan tab, klik kanan, atau sentuhan layar biasa.
 */
export function createScreenshotKeyDetector(durationMs = 2400): ProtectionDetector {
  return {
    id: 'browser-keyboard-printscreen',
    install: (ctx) => {
      if (typeof window === 'undefined') return () => {};

      const handleKeyEvent = (e: KeyboardEvent) => {
        if (ctx.isBypassed()) return;
        if (isPrintScreenKey(e)) {
          ctx.activate('keyboard-printscreen', durationMs);
        }
      };

      window.addEventListener('keydown', handleKeyEvent, true);
      window.addEventListener('keyup', handleKeyEvent, true);

      return () => {
        window.removeEventListener('keydown', handleKeyEvent, true);
        window.removeEventListener('keyup', handleKeyEvent, true);
      };
    },
  };
}
