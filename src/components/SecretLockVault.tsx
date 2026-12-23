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
  LogOut,
  History,
  MoreHorizontal,
  ClipboardPaste,
  LayoutGrid,
} from 'lucide-react';
import Hls from 'hls.js';
import {
  type LegacyVaultMeta,
  type SecretVaultItem,
  type SocialPlatform,
  type VaultCommentItem,
  type VaultMediaItem,
  buildSocialHlsProxyUrl,
  buildSocialProxyUrl,
  buildSocialVideoProxyUrl,
  cacheSingleVaultMediaUrl,
  clearAllSecretItems,
  compressUploadedImageFile,
  computeTotpRemainingSeconds,
  createSecretItem,
  deleteLocalVideoFile,
  deleteSecretItem,
  destroyStoredVault,
  downloadVaultMediaItem,
  extractSocialPostMedia,
  fetchLegacyVaultMeta,
  fetchSecretItems,
  fetchSecretLockStatus,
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
  logoutSecretLock,
  parseSocialSourceUrl,
  regenerateSecretLockBackupCodes,
  restoreLegacyVault,
  revokeAllVaultObjectUrls,
  sanitizeExternalUrl,
  saveLocalVideoFile,
  updateSecretItem,
  verifySecretLockOtp,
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
  x: 'X',
  website: 'Website',
};

const PLATFORM_ORDER: readonly SocialPlatform[] = ['instagram', 'x', 'threads', 'website'] as const;

