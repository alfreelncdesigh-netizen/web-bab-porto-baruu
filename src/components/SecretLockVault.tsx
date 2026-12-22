import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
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
  Pencil,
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
  Pause,
  ImageOff,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Download,
  Film,
  Image as ImageIcon,
  MessageCircle,
  Heart,
  Link2,
  ArrowLeft,
} from 'lucide-react';
import Hls from 'hls.js';
import {
  type SecretVaultItem,
  type SocialPlatform,
  type VaultCommentItem,
  type VaultMediaItem,
  buildSocialHlsProxyUrl,
  buildSocialProxyUrl,
  buildSocialVideoProxyUrl,
  cacheSingleVaultMediaUrl,
  clearPendingTotpSecret,
  compressUploadedImageFile,
  computeTotpRemainingSeconds,
  decryptVaultPayload,
  deleteLocalVideoFile,
  destroyStoredVault,
  downloadVaultMediaItem,
  extractSocialPostMedia,
  fetchBackendEncryptedVault,
  getCachedMediaObjectUrl,
  getLocalVideoObjectUrl,
  getTotpClockOffsetMs,
  getVaultItemMedia,
  isAllowedSocialExtractUrl,
  isDirectVideoUrl,
  isHlsVideoUrl,
  isLikelySocialPostPageUrl,
  isLocalVideoRefUrl,
  isSafeRasterDataUrl,
  isSocialCdnNeedingProxy,
  isSocialCdnProxyEligible,
  isVaultBackendMigrated,
  isVaultLocalDirty,
  loadEncryptedVault,
  mergeVaultItems,
  parseSocialSourceUrl,
  revokeAllVaultObjectUrls,
  sanitizeExternalUrl,
  saveBackendEncryptedVault,
  saveEncryptedVault,
  saveLocalVideoFile,
  setVaultBackendMigrated,
  setVaultLocalDirty,
  warmSecretVaultMediaCache,
} from '../lib/secretVault';
import {
  fetchBackendPublicVideos,
  loadLocalPublicVideos,
  saveBackendPublicVideos,
  saveLocalPublicVideos,
} from '../lib/publicVideoHub';

interface SecretLockVaultProps {
  sessionMaterial?: string;
  onExit: () => void;
  /** When true, runs as the public "Video" menu (no password/OTP, no auto-exit, separate storage). */
  publicMode?: boolean;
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

function formatVideoTime(rawSeconds: number): string {
  if (!Number.isFinite(rawSeconds) || rawSeconds < 0) return '0:00';
  const total = Math.floor(rawSeconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const paddedSecs = secs < 10 ? `0${secs}` : String(secs);
  if (hrs > 0) {
    const paddedMins = mins < 10 ? `0${mins}` : String(mins);
    return `${hrs}:${paddedMins}:${paddedSecs}`;
  }
  return `${mins}:${paddedSecs}`;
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
  onPlaybackFailed,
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
  onPlaybackFailed?: (mediaUrl: string) => void;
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
  const [posterFailed, setPosterFailed] = useState<boolean>(false);
  const [inView, setInView] = useState<boolean>(!autoplayInView);
  const [userPaused, setUserPaused] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [duration, setDuration] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [bufferedEnd, setBufferedEnd] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const triggeredRefreshRef = useRef<boolean>(false);
  const notifiedFailRef = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const seekTrackRef = useRef<HTMLDivElement | null>(null);
  const lastLiveSeekCommitRef = useRef<number>(0);
  const isScrubbingRef = useRef<boolean>(false);
  isScrubbingRef.current = isScrubbing;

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
    setPosterFailed(false);
    setUserPaused(false);
    setIsPlaying(false);
    setDuration(0);
    setCurrentTime(0);
    setBufferedEnd(0);
    setIsScrubbing(false);
    setScrubTime(null);
    setHoverRatio(null);
    triggeredRefreshRef.current = false;
    notifiedFailRef.current = false;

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
        if (!notifiedFailRef.current) {
          notifiedFailRef.current = true;
          onPlaybackFailed?.(item.url);
        }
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
    if (!notifiedFailRef.current) {
      notifiedFailRef.current = true;
      onPlaybackFailed?.(item.url);
    }
  }, [isHlsVideo, item.url, useHlsProxy, failed, onExpiredOrBroken, onPlaybackFailed]);

  // Center-viewport visibility tracking: autoplay strictly when video is positioned in the middle band of the screen
  useEffect(() => {
    if (item.type !== 'video') {
      setInView(true);
      return;
    }
    if (!autoplayInView) {
      setInView(true);
      return;
    }
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') {
      setInView(true);
      return;
    }

    let rafId = 0;
    const evaluateCenter = () => {
      rafId = 0;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0 || rect.width <= 0) {
        setInView(false);
        return;
      }
      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (vh <= 0) {
        setInView(false);
        return;
      }
      const centerLine = vh / 2;
      const bandTop = vh * 0.28;
      const bandBottom = vh * 0.72;
      const elCenter = rect.top + rect.height / 2;
      const coversCenterLine = rect.top <= centerLine && rect.bottom >= centerLine;
      const centerInsideBand = elCenter >= bandTop && elCenter <= bandBottom;
      const nextInView = coversCenterLine || centerInsideBand;
      setInView((prev) => (prev === nextInView ? prev : nextInView));
    };

