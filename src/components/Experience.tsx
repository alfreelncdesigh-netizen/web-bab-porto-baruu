import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { getStoredExperiences, cleanExperiences, sortExperiencesByRecency, subscribeExperiencesRealtime, subscribeContentBlobErrors, fetchExperiencesFromBlob } from '../lib/contentStorage';
import { 
  Briefcase, 
  ArrowRight, 
  X, 
  Camera, 
  Handshake, 
  Maximize2, 
  MessageCircle, 
  Share2, 
  Layers, 
  Check,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  RefreshCw
} from 'lucide-react';
import { resolveImageUrl, resolveProtectedArtworkUrl, handleImageError } from '../lib/imageResolver';
import {
  isImageAlreadyLoaded,
  markImageLoaded,
  preloadPortfolioImagesFast,
} from '../lib/imageLoadCache';
import ArtworkWatermark from './ArtworkWatermark';
import { useLanguage } from '../contexts/LanguageContext';
import { useHideHeaderWhileOpen } from '../lib/overlayVisibility';
import { 
  sectionStaggerContainer, 
  sectionHeaderItem, 
  childGridContainer, 
  childGridCardItem 
} from '../lib/animationVariants';

export default function Experience() {
  const { t, translateDynamic } = useLanguage();
  const [experiences, setExperiences] = useState<any[]>(() => getStoredExperiences());
  const [loading, setLoading] = useState(() => getStoredExperiences().length === 0);
  const [selectedExp, setSelectedExp] = useState<any | null>(null);
  const [activePhotoUrl, setActivePhotoUrl] = useState<string>('');
  const [isFullscreenLightbox, setIsFullscreenLightbox] = useState(false);
  const [isCloseButtonVisible, setIsCloseButtonVisible] = useState(true);
  useHideHeaderWhileOpen(Boolean(selectedExp) || isFullscreenLightbox, 'experience-overlay');
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [expError, setExpError] = useState<string | null>(null);

  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const swipeStartXRef = useRef<number | null>(null);
  const swipeStartYRef = useRef<number | null>(null);
  const swipeStartTimeRef = useRef<number>(0);
  const swipeAxisRef = useRef<'x' | 'y' | null>(null);
  const swipeOffsetRef = useRef(0);
  const swipeRafRef = useRef<number | null>(null);
  const suppressClickAfterSwipeRef = useRef(false);
  const activeViewportWidthRef = useRef<number>(360);
  const expQuickViewViewportRef = useRef<HTMLDivElement | null>(null);
  const expLightboxViewportRef = useRef<HTMLDivElement | null>(null);

  const closeButtonTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isCloseButtonVisibleRef = useRef(true);
  const lastActivityAtRef = useRef(0);
  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const modalContentRef = useRef<HTMLDivElement | null>(null);
  const modalTopRef = useRef<HTMLDivElement | null>(null);

  const resetCloseButtonTimer = () => {
    const now = Date.now();
    if (isCloseButtonVisibleRef.current && now - lastActivityAtRef.current < 350) {
      return;
    }
    lastActivityAtRef.current = now;
    if (!isCloseButtonVisibleRef.current) {
      isCloseButtonVisibleRef.current = true;
      setIsCloseButtonVisible(true);
    }
    if (closeButtonTimerRef.current) {
      clearTimeout(closeButtonTimerRef.current);
    }
    closeButtonTimerRef.current = setTimeout(() => {
      isCloseButtonVisibleRef.current = false;
      setIsCloseButtonVisible(false);
    }, 3000);
  };

  const getExpImagesList = (exp: any): string[] => {
    if (!exp) return [];
    return Array.from(
      new Set(
        [
          ...(Array.isArray(exp?.images) ? exp.images : []),
          exp?.image
        ].filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
      )
    );
  };

  const preloadExpImages = (urls: string[]) => {
    if (urls.length === 0) return;
    preloadPortfolioImagesFast(urls.map((u) => resolveProtectedArtworkUrl(u)), 4);
  };

  const handleOpenExp = (exp: any, initialImg?: string) => {
    const expImages = getExpImagesList(exp);
    preloadExpImages(expImages);
    const firstImg = initialImg || expImages[0] || '';
    setSelectedExp(exp);
    setActivePhotoUrl(firstImg);
  };

  const allExpImages: string[] = selectedExp ? Array.from(
    new Set(
      [
        ...(Array.isArray(selectedExp?.images) ? selectedExp.images : []),
        selectedExp?.image
      ].filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
    )
  ) : [];

  const currentPhotoIndex = Math.max(0, allExpImages.indexOf(activePhotoUrl));

  const beginSwipe = (clientX: number, clientY: number, viewportEl?: HTMLDivElement | null) => {
    if (allExpImages.length <= 1) return;
    if (swipeRafRef.current !== null) {
      cancelAnimationFrame(swipeRafRef.current);
      swipeRafRef.current = null;
    }
    swipeStartXRef.current = clientX;
    swipeStartYRef.current = clientY;
    swipeStartTimeRef.current = performance.now();
    activeViewportWidthRef.current = viewportEl?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 360) || 360;
    swipeAxisRef.current = null;
    swipeOffsetRef.current = 0;
    setSwipeOffsetX(0);
  };

  const moveSwipe = (clientX: number, clientY: number) => {
    if (
      allExpImages.length <= 1 ||
      swipeStartXRef.current === null ||
      swipeStartYRef.current === null
    ) {
      return;
    }
    const dx = clientX - swipeStartXRef.current;
    const dy = clientY - swipeStartYRef.current;

    if (!swipeAxisRef.current) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy) * 0.85) {
        swipeAxisRef.current = 'x';
        setIsSwiping(true);
      } else {
        swipeAxisRef.current = 'y';
        return;
      }
    }

    if (swipeAxisRef.current === 'x') {
      const atStart = currentPhotoIndex === 0 && dx > 0;
      const atEnd = currentPhotoIndex === allExpImages.length - 1 && dx < 0;
      const maxDrag = Math.max(220, activeViewportWidthRef.current * 0.95);
      const damped = atStart || atEnd ? dx * 0.28 : dx;
      const nextOffset = Math.max(-maxDrag, Math.min(maxDrag, damped));
      swipeOffsetRef.current = nextOffset;

      if (swipeRafRef.current === null) {
        swipeRafRef.current = requestAnimationFrame(() => {
          swipeRafRef.current = null;
          setSwipeOffsetX(swipeOffsetRef.current);
        });
      }
    }
  };

  const endSwipe = () => {
    if (swipeRafRef.current !== null) {
      cancelAnimationFrame(swipeRafRef.current);
      swipeRafRef.current = null;
    }
    const offset = swipeOffsetRef.current;
    const axis = swipeAxisRef.current;
    const elapsed = Math.max(16, performance.now() - swipeStartTimeRef.current);
    const velocity = offset / elapsed;
    const viewportW = activeViewportWidthRef.current || 360;
    const distanceThreshold = Math.min(64, viewportW * 0.16);
    const velocityThreshold = 0.28;

    if (axis === 'x' && Math.abs(offset) >= 8) {
      suppressClickAfterSwipeRef.current = true;
      setTimeout(() => {
        suppressClickAfterSwipeRef.current = false;
      }, 260);
    }

    if (axis === 'x' && allExpImages.length > 1) {
      const shouldNext =
        (offset <= -distanceThreshold || (velocity <= -velocityThreshold && offset < -12)) &&
        currentPhotoIndex < allExpImages.length - 1;
      const shouldPrev =
        (offset >= distanceThreshold || (velocity >= velocityThreshold && offset > 12)) &&
        currentPhotoIndex > 0;

      if (shouldNext) {
        setActivePhotoUrl(allExpImages[currentPhotoIndex + 1]);
      } else if (shouldPrev) {
        setActivePhotoUrl(allExpImages[currentPhotoIndex - 1]);
      }
    }

    swipeStartXRef.current = null;
    swipeStartYRef.current = null;
    swipeAxisRef.current = null;
    swipeOffsetRef.current = 0;
    setSwipeOffsetX(0);
    setIsSwiping(false);
  };

  const handleNextPhoto = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (allExpImages.length <= 1) return;
    const nextIdx = (currentPhotoIndex + 1) % allExpImages.length;
    setActivePhotoUrl(allExpImages[nextIdx]);
  };

  const handlePrevPhoto = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (allExpImages.length <= 1) return;
    const prevIdx = (currentPhotoIndex - 1 + allExpImages.length) % allExpImages.length;
    setActivePhotoUrl(allExpImages[prevIdx]);
  };

  useEffect(() => {
    if (!selectedExp) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        if (allExpImages.length > 1) {
          const nextIdx = (currentPhotoIndex + 1) % allExpImages.length;
          setActivePhotoUrl(allExpImages[nextIdx]);
        }
      } else if (e.key === 'ArrowLeft') {
        if (allExpImages.length > 1) {
          const prevIdx = (currentPhotoIndex - 1 + allExpImages.length) % allExpImages.length;
          setActivePhotoUrl(allExpImages[prevIdx]);
        }
      } else if (e.key === 'Escape') {
        if (isFullscreenLightbox) {
          setIsFullscreenLightbox(false);
        } else {
          setSelectedExp(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedExp, isFullscreenLightbox, currentPhotoIndex, allExpImages]);

  const handleShareExp = (exp: any, e: React.MouseEvent) => {
    e.stopPropagation();
    const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/#experience` : '';
    const shareText = `${exp.header || 'Pengalaman & Prestasi'} - Alfreelnc Design: ${shareUrl}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareText).then(() => {
        setShareToast(translateDynamic('Tautan pengalaman berhasil disalin!'));
        setTimeout(() => setShareToast(null), 3000);
      }).catch(() => {});
    }
  };

  useEffect(() => {
    if (!selectedExp || allExpImages.length <= 1) return;
    const prevIdx = (currentPhotoIndex - 1 + allExpImages.length) % allExpImages.length;
    const nextIdx = (currentPhotoIndex + 1) % allExpImages.length;
    preloadPortfolioImagesFast(
      [resolveProtectedArtworkUrl(allExpImages[nextIdx]), resolveProtectedArtworkUrl(allExpImages[prevIdx])],
      2
    );
  }, [selectedExp, currentPhotoIndex, allExpImages]);

  useEffect(() => {
    if (selectedExp) {
      const rafId = requestAnimationFrame(() => {
        if (modalRootRef.current) modalRootRef.current.scrollTop = 0;
        if (modalContentRef.current) modalContentRef.current.scrollTop = 0;
      });
      isCloseButtonVisibleRef.current = true;
      setIsCloseButtonVisible(true);
      lastActivityAtRef.current = 0;
      resetCloseButtonTimer();

      const handleUserActivity = () => {
        resetCloseButtonTimer();
      };

      window.addEventListener('touchstart', handleUserActivity, { passive: true });
      window.addEventListener('pointerdown', handleUserActivity, { passive: true });
      window.addEventListener('pointermove', handleUserActivity, { passive: true });
      window.addEventListener('scroll', handleUserActivity, { capture: true, passive: true });
      window.addEventListener('wheel', handleUserActivity, { passive: true });

      return () => {
        cancelAnimationFrame(rafId);
        if (closeButtonTimerRef.current) {
          clearTimeout(closeButtonTimerRef.current);
          closeButtonTimerRef.current = null;
        }
        window.removeEventListener('touchstart', handleUserActivity);
        window.removeEventListener('pointerdown', handleUserActivity);
        window.removeEventListener('pointermove', handleUserActivity);
        window.removeEventListener('scroll', handleUserActivity, { capture: true });
        window.removeEventListener('wheel', handleUserActivity);
      };
    } else {
      if (closeButtonTimerRef.current) {
        clearTimeout(closeButtonTimerRef.current);
        closeButtonTimerRef.current = null;
      }
    }
  }, [selectedExp?.id]);

  useEffect(() => {
    let isMounted = true;

    const initial = getStoredExperiences();
    if (initial.length > 0) {
      setExperiences(initial);
      setLoading(false);
    }

    const handleUpdate = (e: any) => {
      if (e.detail && Array.isArray(e.detail) && isMounted) {
        setExperiences(sortExperiencesByRecency(cleanExperiences(e.detail)));
        setLoading(false);
      }
    };
    window.addEventListener('user_experiences_updated', handleUpdate);

    // Ambil data pengalaman dari Vercel Blob (data/experience.json)
    const unsub = subscribeExperiencesRealtime((sorted) => {
      if (isMounted) {
        setExperiences(sorted);
        setLoading(false);
      }
    });

    const unsubErrors = subscribeContentBlobErrors((errs) => {
      if (!isMounted) return;
      setExpError(errs.experiences);
      if (errs.experiences) {
        setLoading(false);
      }
    });

    const timer = setTimeout(() => {
      if (isMounted) setLoading(false);
    }, 1500);

    return () => {
      isMounted = false;
      clearTimeout(timer);
      unsub();
      unsubErrors();
      window.removeEventListener('user_experiences_updated', handleUpdate);
    };
  }, []);

  return (
    <motion.section 
      id="experience" 
      initial="hidden"
      animate="visible"
      whileInView="visible"
      viewport={{ once: true, amount: 0 }}
      variants={sectionStaggerContainer}
      className="py-4 sm:py-6 md:py-8 px-6 sm:px-8 md:px-10 lg:px-14 xl:px-18 w-full max-w-[1440px] mx-auto scroll-mt-24 md:scroll-mt-32"
    >
      <motion.div variants={sectionHeaderItem} className="mb-4 md:mb-6">
        <h2 className="text-3xl md:text-5xl font-semibold tracking-tight text-black dark:text-white leading-[1.1] max-w-2xl">
          {t('experience.title')}
        </h2>
      </motion.div>

      {expError && (
        <div className="mb-6 p-4 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-300 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
              <span>{translateDynamic(expError)}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchExperiencesFromBlob().catch(() => {})}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors shrink-0 w-fit cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> {translateDynamic('Muat Ulang')}
            </button>
          </div>
        )}

      {loading ? (
        <div className="space-y-8">
          {[1, 2].map((i) => (
            <div key={i} className="w-full h-64 bg-zinc-100 dark:bg-zinc-900 animate-pulse rounded-3xl"></div>
          ))}
        </div>
      ) : experiences.length === 0 ? (
        <div className="py-12 text-center bg-zinc-50 dark:bg-[#111111] rounded-2xl border border-zinc-200/50 dark:border-zinc-800/50">
          <p className="text-black dark:text-zinc-400 text-xs md:text-sm font-medium">
            {expError ? translateDynamic('Data pengalaman gagal dimuat dari Vercel Blob.') : translateDynamic('Belum ada riwayat pengalaman yang ditampilkan saat ini.')}
          </p>
        </div>
      ) : (
        <motion.div variants={childGridContainer} className="space-y-4 sm:space-y-6 md:space-y-8 flex flex-col items-center w-full">
          {experiences.map((exp, idx) => {
            const isEven = idx % 2 === 0;
            const expImages = Array.from(
              new Set(
                [
                  ...(Array.isArray(exp?.images) ? exp.images : []),
                  exp?.image
                ].filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
              )
            );

            return (
              <motion.div 
                key={exp.id ? `exp-${exp.id}-${idx}` : `exp-idx-${idx}`}
                variants={childGridCardItem}
                className="w-full bg-zinc-50/85 dark:bg-[#121214] border border-zinc-200/80 dark:border-zinc-800/80 rounded-2xl md:rounded-3xl p-4 sm:p-6 md:p-8 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors duration-200 cursor-pointer"
                onMouseEnter={() => preloadExpImages(expImages)}
                onTouchStart={() => preloadExpImages(expImages)}
                onClick={() => handleOpenExp(exp)}
              >
                <div className={`flex flex-col md:flex-row items-start md:items-center gap-4 sm:gap-6 md:gap-8 w-full ${isEven ? 'md:flex-row-reverse' : ''}`}>
                  {/* Text Content */}
                  <div className="w-full md:w-1/2 flex flex-col justify-center text-left">
                    <h3 className="text-base sm:text-lg md:text-2xl font-bold text-zinc-950 dark:text-white mb-1 leading-snug md:leading-tight tracking-tight">
                      {translateDynamic(exp.header)}
                    </h3>
                    
                    {exp.subtheme && (
                      <div className="flex flex-wrap items-center gap-2 mb-2 md:mb-3">
                        <p className="text-xs sm:text-[13px] font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>{translateDynamic(exp.subtheme)}</span>
                        </p>
                        {Boolean(exp.isCollaboration) && (
                          <span className="bg-zinc-200/70 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-300/60 dark:border-zinc-700 px-2.5 py-0.5 rounded-lg text-[10px] font-semibold flex items-center gap-1.5">
                            {exp.collaborationLogo ? (
                              <img
                                src={resolveImageUrl(exp.collaborationLogo)}
                                alt=""
                                className="w-3.5 h-3.5 object-contain rounded-sm bg-white p-0.5 shrink-0"
                                loading="lazy"
                                decoding="async"
                                onError={handleImageError}
                              />
                            ) : (
                              <Handshake size={11} />
                            )}
                            <span>{exp.collaborationPartner ? `${translateDynamic('Kolaborasi')}: ${translateDynamic(exp.collaborationPartner)}` : translateDynamic('Kolaborasi')}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Deskripsi Pengalaman di Card */}
                    {exp.description && (
                      <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed md:leading-[1.75] mb-3 line-clamp-3 md:line-clamp-4">
                        {translateDynamic(exp.description)}
                      </p>
                    )}

                    {/* Mitra Kolaborasi Badge */}
                    {Boolean(exp.isCollaboration) && (
                      <div className="hidden md:flex mb-4 p-3 rounded-2xl bg-zinc-100/80 dark:bg-[#18181b] border border-zinc-200/80 dark:border-zinc-800/80 items-center justify-between gap-3 shadow-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          {exp.collaborationLogo ? (
                            <div className="p-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-700/70 shrink-0">
                              <img 
                                src={resolveImageUrl(exp.collaborationLogo)} 
                                alt={exp.collaborationPartner || "Mitra Kolaborasi"} 
                                className="h-8 sm:h-9 w-auto max-w-[65px] sm:max-w-[80px] object-contain rounded-lg"
                                loading="lazy"
                                decoding="async"
                                onError={handleImageError}
                              />
                            </div>
                          ) : (
                            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 shrink-0">
                              <Handshake size={16} />
                            </div>
                          )}
                          <div className="min-w-0">
                            {(exp.collaborationText || '').trim() && (
                              <span className="text-[9px] font-mono uppercase tracking-wider text-indigo-600 dark:text-indigo-400 font-bold block">
                                {translateDynamic((exp.collaborationText || '').trim())}
                              </span>
                            )}
                            <h4 className="text-xs font-semibold text-black dark:text-white truncate">
                              {exp.collaborationPartner ? `${translateDynamic('Kolaborasi dengan')} ${translateDynamic(exp.collaborationPartner)}` : translateDynamic('Pengalaman Kolaborasi Mitra')}
                            </h4>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Tombol Lihat Detail & Dokumentasi */}
                    {expImages.length > 0 && (
                      <div className="space-y-2 mt-1">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenExp(exp);
                          }}
                          className="inline-flex items-center gap-2 px-3.5 py-1.5 md:px-4 md:py-2 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl text-xs font-semibold text-black dark:text-white transition-all border border-zinc-200 dark:border-zinc-800 shadow-sm w-fit active:scale-95 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5 text-zinc-500" />
                          <span>{translateDynamic('Detail Lengkap')} ({expImages.length})</span>
                        </button>

                        {/* Preview Thumbnail Strip Foto Dokumentasi pada Kartu */}
                        {expImages.length > 1 && (
                          <div className="flex items-center gap-1.5 pt-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {expImages.slice(0, 5).map((thumbImg: string, thumbIdx: number) => (
                              <div
                                key={thumbIdx}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenExp(exp, thumbImg);
                                }}
                                className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 hover:border-indigo-500 dark:hover:border-indigo-400 transition-all cursor-pointer shrink-0"
                                title={`Foto ${thumbIdx + 1}`}
                              >
                                <img
                                  src={resolveProtectedArtworkUrl(thumbImg)}
                                  alt=""
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                  onError={handleImageError}
                                />
                                {thumbIdx === 4 && expImages.length > 5 && (
                                  <div className="absolute inset-0 bg-black/75 text-white text-[8px] font-bold flex items-center justify-center font-mono">
                                    +{expImages.length - 5}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Image Gallery - Gambar Pertama */}
                  <div className="w-full md:w-1/2 flex items-center justify-center">
                    {expImages.length > 0 && (() => {
                      const mainCardSrc = resolveProtectedArtworkUrl(expImages[0]);
                      return (
                      <div 
                        data-protected-media="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenExp(exp, expImages[0]);
                        }}
                        className="relative rounded-xl md:rounded-2xl cursor-pointer group w-full max-w-md sm:max-w-lg md:max-w-none md:bg-transparent md:border-0 md:p-0 bg-zinc-100/90 dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-zinc-800/80 p-1.5 sm:p-3 flex items-center justify-center overflow-hidden"
                      >
                        <img 
                          src={mainCardSrc} 
                          alt={exp.header} 
                          className="w-full h-auto max-h-[290px] sm:max-h-[380px] md:max-h-[460px] lg:max-h-[540px] xl:max-h-[600px] object-contain rounded-lg md:rounded-2xl shadow-xs md:shadow-md transition-transform duration-200 ease-out group-hover:scale-[1.02] block mx-auto" 
                          loading={idx < 2 ? 'eager' : 'lazy'}
                          decoding="async"
                          referrerPolicy="strict-origin-when-cross-origin"
                          draggable={false}
                          onLoad={(e) => {
                            if (e.currentTarget.naturalWidth > 0) {
                              markImageLoaded(mainCardSrc, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight);
                            }
                          }}
                          onError={handleImageError}
                        />
                        <ArtworkWatermark src={mainCardSrc} variant="card" />
                        {expImages.length > 1 && (
                          <div className="absolute top-2.5 right-2.5 z-10 px-2.5 py-1 rounded-full bg-black/80 text-white text-[10px] font-bold flex items-center gap-1.5 shadow-md border border-white/15">
                            <Camera className="w-3 h-3 text-white" />
                            <span>{expImages.length}</span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-200 flex items-center justify-center rounded-xl md:rounded-2xl pointer-events-none">
                          <div className="opacity-0 group-hover:opacity-100 bg-white/95 dark:bg-black/95 text-black dark:text-white px-4 py-2 rounded-full text-[11px] font-bold transition-[opacity,transform] duration-150 transform translate-y-2 group-hover:translate-y-0 shadow-md flex items-center gap-1.5 pointer-events-auto">
                            <Maximize2 className="w-3 h-3" />
                            {translateDynamic('Detail Lengkap')} ({expImages.length})
                          </div>
                        </div>
                      </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Indikator Tap di Mobile */}
                <div className="flex md:hidden items-center justify-between pt-1.5 mt-1 text-[10px] text-zinc-400 dark:text-zinc-500">
                  <span className="flex items-center gap-1 font-medium">{translateDynamic('Ketuk untuk lihat detail & foto lengkap')}</span>
                  <ArrowRight className="w-3 h-3 text-zinc-400" />
                </div>
              </motion.div>
            )
          })}
        </motion.div>
      )}

      {/* Quick View Experience Detail Modal: Full Screen Layout persis seperti di Menu Karya */}
      <AnimatePresence>
        {selectedExp && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-[120] flex items-center justify-center p-0 md:p-3 lg:p-5 xl:p-6 bg-black/88 dark:bg-black/92 overflow-hidden"
            onClick={() => setSelectedExp(null)}
          >
            {/* Tombol Tutup (X): Hilang jika layar tidak disentuh selama 3 detik, muncul kembali saat layar disentuh / di-scroll */}
            <AnimatePresence>
              {isCloseButtonVisible && (
                <motion.button 
                  key="modal-close-button"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.14, ease: "easeOut" }}
                  onClick={() => setSelectedExp(null)} 
                  aria-label="Tutup Detail Pengalaman"
                  className="fixed top-3 right-3 sm:top-4 sm:right-4 md:absolute md:top-5 md:right-5 z-[140] p-2.5 sm:p-3 rounded-full hover:scale-105 active:scale-95 transition-transform duration-150 shadow-xl border text-black dark:text-white bg-white/95 dark:bg-[#18181b]/95 border-zinc-200/70 dark:border-zinc-700/70 cursor-pointer"
                >
                  <X className="w-5 h-5 md:w-[18px] md:h-[18px]" />
                </motion.button>
              )}
            </AnimatePresence>

            <motion.div 
              initial={{ scale: 0.985, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.985, opacity: 0 }} 
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              ref={modalRootRef}
              id="experience-modal-root" 
              className="w-full h-[100dvh] md:w-[98vw] lg:w-[98vw] xl:w-[98vw] 2xl:w-[98vw] md:max-w-none md:h-[94vh] md:max-h-[96vh] overflow-y-auto md:overflow-hidden rounded-none md:rounded-3xl flex flex-col md:flex-row shadow-2xl relative bg-white dark:bg-[#0A0A0A] border-0 md:border md:border-zinc-200/60 dark:md:border-zinc-800/60"
              onClick={e => { e.stopPropagation(); resetCloseButtonTimer(); }}
              onTouchStart={() => resetCloseButtonTimer()}
              onScroll={() => resetCloseButtonTimer()}
            >
              {/* Target Scroll Paling Atas */}
              <div ref={modalTopRef} id="experience-modal-top" className="w-full h-0 opacity-0 pointer-events-none absolute top-0 left-0" />

              {/* AREA GAMBAR & DOKUMENTASI (KIRI):
                  - Pada mobile: Full edge-to-edge flush ke atas layar
                  - Pada desktop: Rasio gambar sesuai dengan bingkai gambar, bingkai polos putih dan mengikuti rasio asli gambar
              */}
              <div className="w-full md:w-[64%] lg:w-[66%] xl:w-[68%] relative flex flex-col items-center justify-between h-auto md:h-full shrink-0 bg-white dark:bg-[#080808] p-0 overflow-hidden select-none">
                <div className="w-full h-full flex-1 flex flex-col items-center justify-center relative overflow-hidden bg-white dark:bg-[#080808] p-0 md:p-3 lg:p-4">
                  {activePhotoUrl ? (
                    <div
                      ref={expQuickViewViewportRef}
                      className={`w-full h-full flex-1 flex items-center relative overflow-hidden bg-white dark:bg-[#080808] p-0 ${
                        allExpImages.length > 1 ? 'touch-pan-y select-none cursor-grab active:cursor-grabbing' : ''
                      }`}
                      onDragStart={(e) => e.preventDefault()}
                      onTouchStart={(e) => {
                        if (allExpImages.length > 1 && e.touches.length === 1) {
                          beginSwipe(e.touches[0].clientX, e.touches[0].clientY, expQuickViewViewportRef.current);
                        }
                      }}
                      onTouchMove={(e) => {
                        if (allExpImages.length > 1 && e.touches.length === 1) {
                          moveSwipe(e.touches[0].clientX, e.touches[0].clientY);
                        }
                      }}
                      onTouchEnd={() => {
                        if (allExpImages.length > 1) endSwipe();
                      }}
                      onTouchCancel={() => {
                        if (allExpImages.length > 1) endSwipe();
                      }}
                      onMouseDown={(e) => {
                        if (allExpImages.length > 1 && e.button === 0) {
                          beginSwipe(e.clientX, e.clientY, expQuickViewViewportRef.current);
                        }
                      }}
                      onMouseMove={(e) => {
                        if (allExpImages.length > 1 && swipeStartXRef.current !== null) {
                          moveSwipe(e.clientX, e.clientY);
                        }
                      }}
                      onMouseUp={() => {
                        if (allExpImages.length > 1 && swipeStartXRef.current !== null) endSwipe();
                      }}
                      onMouseLeave={() => {
                        if (allExpImages.length > 1 && swipeStartXRef.current !== null) endSwipe();
                      }}
                    >
                      <div
                        className="flex items-center w-full h-full will-change-transform"
                        style={{
                          transform: `translate3d(calc(${-currentPhotoIndex * 100}% + ${swipeOffsetX}px), 0, 0)`,
                          transition: isSwiping ? 'none' : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      >
                        {allExpImages.map((photoUrl, photoIdx) => {
                          const protectedPhotoUrl = resolveProtectedArtworkUrl(photoUrl);
                          const isNearActive = Math.abs(photoIdx - currentPhotoIndex) <= 1;
                          return (
                            <div
                              key={`${photoUrl}-${photoIdx}`}
                              className="w-full h-full shrink-0 flex items-center justify-center p-0 md:p-2"
                            >
                              <div
                                data-protected-media="true"
                                onClick={() => {
                                  if (suppressClickAfterSwipeRef.current) return;
                                  setIsFullscreenLightbox(true);
                                }}
                                title={allExpImages.length > 1 ? 'Geser kanan/kiri atau klik untuk layar penuh' : 'Klik untuk melihat layar penuh'}
                                className="relative inline-flex items-center justify-center bg-white dark:bg-[#080808] rounded-none md:rounded-3xl p-0 md:p-2 border-0 md:border md:border-zinc-200/70 dark:md:border-zinc-800/70 shadow-none md:shadow-xs max-w-full max-h-full overflow-hidden cursor-zoom-in"
                              >
                                <img
                                  src={protectedPhotoUrl}
                                  alt={`${selectedExp.header}${allExpImages.length > 1 ? ` - Foto ${photoIdx + 1}` : ''}`}
                                  loading={isNearActive ? 'eager' : 'lazy'}
                                  fetchPriority={photoIdx === currentPhotoIndex ? 'high' : 'auto'}
                                  decoding="async"
                                  referrerPolicy="strict-origin-when-cross-origin"
                                  draggable={false}
                                  onLoad={(e) => {
                                    const el = e.currentTarget;
                                    if (el.naturalWidth && el.naturalHeight) {
                                      markImageLoaded(protectedPhotoUrl, el.naturalWidth, el.naturalHeight);
                                    }
                                  }}
                                  onError={handleImageError}
                                  className="w-full md:w-auto h-auto max-w-full max-h-[75dvh] md:max-h-[82vh] object-contain block mx-auto rounded-none md:rounded-2xl relative z-10 bg-white dark:bg-[#080808] select-none"
                                />
                                <ArtworkWatermark src={protectedPhotoUrl} variant="detail" />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Tombol Navigasi Sebelumnya (<) jika ada > 1 gambar */}
                      {allExpImages.length > 1 && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                          onClick={handlePrevPhoto}
                          className="absolute left-3 top-1/2 -translate-y-1/2 z-30 p-2.5 sm:p-3 rounded-full bg-black/75 hover:bg-black/95 text-white border border-white/20 transition-transform duration-150 shadow-xl active:scale-90 cursor-pointer flex items-center justify-center hover:scale-105"
                          title="Foto Sebelumnya (Panah Kiri)"
                          aria-label="Foto Sebelumnya"
                        >
                          <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
                        </button>
                      )}

                      {/* Tombol Navigasi Selanjutnya (>) jika ada > 1 gambar */}
                      {allExpImages.length > 1 && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                          onClick={handleNextPhoto}
                          className="absolute right-3 top-1/2 -translate-y-1/2 z-30 p-2.5 sm:p-3 rounded-full bg-black/75 hover:bg-black/95 text-white border border-white/20 transition-transform duration-150 shadow-xl active:scale-90 cursor-pointer flex items-center justify-center hover:scale-105"
                          title="Foto Selanjutnya (Panah Kanan)"
                          aria-label="Foto Selanjutnya"
                        >
                          <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
                        </button>
                      )}

                      {/* Tombol Perbesar Layar Penuh */}
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsFullscreenLightbox(true);
                        }}
                        className="absolute top-3 left-3 z-20 p-2 sm:p-2.5 rounded-full bg-white/95 hover:bg-white text-zinc-900 border border-zinc-200/80 hover:border-zinc-400 transition-transform duration-150 shadow-md active:scale-90 cursor-pointer flex items-center gap-1.5"
                        title="Tampilan Layar Penuh"
                      >
                        <Maximize2 className="w-3.5 h-3.5 text-black" />
                        <span className="text-[10px] font-semibold hidden sm:inline">{translateDynamic('Layar Penuh')}</span>
                      </button>

                      {/* Indikator Hitungan Foto jika > 1 */}
                      {allExpImages.length > 1 && (
                        <div className="absolute top-3 right-14 sm:right-16 z-20 px-3 py-1.5 rounded-full bg-black/80 border border-white/20 text-white text-[10px] sm:text-xs font-bold flex items-center gap-1.5 shadow-md pointer-events-none select-none">
                          <Camera className="w-3 h-3 text-white" />
                          <span>{currentPhotoIndex + 1} / {allExpImages.length}</span>
                        </div>
                      )}

                      {/* Tombol Bagikan */}
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => handleShareExp(selectedExp, e)}
                        className="absolute bottom-3 right-3 z-20 px-3 py-2 rounded-full bg-black/85 hover:bg-black text-white border border-white/20 flex items-center gap-1.5 shadow-md cursor-pointer transition-transform duration-150 active:scale-90"
                        title={translateDynamic('Bagikan')}
                      >
                        <Share2 className="w-4 h-4 stroke-[1.8]" />
                        <span className="text-xs font-semibold">{translateDynamic('Bagikan')}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="w-full h-48 md:h-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-400 text-sm">
                      {translateDynamic('Dokumentasi Pengalaman')}
                    </div>
                  )}

                  {/* Strip Thumbnail Foto Dokumentasi Langsung di Bawah Gambar Utama */}
                  {allExpImages.length > 1 && (
                    <div className="w-full bg-zinc-50 dark:bg-[#0e0e10] p-2.5 flex items-center justify-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0 z-20">
                      <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider shrink-0 mr-1 hidden sm:inline">
                        Galeri ({allExpImages.length}):
                      </span>
                      {allExpImages.map((img, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setActivePhotoUrl(img);
                          }}
                          className={`relative w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                            activePhotoUrl === img 
                              ? 'border-indigo-600 ring-2 ring-indigo-500/30 scale-105 opacity-100 shadow-md' 
                              : 'border-zinc-200 dark:border-zinc-800 opacity-60 hover:opacity-100 hover:scale-105'
                          }`}
                          title={`Foto ${idx + 1}`}
                        >
                          <img
                            src={resolveProtectedArtworkUrl(img)}
                            alt={`Dokumentasi ${idx + 1}`}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            decoding="async"
                            onError={handleImageError}
                          />
                          <span className="absolute bottom-0 right-0 bg-black/75 text-white text-[8px] font-bold px-1 rounded-tl">
                            {idx + 1}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* KOLOM KONTEN DETAIL PENGALAMAN (KANAN) */}
              <div 
                ref={modalContentRef}
                id="experience-modal-content" 
                className="w-full md:w-[36%] lg:w-[34%] xl:w-[32%] flex flex-col p-4 sm:p-6 md:p-8 lg:p-10 relative md:overflow-y-auto custom-scrollbar bg-white dark:bg-[#0A0A0A] pb-12"
              >
                <div className="w-full">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[9px] md:text-[10px] font-bold tracking-widest uppercase border px-3 py-1 rounded-full inline-block shadow-sm text-black dark:text-zinc-300 bg-zinc-100 dark:bg-[#18181b] border-transparent dark:border-zinc-800/50 w-fit">
                      {translateDynamic('Pengalaman & Prestasi')}
                    </span>
                    <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      {translateDynamic('Detail Lengkap')}
                    </span>
                  </div>

                  {/* Pilihan Foto Dokumentasi - Tepat di Atas Judul Pengalaman */}
                  {allExpImages.length > 1 && (
                    <div className="my-3 py-1">
                      <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {allExpImages.map((img, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setActivePhotoUrl(img);
                            }}
                            className={`relative w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                              activePhotoUrl === img 
                                ? 'border-black dark:border-white ring-2 ring-black/15 dark:ring-white/20 scale-105 opacity-100 shadow-xs' 
                                : 'border-zinc-200 dark:border-zinc-800 opacity-60 hover:opacity-100 hover:scale-105'
                            }`}
                            title={`Pilih foto ${idx + 1}`}
                          >
                            <img
                              src={resolveProtectedArtworkUrl(img)}
                              alt={`Pilihan foto ${idx + 1}`}
                              className="w-full h-full object-cover"
                              loading="lazy"
                              decoding="async"
                              onError={handleImageError}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <h3 className="text-xl md:text-2xl lg:text-3xl font-semibold tracking-tight mb-2.5 leading-[1.2] text-black dark:text-white">
                    {translateDynamic(selectedExp.header)}
                  </h3>

                  {/* Metadata Bar */}
                  <div className="flex flex-wrap gap-2 text-[10px] md:text-xs font-medium mb-4 pb-1 text-black dark:text-zinc-400 w-full">
                    {selectedExp.subtheme && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full shadow-sm border bg-zinc-50 dark:bg-[#111111] border-zinc-100 dark:border-zinc-800/50">
                        <Briefcase className="w-3.5 h-3.5 text-black dark:text-white" />
                        <span>{translateDynamic(selectedExp.subtheme)}</span>
                      </div>
                    )}
                  </div>

                  {/* Teks Deskripsi Lengkap */}
                  {selectedExp.description && (
                    <div className="mb-5 w-full">
                      <p className="text-xs sm:text-[13.5px] leading-[1.8] text-zinc-600 dark:text-zinc-300 font-normal whitespace-pre-wrap text-left">
                        {translateDynamic(selectedExp.description)}
                      </p>
                    </div>
                  )}

                  {/* Kolaborasi Mitra jika ada */}
                  {Boolean(selectedExp.isCollaboration) && (
                    <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-zinc-50 dark:bg-[#121214] border border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-3 shadow-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        {selectedExp.collaborationLogo ? (
                          <div className="p-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-700/70 shrink-0">
                            <img 
                              src={resolveImageUrl(selectedExp.collaborationLogo)} 
                              alt={selectedExp.collaborationPartner || "Mitra Kolaborasi"} 
                              className="h-9 sm:h-10 w-auto max-w-[70px] sm:max-w-[90px] object-contain rounded-lg"
                              loading="lazy"
                              decoding="async"
                              onError={handleImageError}
                            />
                          </div>
                        ) : (
                          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 shrink-0">
                            <Handshake size={20} />
                          </div>
                        )}
                        <div className="min-w-0">
                          {(selectedExp.collaborationText || '').trim() && (
                            <span className="text-[9.5px] md:text-[10px] font-mono uppercase tracking-wider text-indigo-600 dark:text-indigo-400 font-bold block">
                              {translateDynamic((selectedExp.collaborationText || '').trim())}
                            </span>
                          )}
                          <h4 className="text-xs sm:text-[13px] font-semibold text-black dark:text-white truncate">
                            {selectedExp.collaborationPartner ? `${translateDynamic('Kolaborasi dengan')} ${translateDynamic(selectedExp.collaborationPartner)}` : translateDynamic('Pengalaman Kolaborasi Mitra')}
                          </h4>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Bagian Galeri Seluruh Foto Dokumentasi & Sertifikat */}
                  {allExpImages.length > 0 && (
                    <div className="mt-3 mb-5 pt-2">
                      <div className="flex items-center justify-between mb-2.5">
                        <h4 className="text-xs font-bold text-black dark:text-white flex items-center gap-1.5">
                          <Camera size={14} className="text-zinc-600 dark:text-zinc-400" />
                          {translateDynamic('Dokumentasi & Sertifikat')}
                        </h4>
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-md bg-zinc-100 dark:bg-[#18181b] text-zinc-600 dark:text-zinc-400 border border-zinc-200/50 dark:border-zinc-800/50">
                          {allExpImages.length}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {allExpImages.map((img, idx) => {
                          const isActive = activePhotoUrl === img;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setActivePhotoUrl(img);
                                if (window.innerWidth < 768) {
                                  modalRootRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                                }
                              }}
                              className={`group/thumb relative rounded-xl overflow-hidden border-2 aspect-video bg-zinc-100 dark:bg-zinc-900 transition-all cursor-pointer ${
                                isActive
                                  ? 'border-indigo-600 ring-2 ring-indigo-500/30 scale-[1.02] shadow-sm'
                                  : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                              }`}
                              title={`Foto ${idx + 1} - Klik untuk tampilkan`}
                            >
                              <img
                                src={resolveProtectedArtworkUrl(img)}
                                alt={`Foto ${idx + 1}`}
                                className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform duration-200"
                                loading="lazy"
                                decoding="async"
                                onError={handleImageError}
                              />
                              <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[8px] font-bold text-white font-mono">
                                #{idx + 1}
                              </div>
                              {isActive && (
                                <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-indigo-600 text-[8px] font-bold text-white flex items-center gap-0.5 shadow-xs">
                                  <Check size={8} className="stroke-[3]" />
                                  <span>{translateDynamic('Aktif')}</span>
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Tombol Aksi: Diskusi via WhatsApp */}
                  <div className="grid grid-cols-1 gap-2.5 mb-6 pt-4">
                    <a
                      href={`https://api.whatsapp.com/send?phone=6282394549268&text=${encodeURIComponent(`Halo Albiansyah, saya melihat pengalaman "${selectedExp.header}" di portofolio Anda. Bisakah kita berdiskusi lebih lanjut?`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2.5 px-4 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95"
                    >
                      <MessageCircle size={15} /> {translateDynamic('Hubungi & Diskusikan')}
                    </a>
                  </div>

                  {/* Pengalaman Lainnya (Persis seperti "Karya Lainnya" di menu karya) */}
                  {(() => {
                    const otherList = experiences.filter(e => e.id !== selectedExp.id);
                    if (otherList.length === 0) return null;
                    return (
                      <div className="mt-4 pt-2">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-bold text-black dark:text-white flex items-center gap-1.5">
                            <Layers size={14} className="text-zinc-600 dark:text-zinc-400" />
                            {translateDynamic('Pengalaman Lainnya')}
                          </h4>
                          <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-md bg-zinc-100 dark:bg-[#18181b] text-zinc-600 dark:text-zinc-400 border border-zinc-200/50 dark:border-zinc-800/50">
                            {Math.min(otherList.length, 4)}
                          </span>
                        </div>

                        <div className="space-y-2">
                          {otherList.slice(0, 4).map((item, oIdx) => (
                            <div
                              key={item.id ? `other-exp-${item.id}` : `other-exp-${oIdx}`}
                              onClick={() => handleOpenExp(item)}
                              className="p-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50 dark:bg-zinc-900/60 hover:border-zinc-400 dark:hover:border-zinc-600 transition-all cursor-pointer flex items-center gap-3 group active:scale-[0.98]"
                            >
                              {item.images && item.images[0] ? (
                                <img
                                  src={resolveProtectedArtworkUrl(item.images[0])}
                                  alt={translateDynamic(item.header)}
                                  className="w-12 h-12 object-cover rounded-lg shrink-0 group-hover:scale-105 transition-transform"
                                  loading="lazy"
                                  decoding="async"
                                  onError={handleImageError}
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-lg bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                                  <Briefcase className="w-5 h-5 text-zinc-400" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <h5 className="text-xs font-semibold text-black dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                  {translateDynamic(item.header)}
                                </h5>
                                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                                  {translateDynamic(item.subtheme || 'Dokumentasi Karir')}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Tombol Bagikan Pengalaman Footer Modal */}
                  <div className="mt-6 pt-2">
                    <button 
                      type="button"
                      onClick={(e) => handleShareExp(selectedExp, e)}
                      className="w-full py-3 text-xs md:text-sm font-semibold transition-all flex items-center justify-center gap-2 rounded-xl bg-zinc-900 text-white border border-zinc-900 hover:bg-black dark:bg-white dark:text-black dark:border-white dark:hover:bg-zinc-200 shadow-md active:scale-95 duration-200 cursor-pointer"
                    >
                      <Share2 size={16} />
                      <span>{translateDynamic('Bagikan Pengalaman ke Media Sosial')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Clipboard Copy Toast Feedback */}
      <AnimatePresence>
        {shareToast && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999999] flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-zinc-950/95 dark:bg-white/95 text-white dark:text-zinc-950 backdrop-blur-xl shadow-2xl border border-zinc-800 dark:border-zinc-200 text-xs font-semibold select-none max-w-sm w-[calc(100%-2rem)] text-center justify-center"
          >
            <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600 stroke-[3] shrink-0" />
            <span className="truncate">{shareToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dedicated Fullscreen Image Lightbox: Full Kanan, Kiri, dan Layar Penuh Sesuai Ukuran Asli Gambar */}
      <AnimatePresence>
        {isFullscreenLightbox && activePhotoUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            onClick={() => setIsFullscreenLightbox(false)}
            className="fixed inset-0 z-[300] bg-black/95 flex flex-col items-center justify-between p-0 md:p-4 select-none cursor-zoom-out"
          >
            {/* Top Bar Lightbox */}
            <div className="w-full flex items-center justify-between p-3 sm:p-4 z-[320] pointer-events-none">
              {allExpImages.length > 1 ? (
                <div className="px-3.5 py-1.5 rounded-full bg-zinc-900/90 border border-white/20 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg pointer-events-auto">
                  <Camera className="w-3.5 h-3.5 text-white" />
                  <span>{currentPhotoIndex + 1} / {allExpImages.length}</span>
                </div>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsFullscreenLightbox(false);
                }}
                className="p-2.5 sm:p-3 rounded-full bg-zinc-900/90 hover:bg-zinc-800 text-white border border-white/20 transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer shadow-xl pointer-events-auto"
                aria-label="Tutup Tampilan Layar Penuh"
              >
                <X className="w-5 h-5 md:w-6 md:h-6" />
              </button>
            </div>

            {/* Navigasi Panah Kiri (<) di Layar Penuh */}
            {allExpImages.length > 1 && (
              <button
                type="button"
                onClick={handlePrevPhoto}
                className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-[320] p-3 sm:p-4 rounded-full bg-black/75 hover:bg-black/95 text-white border border-white/20 transition-transform duration-150 hover:scale-110 active:scale-95 cursor-pointer shadow-2xl"
                aria-label="Foto Sebelumnya"
                title="Foto Sebelumnya"
              >
                <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7" />
              </button>
            )}

            {/* Navigasi Panah Kanan (>) di Layar Penuh */}
            {allExpImages.length > 1 && (
              <button
                type="button"
                onClick={handleNextPhoto}
                className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-[320] p-3 sm:p-4 rounded-full bg-black/75 hover:bg-black/95 text-white border border-white/20 transition-transform duration-150 hover:scale-110 active:scale-95 cursor-pointer shadow-2xl"
                aria-label="Foto Selanjutnya"
                title="Foto Selanjutnya"
              >
                <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7" />
              </button>
            )}

            {/* Area Gambar Tengah */}
            <div
              ref={expLightboxViewportRef}
              className={`w-full flex-1 flex items-center overflow-hidden p-0 ${
                allExpImages.length > 1 ? 'touch-pan-y select-none cursor-grab active:cursor-grabbing' : ''
              }`}
              onClick={(e) => e.stopPropagation()}
              onDragStart={(e) => e.preventDefault()}
              onTouchStart={(e) => {
                if (allExpImages.length > 1 && e.touches.length === 1) {
                  beginSwipe(e.touches[0].clientX, e.touches[0].clientY, expLightboxViewportRef.current);
                }
              }}
              onTouchMove={(e) => {
                if (allExpImages.length > 1 && e.touches.length === 1) {
                  moveSwipe(e.touches[0].clientX, e.touches[0].clientY);
                }
              }}
              onTouchEnd={() => {
                if (allExpImages.length > 1) endSwipe();
              }}
              onTouchCancel={() => {
                if (allExpImages.length > 1) endSwipe();
              }}
              onMouseDown={(e) => {
                if (allExpImages.length > 1 && e.button === 0) {
                  beginSwipe(e.clientX, e.clientY, expLightboxViewportRef.current);
                }
              }}
              onMouseMove={(e) => {
                if (allExpImages.length > 1 && swipeStartXRef.current !== null) {
                  moveSwipe(e.clientX, e.clientY);
                }
              }}
              onMouseUp={() => {
                if (allExpImages.length > 1 && swipeStartXRef.current !== null) endSwipe();
              }}
              onMouseLeave={() => {
                if (allExpImages.length > 1 && swipeStartXRef.current !== null) endSwipe();
              }}
            >
              <div
                className="flex items-center w-full h-full will-change-transform"
                style={{
                  transform: `translate3d(calc(${-currentPhotoIndex * 100}% + ${swipeOffsetX}px), 0, 0)`,
                  transition: isSwiping ? 'none' : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {allExpImages.map((photoUrl, photoIdx) => {
                  const protectedPhotoUrl = resolveProtectedArtworkUrl(photoUrl);
                  const isNearActive = Math.abs(photoIdx - currentPhotoIndex) <= 1;
                  return (
                    <div
                      key={`exp-lb-${photoUrl}-${photoIdx}`}
                      className="w-full h-full shrink-0 flex items-center justify-center p-2 sm:p-4"
                      onClick={() => {
                        if (!suppressClickAfterSwipeRef.current) {
                          setIsFullscreenLightbox(false);
                        }
                      }}
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        data-protected-media="true"
                        className="relative inline-flex items-center justify-center max-w-full max-h-full"
                      >
                        <img
                          src={protectedPhotoUrl}
                          alt={`${selectedExp?.header || 'Foto Dokumentasi Pengalaman'}${allExpImages.length > 1 ? ` - Foto ${photoIdx + 1}` : ''}`}
                          loading={isNearActive ? 'eager' : 'lazy'}
                          fetchPriority={photoIdx === currentPhotoIndex ? 'high' : 'auto'}
                          decoding="async"
                          referrerPolicy="strict-origin-when-cross-origin"
                          draggable={false}
                          onError={handleImageError}
                          className="w-auto h-auto max-w-full max-h-[82vh] md:max-h-[86vh] object-contain rounded-none md:rounded-lg shadow-2xl block mx-auto cursor-default select-none"
                        />
                        <ArtworkWatermark src={protectedPhotoUrl} variant="lightbox" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Thumbnail Bar di Layar Penuh */}
            {allExpImages.length > 1 && (
              <div 
                className="w-full max-w-2xl px-4 py-2 flex items-center justify-center gap-2 overflow-x-auto z-[320] pointer-events-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {allExpImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActivePhotoUrl(img);
                    }}
                    className={`relative w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                      activePhotoUrl === img 
                        ? 'border-white scale-110 ring-2 ring-white/50 opacity-100 shadow-xl' 
                        : 'border-white/30 opacity-50 hover:opacity-100 hover:scale-105'
                    }`}
                    title={`Foto ${idx + 1}`}
                  >
                    <img
                      src={resolveProtectedArtworkUrl(img)}
                      alt={`Foto ${idx + 1}`}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      decoding="async"
                      onError={handleImageError}
                    />
                    <span className="absolute bottom-0 right-0 bg-black/80 text-white text-[8px] font-bold px-1 rounded-tl">
                      {idx + 1}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
