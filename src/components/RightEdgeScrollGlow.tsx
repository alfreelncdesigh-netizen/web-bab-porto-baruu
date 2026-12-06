import { useEffect, useRef } from 'react';

export default function RightEdgeScrollGlow() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fadeStripRef = useRef<HTMLSpanElement | null>(null);
  const horizonStripRef = useRef<HTMLSpanElement | null>(null);
  const lineStripRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const container = containerRef.current;
    if (!container) return;

    let prevScrollY = window.scrollY;
    let currentOffset = prevScrollY * 0.65;
    let targetOffset = currentOffset;
    let rafId: number | null = null;
    let hideTimer: number | null = null;
    let isActive = false;

    const applyTransform = (offsetValue: number) => {
      const cycle = Math.max(window.innerHeight, 640);
      const wrapped = ((offsetValue % cycle) + cycle) % cycle;
      const translateY = wrapped - cycle;
      const transformStr = `translate3d(0, ${translateY.toFixed(2)}px, 0)`;

      if (fadeStripRef.current) fadeStripRef.current.style.transform = transformStr;
      if (horizonStripRef.current) horizonStripRef.current.style.transform = transformStr;
      if (lineStripRef.current) lineStripRef.current.style.transform = transformStr;
    };

    const setActiveState = (next: boolean) => {
      if (isActive === next) return;
      isActive = next;
      container.setAttribute('data-scrolling', next ? 'true' : 'false');
    };

    const scheduleFadeOut = () => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
      }
      hideTimer = window.setTimeout(() => {
        setActiveState(false);
      }, 650);
    };

    const stepAnimation = () => {
      const diff = targetOffset - currentOffset;
      if (Math.abs(diff) < 0.2) {
        currentOffset = targetOffset;
        applyTransform(currentOffset);
        rafId = null;
        return;
      }

      currentOffset += diff * 0.28;
      applyTransform(currentOffset);
      rafId = window.requestAnimationFrame(stepAnimation);
    };

    const ensureLoop = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(stepAnimation);
      }
    };

    const handleScroll = () => {
      const curY = window.scrollY;
      const dy = curY - prevScrollY;
      prevScrollY = curY;

      if (Math.abs(dy) < 0.5) return;

      targetOffset += dy * 0.65;
      setActiveState(true);
      scheduleFadeOut();
      ensureLoop();
    };

    const handleWheel = (ev: WheelEvent) => {
      if (!ev.deltaY) return;
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const atTop = window.scrollY <= 0 && ev.deltaY < 0;
      const atBottom = window.scrollY >= maxScroll - 1 && ev.deltaY > 0;

      if (atTop || atBottom) {
        targetOffset += ev.deltaY * 0.25;
        ensureLoop();
      }
      setActiveState(true);
      scheduleFadeOut();
    };

    const handleTouchMove = () => {
      setActiveState(true);
      scheduleFadeOut();
    };

    const handleResize = () => {
      applyTransform(currentOffset);
    };

    applyTransform(currentOffset);

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('resize', handleResize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-scrolling="false"
      className="right-scroll-glow-root"
      aria-hidden="true"
    >
      <div className="right-scroll-fade-mask">
        <span ref={fadeStripRef} className="right-scroll-fade-band" />
      </div>
      <span ref={horizonStripRef} className="right-scroll-horizon-band" />
      <span ref={lineStripRef} className="right-scroll-edge-line" />
    </div>
  );
}
