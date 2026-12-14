import { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import { ExternalLink, X, Check, Calendar, User, Share2, Copy, Layers, ArrowRight, Search, MessageCircle, Maximize2, Minimize2, Handshake, AlertTriangle, RefreshCw, Lock, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { Project } from '../types/project';
import { getStoredProjects, cleanProjects, sortProjectsByRecency, subscribeProjectsRealtime, subscribeContentBlobErrors, fetchProjectsFromBlob, getStoredSettings, subscribeSettingsRealtime } from '../lib/contentStorage';
import { resolveImageUrl, resolveProtectedArtworkUrl, handleImageError, FALLBACK_IMAGE } from '../lib/imageResolver';
import {
  isImageAlreadyLoaded,
  getCachedImageDimensions,
  markImageLoaded,
  preloadPortfolioImagesFast,
  subscribeImageLoaded,
} from '../lib/imageLoadCache';
import ImageWithSkeleton from './ImageWithSkeleton';
import ArtworkWatermark from './ArtworkWatermark';
import ShareProjectModal from './ShareProjectModal';
import { useLanguage } from '../contexts/LanguageContext';
import { useHideHeaderWhileOpen } from '../lib/overlayVisibility';
import { isAdminModeActive, downloadMediaInAdmin } from '../lib/contentProtection';
import {
  extractDominantGradient,
  extractDominantGradientFromElement,
  getCachedDominantGradient,
  getFallbackDominantPalette,
  prewarmDominantGradients,
  subscribeDominantGradient,
  type DominantGradientPalette,
} from '../lib/dominantColor';
import { getOptimalImageConcurrency } from '../lib/devicePerformance';
import { 
  sectionStaggerContainer, 
  sectionHeaderItem, 
  sectionContentItem 
} from '../lib/animationVariants';

// Fast GPU-composited Entrance Animation Variants for Portfolio Grid Cards
const gridContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.03,
      delayChildren: 0,
    },
  },
};

const cardItemVariants: Variants = {
  hidden: { 
    opacity: 0, 
    y: 14, 
    scale: 0.985 
  },
  visible: { 
    opacity: 1, 
    y: 0, 
    scale: 1,
    transition: { 
      duration: 0.22, 
      ease: [0.16, 1, 0.3, 1] as const
    } 
  },
};

interface ProjectManifestItem {
  id: string;
  title?: string;
  category?: string;
  image?: string;
  imageWidth?: number;
  imageHeight?: number;
  aspectRatio?: string;
  draft?: boolean;
  orderIndex?: number;
}

interface ProjectsManifest {
  totalCount: number;
  publicCount: number;
  draftCount: number;
  updatedAt?: string;
  items: ProjectManifestItem[];
}

function buildManifestFromProjects(itemsList: Project[]): ProjectsManifest {
  const publicItems = itemsList.filter((p) => !p.draft);
  return {
    totalCount: itemsList.length,
    publicCount: publicItems.length,
    draftCount: itemsList.length - publicItems.length,
    updatedAt: new Date().toISOString(),
    items: itemsList.map((p, idx) => ({
      id: String(p.id),
      title: p.title,
      category: p.category,
      image: p.image,
      ...(p.imageWidth && p.imageHeight ? { imageWidth: p.imageWidth, imageHeight: p.imageHeight } : {}),
      ...(p.aspectRatio ? { aspectRatio: p.aspectRatio } : {}),
      draft: Boolean(p.draft),
      orderIndex: idx,
    })),
  };
}

function parseAspectRatioString(ar?: string): { width: number; height: number } | undefined {
  if (!ar || typeof ar !== 'string') return undefined;
  const match = ar.trim().match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
  if (!match) return undefined;
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (w > 0 && h > 0) return { width: w, height: h };
  return undefined;
}

type PortfolioObserverCallback = (isIntersecting: boolean) => void;
const sharedPortfolioObserverCallbacks = new WeakMap<Element, PortfolioObserverCallback>();
let sharedPortfolioObserverInstance: IntersectionObserver | null = null;

function getSharedPortfolioObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return null;
  if (!sharedPortfolioObserverInstance) {
    sharedPortfolioObserverInstance = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const cb = sharedPortfolioObserverCallbacks.get(entry.target);
            if (cb) {
              cb(true);
              sharedPortfolioObserverCallbacks.delete(entry.target);
            }
            sharedPortfolioObserverInstance?.unobserve(entry.target);
          }
        }
      },
      {
        rootMargin: '1200px 0px 1200px 0px',
        threshold: 0.01,
      }
    );
  }
  return sharedPortfolioObserverInstance;
}

interface PortfolioLazyImageProps {
  src?: string | null;
  alt: string;
  priority?: boolean;
  index?: number;
  width?: number;
  height?: number;
  aspectRatio?: string;
  className?: string;
  containerClassName?: string;
  skeletonClassName?: string;
  aspectClass?: string;
  onError?: (e: React.SyntheticEvent<HTMLImageElement, Event>) => void;
  onLoad?: (e: React.SyntheticEvent<HTMLImageElement, Event>) => void;
}

function getCssAspectRatio(width?: number, height?: number): string | undefined {
  if (width && height && width > 0 && height > 0) {
    return `${width} / ${height}`;
  }
  return undefined;
}

