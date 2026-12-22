/**
 * Lightweight, GPU-composited bottom-to-top scroll reveal manager.
 * Uses a single shared IntersectionObserver + rAF-throttled MutationObserver so
 * scrolling stays smooth (60fps) even on mobile and low-spec devices.
 */

const REVEAL_SELECTOR = [
  'main section > *',
  'main section article',
  'main section .rounded-2xl',
  'main section .rounded-3xl',
  'main h1',
  'main h2',
  'main h3',
  'footer .grid > div',
].join(', ');

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'SVG',
  'PATH',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'SOURCE',
  'IMG',
  'PICTURE',
]);

let sharedObserver: IntersectionObserver | null = null;
let sharedMutationObserver: MutationObserver | null = null;
let scanRafId: number | null = null;
let activeRefCount = 0;

function shouldSkipElement(el: HTMLElement): boolean {
  if (el.hasAttribute('data-reveal') || el.hasAttribute('data-no-reveal')) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;

  // Never animate inside Admin mode, modals, dialogs, or fixed/sticky chrome
  if (
    document.documentElement.getAttribute('data-admin-mode') === 'true' ||
    el.closest(
      '[role="dialog"], [aria-modal="true"], #portfolio-modal-root, #experience-modal-root, [data-admin-root="true"], [data-no-reveal="true"], header, nav, .fixed, .sticky'
    )
  ) {
    return true;
  }

  // Skip interactive toolbar/form containers and swipe gallery tracks
  if (
    el.closest('form button, .touch-pan-y, [data-protected-media="true"]') &&
    !el.matches('section > *, article')
  ) {
    return true;
  }

  // Skip elements that already carry an inline Framer Motion transform/opacity animation
  const inlineStyle = el.getAttribute('style') || '';
  if (inlineStyle.includes('transform:') || inlineStyle.includes('opacity:')) {
    return true;
  }

  // Skip nested reveal targets to avoid double-motion stacking
  if (el.parentElement?.closest('[data-reveal]')) {
    return true;
  }

  // Skip tiny decorative or hidden elements
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return true;
  if (el.tagName !== 'H1' && el.tagName !== 'H2' && el.tagName !== 'H3' && rect.height < 28) {
    return true;
  }

  return false;
}

function getRevealObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
    return null;
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight * 0.96) {
            const target = entry.target as HTMLElement;
            target.setAttribute('data-reveal', 'visible');
            sharedObserver?.unobserve(target);
          }
        }
      },
      {
        threshold: 0.06,
        rootMargin: '0px 0px -32px 0px',
      }
    );
  }
  return sharedObserver;
}

export function scanScrollRevealElements(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.documentElement.getAttribute('data-admin-mode') === 'true') return;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const observer = getRevealObserver();
  const candidates = document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR);
  const vh = window.innerHeight || 800;

  let staggerIndex = 0;
  candidates.forEach((el) => {
    if (shouldSkipElement(el)) return;

    const rect = el.getBoundingClientRect();
    const isAlreadyInView = rect.top < vh * 0.95 && rect.bottom > 0;
    const isAboveViewport = rect.bottom <= 0;

    if (prefersReduced || isAboveViewport || !observer) {
      el.setAttribute('data-reveal', 'visible');
      return;
    }

    if (isAlreadyInView) {
      // Smooth subtle entrance for elements initially in view, staggered lightly
      const delayMs = Math.min(staggerIndex * 45, 180);
      staggerIndex++;
      el.style.setProperty('--reveal-delay', `${delayMs}ms`);
      el.setAttribute('data-reveal', 'pending');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          el.setAttribute('data-reveal', 'visible');
        });
      });
    } else {
      // Elements below the fold reveal cleanly from bottom to top on scroll
      const parentSiblingIdx = el.parentElement
        ? Array.prototype.indexOf.call(el.parentElement.children, el)
        : 0;
      const delayMs = Math.min(Math.max(0, parentSiblingIdx % 4) * 55, 165);
      el.style.setProperty('--reveal-delay', `${delayMs}ms`);
      el.setAttribute('data-reveal', 'pending');
      observer.observe(el);
    }
  });
}

function scheduleScan(): void {
  if (scanRafId !== null) return;
  scanRafId = requestAnimationFrame(() => {
    scanRafId = null;
    scanScrollRevealElements();
  });
}

export function initScrollReveal(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  activeRefCount++;
  scheduleScan();

  if (!sharedMutationObserver && typeof MutationObserver !== 'undefined') {
    sharedMutationObserver = new MutationObserver(() => {
      scheduleScan();
    });
    const rootTarget = document.querySelector('main') || document.body;
    sharedMutationObserver.observe(rootTarget, {
      childList: true,
      subtree: true,
    });
  }

  const onScrollSafety = () => {
    // Safety sweep: ensure nothing scrolled past quickly stays hidden
    const pending = document.querySelectorAll<HTMLElement>('[data-reveal="pending"]');
    if (pending.length === 0) return;
    const vh = window.innerHeight || 800;
    pending.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.98) {
        el.setAttribute('data-reveal', 'visible');
        sharedObserver?.unobserve(el);
      }
    });
  };

  window.addEventListener('scroll', onScrollSafety, { passive: true });
  window.addEventListener('resize', scheduleScan, { passive: true });

  return () => {
    window.removeEventListener('scroll', onScrollSafety);
    window.removeEventListener('resize', scheduleScan);
    activeRefCount = Math.max(0, activeRefCount - 1);
    if (activeRefCount === 0) {
      if (scanRafId !== null) {
        cancelAnimationFrame(scanRafId);
        scanRafId = null;
      }
      sharedMutationObserver?.disconnect();
      sharedMutationObserver = null;
      sharedObserver?.disconnect();
      sharedObserver = null;
    }
  };
}
