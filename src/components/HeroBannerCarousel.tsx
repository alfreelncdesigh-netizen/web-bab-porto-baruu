import { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, ExternalLink, ArrowRight } from 'lucide-react';
import { HeroBanner } from '../types/site';
import { getOptimizedImageUrl } from '../lib/cloudinary';
import { resolveImageUrl, handleImageError } from '../lib/imageResolver';
import ImageWithSkeleton from './ImageWithSkeleton';

interface HeroBannerCarouselProps {
  banners?: HeroBanner[];
}

export default function HeroBannerCarousel({ banners = [] }: HeroBannerCarouselProps) {
  // Only display active banners
  const activeBanners = banners.filter(b => b.active !== false && b.image);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [containerWidth, setContainerWidth] = useState(1200);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const touchAxis = useRef<'x' | 'y' | null>(null);
  const touchDragRef = useRef(0);
  const dragRafRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);

  // Measure container width for responsive carousel layout
  useEffect(() => {
    const updateWidth = () => {
      if (containerRef.current) {
        setContainerWidth(containerRef.current.offsetWidth || window.innerWidth);
      } else {
        setContainerWidth(window.innerWidth);
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Reset index if banners array changes
  useEffect(() => {
    if (currentIndex >= activeBanners.length && activeBanners.length > 0) {
      setCurrentIndex(0);
    }
  }, [activeBanners.length, currentIndex]);

  // Auto-play every 5 seconds, pauses when hovered
  useEffect(() => {
    if (activeBanners.length <= 1 || isHovered) return;

    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % activeBanners.length);
    }, 5000);

    return () => clearInterval(timer);
  }, [activeBanners.length, isHovered]);

  const goToSlide = (index: number) => {
    if (index < 0) {
      setCurrentIndex(activeBanners.length - 1);
    } else if (index >= activeBanners.length) {
      setCurrentIndex(0);
    } else {
      setCurrentIndex(index);
    }
  };

  const nextSlide = () => goToSlide(currentIndex + 1);
  const prevSlide = () => goToSlide(currentIndex - 1);

  // Smooth Touch Swipe Handlers with live 1:1 finger tracking
  const handleTouchStart = (e: React.TouchEvent) => {
    if (activeBanners.length <= 1 || e.touches.length !== 1) return;
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    touchAxis.current = null;
    touchDragRef.current = 0;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;

    if (!touchAxis.current) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy) * 0.85) {
        touchAxis.current = 'x';
        setIsDragging(true);
      } else {
        touchAxis.current = 'y';
        return;
      }
    }

    if (touchAxis.current === 'x') {
      touchDragRef.current = dx;
      if (dragRafRef.current === null) {
        dragRafRef.current = requestAnimationFrame(() => {
          dragRafRef.current = null;
          setDragOffsetX(touchDragRef.current);
        });
      }
    }
  };

  const handleTouchEnd = () => {
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    const dx = touchDragRef.current;
    if (touchAxis.current === 'x' && Math.abs(dx) >= 10) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 240);
    }
    if (touchAxis.current === 'x') {
      const threshold = Math.min(55, containerWidth * 0.14);
      if (dx < -threshold) {
        nextSlide();
      } else if (dx > threshold) {
        prevSlide();
      }
    }
    touchStartX.current = null;
    touchStartY.current = null;
    touchAxis.current = null;
    touchDragRef.current = 0;
    setDragOffsetX(0);
    setIsDragging(false);
  };

  const handleBannerClick = (banner: HeroBanner, index: number) => {
    if (suppressClickRef.current) return;
    // If user clicks a peek card on the left or right, bring it to center
    if (index !== currentIndex) {
      goToSlide(index);
      return;
    }

    if (!banner.link) return;

    if (banner.link.startsWith('#')) {
      const targetId = banner.link.substring(1);
      const element = document.getElementById(targetId);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    } else {
      try {
        const opened = window.open(banner.link, '_blank', 'noopener,noreferrer');
        if (!opened) {
          window.location.href = banner.link;
        }
      } catch {
        window.location.href = banner.link;
      }
    }
  };

  if (activeBanners.length === 0) {
    return null;
  }

  // Calculate slide dimensions based on container width
  // Desktop spans full width edge-to-edge with generous 3:1 card and peeking adjacent cards
  const isMobile = containerWidth < 640;
  const isTablet = containerWidth >= 640 && containerWidth < 1024;
  
  // Slide width calculation:
  // On mobile: ~88% width so edges peek cleanly
  // On tablet: ~84% width
  // On desktop: spans full layout edge-to-edge
  const slideWidth = isMobile
    ? containerWidth * 0.88
    : isTablet
    ? containerWidth * 0.84
    : containerWidth * 0.88;

  const gap = isMobile ? 12 : 24;

  // Exact centering offset formula:
  // Offset = (containerWidth / 2) - (slideWidth / 2) - (currentIndex * (slideWidth + gap))
  const trackOffset = (containerWidth / 2) - (slideWidth / 2) - (currentIndex * (slideWidth + gap));

  return (
    <section 
      id="hero-promotional-carousel"
      className="w-full relative pt-1 pb-1 md:pt-2 md:pb-1 select-none overflow-hidden transition-colors"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      ref={containerRef}
      aria-label="Banner Promosi"
    >
      {/* Top subtle title or category hint (optional, clean look) */}
      <div className="w-full relative">
        {/* Carousel Track */}
        <div 
          className="w-full overflow-visible py-1"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {activeBanners.length === 1 ? (
            /* Single Banner Layout: Centered 3:1 aspect ratio card with clean visual */
            <div className="w-full flex flex-col items-center px-0">
              <div 
                style={{ width: '100%', maxWidth: '1440px' }}
                onClick={() => handleBannerClick(activeBanners[0], 0)}
                className={`group relative aspect-[3/1] rounded-2xl md:rounded-3xl lg:rounded-[32px] overflow-hidden bg-transparent border-0 shadow-none transition-transform duration-300 ${activeBanners[0].link ? 'cursor-pointer hover:scale-[1.01]' : ''}`}
              >
                {/* Visual Murni (Mockup / Portofolio Artwork - Ukuran 1:3 dengan empat sudut melengkung) */}
                <img 
                  src={resolveImageUrl(activeBanners[0].image)} 
                  alt={activeBanners[0].title || "Banner Promosi"}
                  loading="eager"
                  className="w-full h-full object-cover rounded-2xl md:rounded-3xl lg:rounded-[32px] transition-transform duration-700 ease-out group-hover:scale-[1.02] bg-transparent border-none shadow-none"
                  onError={(e) => {
                    const target = e.currentTarget;
                    console.error('[HeroBanner] Gagal memuat gambar banner:', target.currentSrc || target.src);
                    if (!target.src.includes('banner_promo_bca_1788696791480.jpg')) {
                      target.src = '/images/banner_promo_bca_1788696791480.jpg';
                    } else {
                      handleImageError(e);
                    }
                  }}
                />
              </div>
            </div>
          ) : (
            /* Multi-Banner Horizontal Promotional Card Carousel */
            <motion.div 
              className="flex items-start will-change-transform touch-pan-y"
              animate={{ x: trackOffset + dragOffsetX }}
              transition={isDragging ? { duration: 0 } : { type: "spring", stiffness: 280, damping: 30 }}
              style={{ width: `${activeBanners.length * (slideWidth + gap)}px` }}
            >
              {activeBanners.map((banner, index) => {
                const isActive = index === currentIndex;

                return (
                  <div
                    key={banner.id ? `banner-${banner.id}-${index}` : `banner-${index}`}
                    style={{ width: `${slideWidth}px`, marginRight: `${gap}px` }}
                    onClick={() => handleBannerClick(banner, index)}
                    className={`shrink-0 transition-all duration-500 ease-out flex flex-col ${
                      isActive 
                        ? 'scale-100 opacity-100 z-20 cursor-pointer shadow-none' 
                        : 'scale-[0.97] opacity-70 hover:opacity-90 z-10 cursor-pointer shadow-none'
                    }`}
                  >
                    {/* Visual Murni Banner Image (Ukuran 1:3 dengan empat sudut melengkung) */}
                    <div 
                      className="relative w-full aspect-[3/1] rounded-2xl sm:rounded-3xl lg:rounded-[32px] overflow-hidden bg-transparent border-0 shadow-none"
                    >
                      <ImageWithSkeleton 
                        src={banner.image} 
                        alt={banner.title || `Promo Banner ${index + 1}`}
                        priority={index < 2}
                        className="w-full h-full object-cover rounded-2xl sm:rounded-3xl lg:rounded-[32px] transition-transform duration-700 ease-out group-hover:scale-[1.02] bg-transparent border-none shadow-none"
                        containerClassName="w-full h-full rounded-2xl sm:rounded-3xl lg:rounded-[32px] overflow-hidden bg-transparent border-0 shadow-none"
                        skeletonClassName="rounded-2xl sm:rounded-3xl lg:rounded-[32px]"
                      />
                    </div>
                  </div>
                );
              })}
            </motion.div>
          )}
        </div>

        {/* Navigation Arrow Controls (Desktop / Hover) */}
        {activeBanners.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                prevSlide();
              }}
              aria-label="Banner Sebelumnya"
              className="absolute left-2 sm:left-4 md:left-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/90 dark:bg-zinc-900/90 hover:bg-white dark:hover:bg-zinc-800 text-black dark:text-white backdrop-blur-md shadow-lg border border-zinc-200/70 dark:border-zinc-700/70 transition-all hover:scale-105 active:scale-95 duration-200 flex items-center justify-center opacity-85 hover:opacity-100 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                nextSlide();
              }}
              aria-label="Banner Berikutnya"
              className="absolute right-2 sm:right-4 md:right-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/90 dark:bg-zinc-900/90 hover:bg-white dark:hover:bg-zinc-800 text-black dark:text-white backdrop-blur-md shadow-lg border border-zinc-200/70 dark:border-zinc-700/70 transition-all hover:scale-105 active:scale-95 duration-200 flex items-center justify-center opacity-85 hover:opacity-100 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </>
        )}
      </div>

      {/* Pagination Dots (Under the active card) */}
      {activeBanners.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 md:gap-2 mt-2.5 sm:mt-3">
          {activeBanners.map((_, dotIndex) => {
            const isCurrent = dotIndex === currentIndex;
            return (
              <button
                key={`dot-${dotIndex}`}
                type="button"
                onClick={() => goToSlide(dotIndex)}
                aria-label={`Buka banner ${dotIndex + 1}`}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  isCurrent 
                    ? 'w-6 md:w-8 bg-zinc-950 dark:bg-white' 
                    : 'w-1.5 bg-zinc-300 dark:bg-zinc-700 hover:bg-zinc-400 dark:hover:bg-zinc-500'
                }`}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
