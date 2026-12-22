import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
} from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  ShieldCheck,
  Plus,
  X,
  ExternalLink,
  Copy,
  Check,
  Trash2,
  Edit3,
  Search,
  RotateCcw,
  KeyRound,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Upload,
  Play,
  ImageOff,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Download,
  Film,
  Image as ImageIcon,
} from 'lucide-react';
import Hls from 'hls.js';
import {
  type SecretVaultItem,
  type SocialPlatform,
  type VaultMediaItem,
  SECRET_LOCK_TOTP_ACCOUNT,
  buildOtpAuthUri,
  buildSocialHlsProxyUrl,
  buildSocialProxyUrl,
  buildSocialVideoProxyUrl,
  cacheSingleVaultMediaUrl,
  compressUploadedImageFile,
  deleteLocalVideoFile,
  destroyStoredVault,
  downloadVaultMediaItem,
  extractSocialPostMedia,
  generateTotpSecretBase32,
  getCachedMediaObjectUrl,
  getLocalVideoObjectUrl,
  getVaultItemMedia,
  isAllowedSocialExtractUrl,
  isDirectVideoUrl,
  isHlsVideoUrl,
  isLikelySocialPostPageUrl,
  isLocalVideoRefUrl,
  isSafeRasterDataUrl,
  isSocialCdnNeedingProxy,
  isSocialCdnProxyEligible,
  loadEncryptedVault,
  parseSocialSourceUrl,
  revokeAllVaultObjectUrls,
  sanitizeExternalUrl,
  saveEncryptedVault,
  saveLocalVideoFile,
  verifyTotpCode,
  warmSecretVaultMediaCache,
} from '../lib/secretVault';

interface SecretLockVaultProps {
  sessionMaterial: string;
  onExit: () => void;
}

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  threads: 'Threads',
  x: 'Twitter/X',
  website: 'Website',
};

function getInitialMediaSrc(
  rawUrl: string,
  mediaType?: 'image' | 'video'
): { src: string; usedProxy: boolean } {
  if (!rawUrl) return { src: '', usedProxy: false };
  if (isLocalVideoRefUrl(rawUrl)) return { src: '', usedProxy: false };
  if (isSafeRasterDataUrl(rawUrl)) return { src: rawUrl, usedProxy: false };
  if (mediaType === 'video') {
    // Only proxy up front for CDNs that block hotlink/CORP (Instagram/Threads);
    // try X/Twitter and direct URLs natively first so playback stays lightweight.
    if (isSocialCdnNeedingProxy(rawUrl)) {
      return { src: buildSocialVideoProxyUrl(rawUrl), usedProxy: true };
    }
    return { src: rawUrl, usedProxy: false };
  }
  if (isSocialCdnNeedingProxy(rawUrl)) {
    return { src: buildSocialProxyUrl(rawUrl), usedProxy: true };
  }
  return { src: rawUrl, usedProxy: false };
}