function PortfolioLazyImage({
  src,
  alt,
  priority = false,
  index = 0,
  width,
  height,
  aspectRatio,
  className = "w-full h-auto transition-transform duration-200 ease-out group-hover:scale-[1.03] block",
  containerClassName = "relative w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900",
  skeletonClassName = "rounded-xl sm:rounded-2xl",
  aspectClass = "min-h-[200px] sm:min-h-[260px]",
  onError,
  onLoad
}: PortfolioLazyImageProps) {
  const protectedSrc = resolveProtectedArtworkUrl(src);
  const [isReady, setIsReady] = useState<boolean>(() => isImageAlreadyLoaded(protectedSrc));
  const [isInView, setIsInView] = useState<boolean>(() => priority || index < 6 || isImageAlreadyLoaded(protectedSrc));
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(
    () => getCachedImageDimensions(protectedSrc) || getCachedImageDimensions(src) || null
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const alreadyLoaded = isImageAlreadyLoaded(protectedSrc);
    const cachedDims = getCachedImageDimensions(protectedSrc) || getCachedImageDimensions(src);
    if (cachedDims) setNaturalSize(cachedDims);
    if (alreadyLoaded) {
      setIsReady(true);
      setIsInView(true);
      return;
    }
    setIsReady(false);
    const unsub = subscribeImageLoaded(protectedSrc, (dims) => {
      if (dims && dims.width > 0 && dims.height > 0) {
        setNaturalSize(dims);
      }
      setIsReady(true);
      setIsInView(true);
    });
    return unsub;
  }, [protectedSrc, src]);

  const parsedFallbackRatio = parseAspectRatioString(aspectRatio);
  const effectiveWidth =
    naturalSize?.width ||
    (width && width > 0 ? width : parsedFallbackRatio?.width);
  const effectiveHeight =
    naturalSize?.height ||
    (height && height > 0 ? height : parsedFallbackRatio?.height);
  const cssAspectRatio = getCssAspectRatio(effectiveWidth, effectiveHeight);
  const aspectStyle: React.CSSProperties | undefined = cssAspectRatio
    ? { aspectRatio: cssAspectRatio }
    : undefined;

  useEffect(() => {
    if (priority || isInView || isReady) return;

    const currentEl = containerRef.current;
    if (!currentEl) return;

    const observer = getSharedPortfolioObserver();
    if (!observer) {
      setIsInView(true);
      return;
    }

    sharedPortfolioObserverCallbacks.set(currentEl, (isIntersecting) => {
      if (isIntersecting) {
        setIsInView(true);
      }
    });

    observer.observe(currentEl);

    const fastTimer = setTimeout(() => {
      setIsInView(true);
    }, 250);

    return () => {
      clearTimeout(fastTimer);
      sharedPortfolioObserverCallbacks.delete(currentEl);
      observer.unobserve(currentEl);
    };
  }, [priority, isInView, isReady]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden ${!cssAspectRatio ? aspectClass : ''} ${containerClassName}`}
      style={aspectStyle}
    >
      {isInView || isReady ? (
        <ImageWithSkeleton
          src={protectedSrc || FALLBACK_IMAGE}
          alt={alt}
          priority={priority}
          loading={priority ? 'eager' : 'lazy'}
          width={effectiveWidth}
          height={effectiveHeight}
          containerClassName="relative w-full overflow-hidden"
          className={className}
          skeletonClassName={skeletonClassName}
          style={aspectStyle}
          onError={onError}
          onLoad={(e) => {
            const nw = e.currentTarget.naturalWidth;
            const nh = e.currentTarget.naturalHeight;
            if (nw > 0 && nh > 0) {
              markImageLoaded(protectedSrc, nw, nh);
              setNaturalSize((prev) => (prev?.width === nw && prev?.height === nh ? prev : { width: nw, height: nh }));
            }
            if (src && !getCachedDominantGradient(src)) {
              const directPalette = extractDominantGradientFromElement(e.currentTarget, src);
              if (!directPalette) {
                void extractDominantGradient(src);
              }
            }
            setIsReady(true);
            onLoad?.(e);
          }}
        >
          <ArtworkWatermark src={protectedSrc} variant="card" />
        </ImageWithSkeleton>
      ) : (
        <div
          className={`w-full ${cssAspectRatio ? 'h-full' : aspectClass} bg-gradient-to-br from-zinc-200 to-zinc-300 dark:from-zinc-800 dark:to-zinc-900 animate-shimmer ${skeletonClassName}`}
          style={aspectStyle}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

export interface PortfolioProps {
  isSecondHalfLoaded?: boolean;
  onExpandRemaining?: () => void;
}

export default function Portfolio({ isSecondHalfLoaded = true, onExpandRemaining }: PortfolioProps = {}) {
  const [projects, setProjects] = useState<Project[]>(() => getStoredProjects());
  const [manifest, setManifest] = useState<ProjectsManifest | null>(() => {
    const initial = getStoredProjects();
    return initial.length > 0 ? buildManifestFromProjects(initial) : null;
  });
  const [activeCategory, setActiveCategory] = useState('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const { t, translateDynamic } = useLanguage();
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [imageFitMode, setImageFitMode] = useState<'cover' | 'contain'>('contain');
  const [dominantPalette, setDominantPalette] = useState<DominantGradientPalette>(
    () => getFallbackDominantPalette()
  );

  // State & gesture refs untuk menggeser galeri karya kanan/kiri secara mulus (60/120fps track)
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const swipeStartXRef = useRef<number | null>(null);
  const swipeStartYRef = useRef<number | null>(null);
  const swipeStartTimeRef = useRef<number>(0);
  const swipeAxisRef = useRef<'x' | 'y' | null>(null);
  const suppressClickAfterSwipeRef = useRef(false);
  const swipeOffsetRef = useRef(0);
  const swipeRafRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const swipeCapturedElRef = useRef<HTMLElement | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const activeViewportWidthRef = useRef<number>(360);
  const quickViewViewportRef = useRef<HTMLDivElement | null>(null);
  const lightboxViewportRef = useRef<HTMLDivElement | null>(null);
  const thumbStripRef = useRef<HTMLDivElement | null>(null);

  const [isFullscreenLightbox, setIsFullscreenLightbox] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSharePopup, setShowSharePopup] = useState(false);
  const [sharingProject, setSharingProject] = useState<Project | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  useHideHeaderWhileOpen(
    Boolean(selectedProject) || isFullscreenLightbox || Boolean(sharingProject),
    'portfolio-overlay'
  );
  const [loading, setLoading] = useState(() => getStoredProjects().length === 0);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  // Mode Layout Kisi Portofolio: 'grid-3' (tampilan 3 karya) atau 'grid-2' (dua gambar kanan & kiri rasio asli)
  const [layoutMode, setLayoutMode] = useState<'grid-3' | 'grid-2'>(() => {
    try {
      const hasVisitorOverride = localStorage.getItem('portfolio_layout_user_override') === '1';
      if (hasVisitorOverride) {
        const saved = localStorage.getItem('portfolio_layout_mode');
        if (saved === 'grid-3' || saved === 'grid-2') return saved;
        if (saved === 'single') return 'grid-2';
      }
      const adminDefault = getStoredSettings().defaultPortfolioLayout;
      if (adminDefault === 'grid-3' || adminDefault === 'grid-2') return adminDefault;
      const saved = localStorage.getItem('portfolio_layout_mode');
      if (saved === 'grid-3' || saved === 'grid-2') return saved;
      if (saved === 'single') return 'grid-2';
    } catch {}
    return 'grid-3';
  });

  const handleSetLayoutMode = (mode: 'grid-3' | 'grid-2') => {
    setLayoutMode(mode);
    try {
      localStorage.setItem('portfolio_layout_mode', mode);
      localStorage.setItem('portfolio_layout_user_override', '1');
    } catch {}
  };

  useEffect(() => {
    let isMounted = true;
    const handleAdminDefaultLayout = (e: Event) => {
      const nextMode = (e as CustomEvent<'grid-3' | 'grid-2'>).detail;
      if (isMounted && (nextMode === 'grid-3' || nextMode === 'grid-2')) {
        setLayoutMode(nextMode);
      }
    };
    window.addEventListener('portfolio_default_layout_updated', handleAdminDefaultLayout);

    const unsubSettings = subscribeSettingsRealtime((settings) => {
      if (!isMounted) return;
      const adminDefault = settings.defaultPortfolioLayout;
      if (adminDefault !== 'grid-3' && adminDefault !== 'grid-2') return;
      let hasVisitorOverride = false;
      try {
        hasVisitorOverride = localStorage.getItem('portfolio_layout_user_override') === '1';
      } catch {}
      if (!hasVisitorOverride) {
        setLayoutMode(adminDefault);
      }
    });

    return () => {
      isMounted = false;
      window.removeEventListener('portfolio_default_layout_updated', handleAdminDefaultLayout);
      unsubSettings();
    };
  }, []);

  // Refs untuk navigasi dan auto-scroll ke paling atas
  const modalRootRef = useRef<HTMLDivElement>(null);
  const modalContentRef = useRef<HTMLDivElement>(null);
  const modalTopRef = useRef<HTMLDivElement>(null);

  // Status auto-hide tombol silang (X) modal: hilang jika tidak disentuh 3 detik, muncul kembali saat disentuh / scroll
  const [isCloseButtonVisible, setIsCloseButtonVisible] = useState(true);
  const closeButtonTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isCloseButtonVisibleRef = useRef(true);
  const lastActivityAtRef = useRef(0);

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

  const getProjectGalleryUrls = (proj?: Project | null): string[] => {
    if (!proj) return [];
    return Array.from(
      new Set(
        [
          proj.image,
          ...(Array.isArray(proj.images) ? proj.images : [])
        ].filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
      )
    );
  };

  const preloadProjectGallery = (proj?: Project | null) => {
    const urls = getProjectGalleryUrls(proj);
    if (urls.length > 0) {
      const conc = getOptimalImageConcurrency(4);
      preloadPortfolioImagesFast(urls.map((u) => resolveProtectedArtworkUrl(u)), conc);
      void prewarmDominantGradients(urls, conc);
    }
  };

  // Status tracking artikel yang sudah dibaca (disimpan di localStorage)
  const [readProjectIds, setReadProjectIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('read_portfolio_ids');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const markAsRead = (id: string | number) => {
    const idStr = String(id);
    setReadProjectIds(prev => {
      if (prev.has(idStr)) return prev;
      const next = new Set(prev);
      next.add(idStr);
      try {
        localStorage.setItem('read_portfolio_ids', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  const lastProjectsSignatureRef = useRef<string>('');

  useEffect(() => {
    let isMounted = true;

    const getProjectsSignature = (items: Project[]) =>
      items
        .map(
          (p) =>
            `${p.id}:${p.updatedAt || ''}:${p.orderIndex ?? ''}:${p.image || ''}:${Array.isArray(p.images) ? p.images.join(',') : ''}:${p.draft ? 1 : 0}`
        )
        .join('|');

    const fastLoadProjectImages = (items: Array<{ image?: string; draft?: boolean }>) => {
      const publicUrls = items
        .filter((p) => !p.draft && typeof p.image === 'string' && p.image.trim().length > 0)
        .map((p) => resolveProtectedArtworkUrl(p.image!));
      if (publicUrls.length > 0) {
        preloadPortfolioImagesFast(publicUrls, getOptimalImageConcurrency(5));
      }
    };

    const applyProjectsIfChanged = (incoming: Project[]) => {
      if (!isMounted) return;
      const sig = getProjectsSignature(incoming);
      if (sig === lastProjectsSignatureRef.current) {
        setLoading(false);
        return;
      }
      lastProjectsSignatureRef.current = sig;
      setProjects(incoming);
      setManifest(buildManifestFromProjects(incoming));
      setLoading(false);
      fastLoadProjectImages(incoming);
    };

    const initialProjects = getStoredProjects();
    if (initialProjects.length > 0) {
      applyProjectsIfChanged(initialProjects);
    }

    const handleUpdate = (e: any) => {
      if (e.detail && isMounted) {
        const sorted = sortProjectsByRecency(cleanProjects(e.detail));
        applyProjectsIfChanged(sorted);
      }
    };
    window.addEventListener('user_projects_updated', handleUpdate);

    const unsubscribe = subscribeProjectsRealtime((sorted) => {
      applyProjectsIfChanged(sorted);
    });

    const unsubscribeErrors = subscribeContentBlobErrors((errs) => {
      if (!isMounted) return;
      setProjectsError(errs.projects);
      if (errs.projects) {
        setLoading(false);
      }
    });

    const timer = setTimeout(() => {
      if (isMounted) setLoading(false);
    }, 1500);

    return () => {
      isMounted = false;
      clearTimeout(timer);
      unsubscribe();
      unsubscribeErrors();
      window.removeEventListener('user_projects_updated', handleUpdate);
    };
  }, []);

  // Siapkan seluruh palet warna dominan karya (gambar utama + galeri) sebelum karya diklik
  useEffect(() => {
    if (projects.length === 0) return;
    const publicProjects = projects.filter((p) => !p.draft);
    const primaryUrls = publicProjects
      .map((p) => p.image)
      .filter((img): img is string => typeof img === 'string' && img.trim().length > 0);
    const galleryUrls = publicProjects.flatMap((p) =>
      Array.isArray(p.images) ? p.images : []
    ).filter((img): img is string => typeof img === 'string' && img.trim().length > 0);

    const allUniqueUrls = Array.from(new Set([...primaryUrls, ...galleryUrls]));
    if (allUniqueUrls.length > 0) {
      void prewarmDominantGradients(allUniqueUrls, getOptimalImageConcurrency(4));
    }
  }, [projects]);

  // Listen to skill filter clicks from About section & keyboard shortcuts for Project modal
  useEffect(() => {
    const handleSkillFilter = (e: Event) => {
      const detail = (e as CustomEvent<{ skill?: string }>).detail;
      if (detail?.skill) {
        setActiveCategory('Semua');
        setSearchQuery(detail.skill);
        onExpandRemaining?.();
      }
    };
    window.addEventListener('portfolio_filter_skill', handleSkillFilter);
    return () => window.removeEventListener('portfolio_filter_skill', handleSkillFilter);
  }, [onExpandRemaining]);

  useEffect(() => {
    if (!selectedProject && !isFullscreenLightbox) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        if (isFullscreenLightbox) {
          setIsFullscreenLightbox(false);
        } else if (selectedProject) {
          handleCloseArticle();
        }
      } else if (selectedProject && e.key === 'ArrowRight') {
        const imgs = [
          selectedProject.image,
          ...(Array.isArray(selectedProject.images) ? selectedProject.images : [])
        ].filter((img): img is string => typeof img === 'string' && img.trim().length > 0);
        const total = Array.from(new Set(imgs)).length;
        if (total > 1) {
          resetSwipeState();
          setActiveImageIndex((prev) => (prev + 1) % total);
        }
      } else if (selectedProject && e.key === 'ArrowLeft') {
        const imgs = [
          selectedProject.image,
          ...(Array.isArray(selectedProject.images) ? selectedProject.images : [])
        ].filter((img): img is string => typeof img === 'string' && img.trim().length > 0);
        const total = Array.from(new Set(imgs)).length;
        if (total > 1) {
          resetSwipeState();
          setActiveImageIndex((prev) => (prev - 1 + total) % total);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedProject, isFullscreenLightbox]);

  // Auto-scroll instan ke paling atas modal & manajemen throttled timer auto-hide tombol silang
  useEffect(() => {
    resetSwipeState();
    if (selectedProject) {
      setActiveImageIndex(0);
      const rafId = requestAnimationFrame(() => {
        if (modalRootRef.current) {
          modalRootRef.current.scrollTop = 0;
        }
        if (modalContentRef.current) {
          modalContentRef.current.scrollTop = 0;
        }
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
  }, [selectedProject?.id]);

  const filteredProjects = projects.filter(p => {
    if (p.draft) return false;
    const matchCategory = activeCategory === 'Semua' || p.category === activeCategory;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return matchCategory;

    const matchSearch = 
      (p.title && p.title.toLowerCase().includes(query)) ||
      (p.description && p.description.toLowerCase().includes(query)) ||
      (p.category && p.category.toLowerCase().includes(query)) ||
      (p.role && p.role.toLowerCase().includes(query));

    return matchCategory && matchSearch;
  });

  const handleShareProject = async (proj: Project, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://alfreelncdesign.vercel.app';
    const shareUrl = `${origin}/project/${encodeURIComponent(String(proj.id))}`;

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setShareToast(`Tautan karya "${proj.title}" berhasil disalin ke clipboard!`);
      setTimeout(() => {
        setCopied(false);
        setShareToast(null);
      }, 3000);
    } catch {
      // Fallback
    }

    setSharingProject(proj);
  };

  const handleCopyLink = () => {
    if (selectedProject) {
      handleShareProject(selectedProject);
    }
  };

  // Deteksi tautan khusus dari URL (?project=ID, ?p=ID, ?id=ID, atau /project/ID) & dukung navigasi back/forward browser
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const extractProjectIdFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = params.get('project') || params.get('p') || params.get('id');
      if (fromQuery) return fromQuery;
      if (window.location.pathname.startsWith('/project/')) {
        const seg = window.location.pathname.slice('/project/'.length).split('/')[0];
        return seg ? decodeURIComponent(seg) : null;
      }
      return null;
    };

    const syncFromUrl = () => {
      const projectId = extractProjectIdFromUrl();
      if (projectId && projects.length > 0) {
        const found = projects.find(p => String(p.id) === String(projectId));
        if (found && (!selectedProject || String(selectedProject.id) !== String(projectId))) {
          handleOpenArticle(found);
        }
      } else if (!projectId && selectedProject) {
        setSelectedProject(null);
        if ((window as any).__updateSocialMeta) {
          (window as any).__updateSocialMeta();
        }
      }
    };

    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [projects, selectedProject]);

  // Buka Quick View modal, perbarui URL & sinkronkan OpenGraph metadata secara dinamis
  const handleOpenArticle = (projectToOpen: Project) => {
    markAsRead(projectToOpen.id);
    preloadProjectGallery(projectToOpen);
    const initialCachedPalette = getCachedDominantGradient(projectToOpen.image);
    setDominantPalette(initialCachedPalette || getFallbackDominantPalette());
    setSelectedProject(projectToOpen);
    setActiveImageIndex(0);
    setImageFitMode('cover');
    setShowSharePopup(false);

    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.pathname = `/project/${encodeURIComponent(String(projectToOpen.id))}`;
        url.searchParams.delete('project');
        url.searchParams.delete('p');
        url.searchParams.delete('id');
        window.history.replaceState({ projectId: projectToOpen.id }, '', url.pathname + url.search + url.hash);
        if ((window as any).__updateSocialMeta) {
          (window as any).__updateSocialMeta({
            title: `${projectToOpen.title} – Alfreelnc Design Portofolio`,
            description: projectToOpen.description || (projectToOpen.category ? `Karya desain grafis ${projectToOpen.category} oleh Alfreelnc Design.` : undefined),
            image: `${window.location.origin}/api/og-image?project=${encodeURIComponent(String(projectToOpen.id))}`,
            url: `${window.location.origin}/project/${encodeURIComponent(String(projectToOpen.id))}`,
            project: projectToOpen
          });
        }
      } catch (e) {}
    }

    requestAnimationFrame(() => {
      if (modalRootRef.current) modalRootRef.current.scrollTop = 0;
      if (modalContentRef.current) modalContentRef.current.scrollTop = 0;
    });
  };

  // Tutup Quick View modal dan kembalikan OpenGraph ke default brand & cover hero
  const handleCloseArticle = () => {
    setSelectedProject(null);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        const hadProjectParam =
          url.searchParams.has('project') ||
          url.searchParams.has('p') ||
          url.searchParams.has('id') ||
          url.pathname.startsWith('/project/');
        if (hadProjectParam) {
          if (url.pathname.startsWith('/project/')) {
            url.pathname = '/';
          }
          url.searchParams.delete('project');
          url.searchParams.delete('p');
          url.searchParams.delete('id');
          const cleanSearch = url.search ? url.search : '';
          window.history.replaceState({}, '', url.pathname + cleanSearch + url.hash);
        }
        if ((window as any).__updateSocialMeta) {
          (window as any).__updateSocialMeta({
            image: `${window.location.origin}/api/og-image?type=hero&v=website_thumb_v2`,
          });
        }
      } catch (e) {}
    }
  };

  // Semua karya lainnya (seluruh karya yang tidak termasuk karya yang sedang dibuka)
  const otherProjects = useMemo(() => {
    return projects.filter(
      p => !p.draft && String(p.id) !== String(selectedProject?.id)
    );
  }, [projects, selectedProject?.id]);

  // Tampilkan semua karya lainnya (selain karya yang sedang dibuka) tanpa pemotongan
  const displayedOtherProjects = otherProjects;

  // Helper untuk mendapatkan semua gambar dalam proyek (gambar utama + galeri)
  const projectGalleryImages: string[] = selectedProject ? [
    selectedProject.image,
    ...(Array.isArray(selectedProject.images) ? selectedProject.images : [])
  ].filter((img): img is string => typeof img === 'string' && img.trim().length > 0) : [];

  // Hilangkan duplikasi jika ada
  const uniqueGalleryImages = Array.from(new Set(projectGalleryImages));
  const activeImage = uniqueGalleryImages[activeImageIndex] || selectedProject?.image || '';
  const protectedActiveImage = resolveProtectedArtworkUrl(activeImage);

  const resetSwipeState = () => {
    if (swipeRafRef.current !== null) {
      cancelAnimationFrame(swipeRafRef.current);
      swipeRafRef.current = null;
    }
    if (swipeCapturedElRef.current && activePointerIdRef.current !== null) {
      try {
        if (swipeCapturedElRef.current.hasPointerCapture(activePointerIdRef.current)) {
          swipeCapturedElRef.current.releasePointerCapture(activePointerIdRef.current);
        }
      } catch {}
    }
    swipeCapturedElRef.current = null;
    activePointerIdRef.current = null;
    touchStartPosRef.current = null;
    swipeStartXRef.current = null;
    swipeStartYRef.current = null;
    swipeAxisRef.current = null;
    swipeOffsetRef.current = 0;
    setSwipeOffsetX(0);
    setIsSwiping(false);
  };

  const goToPrevGalleryImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (uniqueGalleryImages.length <= 1) return;
    resetSwipeState();
    setActiveImageIndex((prev) => (prev > 0 ? prev - 1 : uniqueGalleryImages.length - 1));
  };

  const goToNextGalleryImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (uniqueGalleryImages.length <= 1) return;
    resetSwipeState();
    setActiveImageIndex((prev) => (prev < uniqueGalleryImages.length - 1 ? prev + 1 : 0));
  };

  const beginSwipe = (
    clientX: number,
    clientY: number,
    viewportEl?: HTMLDivElement | null,
    pointerId?: number
  ) => {
    if (uniqueGalleryImages.length <= 1) return;
    if (swipeRafRef.current !== null) {
      cancelAnimationFrame(swipeRafRef.current);
      swipeRafRef.current = null;
    }
    swipeStartXRef.current = clientX;
    swipeStartYRef.current = clientY;
    swipeStartTimeRef.current = performance.now();
    activeViewportWidthRef.current = viewportEl?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 360) || 360;
    activePointerIdRef.current = pointerId ?? null;
    swipeCapturedElRef.current = null;
    swipeAxisRef.current = null;
    swipeOffsetRef.current = 0;
    setSwipeOffsetX(0);
  };

  const moveSwipe = (
    clientX: number,
    clientY: number,
    viewportEl?: HTMLDivElement | null,
    pointerId?: number
  ) => {
    if (
      uniqueGalleryImages.length <= 1 ||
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
      if (viewportEl && pointerId !== undefined && swipeCapturedElRef.current !== viewportEl) {
        try {
          viewportEl.setPointerCapture(pointerId);
          swipeCapturedElRef.current = viewportEl;
        } catch {}
      }
      const atStart = activeImageIndex === 0 && dx > 0;
      const atEnd = activeImageIndex === uniqueGalleryImages.length - 1 && dx < 0;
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
    const velocity = offset / elapsed; // px per ms
    const viewportW = activeViewportWidthRef.current || 360;
    const distanceThreshold = Math.min(64, viewportW * 0.16);
    const velocityThreshold = 0.28;

    if (axis === 'x' && Math.abs(offset) >= 8) {
      suppressClickAfterSwipeRef.current = true;
      setTimeout(() => {
        suppressClickAfterSwipeRef.current = false;
      }, 260);
    }

    if (axis === 'x' && uniqueGalleryImages.length > 1) {
      const shouldNext =
        (offset <= -distanceThreshold || (velocity <= -velocityThreshold && offset < -12)) &&
        activeImageIndex < uniqueGalleryImages.length - 1;
      const shouldPrev =
        (offset >= distanceThreshold || (velocity >= velocityThreshold && offset > 12)) &&
        activeImageIndex > 0;

      if (shouldNext) {
        setActiveImageIndex((prev) => Math.min(prev + 1, uniqueGalleryImages.length - 1));
      } else if (shouldPrev) {
        setActiveImageIndex((prev) => Math.max(prev - 1, 0));
      }
    }

    resetSwipeState();
  };

  // Kunci scroll/drag sentuhan horizontal pada viewport galeri agar modal/bingkai/induk tidak ikut bergeser saat swipe
  useEffect(() => {
    if (uniqueGalleryImages.length <= 1) return;
    const targets = [quickViewViewportRef.current, lightboxViewportRef.current].filter(
      (el): el is HTMLDivElement => Boolean(el)
    );
    if (targets.length === 0) return;

    const handleNativeTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length === 1) {
        touchStartPosRef.current = {
          x: ev.touches[0].clientX,
          y: ev.touches[0].clientY,
        };
      }
    };

    const handleNativeTouchMove = (ev: TouchEvent) => {
      if (swipeAxisRef.current === 'y') return;

      if (swipeAxisRef.current === null && ev.touches.length === 1 && touchStartPosRef.current) {
        const dx = ev.touches[0].clientX - touchStartPosRef.current.x;
        const dy = ev.touches[0].clientY - touchStartPosRef.current.y;
        if (Math.abs(dx) >= 4 && Math.abs(dx) >= Math.abs(dy) * 0.9) {
          swipeAxisRef.current = 'x';
          setIsSwiping(true);
        } else if (Math.abs(dy) >= 6 && Math.abs(dy) > Math.abs(dx)) {
          swipeAxisRef.current = 'y';
          return;
        }
      }

      if (swipeAxisRef.current === 'x') {
        if (ev.cancelable) ev.preventDefault();
        ev.stopPropagation();
      }
    };

    targets.forEach((el) => {
      el.addEventListener('touchstart', handleNativeTouchStart, { passive: true });
      el.addEventListener('touchmove', handleNativeTouchMove, { passive: false });
    });
    return () => {
      targets.forEach((el) => {
        el.removeEventListener('touchstart', handleNativeTouchStart);
        el.removeEventListener('touchmove', handleNativeTouchMove);
      });
    };
  }, [selectedProject?.id, isFullscreenLightbox, uniqueGalleryImages.length]);

  useEffect(() => {
    const container = thumbStripRef.current;
    if (!container || uniqueGalleryImages.length <= 1) return;
    const activeThumb = container.children[activeImageIndex] as HTMLElement | undefined;
    if (activeThumb) {
      // Scroll hanya container thumbnail secara horizontal tanpa memengaruhi posisi scroll modal/bingkai induk
      const targetLeft =
        activeThumb.offsetLeft - container.clientWidth / 2 + activeThumb.clientWidth / 2;
      container.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: 'smooth',
      });
    }
  }, [activeImageIndex, uniqueGalleryImages.length]);

  // Ambil palet warna dominan secara sinkron (0ms delay) jika sudah disiapkan
  const effectiveDominantPalette = useMemo(() => {
    if (!activeImage) return getFallbackDominantPalette();
    return getCachedDominantGradient(activeImage) || dominantPalette;
  }, [activeImage, dominantPalette]);

  useEffect(() => {
    if (!activeImage) return;
    if (uniqueGalleryImages.length > 1) {
      const nextIdx = (activeImageIndex + 1) % uniqueGalleryImages.length;
      const prevIdx = (activeImageIndex - 1 + uniqueGalleryImages.length) % uniqueGalleryImages.length;
      const adjacentUrls = [uniqueGalleryImages[nextIdx], uniqueGalleryImages[prevIdx]];
      preloadPortfolioImagesFast(adjacentUrls.map((u) => resolveProtectedArtworkUrl(u)), 2);
      void prewarmDominantGradients(adjacentUrls, 2);
    }

    const lower = activeImage.toLowerCase();
    if (lower.includes('.pdf') || lower.includes('.ai') || lower.includes('.eps')) {
      setDominantPalette(getFallbackDominantPalette());
      return;
    }

    const cached = getCachedDominantGradient(activeImage);
    if (cached) {
      setDominantPalette(cached);
      return;
    }

    let cancelled = false;
    const unsub = subscribeDominantGradient(activeImage, (palette) => {
      if (!cancelled) {
        setDominantPalette(palette);
      }
    });

    extractDominantGradient(activeImage).then((palette) => {
      if (!cancelled) {
        setDominantPalette(palette);
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeImage, activeImageIndex, uniqueGalleryImages.length]);

  return (
    <motion.section 
      id="portfolio" 
      initial="hidden"
      animate="visible"
      whileInView="visible"
      viewport={{ once: true, amount: 0 }}
      variants={sectionStaggerContainer}
      className="py-6 md:py-8 scroll-mt-24 md:scroll-mt-32 relative overflow-hidden bg-transparent"
    >
      <div className="w-full px-6 sm:px-8 md:px-10 lg:px-12 xl:px-16 2xl:px-20 max-w-[1800px] 2xl:max-w-[1920px] mx-auto relative z-10">
        <div className="mb-6 md:mb-8">
          <motion.div variants={sectionHeaderItem} className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4 md:mb-6">
            <div>
              <h2 className="text-3xl sm:text-4xl md:text-5xl font-semibold tracking-tight text-black dark:text-white">
                {t('portfolio.title')}
              </h2>
            </div>

            {/* Fitur Pencarian Proyek (Search Bar) */}
            <div className="flex items-center gap-2 w-full lg:w-auto">
              <div className="w-full lg:w-72 xl:w-80 relative">
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 absolute left-3.5 text-zinc-400 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('portfolio.search')}
                    className="w-full min-h-[42px] pl-10 pr-9 py-2 text-xs md:text-sm rounded-xl bg-zinc-50 dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800 text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 p-1 text-zinc-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
                      title="Hapus"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
          
          {/* Filter Kategori */}
          <motion.div variants={sectionContentItem} className="flex flex-nowrap overflow-x-auto pb-2.5 pt-1 gap-2 scroll-smooth -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {['Semua', ...Array.from(new Set(projects.map(p => p.category)))].filter(Boolean).map((cat) => {
              const isCatActive = activeCategory === cat;
              const btnClass = isCatActive
                ? 'bg-zinc-950 text-white dark:bg-white dark:text-black border-transparent'
                : 'bg-zinc-50/90 text-zinc-700 border-zinc-200/70 hover:border-zinc-400 hover:text-black dark:bg-[#121214] dark:border-zinc-800 dark:hover:border-zinc-600 dark:text-zinc-300 dark:hover:text-white';
              return (
                <button 
                  key={cat} 
                  type="button"
                  onClick={() => setActiveCategory(cat)} 
                  className={`min-h-[38px] px-3.5 py-1.5 md:px-4 md:py-2 rounded-xl text-xs font-semibold transition-all border shrink-0 whitespace-nowrap active:scale-95 cursor-pointer ${btnClass}`}
                >
                  {cat === 'Semua' ? t('portfolio.all') : translateDynamic(cat)}
                </button>
              );
            })}
          </motion.div>

          {/* Bar Kontrol Pilihan Kisi Layout Karya */}
          <div className="flex items-center justify-end pt-2.5 pb-2">
            {/* Pilihan Kisi di Sebelah Kanan */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-100/90 dark:bg-[#141414] border border-zinc-200/80 dark:border-zinc-800 shadow-2xs">
              {/* Tombol 1: Tampilan Kisi 3 Kolom */}
              <button
                type="button"
                onClick={() => handleSetLayoutMode('grid-3')}
                title="Tampilan Kisi 3 Kolom"
                aria-label="Tampilan Kisi 3 Kolom"
                className={`p-1.5 sm:p-2 rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                  layoutMode === 'grid-3'
                    ? 'bg-white dark:bg-zinc-800 text-black dark:text-white shadow-xs'
                    : 'text-zinc-400 dark:text-zinc-500 hover:text-black dark:hover:text-white'
                }`}
              >
                {/* Logo kisi 3 kolom menyebar rapi */}
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                  <rect x="2" y="3" width="4.5" height="14" rx="1.2" />
                  <rect x="7.75" y="3" width="4.5" height="14" rx="1.2" />
                  <rect x="13.5" y="3" width="4.5" height="14" rx="1.2" />
                </svg>
              </button>

              {/* Tombol 2: Tampilan 2 Kolom Kiri dan Kanan (Rasio Asli Gambar) */}
              <button
                type="button"
                onClick={() => handleSetLayoutMode('grid-2')}
                title="Tampilan 2 Kolom Kiri dan Kanan (Rasio Asli Gambar)"
                aria-label="Tampilan 2 Kolom Kiri dan Kanan (Rasio Asli Gambar)"
                className={`p-1.5 sm:p-2 rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                  layoutMode === 'grid-2'
                    ? 'bg-white dark:bg-zinc-800 text-black dark:text-white shadow-xs'
                    : 'text-zinc-400 dark:text-zinc-500 hover:text-black dark:hover:text-white'
                }`}
              >
                {/* Logo kisi 2 kolom di kanan dan kiri */}
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                  <rect x="2.5" y="3" width="6.8" height="14" rx="1.5" />
                  <rect x="10.7" y="3" width="6.8" height="14" rx="1.5" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {projectsError && (
          <div className="mb-6 p-4 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-300 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
              <span>{projectsError}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchProjectsFromBlob().catch(() => {})}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors shrink-0 w-fit cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
            </button>
          </div>
        )}

        {loading && filteredProjects.length === 0 ? (
          <div className={
            layoutMode === 'grid-2'
              ? 'columns-2 md:columns-2 gap-3 sm:gap-4 md:gap-6 lg:gap-8 [column-fill:_balance]'
              : 'columns-1 sm:columns-2 lg:columns-3 gap-6 md:gap-7 lg:gap-8 [column-fill:_balance]'
          }>
            {(() => {
              const publicManifestItems = (manifest?.items || []).filter((item) => !item.draft);
              const skeletonEntries: Array<{ id: string; width?: number; height?: number; aspectRatio?: string }> =
                publicManifestItems.length > 0
                  ? publicManifestItems.map((item, idx) => ({
                      id: item.id || `m-${idx}`,
                      width: item.imageWidth,
                      height: item.imageHeight,
                      aspectRatio: item.aspectRatio,
                    }))
                  : Array.from({ length: manifest?.publicCount && manifest.publicCount > 0 ? manifest.publicCount : 6 }, (_, idx) => ({
                      id: `fallback-${idx}`,
                    }));

              return skeletonEntries.map((entry, idx) => {
                const parsed = parseAspectRatioString(entry.aspectRatio);
                const w = entry.width && entry.width > 0 ? entry.width : parsed?.width;
                const h = entry.height && entry.height > 0 ? entry.height : parsed?.height;
                const ratioStyle: React.CSSProperties =
                  w && h && w > 0 && h > 0
                    ? { aspectRatio: `${w} / ${h}` }
                    : {};
                const fallbackRatioClass =
                  w && h ? '' : idx % 2 === 0 ? 'aspect-[16/10] min-h-[140px] sm:min-h-[220px]' : 'aspect-[4/5] min-h-[180px] sm:min-h-[300px]';

                return (
                  <div
                    key={entry.id}
                    style={ratioStyle}
                    className={`w-full break-inside-avoid rounded-xl sm:rounded-2xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 animate-shimmer ${
                      layoutMode === 'grid-2' ? 'mb-3 sm:mb-4 md:mb-6' : 'mb-6 md:mb-7 lg:mb-8'
                    } ${fallbackRatioClass}`}
                    aria-hidden="true"
                  />
                );
              });
            })()}
          </div>
        ) : (
          <motion.div 
            key={activeCategory + '_' + (searchQuery ? searchQuery : 'all') + '_' + layoutMode}
            variants={gridContainerVariants}
            initial="hidden"
            animate="visible"
            className={
              layoutMode === 'grid-2'
                ? 'columns-2 md:columns-2 gap-3 sm:gap-4 md:gap-6 lg:gap-8 [column-fill:_balance]'
                : 'columns-1 sm:columns-2 lg:columns-3 gap-6 md:gap-7 lg:gap-8 [column-fill:_balance]'
            }
          >
            {/* Tampilkan karya terfilter dengan dukungan lazy batching jika mode 50% aktif */}
            {(() => {
              const is50Limited = !isSecondHalfLoaded;
              const displayLimit = is50Limited ? Math.max(1, Math.ceil(filteredProjects.length / 2)) : filteredProjects.length;
              const visibleProjects = is50Limited ? filteredProjects.slice(0, displayLimit) : filteredProjects;

              return (
                <>
                  {visibleProjects.map((project, index) => {
                    const cinematicCardClass = 'bg-zinc-100 dark:bg-[#111111] border-transparent dark:border-zinc-800/50 shadow-md group-hover:shadow-xl';
                    const totalCardImages = getProjectGalleryUrls(project).length;

                    return (
                      <motion.div 
                        variants={cardItemVariants}
                        key={project.id ? `project-${project.id}` : `project-idx-${index}`} 
                        className={`cv-auto group relative w-full ${layoutMode === 'grid-2' ? 'break-inside-avoid mb-3 sm:mb-4 md:mb-6' : 'break-inside-avoid mb-6 md:mb-7 lg:mb-8'} rounded-xl sm:rounded-2xl overflow-hidden cursor-pointer border hover:shadow-xl transition-shadow duration-200 ${cinematicCardClass}`} 
                        onMouseEnter={() => preloadProjectGallery(project)}
                        onTouchStart={() => preloadProjectGallery(project)}
                        onClick={() => handleOpenArticle(project)}
                      >
                        {totalCardImages > 1 && (
                          <div
                            aria-label={`Gambar 1 dari ${totalCardImages}`}
                            className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-sm border border-white/20 text-white text-[10px] sm:text-[11px] font-semibold tabular-nums shadow-sm pointer-events-none select-none"
                          >
                            <Layers className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                            <span>1 / {totalCardImages}</span>
                          </div>
                        )}
                        {project.image ? (
                          <PortfolioLazyImage 
                            src={project.image} 
                            alt={project.title} 
                            priority={index < 2}
                            index={index}
                            width={project.imageWidth}
                            height={project.imageHeight}
                            aspectRatio={project.aspectRatio}
                            className="w-full h-auto transition-transform duration-200 ease-out group-hover:scale-[1.02] block" 
                            skeletonClassName="rounded-xl sm:rounded-2xl"
                            aspectClass={layoutMode === 'grid-2' ? "min-h-[140px] sm:min-h-[260px]" : "min-h-[200px] sm:min-h-[260px]"}
                            containerClassName="relative w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900 rounded-xl sm:rounded-2xl"
                          />
                        ) : (
                          <PortfolioLazyImage 
                            src={FALLBACK_IMAGE} 
                            alt={project.title} 
                            priority={index < 2}
                            index={index}
                            width={800}
                            height={600}
                            className="w-full h-auto transition-transform duration-200 ease-out group-hover:scale-[1.02] block" 
                            skeletonClassName="rounded-xl sm:rounded-2xl"
                            aspectClass={layoutMode === 'grid-2' ? "min-h-[140px] sm:min-h-[260px]" : "min-h-[200px] sm:min-h-[260px]"}
                            containerClassName="relative w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900 rounded-xl sm:rounded-2xl"
                          />
                        )}
                      </motion.div>
                    );
                  })}

                  {is50Limited && filteredProjects.length > displayLimit && (
                    <div className="col-span-full w-full flex flex-col items-center justify-center pt-8 pb-3 text-center">
                      <button
                        type="button"
                        onClick={() => onExpandRemaining?.()}
                        className="group min-h-[44px] inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-800 transition-all active:scale-95 cursor-pointer"
                      >
                        <span>Tampilkan Sisa Karya ({filteredProjects.length - displayLimit} karya lagi)</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
            
            {filteredProjects.length === 0 && (
              searchQuery ? (
                <div className="col-span-full py-20 text-center">
                  <p className="text-black dark:text-zinc-400 text-xs md:text-sm font-medium">
                    Tidak ada karya yang sesuai dengan "{searchQuery}".
                  </p>
                  <button
                    onClick={() => setSearchQuery('')}
                    className="mt-3 px-4 py-1.5 rounded-full text-xs font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-90 transition-all cursor-pointer"
                  >
                    Reset Pencarian
                  </button>
                </div>
              ) : loading ? (
                <div className="col-span-full w-full">
                  {(() => {
                    const publicManifestItems = (manifest?.items || []).filter((item) => !item.draft);
                    const skeletonEntries: Array<{ id: string; width?: number; height?: number; aspectRatio?: string }> =
                      publicManifestItems.length > 0
                        ? publicManifestItems.map((item, idx) => ({
                            id: item.id || `m2-${idx}`,
                            width: item.imageWidth,
                            height: item.imageHeight,
                            aspectRatio: item.aspectRatio,
                          }))
                        : Array.from({ length: manifest?.publicCount && manifest.publicCount > 0 ? manifest.publicCount : 6 }, (_, idx) => ({
                            id: `fallback2-${idx}`,
                          }));

                    return skeletonEntries.map((entry, idx) => {
                      const parsed = parseAspectRatioString(entry.aspectRatio);
                      const w = entry.width && entry.width > 0 ? entry.width : parsed?.width;
                      const h = entry.height && entry.height > 0 ? entry.height : parsed?.height;
                      const ratioStyle: React.CSSProperties =
                        w && h && w > 0 && h > 0
                          ? { aspectRatio: `${w} / ${h}` }
                          : {};
                      const fallbackRatioClass =
                        w && h ? '' : idx % 2 === 0 ? 'aspect-[16/10] min-h-[140px] sm:min-h-[220px]' : 'aspect-[4/5] min-h-[180px] sm:min-h-[300px]';

                      return (
                        <div
                          key={entry.id}
                          style={ratioStyle}
                          className={`w-full break-inside-avoid rounded-xl sm:rounded-2xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 animate-shimmer ${
                            layoutMode === 'grid-2' ? 'mb-3 sm:mb-4 md:mb-6' : 'mb-6 md:mb-7 lg:mb-8'
                          } ${fallbackRatioClass}`}
                          aria-hidden="true"
                        />
                      );
                    });
                  })()}
                </div>
              ) : (
                <div className="col-span-full py-16 text-center bg-zinc-50 dark:bg-[#111111] rounded-2xl border border-zinc-200/50 dark:border-zinc-800/50">
                  <p className="text-black dark:text-zinc-400 text-xs md:text-sm font-medium">
                    {projectsError ? 'Data karya gagal dimuat dari Vercel Blob.' : 'Belum ada karya yang ditampilkan.'}
                  </p>
                </div>
              )
            )}
          </motion.div>
        )}
      </div>

      {/* Quick View Project Modal */}
      <AnimatePresence>
        {selectedProject && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-[120] flex items-center justify-center p-0 md:p-3 lg:p-5 xl:p-6 bg-black/88 dark:bg-black/92 overflow-hidden"
            onClick={handleCloseArticle}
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
                  onClick={handleCloseArticle} 
                  aria-label="Tutup Quick View"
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
              id="portfolio-modal-root" 
              className="w-full h-[100dvh] md:w-[98vw] lg:w-[98vw] xl:w-[98vw] 2xl:w-[98vw] md:max-w-none md:h-[94vh] md:max-h-[96vh] overflow-y-auto overflow-x-clip overscroll-contain overscroll-x-none md:overflow-hidden rounded-none md:rounded-3xl flex flex-col md:flex-row shadow-2xl relative bg-white dark:bg-[#0A0A0A] border-0 md:border md:border-zinc-200/60 dark:md:border-zinc-800/60"
              onClick={e => { e.stopPropagation(); resetCloseButtonTimer(); }}
              onTouchStart={() => resetCloseButtonTimer()}
              onScroll={() => resetCloseButtonTimer()}
            >
              {/* Target Scroll Paling Atas */}
              <div ref={modalTopRef} id="portfolio-modal-top" className="w-full h-0 opacity-0 pointer-events-none absolute top-0 left-0" />

              {/* AREA GAMBAR & GALERI:
                  - Latar belakang & bingkai menggunakan warna gradasi dominan gambar karya dengan efek buram 20%
                  - Carousel galeri jika memiliki lebih dari 1 gambar
              */}
              <div
                className="w-full md:w-[64%] lg:w-[66%] xl:w-[68%] relative flex flex-col items-center justify-between h-auto md:h-full min-w-0 shrink-0 p-0 overflow-hidden select-none"
                style={{ background: effectiveDominantPalette.backgroundGradient, overflowX: 'clip', overflowY: 'hidden' }}
              >
                {/* Efek buram 20% & pendar warna gradasi sesuai warna dominan karya (1 layer GPU-composited agar ringan di device spek rendah) */}
                {activeImage &&
                  !activeImage.includes('.pdf') &&
                  !activeImage.includes('.ai') &&
                  !activeImage.includes('.eps') && (
                    <img
                      src={protectedActiveImage}
                      alt=""
                      aria-hidden="true"
                      decoding="async"
                      className="absolute inset-0 w-full h-full object-cover scale-110 opacity-35 blur-[20px] transform-gpu pointer-events-none select-none z-0 transition-opacity duration-300"
                    />
                  )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none z-0 transition-opacity duration-300"
                  style={{
                    background: `radial-gradient(circle at 22% 24%, ${effectiveDominantPalette.glowPrimary} 0%, transparent 62%), radial-gradient(circle at 78% 76%, ${effectiveDominantPalette.glowSecondary} 0%, transparent 62%), ${effectiveDominantPalette.backgroundGradient}`,
                    opacity: 0.78,
                  }}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none z-0 bg-black/15"
                />

                <div
                  className="w-full h-auto md:h-full md:flex-1 min-w-0 min-h-0 flex items-center justify-center relative z-10 overflow-hidden bg-transparent p-0 md:p-3 lg:p-4"
                  style={{ overflowX: 'clip', overflowY: 'hidden' }}
                >
                  {activeImage ? (
                    <div
                      className={`group/gallery relative isolate min-w-0 min-h-0 overflow-hidden ${
                        uniqueGalleryImages.length > 1
                          ? 'w-full h-[60dvh] sm:h-[66dvh] md:h-full rounded-none md:rounded-3xl border-0 md:border md:border-white/20 shadow-none md:shadow-2xl bg-black/15'
                          : 'w-full h-full flex items-center justify-center'
                      }`}
                      style={uniqueGalleryImages.length > 1 ? { overflowX: 'clip', overflowY: 'hidden' } : undefined}
                    >
                      {uniqueGalleryImages.length > 1 ? (
                        /* VIEWPORT KHUSUS TERISOLASI (absolute inset-0): Terpisah total dari bingkai utama agar hanya track gambar yang bergeser */
                        <div
                          ref={quickViewViewportRef}
                          className="absolute inset-0 w-full h-full min-w-0 min-h-0 overflow-hidden touch-pan-y select-none cursor-grab active:cursor-grabbing"
                          style={{ overflowX: 'clip', overflowY: 'hidden' }}
                          onScroll={(e) => {
                            if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
                            if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
                          }}
                          onDragStart={(e) => e.preventDefault()}
                          onPointerDown={(e) => {
                            if (e.pointerType === 'mouse' && e.button !== 0) return;
                            if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                            if (e.pointerType === 'mouse') {
                              e.preventDefault();
                            }
                            e.stopPropagation();
                            resetCloseButtonTimer();
                            beginSwipe(e.clientX, e.clientY, e.currentTarget, e.pointerId);
                          }}
                          onPointerMove={(e) => {
                            if (activePointerIdRef.current !== e.pointerId || swipeStartXRef.current === null) return;
                            e.stopPropagation();
                            moveSwipe(e.clientX, e.clientY, e.currentTarget, e.pointerId);
                          }}
                          onPointerUp={(e) => {
                            if (activePointerIdRef.current !== e.pointerId) return;
                            e.stopPropagation();
                            endSwipe();
                          }}
                          onPointerCancel={(e) => {
                            if (activePointerIdRef.current !== e.pointerId) return;
                            e.stopPropagation();
                            endSwipe();
                          }}
                          onLostPointerCapture={(e) => {
                            if (activePointerIdRef.current !== e.pointerId) return;
                            endSwipe();
                          }}
                        >
                          <div
                            className="flex flex-nowrap items-center w-full h-full min-w-0 will-change-transform"
                            style={{
                              transform: `translateX(calc(${-activeImageIndex * 100}% + ${swipeOffsetX}px))`,
                              transition: isSwiping ? 'none' : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                          >
                            {uniqueGalleryImages.map((slideImg, slideIdx) => {
                              const isDoc =
                                slideImg.includes('.pdf') ||
                                slideImg.includes('.ai') ||
                                slideImg.includes('.eps');
                              const protectedSlideSrc = resolveProtectedArtworkUrl(slideImg);
                              const isNearActive = Math.abs(slideIdx - activeImageIndex) <= 1;

                              return (
                                <div
                                  key={`${slideImg}-${slideIdx}`}
                                  className="w-full h-full min-w-0 min-h-0 shrink-0 flex items-center justify-center p-2 sm:p-4 md:p-5 overflow-hidden"
                                  style={{ overflowX: 'clip', overflowY: 'hidden' }}
                                >
                                  {isDoc ? (
                                    <div className="text-center p-8 bg-black/45 backdrop-blur-md rounded-2xl border border-white/20 shadow-xl my-auto max-w-sm">
                                      <p className="text-xs md:text-sm font-semibold mb-4 text-white">
                                        File ini adalah Dokumen / Vektor ({slideImg.split('.').pop()?.toUpperCase()})
                                      </p>
                                      {isAdminModeActive() ? (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            downloadMediaInAdmin(slideImg, selectedProject?.title || 'karya-dokumen').catch(() => {});
                                          }}
                                          className="px-6 py-3 text-xs font-semibold inline-flex items-center justify-center gap-2 rounded-full hover:opacity-90 active:scale-95 shadow-md bg-white text-black transition-all cursor-pointer"
                                        >
                                          <Download size={14} /> Unduh File Karya (Admin)
                                        </button>
                                      ) : (
                                        <div className="px-5 py-2.5 text-[11px] font-medium inline-flex items-center justify-center gap-2 rounded-full bg-white/10 text-white/90 border border-white/20 select-none">
                                          <Lock size={13} className="shrink-0" />
                                          <span>Dokumen karya terproteksi (khusus Mode Admin)</span>
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div
                                      data-protected-media="true"
                                      onClick={() => {
                                        if (suppressClickAfterSwipeRef.current) return;
                                        setIsFullscreenLightbox(true);
                                      }}
                                      title="Geser kanan/kiri untuk ganti gambar, atau klik untuk layar penuh"
                                      className="relative w-full h-full min-w-0 min-h-0 flex items-center justify-center cursor-zoom-in"
                                    >
                                      <img
                                        src={protectedSlideSrc}
                                        alt={`${selectedProject.title} - Slide ${slideIdx + 1}`}
                                        width={slideIdx === 0 ? selectedProject.imageWidth || undefined : undefined}
                                        height={slideIdx === 0 ? selectedProject.imageHeight || undefined : undefined}
                                        loading={isNearActive ? 'eager' : 'lazy'}
                                        fetchPriority={slideIdx === activeImageIndex ? 'high' : 'auto'}
                                        decoding="async"
                                        referrerPolicy="strict-origin-when-cross-origin"
                                        draggable={false}
                                        onLoad={(e) => {
                                          const el = e.currentTarget;
                                          if (el.naturalWidth && el.naturalHeight) {
                                            markImageLoaded(protectedSlideSrc, el.naturalWidth, el.naturalHeight);
                                          }
                                          if (slideIdx === activeImageIndex && !getCachedDominantGradient(slideImg)) {
                                            const directPalette = extractDominantGradientFromElement(el, slideImg);
                                            if (directPalette) {
                                              setDominantPalette(directPalette);
                                            }
                                          }
                                        }}
                                        onError={handleImageError}
                                        className="w-auto h-auto max-w-full max-h-full object-contain block rounded-lg md:rounded-2xl relative z-10 bg-transparent select-none"
                                      />
                                      <ArtworkWatermark src={protectedSlideSrc} variant="detail" />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        /* KARYA TUNGGAL (1 Gambar) — Bingkai tetap konsisten */
                        <div className="w-full h-full flex items-center justify-center p-0 md:p-2 overflow-hidden">
                          {activeImage.includes('.pdf') ||
                          activeImage.includes('.ai') ||
                          activeImage.includes('.eps') ? (
                            <div className="text-center p-8 bg-black/45 backdrop-blur-md rounded-2xl border border-white/20 shadow-xl my-auto max-w-sm">
                              <p className="text-xs md:text-sm font-semibold mb-4 text-white">
                                File ini adalah Dokumen / Vektor ({activeImage.split('.').pop()?.toUpperCase()})
                              </p>
                              {isAdminModeActive() ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    downloadMediaInAdmin(activeImage, selectedProject?.title || 'karya-dokumen').catch(() => {});
                                  }}
                                  className="px-6 py-3 text-xs font-semibold inline-flex items-center justify-center gap-2 rounded-full hover:opacity-90 active:scale-95 shadow-md bg-white text-black transition-all cursor-pointer"
                                >
                                  <Download size={14} /> Unduh File Karya (Admin)
                                </button>
                              ) : (
                                <div className="px-5 py-2.5 text-[11px] font-medium inline-flex items-center justify-center gap-2 rounded-full bg-white/10 text-white/90 border border-white/20 select-none">
                                  <Lock size={13} className="shrink-0" />
                                  <span>Dokumen karya terproteksi (khusus Mode Admin)</span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div
                              data-protected-media="true"
                              onClick={() => setIsFullscreenLightbox(true)}
                              title="Klik untuk melihat layar penuh"
                              className="relative inline-flex items-center justify-center bg-transparent rounded-none md:rounded-3xl p-0 border-0 md:border md:border-white/20 shadow-none md:shadow-2xl max-w-full max-h-full overflow-hidden cursor-zoom-in"
                            >
                              <img
                                src={protectedActiveImage}
                                alt={selectedProject.title}
                                width={selectedProject.imageWidth || undefined}
                                height={selectedProject.imageHeight || undefined}
                                loading="eager"
                                fetchPriority="high"
                                decoding="async"
                                referrerPolicy="strict-origin-when-cross-origin"
                                draggable={false}
                                onLoad={(e) => {
                                  const el = e.currentTarget;
                                  if (el.naturalWidth && el.naturalHeight) {
                                    markImageLoaded(protectedActiveImage, el.naturalWidth, el.naturalHeight);
                                  }
                                  if (!getCachedDominantGradient(activeImage)) {
                                    const directPalette = extractDominantGradientFromElement(el, activeImage);
                                    if (directPalette) {
                                      setDominantPalette(directPalette);
                                    }
                                  }
                                }}
                                onError={handleImageError}
                                className="w-full md:w-auto h-auto max-w-full max-h-[75dvh] md:max-h-[82vh] object-contain block mx-auto rounded-none md:rounded-2xl relative z-10 bg-transparent select-none"
                              />
                              <ArtworkWatermark src={protectedActiveImage} variant="detail" />
                            </div>
                          )}
                        </div>
                      )}

                      {/* Tombol Navigasi Panah Kiri & Kanan untuk galeri multi-gambar (Statis di dalam bingkai) */}
                      {uniqueGalleryImages.length > 1 && (
                        <>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                            onClick={goToPrevGalleryImage}
                            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/55 hover:bg-black/85 text-white border border-white/20 backdrop-blur-md shadow-lg transition-all duration-150 opacity-80 group-hover/gallery:opacity-100 hover:scale-105 active:scale-90 cursor-pointer items-center justify-center"
                            aria-label="Gambar Sebelumnya"
                            title="Gambar Sebelumnya (Panah Kiri)"
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                            onClick={goToNextGalleryImage}
                            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/55 hover:bg-black/85 text-white border border-white/20 backdrop-blur-md shadow-lg transition-all duration-150 opacity-80 group-hover/gallery:opacity-100 hover:scale-105 active:scale-90 cursor-pointer items-center justify-center"
                            aria-label="Gambar Berikutnya"
                            title="Gambar Berikutnya (Panah Kanan)"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                        </>
                      )}

                      {/* Tombol Perbesar Layar Penuh */}
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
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
                        <span className="text-[10px] font-semibold hidden sm:inline">Layar Penuh</span>
                      </button>

                      {/* Indikator Posisi & Jumlah Gambar di Pojok Kanan Atas Bingkai Galeri */}
                      {uniqueGalleryImages.length > 1 && (
                        <div
                          aria-label={`Gambar ${activeImageIndex + 1} dari ${uniqueGalleryImages.length}`}
                          className="absolute top-3 right-16 md:top-3 md:right-3 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/20 text-white text-[11px] font-semibold tabular-nums shadow-md pointer-events-none select-none"
                        >
                          <Layers className="w-3 h-3 shrink-0" />
                          <span>{activeImageIndex + 1} / {uniqueGalleryImages.length}</span>
                        </div>
                      )}

                      {/* Tombol Bagikan Gambar */}
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => handleShareProject(selectedProject, e)}
                        className="absolute bottom-3 right-3 z-20 px-3 py-2 rounded-full bg-black/85 hover:bg-black text-white border border-white/20 flex items-center gap-1.5 shadow-md cursor-pointer transition-transform duration-150 active:scale-90"
                        title="Bagikan Karya"
                      >
                        <Share2 className="w-4 h-4 stroke-[1.8]" />
                        <span className="text-xs font-semibold">Bagikan</span>
                      </button>
                    </div>
                  ) : (
                    <div className="w-full h-48 md:h-full bg-white/10 backdrop-blur-md animate-pulse rounded-none md:rounded-2xl" />
                  )}
                </div>

                {/* Thumbnail Galeri (Jika terdapat lebih dari 1 gambar) */}
                {uniqueGalleryImages.length > 1 && (
                  <div className="w-full px-4 py-2.5 bg-black/25 backdrop-blur-md relative z-10 shrink-0 flex items-center justify-between gap-3">
                    <div
                      ref={thumbStripRef}
                      className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                      {uniqueGalleryImages.map((img, idx) => {
                        const protectedThumbSrc = resolveProtectedArtworkUrl(img);
                        return (
                          <button
                            key={idx}
                            type="button"
                            data-protected-media="true"
                            onClick={() => {
                              resetSwipeState();
                              setActiveImageIndex(idx);
                            }}
                            className={`relative h-11 sm:h-12 w-auto shrink-0 rounded-lg overflow-hidden border-2 bg-black/30 transition-all duration-150 cursor-pointer flex items-center justify-center ${
                              activeImageIndex === idx 
                                ? 'border-white ring-2 ring-white/40 scale-105 opacity-100' 
                                : 'border-white/25 opacity-70 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={protectedThumbSrc}
                              alt={`Preview ${idx + 1}`}
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                              className="h-full w-auto max-w-[96px] object-contain block"
                              onError={handleImageError}
                            />
                            <ArtworkWatermark src={protectedThumbSrc} variant="thumb" />
                          </button>
                        );
                      })}
                    </div>
                    <span className="text-[10px] text-white/85 font-semibold shrink-0 whitespace-nowrap tabular-nums">
                      {activeImageIndex + 1} / {uniqueGalleryImages.length}
                    </span>
                  </div>
                )}
              </div>
              
              {/* KOLOM KONTEN QUICK VIEW */}
              <div 
                ref={modalContentRef}
                id="portfolio-modal-content" 
                className="w-full md:w-[36%] lg:w-[34%] xl:w-[32%] flex flex-col p-4 sm:p-6 md:p-8 lg:p-10 relative md:overflow-y-auto custom-scrollbar bg-white dark:bg-[#0A0A0A] pb-12"
              >
                <div className="w-full">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[9px] md:text-[10px] font-bold tracking-widest uppercase border px-3 py-1 rounded-full inline-block shadow-sm text-black dark:text-zinc-300 bg-zinc-100 dark:bg-[#18181b] border-transparent dark:border-zinc-800/50 w-fit">
                      {translateDynamic(selectedProject.category)}
                    </span>
                  </div>
                  
                  <h3 className="text-xl md:text-2xl lg:text-3xl font-semibold tracking-tight mb-2.5 leading-[1.2] text-black dark:text-white">
                    {translateDynamic(selectedProject.title)}
                  </h3>
                  
                  {/* Metadata Bar */}
                  <div className="flex flex-wrap gap-2 text-[10px] md:text-xs font-medium mb-4 text-black dark:text-zinc-400 w-full">
                    {selectedProject.date && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full shadow-sm border bg-zinc-50 dark:bg-[#111111] border-zinc-100 dark:border-zinc-800/50">
                        <Calendar className="w-3.5 h-3.5 text-black dark:text-white" />
                        <span>{selectedProject.date}</span>
                      </div>
                    )}
                    {selectedProject.role && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full shadow-sm border bg-zinc-50 dark:bg-[#111111] border-zinc-100 dark:border-zinc-800/50">
                        <User size={13} className="text-black dark:text-white" />
                        <span>{translateDynamic(selectedProject.role)}</span>
                      </div>
                    )}
                  </div>

                  {/* TEKS DESKRIPSI LENGKAP */}
                  {selectedProject.description && (
                    <div className="mb-5 w-full">
                      <p className="text-xs sm:text-[13.5px] leading-[1.8] text-zinc-600 dark:text-zinc-300 font-normal whitespace-pre-wrap text-left">
                        {translateDynamic(selectedProject.description)}
                      </p>
                    </div>
                  )}

                  {/* BAGIAN BAWAH DESKRIPSI KARYA: TEKS & LOGO KOLABORASI */}
                  {Boolean(selectedProject.isCollaboration) && (
                    <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-zinc-50 dark:bg-[#121214] border border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-3 shadow-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        {selectedProject.collaborationLogo ? (
                          <div className="p-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-700/70 shrink-0">
                            <img 
                              src={resolveImageUrl(selectedProject.collaborationLogo)} 
                              alt={selectedProject.collaborationPartner || "Mitra Kolaborasi"} 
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
                          {(selectedProject.collaborationText || '').trim() && (
                            <span className="text-[9.5px] md:text-[10px] font-mono uppercase tracking-wider text-indigo-600 dark:text-indigo-400 font-bold block">
                              {translateDynamic((selectedProject.collaborationText || '').trim())}
                            </span>
                          )}
                          <h4 className="text-xs sm:text-[13px] font-semibold text-black dark:text-white truncate">
                            {selectedProject.collaborationPartner ? `${translateDynamic('Kolaborasi dengan')} ${translateDynamic(selectedProject.collaborationPartner)}` : translateDynamic('Karya Kolaborasi Mitra')}
                          </h4>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TOMBOL AKSI QUICK VIEW */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-6 pt-2">
                    {/* Tombol Diskusi Proyek via WhatsApp */}
                    <a
                      href={`https://api.whatsapp.com/send?phone=6282394549268&text=${encodeURIComponent(`Halo Albiansyah, saya tertarik dengan proyek portofolio "${selectedProject.title}". Bisakah kita mendiskusikan kerja sama serupa?`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2.5 px-4 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95"
                    >
                      <MessageCircle size={15} /> {translateDynamic('Diskusi Proyek')}
                    </a>

                    {/* Tombol Buka Link Langsung jika ada */}
                    {(selectedProject.liveUrl || selectedProject.link) ? (
                      <a
                        href={selectedProject.liveUrl || selectedProject.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2.5 px-4 text-xs font-semibold rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black hover:opacity-90 flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95"
                      >
                        <ExternalLink size={15} /> Kunjungi Tautan
                      </a>
                    ) : (
                      <button 
                        onClick={handleCopyLink}
                        className={`py-2.5 px-4 text-xs font-semibold rounded-xl border transition-all flex items-center justify-center gap-2 active:scale-95 cursor-pointer ${
                          copied 
                            ? 'bg-green-500 text-white border-green-500' 
                            : 'bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        {copied ? <><Check size={15} /> Tersalin</> : <><Copy size={15} /> Salin Tautan</>}
                      </button>
                    )}
                  </div>
                </div>

                {/* LAMPIRAN DAFTAR KARYA LAINNYA */}
                <div className="mt-4 pt-4">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-semibold tracking-wide text-black dark:text-white flex items-center gap-1.5">
                      <Layers size={14} className="text-zinc-500 dark:text-zinc-400" />
                      Karya Lainnya
                    </h4>
                    <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-md bg-zinc-100 dark:bg-[#18181b] text-zinc-600 dark:text-zinc-400 border border-zinc-200/50 dark:border-zinc-800/50">
                      {otherProjects.length} karya
                    </span>
                  </div>

                  <div className="columns-2 gap-2 [column-fill:_balance]">
                    {displayedOtherProjects.map((item, oIdx) => {
                      const otherTotalImages = getProjectGalleryUrls(item).length;
                      return (
                        <div 
                          key={item.id ? `other-${item.id}-${oIdx}` : `other-idx-${oIdx}`} 
                          onMouseEnter={() => preloadProjectGallery(item)}
                          onClick={() => handleOpenArticle(item)}
                          className="cv-auto-compact break-inside-avoid mb-2 group cursor-pointer relative rounded-lg sm:rounded-xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-100 dark:bg-zinc-900 shadow-2xs hover:border-zinc-400 dark:hover:border-zinc-600 transition-all duration-200 active:scale-[0.97]"
                        >
                          {otherTotalImages > 1 && (
                            <div
                              aria-label={`Gambar 1 dari ${otherTotalImages}`}
                              className="absolute top-1.5 right-1.5 z-20 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-black/70 backdrop-blur-sm border border-white/20 text-white text-[9px] font-semibold tabular-nums shadow-sm pointer-events-none select-none"
                            >
                              <Layers className="w-2.5 h-2.5 shrink-0" />
                              <span>1 / {otherTotalImages}</span>
                            </div>
                          )}
                          {item.image ? (
                            <PortfolioLazyImage 
                              src={item.image} 
                              alt={item.title || 'Karya'} 
                              priority={false}
                              width={item.imageWidth}
                              height={item.imageHeight}
                              className="w-full h-auto block transition-transform duration-300 ease-out group-hover:scale-[1.03]" 
                              containerClassName="relative w-full overflow-hidden"
                              skeletonClassName="rounded-lg sm:rounded-xl"
                              aspectClass="min-h-[100px]"
                            />
                          ) : (
                            <div className="w-full aspect-[4/3] bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-400 text-xs">
                              Karya
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Tombol Bagikan Karya Footer Modal */}
                <div className="mt-6 pt-2">
                  <button 
                    type="button"
                    onClick={(e) => handleShareProject(selectedProject, e)}
                    className="w-full py-3 text-xs md:text-sm font-semibold transition-all flex items-center justify-center gap-2 rounded-xl bg-zinc-900 text-white border border-zinc-900 hover:bg-black dark:bg-white dark:text-black dark:border-white dark:hover:bg-zinc-200 shadow-md active:scale-95 duration-200 cursor-pointer"
                  >
                    <Share2 size={16} />
                    <span>Bagikan Karya ke Media Sosial</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dynamic Social Share Modal with WhatsApp, Instagram, TikTok, Telegram, Pinterest, Facebook */}
      <ShareProjectModal
        project={sharingProject}
        isOpen={!!sharingProject}
        onClose={() => setSharingProject(null)}
        onLinkCopied={() => {
          setShareToast('Tautan berhasil disalin ke clipboard!');
          setTimeout(() => setShareToast(null), 3000);
        }}
      />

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

      {/* Dedicated Fullscreen Image Lightbox: Full Kanan, Kiri, dan Layar Penuh */}
      <AnimatePresence>
        {isFullscreenLightbox && activeImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            onClick={() => setIsFullscreenLightbox(false)}
            className="fixed inset-0 z-[300] bg-black/95 flex items-center justify-center p-0 md:p-4 select-none cursor-zoom-out"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsFullscreenLightbox(false);
              }}
              className="fixed top-3 right-3 sm:top-4 sm:right-4 z-[310] p-2.5 sm:p-3 rounded-full bg-zinc-900/90 hover:bg-zinc-800 text-white border border-white/20 transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer shadow-xl"
              aria-label="Tutup Tampilan Layar Penuh"
            >
              <X className="w-5 h-5 md:w-6 md:h-6" />
            </button>
            {uniqueGalleryImages.length > 1 && (
              <div
                aria-label={`Gambar ${activeImageIndex + 1} dari ${uniqueGalleryImages.length}`}
                className="fixed top-3.5 right-16 sm:top-4 sm:right-20 z-[310] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/20 text-white text-xs font-semibold tabular-nums shadow-lg pointer-events-none select-none"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>{activeImageIndex + 1} / {uniqueGalleryImages.length}</span>
              </div>
            )}
            {uniqueGalleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={goToPrevGalleryImage}
                  className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-[310] p-3 sm:p-3.5 rounded-full bg-black/65 hover:bg-black/90 text-white border border-white/20 backdrop-blur-md transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer shadow-2xl"
                  aria-label="Gambar Sebelumnya"
                  title="Gambar Sebelumnya"
                >
                  <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={goToNextGalleryImage}
                  className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-[310] p-3 sm:p-3.5 rounded-full bg-black/65 hover:bg-black/90 text-white border border-white/20 backdrop-blur-md transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer shadow-2xl"
                  aria-label="Gambar Berikutnya"
                  title="Gambar Berikutnya"
                >
                  <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7" />
                </button>
              </>
            )}
            <div
              className="relative w-full h-full isolate overflow-hidden"
              style={{ overflowX: 'clip', overflowY: 'hidden' }}
            >
              <div
                ref={lightboxViewportRef}
                className={`absolute inset-0 w-full h-full min-w-0 min-h-0 overflow-hidden p-0 ${
                  uniqueGalleryImages.length > 1 ? 'touch-pan-y select-none cursor-grab active:cursor-grabbing' : ''
                }`}
                style={{ overflowX: 'clip', overflowY: 'hidden' }}
                onScroll={(e) => {
                  if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
                  if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
                }}
                onClick={(e) => e.stopPropagation()}
                onDragStart={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  if (uniqueGalleryImages.length <= 1) return;
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                  if (e.pointerType === 'mouse') {
                    e.preventDefault();
                  }
                  e.stopPropagation();
                  beginSwipe(e.clientX, e.clientY, e.currentTarget, e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (uniqueGalleryImages.length <= 1 || activePointerIdRef.current !== e.pointerId || swipeStartXRef.current === null) return;
                  e.stopPropagation();
                  moveSwipe(e.clientX, e.clientY, e.currentTarget, e.pointerId);
                }}
                onPointerUp={(e) => {
                  if (uniqueGalleryImages.length <= 1 || activePointerIdRef.current !== e.pointerId) return;
                  e.stopPropagation();
                  endSwipe();
                }}
                onPointerCancel={(e) => {
                  if (uniqueGalleryImages.length <= 1 || activePointerIdRef.current !== e.pointerId) return;
                  e.stopPropagation();
                  endSwipe();
                }}
                onLostPointerCapture={(e) => {
                  if (uniqueGalleryImages.length <= 1 || activePointerIdRef.current !== e.pointerId) return;
                  endSwipe();
                }}
              >
                <div
                  className="flex flex-nowrap items-center w-full h-full min-w-0 will-change-transform"
                  style={{
                    transform: `translateX(calc(${-activeImageIndex * 100}% + ${swipeOffsetX}px))`,
                    transition: isSwiping ? 'none' : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  {uniqueGalleryImages.map((slideImg, slideIdx) => {
                    const protectedSlideSrc = resolveProtectedArtworkUrl(slideImg);
                    const isNearActive = Math.abs(slideIdx - activeImageIndex) <= 1;
                    return (
                      <div
                        key={`lightbox-${slideImg}-${slideIdx}`}
                        className="w-full h-full min-w-0 min-h-0 shrink-0 flex items-center justify-center p-2 sm:p-4 overflow-hidden"
                        style={{ overflowX: 'clip', overflowY: 'hidden' }}
                        onClick={() => {
                          if (!suppressClickAfterSwipeRef.current) {
                            setIsFullscreenLightbox(false);
                          }
                        }}
                      >
                        <div
                          onClick={(e) => e.stopPropagation()}
                          data-protected-media="true"
                          className="relative inline-flex items-center justify-center max-w-full max-h-full min-w-0 min-h-0"
                        >
                          <img
                            src={protectedSlideSrc}
                            alt={`${selectedProject?.title || 'Karya Desain'}${uniqueGalleryImages.length > 1 ? ` - Slide ${slideIdx + 1}` : ''}`}
                            loading={isNearActive ? 'eager' : 'lazy'}
                            fetchPriority={slideIdx === activeImageIndex ? 'high' : 'auto'}
                            decoding="async"
                            referrerPolicy="strict-origin-when-cross-origin"
                            draggable={false}
                            onError={handleImageError}
                            className="w-auto h-auto max-w-full max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] object-contain rounded-none md:rounded-lg shadow-2xl block mx-auto select-none"
                          />
                          <ArtworkWatermark src={protectedSlideSrc} variant="lightbox" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