function PlatformMarkIcon({ platform, size = 14 }: { platform: SocialPlatform; size?: number }) {
  if (platform === 'instagram') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (platform === 'x') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  if (platform === 'threads') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 12c0 4.418-3.134 8-7 8s-7-3.582-7-8 3.134-8 7-8c3.1 0 5.6 1.7 6.5 4.2" />
        <path d="M15.5 11.5c0 2.2-1.4 3.8-3.5 3.8-1.7 0-2.9-.9-2.9-2.2 0-1.4 1.3-2.3 3.3-2.3 1.4 0 2.7.5 3.6 1.4.8.8 1.2 1.8 1.2 3 0 .8-.2 1.6-.6 2.2" />
        <path d="M9.6 9.1c.6-.7 1.6-1.1 2.8-1.1 1.9 0 3.1 1.1 3.1 3.5" />
      </svg>
    );
  }
  return <Link2 size={size} strokeWidth={1.85} aria-hidden="true" />;
}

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
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);
  const [tapFeedback, setTapFeedback] = useState<'play' | 'pause' | null>(null);
  const [seekFeedback, setSeekFeedback] = useState<'-10d' | '+10d' | null>(null);
  const triggeredRefreshRef = useRef<boolean>(false);
  const notifiedFailRef = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const seekTrackRef = useRef<HTMLDivElement | null>(null);
  const lastLiveSeekCommitRef = useRef<number>(0);
  const lastTimeEmitRef = useRef<number>(0);
  const hideControlsTimerRef = useRef<number | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const lastTapInfoRef = useRef<{ time: number; xRatio: number } | null>(null);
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
    setPlaybackRate(1);
    setControlsVisible(true);
    setTapFeedback(null);
    setSeekFeedback(null);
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

  const scheduleHideControls = useCallback(() => {
    if (!interactiveVideo) return;
    if (hideControlsTimerRef.current) window.clearTimeout(hideControlsTimerRef.current);
    setControlsVisible(true);
    hideControlsTimerRef.current = window.setTimeout(() => {
      const vid = videoRef.current;
      if (vid && !vid.paused && !isScrubbingRef.current) {
        setControlsVisible(false);
      }
    }, 3000);
  }, [interactiveVideo]);

  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) window.clearTimeout(hideControlsTimerRef.current);
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
    };
  }, []);

  const flashTapIcon = useCallback((kind: 'play' | 'pause') => {
    setTapFeedback(kind);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setTapFeedback(null), 520);
  }, []);

  const flashSeekBadge = useCallback((kind: '-10d' | '+10d') => {
    setSeekFeedback(kind);
    if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
    seekFeedbackTimerRef.current = window.setTimeout(() => setSeekFeedback(null), 600);
  }, []);

  const cyclePlaybackRate = useCallback(
    (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      const rates = [1, 1.25, 1.5, 2];
      setPlaybackRate((prev) => {
        const idx = rates.indexOf(prev);
        const next = rates[(idx + 1) % rates.length];
        if (videoRef.current) videoRef.current.playbackRate = next;
        return next;
      });
      scheduleHideControls();
    },
    [scheduleHideControls]
  );

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, currentSrc]);

  useEffect(() => {
    if (!interactiveVideo) return;
    if (!isPlaying || isScrubbing) {
      if (hideControlsTimerRef.current) window.clearTimeout(hideControlsTimerRef.current);
      setControlsVisible(true);
    } else {
      scheduleHideControls();
    }
  }, [interactiveVideo, isPlaying, isScrubbing, scheduleHideControls]);

  const togglePlayPause = useCallback(
    (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      const vid = videoRef.current;
      if (!vid || failed) return;
      if (vid.paused) {
        setUserPaused(false);
        attemptAutoplay(vid, isMuted);
        if (interactiveVideo) flashTapIcon('play');
      } else {
        setUserPaused(true);
        vid.pause();
        if (interactiveVideo) flashTapIcon('pause');
      }
      scheduleHideControls();
    },
    [failed, isMuted, attemptAutoplay, interactiveVideo, flashTapIcon, scheduleHideControls]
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

  // Throttled (~10Hz) timeline updates ONLY when interactive video viewer is open (no 60Hz churn in grid)
  useEffect(() => {
    if (!interactiveVideo || item.type !== 'video' || !isPlaying || isScrubbing || failed) return;
    let rafId = 0;
    const tick = (now: number) => {
      if (now - lastTimeEmitRef.current >= 100) {
        lastTimeEmitRef.current = now;
        const vid = videoRef.current;
        if (vid && !isScrubbingRef.current) {
          if (Number.isFinite(vid.currentTime)) setCurrentTime(vid.currentTime);
          if (Number.isFinite(vid.duration) && vid.duration > 0) setDuration(vid.duration);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [interactiveVideo, item.type, isPlaying, isScrubbing, failed]);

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
            className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 h-10 px-3.5 rounded-2xl bg-black/70 hover:bg-white text-white hover:text-zinc-950 backdrop-blur-md border border-white/15 transition-all duration-150 active:scale-95 text-xs font-semibold"
          >
            <ExternalLink className="w-4 h-4 shrink-0" strokeWidth={1.85} />
            <span>{isXSource ? 'Buka X' : 'Sumber'}</span>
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
    // Lightweight poster-only card mode when rendered inside the masonry grid (prevents simultaneous video decoding & lag)
    if (!interactiveVideo && !autoplayInView) {
      return (
        <div
          ref={containerRef}
          className={`relative w-full ${
            posterSrc && !posterFailed ? 'min-h-[160px]' : 'aspect-[4/5] min-h-[180px]'
          } rounded-2xl overflow-hidden bg-zinc-950 flex items-center justify-center select-none`}
        >
          {posterSrc && !posterFailed ? (
            <img
              src={posterSrc}
              alt={alt}
              loading="lazy"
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
                if (
                  item.poster &&
                  isSocialCdnProxyEligible(item.poster) &&
                  !posterSrc.startsWith('/api/img')
                ) {
                  setPosterSrc(buildSocialProxyUrl(item.poster));
                } else {
                  setPosterFailed(true);
                }
              }}
              className={`w-full h-full object-cover block ${
                hoverZoom ? 'transition-transform duration-300 group-hover:scale-[1.02]' : ''
              }`}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-zinc-950">
              <Film className="w-7 h-7 text-zinc-700" strokeWidth={1.5} />
            </div>
          )}

          {/* Modern centered frosted play badge */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-black/55 backdrop-blur-md border border-white/25 flex items-center justify-center text-white shadow-2xl transition-transform duration-200 ease-out group-hover:scale-105">
              <Play className="w-6 h-6 translate-x-[1.5px] fill-white" strokeWidth={1.75} />
            </div>
          </div>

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
              className="absolute top-3 left-3 z-20 w-10 h-10 rounded-2xl bg-black/60 hover:bg-white hover:text-zinc-950 backdrop-blur-md border border-white/15 disabled:opacity-60 text-white flex items-center justify-center cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 transition-all duration-150 active:scale-95"
            >
              {isDownloading ? (
                <Loader2 className="w-[18px] h-[18px] animate-spin" strokeWidth={1.85} />
              ) : isDownloaded ? (
                <Check className="w-[18px] h-[18px] text-emerald-400" strokeWidth={2.1} />
              ) : (
                <Download className="w-[18px] h-[18px]" strokeWidth={1.85} />
              )}
            </button>
          )}
        </div>
      );
    }

    const handleVideoSurfaceClick = (e: {
      stopPropagation: () => void;
      clientX: number;
      currentTarget: HTMLElement;
    }) => {
      e.stopPropagation();
      if (!interactiveVideo) {
        togglePlayPause(e);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const xRatio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      const now = Date.now();
      const prev = lastTapInfoRef.current;

      if (prev && now - prev.time < 260) {
        if (tapTimerRef.current) {
          window.clearTimeout(tapTimerRef.current);
          tapTimerRef.current = null;
        }
        lastTapInfoRef.current = null;
        const vid = videoRef.current;
        if (vid && Number.isFinite(vid.duration) && vid.duration > 0) {
          if (xRatio < 0.35) {
            commitSeekTime(vid.currentTime - 10, true);
            flashSeekBadge('-10d');
          } else if (xRatio > 0.65) {
            commitSeekTime(vid.currentTime + 10, true);
            flashSeekBadge('+10d');
          } else {
            togglePlayPause(e);
          }
        }
        scheduleHideControls();
        return;
      }

      lastTapInfoRef.current = { time: now, xRatio };
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
      tapTimerRef.current = window.setTimeout(() => {
        lastTapInfoRef.current = null;
        togglePlayPause(e);
      }, 220);
    };

    return (
      <div
        ref={containerRef}
        onPointerMove={() => {
          if (interactiveVideo) scheduleHideControls();
        }}
        className={`relative w-full ${
          fullScreenSlide ? 'h-full' : loaded ? 'h-full' : 'min-h-[180px]'
        } bg-black flex items-center justify-center select-none`}
      >
        {(!loaded || isResolvingLocal) && (
          <div className="absolute inset-0 flex items-center justify-center bg-black rounded-xl pointer-events-none overflow-hidden">
            {posterSrc && (
              <img
                src={posterSrc}
                alt={alt}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain opacity-60"
              />
            )}
            <div className="absolute w-7 h-7 rounded-full border-2 border-white/25 border-t-[#1d9bf0] animate-spin" />
          </div>
        )}
        {loaded && isBuffering && (
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="w-9 h-9 rounded-full bg-black/65 flex items-center justify-center">
              <Loader2 className="w-5 h-5 text-white animate-spin" />
            </div>
          </div>
        )}
        {tapFeedback && interactiveVideo && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <motion.div
              key={tapFeedback}
              initial={{ opacity: 0.9, scale: 0.85 }}
              animate={{ opacity: 0, scale: 1.35 }}
              transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
              className="w-16 h-16 rounded-full bg-black/70 flex items-center justify-center text-white"
            >
              {tapFeedback === 'play' ? (
                <Play className="w-7 h-7 translate-x-[2px] fill-white" strokeWidth={1.75} />
              ) : (
                <Pause className="w-7 h-7 fill-white" strokeWidth={1.75} />
              )}
            </motion.div>
          </div>
        )}
        {seekFeedback && interactiveVideo && (
          <div
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 ${
              seekFeedback === '-10d' ? 'left-[14%]' : 'right-[14%]'
            }`}
          >
            <motion.div
              key={seekFeedback}
              initial={{ opacity: 0.95, scale: 0.9 }}
              animate={{ opacity: 0, scale: 1.15 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="px-3.5 py-2 rounded-full bg-black/80 text-white text-sm font-bold tabular-nums"
            >
              {seekFeedback}
            </motion.div>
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
            el.playbackRate = playbackRate;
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
            if (isScrubbingRef.current || interactiveVideo) return;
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
          onClick={handleVideoSurfaceClick}
          className={`w-full h-full object-contain cursor-pointer block ${
            fullScreenSlide ? '' : 'rounded-2xl'
          } ${loaded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-200`}
        />
        {loaded && (() => {
          const hasDuration = duration > 0 && Number.isFinite(duration);
          const displayTime = isScrubbing && scrubTime !== null ? scrubTime : currentTime;
          const progressPct = hasDuration ? Math.max(0, Math.min(100, (displayTime / duration) * 100)) : 0;
          const bufferedPct = hasDuration ? Math.max(0, Math.min(100, (bufferedEnd / duration) * 100)) : 0;
          const previewRatio = isScrubbing && hasDuration ? progressPct / 100 : hoverRatio;
          const previewTime = previewRatio !== null && hasDuration ? previewRatio * duration : null;
          const showBar = !interactiveVideo || controlsVisible || !isPlaying || isScrubbing;

          if (interactiveVideo) {
            return (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  scheduleHideControls();
                }}
                onPointerMove={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  scheduleHideControls();
                }}
                onTouchMove={(e) => e.stopPropagation()}
                className={`absolute inset-x-0 bottom-0 z-20 flex flex-col gap-1.5 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3.5 sm:px-6 pt-12 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-opacity duration-200 ${
                  showBar ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
              >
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
                    className="group/scrub relative w-full h-9 flex items-center cursor-pointer touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-full"
                  >
                    {previewTime !== null && previewRatio !== null && (
                      <div
                        style={{ left: `${Math.max(8, Math.min(92, previewRatio * 100))}%` }}
                        className={`pointer-events-none absolute -top-7 -translate-x-1/2 px-2.5 py-1 rounded-lg bg-zinc-900/95 border border-white/10 text-xs font-semibold text-white tabular-nums whitespace-nowrap transition-opacity duration-100 ${
                          isScrubbing ? 'opacity-100' : 'opacity-0 group-hover/scrub:opacity-100'
                        }`}
                      >
                        {formatVideoTime(previewTime)}
                      </div>
                    )}
                    <div
                      className={`relative w-full rounded-full bg-white/25 overflow-hidden transition-[height] duration-100 ${
                        isScrubbing ? 'h-1.5' : 'h-1 group-hover/scrub:h-1.5'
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
                      className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-lg transition-transform duration-100 ${
                        isScrubbing ? 'w-4 h-4 scale-110' : 'w-3.5 h-3.5 scale-95 group-hover/scrub:scale-110'
                      }`}
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? 'Jeda video' : 'Putar video'}
                      title={isPlaying ? 'Jeda video' : 'Putar video'}
                      className="shrink-0 w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
                    >
                      {isPlaying ? (
                        <Pause className="w-5 h-5 fill-white" strokeWidth={1.75} />
                      ) : (
                        <Play className="w-5 h-5 translate-x-[1px] fill-white" strokeWidth={1.75} />
                      )}
                    </button>

                    {hasDuration && (
                      <span className="shrink-0 text-[13px] text-white/95 font-medium tabular-nums leading-none whitespace-nowrap pl-1">
                        {formatVideoTime(displayTime)}
                        <span className="text-white/55"> / {formatVideoTime(duration)}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={cyclePlaybackRate}
                      aria-label="Kecepatan putar"
                      title="Ganti kecepatan putar"
                      className="h-10 px-3 rounded-2xl bg-white/10 hover:bg-white/20 text-[13px] font-semibold text-white tabular-nums cursor-pointer transition-all active:scale-95"
                    >
                      {playbackRate}x
                    </button>

                    {onToggleMute && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleMute();
                          scheduleHideControls();
                        }}
                        aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                        title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                        className="w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
                      >
                        {isMuted ? (
                          <VolumeX className="w-5 h-5" strokeWidth={1.85} />
                        ) : (
                          <Volume2 className="w-5 h-5" strokeWidth={1.85} />
                        )}
                      </button>
                    )}

                    {onFullscreen && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onFullscreen();
                          scheduleHideControls();
                        }}
                        aria-label="Layar penuh"
                        title="Layar penuh"
                        className="w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
                      >
                        <Maximize2 className="w-[19px] h-[19px]" strokeWidth={1.85} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerMove={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              className="absolute inset-x-0 bottom-0 z-20 flex items-center bg-gradient-to-t from-black/85 to-transparent rounded-b-2xl px-2.5 pb-2.5 pt-8 gap-2.5"
            >
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Jeda video' : 'Putar video'}
                title={isPlaying ? 'Jeda video' : 'Putar video'}
                className="shrink-0 w-9 h-9 rounded-xl bg-black/65 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-white" strokeWidth={1.85} />
                ) : (
                  <Play className="w-4 h-4 translate-x-[1px] fill-white" strokeWidth={1.85} />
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
                  className="group/scrub relative flex-1 h-8 flex items-center cursor-pointer touch-none select-none outline-none rounded-full"
                >
                  <div className="relative w-full h-1 rounded-full bg-white/25 overflow-hidden">
                    <div
                      style={{ width: `${bufferedPct}%` }}
                      className="absolute inset-y-0 left-0 bg-white/40 rounded-full"
                    />
                    <div
                      style={{ width: `${progressPct}%` }}
                      className="absolute inset-y-0 left-0 bg-white rounded-full"
                    />
                  </div>
                </div>
              )}
              {hasDuration && (
                <span className="shrink-0 text-[11px] text-white/90 font-medium tabular-nums leading-none whitespace-nowrap">
                  {formatVideoTime(displayTime)}/{formatVideoTime(duration)}
                </span>
              )}
            </div>
          );
        })()}
        {!interactiveVideo && loaded && (
          <div className="absolute top-3 left-3 z-20 flex items-center gap-2 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-150">
            {onToggleMute && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMute();
                }}
                aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                className="w-10 h-10 rounded-2xl bg-black/60 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
              >
                {isMuted ? (
                  <VolumeX className="w-[18px] h-[18px]" strokeWidth={1.85} />
                ) : (
                  <Volume2 className="w-[18px] h-[18px]" strokeWidth={1.85} />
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
                className="w-10 h-10 rounded-2xl bg-black/60 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
              >
                <Maximize2 className="w-[18px] h-[18px]" strokeWidth={1.85} />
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
                className="w-10 h-10 rounded-2xl bg-black/60 hover:bg-white hover:text-zinc-950 backdrop-blur-md border border-white/15 disabled:opacity-60 text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
              >
                {isDownloading ? (
                  <Loader2 className="w-[18px] h-[18px] animate-spin" strokeWidth={1.85} />
                ) : isDownloaded ? (
                  <Check className="w-[18px] h-[18px] text-emerald-400" strokeWidth={2.1} />
                ) : (
                  <Download className="w-[18px] h-[18px]" strokeWidth={1.85} />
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
        className={`w-full h-full object-contain block ${
          fullScreenSlide ? '' : 'rounded-2xl'
        } ${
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
          className="absolute top-3 left-3 z-20 w-10 h-10 rounded-2xl bg-black/60 hover:bg-white hover:text-zinc-950 backdrop-blur-md border border-white/15 disabled:opacity-60 text-white flex items-center justify-center cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 transition-all duration-150 active:scale-95"
        >
          {isDownloading ? (
            <Loader2 className="w-[18px] h-[18px] animate-spin" strokeWidth={1.85} />
          ) : isDownloaded ? (
            <Check className="w-[18px] h-[18px] text-emerald-400" strokeWidth={2.1} />
          ) : (
            <Download className="w-[18px] h-[18px]" strokeWidth={1.85} />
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
            ? 'flex-1 min-h-0'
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
                  className="absolute top-3 left-3 z-20 w-10 h-10 rounded-2xl bg-black/65 hover:bg-rose-600 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                >
                  <Trash2 size={17} strokeWidth={1.85} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Counter "1/3" (only shown for multi-media carousels outside fullscreen theater) */}
        {media.length > 1 && !fullScreenSlide && (
          <div
            aria-label={`${currentIndex + 1}/${media.length}`}
            className={`absolute z-20 rounded-xl bg-black/60 backdrop-blur-md text-white font-semibold tabular-nums pointer-events-none select-none ${
              compact
                ? 'top-2.5 right-2.5 px-2 py-0.5 text-[11px]'
                : reserveCloseSpace
                ? 'top-3.5 right-16 px-3 py-1 text-xs'
                : 'top-3.5 right-3.5 px-3 py-1 text-xs'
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
              className={`absolute left-3 top-1/2 -translate-y-1/2 z-20 rounded-full bg-black/55 hover:bg-black/85 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
                compact ? 'w-10 h-10 hidden sm:flex sm:opacity-0 sm:group-hover:opacity-100' : 'w-12 h-12'
              }`}
            >
              <ChevronLeft className={compact ? 'w-5 h-5' : 'w-6 h-6'} strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Media berikutnya"
              className={`absolute right-3 top-1/2 -translate-y-1/2 z-20 rounded-full bg-black/55 hover:bg-black/85 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
                compact ? 'w-10 h-10 hidden sm:flex sm:opacity-0 sm:group-hover:opacity-100' : 'w-12 h-12'
              }`}
            >
              <ChevronRight className={compact ? 'w-5 h-5' : 'w-6 h-6'} strokeWidth={2} />
            </button>
          </>
        )}

        {/* Pagination dots indicator (hidden on fullscreen video bar to stay clean) */}
        {media.length > 1 && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-md max-w-[85%] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
              fullScreenSlide ? 'bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+5rem))]' : 'bottom-3'
            }`}
          >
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
                      ? 'w-4 h-1.5 bg-white'
                      : 'w-5 h-2 bg-white'
                    : 'w-1.5 h-1.5 bg-white/40 hover:bg-white/75'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Optional thumbnail strip in lightbox/preview for fast multi-slide jumping */}
      {showThumbStrip && media.length > 1 && (
        <div className="w-full pt-3 shrink-0">
          <div
            ref={thumbStripRef}
            className="flex items-center justify-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                  className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden shrink-0 transition-all cursor-pointer ${
                    isSelected
                      ? 'ring-2 ring-white opacity-100 scale-105'
                      : 'opacity-45 hover:opacity-85'
                  }`}
                >
                  {m.type === 'video' && !m.poster ? (
                    <div className="w-full h-full bg-zinc-900 flex items-center justify-center text-white">
                      <Play className="w-4 h-4 fill-white" />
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
        className={`inline-flex items-center justify-center gap-1.5 h-11 px-4 text-xs sm:text-sm rounded-2xl font-medium transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
          isArmed
            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
            : 'bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/[0.12] border border-white/[0.08]'
        }`}
        aria-pressed={isArmed}
        title="Langkah 1: Aktifkan akses link"
      >
        <Lock size={16} strokeWidth={1.85} />
        <span>{isArmed ? 'Siap' : 'Buka'}</span>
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
          className="inline-flex items-center justify-center gap-1.5 h-11 px-4 text-xs sm:text-sm rounded-2xl bg-white text-zinc-950 hover:bg-zinc-200 font-semibold transition-all active:scale-95 whitespace-nowrap shrink-0"
          title="Langkah 2: Buka postingan asli di tab baru"
        >
          <span>Masuk</span>
          <ExternalLink size={16} strokeWidth={2} />
        </a>
      ) : (
        <button
          type="button"
          disabled
          className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-white/[0.03] border border-white/[0.06] text-zinc-600 cursor-not-allowed shrink-0"
          title="Klik tombol Buka terlebih dahulu untuk membuka link"
          aria-label="Link terkunci"
        >
          <ExternalLink size={18} strokeWidth={1.85} />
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
  onClose,
}: {
  comments: VaultCommentItem[];
  isRefreshing: boolean;
  onRefreshComments?: () => void;
  onPreviewImage: (src: string) => void;
  onClose?: () => void;
}) => {
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(40);
  const [brokenAvatars, setBrokenAvatars] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setVisibleCount(40);
  }, [comments.length]);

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return comments;
    return comments.filter(
      (c) =>
        (c.author || '').toLowerCase().includes(q) ||
        (c.handle || '').toLowerCase().includes(q) ||
        (c.text || '').toLowerCase().includes(q)
    );
  }, [comments, query]);

  const shown = filtered.slice(0, visibleCount);
  const remaining = filtered.length - shown.length;

  return (
    <div className="flex flex-col h-full bg-[#0d0d10] text-zinc-100">
      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base font-semibold tracking-tight">Balasan</span>
          {comments.length > 0 && (
            <span className="text-sm text-zinc-500 tabular-nums">· {comments.length}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onRefreshComments && (
            <button
              type="button"
              onClick={onRefreshComments}
              disabled={isRefreshing}
              aria-label="Muat ulang balasan"
              title="Muat ulang balasan"
              className="w-11 h-11 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white disabled:opacity-50 flex items-center justify-center transition-all active:scale-95 cursor-pointer"
            >
              <RefreshCw size={18} strokeWidth={1.85} className={isRefreshing ? 'animate-spin' : ''} />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel balasan"
              title="Tutup balasan"
              className="w-11 h-11 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer"
            >
              <X size={20} strokeWidth={1.85} />
            </button>
          )}
        </div>
      </div>

      {comments.length > 6 && (
        <div className="px-5 py-3 border-b border-white/[0.06] shrink-0">
          <div className="relative">
            <Search size={18} strokeWidth={1.85} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari balasan atau akun..."
              className="w-full h-11 bg-white/[0.05] border border-white/[0.08] focus:border-white/30 rounded-2xl pl-11 pr-4 text-base sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none transition-colors"
            />
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin] scrollbar-thumb-zinc-800">
        {isRefreshing && comments.length === 0 ? (
          <div className="divide-y divide-white/[0.06]">
            {[0, 1, 2, 3].map((sk) => (
              <div key={sk} className="flex gap-3.5 p-5 animate-pulse">
                <div className="w-10 h-10 rounded-full bg-zinc-800/80 shrink-0" />
                <div className="flex-1 space-y-2.5 pt-1">
                  <div className="h-3.5 w-1/3 rounded-lg bg-zinc-800/80" />
                  <div className="h-3.5 w-11/12 rounded-lg bg-zinc-800/70" />
                  <div className="h-3.5 w-2/3 rounded-lg bg-zinc-800/60" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-zinc-400">
              <MessageCircle size={22} strokeWidth={1.65} />
            </div>
            <p className="text-sm text-zinc-400 max-w-xs mx-auto leading-relaxed">
              {query.trim()
                ? 'Tidak ada balasan yang cocok dengan pencarian.'
                : 'Belum ada komentar publik yang berhasil dimuat dari postingan ini.'}
            </p>
            {!query.trim() && onRefreshComments && (
              <button
                type="button"
                onClick={onRefreshComments}
                disabled={isRefreshing}
                className="mt-2 inline-flex items-center gap-2 h-11 px-5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-sm font-medium text-white transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
                <span>Coba ambil lagi</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#2f3336]/75">
            {shown.map((comment, cIdx) => {
              const initials = (comment.author || '?').replace(/^@/, '').slice(0, 1).toUpperCase();
              const imgs = Array.isArray(comment.images) ? comment.images : [];
              const timeLabel = formatShortDate(comment.createdAt);
              const avatarKey = comment.avatarUrl || '';
              const showAvatar = Boolean(avatarKey && !brokenAvatars.has(avatarKey));
              return (
                <div key={comment.id || `${comment.author}-${cIdx}`} className="flex gap-3.5 px-5 py-4 hover:bg-white/[0.02] transition-colors">
                  <div className="w-10 h-10 rounded-full bg-zinc-800 border border-white/[0.08] shrink-0 overflow-hidden flex items-center justify-center text-xs font-semibold text-zinc-200">
                    {showAvatar ? (
                      <img
                        src={
                          isSocialCdnNeedingProxy(avatarKey)
                            ? buildSocialProxyUrl(avatarKey)
                            : avatarKey
                        }
                        alt={comment.author}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => {
                          setBrokenAvatars((prev) => {
                            if (prev.has(avatarKey)) return prev;
                            const next = new Set(prev);
                            next.add(avatarKey);
                            return next;
                          });
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      initials
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap leading-tight">
                      <span className="text-[14px] font-semibold text-zinc-100 truncate max-w-[190px]">
                        {comment.author}
                      </span>
                      {comment.handle && comment.handle !== comment.author && (
                        <span className="text-[13px] text-zinc-500 truncate max-w-[140px]">
                          {comment.handle}
                        </span>
                      )}
                      {timeLabel && (
                        <span className="text-[12px] text-zinc-500 tabular-nums">· {timeLabel}</span>
                      )}
                    </div>
                    {comment.text && (
                      <p className="text-[14px] text-zinc-200 leading-relaxed whitespace-pre-line break-words">
                        {comment.text}
                      </p>
                    )}
                    {imgs.length > 0 && (
                      <div
                        className={`grid gap-2 pt-1.5 ${
                          imgs.length === 1 ? 'grid-cols-1 max-w-xs' : 'grid-cols-2 max-w-sm'
                        }`}
                      >
                        {imgs.map((imgUrl, imgIdx) => (
                          <VaultCommentImage
                            key={`${imgUrl}-${imgIdx}`}
                            url={imgUrl}
                            alt={`Gambar balasan ${imgIdx + 1}`}
                            onPreview={onPreviewImage}
                          />
                        ))}
                      </div>
                    )}
                    {typeof comment.likesCount === 'number' && comment.likesCount > 0 && (
                      <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500 pt-1 tabular-nums">
                        <Heart size={14} strokeWidth={1.75} />
                        <span>{comment.likesCount.toLocaleString('id-ID')}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {remaining > 0 && (
              <div className="p-5 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 60)}
                  className="w-full h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-sm font-semibold text-white transition-all active:scale-[0.99] cursor-pointer"
                >
                  Tampilkan {remaining} balasan lainnya
                </button>
              </div>
            )}
          </div>
        )}
      </div>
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
  onFetchComments: (item: SecretVaultItem, silent?: boolean) => void;
  onPlaybackFailed: (itemId: string) => void;
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const prefetchedIdsRef = useRef<Set<string>>(new Set());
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
  const [commentsPanelOpen, setCommentsPanelOpen] = useState<boolean>(false);
  const [hudVisible, setHudVisible] = useState<boolean>(true);
  const [infoSheetOpen, setInfoSheetOpen] = useState<boolean>(false);
  const [previewCommentImg, setPreviewCommentImg] = useState<string | null>(null);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);

  const activePost = items[activeIndex] || null;
  const activePostComments = activePost && Array.isArray(activePost.comments) ? activePost.comments : [];
  const activePostMedia = activePost ? getVaultItemMedia(activePost) : [];
  const activePostSlideIdx = activePost ? slideIndices[activePost.id] || 0 : 0;
  const activeSlideIsVideo = activePostMedia[activePostSlideIdx]?.type === 'video';

  // Silent background prefetch for replies once per opened post so tapping Balasan feels instant
  useEffect(() => {
    if (!activePost) return;
    if (prefetchedIdsRef.current.has(activePost.id)) return;
    if (Array.isArray(activePost.comments) && activePost.comments.length > 0) return;
    const src = activePost.sourceUrl || activePost.imageUrl;
    if (!src || !isAllowedSocialExtractUrl(src)) return;
    prefetchedIdsRef.current.add(activePost.id);
    onFetchComments(activePost, true);
  }, [activePost, onFetchComments]);

  const toggleComments = useCallback(
    (item: SecretVaultItem) => {
      setCommentsPanelOpen((prev) => {
        const next = !prev;
        if (next && (!item.comments || item.comments.length === 0)) {
          onFetchComments(item, false);
        }
        return next;
      });
    },
    [onFetchComments]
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
        } else if (infoSheetOpen) {
          setInfoSheetOpen(false);
        } else if (commentsPanelOpen) {
          setCommentsPanelOpen(false);
        } else if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          onClose();
        }
      } else if (!commentsPanelOpen && (e.key === 'ArrowDown' || e.key === 'PageDown')) {
        e.preventDefault();
        scrollToPost(activeIndex + 1);
      } else if (!commentsPanelOpen && (e.key === 'ArrowUp' || e.key === 'PageUp')) {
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
  }, [activeIndex, items, onClose, scrollToPost, slideIndices, commentsPanelOpen, infoSheetOpen, previewCommentImg]);

  if (items.length === 0) return null;

  return (
    <motion.div
      ref={rootRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[200010] bg-[#050507] text-zinc-100 flex flex-col lg:flex-row overflow-hidden"
    >
      {/* Full-Height Edge-to-Edge Cinema Media Stage */}
      <div className="relative flex-1 min-w-0 h-full bg-black">
        {/* Ultra-Minimal Floating Top Bar (auto-hides on photo tap for 100% pure view) */}
        <div
          className={`pointer-events-none absolute top-0 left-0 right-0 z-40 flex items-center justify-between px-3 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-10 bg-gradient-to-b from-black/70 via-black/25 to-transparent transition-opacity duration-200 ${
            hudVisible || activeSlideIsVideo || infoSheetOpen ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className={`flex items-center gap-2 ${hudVisible || activeSlideIsVideo || infoSheetOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}>
            <button
              type="button"
              onClick={() => {
                if (document.fullscreenElement) {
                  document.exitFullscreen?.().catch(() => {});
                }
                onClose();
              }}
              aria-label="Kembali"
              title="Kembali"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-md flex items-center justify-center text-white cursor-pointer transition-all active:scale-95"
            >
              <ArrowLeft size={21} strokeWidth={1.9} />
            </button>
            <span className="text-xs sm:text-[13px] font-medium tabular-nums text-white/90 px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-md">
              {Math.min(activeIndex + 1, items.length)} / {items.length}
              {activePostMedia.length > 1 ? ` · ${activePostSlideIdx + 1}/${activePostMedia.length}` : ''}
            </span>
          </div>

          <div className={`flex items-center gap-1.5 sm:gap-2 ${hudVisible || activeSlideIsVideo || infoSheetOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}>
            {activeSlideIsVideo && (
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-md flex items-center justify-center text-white cursor-pointer transition-all active:scale-95"
              >
                {isMuted ? <VolumeX size={20} strokeWidth={1.9} /> : <Volume2 size={20} strokeWidth={1.9} />}
              </button>
            )}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              title={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-md flex items-center justify-center text-white cursor-pointer transition-all active:scale-95"
            >
              {isNativeFullscreen ? (
                <Minimize2 size={19} strokeWidth={1.9} />
              ) : (
                <Maximize2 size={19} strokeWidth={1.9} />
              )}
            </button>
            <button
              type="button"
              onClick={() => setInfoSheetOpen((v) => !v)}
              aria-label="Info dan aksi"
              title="Info & aksi"
              className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full backdrop-blur-md flex items-center justify-center text-white cursor-pointer transition-all active:scale-95 ${
                infoSheetOpen ? 'bg-white/25' : 'bg-black/45 hover:bg-black/70'
              }`}
            >
              <MoreHorizontal size={21} strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Vertical Snap Feed — 100% full-bleed viewport media */}
        <div
          ref={scrollerRef}
          className="w-full h-full overflow-y-auto snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((item, idx) => {
            const itemMedia = getVaultItemMedia(item);
            const isCurrentPost = idx === activeIndex;
            const slideIdx = slideIndices[item.id] || 0;
            const isVideoSlide = itemMedia[slideIdx]?.type === 'video';
            const commentsList = Array.isArray(item.comments) ? item.comments : [];
            return (
              <section
                key={`${item.id}-${itemMedia[0]?.type || 'm'}-${idx}`}
                data-feed-index={idx}
                ref={(node) => {
                  slideRefs.current[idx] = node;
                }}
                className="w-full h-[100dvh] snap-start snap-always relative bg-black shrink-0 overflow-hidden"
              >
                {/* Edge-to-Edge Media Canvas (0 wasted padding) */}
                <div className="absolute inset-0 w-full h-full flex items-center justify-center">
                  <VaultMediaCarousel
                    media={itemMedia}
                    altPrefix={item.title || item.category || 'Media'}
                    sourceUrl={item.sourceUrl}
                    fullScreenSlide
                    interactiveVideo
                    isPostActive={isCurrentPost}
                    isMuted={isMuted}
                    onToggleMute={onToggleMute}
                    onFullscreen={toggleFullscreen}
                    activeIndex={slideIdx}
                    onIndexChange={(next) =>
                      setSlideIndices((prev) => ({ ...prev, [item.id]: next }))
                    }
                    onSlideClick={() => {
                      if (!isVideoSlide) {
                        setHudVisible((v) => !v);
                      }
                    }}
                    showThumbStrip={false}
                    onExpiredOrBroken={() => onRefreshItem(item)}
                    onPlaybackFailed={() => onPlaybackFailed(item.id)}
                  />
                </div>

                {/* Floating Minimal Bottom Actions (Photo mode only — videos stay 100% unobstructed) */}
                {!isVideoSlide && (
                  <div
                    className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-4 sm:px-6 pt-12 pb-[max(1rem,env(safe-area-inset-bottom))] transition-opacity duration-200 ${
                      hudVisible ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    <div
                      className={`max-w-3xl mx-auto flex items-center justify-between gap-3 ${
                        hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        {(item.accountName || item.title) && (
                          <p className="text-[13px] font-medium text-white/90 truncate">
                            {item.accountName || item.title}
                          </p>
                        )}
                        {item.caption && (
                          <p className="text-xs text-white/65 truncate mt-0.5">
                            {item.caption}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleComments(item)}
                          aria-label="Balasan"
                          title="Balasan"
                          className="h-10 px-3 rounded-full bg-black/50 hover:bg-white/20 backdrop-blur-md text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                        >
                          <MessageCircle size={18} strokeWidth={1.85} />
                          {commentsList.length > 0 && (
                            <span className="text-xs font-semibold tabular-nums">{commentsList.length}</span>
                          )}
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
                            aria-label="Unduh"
                            title="Unduh"
                            className="w-10 h-10 rounded-full bg-black/50 hover:bg-white/20 backdrop-blur-md text-white inline-flex items-center justify-center disabled:opacity-50 cursor-pointer active:scale-95 transition-all"
                          >
                            {downloadingKey === `feed-${item.id}-${slideIdx}` ? (
                              <Loader2 size={18} className="animate-spin" />
                            ) : downloadedKey === `feed-${item.id}-${slideIdx}` ? (
                              <Check size={18} className="text-emerald-400" />
                            ) : (
                              <Download size={18} strokeWidth={1.85} />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setInfoSheetOpen(true)}
                          aria-label="Aksi lainnya"
                          title="Aksi lainnya"
                          className="w-10 h-10 rounded-full bg-black/50 hover:bg-white/20 backdrop-blur-md text-white inline-flex items-center justify-center cursor-pointer active:scale-95 transition-all"
                        >
                          <MoreHorizontal size={19} strokeWidth={2} />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* Minimal Action & Detail Sheet (Triggered via ··· so video & photo stay 100% fullscreen) */}
      <AnimatePresence>
        {infoSheetOpen && activePost && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setInfoSheetOpen(false)}
            className="fixed inset-0 z-[200030] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 28, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#111114]/98 backdrop-blur-2xl border-t sm:border border-white/[0.1] rounded-t-[28px] sm:rounded-[28px] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 shadow-2xl max-h-[82dvh] overflow-y-auto"
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-white/20 mx-auto -mt-1 mb-1" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h4 className="text-base font-semibold text-white truncate">
                    {activePost.title || activePost.accountName || 'Detail Media'}
                  </h4>
                  {(activePost.accountName || activePost.category) && (
                    <p className="text-xs text-zinc-400">
                      {[activePost.accountName, activePost.category].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setInfoSheetOpen(false)}
                  aria-label="Tutup detail"
                  className="w-10 h-10 -mr-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X size={19} strokeWidth={2} />
                </button>
              </div>

              {activePost.caption && (
                <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line break-words max-h-40 overflow-y-auto">
                  {activePost.caption}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setInfoSheetOpen(false);
                    toggleComments(activePost);
                  }}
                  className="h-12 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <MessageCircle size={18} strokeWidth={1.85} />
                  <span>Balasan{activePostComments.length > 0 ? ` (${activePostComments.length})` : ''}</span>
                </button>

                {activePostMedia[activePostSlideIdx] && (
                  <button
                    type="button"
                    onClick={() => {
                      onDownload(
                        activePostMedia[activePostSlideIdx],
                        activePost.title || activePost.accountName || activePost.category || 'media',
                        activePostSlideIdx,
                        `feed-${activePost.id}-${activePostSlideIdx}`
                      );
                    }}
                    disabled={downloadingKey === `feed-${activePost.id}-${activePostSlideIdx}`}
                    className="h-12 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {downloadingKey === `feed-${activePost.id}-${activePostSlideIdx}` ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : downloadedKey === `feed-${activePost.id}-${activePostSlideIdx}` ? (
                      <Check size={18} className="text-emerald-400" />
                    ) : (
                      <Download size={18} strokeWidth={1.85} />
                    )}
                    <span>Unduh</span>
                  </button>
                )}

                {activePost.sourceUrl && (
                  <button
                    type="button"
                    onClick={() => onCopy(activePost.id, activePost.sourceUrl)}
                    className="h-12 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    {copiedId === activePost.id ? (
                      <Check size={18} className="text-emerald-400" />
                    ) : (
                      <Link2 size={18} strokeWidth={1.85} />
                    )}
                    <span>{copiedId === activePost.id ? 'Tersalin' : 'Salin Link'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setInfoSheetOpen(false);
                    onEdit(activePost);
                  }}
                  className="h-12 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Pencil size={17} strokeWidth={1.85} />
                  <span>Edit</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                <TwoStepLinkButtons
                  itemId={activePost.id}
                  sourceUrl={activePost.sourceUrl}
                  armedId={armedLinkId}
                  onArm={onArmLink}
                  onDisarm={onDisarmLink}
                />
                <button
                  type="button"
                  onClick={() => {
                    setInfoSheetOpen(false);
                    onDelete(activePost.id);
                  }}
                  className="h-11 px-4 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-sm font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Trash2 size={17} strokeWidth={1.85} />
                  <span>Hapus</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Docked X-Style Right Replies Panel (keeps video full height) */}
      <AnimatePresence initial={false}>
        {commentsPanelOpen && activePost && (
          <motion.aside
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="hidden lg:flex flex-col w-[400px] xl:w-[440px] h-full shrink-0 border-l border-white/[0.08] bg-[#0d0d10] z-30"
          >
            <VaultCommentsDrawer
              comments={activePostComments}
              isRefreshing={refreshingCommentsId === activePost.id}
              onRefreshComments={
                activePost.sourceUrl && isAllowedSocialExtractUrl(activePost.sourceUrl)
                  ? () => onFetchComments(activePost, false)
                  : undefined
              }
              onPreviewImage={(src) => setPreviewCommentImg(src)}
              onClose={() => setCommentsPanelOpen(false)}
            />
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Mobile Slide-Up Bottom Sheet for Replies */}
      <AnimatePresence>
        {commentsPanelOpen && activePost && (
          <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setCommentsPanelOpen(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-full h-[74dvh] max-h-[74dvh] rounded-t-[28px] border-t border-white/[0.1] bg-[#0d0d10] overflow-hidden flex flex-col pb-[env(safe-area-inset-bottom)]"
            >
              <div className="flex justify-center pt-3 pb-1 shrink-0">
                <span className="w-11 h-1.5 rounded-full bg-white/20" />
              </div>
              <div className="flex-1 min-h-0">
                <VaultCommentsDrawer
                  comments={activePostComments}
                  isRefreshing={refreshingCommentsId === activePost.id}
                  onRefreshComments={
                    activePost.sourceUrl && isAllowedSocialExtractUrl(activePost.sourceUrl)
                      ? () => onFetchComments(activePost, false)
                      : undefined
                  }
                  onPreviewImage={(src) => setPreviewCommentImg(src)}
                  onClose={() => setCommentsPanelOpen(false)}
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Inline Fullscreen Preview for Comment Image */}
      <AnimatePresence>
        {previewCommentImg && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setPreviewCommentImg(null)}
            className="fixed inset-0 z-[200040] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 cursor-zoom-out"
          >
            <button
              type="button"
              onClick={() => setPreviewCommentImg(null)}
              aria-label="Tutup gambar"
              className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 w-12 h-12 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-all active:scale-95"
            >
              <X size={22} strokeWidth={1.85} />
            </button>
            <img
              src={previewCommentImg}
              alt="Gambar komentar"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[88dvh] object-contain rounded-2xl"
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
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 320px' }}
      onClick={() => onOpen(item, 0)}
      className="group relative break-inside-avoid cursor-pointer bg-transparent"
    >
      <div className="rounded-xl sm:rounded-2xl overflow-hidden bg-zinc-950 transition-transform duration-200 ease-out active:scale-[0.985]">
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
        <div className="mt-1.5 px-0.5 flex items-center justify-between gap-2">
          <p className="text-xs sm:text-[13px] text-zinc-400 truncate flex-1 min-w-0">
            {item.caption || item.accountName || ''}
          </p>
          {commentCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 shrink-0 tabular-nums">
              <MessageCircle size={12} strokeWidth={1.75} />
              <span>{commentCount}</span>
            </span>
          )}
        </div>
      )}
    </article>
  );
});

export default function SecretLockVault({
  onExit,
  publicMode = false,
}: SecretLockVaultProps) {
  const [stage, setStage] = useState<'loading' | 'setup_2fa' | 'verify_2fa' | 'unlocked'>(
    publicMode ? 'unlocked' : 'loading'
  );
  const [items, setItems] = useState<SecretVaultItem[]>([]);
  const [freshBackupCodes, setFreshBackupCodes] = useState<string[] | null>(null);
  const [isGeneratingBackupCodes, setIsGeneratingBackupCodes] = useState<boolean>(false);
  const [copiedBackupAll, setCopiedBackupAll] = useState<boolean>(false);
  const [legacyVaultMeta, setLegacyVaultMeta] = useState<LegacyVaultMeta | null>(null);
  const [showLegacyRestoreModal, setShowLegacyRestoreModal] = useState<boolean>(false);
  const [legacyPassphrase, setLegacyPassphrase] = useState<string>('');
  const [legacyOldUsername, setLegacyOldUsername] = useState<string>('');
  const [legacyRestoreError, setLegacyRestoreError] = useState<string>('');
  const [isRestoringLegacy, setIsRestoringLegacy] = useState<boolean>(false);
  const [legacyWarning, setLegacyWarning] = useState<string>('');
  const [encryptedAtRest, setEncryptedAtRest] = useState<boolean>(false);
  const legacyCheckedRef = useRef<boolean>(false);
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
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>('all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'all' | 'video' | 'image' | 'failed'>('all');
  const [failedVideoIds, setFailedVideoIds] = useState<Set<string>>(() => new Set());
  const [refreshingCommentsId, setRefreshingCommentsId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<{ message: string; code?: string } | null>(null);
  const [isRetryingLoad, setIsRetryingLoad] = useState<boolean>(false);
  const [activeItem, setActiveItem] = useState<SecretVaultItem | null>(null);
  const [lightboxSlideIndex, setLightboxSlideIndex] = useState<number>(0);
  const [globalMuted, setGlobalMuted] = useState<boolean>(true);
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<SecretVaultItem | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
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

  const handleLogout = useCallback(async () => {
    vaultTokenRef.current = null;
    if (!publicMode) {
      await logoutSecretLock();
    }
    setItems([]);
    setActiveItem(null);
    setFreshBackupCodes(null);
    revokeAllVaultObjectUrls();
    onExit();
  }, [publicMode, onExit]);

  const handleGenerateBackupCodes = useCallback(async () => {
    if (isGeneratingBackupCodes || publicMode) return;
    setIsGeneratingBackupCodes(true);
    try {
      const res = await regenerateSecretLockBackupCodes();
      if (res.ok === true) {
        setFreshBackupCodes(res.codes);
        setRemainingBackupCodes(res.remainingCount);
        setCopiedBackupAll(false);
        showToast(
          res.persistedToFirestore
            ? '8 kode cadangan baru dibuat dan disimpan dalam hash.'
            : '8 kode cadangan baru dibuat (simpan sekarang).',
          res.persistedToFirestore ? 'ok' : 'warn'
        );
      } else {
        const fail = res as Extract<typeof res, { ok: false }>;
        if (fail.status === 401) {
          showToast('Sesi berakhir. Silakan login kembali.', 'err');
          void handleLogout();
          return;
        }
        showToast(fail.error || 'Gagal membuat kode cadangan.', 'err');
      }
    } finally {
      setIsGeneratingBackupCodes(false);
    }
  }, [isGeneratingBackupCodes, publicMode, showToast, handleLogout]);

  const persistItems = useCallback(
    async (nextItems: SecretVaultItem[]) => {
      const updatedAt = new Date().toISOString();
      const prevItems = itemsRef.current;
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

      // Secret Lock mode: persist strictly via backend Admin SDK to Firestore `secret_items`
      const prevById = new Map(prevItems.map((it) => [it.id, it]));
      const nextById = new Map(nextItems.map((it) => [it.id, it]));

      for (const item of nextItems) {
        const prev = prevById.get(item.id);
        if (!prev) {
          const res = await createSecretItem(item);
          if (res.ok === false) {
            const fail = res as Extract<typeof res, { ok: false }>;
            setItems(prevItems);
            if (fail.status === 401) {
              showToast('Sesi berakhir. Silakan login kembali.', 'err');
              void handleLogout();
              return;
            }
            showToast(fail.error, 'err');
            throw new Error(fail.error);
          }
        } else if (JSON.stringify(prev) !== JSON.stringify(item)) {
          const res = await updateSecretItem(item);
          if (res.ok === false) {
            const fail = res as Extract<typeof res, { ok: false }>;
            setItems(prevItems);
            if (fail.status === 401) {
              showToast('Sesi berakhir. Silakan login kembali.', 'err');
              void handleLogout();
              return;
            }
            showToast(fail.error, 'err');
            throw new Error(fail.error);
          }
        }
      }

      for (const prevItem of prevItems) {
        if (!nextById.has(prevItem.id)) {
          const res = await deleteSecretItem(prevItem.id);
          if (res.ok === false) {
            const fail = res as Extract<typeof res, { ok: false }>;
            setItems(prevItems);
            if (fail.status === 401) {
              showToast('Sesi berakhir. Silakan login kembali.', 'err');
              void handleLogout();
              return;
            }
            showToast(fail.error, 'err');
            throw new Error(fail.error);
          }
        }
      }
    },
    [publicMode, showToast, handleLogout]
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
    async (item: SecretVaultItem, silent = false) => {
      const targetSource = item.sourceUrl || item.imageUrl;
      if (!targetSource || !isAllowedSocialExtractUrl(targetSource)) return;
      if (!silent) setRefreshingCommentsId(item.id);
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
        } else if (!silent) {
          showToast('Belum ada komentar publik yang bisa diambil dari postingan ini.', 'warn');
        }
      } catch {
        // Ignore network errors cleanly
      } finally {
        if (!silent) {
          setRefreshingCommentsId((prev) => (prev === item.id ? null : prev));
        }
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

  // Auto-logout after 30 minutes of inactivity when unlocked (matches HttpOnly session cookie TTL)
  useEffect(() => {
    if (publicMode || stage !== 'unlocked') return;
    const resetTimer = () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      inactivityRef.current = window.setTimeout(() => {
        void handleLogout();
      }, 30 * 60 * 1000);
    };
    resetTimer();
    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [publicMode, stage, handleLogout]);

  const checkServerOtpStatus = useCallback(async () => {
    return await fetchSecretLockStatus();
  }, []);

  // Load items on mount:
  // - In publicMode ("Video" menu): read separate localStorage + /api/public-videos directly (no OTP/password).
  // - In Secret Lock mode: verify server session cookie via /api/secret-lock/status (no localStorage/client Firestore).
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
            void saveBackendPublicVideos(localItems);
          }
        }
      });

      return () => {
        active = false;
      };
    }

    (async () => {
      const statusResp = await fetchSecretLockStatus();
      if (!active) return;

      if (!statusResp || statusResp.stage === 'none') {
        onExit();
        return;
      }

      setStatusCheckFailed(false);
      setServerOtpConfigured(Boolean(statusResp.otpConfigured));
      setSecretInvalidFormat(false);
      setSecretIsSixDigits(false);
      setRemainingBackupCodes(Number(statusResp.remainingBackupCodes || 0));
      if (typeof statusResp.serverTimeMs === 'number') {
        setClockOffsetMs(statusResp.serverTimeMs - Date.now());
      }

      if (statusResp.stage === 'full') {
        const remoteItems = await fetchSecretItems();
        if (!active) return;
        if (remoteItems.ok === true) {
          setItems(remoteItems.items);
          setLoadError(null);
          setEncryptedAtRest(Boolean(remoteItems.encryptedAtRest));
          setFailedVideoIds(new Set(remoteItems.items.filter((it) => it.videoFailed).map((it) => it.id)));
          setStage('unlocked');
          return;
        }
        const fail = remoteItems as Extract<typeof remoteItems, { ok: false }>;
        if (fail.status === 401) {
          onExit();
          return;
        }
        setItems([]);
        setLoadError({ message: fail.error, code: fail.code });
        showToast(fail.error, 'err');
        setStage('unlocked');
        return;
      }

      setItems([]);
      setAuthError('');
      setStage('verify_2fa');
    })();
    return () => {
      active = false;
    };
  }, [publicMode, onExit, showToast]);

  const handleRecheckStatus = async () => {
    if (isRecheckingStatus) return;
    setIsRecheckingStatus(true);
    const statusResp = await checkServerOtpStatus();
    setIsRecheckingStatus(false);
    if (statusResp) {
      if (statusResp.stage === 'none') {
        onExit();
        return;
      }
      setStatusCheckFailed(false);
      setServerOtpConfigured(Boolean(statusResp.otpConfigured));
      setRemainingBackupCodes(Number(statusResp.remainingBackupCodes || 0));
      if (typeof statusResp.serverTimeMs === 'number') {
        setClockOffsetMs(statusResp.serverTimeMs - Date.now());
      }
      setAuthError('');
    } else {
      setStatusCheckFailed(true);
    }
  };

  const handleRetryLoadItems = useCallback(async () => {
    if (publicMode || isRetryingLoad) return;
    setIsRetryingLoad(true);
    try {
      const remoteItems = await fetchSecretItems();
      if (remoteItems.ok === true) {
        setItems(remoteItems.items);
        setLoadError(null);
        setEncryptedAtRest(Boolean(remoteItems.encryptedAtRest));
        setFailedVideoIds(new Set(remoteItems.items.filter((it) => it.videoFailed).map((it) => it.id)));
        showToast('Data Secret Lock berhasil dimuat.', 'ok');
      } else {
        const fail = remoteItems as Extract<typeof remoteItems, { ok: false }>;
        if (fail.status === 401) {
          showToast('Sesi berakhir. Silakan login kembali.', 'err');
          onExit();
          return;
        }
        setLoadError({ message: fail.error, code: fail.code });
        showToast(fail.error, 'err');
      }
    } finally {
      setIsRetryingLoad(false);
    }
  }, [publicMode, isRetryingLoad, onExit, showToast]);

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

  // Legacy vault recovery is intentionally not auto-triggered on unlock so empty vaults load cleanly.
  useEffect(() => {
    if (publicMode || stage !== 'unlocked' || legacyCheckedRef.current) return;
    legacyCheckedRef.current = true;
  }, [publicMode, stage]);

  const handleLegacyRestoreLatest = useCallback(async () => {
    if (isRestoringLegacy) return;
    setIsRestoringLegacy(true);
    setLegacyRestoreError('');
    try {
      const clean = legacyPassphrase.trim();
      const cleanUser = legacyOldUsername.trim();
      const res = await restoreLegacyVault({
        ...(clean ? { passphrase: clean } : {}),
        ...(cleanUser ? { oldUsername: cleanUser } : {}),
        autoTryServerKeys: true,
        useLatestCredentials: true,
        includeLocalBlob: true,
      });
      if (res.ok === true) {
        setItems(res.items);
        if (typeof res.encryptedWithNewHash === 'boolean') {
          setEncryptedAtRest(res.encryptedWithNewHash);
        }
        setFailedVideoIds(new Set(res.items.filter((it) => it.videoFailed).map((it) => it.id)));
        setLegacyPassphrase('');
        setLegacyOldUsername('');
        setShowLegacyRestoreModal(false);
        if (res.warning) {
          setLegacyWarning(res.warning);
          showToast(`Berhasil memulihkan ${res.recoveredCount} link (cek izin IAM Firestore).`, 'warn');
        } else {
          setLegacyWarning('');
          showToast(
            `Berhasil memulihkan ${res.recoveredCount} link lama${res.encryptedWithNewHash ? ' & dienkripsi dengan sandi hash baru!' : '!'}`,
            'ok'
          );
        }
      } else {
        const fail = res as Extract<typeof res, { ok: false }>;
        setLegacyRestoreError(
          fail.error || 'Username, sandi, dan hash terbaru di server tidak cocok dengan arsip lama.'
        );
      }
    } finally {
      setIsRestoringLegacy(false);
    }
  }, [isRestoringLegacy, legacyPassphrase, legacyOldUsername, showToast]);

  const handleLegacyRestoreSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (isRestoringLegacy) return;
      const clean = legacyPassphrase.trim();
      const cleanUser = legacyOldUsername.trim();
      if (!clean) {
        await handleLegacyRestoreLatest();
        return;
      }
      setIsRestoringLegacy(true);
      setLegacyRestoreError('');
      try {
        const res = await restoreLegacyVault({
          passphrase: clean,
          ...(cleanUser ? { oldUsername: cleanUser } : {}),
          autoTryServerKeys: true,
          useLatestCredentials: true,
          includeLocalBlob: true,
        });
        if (res.ok === true) {
          setItems(res.items);
          if (typeof res.encryptedWithNewHash === 'boolean') {
            setEncryptedAtRest(res.encryptedWithNewHash);
          }
          setFailedVideoIds(new Set(res.items.filter((it) => it.videoFailed).map((it) => it.id)));
          setLegacyPassphrase('');
          setLegacyOldUsername('');
          setShowLegacyRestoreModal(false);
          if (res.warning) {
            setLegacyWarning(res.warning);
            showToast(`Berhasil memulihkan ${res.recoveredCount} link (cek izin IAM Firestore).`, 'warn');
          } else {
            setLegacyWarning('');
            showToast(
              `Berhasil memulihkan ${res.recoveredCount} link lama${res.encryptedWithNewHash ? ' & dienkripsi dengan sandi hash baru!' : '!'}`,
              'ok'
            );
          }
        } else {
          const fail = res as Extract<typeof res, { ok: false }>;
          setLegacyRestoreError(fail.error || 'Kata sandi atau kunci dekripsi tidak cocok.');
        }
      } finally {
        setIsRestoringLegacy(false);
      }
    },
    [isRestoringLegacy, legacyPassphrase, legacyOldUsername, handleLegacyRestoreLatest, showToast]
  );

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
      const data = await verifySecretLockOtp(authMode, sanitizedPayload, Date.now());

      if (typeof data.serverTimeMs === 'number') {
        setClockOffsetMs(data.serverTimeMs - Date.now());
      }

      if (!data.ok) {
        if (data.status === 404) {
          onExit();
          return;
        }
        if (data.code === 'SECRET_NOT_CONFIGURED') {
          setStatusCheckFailed(false);
          setServerOtpConfigured(false);
          setAuthError('');
          return;
        }
        if (data.code === 'RATE_LIMITED' && typeof data.retryAfterSec === 'number') {
          setLockoutUntil(Date.now() + data.retryAfterSec * 1000);
          setAuthError(data.error || `Terlalu banyak percobaan. Tunggu ${Math.ceil(data.retryAfterSec / 60)} menit.`);
          return;
        }
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        setCodeInput('');
        otpInputRef.current?.focus();
        setAuthError(data.error || 'Kode salah');
        return;
      }

      // Full HttpOnly session cookie is now set by server; load items strictly from Firestore via Admin SDK
      const remoteItems = await fetchSecretItems();
      if (remoteItems.ok === true) {
        setItems(remoteItems.items);
        setLoadError(null);
        setEncryptedAtRest(Boolean(remoteItems.encryptedAtRest));
        setFailedVideoIds(new Set(remoteItems.items.filter((it) => it.videoFailed).map((it) => it.id)));
      } else {
        const fail = remoteItems as Extract<typeof remoteItems, { ok: false }>;
        setItems([]);
        setFailedVideoIds(new Set());
        setLoadError({ message: fail.error || 'Gagal memuat data dari Firestore.', code: fail.code });
        showToast(fail.error || 'Gagal memuat data dari Firestore.', 'err');
      }

      if (data.method === 'backup') {
        const left = typeof data.remainingBackupCodes === 'number' ? data.remainingBackupCodes : 0;
        setRemainingBackupCodes(left);
        showToast(`Masuk dengan kode cadangan. Tersisa ${left} kode cadangan.`, 'warn');
      } else if (typeof data.remainingBackupCodes === 'number') {
        setRemainingBackupCodes(data.remainingBackupCodes);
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

  // Instant global Ctrl/Cmd+V paste-to-add when viewing the gallery
  useEffect(() => {
    if (stage !== 'unlocked') return;
    const onGlobalPaste = (e: globalThis.ClipboardEvent) => {
      if (isAddOpen || activeItem || searchOpen || mobileMenuOpen || showLegacyRestoreModal) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const pasted = e.clipboardData?.getData('text')?.trim();
      if (pasted && /^https?:\/\//i.test(pasted)) {
        e.preventDefault();
        openAddModal(pasted);
      }
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  });

  const handleClipboardPaste = async () => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
        openAddModal('');
        showToast('Tempel link langsung di kolom input', 'warn');
        return;
      }
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        openAddModal('');
        showToast('Clipboard kosong', 'warn');
        return;
      }
      openAddModal(text);
    } catch {
      openAddModal('');
      showToast('Izin clipboard ditolak — tempel manual', 'warn');
    }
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
    } catch (err: any) {
      setFormError(
        publicMode
          ? 'Penyimpanan lokal penuh. Coba kurangi jumlah gambar yang diunggah secara manual atau hapus beberapa item lama.'
          : err?.message || 'Gagal menyimpan item ke Firestore backend.'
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
    await persistItems(nextItems).catch(() => {});
  };

  const handleResetVault = async () => {
    vaultTokenRef.current = null;
    if (!publicMode) {
      await clearAllSecretItems();
      destroyStoredVault();
      await logoutSecretLock();
    } else {
      destroyStoredVault();
    }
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

  const categoryAndSearchItems = useMemo(() => {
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

  const origItemById = useMemo(() => {
    const map = new Map<string, SecretVaultItem>();
    for (const it of items) map.set(it.id, it);
    return map;
  }, [items]);

  const platformCounts = useMemo(() => {
    const counts: Record<'all' | SocialPlatform, number> = {
      all: categoryAndSearchItems.length,
      instagram: 0,
      x: 0,
      threads: 0,
      website: 0,
    };
    for (const it of categoryAndSearchItems) {
      counts[it.platform] = (counts[it.platform] || 0) + 1;
    }
    return counts;
  }, [categoryAndSearchItems]);

  const filteredItems = useMemo(() => {
    if (publicMode || platformFilter === 'all') return categoryAndSearchItems;
    return categoryAndSearchItems.filter((it) => it.platform === platformFilter);
  }, [publicMode, platformFilter, categoryAndSearchItems]);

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

  const groupedByPlatform = useMemo(() => {
    const baseFeed =
      mediaTypeFilter === 'video'
        ? videoDisplayItems
        : mediaTypeFilter === 'image'
        ? imageDisplayItems
        : mediaTypeFilter === 'failed'
        ? failedDisplayItems
        : [...videoDisplayItems, ...imageDisplayItems, ...failedDisplayItems];

    return PLATFORM_ORDER.map((platform) => ({
      platform,
      label: PLATFORM_LABELS[platform],
      items: baseFeed.filter((it) => it.platform === platform),
    })).filter((group) => group.items.length > 0);
  }, [mediaTypeFilter, videoDisplayItems, imageDisplayItems, failedDisplayItems]);

  const activeFeedItems = useMemo(() => {
    if (!publicMode && platformFilter === 'all') {
      return groupedByPlatform.flatMap((g) => g.items);
    }
    if (mediaTypeFilter === 'video') return videoDisplayItems;
    if (mediaTypeFilter === 'image') return imageDisplayItems;
    if (mediaTypeFilter === 'failed') return failedDisplayItems;
    return [...videoDisplayItems, ...imageDisplayItems, ...failedDisplayItems];
  }, [publicMode, platformFilter, groupedByPlatform, mediaTypeFilter, videoDisplayItems, imageDisplayItems, failedDisplayItems]);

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
      <div className="fixed inset-0 z-[200000] bg-[#09090b] text-zinc-300 flex flex-col items-center justify-center gap-3.5 px-6">
        {publicMode ? (
          <Film size={32} strokeWidth={1.5} className="text-zinc-200 animate-pulse" />
        ) : (
          <Lock size={30} strokeWidth={1.5} className="text-zinc-200 animate-pulse" />
        )}
        <p className="text-sm font-medium text-zinc-500 tracking-tight">
          {publicMode ? 'Memuat Video...' : 'Memuat Secret Lock...'}
        </p>
      </div>
    );
  }

  if (stage === 'setup_2fa' || stage === 'verify_2fa') {
    return (
      <div className="fixed inset-0 z-[200000] bg-[#09090b] text-zinc-100 flex items-center justify-center p-5 sm:p-6 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[380px] space-y-6"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Lock size={20} strokeWidth={1.75} className="text-white shrink-0" />
              <div className="min-w-0">
                <h2 className="text-lg font-semibold tracking-tight text-white truncate">
                  Secret Lock
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5 leading-snug">
                  {authMode === 'totp'
                    ? 'Masukkan kode autentikasi'
                    : 'Masukkan kode cadangan'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-11 h-11 -mr-2 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0"
              aria-label="Logout"
              title="Logout"
            >
              <LogOut size={19} strokeWidth={1.75} />
            </button>
          </div>

          {statusCheckFailed && authMode === 'totp' && (
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/[0.08] text-xs sm:text-[13px] text-zinc-300 leading-relaxed space-y-2.5">
              <div className="font-semibold text-white">Status server OTP belum merespons</div>
              <p className="text-zinc-400">
                Koneksi ke server verifikasi sedang lambat atau belum siap. Kamu tetap bisa memasukkan kode OTP atau cek ulang.
              </p>
              <button
                type="button"
                onClick={() => void handleRecheckStatus()}
                disabled={isRecheckingStatus}
                className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} strokeWidth={1.9} className={isRecheckingStatus ? 'animate-spin' : ''} />
                <span>{isRecheckingStatus ? 'Memeriksa...' : 'Coba cek ulang'}</span>
              </button>
            </div>
          )}

          {!statusCheckFailed && !serverOtpConfigured && authMode === 'totp' && (
            <div className="p-4 rounded-2xl bg-amber-950/35 border border-amber-500/25 text-xs sm:text-[13px] text-amber-100 leading-relaxed space-y-3">
              <div className="font-semibold text-amber-200">
                {secretIsSixDigits
                  ? 'TOTP_SECRET berisi kode 6 digit'
                  : secretInvalidFormat
                  ? 'Format TOTP_SECRET belum valid'
                  : 'TOTP_SECRET belum ada di server deploy ini'}
              </div>
              <p className="text-amber-100/80">
                {secretIsSixDigits
                  ? 'Ganti isi TOTP_SECRET dengan kunci Base32 (32 karakter), bukan kode 6 digit dari Authenticator, lalu Redeploy.'
                  : secretInvalidFormat
                  ? 'Pastikan TOTP_SECRET berisi kunci Base32 minimal 16 karakter (huruf A–Z dan angka 2–7), lalu Redeploy.'
                  : 'Secrets dari Google AI Studio tidak ikut tersalin otomatis ke Vercel/server deploy. Salin nilai TOTP_SECRET yang sama ke Environment Variables di dashboard hosting, lalu Redeploy.'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {remainingBackupCodes > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('backup');
                      setCodeInput('');
                      setAuthError('');
                      otpInputRef.current?.focus();
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-semibold text-zinc-950 bg-white hover:bg-zinc-200 px-4 rounded-xl cursor-pointer transition-colors"
                  >
                    <span>Pakai kode cadangan ({remainingBackupCodes})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGoToSetupOtp}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold text-amber-200 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <KeyRound size={15} strokeWidth={1.75} />
                  <span>Buka /setup-otp</span>
                </button>
              </div>
            </div>
          )}

          {hasSignificantClockSkew && authMode === 'totp' && (
            <div className="flex items-start gap-2.5 text-xs text-amber-200 bg-amber-950/35 border border-amber-500/25 px-4 py-3 rounded-2xl">
              <AlertCircle size={16} strokeWidth={1.85} className="shrink-0 mt-0.5" />
              <span>
                waktu server tidak sinkron — selisih sekitar {Math.round(Math.abs(clockOffsetMs!) / 1000)} detik.
              </span>
            </div>
          )}

          <form onSubmit={handleVerify2fa} autoComplete="off" className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2 px-0.5">
                <label className="text-xs font-medium text-zinc-400">
                  {authMode === 'totp' ? 'Kode 6 Digit' : 'Kode Cadangan'}
                </label>
                {authMode === 'totp' && (
                  <span className="text-xs tabular-nums text-zinc-500">
                    {totpRemainingSec}s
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
                className="w-full h-16 bg-zinc-900/75 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 text-center text-[28px] sm:text-[30px] font-mono font-semibold tracking-[0.36em] text-white placeholder:text-zinc-700 outline-none transition-colors"
              />
              {authMode === 'totp' && (
                <div className="mt-2.5 h-[3px] w-full bg-white/[0.07] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ease-linear ${
                      totpRemainingSec <= 5 ? 'bg-amber-400' : 'bg-white/70'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, (totpRemainingSec / 30) * 100))}%` }}
                  />
                </div>
              )}
            </div>

            {authError && (
              <div className="flex items-start gap-2.5 text-xs sm:text-[13px] text-rose-200 bg-rose-950/40 border border-rose-500/25 px-4 py-3 rounded-2xl leading-relaxed">
                <AlertCircle size={16} strokeWidth={1.85} className="shrink-0 mt-0.5 text-rose-300" />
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
              className="w-full h-12 bg-white text-zinc-950 hover:bg-zinc-200 active:scale-[0.99] disabled:opacity-35 disabled:pointer-events-none px-5 rounded-2xl text-[15px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {isVerifying && <Loader2 size={18} className="animate-spin" />}
              <span>{isVerifying ? 'Memverifikasi...' : 'Masuk'}</span>
            </button>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextMode = authMode === 'totp' ? 'backup' : 'totp';
                  setAuthMode(nextMode);
                  setCodeInput('');
                  setAuthError('');
                  otpInputRef.current?.focus();
                }}
                className="min-h-[44px] px-1 rounded-xl text-[13px] font-medium text-zinc-500 hover:text-white transition-colors cursor-pointer"
              >
                {authMode === 'totp'
                  ? `Pakai kode cadangan${remainingBackupCodes > 0 ? ` (${remainingBackupCodes})` : ''}`
                  : 'Pakai Authenticator'}
              </button>

              <button
                type="button"
                onClick={handleGoToSetupOtp}
                className="min-h-[44px] px-1 rounded-xl text-[13px] font-medium text-zinc-500 hover:text-white transition-colors cursor-pointer"
              >
                Setup OTP
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200000] bg-[#09090b] text-zinc-100 overflow-y-auto overflow-x-clip">
      {/* Ultra-Minimal Top Bar (56px, <= 3 right controls) */}
      <header className="sticky top-0 z-30 h-14 bg-[#09090b]/85 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {publicMode && (
              <button
                type="button"
                onClick={onExit}
                title="Kembali ke Beranda"
                aria-label="Kembali ke Beranda"
                className="w-10 h-10 -ml-1 rounded-full hover:bg-white/[0.08] active:scale-95 text-zinc-200 flex items-center justify-center transition-all cursor-pointer shrink-0"
              >
                <ArrowLeft size={20} strokeWidth={1.85} />
              </button>
            )}
            <h1 className="text-base sm:text-[17px] font-semibold tracking-tight text-white truncate">
              {publicMode ? 'Video' : 'Secret Lock'}
            </h1>
            <span className="text-xs sm:text-[13px] text-zinc-500 tabular-nums shrink-0">
              · {items.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => {
                  const next = !prev;
                  if (!next) setSearchTerm('');
                  return next;
                });
              }}
              aria-label="Cari media"
              title="Cari"
              className={`w-10 h-10 rounded-full flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                searchOpen || searchTerm.trim()
                  ? 'bg-white/[0.12] text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Search size={19} strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={() => openAddModal('')}
              aria-label="Tambah media"
              title="Tambah"
              className="h-10 w-10 sm:w-auto sm:px-4 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 active:scale-95 inline-flex items-center justify-center gap-1.5 text-sm font-semibold transition-all cursor-pointer"
            >
              <Plus size={19} strokeWidth={2.25} />
              <span className="hidden sm:inline">Tambah</span>
            </button>

            {publicMode ? (
              activeFeedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setLightboxSlideIndex(0);
                    setActiveItem(activeFeedItems[0]);
                  }}
                  aria-label="Mode layar penuh"
                  title="Layar penuh"
                  className="w-10 h-10 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                >
                  <Maximize2 size={18} strokeWidth={1.9} />
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Menu lainnya"
                title="Menu lainnya"
                className="w-10 h-10 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
              >
                <MoreHorizontal size={21} strokeWidth={2} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Collapsible Search Bar */}
      <AnimatePresence initial={false}>
        {(searchOpen || searchTerm.trim().length > 0) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-b border-white/[0.06] bg-[#09090b]"
          >
            <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-2.5">
              <div className="relative flex items-center">
                <Search
                  size={17}
                  strokeWidth={1.85}
                  className="absolute left-4 text-zinc-500 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchTerm('');
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Cari caption, akun, atau kategori..."
                  autoFocus
                  className="w-full h-11 bg-white/[0.06] focus:bg-white/[0.09] rounded-full pl-11 pr-20 text-base sm:text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
                />
                <div className="absolute right-1.5 flex items-center gap-0.5">
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      aria-label="Hapus pencarian"
                      className="w-8 h-8 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <X size={15} strokeWidth={2.2} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setSearchOpen(false);
                    }}
                    className="h-8 px-2.5 rounded-full text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single Calm Filter Strip */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-1">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.06]">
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
                ...(failedDisplayItems.length > 0 || mediaTypeFilter === 'failed'
                  ? [{ id: 'failed' as const, label: 'Failed', count: failedDisplayItems.length }]
                  : []),
              ]
            ).map((tab) => {
              const active = mediaTypeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMediaTypeFilter(tab.id)}
                  className={`relative h-11 px-3 sm:px-3.5 text-sm whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                    active ? 'text-white font-semibold' : 'text-zinc-500 hover:text-zinc-200 font-medium'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`tabular-nums text-xs ${active ? 'text-zinc-400' : 'text-zinc-600'}`}>
                    {tab.count}
                  </span>
                  {active && (
                    <motion.span
                      layoutId={publicMode ? 'public-video-tab-underline' : 'secret-vault-tab-underline'}
                      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                      className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-white"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quiet Platform & Category Sub-row (only when items exist) */}
        {((!publicMode && items.length > 0) || availableCategories.length > 0) && (
          <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-2">
            {!publicMode &&
              items.length > 0 &&
              (
                [
                  { id: 'all' as const, label: 'Semua', count: platformCounts.all },
                  { id: 'instagram' as const, label: 'Instagram', count: platformCounts.instagram },
                  { id: 'x' as const, label: 'X', count: platformCounts.x },
                  { id: 'threads' as const, label: 'Threads', count: platformCounts.threads },
                  { id: 'website' as const, label: 'Website', count: platformCounts.website },
                ] as const
              )
                .filter((pt) => pt.id === 'all' || pt.count > 0 || platformFilter === pt.id)
                .map((pt) => {
                  const active = platformFilter === pt.id;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setPlatformFilter(pt.id)}
                      className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-[13px] whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                        active
                          ? 'bg-white/[0.12] text-white font-semibold'
                          : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]'
                      }`}
                    >
                      {pt.id !== 'all' && <PlatformMarkIcon platform={pt.id} size={13} />}
                      <span>{pt.label}</span>
                    </button>
                  );
                })}

            {!publicMode && items.length > 0 && availableCategories.length > 0 && (
              <span className="h-4 w-px bg-white/[0.08] mx-1 shrink-0" aria-hidden="true" />
            )}

            {availableCategories.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`h-9 px-3 rounded-full text-[13px] whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                    categoryFilter === 'all'
                      ? 'bg-white/[0.1] text-white font-medium'
                      : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]'
                  }`}
                >
                  Semua #
                </button>
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`h-9 px-3 rounded-full text-[13px] whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      categoryFilter === cat
                        ? 'bg-white text-zinc-950 font-semibold'
                        : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]'
                    }`}
                  >
                    #{cat}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Clean Edge-to-Edge Masonry Gallery */}
      <main className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 pb-12">
        {!publicMode && loadError && items.length === 0 ? (
          <div className="py-20 sm:py-28 px-4 flex flex-col items-center text-center max-w-lg mx-auto">
            <div className="w-12 h-12 mb-4 rounded-full bg-rose-500/15 flex items-center justify-center text-rose-300">
              <AlertCircle size={24} strokeWidth={1.75} />
            </div>
            <h2 className="text-base sm:text-lg font-semibold text-white">
              Gagal membaca isi Secret Lock di Firestore
            </h2>
            <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
              {loadError.message}
            </p>
            {loadError.code === 'FIRESTORE_PERMISSION_DENIED' && (
              <div className="mt-4 w-full text-left rounded-2xl bg-zinc-900/75 border border-white/[0.08] p-4 text-xs sm:text-[13px] text-zinc-300 space-y-2 leading-relaxed">
                <p className="font-semibold text-white">Langkah cepat:</p>
                <p>1. Jika di <strong>AI Studio Preview</strong> (proyek milik Anda): beri role <code className="text-emerald-300 font-mono">roles/datastore.user</code> pada akun layanan preview di IAM Firebase Console.</p>
                <p>2. Jika di <strong>Vercel</strong>: pastikan <code className="text-emerald-300 font-mono">FIREBASE_SERVICE_ACCOUNT</code> (JSON/base64 JSON) dan <code className="text-emerald-300 font-mono">FIRESTORE_DATABASE_ID</code> sudah diisi lalu Redeploy.</p>
              </div>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleRetryLoadItems()}
                disabled={isRetryingLoad}
                className="inline-flex items-center gap-2 bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-50 active:scale-95 h-11 px-5 rounded-full text-sm font-semibold transition-all cursor-pointer"
              >
                <RefreshCw size={16} strokeWidth={2.1} className={isRetryingLoad ? 'animate-spin' : ''} />
                <span>{isRetryingLoad ? 'Memuat ulang...' : 'Coba lagi'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-2 bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 active:scale-95 h-11 px-5 rounded-full text-sm font-medium transition-all cursor-pointer"
              >
                <LogOut size={16} strokeWidth={1.9} />
                <span>Logout</span>
              </button>
            </div>
          </div>
        ) : activeFeedItems.length === 0 ? (
          <div className="py-24 sm:py-32 text-center px-6 flex flex-col items-center">
            <div className="w-12 h-12 mb-4 rounded-full bg-white/[0.05] flex items-center justify-center text-zinc-400">
              {mediaTypeFilter === 'video' ? (
                <Film size={24} strokeWidth={1.5} />
              ) : mediaTypeFilter === 'image' ? (
                <ImageIcon size={24} strokeWidth={1.5} />
              ) : mediaTypeFilter === 'failed' ? (
                <ExternalLink size={24} strokeWidth={1.5} />
              ) : (
                <LayoutGrid size={24} strokeWidth={1.5} />
              )}
            </div>
            <p className="text-base font-medium text-white">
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
            <p className="text-sm text-zinc-500 mt-1.5 mb-6 max-w-sm leading-relaxed">
              {mediaTypeFilter === 'failed'
                ? 'Video yang tidak bisa diputar langsung akan muncul di sini.'
                : 'Tambahkan link Instagram, Threads, atau X — atau unggah media langsung.'}
            </p>
            {items.length === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openAddModal('')}
                  className="inline-flex items-center gap-2 bg-white text-zinc-950 hover:bg-zinc-200 active:scale-95 h-11 px-5 rounded-full text-sm font-semibold transition-all cursor-pointer"
                >
                  <Plus size={18} strokeWidth={2.2} />
                  <span>Tambah Media</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleClipboardPaste()}
                  className="inline-flex items-center gap-2 bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 active:scale-95 h-11 px-5 rounded-full text-sm font-medium transition-all cursor-pointer"
                >
                  <ClipboardPaste size={17} strokeWidth={1.85} />
                  <span>Tempel Link</span>
                </button>
              </div>
            )}
          </div>
        ) : !publicMode && platformFilter === 'all' ? (
          <div className="space-y-9 sm:space-y-11">
            {groupedByPlatform.map((group) => (
              <section key={`plat-${group.platform}`} className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-zinc-200 min-w-0">
                    <PlatformMarkIcon platform={group.platform} size={15} />
                    <h2 className="text-sm font-semibold tracking-tight truncate">{group.label}</h2>
                    <span className="text-xs text-zinc-500 tabular-nums">· {group.items.length}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPlatformFilter(group.platform)}
                    className="h-8 px-2.5 -mr-2 rounded-full text-xs font-medium text-zinc-500 hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    Lihat semua
                  </button>
                </div>
                <div className="columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-2.5 sm:gap-3.5 space-y-2.5 sm:space-y-3.5">
                  {group.items.map((item) => {
                    const hasVideo = getVaultItemMedia(item).some((m) => m.type === 'video');
                    return (
                      <VaultMasonryCard
                        key={`plat-${group.platform}-${item.id}-${hasVideo ? 'v' : 'i'}`}
                        item={item}
                        originalItem={origItemById.get(item.id) || item}
                        cardKey={`plat-card-${group.platform}-${item.id}-${hasVideo ? 'v' : 'i'}`}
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
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="space-y-9 sm:space-y-11">
            {(mediaTypeFilter === 'all' || mediaTypeFilter === 'video') && videoDisplayItems.length > 0 && (
              <section className="space-y-3">
                {mediaTypeFilter === 'all' && (
                  <div className="flex items-center gap-2 text-zinc-200">
                    <h2 className="text-sm font-semibold tracking-tight">Video</h2>
                    <span className="text-xs text-zinc-500 tabular-nums">· {videoDisplayItems.length}</span>
                  </div>
                )}
                <div className="columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-2.5 sm:gap-3.5 space-y-2.5 sm:space-y-3.5">
                  {videoDisplayItems.map((item) => (
                    <VaultMasonryCard
                      key={`vid-${item.id}`}
                      item={item}
                      originalItem={origItemById.get(item.id) || item}
                      cardKey={`vid-card-${item.id}`}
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

            {(mediaTypeFilter === 'all' || mediaTypeFilter === 'image') && imageDisplayItems.length > 0 && (
              <section className="space-y-3">
                {mediaTypeFilter === 'all' && (
                  <div className="flex items-center gap-2 text-zinc-200">
                    <h2 className="text-sm font-semibold tracking-tight">Gambar</h2>
                    <span className="text-xs text-zinc-500 tabular-nums">· {imageDisplayItems.length}</span>
                  </div>
                )}
                <div className="columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-2.5 sm:gap-3.5 space-y-2.5 sm:space-y-3.5">
                  {imageDisplayItems.map((item) => (
                    <VaultMasonryCard
                      key={`img-${item.id}`}
                      item={item}
                      originalItem={origItemById.get(item.id) || item}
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
                {mediaTypeFilter === 'all' && (
                  <div className="flex items-center gap-2 text-zinc-200">
                    <h2 className="text-sm font-semibold tracking-tight">Failed</h2>
                    <span className="text-xs text-zinc-500 tabular-nums">· {failedDisplayItems.length}</span>
                  </div>
                )}
                <div className="columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-2.5 sm:gap-3.5 space-y-2.5 sm:space-y-3.5">
                  {failedDisplayItems.map((item) => (
                    <VaultMasonryCard
                      key={`fail-${item.id}`}
                      item={item}
                      originalItem={origItemById.get(item.id) || item}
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

      {/* Unified Menu Sheet (bottom sheet on mobile, compact dialog on desktop) */}
      <AnimatePresence>
        {!publicMode && mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-[200015] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          >
            <motion.div
              initial={{ y: 32, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 32, opacity: 0 }}
              transition={{ type: 'spring', damping: 32, stiffness: 380 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#121215] border-t sm:border border-white/[0.1] rounded-t-[28px] sm:rounded-[28px] px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-1.5 shadow-2xl"
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-white/20 mx-auto mb-2.5" />
              <div className="flex items-center justify-between px-2 pb-1.5">
                <span className="text-[15px] font-semibold text-white">Menu</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="w-9 h-9 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                >
                  <X size={19} strokeWidth={2} />
                </button>
              </div>

              {encryptedAtRest && (
                <div className="mx-1 mb-2 px-3 py-2.5 rounded-2xl bg-emerald-500/[0.08] flex items-center gap-2.5 text-xs text-emerald-300/95 leading-snug">
                  <ShieldCheck size={16} strokeWidth={1.85} className="shrink-0" />
                  <span>Semua link terenkripsi dengan akun Secret Lock saat ini.</span>
                </div>
              )}

              {activeFeedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setLightboxSlideIndex(0);
                    setActiveItem(activeFeedItems[0]);
                  }}
                  className="w-full h-12 px-3 rounded-2xl hover:bg-white/[0.06] active:bg-white/[0.1] flex items-center gap-3 text-left text-[15px] font-medium text-zinc-100 transition-colors cursor-pointer"
                >
                  <Maximize2 size={18} strokeWidth={1.8} className="text-zinc-400 shrink-0" />
                  <span>Mode Layar Penuh</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleClipboardPaste();
                }}
                className="w-full h-12 px-3 rounded-2xl hover:bg-white/[0.06] active:bg-white/[0.1] flex items-center gap-3 text-left text-[15px] font-medium text-zinc-100 transition-colors cursor-pointer"
              >
                <ClipboardPaste size={18} strokeWidth={1.8} className="text-zinc-400 shrink-0" />
                <span>Tempel Link dari Clipboard</span>
              </button>

              {legacyVaultMeta && (legacyVaultMeta.hasLegacyVault || legacyVaultMeta.hasLocalBlob) && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setLegacyRestoreError('');
                    setShowLegacyRestoreModal(true);
                  }}
                  className="w-full h-12 px-3 rounded-2xl hover:bg-white/[0.06] active:bg-white/[0.1] flex items-center gap-3 text-left text-[15px] font-medium text-zinc-100 transition-colors cursor-pointer"
                >
                  <History size={18} strokeWidth={1.8} className="text-zinc-400 shrink-0" />
                  <span>Pulihkan Arsip Lama</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleGenerateBackupCodes();
                }}
                disabled={isGeneratingBackupCodes}
                className="w-full h-12 px-3 rounded-2xl hover:bg-white/[0.06] active:bg-white/[0.1] disabled:opacity-50 flex items-center gap-3 text-left text-[15px] font-medium text-zinc-100 transition-colors cursor-pointer"
              >
                <KeyRound size={18} strokeWidth={1.8} className="text-zinc-400 shrink-0" />
                <span>Buat 8 Kode Cadangan</span>
              </button>

              <div className="my-1 h-px bg-white/[0.07] mx-2" />

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setConfirmReset(true);
                }}
                className="w-full h-12 px-3 rounded-2xl hover:bg-rose-500/[0.1] active:bg-rose-500/[0.18] flex items-center gap-3 text-left text-[15px] font-medium text-rose-300 transition-colors cursor-pointer"
              >
                <RotateCcw size={18} strokeWidth={1.8} className="shrink-0" />
                <span>Hapus Semua Data Vault</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleLogout();
                }}
                className="w-full h-12 px-3 rounded-2xl hover:bg-white/[0.08] active:bg-white/[0.12] flex items-center gap-3 text-left text-[15px] font-semibold text-white transition-colors cursor-pointer"
              >
                <LogOut size={18} strokeWidth={1.8} className="text-zinc-300 shrink-0" />
                <span>Logout</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add / Edit Modal (Bottom sheet on mobile, centered card on desktop) */}
      <AnimatePresence>
        {isAddOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setIsAddOpen(false)}
            className="fixed inset-0 z-[200010] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 28, scale: 0.985 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-[#101013] border-t sm:border border-white/[0.1] rounded-t-[28px] sm:rounded-[28px] p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl max-h-[92dvh] overflow-y-auto"
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-white/20 mx-auto mb-3.5" />
              <div className="flex items-center justify-between gap-3 mb-5">
                <h3 className="text-lg font-semibold tracking-tight text-white">
                  {editingItem ? 'Edit Media' : 'Tambah Media'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="w-10 h-10 -mr-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  aria-label="Tutup"
                >
                  <X size={20} strokeWidth={2} />
                </button>
              </div>

              <form onSubmit={handleSaveItem} autoComplete="off" className="space-y-4">
                <div>
                  <label className="block text-[13px] font-medium text-zinc-300 mb-2">
                    Link Postingan (Instagram, Threads, X)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={primaryUrlInput}
                      onChange={(e) => setPrimaryUrlInput(e.target.value)}
                      onPaste={handlePrimaryUrlPaste}
                      placeholder="https://www.instagram.com/p/..."
                      autoFocus
                      className="flex-1 min-w-0 min-h-[48px] bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 text-base sm:text-[15px] text-white placeholder:text-zinc-500 outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => void handleClipboardPaste()}
                      title="Tempel dari clipboard"
                      aria-label="Tempel dari clipboard"
                      className="w-12 h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
                    >
                      <ClipboardPaste size={18} strokeWidth={1.85} />
                    </button>
                    {primaryUrlInput.trim() && (
                      <button
                        type="button"
                        onClick={() => void runExtractUrl(primaryUrlInput.trim(), true)}
                        disabled={isExtracting}
                        title="Ambil ulang media dari link"
                        aria-label="Ambil ulang media dari link"
                        className="w-12 h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 hover:text-white disabled:opacity-50 flex items-center justify-center transition-all cursor-pointer shrink-0"
                      >
                        <RefreshCw size={18} className={isExtracting ? 'animate-spin' : ''} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Pure Media Preview */}
                {(isExtracting || previewMedia.length > 0 || extractError) && (
                  <div className="space-y-2.5">
                    {isExtracting ? (
                      <div className="rounded-2xl bg-zinc-950/80 border border-white/[0.07] py-12 px-4 flex flex-col items-center justify-center gap-3 text-center">
                        <Loader2 size={24} className="animate-spin text-zinc-200" />
                        <span className="text-sm text-zinc-400">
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
                      <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl border border-amber-500/25 bg-amber-950/30 text-xs sm:text-[13px] text-amber-200 leading-relaxed">
                        <AlertCircle size={17} className="shrink-0 mt-0.5 text-amber-400" />
                        <span>{extractError}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Manual Upload (Image & Video) / Direct .mp4 URL Fallback */}
                <div className="space-y-2.5 pt-0.5">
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
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        isFilePickerOpenRef.current = true;
                        fileInputRef.current?.click();
                      }}
                      disabled={isUploadingManual || isUploadingVideo}
                      className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-50 text-sm font-medium text-zinc-100 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      {isUploadingManual ? (
                        <Loader2 size={17} className="animate-spin" />
                      ) : (
                        <Upload size={17} />
                      )}
                      <span>Gambar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        isFilePickerOpenRef.current = true;
                        videoFileInputRef.current?.click();
                      }}
                      disabled={isUploadingManual || isUploadingVideo}
                      className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-50 text-sm font-medium text-zinc-100 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      {isUploadingVideo ? (
                        <Loader2 size={17} className="animate-spin" />
                      ) : (
                        <Film size={17} />
                      )}
                      <span>Video</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowManualOptions((v) => !v)}
                    className="min-h-[36px] text-xs font-medium text-zinc-500 hover:text-white transition-colors cursor-pointer"
                  >
                    {showManualOptions
                      ? 'Sembunyikan URL manual'
                      : 'Atau tempel URL video langsung (.mp4)'}
                  </button>

                  {showManualOptions && (
                    <textarea
                      rows={3}
                      value={manualImageUrlsInput}
                      onChange={(e) => setManualImageUrlsInput(e.target.value)}
                      placeholder={'Tempel URL video (.mp4 / .m3u8) atau gambar langsung (satu per baris):\nhttps://.../video.mp4'}
                      className="w-full bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-zinc-500 outline-none resize-none font-mono"
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      Akun
                    </label>
                    <input
                      type="text"
                      value={resolvedAccount}
                      onChange={(e) => setResolvedAccount(e.target.value)}
                      placeholder="@namaakun"
                      className="w-full min-h-[48px] bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 text-base sm:text-[15px] text-emerald-300 placeholder:text-zinc-600 outline-none font-mono transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      Kategori
                    </label>
                    <input
                      type="text"
                      list="secret-lock-categories"
                      value={categoryInput}
                      onChange={(e) => setCategoryInput(e.target.value)}
                      placeholder="Opsional"
                      className="w-full min-h-[48px] bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 text-base sm:text-[15px] text-white placeholder:text-zinc-600 outline-none transition-colors"
                    />
                    <datalist id="secret-lock-categories">
                      {availableCategories.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Caption
                  </label>
                  <textarea
                    rows={2}
                    value={captionInput}
                    onChange={(e) => setCaptionInput(e.target.value)}
                    placeholder="Terisi otomatis saat link ditempel..."
                    className="w-full bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 py-3 text-base sm:text-[15px] text-white placeholder:text-zinc-600 outline-none resize-none transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      Judul
                    </label>
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder="Opsional"
                      className="w-full min-h-[48px] bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 text-base sm:text-[15px] text-white placeholder:text-zinc-600 outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      Catatan
                    </label>
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Opsional"
                      className="w-full min-h-[48px] bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 text-base sm:text-[15px] text-white placeholder:text-zinc-600 outline-none transition-colors"
                    />
                  </div>
                </div>

                {formError && (
                  <p className="text-xs sm:text-[13px] text-rose-200 bg-rose-950/45 border border-rose-500/30 px-4 py-3 rounded-2xl">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsAddOpen(false)}
                    className="flex-1 sm:flex-none h-12 px-5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-sm font-medium text-zinc-200 transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isExtracting || isUploadingManual || isUploadingVideo}
                    className="flex-1 sm:flex-none h-12 px-6 rounded-2xl bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-50 text-[15px] font-semibold active:scale-[0.98] transition-all cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    {isExtracting && <Loader2 size={17} className="animate-spin" />}
                    <span>{editingItem ? 'Simpan' : 'Simpan'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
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
            onFetchComments={(it, silent) => void handleFetchComments(it, silent)}
            onPlaybackFailed={handleMarkVideoFailed}
          />
        )}
      </AnimatePresence>

      {/* Reset Vault Confirmation */}
      <AnimatePresence>
        {confirmReset && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setConfirmReset(false)}
            className="fixed inset-0 z-[200020] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#101013] border-t sm:border border-white/[0.1] rounded-t-[28px] sm:rounded-[28px] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 shadow-2xl"
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-white/20 mx-auto -mt-2 mb-1" />
              <div className="space-y-2">
                <h3 className="text-lg font-semibold text-white">Hapus Semua Data Secret Lock?</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Seluruh item yang tersimpan di koleksi secret_items akan dihapus permanen dan sesi Anda akan ditutup.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 h-12 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-sm font-medium text-zinc-200 cursor-pointer transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleResetVault()}
                  className="flex-1 h-12 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white text-sm font-semibold cursor-pointer transition-all"
                >
                  Hapus & Logout
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* One-time 8 Backup Codes Modal */}
      <AnimatePresence>
        {freshBackupCodes && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setFreshBackupCodes(null)}
            className="fixed inset-0 z-[200025] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#101013] border-t sm:border border-white/[0.1] rounded-t-[28px] sm:rounded-[28px] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 shadow-2xl"
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-white/20 mx-auto -mt-2 mb-1" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-white">8 Kode Cadangan Sekali Pakai</h3>
                  <p className="text-[13px] text-zinc-400 mt-1 leading-relaxed">
                    Simpan di tempat aman. Kode hanya ditampilkan sekali dan disimpan dalam bentuk hash di server.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFreshBackupCodes(null)}
                  className="w-10 h-10 -mr-1.5 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
                  aria-label="Tutup"
                >
                  <X size={19} strokeWidth={2} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {freshBackupCodes.map((code) => (
                  <div
                    key={code}
                    className="px-3 py-3 rounded-2xl bg-zinc-950/90 border border-white/[0.09] font-mono text-sm font-semibold tracking-wider text-center text-zinc-100 select-all"
                  >
                    {code}
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(freshBackupCodes.join('\n')).then(() => {
                      setCopiedBackupAll(true);
                      window.setTimeout(() => setCopiedBackupAll(false), 2000);
                    });
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 h-12 px-4 rounded-2xl bg-white text-zinc-950 hover:bg-zinc-200 text-sm font-semibold active:scale-[0.98] transition-all cursor-pointer"
                >
                  {copiedBackupAll ? <Check size={17} /> : <Copy size={17} />}
                  <span>{copiedBackupAll ? 'Tersalin' : 'Salin Semua'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob(
                      [`Kode Cadangan Secret Lock (sekali pakai)\n\n${freshBackupCodes.join('\n')}\n`],
                      { type: 'text/plain;charset=utf-8' }
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'secret-lock-backup-codes.txt';
                    a.click();
                    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 h-12 px-4 rounded-2xl bg-white/[0.06] border border-white/[0.1] hover:bg-white/[0.12] text-zinc-100 text-sm font-medium active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Download size={17} />
                  <span>Unduh .txt</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Legacy Warning Notice */}
      {legacyWarning && (
        <div className="fixed top-[68px] left-1/2 -translate-x-1/2 z-[200010] w-[92%] max-w-xl bg-amber-950/95 backdrop-blur-xl border border-amber-500/35 text-amber-100 rounded-2xl px-4 py-3.5 text-[13px] leading-relaxed shadow-2xl flex items-start gap-3">
          <AlertCircle size={18} className="shrink-0 mt-0.5 text-amber-300" />
          <div className="flex-1">{legacyWarning}</div>
          <button
            type="button"
            onClick={() => setLegacyWarning('')}
            className="w-8 h-8 -mr-1 -mt-1 rounded-full text-amber-300/80 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Legacy Encrypted Vault Restore Modal */}
      <AnimatePresence>
        {showLegacyRestoreModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setShowLegacyRestoreModal(false)}
            className="fixed inset-0 z-[200025] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#101013] border-t sm:border border-white/[0.1] rounded-t-[28px] sm:rounded-[28px] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 shadow-2xl max-h-[92dvh] overflow-y-auto"
            >
              <div className="sm:hidden w-10 h-1 rounded-full bg-white/20 mx-auto -mt-2 mb-1" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-white/[0.06] flex items-center justify-center text-white shrink-0">
                    <History size={19} strokeWidth={1.8} />
                  </div>
                  <div>
                    <h3 className="text-[17px] font-semibold text-white">
                      Pulihkan Link Lama
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Arsip lama terenkripsi aman
                      {legacyVaultMeta?.rev ? ` · revisi ${legacyVaultMeta.rev}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLegacyRestoreModal(false)}
                  className="w-10 h-10 -mr-1.5 rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="Tutup"
                >
                  <X size={19} strokeWidth={2} />
                </button>
              </div>

              <p className="text-[13px] text-zinc-400 leading-relaxed">
                Sistem akan langsung memakai <strong className="text-zinc-100">username &amp; hash Secret Lock terbaru</strong> di server (plus sandi yang Anda isi di bawah bila ada).
                Catatan jujur: jika arsip lama (<strong className="text-zinc-100">AES-256-GCM</strong>) dulu dibuat dengan kunci berbeda, secara kriptografi hanya kunci asli tersebut yang bisa membukanya.
              </p>

              <button
                type="button"
                disabled={isRestoringLegacy}
                onClick={() => void handleLegacyRestoreLatest()}
                className="w-full h-12 rounded-2xl bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-40 text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
              >
                {isRestoringLegacy ? (
                  <Loader2 size={17} className="animate-spin" />
                ) : (
                  <KeyRound size={17} strokeWidth={2} />
                )}
                <span>
                  {isRestoringLegacy
                    ? 'Menguji Kredensial Terbaru...'
                    : 'Pulihkan dengan Kredensial Terbaru'}
                </span>
              </button>

              <div className="flex items-center gap-3 text-xs text-zinc-500">
                <span className="flex-1 h-px bg-white/[0.08]" />
                <span>atau gabungkan dengan sandi</span>
                <span className="flex-1 h-px bg-white/[0.08]" />
              </div>

              <form onSubmit={(e) => void handleLegacyRestoreSubmit(e)} autoComplete="off" className="space-y-3">
                <input
                  type="text"
                  value={legacyOldUsername}
                  onChange={(e) => setLegacyOldUsername(e.target.value)}
                  placeholder="Username lama / terbaru (opsional)"
                  autoComplete="off"
                  className="w-full min-h-[48px] bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 text-base sm:text-[15px] text-white placeholder:text-zinc-500 outline-none transition-colors"
                />
                <input
                  type="password"
                  value={legacyPassphrase}
                  onChange={(e) => setLegacyPassphrase(e.target.value)}
                  placeholder="Sandi Secret Lock terbaru atau lama"
                  autoComplete="new-password"
                  className="w-full min-h-[48px] bg-zinc-950/90 border border-white/[0.1] focus:border-white/40 rounded-2xl px-4 text-base sm:text-[15px] text-white placeholder:text-zinc-500 outline-none transition-colors"
                />

                {legacyRestoreError && (
                  <div className="flex items-start gap-2.5 text-xs sm:text-[13px] text-rose-200 bg-rose-950/45 border border-rose-500/30 px-4 py-3 rounded-2xl">
                    <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-300" />
                    <span>{legacyRestoreError}</span>
                  </div>
                )}

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowLegacyRestoreModal(false)}
                    className="flex-1 h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-sm font-medium cursor-pointer transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isRestoringLegacy}
                    className="flex-1 h-12 rounded-2xl bg-white/[0.14] hover:bg-white/[0.22] disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    {isRestoringLegacy && <Loader2 size={17} className="animate-spin" />}
                    <span>{isRestoringLegacy ? 'Memulihkan...' : 'Pulihkan Sekarang'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-blocking Toast Notice */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[200030] max-w-[92vw] px-4 py-3 rounded-2xl text-[13px] font-medium shadow-2xl border backdrop-blur-xl pointer-events-none ${
              toastMessage.tone === 'ok'
                ? 'bg-zinc-900/95 border-emerald-500/35 text-emerald-300'
                : toastMessage.tone === 'warn'
                ? 'bg-amber-950/95 border-amber-500/35 text-amber-200'
                : 'bg-rose-950/95 border-rose-500/35 text-rose-200'
            }`}
          >
            {toastMessage.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