    const scheduleEval = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(evaluateCenter);
    };

    evaluateCenter();

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            () => {
              scheduleEval();
            },
            {
              rootMargin: '-28% 0px -28% 0px',
              threshold: [0, 0.15, 0.35, 0.6],
            }
          )
        : null;
    observer?.observe(el);

    window.addEventListener('scroll', scheduleEval, { passive: true, capture: true });
    window.addEventListener('resize', scheduleEval, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('scroll', scheduleEval, true);
      window.removeEventListener('resize', scheduleEval);
    };
  }, [autoplayInView, item.type]);

  // Reset manual pause when video scrolls away from the center band or becomes inactive
  useEffect(() => {
    if (!inView || !isActive) {
      setUserPaused(false);
    }
  }, [inView, isActive]);

  const shouldPlay = item.type === 'video' && isActive && inView && !userPaused;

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

  const togglePlayPause = useCallback(
    (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      const vid = videoRef.current;
      if (!vid || failed) return;
      if (vid.paused) {
        setUserPaused(false);
        attemptAutoplay(vid, isMuted);
      } else {
        setUserPaused(true);
        vid.pause();
      }
    },
    [failed, isMuted, attemptAutoplay]
  );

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

  // Smooth 60fps timeline progress updates while video is playing
  useEffect(() => {
    if (item.type !== 'video' || !isPlaying || isScrubbing || failed) return;
    let rafId = 0;
    const tick = () => {
      const vid = videoRef.current;
      if (vid && !isScrubbingRef.current) {
        if (Number.isFinite(vid.currentTime)) setCurrentTime(vid.currentTime);
        if (Number.isFinite(vid.duration) && vid.duration > 0) setDuration(vid.duration);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [item.type, isPlaying, isScrubbing, failed]);

  const updateBufferedEnd = useCallback((vid: HTMLVideoElement) => {
    try {
      if (vid.buffered.length > 0) {
        const t = vid.currentTime || 0;
        let end = vid.buffered.end(vid.buffered.length - 1);
        for (let i = 0; i < vid.buffered.length; i++) {
          if (vid.buffered.start(i) <= t && vid.buffered.end(i) >= t) {
            end = vid.buffered.end(i);
            break;
          }
        }
        if (Number.isFinite(end)) setBufferedEnd(end);
      }
    } catch {}
  }, []);

  const getSeekRatioFromClientX = useCallback((clientX: number): number => {
    const track = seekTrackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const commitSeekTime = useCallback(
    (targetSec: number, forceCommit = false) => {
      const vid = videoRef.current;
      if (!vid || !Number.isFinite(vid.duration) || vid.duration <= 0) return;
      const clamped = Math.max(0, Math.min(vid.duration, targetSec));
      const now = performance.now();
      if (forceCommit || now - lastLiveSeekCommitRef.current >= 60) {
        lastLiveSeekCommitRef.current = now;
        try {
          if (typeof (vid as HTMLVideoElement & { fastSeek?: (t: number) => void }).fastSeek === 'function' && !forceCommit) {
            (vid as HTMLVideoElement & { fastSeek: (t: number) => void }).fastSeek(clamped);
          } else {
            vid.currentTime = clamped;
          }
        } catch {
          try {
            vid.currentTime = clamped;
          } catch {}
        }
        setCurrentTime(clamped);
      }
    },
    []
  );

  const handleSeekPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (duration <= 0 || !Number.isFinite(duration)) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      const ratio = getSeekRatioFromClientX(e.clientX);
      const target = ratio * duration;
      setIsScrubbing(true);
      setScrubTime(target);
      setHoverRatio(ratio);
      commitSeekTime(target, true);
    },
    [duration, getSeekRatioFromClientX, commitSeekTime]
  );

  const handleSeekPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (duration <= 0 || !Number.isFinite(duration)) return;
      const ratio = getSeekRatioFromClientX(e.clientX);
      setHoverRatio(ratio);
      if (isScrubbingRef.current) {
        const target = ratio * duration;
        setScrubTime(target);
        commitSeekTime(target, false);
      }
    },
    [duration, getSeekRatioFromClientX, commitSeekTime]
  );

  const handleSeekPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {}
      }
      if (!isScrubbingRef.current) return;
      if (duration > 0 && Number.isFinite(duration)) {
        const ratio = getSeekRatioFromClientX(e.clientX);
        const target = ratio * duration;
        commitSeekTime(target, true);
      }
      setIsScrubbing(false);
      setScrubTime(null);
    },
    [duration, getSeekRatioFromClientX, commitSeekTime]
  );

  const handleSeekKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (duration <= 0 || !Number.isFinite(duration)) return;
      const step = 5;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        commitSeekTime((videoRef.current?.currentTime ?? currentTime) + step, true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        commitSeekTime((videoRef.current?.currentTime ?? currentTime) - step, true);
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause(e);
      }
    },
    [duration, currentTime, commitSeekTime, togglePlayPause]
  );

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
    if (item.type === 'video' && !notifiedFailRef.current) {
      notifiedFailRef.current = true;
      onPlaybackFailed?.(item.url);
    }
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

  // Unplayable video: show full-bleed clean thumbnail (NO warning overlay) + small bottom-right button to open source
  if (item.type === 'video' && (failed || (!isResolvingLocal && !isHlsVideo && !currentSrc))) {
    return (
      <div className="relative w-full min-h-[200px] h-full rounded-2xl overflow-hidden flex items-center justify-center bg-zinc-950 select-none">
        {posterSrc && !posterFailed ? (
          <img
            src={posterSrc}
            alt={alt}
            loading="eager"
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const el = e.currentTarget;
              if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                onDimensions?.(el.naturalWidth, el.naturalHeight);
              }
            }}
            onError={() => {
              if (item.poster && isSocialCdnProxyEligible(item.poster) && !posterSrc.startsWith('/api/img')) {
                setPosterSrc(buildSocialProxyUrl(item.poster));
              } else {
                setPosterFailed(true);
              }
            }}
            className={`w-full h-full ${
              fullScreenSlide ? 'object-contain' : 'object-cover'
            } block opacity-100 ${
              hoverZoom ? 'transition-transform duration-300 group-hover:scale-[1.02]' : ''
            }`}
          />
        ) : (
          <div className="w-full h-full min-h-[200px] flex items-center justify-center bg-zinc-950">
            <Film className="w-7 h-7 text-zinc-700" strokeWidth={1.5} />
          </div>
        )}
        {safeSourceHref && (
          <a
            href={safeSourceHref}
            target="_blank"
            rel="noopener noreferrer nofollow"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={isXSource ? 'Buka di X' : 'Buka sumber asli'}
            title={isXSource ? 'Buka langsung di X' : 'Buka langsung di sumber asli'}
            className="absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-black/75 hover:bg-white text-white hover:text-black border border-white/15 transition-colors duration-150 text-[11px] font-medium"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline">{isXSource ? 'X' : 'Sumber'}</span>
          </a>
        )}
      </div>
    );
  }

  if (failed || (!isResolvingLocal && !currentSrc)) {
    return (
      <div className="w-full min-h-[160px] rounded-2xl flex flex-col items-center justify-center p-5 text-center bg-zinc-950 border border-zinc-800/60 select-none">
        <ImageOff className="w-6 h-6 text-zinc-600 mb-2" strokeWidth={1.5} />
        <span className="text-[11px] text-zinc-500">Media tidak dapat dimuat</span>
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
          muted={isMuted}
          playsInline
          preload={interactiveVideo || inView ? 'metadata' : 'none'}
          onLoadedMetadata={(e) => {
            setLoaded(true);
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
            if (Number.isFinite(el.currentTime)) setCurrentTime(el.currentTime);
            updateBufferedEnd(el);
            if (el.videoWidth > 0 && el.videoHeight > 0) {
              onDimensions?.(el.videoWidth, el.videoHeight);
            }
          }}
          onDurationChange={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
          }}
          onTimeUpdate={(e) => {
            if (isScrubbingRef.current) return;
            const el = e.currentTarget;
            if (Number.isFinite(el.currentTime)) setCurrentTime(el.currentTime);
            if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
            updateBufferedEnd(el);
          }}
          onProgress={(e) => {
            updateBufferedEnd(e.currentTarget);
          }}
          onLoadedData={(e) => {
            setLoaded(true);
            setIsBuffering(false);
            updateBufferedEnd(e.currentTarget);
          }}
          onWaiting={() => setIsBuffering(true)}
          onStalled={() => setIsBuffering(true)}
          onSeeking={() => {
            if (!isScrubbingRef.current) setIsBuffering(true);
          }}
          onSeeked={(e) => {
            setIsBuffering(false);
            if (!isScrubbingRef.current && Number.isFinite(e.currentTarget.currentTime)) {
              setCurrentTime(e.currentTarget.currentTime);
            }
          }}
          onPlay={() => {
            setIsPlaying(true);
            setIsBuffering(false);
          }}
          onPlaying={() => {
            setLoaded(true);
            setIsPlaying(true);
            setIsBuffering(false);
          }}
          onPause={() => {
            setIsPlaying(false);
            setIsBuffering(false);
          }}
          onEnded={() => {
            setIsPlaying(false);
            setIsBuffering(false);
          }}
          onCanPlay={(e) => {
            setLoaded(true);
            setIsBuffering(false);
            if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
              setDuration(e.currentTarget.duration);
            }
            if (shouldPlay) {
              attemptAutoplay(e.currentTarget, isMuted);
            }
          }}
          onError={() => {
            if (isResolvingLocal || (!isHlsVideo && !currentSrc)) return;
            handleError();
          }}
          onClick={togglePlayPause}
          className={`w-full h-full object-contain cursor-pointer ${
            fullScreenSlide ? 'rounded-xl' : 'rounded-2xl'
          } block ${loaded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-200`}
        />
        {loaded && (() => {
          const hasDuration = duration > 0 && Number.isFinite(duration);
          const displayTime = isScrubbing && scrubTime !== null ? scrubTime : currentTime;
          const progressPct = hasDuration ? Math.max(0, Math.min(100, (displayTime / duration) * 100)) : 0;
          const bufferedPct = hasDuration ? Math.max(0, Math.min(100, (bufferedEnd / duration) * 100)) : 0;
          const previewRatio = isScrubbing && hasDuration ? progressPct / 100 : hoverRatio;
          const previewTime = previewRatio !== null && hasDuration ? previewRatio * duration : null;
          return (
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerMove={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              className={`absolute inset-x-0 bottom-0 z-20 flex items-center bg-gradient-to-t from-black/85 via-black/45 to-transparent ${
                fullScreenSlide ? 'rounded-b-xl px-3 pb-2.5 pt-8 gap-2.5' : 'rounded-b-2xl px-2 pb-2 pt-7 gap-2'
              }`}
            >
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Jeda video' : 'Putar video'}
                title={isPlaying ? 'Jeda video' : 'Putar video'}
                className={`shrink-0 rounded-full bg-black/75 hover:bg-black/95 border border-white/15 text-white flex items-center justify-center cursor-pointer transition-colors ${
                  interactiveVideo ? 'w-8 h-8' : 'w-7 h-7'
                }`}
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5" strokeWidth={2} />
                ) : (
                  <Play className="w-3.5 h-3.5 translate-x-[1px]" strokeWidth={2} />
                )}
              </button>

              {hasDuration && (
                <div
                  ref={seekTrackRef}
                  role="slider"
                  tabIndex={0}
                  aria-label="Atur posisi menit video"
                  aria-valuemin={0}
                  aria-valuemax={Math.floor(duration)}
                  aria-valuenow={Math.floor(displayTime)}
                  aria-valuetext={formatVideoTime(displayTime)}
                  onPointerDown={handleSeekPointerDown}
                  onPointerMove={handleSeekPointerMove}
                  onPointerUp={handleSeekPointerUp}
                  onPointerCancel={handleSeekPointerUp}
                  onPointerLeave={() => {
                    if (!isScrubbingRef.current) setHoverRatio(null);
                  }}
                  onKeyDown={handleSeekKeyDown}
                  className="group/scrub relative flex-1 h-7 flex items-center cursor-pointer touch-none select-none outline-none focus-visible:ring-1 focus-visible:ring-white/60 rounded-full"
                >
                  {previewTime !== null && previewRatio !== null && (isScrubbing || interactiveVideo) && (
                    <div
                      style={{ left: `${Math.max(6, Math.min(94, previewRatio * 100))}%` }}
                      className={`pointer-events-none absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/90 border border-white/15 text-[10px] font-medium text-white tabular-nums whitespace-nowrap transition-opacity duration-100 ${
                        isScrubbing ? 'opacity-100' : 'opacity-0 group-hover/scrub:opacity-100'
                      }`}
                    >
                      {formatVideoTime(previewTime)}
                    </div>
                  )}
                  <div
                    className={`relative w-full rounded-full bg-white/25 overflow-hidden transition-[height] duration-100 ${
                      isScrubbing ? 'h-[5px]' : 'h-[3px] group-hover/scrub:h-[5px]'
                    }`}
                  >
                    <div
                      style={{ width: `${bufferedPct}%` }}
                      className="absolute inset-y-0 left-0 bg-white/40 rounded-full"
                    />
                    <div
                      style={{ width: `${progressPct}%` }}
                      className="absolute inset-y-0 left-0 bg-white rounded-full"
                    />
                  </div>
                  <div
                    style={{ left: `${progressPct}%` }}
                    className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow transition-transform duration-100 ${
                      isScrubbing
                        ? 'w-3.5 h-3.5 scale-100'
                        : interactiveVideo
                        ? 'w-3 h-3 scale-90 group-hover/scrub:scale-110'
                        : 'w-2.5 h-2.5 scale-75 sm:scale-0 sm:group-hover/scrub:scale-100'
                    }`}
                  />
                </div>
              )}

              {hasDuration && (
                <span
                  className={`shrink-0 text-white/90 font-medium tabular-nums leading-none whitespace-nowrap ${
                    interactiveVideo ? 'text-[11px]' : 'text-[10px]'
                  }`}
                >
                  {formatVideoTime(displayTime)}
                  <span className="text-white/55">
                    {interactiveVideo ? ` / ${formatVideoTime(duration)}` : `/${formatVideoTime(duration)}`}
                  </span>
                </span>
              )}

              {interactiveVideo && onToggleMute && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleMute();
                  }}
                  aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                  title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                  className="shrink-0 w-8 h-8 rounded-full bg-black/75 hover:bg-black/95 border border-white/15 text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                </button>
              )}
            </div>
          );
        })()}
        {!interactiveVideo && loaded && (
          <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-150">
            {onToggleMute && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMute();
                }}
                aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                className="w-7 h-7 rounded-full bg-black/70 hover:bg-black/95 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                {isMuted ? (
                  <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                )}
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
                title="Layar penuh"
                className="w-7 h-7 rounded-full bg-black/70 hover:bg-black/95 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} />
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
                className="w-7 h-7 rounded-full bg-black/70 hover:bg-black/95 disabled:opacity-60 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                {isDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                ) : isDownloaded ? (
                  <Check className="w-3.5 h-3.5 text-[#00ba7c]" strokeWidth={1.75} />
                ) : (
                  <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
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
  onPlaybackFailed?: (mediaUrl: string) => void;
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
  onPlaybackFailed,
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
                onPlaybackFailed={onPlaybackFailed}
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
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/50 max-w-[85%] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {media.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIndex(idx);
                }}
                aria-label={`Slide ${idx + 1}`}
                className={`rounded-full shrink-0 transition-all cursor-pointer ${
                  idx === currentIndex
                    ? compact
                      ? 'w-1.5 h-1.5 bg-white scale-110'
                      : 'w-2 h-2 bg-white'
                    : 'w-1.5 h-1.5 bg-white/35 hover:bg-white/75'
                }`}
              />
            ))}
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
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => (isArmed ? onDisarm() : onArm(itemId))}
        className={`inline-flex items-center justify-center gap-1 h-8 px-2.5 text-[11px] rounded-full font-medium transition-colors cursor-pointer ${
          isArmed
            ? 'bg-[#00ba7c]/15 text-[#00ba7c]'
            : 'text-[#71767b] hover:text-[#1d9bf0] hover:bg-[#1d9bf0]/10'
        }`}
        aria-pressed={isArmed}
        title="Langkah 1: Aktifkan akses link"
      >
        <Lock size={13} strokeWidth={1.75} />
        <span className="hidden sm:inline">{isArmed ? 'Siap' : 'Buka'}</span>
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
          className="inline-flex items-center justify-center gap-1 h-8 px-3 text-[11px] rounded-full bg-[#e7e9ea] text-black hover:bg-white font-semibold transition-colors"
          title="Langkah 2: Buka postingan asli di tab baru"
        >
          <span>Masuk</span>
          <ExternalLink size={12} strokeWidth={1.75} />
        </a>
      ) : (
        <button
          type="button"
          disabled
          className="inline-flex items-center justify-center w-8 h-8 rounded-full text-zinc-600 cursor-not-allowed"
          title="Klik tombol Buka terlebih dahulu untuk membuka link"
          aria-label="Link terkunci"
        >
          <ExternalLink size={15} strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
};

const VaultCommentImage = ({
  url,
  alt,
  onPreview,
}: {
  url: string;
  alt: string;
  onPreview: (resolvedUrl: string) => void;
}) => {
  const initial = getInitialMediaSrc(url, 'image');
  const [src, setSrc] = useState(initial.src);
  const [usedProxy, setUsedProxy] = useState(initial.usedProxy);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    const next = getInitialMediaSrc(url, 'image');
    setSrc(next.src);
    setUsedProxy(next.usedProxy);
    setBroken(false);
  }, [url]);

  if (broken || !src) return null;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onPreview(src);
      }}
      className="relative overflow-hidden rounded-xl border border-[#2f3336] bg-zinc-950 block w-full max-h-64 cursor-zoom-in group"
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          if (!usedProxy && isSocialCdnProxyEligible(url)) {
            setUsedProxy(true);
            setSrc(buildSocialProxyUrl(url));
          } else {
            setBroken(true);
          }
        }}
        className="w-full h-full max-h-64 object-cover block transition-transform duration-200 group-hover:scale-[1.02]"
      />
    </button>
  );
};

const VaultCommentsDrawer = ({
  comments,
  isRefreshing,
  onRefreshComments,
  onPreviewImage,
}: {
  comments: VaultCommentItem[];
  isRefreshing: boolean;
  onRefreshComments?: () => void;
  onPreviewImage: (src: string) => void;
}) => {
  const formatShortDate = (raw?: string) => {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
    const diffMs = Date.now() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin >= 0 && diffMin < 60) return `${Math.max(1, diffMin)}m`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr >= 0 && diffHr < 24) return `${diffHr}j`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay >= 0 && diffDay < 30) return `${diffDay}h`;
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="w-full border-t border-[#2f3336] mt-2 pt-3 pb-6 space-y-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[#e7e9ea]">
          Komentar{comments.length > 0 ? ` · ${comments.length}` : ''}
        </span>
        {onRefreshComments && (
          <button
            type="button"
            onClick={onRefreshComments}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 text-xs text-[#71767b] hover:text-[#1d9bf0] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw size={13} strokeWidth={1.75} className={isRefreshing ? 'animate-spin' : ''} />
            <span>{isRefreshing ? 'Memuat...' : 'Muat ulang'}</span>
          </button>
        )}
      </div>

      {comments.length === 0 ? (
        <div className="py-6 text-center border border-[#2f3336]/70 rounded-2xl bg-[#0a0a0a] px-4">
          <MessageCircle size={18} strokeWidth={1.5} className="mx-auto text-[#71767b] mb-1.5" />
          <p className="text-xs text-[#71767b]">
            {isRefreshing
              ? 'Mengambil komentar dari postingan...'
              : 'Belum ada komentar yang berhasil diambil dari postingan ini.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#2f3336]/80 border border-[#2f3336]/80 rounded-2xl bg-[#0a0a0a] overflow-hidden">
          {comments.map((comment, cIdx) => {
            const initials = (comment.author || '?').replace(/^@/, '').slice(0, 1).toUpperCase();
            const imgs = Array.isArray(comment.images) ? comment.images : [];
            const timeLabel = formatShortDate(comment.createdAt);
            return (
              <div key={comment.id || `${comment.author}-${cIdx}`} className="flex gap-3 p-3.5">
                <div className="w-8 h-8 rounded-full bg-zinc-800 border border-[#2f3336] shrink-0 overflow-hidden flex items-center justify-center text-[11px] font-semibold text-zinc-200">
                  {comment.avatarUrl ? (
                    <img
                      src={
                        isSocialCdnNeedingProxy(comment.avatarUrl)
                          ? buildSocialProxyUrl(comment.avatarUrl)
                          : comment.avatarUrl
                      }
                      alt={comment.author}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap leading-tight">
                    <span className="text-[13px] font-semibold text-[#e7e9ea] truncate max-w-[180px]">
                      {comment.author}
                    </span>
                    {comment.handle && comment.handle !== comment.author && (
                      <span className="text-[12px] text-[#71767b] truncate max-w-[140px]">
                        {comment.handle}
                      </span>
                    )}
                    {timeLabel && (
                      <span className="text-[12px] text-[#71767b]">· {timeLabel}</span>
                    )}
                  </div>
                  {comment.text && (
                    <p className="text-[13px] text-[#e7e9ea] leading-relaxed whitespace-pre-line break-words">
                      {comment.text}
                    </p>
                  )}
                  {imgs.length > 0 && (
                    <div
                      className={`grid gap-1.5 pt-1 ${
                        imgs.length === 1 ? 'grid-cols-1 max-w-sm' : 'grid-cols-2 max-w-md'
                      }`}
                    >
                      {imgs.map((imgUrl, imgIdx) => (
                        <VaultCommentImage
                          key={`${imgUrl}-${imgIdx}`}
                          url={imgUrl}
                          alt={`Gambar komentar ${imgIdx + 1}`}
                          onPreview={onPreviewImage}
                        />
                      ))}
                    </div>
                  )}
                  {typeof comment.likesCount === 'number' && comment.likesCount > 0 && (
                    <div className="inline-flex items-center gap-1 text-[11px] text-[#71767b] pt-0.5 tabular-nums">
                      <Heart size={12} strokeWidth={1.75} />
                      <span>{comment.likesCount.toLocaleString('id-ID')}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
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
  refreshingCommentsId,
  onToggleMute,
  onClose,
  onCopy,
  onDownload,
  onEdit,
  onDelete,
  onArmLink,
  onDisarmLink,
  onRefreshItem,
  onFetchComments,
  onPlaybackFailed,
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
  refreshingCommentsId: string | null;
  onToggleMute: () => void;
  onClose: () => void;
  onCopy: (id: string, url: string) => void;
  onDownload: (media: VaultMediaItem, label: string, slideIndex: number, btnKey: string) => void;
  onEdit: (item: SecretVaultItem) => void;
  onDelete: (id: string) => void;
  onArmLink: (id: string) => void;
  onDisarmLink: () => void;
  onRefreshItem: (item: SecretVaultItem) => void;
  onFetchComments: (item: SecretVaultItem) => void;
  onPlaybackFailed: (itemId: string) => void;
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
  const [openCommentsIds, setOpenCommentsIds] = useState<Set<string>>(() => new Set());
  const [previewCommentImg, setPreviewCommentImg] = useState<string | null>(null);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);

  const activeItemId = items[activeIndex]?.id || '';
  const isActiveCommentsOpen = Boolean(activeItemId && openCommentsIds.has(activeItemId));

  const toggleComments = useCallback(
    (item: SecretVaultItem) => {
      const opening = !openCommentsIds.has(item.id);
      setOpenCommentsIds((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) {
          next.delete(item.id);
        } else {
          next.add(item.id);
        }
        return next;
      });

      if (opening) {
        if (!item.comments || item.comments.length === 0) {
          onFetchComments(item);
        }
        window.requestAnimationFrame(() => {
          const idx = items.findIndex((x) => x.id === item.id);
          const node = idx >= 0 ? slideRefs.current[idx] : null;
          if (node) {
            node.scrollTo({ top: node.clientHeight * 0.48, behavior: 'smooth' });
          }
        });
      }
    },
    [items, onFetchComments, openCommentsIds]
  );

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

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewCommentImg) {
          setPreviewCommentImg(null);
        } else if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          onClose();
        }
      } else if (!isActiveCommentsOpen && (e.key === 'ArrowDown' || e.key === 'PageDown')) {
        e.preventDefault();
        scrollToPost(activeIndex + 1);
      } else if (!isActiveCommentsOpen && (e.key === 'ArrowUp' || e.key === 'PageUp')) {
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
  }, [activeIndex, items, onClose, scrollToPost, slideIndices, isActiveCommentsOpen, previewCommentImg]);

  if (items.length === 0) return null;

  return (
    <motion.div
      ref={rootRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-[200010] bg-black text-[#e7e9ea] flex flex-col"
    >
      {/* Minimal X-style floating top bar */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 z-40 flex items-center justify-between px-3 sm:px-5 pt-3 pb-4 bg-gradient-to-b from-black/85 to-transparent">
        <span className="pointer-events-auto text-[12px] font-medium tabular-nums text-[#e7e9ea]/80 px-2.5 py-1 rounded-full bg-black/60">
          {Math.min(activeIndex + 1, items.length)} / {items.length}
        </span>

        <div className="pointer-events-auto flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
            title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-[#e7e9ea] cursor-pointer transition-colors"
          >
            {isMuted ? <VolumeX size={18} strokeWidth={1.75} /> : <Volume2 size={18} strokeWidth={1.75} />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            title={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-[#e7e9ea] cursor-pointer transition-colors"
          >
            {isNativeFullscreen ? (
              <Minimize2 size={17} strokeWidth={1.75} />
            ) : (
              <Maximize2 size={17} strokeWidth={1.75} />
            )}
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
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-[#e7e9ea] cursor-pointer transition-colors"
          >
            <X size={19} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Vertical Feed Container (snap pauses cleanly when comments are expanded on active post) */}
      <div
        ref={scrollerRef}
        className={`w-full h-full overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isActiveCommentsOpen ? '' : 'snap-y snap-mandatory'
        }`}
      >
        {items.map((item, idx) => {
          const itemMedia = getVaultItemMedia(item);
          const isCurrentPost = idx === activeIndex;
          const slideIdx = slideIndices[item.id] || 0;
          const commentsList = Array.isArray(item.comments) ? item.comments : [];
          const commentsOpen = openCommentsIds.has(item.id);
          return (
            <section
              key={`${item.id}-${itemMedia[0]?.type || 'm'}-${idx}`}
              data-feed-index={idx}
              ref={(node) => {
                slideRefs.current[idx] = node;
              }}
              className={`w-full h-[100dvh] snap-start snap-always relative flex flex-col items-center pt-14 pb-4 px-3 sm:px-6 bg-black shrink-0 ${
                commentsOpen ? 'overflow-y-auto [scrollbar-width:thin] scrollbar-thumb-zinc-800' : 'justify-between overflow-hidden'
              }`}
            >
              {/* Content Frame */}
              <div
                className={`w-full max-w-3xl flex items-center justify-center shrink-0 ${
                  commentsOpen ? 'h-[58dvh] sm:h-[62dvh]' : 'flex-1 min-h-0'
                } transition-[height] duration-200`}
              >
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
                  onPlaybackFailed={() => onPlaybackFailed(item.id)}
                />
              </div>

              {/* Minimal X-style Post Footer & Action Bar */}
              <div className="w-full max-w-3xl flex flex-col gap-2 pt-3 px-0.5 shrink-0">
                {(item.accountName || item.title || item.category) && (
                  <div className="flex items-center gap-2 min-w-0 flex-wrap text-[13px] leading-snug">
                    {item.title && (
                      <h4 className="font-bold text-[#e7e9ea] truncate max-w-[260px]">
                        {item.title}
                      </h4>
                    )}
                    {item.accountName && (
                      <span className="text-[#71767b] truncate max-w-[180px]">
                        {item.accountName}
                      </span>
                    )}
                    {item.category && (
                      <span className="text-[12px] text-[#71767b]">· {item.category}</span>
                    )}
                  </div>
                )}

                {item.caption && (
                  <p className="text-[13px] sm:text-[14px] text-[#e7e9ea] leading-relaxed whitespace-pre-line break-words max-h-24 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {item.caption}
                  </p>
                )}

                {/* X-style thin-line icon bar */}
                <div className="flex items-center justify-between border-t border-[#2f3336] pt-2">
                  <div className="flex items-center gap-1 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => toggleComments(item)}
                      className={`group inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs transition-colors cursor-pointer ${
                        commentsOpen
                          ? 'text-[#1d9bf0] bg-[#1d9bf0]/10'
                          : 'text-[#71767b] hover:text-[#1d9bf0] hover:bg-[#1d9bf0]/10'
                      }`}
                      aria-expanded={commentsOpen}
                      aria-label="Tampilkan komentar"
                      title="Komentar"
                    >
                      <MessageCircle size={17} strokeWidth={1.75} />
                      <span className="tabular-nums text-[12px]">
                        {commentsList.length > 0 ? commentsList.length : ''}
                      </span>
                    </button>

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
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[#71767b] hover:text-[#00ba7c] hover:bg-[#00ba7c]/10 disabled:opacity-50 cursor-pointer transition-colors"
                        aria-label="Unduh media"
                        title="Unduh media ini"
                      >
                        {downloadingKey === `feed-${item.id}-${slideIdx}` ? (
                          <Loader2 size={16} strokeWidth={1.75} className="animate-spin" />
                        ) : downloadedKey === `feed-${item.id}-${slideIdx}` ? (
                          <Check size={17} strokeWidth={1.75} className="text-[#00ba7c]" />
                        ) : (
                          <Download size={17} strokeWidth={1.75} />
                        )}
                      </button>
                    )}

                    {item.sourceUrl && (
                      <button
                        type="button"
                        onClick={() => onCopy(item.id, item.sourceUrl)}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[#71767b] hover:text-[#1d9bf0] hover:bg-[#1d9bf0]/10 cursor-pointer transition-colors"
                        aria-label="Salin link"
                        title="Salin link asli"
                      >
                        {copiedId === item.id ? (
                          <Check size={16} strokeWidth={1.75} className="text-[#00ba7c]" />
                        ) : (
                          <Link2 size={17} strokeWidth={1.75} />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onEdit(item)}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[#71767b] hover:text-[#e7e9ea] hover:bg-white/10 cursor-pointer transition-colors"
                      aria-label="Edit"
                      title="Edit item"
                    >
                      <Pencil size={16} strokeWidth={1.75} />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[#71767b] hover:text-[#f91880] hover:bg-[#f91880]/10 cursor-pointer transition-colors"
                      aria-label="Hapus"
                      title="Hapus item"
                    >
                      <Trash2 size={16} strokeWidth={1.75} />
                    </button>
                  </div>

                  <TwoStepLinkButtons
                    itemId={item.id}
                    sourceUrl={item.sourceUrl}
                    armedId={armedLinkId}
                    onArm={onArmLink}
                    onDisarm={onDisarmLink}
                  />
                </div>

                {/* Expandable Comments Drawer opening smoothly downward under the content */}
                <AnimatePresence initial={false}>
                  {commentsOpen && (
                    <VaultCommentsDrawer
                      comments={commentsList}
                      isRefreshing={refreshingCommentsId === item.id}
                      onRefreshComments={
                        item.sourceUrl && isAllowedSocialExtractUrl(item.sourceUrl)
                          ? () => onFetchComments(item)
                          : undefined
                      }
                      onPreviewImage={(src) => setPreviewCommentImg(src)}
                    />
                  )}
                </AnimatePresence>
              </div>
            </section>
          );
        })}
      </div>

      {/* Inline Fullscreen Preview for Comment Image */}
      <AnimatePresence>
        {previewCommentImg && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setPreviewCommentImg(null)}
            className="fixed inset-0 z-[200040] bg-black/95 flex items-center justify-center p-4 cursor-zoom-out"
          >
            <button
              type="button"
              onClick={() => setPreviewCommentImg(null)}
              aria-label="Tutup gambar"
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-black/70 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
            >
              <X size={19} strokeWidth={1.75} />
            </button>
            <img
              src={previewCommentImg}
              alt="Gambar komentar"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[90dvh] object-contain rounded-xl"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

interface VaultMasonryCardProps {
  item: SecretVaultItem;
  originalItem: SecretVaultItem;
  cardKey: string;
  isPostActive: boolean;
  isMuted: boolean;
  autoplayInView: boolean;
  downloadingKey: string | null;
  downloadedKey: string | null;
  onOpen: (item: SecretVaultItem, slideIdx: number) => void;
  onToggleMute: () => void;
  onDownloadSlide: (m: VaultMediaItem, label: string, idx: number, btnKey: string) => void;
  onExpiredOrBroken: (item: SecretVaultItem) => void;
  onPlaybackFailed: (itemId: string) => void;
}

const VaultMasonryCard = memo(function VaultMasonryCard({
  item,
  originalItem,
  cardKey,
  isPostActive,
  isMuted,
  autoplayInView,
  downloadingKey,
  downloadedKey,
  onOpen,
  onToggleMute,
  onDownloadSlide,
  onExpiredOrBroken,
  onPlaybackFailed,
}: VaultMasonryCardProps) {
  const cardMedia = useMemo(() => getVaultItemMedia(item), [item]);
  const commentCount = Array.isArray(item.comments) ? item.comments.length : 0;

  return (
    <article
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 300px' }}
      onClick={() => onOpen(item, 0)}
      className="group relative break-inside-avoid cursor-pointer bg-transparent"
    >
      <div className="rounded-2xl overflow-hidden bg-zinc-950 border border-[#2f3336]/50 transition-colors duration-150 group-hover:border-[#2f3336]">
        <VaultMediaCarousel
          media={cardMedia}
          altPrefix={item.title || item.caption || item.accountName || 'Media'}
          sourceUrl={item.sourceUrl}
          compact
          hoverZoom
          autoplayInView={autoplayInView}
          isPostActive={isPostActive}
          isMuted={isMuted}
          onToggleMute={onToggleMute}
          onFullscreen={() => onOpen(item, 0)}
          downloadKeyPrefix={cardKey}
          downloadingKey={downloadingKey}
          downloadedKey={downloadedKey}
          onDownloadSlide={(m, idx, btnKey) =>
            onDownloadSlide(m, item.title || item.accountName || item.category || 'media', idx, btnKey)
          }
          interactiveVideo={false}
          onSlideClick={(idx) => onOpen(item, idx)}
          onExpiredOrBroken={() => onExpiredOrBroken(originalItem)}
          onPlaybackFailed={() => onPlaybackFailed(item.id)}
        />
      </div>
      {(item.caption || commentCount > 0) && (
        <div className="mt-2 px-0.5 space-y-1">
          {item.caption && (
            <p className="text-[12px] text-[#e7e9ea]/90 leading-relaxed line-clamp-2 whitespace-pre-line break-words">
              {item.caption}
            </p>
          )}
          {commentCount > 0 && (
            <div className="inline-flex items-center gap-1 text-[11px] text-[#71767b]">
              <MessageCircle size={12} strokeWidth={1.75} />
              <span className="tabular-nums">{commentCount}</span>
            </div>
          )}
        </div>
      )}
    </article>
  );
});

export default function SecretLockVault({
  sessionMaterial = '',
  onExit,
  publicMode = false,
}: SecretLockVaultProps) {
  const [stage, setStage] = useState<'loading' | 'setup_2fa' | 'verify_2fa' | 'unlocked'>(
    publicMode ? 'unlocked' : 'loading'
  );
  const [totpSecret, setTotpSecret] = useState<string>('');
  const [items, setItems] = useState<SecretVaultItem[]>([]);
  const [codeInput, setCodeInput] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [failedAttempts, setFailedAttempts] = useState<number>(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'totp' | 'backup'>('totp');
  const [serverOtpConfigured, setServerOtpConfigured] = useState<boolean>(true);
  const [statusCheckFailed, setStatusCheckFailed] = useState<boolean>(false);
  const [secretInvalidFormat, setSecretInvalidFormat] = useState<boolean>(false);
  const [secretIsSixDigits, setSecretIsSixDigits] = useState<boolean>(false);
  const [isRecheckingStatus, setIsRecheckingStatus] = useState<boolean>(false);
  const [remainingBackupCodes, setRemainingBackupCodes] = useState<number>(0);
  const [clockOffsetMs, setClockOffsetMs] = useState<number | null>(null);
  const [totpRemainingSec, setTotpRemainingSec] = useState<number>(() => computeTotpRemainingSeconds());
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  // Gallery & Fullscreen Feed UI states
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'all' | 'video' | 'image' | 'failed'>('all');
  const [failedVideoIds, setFailedVideoIds] = useState<Set<string>>(() => new Set());
  const [refreshingCommentsId, setRefreshingCommentsId] = useState<string | null>(null);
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
  const [extractedComments, setExtractedComments] = useState<VaultCommentItem[]>([]);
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
  const vaultTokenRef = useRef<string | null>(null);
  const inactivityRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastMessage({ text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  const persistItems = useCallback(
    async (nextItems: SecretVaultItem[]) => {
      const updatedAt = new Date().toISOString();
      setItems(nextItems);

      // Public "Video" menu uses completely separate storage (localStorage + /api/public-videos)
      if (publicMode) {
        saveLocalPublicVideos(nextItems, updatedAt);
        const res = await saveBackendPublicVideos(nextItems);
        if (res.ok === true) {
          if (res.strippedInlineImages > 0) {
            showToast(
              'Link & metadata tersimpan di server. Gambar unggahan besar hanya disimpan lokal.',
              'warn'
            );
          } else if (!res.persistedToCloud) {
            showToast('Tersimpan di server sementara. Akan disinkronkan ke cloud.', 'warn');
          }
        } else {
          const fail = res as Extract<typeof res, { ok: false }>;
          showToast(fail.error || 'Gagal menyinkronkan menu Video ke server.', 'err');
        }
        return;
      }

      const payload = {
        version: 1 as const,
        totpSecret: totpSecret || 'server-managed',
        items: nextItems,
        updatedAt,
      };

      // Always keep an encrypted local copy in sync
      await saveEncryptedVault(sessionMaterial, payload);

      // Automatically lock & persist to backend whenever Secret Lock session is unlocked
      const token = vaultTokenRef.current;
      if (token) {
        const res = await saveBackendEncryptedVault(token, sessionMaterial, payload);
        if (res.ok === true) {
          setVaultBackendMigrated(true);
          setVaultLocalDirty(false);
          if (res.strippedInlineImages > 0) {
            showToast(
              'Link & metadata tersimpan aman di backend. Gambar unggahan besar hanya disimpan lokal.',
              'warn'
            );
          } else if (!res.persistedToCloud) {
            setVaultLocalDirty(true);
            showToast(
              'Tersimpan di server sementara. Sinkronisasi cloud akan dicoba ulang saat login berikutnya.',
              'warn'
            );
          }
        } else {
          const fail = res as Extract<typeof res, { ok: false }>;
          setVaultLocalDirty(true);
          if (fail.code === 'VAULT_LOCKED' || fail.statusCode === 401) {
            vaultTokenRef.current = null;
            showToast('Sesi Secret Lock kedaluwarsa. Masuk ulang untuk menyinkronkan ke server.', 'err');
          } else {
            showToast(fail.error || 'Gagal menyinkronkan ke backend.', 'err');
          }
        }
      } else {
        setVaultLocalDirty(true);
      }
    },
    [publicMode, sessionMaterial, totpSecret, showToast]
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
            comments:
              Array.isArray(res.comments) && res.comments.length > 0
                ? res.comments
                : it.comments || [],
            videoFailed: false,
          };
        });
        setFailedVideoIds((prev) => {
          if (!prev.has(item.id)) return prev;
          const next = new Set(prev);
          next.delete(item.id);
          return next;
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
                comments:
                  Array.isArray(res.comments) && res.comments.length > 0
                    ? res.comments
                    : prev.comments || [],
                videoFailed: false,
              }
            : prev
        );
      } catch {
        // Silent background fallback
      }
    },
    [persistItems]
  );

  const handleMarkVideoFailed = useCallback(
    (itemId: string) => {
      setFailedVideoIds((prev) => {
        if (prev.has(itemId)) return prev;
        const next = new Set(prev);
        next.add(itemId);
        return next;
      });
      const current = itemsRef.current.find((it) => it.id === itemId);
      if (current && !current.videoFailed) {
        const nextItems = itemsRef.current.map((it) =>
          it.id === itemId ? { ...it, videoFailed: true } : it
        );
        void persistItems(nextItems);
      }
    },
    [persistItems]
  );

  const handleFetchComments = useCallback(
    async (item: SecretVaultItem) => {
      const targetSource = item.sourceUrl || item.imageUrl;
      if (!targetSource || !isAllowedSocialExtractUrl(targetSource)) return;
      setRefreshingCommentsId(item.id);
      try {
        const res = await extractSocialPostMedia(targetSource);
        if (Array.isArray(res.comments) && res.comments.length > 0) {
          const nextItems = itemsRef.current.map((it) =>
            it.id === item.id ? { ...it, comments: res.comments } : it
          );
          await persistItems(nextItems);
          setActiveItem((prev) =>
            prev && prev.id === item.id ? { ...prev, comments: res.comments } : prev
          );
        } else {
          showToast('Belum ada komentar publik yang bisa diambil dari postingan ini.', 'warn');
        }
      } catch {
        // Ignore network errors cleanly
      } finally {
        setRefreshingCommentsId((prev) => (prev === item.id ? null : prev));
      }
    },
    [persistItems, showToast]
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
      vaultTokenRef.current = null;
      revokeAllVaultObjectUrls();
    };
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

  // Prevent search engine indexing ONLY for Secret Lock (public Video menu stays indexable)
  useEffect(() => {
    if (publicMode) return;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    meta.setAttribute('data-secret-lock', 'true');
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, [publicMode]);

  // Auto-exit Secret Lock to the website's Contact view (#contact) after 1 minute away ONLY when unlocked.
  // Public "Video" menu stays open without auto-exit.
  useEffect(() => {
    if (publicMode || stage !== 'unlocked') return;

    const clearLeaveTimer = () => {
      if (leaveExitTimerRef.current) {
        window.clearTimeout(leaveExitTimerRef.current);
        leaveExitTimerRef.current = null;
      }
    };

    const triggerExitToContact = () => {
      clearLeaveTimer();
      vaultTokenRef.current = null;
      revokeAllVaultObjectUrls();
      onExit();
      try {
        window.history.replaceState(null, '', '#contact');
      } catch {}
      window.dispatchEvent(new CustomEvent('forceChangeView', { detail: { view: 'contact' } }));
    };

    const scheduleExit = () => {
      if (isFilePickerOpenRef.current || leaveExitTimerRef.current) return;
      leaveExitTimerRef.current = window.setTimeout(triggerExitToContact, 60_000);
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
  }, [publicMode, stage, onExit]);

  // Auto-lock after 10 minutes of inactivity when unlocked (Secret Lock only)
  useEffect(() => {
    if (publicMode || stage !== 'unlocked') return;
    const resetTimer = () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      inactivityRef.current = window.setTimeout(() => {
        vaultTokenRef.current = null;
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
  }, [publicMode, stage, onExit]);

  const checkServerOtpStatus = useCallback(async (retryOnce = false) => {
    const fetchOnce = async () => {
      try {
        const r = await fetch('/api/otp/status', { cache: 'no-store' });
        if (!r.ok) return null;
        const ct = r.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return null;
        const data = await r.json();
        return data && typeof data.configured === 'boolean' ? data : null;
      } catch {
        return null;
      }
    };

    let statusResp = await fetchOnce();
    if (!statusResp && retryOnce) {
      await new Promise((resolve) => window.setTimeout(resolve, 600));
      statusResp = await fetchOnce();
    }
    return statusResp;
  }, []);

  // Load items on mount:
  // - In publicMode ("Video" menu): read separate localStorage + /api/public-videos directly (no OTP/password!).
  // - In Secret Lock mode: load encrypted local vault and check fixed server TOTP_SECRET status.
  useEffect(() => {
    let active = true;
    if (publicMode) {
      const localItems = loadLocalPublicVideos();
      setItems(localItems);
      setFailedVideoIds(new Set(localItems.filter((it) => it.videoFailed).map((it) => it.id)));
      setStage('unlocked');

      void fetchBackendPublicVideos().then((remote) => {
        if (!active) return;
        if (remote.ok === true) {
          if (remote.items.length > 0 || remote.rev > 0) {
            setItems(remote.items);
            setFailedVideoIds(new Set(remote.items.filter((it) => it.videoFailed).map((it) => it.id)));
            saveLocalPublicVideos(remote.items, remote.updatedAt);
          } else if (localItems.length > 0) {
            // Migrate any browser-local public Video items up to the isolated backend doc
            void saveBackendPublicVideos(localItems);
          }
        }
      });

      return () => {
        active = false;
      };
    }

    (async () => {
      const [existing, statusResp] = await Promise.all([
        loadEncryptedVault(sessionMaterial),
        checkServerOtpStatus(true),
      ]);
      if (!active) return;

      if (existing) {
        setItems(existing.items);
        setFailedVideoIds(new Set(existing.items.filter((it) => it.videoFailed).map((it) => it.id)));
        setTotpSecret('server-managed');
      } else {
        setItems([]);
        setTotpSecret('server-managed');
      }

      if (statusResp) {
        setStatusCheckFailed(false);
        setServerOtpConfigured(statusResp.configured);
        setSecretInvalidFormat(Boolean(statusResp.secretPresentButInvalid));
        setSecretIsSixDigits(Boolean(statusResp.accidentalSixDigitCode));
        setRemainingBackupCodes(Number(statusResp.remainingBackupCodes || 0));
        if (typeof statusResp.serverTimeMs === 'number') {
          setClockOffsetMs(statusResp.serverTimeMs - Date.now());
        }
        setAuthError('');
      } else {
        // Keep input usable so user can still submit directly to /api/otp/verify
        setStatusCheckFailed(true);
        setServerOtpConfigured(true);
        setAuthError('');
      }
      setStage('verify_2fa');
    })();
    return () => {
      active = false;
    };
  }, [publicMode, sessionMaterial, checkServerOtpStatus]);

  const handleRecheckStatus = async () => {
    if (isRecheckingStatus) return;
    setIsRecheckingStatus(true);
    const statusResp = await checkServerOtpStatus(false);
    setIsRecheckingStatus(false);
    if (statusResp) {
      setStatusCheckFailed(false);
      setServerOtpConfigured(statusResp.configured);
      setSecretInvalidFormat(Boolean(statusResp.secretPresentButInvalid));
      setSecretIsSixDigits(Boolean(statusResp.accidentalSixDigitCode));
      setRemainingBackupCodes(Number(statusResp.remainingBackupCodes || 0));
      if (typeof statusResp.serverTimeMs === 'number') {
        setClockOffsetMs(statusResp.serverTimeMs - Date.now());
      }
      setAuthError('');
    } else {
      setStatusCheckFailed(true);
    }
  };

  // Check clock offset once against same-origin server Date header on 2FA screens
  useEffect(() => {
    if (stage !== 'setup_2fa' && stage !== 'verify_2fa') return;
    let active = true;
    void getTotpClockOffsetMs().then((offset) => {
      if (active && offset !== null) {
        setClockOffsetMs(offset);
      }
    });
    return () => {
      active = false;
    };
  }, [stage]);

  // Tick live 30s TOTP indicator on 2FA screens
  useEffect(() => {
    if (stage !== 'setup_2fa' && stage !== 'verify_2fa') return;
    const updateTick = () => {
      const adjustedNow =
        clockOffsetMs !== null && Math.abs(clockOffsetMs) > 25_000 ? Date.now() + clockOffsetMs : Date.now();
      setTotpRemainingSec(computeTotpRemainingSeconds(adjustedNow));
    };
    updateTick();
    const timer = window.setInterval(updateTick, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [stage, clockOffsetMs]);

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

  const handleGoToSetupOtp = () => {
    try {
      window.history.pushState({ view: 'setup-otp' }, '', '/setup-otp');
      window.dispatchEvent(new PopStateEvent('popstate', { state: { view: 'setup-otp' } }));
    } catch {
      window.location.href = '/setup-otp';
    }
    onExit();
  };

  const handleVerify2fa = async (e?: FormEvent, overrideCode?: string) => {
    if (e) e.preventDefault();
    if (isVerifying) return;
    const now = Date.now();
    if (now < lockoutUntil) {
      const secs = Math.ceil((lockoutUntil - now) / 1000);
      setAuthError(`Terlalu banyak percobaan. Tunggu ${secs} detik.`);
      return;
    }

    const rawValue = overrideCode !== undefined ? overrideCode : codeInput;
    const sanitizedPayload =
      authMode === 'backup'
        ? rawValue.toUpperCase().replace(/[^A-Z0-9]/g, '')
        : rawValue.replace(/\D/g, '');

    if (authMode === 'totp' && sanitizedPayload.length !== 6) {
      setAuthError('Masukkan tepat 6 digit angka kode OTP.');
      return;
    }
    if (authMode === 'backup' && sanitizedPayload.length < 6) {
      setAuthError('Masukkan kode cadangan 8 karakter dengan benar.');
      return;
    }

    setIsVerifying(true);
    setAuthError('');
    try {
      const resp = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: sanitizedPayload,
          mode: authMode,
          clientTimeMs: Date.now(),
        }),
        cache: 'no-store',
      });
      const data = await resp.json().catch(() => null);

      if (typeof data?.serverTimeMs === 'number') {
        setClockOffsetMs(data.serverTimeMs - Date.now());
      }

      if (!resp.ok || !data?.ok) {
        if (data?.code === 'SECRET_NOT_CONFIGURED') {
          setStatusCheckFailed(false);
          setServerOtpConfigured(false);
          setAuthError('');
          return;
        }
        if (data?.code === 'RATE_LIMITED' && typeof data?.retryAfterSec === 'number') {
          setLockoutUntil(Date.now() + data.retryAfterSec * 1000);
          setAuthError(data.error || `Terlalu banyak percobaan. Tunggu ${data.retryAfterSec} detik.`);
          return;
        }
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        setCodeInput('');
        otpInputRef.current?.focus();
        setAuthError(data?.error || 'kode salah');
        return;
      }

      // Store short-lived vault access Bearer token strictly in React memory (never localStorage/sessionStorage)
      const issuedVaultToken = typeof data.vaultToken === 'string' && data.vaultToken ? data.vaultToken : null;
      vaultTokenRef.current = issuedVaultToken;

      const localVault = await loadEncryptedVault(sessionMaterial);
      const localItems = localVault?.items || [];
      let resolvedItems = localItems;

      if (issuedVaultToken) {
        const remoteResp = await fetchBackendEncryptedVault(issuedVaultToken);
        if (remoteResp.ok === true) {
          const remoteDecrypted = remoteResp.envelope
            ? await decryptVaultPayload(sessionMaterial, remoteResp.envelope)
            : null;
          const remoteItems = remoteDecrypted?.items || null;
          const alreadyMigrated = isVaultBackendMigrated();
          const hasDirtyLocal = isVaultLocalDirty();

          if (remoteItems !== null) {
            if (hasDirtyLocal) {
              // Offline edit/delete occurred locally before re-login: prefer local and push upstream
              resolvedItems = localItems;
              const pushed = await saveBackendEncryptedVault(issuedVaultToken, sessionMaterial, {
                version: 1,
                totpSecret: 'server-managed',
                items: resolvedItems,
                updatedAt: new Date().toISOString(),
              });
              if (pushed.ok === true && pushed.persistedToCloud) {
                setVaultLocalDirty(false);
              }
            } else if (!alreadyMigrated && localItems.length > 0) {
              // First-time migration on this browser: union-merge so zero pre-existing links are lost
              resolvedItems = mergeVaultItems(remoteItems, localItems);
              if (resolvedItems.length !== remoteItems.length) {
                const pushed = await saveBackendEncryptedVault(issuedVaultToken, sessionMaterial, {
                  version: 1,
                  totpSecret: 'server-managed',
                  items: resolvedItems,
                  updatedAt: new Date().toISOString(),
                });
                if (pushed.ok === true && pushed.persistedToCloud) {
                  setVaultLocalDirty(false);
                }
              }
            } else {
              // Backend is authoritative — preserves deletions & changes across devices/accounts
              resolvedItems = remoteItems;
            }
            setVaultBackendMigrated(true);
          } else if (localItems.length > 0) {
            // Backend is empty while this browser already has saved links: auto-migrate up to backend
            resolvedItems = localItems;
            const pushed = await saveBackendEncryptedVault(issuedVaultToken, sessionMaterial, {
              version: 1,
              totpSecret: 'server-managed',
              items: resolvedItems,
              updatedAt: new Date().toISOString(),
            });
            if (pushed.ok === true && pushed.persistedToCloud) {
              setVaultBackendMigrated(true);
              setVaultLocalDirty(false);
              showToast(`${resolvedItems.length} link berhasil diamankan otomatis ke backend.`, 'ok');
            } else {
              setVaultLocalDirty(true);
            }
          } else {
            setVaultBackendMigrated(true);
            setVaultLocalDirty(false);
          }
        } else {
          showToast('Tidak dapat memuat sinkronisasi backend. Menampilkan cache lokal sementara.', 'warn');
        }
      }

      setItems(resolvedItems);
      setFailedVideoIds(new Set(resolvedItems.filter((it) => it.videoFailed).map((it) => it.id)));
      await saveEncryptedVault(sessionMaterial, {
        version: 1,
        totpSecret: 'server-managed',
        items: resolvedItems,
        updatedAt: new Date().toISOString(),
      });
      clearPendingTotpSecret();

      if (data.method === 'backup') {
        const left = typeof data.remainingBackupCodes === 'number' ? data.remainingBackupCodes : 0;
        setRemainingBackupCodes(left);
        showToast(`Masuk dengan kode cadangan. Tersisa ${left} kode cadangan.`, 'warn');
      }

      setCodeInput('');
      setFailedAttempts(0);
      setAuthError('');
      setStage('unlocked');
    } catch {
      setAuthError('Gagal menghubungi server verifikasi OTP.');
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
        setExtractedComments(Array.isArray(result.comments) ? result.comments : []);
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
    setExtractedComments([]);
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
    setExtractedComments(Array.isArray(sourceItem.comments) ? sourceItem.comments : []);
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
    let finalComments: VaultCommentItem[] =
      extractedComments.length > 0 ? extractedComments : editingItem?.comments || [];

    if (finalMedia.length === 0 && safeSource && isAllowedSocialExtractUrl(safeSource) && !isExtracting) {
      setIsExtracting(true);
      try {
        const res = await extractSocialPostMedia(safeSource);
        if (res.ok && res.media.length > 0) {
          finalMedia = res.media;
          finalPlatform = res.platform;
          finalAccount = finalAccount || res.accountName;
          if (!finalCaption && res.caption) finalCaption = res.caption;
          if (Array.isArray(res.comments) && res.comments.length > 0) {
            finalComments = res.comments;
          }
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
    const idPrefix = publicMode ? 'pv' : 'sl';
    const itemId = editingItem
      ? editingItem.id
      : `${idPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newItem: SecretVaultItem = {
      id: itemId,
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
      comments: finalComments,
      videoFailed: false,
      createdAt: editingItem ? editingItem.createdAt : new Date().toISOString(),
    };

    if (editingItem) {
      setFailedVideoIds((prev) => {
        if (!prev.has(editingItem.id)) return prev;
        const next = new Set(prev);
        next.delete(editingItem.id);
        return next;
      });
    }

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
    vaultTokenRef.current = null;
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

  // Separate playable videos, images, and unplayable/failed videos automatically
  const { videoDisplayItems, imageDisplayItems, failedDisplayItems } = useMemo(() => {
    const videos: SecretVaultItem[] = [];
    const images: SecretVaultItem[] = [];
    const failed: SecretVaultItem[] = [];

    for (const it of filteredItems) {
      const allMedia = getVaultItemMedia(it);
      const vMedia = allMedia.filter((m) => m.type === 'video');
      const iMedia = allMedia.filter((m) => m.type === 'image');
      const isFailedVideo = Boolean(it.videoFailed || failedVideoIds.has(it.id));

      if (vMedia.length > 0) {
        const videoEntry =
          iMedia.length === 0
            ? it
            : {
                ...it,
                imageUrl: vMedia[0].url,
                imageUrls: vMedia.map((m) => m.url),
                media: vMedia,
              };
        if (isFailedVideo) {
          failed.push(videoEntry);
        } else {
          videos.push(videoEntry);
        }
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

    return { videoDisplayItems: videos, imageDisplayItems: images, failedDisplayItems: failed };
  }, [filteredItems, failedVideoIds]);

  const activeFeedItems = useMemo(() => {
    if (mediaTypeFilter === 'video') return videoDisplayItems;
    if (mediaTypeFilter === 'image') return imageDisplayItems;
    if (mediaTypeFilter === 'failed') return failedDisplayItems;
    return [...videoDisplayItems, ...imageDisplayItems, ...failedDisplayItems];
  }, [mediaTypeFilter, videoDisplayItems, imageDisplayItems, failedDisplayItems]);

  const handleOpenCard = useCallback((item: SecretVaultItem, slideIdx: number) => {
    setLightboxSlideIndex(slideIdx);
    setActiveItem(item);
  }, []);

  const handleToggleGlobalMute = useCallback(() => {
    setGlobalMuted((m) => !m);
  }, []);

  const handleCardDownload = useCallback(
    (m: VaultMediaItem, label: string, idx: number, btnKey: string) => {
      void handleDownloadMedia(m, label, idx, btnKey);
    },
    [handleDownloadMedia]
  );

  const handleCardExpired = useCallback(
    (orig: SecretVaultItem) => {
      void refreshItemFromSource(orig);
    },
    [refreshItemFromSource]
  );

  const hasSignificantClockSkew = clockOffsetMs !== null && Math.abs(clockOffsetMs) > 60_000;

  if (stage === 'loading') {
    return (
      <div className="fixed inset-0 z-[200000] bg-black text-[#71767b] flex items-center justify-center font-mono text-xs tracking-widest uppercase">
        Memuat Ruang Terisolasi...
      </div>
    );
  }

  if (stage === 'setup_2fa' || stage === 'verify_2fa') {
    return (
      <div className="fixed inset-0 z-[200000] bg-black text-[#e7e9ea] flex items-center justify-center p-4 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-sm bg-[#0b0b0c] border border-[#2f3336] rounded-2xl p-6 sm:p-7"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full border border-[#2f3336] flex items-center justify-center">
                <Lock size={16} strokeWidth={1.75} className="text-[#e7e9ea]" />
              </div>
              <div>
                <h2 className="text-[15px] font-bold tracking-tight text-[#e7e9ea]">
                  Secret Lock
                </h2>
                <p className="text-[11px] text-[#71767b]">
                  {authMode === 'totp'
                    ? 'Masukkan kode autentikasi aktif'
                    : 'Masukkan kode cadangan sekali pakai'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#71767b] hover:text-[#e7e9ea] hover:bg-white/[0.08] transition-colors cursor-pointer"
              aria-label="Kunci & Keluar"
            >
              <X size={17} strokeWidth={1.75} />
            </button>
          </div>

          {statusCheckFailed && authMode === 'totp' && (
            <div className="mb-4 p-3.5 rounded-xl bg-zinc-900 border border-[#2f3336] text-xs text-zinc-200 leading-relaxed space-y-2">
              <div className="font-semibold">Status server OTP belum merespons</div>
              <p className="text-[#a1a7ad]">
                Koneksi ke server verifikasi sedang lambat atau belum siap. Kamu tetap bisa memasukkan kode OTP atau cek ulang.
              </p>
              <button
                type="button"
                onClick={() => void handleRecheckStatus()}
                disabled={isRecheckingStatus}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white underline underline-offset-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={12} strokeWidth={1.75} className={isRecheckingStatus ? 'animate-spin' : ''} />
                <span>{isRecheckingStatus ? 'Memeriksa...' : 'Coba cek ulang'}</span>
              </button>
            </div>
          )}

          {!statusCheckFailed && !serverOtpConfigured && authMode === 'totp' && (
            <div className="mb-4 p-3.5 rounded-xl bg-amber-950/35 border border-amber-800/50 text-xs text-amber-200 leading-relaxed space-y-2.5">
              <div className="font-semibold">
                {secretIsSixDigits
                  ? 'TOTP_SECRET berisi kode 6 digit'
                  : secretInvalidFormat
                  ? 'Format TOTP_SECRET belum valid'
                  : 'TOTP_SECRET belum ada di server deploy ini'}
              </div>
              <p className="text-amber-200/85">
                {secretIsSixDigits
                  ? 'Ganti isi TOTP_SECRET dengan kunci Base32 (32 karakter), bukan kode 6 digit dari Authenticator, lalu Redeploy.'
                  : secretInvalidFormat
                  ? 'Pastikan TOTP_SECRET berisi kunci Base32 minimal 16 karakter (huruf A–Z dan angka 2–7), lalu Redeploy.'
                  : 'Secrets dari Google AI Studio tidak ikut tersalin otomatis ke Vercel/server deploy. Salin nilai TOTP_SECRET yang sama ke Environment Variables di dashboard hosting, lalu Redeploy.'}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                {remainingBackupCodes > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('backup');
                      setCodeInput('');
                      setAuthError('');
                      otpInputRef.current?.focus();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-black bg-[#e7e9ea] hover:bg-white px-3 py-1.5 rounded-full cursor-pointer transition-colors"
                  >
                    <span>Pakai kode cadangan ({remainingBackupCodes})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGoToSetupOtp}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white underline underline-offset-2 cursor-pointer"
                >
                  <KeyRound size={12} strokeWidth={1.75} />
                  <span>Buka /setup-otp</span>
                </button>
              </div>
            </div>
          )}

          {hasSignificantClockSkew && authMode === 'totp' && (
            <div className="mb-4 flex items-start gap-2 text-[11px] text-amber-200 bg-amber-950/35 border border-amber-800/40 px-3 py-2 rounded-xl">
              <AlertCircle size={13} strokeWidth={1.75} className="shrink-0 mt-0.5" />
              <span>
                waktu server tidak sinkron — selisih sekitar {Math.round(Math.abs(clockOffsetMs!) / 1000)} detik.
              </span>
            </div>
          )}

          <form onSubmit={handleVerify2fa} autoComplete="off" className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-[11px] font-medium text-[#71767b]">
                  {authMode === 'totp' ? 'Kode 6 Digit' : 'Kode Cadangan'}
                </label>
                {authMode === 'totp' && (
                  <span className="text-[11px] font-mono tabular-nums text-[#71767b]">
                    {totpRemainingSec}d
                  </span>
                )}
              </div>
              <input
                ref={otpInputRef}
                type="text"
                inputMode={authMode === 'totp' ? 'numeric' : 'text'}
                pattern={authMode === 'totp' ? '[0-9]*' : undefined}
                name={authMode === 'totp' ? 'sl_otp_code' : 'sl_backup_code'}
                autoComplete={authMode === 'totp' ? 'one-time-code' : 'off'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                value={codeInput}
                onChange={(e) => {
                  const next =
                    authMode === 'totp'
                      ? e.target.value.replace(/\D/g, '').slice(0, 6)
                      : e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
                  setCodeInput(next);
                  if (authError && serverOtpConfigured) setAuthError('');
                  if (authMode === 'totp' && serverOtpConfigured && next.length === 6) {
                    void handleVerify2fa(undefined, next);
                  }
                }}
                onPaste={(e: ClipboardEvent<HTMLInputElement>) => {
                  const pasted = e.clipboardData.getData('text');
                  const cleaned =
                    authMode === 'totp'
                      ? pasted.replace(/\D/g, '').slice(0, 6)
                      : pasted.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
                  if (cleaned) {
                    e.preventDefault();
                    setCodeInput(cleaned);
                    if (authError && serverOtpConfigured) setAuthError('');
                    if (authMode === 'totp' && serverOtpConfigured && cleaned.length === 6) {
                      void handleVerify2fa(undefined, cleaned);
                    }
                  }
                }}
                placeholder={authMode === 'totp' ? '000000' : 'XXXX-XXXX'}
                autoFocus
                className="w-full bg-black border border-[#2f3336] focus:border-[#e7e9ea] rounded-xl px-4 py-3.5 text-center text-2xl font-mono font-bold tracking-[0.35em] text-[#e7e9ea] placeholder:text-[#2f3336] outline-none transition-colors"
              />
              {authMode === 'totp' && (
                <div className="mt-2 h-[2px] w-full bg-[#1d1f22] rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-700 ease-linear ${
                      totpRemainingSec <= 5 ? 'bg-amber-400' : 'bg-[#e7e9ea]/60'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, (totpRemainingSec / 30) * 100))}%` }}
                  />
                </div>
              )}
            </div>

            {authError && (
              <div className="flex items-start gap-2 text-xs text-red-300 bg-red-950/40 border border-red-900/50 px-3.5 py-2.5 rounded-xl leading-relaxed">
                <AlertCircle size={14} strokeWidth={1.75} className="shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={
                isVerifying ||
                (authMode === 'totp'
                  ? !serverOtpConfigured || codeInput.replace(/\D/g, '').length !== 6
                  : codeInput.replace(/[^A-Z0-9]/gi, '').length < 6)
              }
              className="w-full bg-[#e7e9ea] text-black hover:bg-white disabled:opacity-35 py-3 px-5 rounded-full text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <span>{isVerifying ? 'Memverifikasi...' : 'Masuk'}</span>
            </button>

            <div className="flex items-center justify-between pt-1 text-xs text-[#71767b]">
              <button
                type="button"
                onClick={() => {
                  const nextMode = authMode === 'totp' ? 'backup' : 'totp';
                  setAuthMode(nextMode);
                  setCodeInput('');
                  setAuthError('');
                  otpInputRef.current?.focus();
                }}
                className="hover:text-[#e7e9ea] transition-colors cursor-pointer"
              >
                {authMode === 'totp'
                  ? `Pakai kode cadangan${remainingBackupCodes > 0 ? ` (${remainingBackupCodes})` : ''}`
                  : 'Pakai kode Authenticator'}
              </button>

              <button
                type="button"
                onClick={handleGoToSetupOtp}
                className="hover:text-[#e7e9ea] transition-colors cursor-pointer"
              >
                Setup OTP
              </button>
            </div>

            <button
              type="button"
              onClick={onExit}
              className="w-full py-1.5 text-xs font-medium text-[#71767b] hover:text-[#e7e9ea] transition-colors cursor-pointer"
            >
              Kembali
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200000] bg-black text-[#e7e9ea] overflow-y-auto">
      {/* Minimal X-style Top Bar */}
      <header className="sticky top-0 z-30 bg-black/90 backdrop-blur-md border-b border-[#2f3336]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {publicMode ? (
              <>
                <button
                  type="button"
                  onClick={onExit}
                  title="Kembali ke Beranda"
                  aria-label="Kembali ke Beranda"
                  className="w-8 h-8 -ml-1 rounded-full hover:bg-white/10 text-[#e7e9ea] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft size={17} strokeWidth={1.75} />
                </button>
                <Film size={16} strokeWidth={1.75} className="text-[#e7e9ea] shrink-0" />
                <h1 className="text-[15px] font-bold tracking-tight truncate">Video</h1>
              </>
            ) : (
              <>
                <Lock size={16} strokeWidth={1.75} className="text-[#e7e9ea] shrink-0" />
                <h1 className="text-[15px] font-bold tracking-tight truncate">Secret Lock</h1>
              </>
            )}
            <span className="hidden sm:inline text-xs text-[#71767b] tabular-nums">
              · {items.length}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {activeFeedItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setLightboxSlideIndex(0);
                  setActiveItem(activeFeedItems[0]);
                }}
                title="Mode layar penuh"
                aria-label="Mode layar penuh"
                className="w-9 h-9 rounded-full hover:bg-white/10 text-[#e7e9ea] flex items-center justify-center transition-colors cursor-pointer"
              >
                <Maximize2 size={17} strokeWidth={1.75} />
              </button>
            )}
            {!publicMode && (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-9 h-9 rounded-full hover:bg-[#f91880]/10 text-[#71767b] hover:text-[#f91880] flex items-center justify-center transition-colors cursor-pointer"
                  title="Reset Vault & 2FA"
                  aria-label="Reset Vault & 2FA"
                >
                  <RotateCcw size={17} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="w-9 h-9 rounded-full hover:bg-white/10 text-[#e7e9ea] flex items-center justify-center transition-colors cursor-pointer"
                  title="Kunci & Keluar"
                  aria-label="Kunci & Keluar"
                >
                  <Lock size={17} strokeWidth={1.75} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => openAddModal('')}
              className="ml-1 inline-flex items-center gap-1.5 bg-[#e7e9ea] text-black hover:bg-white h-8 px-3.5 rounded-full text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus size={15} strokeWidth={2} />
              <span className="hidden sm:inline">Tambah</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
        {/* Clean X-style quick link composer */}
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
            placeholder="Tempel link Instagram, Threads, atau X..."
            className="flex-1 min-w-0 bg-[#0a0a0a] border border-[#2f3336] focus:border-[#1d9bf0] rounded-full px-4 py-2.5 text-[13px] text-[#e7e9ea] placeholder-[#71767b] outline-none transition-colors"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1d9bf0] hover:bg-[#1a8cd8] text-white text-[13px] font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus size={15} strokeWidth={2} />
            <span>Ambil</span>
          </button>
        </form>

        {/* X-style Underline Tabs & Search */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#2f3336]">
            <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(
                [
                  {
                    id: 'all' as const,
                    label: 'Semua',
                    count: videoDisplayItems.length + imageDisplayItems.length + failedDisplayItems.length,
                  },
                  { id: 'video' as const, label: 'Video', count: videoDisplayItems.length },
                  { id: 'image' as const, label: 'Gambar', count: imageDisplayItems.length },
                  { id: 'failed' as const, label: 'Failed', count: failedDisplayItems.length },
                ] as const
              ).map((tab) => {
                const active = mediaTypeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMediaTypeFilter(tab.id)}
                    className={`relative px-4 py-3 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active ? 'text-[#e7e9ea] font-bold' : 'text-[#71767b] hover:text-[#e7e9ea] hover:bg-white/[0.04]'
                    }`}
                  >
                    <span>
                      {tab.label}{' '}
                      <span className={`tabular-nums text-[12px] ${active ? 'text-[#71767b] font-normal' : 'text-[#71767b]/80'}`}>
                        {tab.count}
                      </span>
                    </span>
                    {active && (
                      <motion.span
                        layoutId={publicMode ? 'public-video-tab-indicator' : 'secret-vault-tab-indicator'}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-[#1d9bf0]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64 pb-2.5 sm:pb-1.5">
              <Search size={15} strokeWidth={1.75} className="absolute left-3.5 top-1/2 -translate-y-1/2 -mt-0.5 text-[#71767b]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari caption, akun..."
                className="w-full bg-[#0a0a0a] border border-[#2f3336] focus:border-[#1d9bf0] rounded-full pl-9 pr-3 py-1.5 text-[12px] text-[#e7e9ea] placeholder-[#71767b] outline-none transition-colors"
              />
            </div>
          </div>

          {availableCategories.length > 0 && (
            <div className="flex items-center gap-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-1">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`text-xs whitespace-nowrap transition-colors cursor-pointer ${
                  categoryFilter === 'all'
                    ? 'text-[#e7e9ea] font-semibold'
                    : 'text-[#71767b] hover:text-[#e7e9ea]'
                }`}
              >
                Semua Kategori
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`text-xs whitespace-nowrap transition-colors cursor-pointer ${
                    categoryFilter === cat
                      ? 'text-[#1d9bf0] font-semibold'
                      : 'text-[#71767b] hover:text-[#e7e9ea]'
                  }`}
                >
                  #{cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Separated Video, Image & Failed Masonry Sections */}
        {activeFeedItems.length === 0 ? (
          <div className="py-20 text-center border border-[#2f3336] rounded-3xl px-4 bg-[#050505]">
            <p className="text-sm font-medium text-[#e7e9ea]">
              {items.length === 0
                ? 'Belum ada media tersimpan'
                : mediaTypeFilter === 'video'
                ? 'Belum ada video yang bisa diputar'
                : mediaTypeFilter === 'image'
                ? 'Belum ada gambar yang cocok'
                : mediaTypeFilter === 'failed'
                ? 'Tidak ada video yang gagal diputar'
                : 'Tidak ada hasil yang cocok'}
            </p>
            <p className="text-xs text-[#71767b] mt-1 mb-5">
              {mediaTypeFilter === 'failed'
                ? 'Video yang tidak dapat diputar langsung akan dipindahkan ke sini secara otomatis.'
                : 'Tempel link dari Instagram, Threads, atau X — atau unggah media manual.'}
            </p>
            {items.length === 0 && (
              <button
                type="button"
                onClick={() => openAddModal('')}
                className="inline-flex items-center gap-1.5 bg-[#e7e9ea] text-black hover:bg-white px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus size={14} strokeWidth={2} />
                <span>Tambah Media Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-9">
            {(mediaTypeFilter === 'all' || mediaTypeFilter === 'video') && videoDisplayItems.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-[#e7e9ea]">
                  <Film size={15} strokeWidth={1.75} className="text-[#71767b]" />
                  <h2 className="text-xs font-bold tracking-wide uppercase">Video</h2>
                  <span className="text-xs text-[#71767b] tabular-nums">{videoDisplayItems.length}</span>
                </div>
                <div className="columns-2 sm:columns-3 lg:columns-4 gap-3 sm:gap-4 space-y-4">
                  {videoDisplayItems.map((item) => (
                    <VaultMasonryCard
                      key={`vid-${item.id}`}
                      item={item}
                      originalItem={items.find((orig) => orig.id === item.id) || item}
                      cardKey={`vid-card-${item.id}`}
                      isPostActive={!activeItem && !isAddOpen}
                      isMuted={globalMuted}
                      autoplayInView
                      downloadingKey={downloadingKey}
                      downloadedKey={downloadedKey}
                      onOpen={handleOpenCard}
                      onToggleMute={handleToggleGlobalMute}
                      onDownloadSlide={handleCardDownload}
                      onExpiredOrBroken={handleCardExpired}
                      onPlaybackFailed={handleMarkVideoFailed}
                    />
                  ))}
                </div>
              </section>
            )}

            {(mediaTypeFilter === 'all' || mediaTypeFilter === 'image') && imageDisplayItems.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-[#e7e9ea]">
                  <ImageIcon size={15} strokeWidth={1.75} className="text-[#71767b]" />
                  <h2 className="text-xs font-bold tracking-wide uppercase">Gambar</h2>
                  <span className="text-xs text-[#71767b] tabular-nums">{imageDisplayItems.length}</span>
                </div>
                <div className="columns-2 sm:columns-3 lg:columns-4 gap-3 sm:gap-4 space-y-4">
                  {imageDisplayItems.map((item) => (
                    <VaultMasonryCard
                      key={`img-${item.id}`}
                      item={item}
                      originalItem={items.find((orig) => orig.id === item.id) || item}
                      cardKey={`img-card-${item.id}`}
                      isPostActive={!activeItem && !isAddOpen}
                      isMuted={globalMuted}
                      autoplayInView={false}
                      downloadingKey={downloadingKey}
                      downloadedKey={downloadedKey}
                      onOpen={handleOpenCard}
                      onToggleMute={handleToggleGlobalMute}
                      onDownloadSlide={handleCardDownload}
                      onExpiredOrBroken={handleCardExpired}
                      onPlaybackFailed={handleMarkVideoFailed}
                    />
                  ))}
                </div>
              </section>
            )}

            {(mediaTypeFilter === 'all' || mediaTypeFilter === 'failed') && failedDisplayItems.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-[#e7e9ea]">
                  <ExternalLink size={15} strokeWidth={1.75} className="text-[#71767b]" />
                  <h2 className="text-xs font-bold tracking-wide uppercase">Failed</h2>
                  <span className="text-xs text-[#71767b] tabular-nums">{failedDisplayItems.length}</span>
                </div>
                <div className="columns-2 sm:columns-3 lg:columns-4 gap-3 sm:gap-4 space-y-4">
                  {failedDisplayItems.map((item) => (
                    <VaultMasonryCard
                      key={`fail-${item.id}`}
                      item={item}
                      originalItem={items.find((orig) => orig.id === item.id) || item}
                      cardKey={`fail-card-${item.id}`}
                      isPostActive={false}
                      isMuted={globalMuted}
                      autoplayInView={false}
                      downloadingKey={downloadingKey}
                      downloadedKey={downloadedKey}
                      onOpen={handleOpenCard}
                      onToggleMute={handleToggleGlobalMute}
                      onDownloadSlide={handleCardDownload}
                      onExpiredOrBroken={handleCardExpired}
                      onPlaybackFailed={handleMarkVideoFailed}
                    />
                  ))}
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
            refreshingCommentsId={refreshingCommentsId}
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
            onFetchComments={(it) => void handleFetchComments(it)}
            onPlaybackFailed={handleMarkVideoFailed}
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