const VaultSlideMedia = ({
  item,
  alt,
  sourceUrl,
  isActive = true,
  isMuted = true,
  autoplayInView = false,
  interactiveVideo = false,
  hoverZoom = false,
  fullScreenSlide = false,
  onToggleMute,
  onFullscreen,
  onDownload,
  isDownloading = false,
  isDownloaded = false,
  onDimensions,
  onExpiredOrBroken,
}: {
  item: VaultMediaItem;
  alt: string;
  sourceUrl?: string;
  isActive?: boolean;
  isMuted?: boolean;
  autoplayInView?: boolean;
  interactiveVideo?: boolean;
  hoverZoom?: boolean;
  fullScreenSlide?: boolean;
  onToggleMute?: () => void;
  onFullscreen?: () => void;
  onDownload?: () => void;
  isDownloading?: boolean;
  isDownloaded?: boolean;
  onDimensions?: (width: number, height: number) => void;
  onExpiredOrBroken?: () => void;
}) => {
  const isLocalVideo = item.type === 'video' && isLocalVideoRefUrl(item.url);
  const isHlsVideo =
    item.type === 'video' && !isLocalVideo && (item.format === 'hls' || isHlsVideoUrl(item.url));
  const initial = getInitialMediaSrc(item.url, item.type);
  const initialPoster = item.poster ? getInitialMediaSrc(item.poster, 'image').src : undefined;
  const [currentSrc, setCurrentSrc] = useState<string>(initial.src);
  const [posterSrc, setPosterSrc] = useState<string | undefined>(initialPoster);
  const [usedProxy, setUsedProxy] = useState<boolean>(initial.usedProxy);
  const [useHlsProxy, setUseHlsProxy] = useState<boolean>(isSocialCdnNeedingProxy(item.url));
  const [usedCacheBlob, setUsedCacheBlob] = useState<boolean>(false);
  const [isResolvingLocal, setIsResolvingLocal] = useState<boolean>(isLocalVideo);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);
  const [inView, setInView] = useState<boolean>(!autoplayInView);
  const triggeredRefreshRef = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let active = true;
    const localRef = item.type === 'video' && isLocalVideoRefUrl(item.url);
    const next = getInitialMediaSrc(item.url, item.type);
    const nextPoster = item.poster ? getInitialMediaSrc(item.poster, 'image').src : undefined;
    setCurrentSrc(next.src);
    setPosterSrc(nextPoster);
    setUsedProxy(next.usedProxy);
    setUseHlsProxy(isSocialCdnNeedingProxy(item.url));
    setUsedCacheBlob(false);
    setIsResolvingLocal(localRef);
    setLoaded(false);
    setIsBuffering(false);
    setFailed(false);
    triggeredRefreshRef.current = false;

    if (localRef) {
      void getLocalVideoObjectUrl(item.url).then((objectUrl) => {
        if (!active) return;
        setIsResolvingLocal(false);
        if (objectUrl) {
          setCurrentSrc(objectUrl);
        } else {
          setFailed(true);
        }
      });
    } else if (item.url && !isSafeRasterDataUrl(item.url)) {
      if (item.type === 'image') {
        void getCachedMediaObjectUrl(item.url).then((cachedBlobUrl) => {
          if (!active) return;
          if (cachedBlobUrl) {
            setCurrentSrc(cachedBlobUrl);
            setUsedCacheBlob(true);
          } else {
            void cacheSingleVaultMediaUrl(item.url);
          }
        });
      }
      // Videos play directly first; on CORS/hotlink error they fall back to /api/video or /api/hls
    }

    if (item.poster && !isSafeRasterDataUrl(item.poster)) {
      void getCachedMediaObjectUrl(item.poster).then((cachedPosterUrl) => {
        if (!active || !cachedPosterUrl) return;
        setPosterSrc(cachedPosterUrl);
      });
    }

    return () => {
      active = false;
    };
  }, [item.url, item.poster, item.type, item.format]);

  // Attach hls.js for HLS (.m3u8) streams: tries direct URL first, then falls back to /api/hls proxy
  useEffect(() => {
    if (!isHlsVideo || failed) return;
    const vid = videoRef.current;
    if (!vid) return;

    const hlsSrc = useHlsProxy ? buildSocialHlsProxyUrl(item.url) : item.url;
    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
      });
      hls.loadSource(hlsSrc);
      hls.attachMedia(vid);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        hls.destroy();
        if (!useHlsProxy) {
          // Retry automatically via /api/hls if CDN blocked CORS or hotlink
          setLoaded(false);
          setIsBuffering(true);
          setUseHlsProxy(true);
          return;
        }
        setLoaded(false);
        setIsBuffering(false);
        setFailed(true);
        if (!triggeredRefreshRef.current && onExpiredOrBroken) {
          triggeredRefreshRef.current = true;
          onExpiredOrBroken();
        }
      });

      return () => {
        hls.destroy();
      };
    } else if (vid.canPlayType('application/vnd.apple.mpegurl')) {
      vid.src = hlsSrc;
      return;
    }

    setFailed(true);
  }, [isHlsVideo, item.url, useHlsProxy, failed, onExpiredOrBroken]);

  // Smart viewport visibility tracking for autoplay videos in the gallery grid
  useEffect(() => {
    if (!autoplayInView || item.type !== 'video') {
      setInView(true);
      return;
    }
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setInView(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [autoplayInView, item.type]);

  const shouldPlay = item.type === 'video' && isActive && inView;

  const attemptAutoplay = useCallback((vid: HTMLVideoElement | null, wantMuted: boolean) => {
    if (!vid) return;
    vid.muted = wantMuted;
    const playPromise = vid.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Fallback: retry muted if browser policy blocks unmuted autoplay
        if (!vid.muted) {
          vid.muted = true;
          vid.play().catch(() => {});
        }
      });
    }
  }, []);

  useEffect(() => {
    if (item.type !== 'video' || failed) return;
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = isMuted;
    if (shouldPlay) {
      attemptAutoplay(vid, isMuted);
    } else {
      vid.pause();
    }
  }, [item.type, shouldPlay, isMuted, currentSrc, useHlsProxy, failed, attemptAutoplay]);

  const handleError = () => {
    if (usedCacheBlob) {
      setUsedCacheBlob(false);
      setLoaded(false);
      const fallback = getInitialMediaSrc(item.url, item.type);
      setCurrentSrc(fallback.src);
      setUsedProxy(fallback.usedProxy);
      return;
    }

    if (item.type === 'image' && !usedProxy && item.url && isSocialCdnProxyEligible(item.url)) {
      setUsedProxy(true);
      setLoaded(false);
      setCurrentSrc(buildSocialProxyUrl(item.url));
      return;
    }

    if (item.type === 'video' && isHlsVideo && !useHlsProxy) {
      setLoaded(false);
      setIsBuffering(true);
      setUseHlsProxy(true);
      return;
    }

    if (item.type === 'video' && !isLocalVideo && !isHlsVideo && !usedProxy && item.url) {
      setUsedProxy(true);
      setLoaded(false);
      setIsBuffering(true);
      setCurrentSrc(buildSocialVideoProxyUrl(item.url));
      return;
    }

    setLoaded(false);
    setIsBuffering(false);
    setFailed(true);
    if (!triggeredRefreshRef.current && onExpiredOrBroken) {
      triggeredRefreshRef.current = true;
      onExpiredOrBroken();
    }
  };

  const safeSourceHref = sanitizeExternalUrl(sourceUrl || '');
  const isXSource = (() => {
    if (!safeSourceHref) return false;
    try {
      const h = new URL(safeSourceHref).hostname.toLowerCase();
      return (
        h === 'x.com' ||
        h.endsWith('.x.com') ||
        h === 'twitter.com' ||
        h.endsWith('.twitter.com')
      );
    } catch {
      return false;
    }
  })();

  if (item.type === 'video' && (failed || (!isResolvingLocal && !isHlsVideo && !currentSrc))) {
    return (
      <div className="relative w-full min-h-[200px] h-full rounded-2xl overflow-hidden flex flex-col items-center justify-center p-5 text-center bg-zinc-900 select-none">
        {posterSrc && (
          <img
            src={posterSrc}
            alt={alt}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-50"
          />
        )}
        <div className="relative z-10 flex flex-col items-center gap-2.5 px-3.5 py-3 rounded-2xl bg-black/75 backdrop-blur-sm max-w-[260px]">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
          <span className="text-[11px] sm:text-xs text-zinc-100 leading-relaxed">
            Video tidak dapat diputar langsung di sini.
          </span>
          {safeSourceHref && (
            <a
              href={safeSourceHref}
              target="_blank"
              rel="noopener noreferrer nofollow"
              referrerPolicy="no-referrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-black hover:bg-zinc-200 text-[11px] font-bold transition-colors"
            >
              <span>{isXSource ? 'Buka di X' : 'Buka di sumber asli'}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    );
  }

  if (failed || (!isResolvingLocal && !currentSrc)) {
    return (
      <div className="w-full min-h-[160px] rounded-2xl flex flex-col items-center justify-center p-5 text-center bg-zinc-900/70 select-none">
        <ImageOff className="w-6 h-6 text-zinc-500 mb-2" />
        <span className="text-[11px] text-zinc-400">Media tidak dapat dimuat</span>
      </div>
    );
  }

  if (item.type === 'video') {
    return (
      <div
        ref={containerRef}
        className={`relative w-full ${
          fullScreenSlide ? 'h-full' : loaded ? 'h-full' : 'min-h-[180px]'
        } bg-transparent flex items-center justify-center select-none`}
      >
        {(!loaded || isResolvingLocal) && (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-900/75 rounded-2xl pointer-events-none overflow-hidden">
            {posterSrc && (
              <img
                src={posterSrc}
                alt={alt}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain opacity-65"
              />
            )}
            <div className="absolute w-6 h-6 rounded-full border-2 border-zinc-600 border-t-white animate-spin" />
          </div>
        )}
        {loaded && isBuffering && (
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-sm text-[11px] text-zinc-100">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Memuat...</span>
            </div>
          </div>
        )}
        <video
          ref={videoRef}
          key={isHlsVideo ? `${item.url}-hls-${useHlsProxy ? 'proxy' : 'direct'}` : currentSrc || item.url}
          src={isHlsVideo ? undefined : currentSrc || undefined}
          poster={posterSrc}
          autoPlay={shouldPlay}
          loop
          controls
          muted={isMuted}
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            setLoaded(true);
            const el = e.currentTarget;
            if (el.videoWidth > 0 && el.videoHeight > 0) {
              onDimensions?.(el.videoWidth, el.videoHeight);
            }
          }}
          onLoadedData={() => {
            setLoaded(true);
            setIsBuffering(false);
          }}
          onWaiting={() => setIsBuffering(true)}
          onStalled={() => setIsBuffering(true)}
          onSeeking={() => setIsBuffering(true)}
          onSeeked={() => setIsBuffering(false)}
          onPlaying={() => {
            setLoaded(true);
            setIsBuffering(false);
          }}
          onPause={() => setIsBuffering(false)}
          onEnded={() => setIsBuffering(false)}
          onCanPlay={(e) => {
            setLoaded(true);
            setIsBuffering(false);
            if (shouldPlay) {
              attemptAutoplay(e.currentTarget, isMuted);
            }
          }}
          onError={() => {
            if (isResolvingLocal || (!isHlsVideo && !currentSrc)) return;
            handleError();
          }}
          onClick={(e) => {
            e.stopPropagation();
          }}
          className={`w-full h-full object-contain ${
            fullScreenSlide ? 'rounded-xl' : 'rounded-2xl'
          } block ${loaded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-200`}
        />
        {!interactiveVideo && loaded && (
          <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
            {onToggleMute && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMute();
                }}
                aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            )}
            {onFullscreen && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFullscreen();
                }}
                aria-label="Layar penuh"
                title="Layar penuh & scroll feed"
                className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
            {onDownload && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDownload();
                }}
                disabled={isDownloading}
                aria-label="Unduh video"
                title="Unduh video"
                className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 disabled:opacity-60 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer"
              >
                {isDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isDownloaded ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full ${
        loaded ? 'h-full' : 'min-h-[160px]'
      } bg-transparent flex items-center justify-center select-none`}
    >
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-zinc-900/80 rounded-2xl pointer-events-none">
          <div className="w-5 h-5 rounded-full border-2 border-zinc-700 border-t-zinc-200 animate-spin" />
        </div>
      )}
      <img
        key={currentSrc}
        src={currentSrc}
        alt={alt}
        loading="eager"
        decoding="async"
        draggable={false}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          setLoaded(true);
          const el = e.currentTarget;
          if (el.naturalWidth > 0 && el.naturalHeight > 0) {
            onDimensions?.(el.naturalWidth, el.naturalHeight);
          }
        }}
        onError={handleError}
        className={`w-full h-full object-contain rounded-2xl block ${
          hoverZoom ? 'transition-transform duration-500 group-hover:scale-[1.015]' : ''
        } ${loaded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-200`}
      />
      {!interactiveVideo && loaded && onDownload && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDownload();
          }}
          disabled={isDownloading}
          aria-label="Unduh gambar"
          title="Unduh gambar"
          className="absolute top-2.5 left-2.5 z-20 w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 disabled:opacity-60 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
        >
          {isDownloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : isDownloaded ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
        </button>
      )}
    </div>
  );
};

interface VaultMediaCarouselProps {
  media: VaultMediaItem[];
  altPrefix: string;
  sourceUrl?: string;
  maxViewportHeightClass?: string;
  compact?: boolean;
  hoverZoom?: boolean;
  interactiveVideo?: boolean;
  isPostActive?: boolean;
  isMuted?: boolean;
  autoplayInView?: boolean;
  fullScreenSlide?: boolean;
  onToggleMute?: () => void;
  onFullscreen?: () => void;
  onDownloadSlide?: (media: VaultMediaItem, idx: number, btnKey: string) => void;
  downloadKeyPrefix?: string;
  downloadingKey?: string | null;
  downloadedKey?: string | null;
  activeIndex?: number;
  onIndexChange?: (idx: number) => void;
  onSlideClick?: (idx: number) => void;
  onExpiredOrBroken?: () => void;
  showThumbStrip?: boolean;
  reserveCloseSpace?: boolean;
  onRemoveSlide?: (idx: number) => void;
  className?: string;
}

const VaultMediaCarousel = ({
  media,
  altPrefix,
  sourceUrl,
  maxViewportHeightClass = '',
  compact = false,
  hoverZoom = false,
  interactiveVideo = false,
  isPostActive = true,
  isMuted = true,
  autoplayInView = false,
  fullScreenSlide = false,
  onToggleMute,
  onFullscreen,
  onDownloadSlide,
  downloadKeyPrefix = 'slide',
  downloadingKey = null,
  downloadedKey = null,
  activeIndex: controlledIndex,
  onIndexChange,
  onSlideClick,
  onExpiredOrBroken,
  showThumbStrip = false,
  reserveCloseSpace = false,
  onRemoveSlide,
  className = '',
}: VaultMediaCarouselProps) => {
  const [internalIndex, setInternalIndex] = useState(0);
  const [slideRatios, setSlideRatios] = useState<Record<string, number>>({});
  const currentIndex = controlledIndex !== undefined ? controlledIndex : internalIndex;

  const setIndex = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(media.length - 1, next));
      if (controlledIndex === undefined) setInternalIndex(clamped);
      onIndexChange?.(clamped);
    },
    [controlledIndex, media.length, onIndexChange]
  );

  useEffect(() => {
    if (currentIndex >= media.length && media.length > 0) {
      setIndex(media.length - 1);
    }
  }, [media.length, currentIndex, setIndex]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbStripRef = useRef<HTMLDivElement | null>(null);

  const swipeStartXRef = useRef<number | null>(null);
  const swipeStartYRef = useRef<number | null>(null);
  const swipeDeltaXRef = useRef<number>(0);
  const swipeAxisRef = useRef<'x' | 'y' | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const currentIndexRef = useRef<number>(currentIndex);
  const mediaLenRef = useRef<number>(media.length);
  currentIndexRef.current = currentIndex;
  mediaLenRef.current = media.length;

  const applyTrackTransform = useCallback((idx: number, offsetPx = 0, animate = true) => {
    const track = trackRef.current;
    if (!track) return;
    track.style.transition = animate ? 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
    track.style.transform = `translate3d(calc(-${idx * 100}% + ${offsetPx}px), 0, 0)`;
  }, []);

  useEffect(() => {
    applyTrackTransform(currentIndex, 0, true);
  }, [currentIndex, media.length, applyTrackTransform]);

  useEffect(() => {
    if (!showThumbStrip || media.length <= 1) return;
    const strip = thumbStripRef.current;
    if (!strip) return;
    const activeThumb = strip.children[currentIndex] as HTMLElement | undefined;
    if (activeThumb) {
      const targetLeft = activeThumb.offsetLeft - strip.clientWidth / 2 + activeThumb.clientWidth / 2;
      strip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }, [currentIndex, media.length, showThumbStrip]);

  const beginSwipe = useCallback((clientX: number, clientY: number) => {
    if (mediaLenRef.current <= 1) return;
    swipeStartXRef.current = clientX;
    swipeStartYRef.current = clientY;
    swipeDeltaXRef.current = 0;
    swipeAxisRef.current = null;
  }, []);

  const moveSwipe = useCallback(
    (clientX: number, clientY: number) => {
      if (swipeStartXRef.current === null || swipeStartYRef.current === null) return;
      const dx = clientX - swipeStartXRef.current;
      const dy = clientY - swipeStartYRef.current;

      if (!swipeAxisRef.current) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        swipeAxisRef.current = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }

      if (swipeAxisRef.current === 'x') {
        const idx = currentIndexRef.current;
        const maxIdx = mediaLenRef.current - 1;
        const resistedDx =
          (idx === 0 && dx > 0) || (idx === maxIdx && dx < 0) ? dx * 0.28 : dx;
        swipeDeltaXRef.current = dx;
        applyTrackTransform(idx, resistedDx, false);
      }
    },
    [applyTrackTransform]
  );

  const endSwipe = useCallback(() => {
    if (swipeStartXRef.current === null) return;
    const dx = swipeDeltaXRef.current;
    const axis = swipeAxisRef.current;
    const idx = currentIndexRef.current;
    const maxIdx = mediaLenRef.current - 1;
    const viewportWidth = viewportRef.current?.clientWidth || 300;
    const threshold = Math.min(80, Math.max(36, viewportWidth * 0.16));

    swipeStartXRef.current = null;
    swipeStartYRef.current = null;
    swipeDeltaXRef.current = 0;
    swipeAxisRef.current = null;
    activePointerIdRef.current = null;

    if (axis === 'x' && Math.abs(dx) > 10) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 220);
    }

    if (axis === 'x' && Math.abs(dx) >= threshold) {
      if (dx < 0 && idx < maxIdx) {
        setIndex(idx + 1);
        return;
      }
      if (dx > 0 && idx > 0) {
        setIndex(idx - 1);
        return;
      }
    }

    applyTrackTransform(idx, 0, true);
  }, [applyTrackTransform, setIndex]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || media.length <= 1) return;

    const onTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length !== 1) return;
      if ((ev.target as HTMLElement | null)?.closest('button, a, video')) return;
      const t = ev.touches[0];
      beginSwipe(t.clientX, t.clientY);
    };

    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length !== 1 || swipeStartXRef.current === null) return;
      const t = ev.touches[0];
      moveSwipe(t.clientX, t.clientY);
      if (swipeAxisRef.current === 'x') {
        if (ev.cancelable) ev.preventDefault();
        ev.stopPropagation();
      }
    };

    const onTouchEnd = () => {
      if (swipeStartXRef.current === null) return;
      endSwipe();
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEnd, { passive: true });
    viewport.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [media.length, beginSwipe, moveSwipe, endSwipe]);

  const goPrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIndex(currentIndex > 0 ? currentIndex - 1 : media.length - 1);
  };

  const goNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIndex(currentIndex < media.length - 1 ? currentIndex + 1 : 0);
  };

  if (media.length === 0) {
    return (
      <div className={`w-full min-h-[160px] rounded-2xl flex flex-col items-center justify-center p-5 text-center bg-zinc-900/70 ${className}`}>
        <ImageOff className="w-6 h-6 text-zinc-500 mb-2" />
        <span className="text-[11px] text-zinc-400">Belum ada media</span>
      </div>
    );
  }

  const currentMedia = media[currentIndex] || media[0];
  const fallbackRatio =
    currentMedia?.width && currentMedia?.height
      ? currentMedia.width / currentMedia.height
      : undefined;
  const activeAspectRatio =
    slideRatios[currentMedia.url] || fallbackRatio || slideRatios[media[0].url] || undefined;

  return (
    <div className={`flex flex-col w-full ${fullScreenSlide ? 'h-full min-h-0' : 'h-auto'} ${className}`}>
      <div
        ref={viewportRef}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || e.button !== 0 || media.length <= 1) return;
          if ((e.target as HTMLElement | null)?.closest('button, a, video')) return;
          activePointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
          beginSwipe(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (
            e.pointerType !== 'mouse' ||
            activePointerIdRef.current !== e.pointerId ||
            swipeStartXRef.current === null
          ) {
            return;
          }
          moveSwipe(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'mouse' || activePointerIdRef.current !== e.pointerId) return;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {}
          endSwipe();
        }}
        onPointerCancel={(e) => {
          if (e.pointerType !== 'mouse' || activePointerIdRef.current !== e.pointerId) return;
          endSwipe();
        }}
        onClick={() => {
          if (suppressClickRef.current) return;
          onSlideClick?.(currentIndex);
        }}
        style={
          !fullScreenSlide && activeAspectRatio
            ? { aspectRatio: String(activeAspectRatio) }
            : undefined
        }
        className={`relative w-full ${
          fullScreenSlide
            ? 'flex-1 min-h-0 rounded-xl'
            : `rounded-2xl transition-[aspect-ratio] duration-200 ${activeAspectRatio ? '' : 'min-h-[160px]'} ${maxViewportHeightClass}`
        } overflow-hidden bg-transparent ${
          media.length > 1 ? 'touch-pan-y cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div
          ref={trackRef}
          className="flex flex-nowrap w-full h-full will-change-transform"
          style={{
            transform: `translate3d(-${currentIndex * 100}%, 0, 0)`,
            backfaceVisibility: 'hidden',
          }}
        >
          {media.map((m, idx) => (
            <div
              key={`${m.url}-${idx}`}
              className="w-full h-full shrink-0 min-w-0 min-h-0 overflow-hidden relative flex items-center justify-center"
            >
              <VaultSlideMedia
                item={m}
                alt={`${altPrefix || 'Media'} ${idx + 1}`}
                sourceUrl={sourceUrl}
                isActive={isPostActive && idx === currentIndex}
                isMuted={isMuted}
                autoplayInView={autoplayInView}
                interactiveVideo={interactiveVideo}
                hoverZoom={hoverZoom}
                fullScreenSlide={fullScreenSlide}
                onToggleMute={onToggleMute}
                onFullscreen={onFullscreen}
                onDownload={
                  onDownloadSlide
                    ? () => onDownloadSlide(m, idx, `${downloadKeyPrefix}-${idx}`)
                    : undefined
                }
                isDownloading={downloadingKey === `${downloadKeyPrefix}-${idx}`}
                isDownloaded={downloadedKey === `${downloadKeyPrefix}-${idx}`}
                onDimensions={(w, h) => {
                  const ratio = w / h;
                  if (Number.isFinite(ratio) && ratio > 0) {
                    setSlideRatios((prev) =>
                      prev[m.url] === ratio ? prev : { ...prev, [m.url]: ratio }
                    );
                  }
                }}
                onExpiredOrBroken={onExpiredOrBroken}
              />
              {onRemoveSlide && media.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveSlide(idx);
                  }}
                  title="Hapus slide ini"
                  aria-label="Hapus slide ini"
                  className="absolute top-2.5 left-2.5 z-20 p-1.5 rounded-full bg-black/70 hover:bg-red-600 text-white transition-colors cursor-pointer"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Counter "1/3" (only shown for multi-media carousels) */}
        {media.length > 1 && (
          <div
            aria-label={`${currentIndex + 1}/${media.length}`}
            className={`absolute z-20 rounded-full bg-black/65 backdrop-blur-md text-white font-medium tabular-nums pointer-events-none select-none ${
              compact
                ? 'top-2.5 right-2.5 px-2 py-0.5 text-[10px]'
                : reserveCloseSpace
                ? 'top-3 right-14 px-2.5 py-0.5 text-[11px]'
                : 'top-3 right-3 px-2.5 py-0.5 text-[11px]'
            }`}
          >
            {currentIndex + 1}/{media.length}
          </div>
        )}

        {/* Prev / Next arrows (desktop & touch) */}
        {media.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Media sebelumnya"
              className={`absolute left-2 top-1/2 -translate-y-1/2 z-20 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
                compact ? 'w-7 h-7 hidden sm:flex sm:opacity-0 sm:group-hover:opacity-100' : 'w-9 h-9'
              }`}
            >
              <ChevronLeft className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Media berikutnya"
              className={`absolute right-2 top-1/2 -translate-y-1/2 z-20 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
                compact ? 'w-7 h-7 hidden sm:flex sm:opacity-0 sm:group-hover:opacity-100' : 'w-9 h-9'
              }`}
            >
              <ChevronRight className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
            </button>
          </>
        )}

        {/* Pagination dots indicator */}
        {media.length > 1 && (
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/45 backdrop-blur-sm">
            {media.slice(0, 10).map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIndex(idx);
                }}
                aria-label={`Slide ${idx + 1}`}
                className={`rounded-full transition-all cursor-pointer ${
                  idx === currentIndex
                    ? compact
                      ? 'w-1.5 h-1.5 bg-white scale-110'
                      : 'w-2 h-2 bg-white'
                    : compact
                    ? 'w-1.5 h-1.5 bg-white/40 hover:bg-white/75'
                    : 'w-1.5 h-1.5 bg-white/40 hover:bg-white/75'
                }`}
              />
            ))}
            {media.length > 10 && (
              <span className="text-[9px] text-white/80 font-mono pl-0.5">+{media.length - 10}</span>
            )}
          </div>
        )}
      </div>

      {/* Optional thumbnail strip in lightbox/preview for fast multi-slide jumping */}
      {showThumbStrip && media.length > 1 && (
        <div className="w-full pt-2.5 shrink-0">
          <div
            ref={thumbStripRef}
            className="flex items-center justify-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {media.map((m, idx) => {
              const isSelected = idx === currentIndex;
              const thumbSrc = getInitialMediaSrc(m.poster || m.url).src;
              return (
                <button
                  key={`${m.url}-thumb-${idx}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIndex(idx);
                  }}
                  aria-label={`Pilih slide ${idx + 1}`}
                  className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden shrink-0 transition-all cursor-pointer ${
                    isSelected
                      ? 'ring-2 ring-white opacity-100 scale-105'
                      : 'opacity-45 hover:opacity-85'
                  }`}
                >
                  {m.type === 'video' && !m.poster ? (
                    <div className="w-full h-full bg-zinc-900 flex items-center justify-center text-white">
                      <Play className="w-3.5 h-3.5 fill-white" />
                    </div>
                  ) : (
                    <img
                      src={thumbSrc}
                      alt={`Thumbnail ${idx + 1}`}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const TwoStepLinkButtons = ({
  itemId,
  sourceUrl,
  armedId,
  onArm,
  onDisarm,
}: {
  itemId: string;
  sourceUrl: string;
  armedId: string | null;
  onArm: (id: string) => void;
  onDisarm: () => void;
}) => {
  const safeHref = sanitizeExternalUrl(sourceUrl);
  if (!safeHref) return null;
  const isArmed = armedId === itemId;

  return (
    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => (isArmed ? onDisarm() : onArm(itemId))}
        className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs rounded-lg border font-medium transition-colors cursor-pointer ${
          isArmed
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            : 'bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-zinc-500 hover:text-white'
        }`}
        aria-pressed={isArmed}
        title="Langkah 1: Aktifkan akses link"
      >
        <Lock size={12} />
        <span className="truncate">{isArmed ? '1. Siap' : '1. Buka'}</span>
      </button>

      {isArmed ? (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer nofollow"
          referrerPolicy="no-referrer"
          onClick={() => {
            window.setTimeout(() => onDisarm(), 120);
          }}
          className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs rounded-lg bg-white text-black hover:bg-zinc-200 font-bold transition-colors"
          title="Langkah 2: Buka postingan asli di tab baru"
        >
          <span className="truncate">2. Masuk</span>
          <ExternalLink size={12} />
        </a>
      ) : (
        <button
          type="button"
          disabled
          className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs rounded-lg bg-zinc-800/70 text-zinc-500 border border-zinc-800 font-medium cursor-not-allowed"
          title="Klik tombol 1 terlebih dahulu untuk membuka link"
        >
          <span className="truncate">2. Masuk</span>
          <ExternalLink size={12} />
        </button>
      )}
    </div>
  );
};

const VaultVerticalFeedModal = ({
  items,
  initialItemId,
  initialMediaType,
  initialSlideIndex,
  isMuted,
  copiedId,
  armedLinkId,
  downloadingKey,
  downloadedKey,
  onToggleMute,
  onClose,
  onCopy,
  onDownload,
  onEdit,
  onDelete,
  onArmLink,
  onDisarmLink,
  onRefreshItem,
}: {
  items: SecretVaultItem[];
  initialItemId: string;
  initialMediaType?: 'image' | 'video';
  initialSlideIndex: number;
  isMuted: boolean;
  copiedId: string | null;
  armedLinkId: string | null;
  downloadingKey: string | null;
  downloadedKey: string | null;
  onToggleMute: () => void;
  onClose: () => void;
  onCopy: (id: string, url: string) => void;
  onDownload: (media: VaultMediaItem, label: string, slideIndex: number, btnKey: string) => void;
  onEdit: (item: SecretVaultItem) => void;
  onDelete: (id: string) => void;
  onArmLink: (id: string) => void;
  onDisarmLink: () => void;
  onRefreshItem: (item: SecretVaultItem) => void;
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const startIdx = Math.max(
    0,
    items.findIndex(
      (it) =>
        it.id === initialItemId &&
        (!initialMediaType || getVaultItemMedia(it)[0]?.type === initialMediaType)
    )
  );
  const [activeIndex, setActiveIndex] = useState<number>(startIdx);
  const [slideIndices, setSlideIndices] = useState<Record<string, number>>(() => ({
    [initialItemId]: initialSlideIndex,
  }));
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);

  // Jump immediately to the clicked post when opening the feed
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (startIdx > 0) {
      scroller.scrollTop = startIdx * scroller.clientHeight;
    }
  }, [startIdx]);

  // Track which post is currently in view so ONLY its video plays
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            const rawIdx = Number((entry.target as HTMLElement).dataset.feedIndex);
            if (Number.isInteger(rawIdx)) bestIdx = rawIdx;
          }
        }
        if (bestIdx >= 0 && bestRatio >= 0.5) {
          setActiveIndex(bestIdx);
        }
      },
      { root: scroller, threshold: [0.5, 0.75, 0.95] }
    );

    slideRefs.current.forEach((node) => {
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [items.length]);

  // Sync native fullscreen icon state
  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Close feed if all items were deleted
  useEffect(() => {
    if (items.length === 0) onClose();
  }, [items.length, onClose]);

  const toggleFullscreen = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else if (typeof el.requestFullscreen === 'function') {
      el.requestFullscreen().catch(() => {});
    }
  }, []);

  const scrollToPost = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(items.length - 1, nextIdx));
      const scroller = scrollerRef.current;
      if (!scroller) return;
      scroller.scrollTo({
        top: clamped * scroller.clientHeight,
        behavior: 'smooth',
      });
      setActiveIndex(clamped);
    },
    [items.length]
  );

  // Keyboard navigation: Up/Down switch posts, Left/Right switch carousel slides, Escape closes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        scrollToPost(activeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        scrollToPost(activeIndex - 1);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const curItem = items[activeIndex];
        if (!curItem) return;
        const curMedia = getVaultItemMedia(curItem);
        if (curMedia.length <= 1) return;
        const curSlide = slideIndices[curItem.id] || 0;
        const nextSlide =
          e.key === 'ArrowRight'
            ? curSlide < curMedia.length - 1
              ? curSlide + 1
              : 0
            : curSlide > 0
            ? curSlide - 1
            : curMedia.length - 1;
        setSlideIndices((prev) => ({ ...prev, [curItem.id]: nextSlide }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, items, onClose, scrollToPost, slideIndices]);

  if (items.length === 0) return null;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[200010] bg-black text-white flex flex-col"
    >
      {/* Shared minimal floating top bar (stays steady while vertically scrolling between posts) */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 z-40 flex items-center justify-between px-3 sm:px-5 pt-3 pb-6 bg-gradient-to-b from-black/70 to-transparent">
        <span className="pointer-events-auto px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[11px] font-medium tabular-nums text-white/90">
          {Math.min(activeIndex + 1, items.length)}/{items.length}
        </span>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
            title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
            className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/90 backdrop-blur-md flex items-center justify-center text-white cursor-pointer"
          >
            {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            title={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/90 backdrop-blur-md flex items-center justify-center text-white cursor-pointer"
          >
            {isNativeFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) {
                document.exitFullscreen?.().catch(() => {});
              }
              onClose();
            }}
            aria-label="Tutup"
            title="Tutup"
            className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/90 backdrop-blur-md flex items-center justify-center text-white cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {/* Vertical Snap-Scroll Feed Container */}
      <div
        ref={scrollerRef}
        className="w-full h-full overflow-y-auto snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, idx) => {
          const itemMedia = getVaultItemMedia(item);
          const isCurrentPost = idx === activeIndex;
          const slideIdx = slideIndices[item.id] || 0;
          return (
            <section
              key={`${item.id}-${itemMedia[0]?.type || 'm'}-${idx}`}
              data-feed-index={idx}
              ref={(node) => {
                slideRefs.current[idx] = node;
              }}
              className="w-full h-[100dvh] snap-start snap-always relative flex flex-col items-center justify-between pt-14 pb-4 px-2 sm:px-6 bg-black shrink-0"
            >
              {/* Pure Full-Viewport Media (horizontal swipe/carousel inside vertical scroll) */}
              <div className="flex-1 min-h-0 w-full max-w-5xl flex items-center justify-center">
                <VaultMediaCarousel
                  media={itemMedia}
                  altPrefix={item.title || item.category || 'Media'}
                  sourceUrl={item.sourceUrl}
                  fullScreenSlide
                  interactiveVideo
                  isPostActive={isCurrentPost}
                  isMuted={isMuted}
                  onToggleMute={onToggleMute}
                  activeIndex={slideIdx}
                  onIndexChange={(next) =>
                    setSlideIndices((prev) => ({ ...prev, [item.id]: next }))
                  }
                  showThumbStrip={itemMedia.length > 1}
                  onExpiredOrBroken={() => onRefreshItem(item)}
                />
              </div>

              {/* Minimal Bottom Bar (outside the video so native seek controls stay 100% clear) */}
              <div className="w-full max-w-5xl flex flex-col gap-1.5 pt-3 px-1 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex flex-wrap items-center gap-2">
                    {item.title && (
                      <h4 className="text-xs sm:text-sm font-semibold text-white truncate max-w-[200px] sm:max-w-[280px]">
                        {item.title}
                      </h4>
                    )}
                    {item.accountName && (
                      <span className="text-[11px] font-medium text-emerald-300/90 truncate max-w-[160px]">
                        {item.accountName}
                      </span>
                    )}
                    {item.category && (
                      <span className="px-2 py-0.5 rounded-md bg-zinc-800/90 text-[10px] sm:text-[11px] font-medium text-zinc-200">
                        {item.category}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                  {itemMedia[slideIdx] && (
                    <button
                      type="button"
                      onClick={() =>
                        onDownload(
                          itemMedia[slideIdx],
                          item.title || item.accountName || item.category || 'media',
                          slideIdx,
                          `feed-${item.id}-${slideIdx}`
                        )
                      }
                      disabled={downloadingKey === `feed-${item.id}-${slideIdx}`}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-zinc-200 hover:text-white hover:bg-zinc-800 disabled:opacity-60 cursor-pointer text-xs font-medium"
                      aria-label="Unduh media"
                      title="Unduh media ini"
                    >
                      {downloadingKey === `feed-${item.id}-${slideIdx}` ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : downloadedKey === `feed-${item.id}-${slideIdx}` ? (
                        <Check size={14} className="text-emerald-400" />
                      ) : (
                        <Download size={14} />
                      )}
                      <span className="hidden sm:inline">Unduh</span>
                    </button>
                  )}
                  {item.sourceUrl && (
                    <button
                      type="button"
                      onClick={() => onCopy(item.id, item.sourceUrl)}
                      className="p-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                      aria-label="Salin link"
                      title="Salin link asli"
                    >
                      {copiedId === item.id ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEdit(item)}
                    className="p-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                    aria-label="Edit"
                    title="Edit item"
                  >
                    <Edit3 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    className="p-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-red-400 hover:text-red-300 hover:bg-red-950/40 cursor-pointer"
                    aria-label="Hapus"
                    title="Hapus item"
                  >
                    <Trash2 size={14} />
                  </button>
                  <TwoStepLinkButtons
                    itemId={item.id}
                    sourceUrl={item.sourceUrl}
                    armedId={armedLinkId}
                    onArm={onArmLink}
                    onDisarm={onDisarmLink}
                  />
                  </div>
                </div>
                {item.caption && (
                  <p className="text-[11px] sm:text-xs text-zinc-300 leading-relaxed whitespace-pre-line break-words max-h-14 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {item.caption}
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};

export default function SecretLockVault({ sessionMaterial, onExit }: SecretLockVaultProps) {
  const [stage, setStage] = useState<'loading' | 'setup_2fa' | 'verify_2fa' | 'unlocked'>('loading');
  const [totpSecret, setTotpSecret] = useState<string>('');
  const [items, setItems] = useState<SecretVaultItem[]>([]);
  const [codeInput, setCodeInput] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [failedAttempts, setFailedAttempts] = useState<number>(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Gallery & Fullscreen Feed UI states
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'all' | 'video' | 'image'>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [quickLinkInput, setQuickLinkInput] = useState<string>('');
  const [activeItem, setActiveItem] = useState<SecretVaultItem | null>(null);
  const [lightboxSlideIndex, setLightboxSlideIndex] = useState<number>(0);
  const [globalMuted, setGlobalMuted] = useState<boolean>(true);
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<SecretVaultItem | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [armedLinkId, setArmedLinkId] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadedKey, setDownloadedKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);
  const armTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const isFilePickerOpenRef = useRef<boolean>(false);
  const leaveExitTimerRef = useRef<number | null>(null);

  // Add / Edit form states
  const [primaryUrlInput, setPrimaryUrlInput] = useState<string>('');
  const [manualImageUrlsInput, setManualImageUrlsInput] = useState<string>('');
  const [showManualOptions, setShowManualOptions] = useState<boolean>(false);
  const [extractedMedia, setExtractedMedia] = useState<VaultMediaItem[]>([]);
  const [uploadedMedia, setUploadedMedia] = useState<VaultMediaItem[]>([]);
  const [isUploadingManual, setIsUploadingManual] = useState<boolean>(false);
  const [isUploadingVideo, setIsUploadingVideo] = useState<boolean>(false);
  const [previewSlideIndex, setPreviewSlideIndex] = useState<number>(0);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractError, setExtractError] = useState<string>('');
  const [resolvedPlatform, setResolvedPlatform] = useState<SocialPlatform | null>(null);
  const [resolvedAccount, setResolvedAccount] = useState<string>('');
  const [resolvedSourceUrl, setResolvedSourceUrl] = useState<string>('');
  const [titleInput, setTitleInput] = useState<string>('');
  const [captionInput, setCaptionInput] = useState<string>('');
  const [categoryInput, setCategoryInput] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastExtractedUrlRef = useRef<string>('');
  const extractAbortRef = useRef<AbortController | null>(null);
  const extractDebounceRef = useRef<number | null>(null);
  const autoRefreshedIdsRef = useRef<Set<string>>(new Set());
  const itemsRef = useRef<SecretVaultItem[]>(items);
  itemsRef.current = items;
  const inactivityRef = useRef<number | null>(null);

  const persistItems = useCallback(
    async (nextItems: SecretVaultItem[]) => {
      setItems(nextItems);
      if (totpSecret) {
        await saveEncryptedVault(sessionMaterial, {
          version: 1,
          totpSecret,
          items: nextItems,
          updatedAt: new Date().toISOString(),
        });
      }
    },
    [sessionMaterial, totpSecret]
  );

  // Refresh an existing vault item's media if legacy or expired CDN link
  const refreshItemFromSource = useCallback(
    async (item: SecretVaultItem) => {
      if (autoRefreshedIdsRef.current.has(item.id)) return;
      const targetSource = item.sourceUrl || item.imageUrl;
      if (!targetSource || !isAllowedSocialExtractUrl(targetSource)) return;
      autoRefreshedIdsRef.current.add(item.id);

      try {
        const res = await extractSocialPostMedia(targetSource);
        if (!res.ok || res.media.length === 0) return;
        const freshUrls = res.media.map((m) => m.url);
        const nextItems = itemsRef.current.map((it) => {
          if (it.id !== item.id) return it;
          return {
            ...it,
            imageUrl: freshUrls[0],
            imageUrls: freshUrls,
            media: res.media,
            platform: res.platform || it.platform,
            accountName: it.accountName || res.accountName,
            caption: it.caption || res.caption || '',
          };
        });
        await persistItems(nextItems);
        setActiveItem((prev) =>
          prev && prev.id === item.id
            ? {
                ...prev,
                imageUrl: freshUrls[0],
                imageUrls: freshUrls,
                media: res.media,
                caption: prev.caption || res.caption || '',
              }
            : prev
        );
      } catch {
        // Silent background fallback
      }
    },
    [persistItems]
  );

  const handleArmLink = (id: string) => {
    if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    setArmedLinkId(id);
    armTimerRef.current = window.setTimeout(() => {
      setArmedLinkId((prev) => (prev === id ? null : prev));
    }, 10_000);
  };

  const handleDisarmLink = () => {
    if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
    setArmedLinkId(null);
  };

  useEffect(() => {
    return () => {
      if (armTimerRef.current) window.clearTimeout(armTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (leaveExitTimerRef.current) window.clearTimeout(leaveExitTimerRef.current);
      if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);
      extractAbortRef.current?.abort();
      revokeAllVaultObjectUrls();
    };
  }, []);

  const showToast = useCallback((text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastMessage({ text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  const handleDownloadMedia = useCallback(
    async (media: VaultMediaItem, label: string, slideIndex: number, btnKey: string) => {
      if (downloadingKey === btnKey) return;
      setDownloadingKey(btnKey);
      try {
        const result = await downloadVaultMediaItem(media, label, slideIndex);
        if (result === 'ok') {
          setDownloadedKey(btnKey);
          showToast('Media berhasil diunduh.', 'ok');
          window.setTimeout(() => {
            setDownloadedKey((prev) => (prev === btnKey ? null : prev));
          }, 2000);
        } else if (result === 'hls_unsupported') {
          showToast(
            'Video ini berformat streaming (HLS). Klik "Putar di sumber asli" untuk mengunduhnya.',
            'warn'
          );
        } else {
          showToast('Gagal mengunduh media. Coba muat ulang atau buka postingan asli.', 'err');
        }
      } catch {
        showToast('Gagal mengunduh media.', 'err');
      } finally {
        setDownloadingKey((prev) => (prev === btnKey ? null : prev));
      }
    },
    [downloadingKey, showToast]
  );

  // Prevent search engine indexing while mounted
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    meta.setAttribute('data-secret-lock', 'true');
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  // Auto-exit Secret Lock to the website's Contact view (#contact) after 4s away (tab switch / minimize / leaving browser)
  useEffect(() => {
    if (stage === 'loading') return;

    const clearLeaveTimer = () => {
      if (leaveExitTimerRef.current) {
        window.clearTimeout(leaveExitTimerRef.current);
        leaveExitTimerRef.current = null;
      }
    };

    const triggerExitToContact = () => {
      clearLeaveTimer();
      revokeAllVaultObjectUrls();
      onExit();
      try {
        window.history.replaceState(null, '', '#contact');
      } catch {}
      window.dispatchEvent(new CustomEvent('forceChangeView', { detail: { view: 'contact' } }));
    };

    const scheduleExit = () => {
      if (isFilePickerOpenRef.current || leaveExitTimerRef.current) return;
      leaveExitTimerRef.current = window.setTimeout(triggerExitToContact, 4000);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        scheduleExit();
      } else {
        clearLeaveTimer();
      }
    };

    const onWindowBlur = () => {
      scheduleExit();
    };

    const onWindowFocus = () => {
      isFilePickerOpenRef.current = false;
      if (!document.hidden) {
        clearLeaveTimer();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);

    return () => {
      clearLeaveTimer();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
    };
  }, [stage, onExit]);

  // Auto-lock after 10 minutes of inactivity when unlocked
  useEffect(() => {
    if (stage !== 'unlocked') return;
    const resetTimer = () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      inactivityRef.current = window.setTimeout(() => {
        onExit();
      }, 10 * 60 * 1000);
    };
    resetTimer();
    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [stage, onExit]);

  // Load encrypted vault envelope strictly in memory
  useEffect(() => {
    let active = true;
    (async () => {
      const existing = await loadEncryptedVault(sessionMaterial);
      if (!active) return;
      if (existing && existing.totpSecret) {
        setTotpSecret(existing.totpSecret);
        setItems(existing.items);
        setStage('verify_2fa');
      } else {
        setTotpSecret(generateTotpSecretBase32());
        setItems([]);
        setStage('setup_2fa');
      }
    })();
    return () => {
      active = false;
    };
  }, [sessionMaterial]);

  // Warm Cache API in the background whenever unlocked so repeat visits reuse cached media & save quota
  useEffect(() => {
    if (stage !== 'unlocked' || items.length === 0) return;
    const controller = new AbortController();
    void warmSecretVaultMediaCache(items, controller.signal);
    return () => controller.abort();
  }, [stage, items]);

  // Upgrade legacy items that only stored a social post page URL
  useEffect(() => {
    if (stage !== 'unlocked') return;
    items.forEach((item) => {
      const media = getVaultItemMedia(item);
      if (media.length === 1 && isLikelySocialPostPageUrl(media[0].url)) {
        void refreshItemFromSource(item);
      }
    });
  }, [stage, items, refreshItemFromSource]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {}
  };

  const handleVerify2fa = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const now = Date.now();
    if (now < lockoutUntil) {
      const secs = Math.ceil((lockoutUntil - now) / 1000);
      setAuthError(`Terlalu banyak percobaan. Tunggu ${secs} detik.`);
      return;
    }

    const clean = codeInput.replace(/\D/g, '');
    if (clean.length !== 6) {
      setAuthError('Masukkan tepat 6 digit kode autentikasi.');
      return;
    }

    setIsVerifying(true);
    setAuthError('');
    try {
      const valid = await verifyTotpCode(totpSecret, clean, 1);
      if (!valid) {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        setCodeInput('');
        if (nextFails >= 5) {
          setLockoutUntil(Date.now() + 30_000);
          setAuthError('Kode salah 5 kali. Dikunci sementara selama 30 detik.');
        } else {
          setAuthError('Kode autentikasi tidak valid atau sudah kedaluwarsa.');
        }
        return;
      }

      if (stage === 'setup_2fa') {
        await saveEncryptedVault(sessionMaterial, {
          version: 1,
          totpSecret,
          items: [],
          updatedAt: new Date().toISOString(),
        });
      }

      setCodeInput('');
      setFailedAttempts(0);
      setAuthError('');
      setStage('unlocked');
    } finally {
      setIsVerifying(false);
    }
  };

  const runExtractUrl = useCallback(async (rawUrl: string, force = false) => {
    const safeUrl = sanitizeExternalUrl(rawUrl);
    if (!safeUrl) {
      setIsExtracting(false);
      setExtractError('Format URL tidak valid. Gunakan link diawali https:// atau http://.');
      return;
    }

    if (isDirectVideoUrl(safeUrl)) {
      lastExtractedUrlRef.current = safeUrl;
      setIsExtracting(false);
      setExtractError('');
      setFormError('');
      setResolvedSourceUrl(safeUrl);
      setResolvedPlatform((prev) => prev || 'website');
      setExtractedMedia([
        {
          type: 'video',
          url: safeUrl,
          format: isHlsVideoUrl(safeUrl) ? 'hls' : 'mp4',
        },
      ]);
      setPreviewSlideIndex(0);
      return;
    }

    if (!isAllowedSocialExtractUrl(safeUrl)) {
      setIsExtracting(false);
      setExtractedMedia([]);
      setExtractError(
        'Domain tidak didukung. Gunakan link instagram.com, threads.net, threads.com, x.com, twitter.com, atau link video langsung (.mp4/.m3u8).'
      );
      setShowManualOptions(true);
      return;
    }

    if (!force && lastExtractedUrlRef.current === safeUrl) return;
    lastExtractedUrlRef.current = safeUrl;

    extractAbortRef.current?.abort();
    const controller = new AbortController();
    extractAbortRef.current = controller;

    setIsExtracting(true);
    setExtractError('');
    setFormError('');

    try {
      const result = await extractSocialPostMedia(safeUrl, controller.signal);
      if (controller.signal.aborted) return;

      const parsedFallback = parseSocialSourceUrl(result.sourceUrl || safeUrl);
      setResolvedPlatform(result.platform || parsedFallback?.platform || null);
      setResolvedAccount(result.accountName || parsedFallback?.accountName || '');
      if (result.caption) {
        setCaptionInput((prev) => (prev && editingItem ? prev : result.caption));
      }
      if (result.sourceUrl) setResolvedSourceUrl(result.sourceUrl);

      if (result.ok && result.media.length > 0) {
        setExtractedMedia(result.media);
        setPreviewSlideIndex(0);
        setExtractError('');
      } else {
        setExtractedMedia([]);
        setExtractError(
          result.error ||
            'Tidak ada varian video (MP4 maupun HLS) atau gambar yang ditemukan pada postingan ini.'
        );
        setShowManualOptions(true);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setExtractedMedia([]);
      setExtractError(
        'Gagal mengambil media dari server. Coba klik "Ambil Ulang", unggah video manual, atau tempel link video langsung.'
      );
      setShowManualOptions(true);
    } finally {
      if (!controller.signal.aborted) {
        setIsExtracting(false);
      }
    }
  }, [editingItem]);

  // Auto-extract debounced when typing in URL input
  useEffect(() => {
    if (!isAddOpen) return;
    if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);

    const trimmed = primaryUrlInput.trim();
    if (!trimmed) {
      extractAbortRef.current?.abort();
      setIsExtracting(false);
      setExtractError('');
      lastExtractedUrlRef.current = '';
      if (!editingItem) {
        setExtractedMedia([]);
        setResolvedPlatform(null);
        setResolvedAccount('');
        setResolvedSourceUrl('');
      }
      return;
    }

    if (editingItem && sanitizeExternalUrl(trimmed) === lastExtractedUrlRef.current) return;

    extractDebounceRef.current = window.setTimeout(() => {
      void runExtractUrl(trimmed);
    }, 350);

    return () => {
      if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);
    };
  }, [primaryUrlInput, isAddOpen, editingItem, runExtractUrl]);

  const handlePrimaryUrlPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text')?.trim();
    if (!pasted) return;
    if (extractDebounceRef.current) window.clearTimeout(extractDebounceRef.current);
    setPrimaryUrlInput(pasted);
    void runExtractUrl(pasted, true);
  };

  const handleManualFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    isFilePickerOpenRef.current = false;
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setIsUploadingManual(true);
    setFormError('');
    try {
      const processed: VaultMediaItem[] = [];
      for (const file of files.slice(0, 10)) {
        const mediaItem = await compressUploadedImageFile(file);
        processed.push(mediaItem);
      }
      setUploadedMedia((prev) => [...prev, ...processed]);
      setExtractError('');
    } catch (err: any) {
      setFormError(err?.message || 'Gagal mengunggah gambar. Gunakan file JPG, PNG, WebP, atau GIF.');
    } finally {
      setIsUploadingManual(false);
    }
  };

  const handleManualVideoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    isFilePickerOpenRef.current = false;
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setIsUploadingVideo(true);
    setFormError('');
    try {
      const processed: VaultMediaItem[] = [];
      for (const file of files.slice(0, 5)) {
        const mediaItem = await saveLocalVideoFile(file);
        processed.push(mediaItem);
      }
      setUploadedMedia((prev) => [...prev, ...processed]);
      setExtractError('');
      showToast(`${processed.length} video disimpan di penyimpanan lokal terisolasi.`, 'ok');
    } catch (err: any) {
      setFormError(
        err?.message || 'Gagal mengunggah video. Gunakan file MP4, WebM, MOV, atau M4V (maks. 500 MB).'
      );
    } finally {
      setIsUploadingVideo(false);
    }
  };

  // Combine extracted media + uploaded screenshots/videos + optional direct media URLs
  const previewMedia = useMemo<VaultMediaItem[]>(() => {
    const manualList: VaultMediaItem[] = manualImageUrlsInput
      .split(/\r?\n|,/)
      .map((line) => sanitizeExternalUrl(line.trim()))
      .filter((u): u is string => Boolean(u))
      .map((url) => {
        const isVideo = isDirectVideoUrl(url);
        return {
          type: isVideo ? ('video' as const) : ('image' as const),
          url,
          ...(isVideo ? { format: isHlsVideoUrl(url) ? ('hls' as const) : ('mp4' as const) } : {}),
        };
      });

    const combined = [...extractedMedia, ...uploadedMedia, ...manualList];
    const seen = new Set<string>();
    const unique: VaultMediaItem[] = [];
    for (const item of combined) {
      if (!item.url || seen.has(item.url)) continue;
      seen.add(item.url);
      unique.push(item);
    }
    return unique;
  }, [extractedMedia, uploadedMedia, manualImageUrlsInput]);

  const handleRemovePreviewSlide = (idx: number) => {
    const target = previewMedia[idx];
    if (!target) return;
    if (extractedMedia.some((m) => m.url === target.url)) {
      setExtractedMedia((prev) => prev.filter((m) => m.url !== target.url));
    } else if (uploadedMedia.some((m) => m.url === target.url)) {
      setUploadedMedia((prev) => prev.filter((m) => m.url !== target.url));
    } else {
      setManualImageUrlsInput((prev) =>
        prev
          .split(/\r?\n/)
          .filter((line) => sanitizeExternalUrl(line.trim()) !== target.url)
          .join('\n')
      );
    }
  };

  const openAddModal = (initialUrl = '') => {
    extractAbortRef.current?.abort();
    lastExtractedUrlRef.current = '';
    setEditingItem(null);
    setPrimaryUrlInput(initialUrl);
    setManualImageUrlsInput('');
    setShowManualOptions(false);
    setExtractedMedia([]);
    setUploadedMedia([]);
    setPreviewSlideIndex(0);
    setIsExtracting(false);
    setExtractError('');
    setResolvedPlatform(null);
    setResolvedAccount('');
    setResolvedSourceUrl('');
    setTitleInput('');
    setCaptionInput('');
    setCategoryInput(categoryFilter !== 'all' ? categoryFilter : '');
    setNoteInput('');
    setFormError('');
    setIsAddOpen(true);
    if (initialUrl.trim()) {
      void runExtractUrl(initialUrl.trim(), true);
    }
  };

  const openEditModal = (item: SecretVaultItem) => {
    const sourceItem = itemsRef.current.find((it) => it.id === item.id) || item;
    extractAbortRef.current?.abort();
    const existingMedia = getVaultItemMedia(sourceItem);
    const nonPostMedia = existingMedia.filter((m) => !isLikelySocialPostPageUrl(m.url));
    const uploadedExisting = nonPostMedia.filter(
      (m) => isSafeRasterDataUrl(m.url) || isLocalVideoRefUrl(m.url)
    );
    const remoteExisting = nonPostMedia.filter(
      (m) => !isSafeRasterDataUrl(m.url) && !isLocalVideoRefUrl(m.url)
    );

    lastExtractedUrlRef.current = sanitizeExternalUrl(sourceItem.sourceUrl) || '';
    setEditingItem(sourceItem);
    setPrimaryUrlInput(sourceItem.sourceUrl || '');
    setManualImageUrlsInput('');
    setShowManualOptions(uploadedExisting.length > 0);
    setExtractedMedia(remoteExisting);
    setUploadedMedia(uploadedExisting);
    setPreviewSlideIndex(0);
    setIsExtracting(false);
    setExtractError('');
    setResolvedPlatform(sourceItem.platform);
    setResolvedAccount(sourceItem.accountName || '');
    setResolvedSourceUrl(sourceItem.sourceUrl);
    setTitleInput(sourceItem.title || '');
    setCaptionInput(sourceItem.caption || '');
    setCategoryInput(sourceItem.category || '');
    setNoteInput(sourceItem.note || '');
    setFormError('');
    setActiveItem(null);
    setIsAddOpen(true);

    if (nonPostMedia.length === 0 && isAllowedSocialExtractUrl(sourceItem.sourceUrl || sourceItem.imageUrl)) {
      void runExtractUrl(sourceItem.sourceUrl || sourceItem.imageUrl, true);
    }
  };

  const handleQuickBarSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickLinkInput.trim();
    if (!trimmed) {
      openAddModal('');
      return;
    }
    setQuickLinkInput('');
    openAddModal(trimmed);
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const rawPrimary = primaryUrlInput.trim();
    const safeSource = sanitizeExternalUrl(resolvedSourceUrl || rawPrimary) || '';

    if (rawPrimary && !safeSource) {
      setFormError('Format link tidak valid. Gunakan link diawali https:// atau http://.');
      return;
    }

    if (
      rawPrimary &&
      !isAllowedSocialExtractUrl(safeSource) &&
      !isDirectVideoUrl(safeSource) &&
      previewMedia.length === 0
    ) {
      setFormError(
        'Domain tidak didukung. Gunakan link instagram.com, threads.net, threads.com, x.com, twitter.com, link video langsung (.mp4/.m3u8), atau unggah media secara manual.'
      );
      return;
    }

    let finalMedia = previewMedia;
    let finalPlatform: SocialPlatform | null = resolvedPlatform;
    let finalAccount = resolvedAccount;
    let finalCaption = captionInput.trim();

    if (finalMedia.length === 0 && safeSource && isAllowedSocialExtractUrl(safeSource) && !isExtracting) {
      setIsExtracting(true);
      try {
        const res = await extractSocialPostMedia(safeSource);
        if (res.ok && res.media.length > 0) {
          finalMedia = res.media;
          finalPlatform = res.platform;
          finalAccount = finalAccount || res.accountName;
          if (!finalCaption && res.caption) finalCaption = res.caption;
        }
      } catch {
        // handled below
      } finally {
        setIsExtracting(false);
      }
    }

    if (finalMedia.length === 0) {
      setFormError(
        'Belum ada gambar atau video yang bisa disimpan. Tempel link postingan publik yang valid atau unggah gambar/screenshot secara manual.'
      );
      setShowManualOptions(true);
      return;
    }

    const parsed = safeSource ? parseSocialSourceUrl(safeSource) : null;
    const platform = finalPlatform || parsed?.platform || 'website';
    const hostname =
      parsed?.hostname ||
      (() => {
        if (!safeSource) return 'lokal';
        try {
          return new URL(safeSource).hostname.replace(/^www\./i, '');
        } catch {
          return 'lokal';
        }
      })();

    const mediaUrls = finalMedia.map((m) => m.url);
    const newItem: SecretVaultItem = {
      id: editingItem ? editingItem.id : `sl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      imageUrl: mediaUrls[0],
      imageUrls: mediaUrls,
      media: finalMedia,
      sourceUrl: safeSource,
      platform,
      accountName: finalAccount || parsed?.accountName || hostname,
      hostname,
      title: titleInput.trim(),
      caption: finalCaption,
      category: categoryInput.trim(),
      note: noteInput.trim(),
      createdAt: editingItem ? editingItem.createdAt : new Date().toISOString(),
    };

    const nextItems = editingItem
      ? items.map((it) => (it.id === editingItem.id ? newItem : it))
      : [newItem, ...items];

    try {
      await persistItems(nextItems);
      setIsAddOpen(false);
    } catch {
      setFormError(
        'Penyimpanan lokal penuh. Coba kurangi jumlah gambar yang diunggah secara manual atau hapus beberapa item lama.'
      );
    }
  };

  const handleDeleteItem = async (id: string) => {
    const target = items.find((it) => it.id === id);
    if (target) {
      for (const m of getVaultItemMedia(target)) {
        if (isLocalVideoRefUrl(m.url)) {
          void deleteLocalVideoFile(m.url);
        }
      }
    }
    const nextItems = items.filter((it) => it.id !== id);
    if (activeItem?.id === id) setActiveItem(null);
    await persistItems(nextItems);
  };

  const handleResetVault = () => {
    destroyStoredVault();
    setItems([]);
    setConfirmReset(false);
    onExit();
  };

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      const cat = (it.category || '').trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((it) => {
      if (categoryFilter !== 'all' && (it.category || '').trim() !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (it.title || '').toLowerCase().includes(q) ||
        (it.caption || '').toLowerCase().includes(q) ||
        (it.accountName || '').toLowerCase().includes(q) ||
        (it.category || '').toLowerCase().includes(q) ||
        (it.note || '').toLowerCase().includes(q) ||
        (it.sourceUrl || '').toLowerCase().includes(q) ||
        PLATFORM_LABELS[it.platform].toLowerCase().includes(q)
      );
    });
  }, [items, categoryFilter, searchTerm]);

  // Separate video and image media cleanly (mixed carousels are split by slide type while keeping real item ID)
  const { videoDisplayItems, imageDisplayItems } = useMemo(() => {
    const videos: SecretVaultItem[] = [];
    const images: SecretVaultItem[] = [];

    for (const it of filteredItems) {
      const allMedia = getVaultItemMedia(it);
      const vMedia = allMedia.filter((m) => m.type === 'video');
      const iMedia = allMedia.filter((m) => m.type === 'image');

      if (vMedia.length > 0) {
        videos.push(
          iMedia.length === 0
            ? it
            : {
                ...it,
                imageUrl: vMedia[0].url,
                imageUrls: vMedia.map((m) => m.url),
                media: vMedia,
              }
        );
      }
      if (iMedia.length > 0) {
        images.push(
          vMedia.length === 0
            ? it
            : {
                ...it,
                imageUrl: iMedia[0].url,
                imageUrls: iMedia.map((m) => m.url),
                media: iMedia,
              }
        );
      }
    }

    return { videoDisplayItems: videos, imageDisplayItems: images };
  }, [filteredItems]);

  const activeFeedItems = useMemo(() => {
    if (mediaTypeFilter === 'video') return videoDisplayItems;
    if (mediaTypeFilter === 'image') return imageDisplayItems;
    return [...videoDisplayItems, ...imageDisplayItems];
  }, [mediaTypeFilter, videoDisplayItems, imageDisplayItems]);

  const otpAuthUri = totpSecret ? buildOtpAuthUri(totpSecret) : '';

  if (stage === 'loading') {
    return (
      <div className="fixed inset-0 z-[200000] bg-zinc-950 text-zinc-400 flex items-center justify-center font-mono text-xs tracking-widest uppercase">
        Memuat Ruang Terisolasi...
      </div>
    );
  }

  if (stage === 'setup_2fa' || stage === 'verify_2fa') {
    return (
      <div className="fixed inset-0 z-[200000] bg-zinc-950 text-white flex items-center justify-center p-4 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-zinc-900/90 border border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-2xl"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                <ShieldCheck size={20} className="text-emerald-400" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  {stage === 'setup_2fa' ? 'Aktivasi Autentikasi 2FA' : 'Verifikasi Kode Autentikasi'}
                </h2>
                <p className="text-[11px] font-mono text-zinc-400 uppercase tracking-widest">
                  Ruang Terisolasi
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              aria-label="Kunci & Keluar"
            >
              <X size={18} />
            </button>
          </div>

          {stage === 'setup_2fa' ? (
            <div className="mb-5 space-y-3 text-xs text-zinc-300 leading-relaxed">
              <p>
                Hubungkan kunci autentikasi di bawah ke aplikasi{' '}
                <span className="font-semibold text-white">Google Authenticator</span> dengan akun{' '}
                <span className="font-mono text-emerald-300 break-all">{SECRET_LOCK_TOTP_ACCOUNT}</span>.
              </p>

              <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                  Akun Google Authenticator
                </div>
                <div className="text-xs font-mono font-semibold text-white break-all">
                  {SECRET_LOCK_TOTP_ACCOUNT}
                </div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 pt-1">
                  Kunci Setup Manual (Base32)
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="text-xs sm:text-sm font-mono font-semibold text-emerald-300 break-all tracking-wider select-all">
                    {totpSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('totp-key', totpSecret)}
                    className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors cursor-pointer shrink-0"
                    aria-label="Salin kunci setup"
                  >
                    {copiedId === 'totp-key' ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>
                {otpAuthUri && (
                  <a
                    href={otpAuthUri}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400 hover:text-emerald-300 underline underline-offset-2 pt-1"
                  >
                    <KeyRound size={12} />
                    <span>Buka langsung di Google Authenticator</span>
                  </a>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Kode 6 digit dihasilkan langsung secara offline oleh aplikasi Google Authenticator pada akun tersebut (tidak dikirim lewat email).
              </p>
            </div>
          ) : (
            <p className="text-xs text-zinc-400 leading-relaxed mb-5">
              Masukkan 6 digit kode aktif dari <span className="text-zinc-200 font-medium">Google Authenticator</span> akun{' '}
              <span className="font-mono text-emerald-300 break-all">{SECRET_LOCK_TOTP_ACCOUNT}</span> untuk membuka akses.
            </p>
          )}

          <form onSubmit={handleVerify2fa} autoComplete="off" className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-widest text-zinc-400 mb-2">
                Kode Autentikasi (6 Digit)
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                name="sl_otp_code"
                autoComplete="one-time-code"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                autoFocus
                className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-4 py-3.5 text-center text-xl font-mono font-bold tracking-[0.45em] text-white outline-none transition-colors"
              />
            </div>

            {authError && (
              <div className="flex items-start gap-2 text-xs text-red-300 bg-red-950/50 border border-red-900/60 px-3.5 py-2.5 rounded-xl">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying || codeInput.length !== 6}
              className="w-full bg-white text-black hover:bg-zinc-200 disabled:opacity-40 py-3.5 px-5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Lock size={14} />
              <span>
                {isVerifying
                  ? 'Memverifikasi...'
                  : stage === 'setup_2fa'
                  ? 'Aktifkan & Buka Ruang'
                  : 'Verifikasi & Buka'}
              </span>
            </button>

            <button
              type="button"
              onClick={onExit}
              className="w-full py-2.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              Batal & Kembali
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200000] bg-zinc-950 text-white overflow-y-auto">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
              <Lock size={15} className="text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">Secret Lock</h1>
              <span className="block text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
                {items.length} tersimpan · terenkripsi lokal
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {filteredItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setLightboxSlideIndex(0);
                  setActiveItem(filteredItems[0]);
                }}
                title="Mode layar penuh & scroll feed"
                aria-label="Mode layar penuh & scroll feed"
                className="inline-flex items-center gap-1.5 border border-zinc-700 hover:bg-zinc-800 text-zinc-200 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                <Maximize2 size={13} />
                <span className="hidden sm:inline">Layar Penuh</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openAddModal('')}
              className="inline-flex items-center gap-1.5 bg-white text-black hover:bg-zinc-200 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span className="hidden sm:inline">Tambah Media</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="p-2 rounded-xl border border-zinc-800 text-zinc-400 hover:text-red-300 hover:border-red-900/60 transition-colors cursor-pointer"
              title="Reset Vault & 2FA"
              aria-label="Reset Vault & 2FA"
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 border border-zinc-700 hover:bg-zinc-800 text-zinc-200 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <Lock size={13} />
              <span>Kunci</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
        {/* Inline "Tempel link postingan" Quick Form */}
        <form
          onSubmit={handleQuickBarSubmit}
          autoComplete="off"
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <input
            type="url"
            value={quickLinkInput}
            onChange={(e) => setQuickLinkInput(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData?.getData('text')?.trim();
              if (pasted) {
                e.preventDefault();
                openAddModal(pasted);
              }
            }}
            placeholder="Tempel link postingan Instagram, Threads, atau Twitter/X..."
            className="flex-1 min-w-0 bg-zinc-900/90 border border-zinc-800 focus:border-zinc-500 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none transition-colors"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-bold transition-colors cursor-pointer shrink-0"
          >
            <Plus size={14} />
            <span>Ambil Media</span>
          </button>
        </form>

        {/* Media Type Split (Semua / Video / Gambar), Category Filter & Search */}
        <div className="space-y-3 border-b border-zinc-800/70 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setMediaTypeFilter('all')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                  mediaTypeFilter === 'all'
                    ? 'bg-white text-black border-white'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white hover:border-zinc-700'
                }`}
              >
                <span>Semua ({videoDisplayItems.length + imageDisplayItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setMediaTypeFilter('video')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                  mediaTypeFilter === 'video'
                    ? 'bg-white text-black border-white'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white hover:border-zinc-700'
                }`}
              >
                <Film size={13} />
                <span>Video ({videoDisplayItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setMediaTypeFilter('image')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                  mediaTypeFilter === 'image'
                    ? 'bg-white text-black border-white'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white hover:border-zinc-700'
                }`}
              >
                <ImageIcon size={13} />
                <span>Gambar ({imageDisplayItems.length})</span>
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari caption, judul, akun..."
                className="w-full bg-zinc-900 border border-zinc-800 focus:border-zinc-600 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 outline-none transition-colors"
              />
            </div>
          </div>

          {availableCategories.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                  categoryFilter === 'all'
                    ? 'bg-zinc-100 text-black border-zinc-100'
                    : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
                }`}
              >
                Semua Kategori
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                    categoryFilter === cat
                      ? 'bg-zinc-100 text-black border-zinc-100'
                      : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Separated Video & Image Masonry Sections — Pure rounded media with caption directly underneath */}
        {activeFeedItems.length === 0 ? (
          <div className="py-20 text-center border border-dashed border-zinc-800 rounded-3xl px-4">
            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-zinc-900 flex items-center justify-center text-zinc-500">
              <Plus size={20} />
            </div>
            <p className="text-sm font-medium text-zinc-300">
              {items.length === 0
                ? 'Belum ada media tersimpan'
                : mediaTypeFilter === 'video'
                ? 'Belum ada video yang cocok'
                : mediaTypeFilter === 'image'
                ? 'Belum ada gambar yang cocok'
                : 'Tidak ada hasil yang cocok'}
            </p>
            <p className="text-xs text-zinc-500 mt-1 mb-5">
              Tempel link postingan dari Instagram, Threads, atau Twitter/X — atau unggah gambar manual.
            </p>
            {items.length === 0 && (
              <button
                type="button"
                onClick={() => openAddModal('')}
                className="inline-flex items-center gap-1.5 bg-white text-black hover:bg-zinc-200 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>Tambah Media Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {(mediaTypeFilter === 'all' || mediaTypeFilter === 'video') && videoDisplayItems.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-zinc-200">
                  <Film size={15} className="text-emerald-400" />
                  <h2 className="text-xs sm:text-sm font-bold tracking-wide uppercase">
                    Video
                  </h2>
                  <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                    ({videoDisplayItems.length})
                  </span>
                </div>
                <div className="columns-2 sm:columns-3 lg:columns-4 gap-3 sm:gap-4 space-y-4">
                  {videoDisplayItems.map((item) => {
                    const cardMedia = getVaultItemMedia(item);
                    const original = items.find((orig) => orig.id === item.id) || item;
                    return (
                      <article
                        key={`vid-${item.id}`}
                        onClick={() => {
                          setLightboxSlideIndex(0);
                          setActiveItem(item);
                        }}
                        className="group relative break-inside-avoid cursor-pointer bg-transparent"
                      >
                        <div className="rounded-2xl overflow-hidden bg-transparent">
                          <VaultMediaCarousel
                            media={cardMedia}
                            altPrefix={item.title || item.caption || item.accountName || 'Video'}
                            sourceUrl={item.sourceUrl}
                            compact
                            hoverZoom
                            autoplayInView
                            isPostActive={!activeItem && !isAddOpen}
                            isMuted={globalMuted}
                            onToggleMute={() => setGlobalMuted((m) => !m)}
                            onFullscreen={() => {
                              setLightboxSlideIndex(0);
                              setActiveItem(item);
                            }}
                            downloadKeyPrefix={`vid-card-${item.id}`}
                            downloadingKey={downloadingKey}
                            downloadedKey={downloadedKey}
                            onDownloadSlide={(m, idx, btnKey) => {
                              void handleDownloadMedia(
                                m,
                                item.title || item.accountName || item.category || 'video',
                                idx,
                                btnKey
                              );
                            }}
                            interactiveVideo={false}
                            onSlideClick={(idx) => {
                              setLightboxSlideIndex(idx);
                              setActiveItem(item);
                            }}
                            onExpiredOrBroken={() => {
                              void refreshItemFromSource(original);
                            }}
                          />
                        </div>
                        {item.caption && (
                          <p className="mt-2 px-0.5 text-[11px] sm:text-xs text-zinc-300 leading-relaxed line-clamp-3 whitespace-pre-line break-words">
                            {item.caption}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {(mediaTypeFilter === 'all' || mediaTypeFilter === 'image') && imageDisplayItems.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-zinc-200">
                  <ImageIcon size={15} className="text-sky-400" />
                  <h2 className="text-xs sm:text-sm font-bold tracking-wide uppercase">
                    Gambar
                  </h2>
                  <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                    ({imageDisplayItems.length})
                  </span>
                </div>
                <div className="columns-2 sm:columns-3 lg:columns-4 gap-3 sm:gap-4 space-y-4">
                  {imageDisplayItems.map((item) => {
                    const cardMedia = getVaultItemMedia(item);
                    const original = items.find((orig) => orig.id === item.id) || item;
                    return (
                      <article
                        key={`img-${item.id}`}
                        onClick={() => {
                          setLightboxSlideIndex(0);
                          setActiveItem(item);
                        }}
                        className="group relative break-inside-avoid cursor-pointer bg-transparent"
                      >
                        <div className="rounded-2xl overflow-hidden bg-transparent">
                          <VaultMediaCarousel
                            media={cardMedia}
                            altPrefix={item.title || item.caption || item.accountName || 'Gambar'}
                            sourceUrl={item.sourceUrl}
                            compact
                            hoverZoom
                            autoplayInView={false}
                            isPostActive={!activeItem && !isAddOpen}
                            isMuted={globalMuted}
                            onFullscreen={() => {
                              setLightboxSlideIndex(0);
                              setActiveItem(item);
                            }}
                            downloadKeyPrefix={`img-card-${item.id}`}
                            downloadingKey={downloadingKey}
                            downloadedKey={downloadedKey}
                            onDownloadSlide={(m, idx, btnKey) => {
                              void handleDownloadMedia(
                                m,
                                item.title || item.accountName || item.category || 'gambar',
                                idx,
                                btnKey
                              );
                            }}
                            interactiveVideo={false}
                            onSlideClick={(idx) => {
                              setLightboxSlideIndex(idx);
                              setActiveItem(item);
                            }}
                            onExpiredOrBroken={() => {
                              void refreshItemFromSource(original);
                            }}
                          />
                        </div>
                        {item.caption && (
                          <p className="mt-2 px-0.5 text-[11px] sm:text-xs text-zinc-300 leading-relaxed line-clamp-3 whitespace-pre-line break-words">
                            {item.caption}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Add / Edit Modal */}
      <AnimatePresence>
        {isAddOpen && (
          <div
            onClick={() => setIsAddOpen(false)}
            className="fixed inset-0 z-[200010] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-base font-bold">
                  {editingItem ? 'Edit Media Tersimpan' : 'Tempel Link Postingan'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                  aria-label="Tutup"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveItem} autoComplete="off" className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Link Postingan (Instagram, Threads, Twitter/X)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={primaryUrlInput}
                      onChange={(e) => setPrimaryUrlInput(e.target.value)}
                      onPaste={handlePrimaryUrlPaste}
                      placeholder="https://www.instagram.com/p/..."
                      autoFocus
                      className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none"
                    />
                    {primaryUrlInput.trim() && (
                      <button
                        type="button"
                        onClick={() => void runExtractUrl(primaryUrlInput.trim(), true)}
                        disabled={isExtracting}
                        title="Ambil ulang media dari link"
                        aria-label="Ambil ulang media dari link"
                        className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-700 hover:border-white text-zinc-300 hover:text-white disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                      >
                        <RefreshCw size={15} className={isExtracting ? 'animate-spin' : ''} />
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-1.5">
                    Hanya gambar/video murni yang diambil — tanpa header akun, caption, atau layout media sosial.
                  </p>
                </div>

                {/* Pure Media Preview */}
                {(isExtracting || previewMedia.length > 0 || extractError) && (
                  <div className="space-y-2">
                    {isExtracting ? (
                      <div className="rounded-2xl bg-zinc-950 py-10 px-4 flex flex-col items-center justify-center gap-2.5 text-center">
                        <Loader2 size={22} className="animate-spin text-zinc-200" />
                        <span className="text-xs text-zinc-300">
                          Mengambil media dari postingan...
                        </span>
                      </div>
                    ) : previewMedia.length > 0 ? (
                      <VaultMediaCarousel
                        media={previewMedia}
                        altPrefix="Pratinjau"
                        sourceUrl={resolvedSourceUrl || primaryUrlInput.trim()}
                        maxViewportHeightClass="max-h-[55vh]"
                        interactiveVideo
                        isMuted={globalMuted}
                        onToggleMute={() => setGlobalMuted((m) => !m)}
                        activeIndex={previewSlideIndex}
                        onIndexChange={setPreviewSlideIndex}
                        showThumbStrip={previewMedia.length > 1}
                        onRemoveSlide={handleRemovePreviewSlide}
                      />
                    ) : null}

                    {extractError && !isExtracting && (
                      <div className="flex items-start gap-2 px-3.5 py-3 rounded-xl border border-amber-500/30 bg-amber-950/30 text-[11px] text-amber-200 leading-relaxed">
                        <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-400" />
                        <span>{extractError}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Manual Upload (Image & Video) / Direct .mp4 URL Fallback */}
                <div className="space-y-2.5 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    onChange={(e) => void handleManualFileUpload(e)}
                    className="hidden"
                  />
                  <input
                    ref={videoFileInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/x-m4v"
                    multiple
                    onChange={(e) => void handleManualVideoUpload(e)}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        isFilePickerOpenRef.current = true;
                        fileInputRef.current?.click();
                      }}
                      disabled={isUploadingManual || isUploadingVideo}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
                    >
                      {isUploadingManual ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Upload size={13} />
                      )}
                      <span>Unggah Gambar / Screenshot</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        isFilePickerOpenRef.current = true;
                        videoFileInputRef.current?.click();
                      }}
                      disabled={isUploadingManual || isUploadingVideo}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
                    >
                      {isUploadingVideo ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Film size={13} />
                      )}
                      <span>Unggah video manual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowManualOptions((v) => !v)}
                      className="text-[11px] font-medium text-zinc-400 hover:text-white underline underline-offset-2 cursor-pointer"
                    >
                      {showManualOptions
                        ? 'Sembunyikan URL manual'
                        : 'Tempel link video langsung (.mp4)'}
                    </button>
                  </div>

                  {showManualOptions && (
                    <textarea
                      rows={3}
                      value={manualImageUrlsInput}
                      onChange={(e) => setManualImageUrlsInput(e.target.value)}
                      placeholder={'Tempel URL video (.mp4 / .m3u8) atau gambar langsung (satu per baris):\nhttps://.../video.mp4'}
                      className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 outline-none resize-none font-mono"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Nama Akun Media Sosial <span className="text-zinc-500">(terisi otomatis)</span>
                  </label>
                  <input
                    type="text"
                    value={resolvedAccount}
                    onChange={(e) => setResolvedAccount(e.target.value)}
                    placeholder="@namaakun"
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-emerald-300 placeholder-zinc-500 outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Caption Konten <span className="text-zinc-500">(terisi otomatis, tampil di bawah thumbnail)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={captionInput}
                    onChange={(e) => setCaptionInput(e.target.value)}
                    placeholder="Caption postingan akan terisi otomatis saat link ditempel..."
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Judul <span className="text-zinc-500">(opsional)</span>
                    </label>
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder="Judul singkat"
                      className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Kategori <span className="text-zinc-500">(opsional)</span>
                    </label>
                    <input
                      type="text"
                      list="secret-lock-categories"
                      value={categoryInput}
                      onChange={(e) => setCategoryInput(e.target.value)}
                      placeholder="Contoh: Fetish"
                      className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none"
                    />
                    <datalist id="secret-lock-categories">
                      {availableCategories.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Catatan <span className="text-zinc-500">(opsional)</span>
                  </label>
                  <textarea
                    rows={2}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Catatan pribadi..."
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none resize-none"
                  />
                </div>

                {formError && (
                  <p className="text-xs text-red-300 bg-red-950/50 border border-red-900/60 px-3 py-2 rounded-xl">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAddOpen(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isExtracting || isUploadingManual || isUploadingVideo}
                    className="px-5 py-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {isExtracting && <Loader2 size={13} className="animate-spin" />}
                    <span>{editingItem ? 'Simpan Perubahan' : 'Simpan'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Fullscreen Vertical Snap-Scroll Feed Viewer */}
      <AnimatePresence>
        {activeItem && (
          <VaultVerticalFeedModal
            items={activeFeedItems.length > 0 ? activeFeedItems : filteredItems}
            initialItemId={activeItem.id}
            initialMediaType={getVaultItemMedia(activeItem)[0]?.type}
            initialSlideIndex={lightboxSlideIndex}
            isMuted={globalMuted}
            copiedId={copiedId}
            armedLinkId={armedLinkId}
            downloadingKey={downloadingKey}
            downloadedKey={downloadedKey}
            onToggleMute={() => setGlobalMuted((m) => !m)}
            onClose={() => setActiveItem(null)}
            onCopy={handleCopy}
            onDownload={(media, label, slideIndex, btnKey) => {
              void handleDownloadMedia(media, label, slideIndex, btnKey);
            }}
            onEdit={openEditModal}
            onDelete={(id) => void handleDeleteItem(id)}
            onArmLink={handleArmLink}
            onDisarmLink={handleDisarmLink}
            onRefreshItem={(it) => void refreshItemFromSource(it)}
          />
        )}
      </AnimatePresence>

      {/* Reset Vault Confirmation */}
      <AnimatePresence>
        {confirmReset && (
          <div
            onClick={() => setConfirmReset(false)}
            className="fixed inset-0 z-[200020] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-4"
            >
              <h3 className="text-base font-bold text-white">Reset Vault & Kunci 2FA?</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Seluruh item tersimpan di perangkat ini dan kunci autentikasi 2FA saat ini akan dihapus permanen.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-4 py-2 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleResetVault}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                >
                  Hapus & Reset
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Non-blocking Toast Notice */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[200030] px-4 py-2.5 rounded-xl text-xs font-medium shadow-xl border backdrop-blur-md pointer-events-none ${
              toastMessage.tone === 'ok'
                ? 'bg-zinc-900/95 border-emerald-500/40 text-emerald-300'
                : toastMessage.tone === 'warn'
                ? 'bg-amber-950/95 border-amber-500/40 text-amber-200'
                : 'bg-red-950/95 border-red-500/40 text-red-200'
            }`}
          >
            {toastMessage.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
