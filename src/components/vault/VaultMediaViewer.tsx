import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { motion } from 'motion/react';
import Hls from 'hls.js';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  History,
  Home,
  LayoutGrid,
  Loader2,
  LogOut,
  Maximize2,
  Minimize2,
  Pause,
  Pencil,
  Play,
  Plus,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  buildSocialHlsProxyUrl,
  buildSocialProxyUrl,
  buildSocialVideoProxyUrl,
  cacheSingleVaultMediaUrl,
  getCachedMediaObjectUrl,
  getLocalVideoObjectUrl,
  getVaultItemMedia,
  getYoutubeEmbedUrl,
  isHlsVideoUrl,
  isLocalVideoRefUrl,
  isSafeRasterDataUrl,
  isSocialCdnProxyEligible,
  sanitizeExternalUrl,
  type SecretVaultItem,
  type VaultMediaItem,
} from '../../lib/secretVault';
import { VaultFeedCard } from './VaultFeedCard';

const MEDIA_LOAD_TIMEOUT_MS = 10_000;

export type ViewerNavTab = 'home' | 'search' | 'history' | 'trash' | 'settings';

interface VaultMediaViewerProps {
  item: SecretVaultItem;
  initialSlideIndex?: number;
  allItems?: SecretVaultItem[];
  onSelectItem?: (item: SecretVaultItem, slideIndex: number) => void;
  activeTab?: ViewerNavTab;
  trashCount?: number;
  onNavigateTab?: (tab: ViewerNavTab) => void;
  onAddLink?: () => void;
  onLogout?: () => void;
  canModify: boolean;
  isMuted: boolean;
  copiedId: string | null;
  downloadingKey: string | null;
  downloadedKey: string | null;
  hasPrevItem?: boolean;
  hasNextItem?: boolean;
  onPrevItem?: () => void;
  onNextItem?: () => void;
  queueInfo?: { index: number; total: number; mediaType: 'video' | 'image' };
  onToggleMute: () => void;
  onClose: () => void;
  onCopy: (id: string, url: string) => void;
  onDownload: (media: VaultMediaItem, label: string, slideIndex: number, btnKey: string) => void;
  onEdit: (item: SecretVaultItem) => void;
  onRequestDelete: (item: SecretVaultItem) => void;
  onOpenHistory?: (item: SecretVaultItem) => void;
  onSlideChange?: (idx: number) => void;
  onPlaybackFailed?: (itemId: string, mediaUrl: string) => void;
  decryptTimeMs?: number | null;
  onMediaLoadTime?: (ms: number, kind: 'video' | 'image' | 'embed') => void;
}

function formatViewerAccount(item: SecretVaultItem): string {
  const raw = String(item.accountName || '').trim();
  const host = String(item.hostname || '').trim();
  const candidate = raw || host;
  if (!candidate || candidate === 'lokal') return '';
  const isSocial =
    item.platform === 'instagram' || item.platform === 'threads' || item.platform === 'x';
  if (
    isSocial &&
    !candidate.startsWith('@') &&
    !candidate.includes(' ') &&
    !candidate.includes('.')
  ) {
    return `@${candidate}`;
  }
  return candidate;
}

function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const secStr = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${secStr}`;
  }
  return `${mins}:${secStr}`;
}

function ViewerVideoSlide({
  media,
  alt,
  sourceUrl,
  isActive,
  isMuted,
  isExpanded,
  isLandscapeMode = false,
  isLandscapeVideo = false,
  revealSignal = 0,
  onToggleMute,
  onToggleExpand,
  onToggleLandscapeMode,
  onControlsVisibilityChange,
  onPlaybackFailed,
  onAspectRatio,
  onLoadTime,
}: {
  media: VaultMediaItem;
  alt: string;
  sourceUrl?: string;
  isActive: boolean;
  isMuted: boolean;
  isExpanded: boolean;
  isLandscapeMode?: boolean;
  isLandscapeVideo?: boolean;
  revealSignal?: number;
  onToggleMute: () => void;
  onToggleExpand: () => void;
  onToggleLandscapeMode?: () => void;
  onControlsVisibilityChange?: (visible: boolean) => void;
  onPlaybackFailed?: (mediaUrl: string) => void;
  onAspectRatio?: (ratio: number) => void;
  onLoadTime?: (ms: number) => void;
}) {
  const isLocal = isLocalVideoRefUrl(media.url);
  const isHls = !isLocal && (media.format === 'hls' || isHlsVideoUrl(media.url));
  const proxyEligible = !isLocal && isSocialCdnProxyEligible(media.url);
  const externalOpenUrl = sanitizeExternalUrl(sourceUrl || media.url) || '';

  // Direct-first loading: never force serverless proxy on initial playback
  const [src, setSrc] = useState<string>(() => {
    if (isLocal || isHls) return '';
    return media.url;
  });
  const [posterSrc, setPosterSrc] = useState<string | undefined>(() => {
    if (!media.poster) return undefined;
    if (isSafeRasterDataUrl(media.poster)) return media.poster;
    return media.poster;
  });
  const [useHlsProxy, setUseHlsProxy] = useState<boolean>(false);
  const [usedVideoProxy, setUsedVideoProxy] = useState<boolean>(false);
  const [retryTick, setRetryTick] = useState<number>(0);
  const [ready, setReady] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);
  const [errorReason, setErrorReason] = useState<'timeout' | 'error' | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [bufferedEnd, setBufferedEnd] = useState<number>(0);
  const [isSeeking, setIsSeeking] = useState<boolean>(false);
  const [centerFlash, setCenterFlash] = useState<'play' | 'pause' | null>(null);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);
  const [autoplayMuted, setAutoplayMuted] = useState<boolean>(false);
  const loadStartRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : Date.now());
  const reportedLoadRef = useRef<boolean>(false);
  const loadTimeoutRef = useRef<number | null>(null);

  const effectiveMuted = isMuted || autoplayMuted;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const isSeekingRef = useRef<boolean>(false);
  const isActiveRef = useRef<boolean>(isActive);
  const isMutedRef = useRef<boolean>(isMuted);
  isActiveRef.current = isActive;
  isMutedRef.current = isMuted;
  const flashTimerRef = useRef<number | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);

  const clearHideControlsTimer = useCallback(() => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  }, []);

  const hideDelayMs = isLandscapeMode ? 1000 : 2200;

  const scheduleHideControls = useCallback(() => {
    clearHideControlsTimer();
    hideControlsTimerRef.current = window.setTimeout(() => {
      const vid = videoRef.current;
      if (!isSeekingRef.current && vid && !vid.paused && !vid.ended) {
        setControlsVisible(false);
      }
    }, hideDelayMs);
  }, [clearHideControlsTimer, hideDelayMs]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  useEffect(() => {
    onControlsVisibilityChange?.(controlsVisible || !isPlaying);
  }, [controlsVisible, isPlaying, onControlsVisibilityChange]);

  useEffect(() => {
    if (revealSignal > 0) {
      revealControls();
    }
  }, [revealSignal, revealControls]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      clearHideControlsTimer();
    };
  }, [clearHideControlsTimer]);

  useEffect(() => {
    if (isActive && !failed) {
      setControlsVisible(true);
      scheduleHideControls();
    } else {
      clearHideControlsTimer();
    }
  }, [isActive, failed, media.url, isLandscapeMode, scheduleHideControls, clearHideControlsTimer]);

  const triggerCenterFlash = useCallback((state: 'play' | 'pause') => {
    setCenterFlash(state);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setCenterFlash(null), 550);
  }, []);

  const clearLoadTimeout = useCallback(() => {
    if (loadTimeoutRef.current) {
      window.clearTimeout(loadTimeoutRef.current);
      loadTimeoutRef.current = null;
    }
  }, []);

  const markMediaReady = useCallback(() => {
    clearLoadTimeout();
    setReady(true);
    setErrorReason(null);
    if (!reportedLoadRef.current) {
      reportedLoadRef.current = true;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsed = Math.max(0, Math.round(now - loadStartRef.current));
      onLoadTime?.(elapsed);
    }
  }, [clearLoadTimeout, onLoadTime]);

  useEffect(() => {
    return () => clearLoadTimeout();
  }, [clearLoadTimeout]);

  useEffect(() => {
    if (ready || failed) {
      clearLoadTimeout();
      return;
    }
    clearLoadTimeout();
    loadTimeoutRef.current = window.setTimeout(() => {
      setErrorReason('timeout');
      setFailed(true);
      setIsBuffering(false);
    }, MEDIA_LOAD_TIMEOUT_MS);
    return () => clearLoadTimeout();
  }, [ready, failed, src, useHlsProxy, retryTick, clearLoadTimeout]);

  useEffect(() => {
    let active = true;
    loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    reportedLoadRef.current = false;
    setReady(false);
    setFailed(false);
    setErrorReason(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setAutoplayMuted(false);
    setUseHlsProxy(false);
    setUsedVideoProxy(false);

    if (isLocal) {
      setSrc('');
      void getLocalVideoObjectUrl(media.url).then((objectUrl) => {
        if (!active) return;
        if (objectUrl) setSrc(objectUrl);
        else {
          setErrorReason('error');
          setFailed(true);
        }
      });
    } else if (!isHls) {
      // Direct stream from original source URL (no competing background download, no forced proxy)
      const bustSep = media.url.includes('?') ? '&' : '?';
      setSrc(retryTick > 0 ? `${media.url}${bustSep}_rt=${retryTick}` : media.url);
    }

    if (media.poster && !isSafeRasterDataUrl(media.poster)) {
      setPosterSrc(media.poster);
      void getCachedMediaObjectUrl(media.poster).then((blobUrl) => {
        if (!active || !blobUrl) return;
        setPosterSrc(blobUrl);
      });
    }

    return () => {
      active = false;
    };
  }, [media.url, media.poster, isLocal, isHls, retryTick]);

  useEffect(() => {
    if (!isHls || failed) return;
    const vid = videoRef.current;
    if (!vid) return;

    const hlsUrl = useHlsProxy ? buildSocialHlsProxyUrl(media.url) : media.url;
    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 60,
      });
      hls.loadSource(hlsUrl);
      hls.attachMedia(vid);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!isActiveRef.current) return;
        vid.defaultMuted = false;
        vid.volume = 1;
        vid.muted = isMutedRef.current;
        vid.play().catch((err: unknown) => {
          const errName = (err as { name?: string } | null)?.name;
          if (errName === 'NotAllowedError') {
            vid.muted = true;
            setAutoplayMuted(true);
            vid.play().catch(() => {});
          }
        });
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (!data.fatal) return;
        hls.destroy();
        if (!useHlsProxy && isSocialCdnProxyEligible(media.url)) {
          loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
          setUseHlsProxy(true);
          return;
        }
        clearLoadTimeout();
        setErrorReason('error');
        setFailed(true);
        onPlaybackFailed?.(media.url);
      });
      return () => {
        hls.destroy();
      };
    } else if (vid.canPlayType('application/vnd.apple.mpegurl')) {
      vid.src = hlsUrl;
    } else {
      clearLoadTimeout();
      setErrorReason('error');
      setFailed(true);
      onPlaybackFailed?.(media.url);
    }
  }, [isHls, media.url, useHlsProxy, failed, onPlaybackFailed, clearLoadTimeout]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.defaultMuted = false;
    vid.volume = 1;
    vid.muted = effectiveMuted;
  }, [effectiveMuted]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isActive && !failed) {
      if (isHls && !vid.currentSrc && !vid.src) return;
      vid.defaultMuted = false;
      vid.volume = 1;
      vid.muted = isMuted || autoplayMuted;
      vid.play().catch((err: unknown) => {
        const errName = (err as { name?: string } | null)?.name;
        if (errName === 'NotAllowedError') {
          vid.muted = true;
          setAutoplayMuted(true);
          vid.play().catch(() => {});
        }
      });
    } else {
      vid.pause();
    }
  }, [isActive, failed, src, useHlsProxy, isHls]);

  const syncDuration = (vid: HTMLVideoElement) => {
    const d = vid.duration;
    if (Number.isFinite(d) && d > 0) {
      setDuration(d);
    }
  };

  const syncBuffered = (vid: HTMLVideoElement) => {
    try {
      if (vid.buffered.length > 0) {
        const end = vid.buffered.end(vid.buffered.length - 1);
        if (Number.isFinite(end)) setBufferedEnd(end);
      }
    } catch {
      // Ignore empty TimeRanges
    }
  };

  const handleUnmuteNow = useCallback(() => {
    const vid = videoRef.current;
    setAutoplayMuted(false);
    if (vid) {
      vid.defaultMuted = false;
      vid.volume = 1;
      vid.muted = false;
      if (vid.paused && !failed) {
        vid.play().catch(() => {});
      }
    }
    if (isMuted) {
      onToggleMute();
    }
    revealControls();
  }, [failed, isMuted, onToggleMute, revealControls]);

  const handleMuteButtonClick = useCallback(() => {
    if (effectiveMuted) {
      handleUnmuteNow();
      return;
    }
    const vid = videoRef.current;
    if (vid) vid.muted = true;
    setAutoplayMuted(false);
    if (!isMuted) {
      onToggleMute();
    }
    revealControls();
  }, [effectiveMuted, handleUnmuteNow, isMuted, onToggleMute, revealControls]);

  const handleTogglePlayPause = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || failed) return;
    if (vid.paused || vid.ended) {
      if (autoplayMuted && !isMuted) {
        setAutoplayMuted(false);
        vid.muted = false;
        vid.volume = 1;
      }
      vid.play().catch(() => {});
      triggerCenterFlash('play');
    } else {
      vid.pause();
      triggerCenterFlash('pause');
    }
    revealControls();
  }, [failed, autoplayMuted, isMuted, triggerCenterFlash, revealControls]);

  const handleStageTap = useCallback(() => {
    const vid = videoRef.current;
    if (autoplayMuted && vid && !vid.paused) {
      handleUnmuteNow();
      return;
    }
    if (!controlsVisible) {
      revealControls();
      return;
    }
    handleTogglePlayPause();
  }, [autoplayMuted, controlsVisible, handleUnmuteNow, revealControls, handleTogglePlayPause]);

  const handleSkipBy = useCallback((deltaSeconds: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    const maxDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : duration;
    const next = Math.max(0, Math.min(maxDur || Number.MAX_SAFE_INTEGER, vid.currentTime + deltaSeconds));
    try {
      vid.currentTime = next;
    } catch {
      // Ignore seek error while loading
    }
    setCurrentTime(next);
    revealControls();
  }, [duration, revealControls]);

  const handleScrubStart = () => {
    isSeekingRef.current = true;
    setIsSeeking(true);
    setControlsVisible(true);
    clearHideControlsTimer();
  };

  const handleScrubChange = (nextVal: number) => {
    setCurrentTime(nextVal);
    setControlsVisible(true);
    clearHideControlsTimer();
    const vid = videoRef.current;
    if (vid && Number.isFinite(nextVal)) {
      try {
        vid.currentTime = nextVal;
      } catch {
        // Ignore seek error before metadata ready
      }
    }
  };

  const handleScrubEnd = () => {
    isSeekingRef.current = false;
    setIsSeeking(false);
    scheduleHideControls();
  };

  const handleFullscreen = () => {
    revealControls();
    onToggleExpand();
  };

  const handleVideoError = () => {
    if (isHls && !useHlsProxy && proxyEligible) {
      loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
      setUseHlsProxy(true);
      return;
    }
    if (!isLocal && !isHls && !usedVideoProxy && proxyEligible) {
      loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
      setUsedVideoProxy(true);
      setSrc(buildSocialVideoProxyUrl(media.url));
      return;
    }
    clearLoadTimeout();
    setErrorReason('error');
    setFailed(true);
    onPlaybackFailed?.(media.url);
  };

  const handleRetryDirect = () => {
    setRetryTick((t) => t + 1);
  };

  const handleRetryViaProxy = () => {
    loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    reportedLoadRef.current = false;
    setFailed(false);
    setReady(false);
    setErrorReason(null);
    if (isHls) {
      setUseHlsProxy(true);
    } else {
      setUsedVideoProxy(true);
      setSrc(buildSocialVideoProxyUrl(media.url));
    }
  };

  const stopGesturePropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, Math.max(0, (bufferedEnd / duration) * 100)) : 0;

  if (failed) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col items-center justify-center w-full h-full px-6 text-center gap-3.5"
      >
        {posterSrc && (
          <img
            src={posterSrc}
            alt={alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="max-h-[45vh] max-w-full rounded-2xl object-contain opacity-75 border border-white/10"
          />
        )}
        <div className="space-y-1 max-w-sm">
          <p className="text-sm font-semibold text-white">
            {errorReason === 'timeout'
              ? 'Video melebihi batas waktu 10 detik.'
              : 'Video tidak dapat diputar langsung di sini.'}
          </p>
          <p className="text-xs text-zinc-400">
            Coba muat ulang atau buka langsung di tab baru agar memakai pemutar asli penyedia.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleRetryDirect}
            className="min-h-[40px] px-4 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw size={14} />
            <span>Coba lagi</span>
          </button>
          {proxyEligible && !usedVideoProxy && !useHlsProxy && (
            <button
              type="button"
              onClick={handleRetryViaProxy}
              className="min-h-[40px] px-4 rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Coba via proxy
            </button>
          )}
          {externalOpenUrl && (
            <a
              href={externalOpenUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              referrerPolicy="no-referrer"
              className="min-h-[40px] px-4 rounded-full bg-[#1d9bf0] hover:bg-[#1a8cd8] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink size={14} />
              <span>Buka di tab baru</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      onMouseEnter={revealControls}
      onMouseMove={revealControls}
      onPointerMove={revealControls}
      onTouchStart={revealControls}
      onClick={(e) => {
        e.stopPropagation();
        handleStageTap();
      }}
      className={`relative flex flex-col items-center justify-center w-full h-full bg-black/0 ${
        isLandscapeMode && !controlsVisible && isPlaying ? 'cursor-none' : 'cursor-pointer'
      }`}
    >
      {/* Video Display Surface */}
      <div className="relative flex-1 min-h-0 w-full h-full flex items-center justify-center overflow-hidden">
        {(!ready || isBuffering) && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            {!ready && posterSrc && (
              <img
                src={posterSrc}
                alt={alt}
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain opacity-70"
              />
            )}
            <div className="w-12 h-12 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-[#1d9bf0] animate-spin" />
            </div>
          </div>
        )}

        {centerFlash && ready && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="w-16 h-16 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white animate-ping [animation-iteration-count:1] [animation-duration:450ms]">
              {centerFlash === 'play' ? <Play size={26} fill="currentColor" className="ml-0.5" /> : <Pause size={26} fill="currentColor" />}
            </div>
          </div>
        )}

        {autoplayMuted && ready && !failed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleUnmuteNow();
            }}
            className="absolute top-3 left-3 z-30 inline-flex items-center gap-1.5 rounded-full bg-black/75 hover:bg-black/90 border border-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm cursor-pointer transition-colors"
            aria-label="Aktifkan suara video"
          >
            <VolumeX size={14} />
            <span>Aktifkan suara</span>
          </button>
        )}

        <video
          ref={videoRef}
          src={isHls ? undefined : src || undefined}
          poster={posterSrc}
          controls={false}
          playsInline
          preload="metadata"
          loop
          muted={effectiveMuted}
          onClick={(e) => {
            e.stopPropagation();
            handleStageTap();
          }}
          onLoadedMetadata={(e) => {
            const vid = e.currentTarget;
            markMediaReady();
            syncDuration(vid);
            syncBuffered(vid);
            if (vid.videoWidth > 0 && vid.videoHeight > 0) {
              onAspectRatio?.(vid.videoWidth / vid.videoHeight);
            }
          }}
          onDurationChange={(e) => syncDuration(e.currentTarget)}
          onCanPlay={(e) => {
            markMediaReady();
            setIsBuffering(false);
            syncDuration(e.currentTarget);
          }}
          onTimeUpdate={(e) => {
            if (!isSeekingRef.current) {
              setCurrentTime(e.currentTarget.currentTime);
            }
            syncDuration(e.currentTarget);
            syncBuffered(e.currentTarget);
          }}
          onProgress={(e) => syncBuffered(e.currentTarget)}
          onPlay={() => {
            setIsPlaying(true);
            scheduleHideControls();
          }}
          onPause={() => {
            setIsPlaying(false);
            clearHideControlsTimer();
            setControlsVisible(true);
          }}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => {
            markMediaReady();
            setIsBuffering(false);
            setIsPlaying(true);
            scheduleHideControls();
          }}
          onSeeked={(e) => {
            setIsBuffering(false);
            setCurrentTime(e.currentTarget.currentTime);
            revealControls();
          }}
          onError={handleVideoError}
          className={`w-full h-full max-h-full max-w-full object-contain cursor-pointer transition-opacity duration-150 ${
            isLandscapeMode ? '' : 'rounded-md'
          } ${ready ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>

      {/* Slightly Elevated Transparent Video Navigation Controls (auto-hide after 1s in landscape mode) */}
      <div
        className={`absolute inset-x-0 z-30 w-full mx-auto px-3 sm:px-5 select-none transition-opacity duration-200 ${
          isLandscapeMode
            ? 'bottom-3 sm:bottom-5 max-w-3xl'
            : 'bottom-2.5 sm:bottom-4 max-w-2xl'
        } ${
          controlsVisible || !isPlaying ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!(controlsVisible || !isPlaying)}
        onTouchStart={stopGesturePropagation}
        onTouchMove={stopGesturePropagation}
        onTouchEnd={stopGesturePropagation}
        onTouchCancel={stopGesturePropagation}
        onPointerDown={stopGesturePropagation}
        onPointerMove={stopGesturePropagation}
        onPointerUp={stopGesturePropagation}
        onMouseDown={stopGesturePropagation}
        onClick={(e) => {
          stopGesturePropagation(e);
          revealControls();
        }}
      >
        <div className="bg-transparent px-1 sm:px-2 py-1 space-y-1 drop-shadow-[0_1px_5px_rgba(0,0,0,0.85)]">
          {/* Timeline Scrubber + Time Readout */}
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] sm:text-xs font-mono tabular-nums text-white min-w-[38px] text-left">
              {formatVideoTime(currentTime)}
            </span>

            <div className="relative flex-1 h-8 flex items-center group">
              {/* Background Track */}
              <div className="pointer-events-none absolute left-0 right-0 h-1.5 rounded-full bg-white/30 overflow-hidden">
                {/* Buffered Track */}
                <div
                  className="h-full bg-white/45 transition-all duration-150"
                  style={{ width: `${bufferedPct}%` }}
                />
              </div>
              {/* Active Progress Track */}
              <div
                className="pointer-events-none absolute left-0 h-1.5 rounded-full bg-[#1d9bf0]"
                style={{ width: `${progressPct}%` }}
              />
              {/* Scrubber Thumb */}
              <div
                className={`pointer-events-none absolute w-3.5 h-3.5 -ml-[7px] rounded-full bg-white shadow-md ring-2 ring-[#1d9bf0] transition-transform ${
                  isSeeking ? 'scale-125' : 'group-hover:scale-110'
                }`}
                style={{ left: `${progressPct}%` }}
              />
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 1}
                step={0.1}
                value={Math.min(currentTime, duration > 0 ? duration : 1)}
                disabled={duration <= 0}
                aria-label="Atur durasi dan posisi video"
                onTouchStart={handleScrubStart}
                onTouchEnd={handleScrubEnd}
                onTouchCancel={handleScrubEnd}
                onPointerDown={handleScrubStart}
                onPointerUp={handleScrubEnd}
                onMouseDown={handleScrubStart}
                onMouseUp={handleScrubEnd}
                onChange={(e) => handleScrubChange(Number(e.target.value))}
                className="relative z-10 w-full h-8 opacity-0 cursor-pointer touch-none disabled:cursor-default"
              />
            </div>

            <span className="text-[11px] sm:text-xs font-mono tabular-nums text-white/90 min-w-[38px] text-right">
              {duration > 0 ? formatVideoTime(duration) : '--:--'}
            </span>
          </div>

          {/* Primary Playback Buttons */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={handleTogglePlayPause}
                aria-label={isPlaying ? 'Jeda video' : 'Putar video'}
                title={isPlaying ? 'Jeda' : 'Putar'}
                className="w-10 h-10 rounded-full bg-white/90 text-black hover:bg-white active:scale-95 flex items-center justify-center cursor-pointer transition-all"
              >
                {isPlaying ? (
                  <Pause size={18} fill="currentColor" />
                ) : (
                  <Play size={18} fill="currentColor" className="ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSkipBy(-10)}
                aria-label="Mundur 10 detik"
                title="Mundur 10 detik"
                className="h-10 px-2.5 rounded-full hover:bg-white/15 active:scale-95 text-white flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <RotateCcw size={16} />
                <span>10d</span>
              </button>

              <button
                type="button"
                onClick={() => handleSkipBy(10)}
                aria-label="Maju 10 detik"
                title="Maju 10 detik"
                className="h-10 px-2.5 rounded-full hover:bg-white/15 active:scale-95 text-white flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <RotateCw size={16} />
                <span>10d</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleMuteButtonClick}
                aria-label={effectiveMuted ? 'Aktifkan suara' : 'Bisukan suara'}
                title={effectiveMuted ? 'Aktifkan suara' : 'Bisukan suara'}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-95 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                {effectiveMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>

              {isLandscapeVideo && onToggleLandscapeMode && (
                <button
                  type="button"
                  onClick={() => {
                    revealControls();
                    onToggleLandscapeMode();
                  }}
                  aria-label={isLandscapeMode ? 'Keluar mode landscape' : 'Mode landscape penuh'}
                  title={isLandscapeMode ? 'Keluar mode landscape' : 'Mode landscape penuh'}
                  className={`h-9 sm:h-10 px-2.5 rounded-full active:scale-95 text-white inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                    isLandscapeMode
                      ? 'bg-[#1d9bf0]/85 hover:bg-[#1d9bf0]'
                      : 'hover:bg-white/15'
                  }`}
                >
                  <RectangleHorizontal size={17} />
                  <span className="hidden sm:inline">
                    {isLandscapeMode ? 'Keluar' : 'Landscape'}
                  </span>
                </button>
              )}

              {!isLandscapeMode && (
                <button
                  type="button"
                  onClick={handleFullscreen}
                  aria-label={isExpanded ? 'Keluar layar penuh' : 'Perlebar layar'}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-95 text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  {isExpanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ViewerYoutubeSlide({
  embedUrl,
  sourceUrl,
  alt,
  onLoadTime,
}: {
  embedUrl: string;
  sourceUrl?: string;
  alt: string;
  onLoadTime?: (ms: number) => void;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const loadStartRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : Date.now());
  const externalOpenUrl = sanitizeExternalUrl(sourceUrl || embedUrl) || '';

  useEffect(() => {
    loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    setReady(false);
    setFailed(false);
    const timer = window.setTimeout(() => {
      setFailed(true);
    }, MEDIA_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [embedUrl, retryTick]);

  if (failed) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col items-center justify-center w-full h-full px-6 text-center gap-3.5"
      >
        <p className="text-sm font-semibold text-white">
          Pemutar YouTube melebihi batas waktu 10 detik.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="min-h-[40px] px-4 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={14} />
            <span>Coba lagi</span>
          </button>
          {externalOpenUrl && (
            <a
              href={externalOpenUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              referrerPolicy="no-referrer"
              className="min-h-[40px] px-4 rounded-full bg-[#1d9bf0] hover:bg-[#1a8cd8] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <ExternalLink size={14} />
              <span>Buka di tab baru</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex items-center justify-center w-full h-full bg-black">
      {!ready && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <Loader2 className="w-7 h-7 text-[#1d9bf0] animate-spin" />
        </div>
      )}
      <iframe
        key={`${embedUrl}_${retryTick}`}
        src={embedUrl}
        title={alt}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
        allowFullScreen
        onLoad={() => {
          setReady(true);
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          onLoadTime?.(Math.max(0, Math.round(now - loadStartRef.current)));
        }}
        className="w-full max-w-4xl aspect-video max-h-full border-0 rounded-lg bg-black"
      />
    </div>
  );
}

function ViewerImageSlide({
  media,
  alt,
  sourceUrl,
  scale,
  translate,
  onAspectRatio,
  onLoadTime,
}: {
  media: VaultMediaItem;
  alt: string;
  sourceUrl?: string;
  scale: number;
  translate: { x: number; y: number };
  onAspectRatio?: (ratio: number) => void;
  onLoadTime?: (ms: number) => void;
}) {
  // Direct-first loading: never force serverless proxy on initial image load
  const [src, setSrc] = useState<string>(() => media.url);
  const [usedProxy, setUsedProxy] = useState<boolean>(false);
  const [loaded, setLoaded] = useState<boolean>(() => isSafeRasterDataUrl(media.url));
  const [failed, setFailed] = useState<boolean>(false);
  const [errorReason, setErrorReason] = useState<'timeout' | 'error' | null>(null);
  const [retryTick, setRetryTick] = useState<number>(0);
  const loadStartRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : Date.now());
  const reportedRef = useRef<boolean>(false);
  const proxyEligible = isSocialCdnProxyEligible(media.url);
  const externalOpenUrl = sanitizeExternalUrl(sourceUrl || media.url) || '';

  useEffect(() => {
    let active = true;
    loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    reportedRef.current = false;
    setLoaded(isSafeRasterDataUrl(media.url));
    setFailed(false);
    setErrorReason(null);
    setUsedProxy(false);
    const bustSep = media.url.includes('?') ? '&' : '?';
    setSrc(
      isSafeRasterDataUrl(media.url)
        ? media.url
        : retryTick > 0
        ? `${media.url}${bustSep}_rt=${retryTick}`
        : media.url
    );
    if (media.url && !isSafeRasterDataUrl(media.url)) {
      void getCachedMediaObjectUrl(media.url).then((blobUrl) => {
        if (!active) return;
        if (blobUrl) {
          setSrc(blobUrl);
        } else {
          void cacheSingleVaultMediaUrl(media.url);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [media.url, retryTick]);

  useEffect(() => {
    if (loaded || failed) return;
    const timer = window.setTimeout(() => {
      setErrorReason('timeout');
      setFailed(true);
    }, MEDIA_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [loaded, failed, src, retryTick]);

  if (failed) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col items-center justify-center w-full h-full px-6 text-center gap-3.5"
      >
        <p className="text-sm font-semibold text-white">
          {errorReason === 'timeout'
            ? 'Gambar melebihi batas waktu 10 detik.'
            : 'Gambar tidak dapat dimuat langsung.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="min-h-[40px] px-4 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={14} />
            <span>Coba lagi</span>
          </button>
          {proxyEligible && !usedProxy && (
            <button
              type="button"
              onClick={() => {
                loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
                reportedRef.current = false;
                setFailed(false);
                setLoaded(false);
                setUsedProxy(true);
                setSrc(buildSocialProxyUrl(media.url));
              }}
              className="min-h-[40px] px-4 rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold cursor-pointer"
            >
              Coba via proxy
            </button>
          )}
          {externalOpenUrl && (
            <a
              href={externalOpenUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              referrerPolicy="no-referrer"
              className="min-h-[40px] px-4 rounded-full bg-[#1d9bf0] hover:bg-[#1a8cd8] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <ExternalLink size={14} />
              <span>Buka di tab baru</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex items-center justify-center w-full h-full overflow-hidden select-none">
      {!loaded && (
        <Loader2 className="absolute w-7 h-7 text-[#1d9bf0] animate-spin pointer-events-none" />
      )}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        draggable={false}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          const el = e.currentTarget;
          if (el.naturalWidth > 0 && el.naturalHeight > 0) {
            onAspectRatio?.(el.naturalWidth / el.naturalHeight);
          }
          setLoaded(true);
          if (!reportedRef.current) {
            reportedRef.current = true;
            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
            onLoadTime?.(Math.max(0, Math.round(now - loadStartRef.current)));
          }
        }}
        onError={() => {
          if (!usedProxy && proxyEligible) {
            loadStartRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
            setUsedProxy(true);
            setSrc(buildSocialProxyUrl(media.url));
          } else {
            setErrorReason('error');
            setFailed(true);
          }
        }}
        style={{
          transform: `translate3d(${translate.x}px, ${translate.y}px, 0) scale(${scale})`,
          transition: scale === 1 && translate.x === 0 && translate.y === 0 ? 'transform 180ms ease-out' : 'none',
        }}
        className={`w-full h-full max-h-full max-w-full object-contain touch-none will-change-transform transition-opacity duration-150 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}

/**
 * X-style fullscreen media viewer:
 * - Pure black #000 background
 * - Pinch-zoom & double-tap zoom for images
 * - Swipe left/right between carousel slides (disabled while zoomed)
 * - Swipe down to close with smooth shrink + fade animation
 * - Dots + "2/5" counter
 * - Top-left Tutup button (>= 48x48px, notch safe area)
 * - Bottom action bar (>= 48x48px evenly spaced): Buka sumber asli, Salin link, Unduh, Edit, Hapus
 */
export function VaultMediaViewer({
  item,
  initialSlideIndex = 0,
  allItems,
  onSelectItem,
  activeTab,
  trashCount = 0,
  onNavigateTab,
  onAddLink,
  onLogout,
  canModify,
  isMuted,
  copiedId,
  downloadingKey,
  downloadedKey,
  hasPrevItem = false,
  hasNextItem = false,
  onPrevItem,
  onNextItem,
  queueInfo,
  onToggleMute,
  onClose,
  onCopy,
  onDownload,
  onEdit,
  onRequestDelete,
  onOpenHistory,
  onSlideChange,
  onPlaybackFailed,
  decryptTimeMs = null,
  onMediaLoadTime,
}: VaultMediaViewerProps) {
  const mediaList = getVaultItemMedia(item);
  const total = Math.max(1, mediaList.length);
  const [slideIndex, setSlideIndex] = useState<number>(() =>
    Math.min(Math.max(0, initialSlideIndex), total - 1)
  );
  const [sidebarCategory, setSidebarCategory] = useState<string>('all');
  const [showMobileOthers, setShowMobileOthers] = useState<boolean>(false);
  const [currentMediaLoadMs, setCurrentMediaLoadMs] = useState<number | null>(null);
  const youtubeEmbedUrl = useMemo(
    () => getYoutubeEmbedUrl(item.sourceUrl) || getYoutubeEmbedUrl(mediaList[slideIndex]?.url),
    [item.sourceUrl, mediaList, slideIndex]
  );

  const initialMediaObj = mediaList[Math.min(Math.max(0, initialSlideIndex), total - 1)] || mediaList[0];
  const [activeAspectRatio, setActiveAspectRatio] = useState<number | null>(() => {
    if (
      initialMediaObj &&
      typeof initialMediaObj.width === 'number' &&
      typeof initialMediaObj.height === 'number' &&
      initialMediaObj.width > 0 &&
      initialMediaObj.height > 0
    ) {
      return initialMediaObj.width / initialMediaObj.height;
    }
    return null;
  });

  // Gesture state for image zoom & pan
  const [scale, setScale] = useState<number>(1);
  const [translate, setTranslate] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  // Gesture state for swipe-vertical feed navigation / close & swipe-horizontal carousel
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isLandscapeMode, setIsLandscapeMode] = useState<boolean>(false);
  const [landscapeControlsVisible, setLandscapeControlsVisible] = useState<boolean>(true);
  const [landscapeRevealTick, setLandscapeRevealTick] = useState<number>(0);
  const [captionExpanded, setCaptionExpanded] = useState<boolean>(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; startScale: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const axisRef = useRef<'x' | 'y' | null>(null);
  const wheelLockUntilRef = useRef<number>(0);

  const exitOrientationAndFullscreen = useCallback(() => {
    try {
      const ori = screen.orientation as ScreenOrientation & { unlock?: () => void };
      ori?.unlock?.();
    } catch {}
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // Reset slide, zoom, landscape mode, and caption expansion whenever item switches
  useEffect(() => {
    const nextIdx = Math.min(Math.max(0, initialSlideIndex), total - 1);
    setSlideIndex(nextIdx);
    const nextMedia = mediaList[nextIdx] || mediaList[0];
    const nextRatio =
      nextMedia &&
      typeof nextMedia.width === 'number' &&
      typeof nextMedia.height === 'number' &&
      nextMedia.width > 0 &&
      nextMedia.height > 0
        ? nextMedia.width / nextMedia.height
        : null;
    setActiveAspectRatio(nextRatio);
    setScale(1);
    setTranslate({ x: 0, y: 0 });
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setCaptionExpanded(false);
    if (!nextMedia || nextMedia.type !== 'video' || (nextRatio !== null && nextRatio < 1.0)) {
      setIsLandscapeMode(false);
    }
  }, [item.id, initialSlideIndex, total]);

  // Sync expand/landscape state with native browser fullscreen
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsExpanded(false);
        setIsLandscapeMode(false);
        try {
          const ori = screen.orientation as ScreenOrientation & { unlock?: () => void };
          ori?.unlock?.();
        } catch {}
      } else {
        setIsExpanded(true);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleExpand = useCallback(() => {
    const el = rootRef.current;
    if (document.fullscreenElement || isExpanded || isLandscapeMode) {
      exitOrientationAndFullscreen();
      setIsExpanded(false);
      setIsLandscapeMode(false);
      return;
    }
    setIsExpanded(true);
    if (el?.requestFullscreen) {
      el.requestFullscreen().catch(() => {
        // Fallback: keep CSS-expanded clean view even if fullscreen API is unavailable (e.g. iOS Safari)
      });
    }
  }, [isExpanded, isLandscapeMode, exitOrientationAndFullscreen]);

  const toggleLandscapeMode = useCallback(() => {
    const el = rootRef.current;
    if (isLandscapeMode) {
      setIsLandscapeMode(false);
      setIsExpanded(false);
      exitOrientationAndFullscreen();
      return;
    }
    setShowMobileOthers(false);
    setLandscapeControlsVisible(true);
    setLandscapeRevealTick((t) => t + 1);
    setIsExpanded(false);
    setIsLandscapeMode(true);
    if (el?.requestFullscreen) {
      el.requestFullscreen()
        .then(() => {
          try {
            const ori = screen.orientation as ScreenOrientation & {
              lock?: (orientation: string) => Promise<void>;
            };
            void ori?.lock?.('landscape')?.catch(() => {});
          } catch {}
        })
        .catch(() => {
          // Graceful fallback: full-viewport CSS landscape mode works in iframes & iOS Safari
        });
    }
  }, [isLandscapeMode, exitOrientationAndFullscreen]);

  const activeMedia = mediaList[slideIndex] || mediaList[0];
  const isImageSlide = activeMedia?.type === 'image';
  const safeSource = sanitizeExternalUrl(item.sourceUrl || '');
  const downloadKey = `${item.id}_${slideIndex}`;
  const isDownloading = downloadingKey === downloadKey;
  const isDownloaded = downloadedKey === downloadKey;
  const isCopied = copiedId === item.id;
  const displayAccount = formatViewerAccount(item);
  const displayCaption = (item.caption || item.title || item.note || '').trim();

  const resetZoom = useCallback(() => {
    setScale(1);
    setTranslate({ x: 0, y: 0 });
  }, []);

  const goToSlide = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(total - 1, next));
      setSlideIndex(clamped);
      resetZoom();
      onSlideChange?.(clamped);
    },
    [total, resetZoom, onSlideChange]
  );

  const otherItems = useMemo(
    () => (allItems || []).filter((it) => it.id !== item.id),
    [allItems, item.id]
  );
  const sidebarCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of otherItems) {
      const cat = String(it.category || '').trim();
      if (!cat) continue;
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [otherItems]);

  const filteredOtherItems = useMemo(() => {
    if (sidebarCategory === 'all') return otherItems;
    return otherItems.filter((it) => String(it.category || '').trim() === sidebarCategory);
  }, [otherItems, sidebarCategory]);

  // If the selected filter becomes empty when switching items, fall back to "all"
  useEffect(() => {
    if (
      sidebarCategory !== 'all' &&
      !sidebarCategories.some((c) => c.name === sidebarCategory)
    ) {
      setSidebarCategory('all');
    }
  }, [sidebarCategory, sidebarCategories]);

  const hasSidebar = Boolean(allItems && onSelectItem && otherItems.length > 0);
  const isPortrait = activeAspectRatio !== null ? activeAspectRatio < 0.98 : false;
  const isLandscapeVideo =
    activeMedia?.type === 'video' &&
    activeAspectRatio !== null &&
    activeAspectRatio >= 1.02;

  // Automatically exit landscape mode if switched media is no longer a landscape video
  useEffect(() => {
    if (isLandscapeMode && activeMedia?.type !== 'video') {
      setIsLandscapeMode(false);
      exitOrientationAndFullscreen();
    } else if (isLandscapeMode && activeAspectRatio !== null && activeAspectRatio < 1.0) {
      setIsLandscapeMode(false);
      exitOrientationAndFullscreen();
    }
  }, [isLandscapeMode, activeMedia?.type, activeAspectRatio, exitOrientationAndFullscreen]);

  // Prefetch sibling slides' images/posters for instant switching
  useEffect(() => {
    for (const m of mediaList) {
      if (m.type === 'image' && m.url && !isSafeRasterDataUrl(m.url)) {
        void cacheSingleVaultMediaUrl(m.url);
      }
      if (m.poster && !isSafeRasterDataUrl(m.poster)) {
        void cacheSingleVaultMediaUrl(m.poster);
      }
    }
  }, [item.id]);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showMobileOthers) {
          setShowMobileOthers(false);
        } else if (isLandscapeMode) {
          setIsLandscapeMode(false);
          exitOrientationAndFullscreen();
        } else if (isExpanded) {
          exitOrientationAndFullscreen();
          setIsExpanded(false);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowRight' && slideIndex < total - 1 && !isLandscapeMode) {
        goToSlide(slideIndex + 1);
      } else if (e.key === 'ArrowLeft' && slideIndex > 0 && !isLandscapeMode) {
        goToSlide(slideIndex - 1);
      } else if (e.key === 'ArrowDown' && hasNextItem && onNextItem && !isLandscapeMode) {
        e.preventDefault();
        onNextItem();
      } else if (e.key === 'ArrowUp' && hasPrevItem && onPrevItem && !isLandscapeMode) {
        e.preventDefault();
        onPrevItem();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    onClose,
    isExpanded,
    isLandscapeMode,
    exitOrientationAndFullscreen,
    showMobileOthers,
    slideIndex,
    total,
    goToSlide,
    hasNextItem,
    hasPrevItem,
    onNextItem,
    onPrevItem,
  ]);

  // Lock body scroll while viewer is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
      exitOrientationAndFullscreen();
    };
  }, [exitOrientationAndFullscreen]);

  const getTouchDistance = (t1: React.Touch, t2: React.Touch) => {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && isImageSlide) {
      pinchStartRef.current = {
        dist: getTouchDistance(e.touches[0], e.touches[1]),
        startScale: scale,
      };
      axisRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const now = Date.now();

      // Double-tap zoom on images
      if (isImageSlide && lastTapRef.current && now - lastTapRef.current.time < 280) {
        const dist = Math.hypot(t.clientX - lastTapRef.current.x, t.clientY - lastTapRef.current.y);
        if (dist < 40) {
          lastTapRef.current = null;
          if (scale > 1.05) {
            resetZoom();
          } else {
            const cx = window.innerWidth / 2;
            const cy = window.innerHeight / 2;
            setScale(2.2);
            setTranslate({
              x: (cx - t.clientX) * 0.65,
              y: (cy - t.clientY) * 0.65,
            });
          }
          return;
        }
      }
      lastTapRef.current = { time: now, x: t.clientX, y: t.clientY };

      if (scale > 1.05) {
        panStartRef.current = {
          x: t.clientX,
          y: t.clientY,
          origX: translate.x,
          origY: translate.y,
        };
      } else {
        touchStartRef.current = { x: t.clientX, y: t.clientY, time: now };
        axisRef.current = null;
        setIsDragging(true);
      }
    }
  };

  const handleTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current && isImageSlide) {
      const nextDist = getTouchDistance(e.touches[0], e.touches[1]);
      const ratio = nextDist / Math.max(1, pinchStartRef.current.dist);
      const nextScale = Math.max(1, Math.min(4, pinchStartRef.current.startScale * ratio));
      setScale(nextScale);
      if (nextScale <= 1.02) {
        setTranslate({ x: 0, y: 0 });
      }
      return;
    }

    if (e.touches.length === 1 && panStartRef.current && scale > 1.05) {
      const t = e.touches[0];
      const maxPan = 220 * (scale - 1);
      setTranslate({
        x: Math.max(-maxPan, Math.min(maxPan, panStartRef.current.origX + (t.clientX - panStartRef.current.x))),
        y: Math.max(-maxPan, Math.min(maxPan, panStartRef.current.origY + (t.clientY - panStartRef.current.y))),
      });
      return;
    }

    if (e.touches.length === 1 && touchStartRef.current && scale <= 1.05) {
      const t = e.touches[0];
      const dx = t.clientX - touchStartRef.current.x;
      const dy = t.clientY - touchStartRef.current.y;

      if (!axisRef.current && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        axisRef.current = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
      }

      if (axisRef.current === 'y') {
        if (dy < 0 && hasNextItem) {
          setDragOffset({ x: 0, y: dy * 0.65 });
        } else if (dy > 0 && hasPrevItem) {
          setDragOffset({ x: 0, y: dy * 0.65 });
        } else if (dy > 0) {
          setDragOffset({ x: 0, y: dy });
        } else {
          setDragOffset({ x: 0, y: dy * 0.18 });
        }
      } else if (axisRef.current === 'x' && total > 1) {
        setDragOffset({ x: dx * 0.65, y: 0 });
      }
    }
  };

  const handleTouchEnd = () => {
    pinchStartRef.current = null;
    panStartRef.current = null;

    if (touchStartRef.current) {
      const elapsed = Math.max(1, Date.now() - touchStartRef.current.time);
      const { x, y } = dragOffset;
      const velocityY = Math.abs(y) / elapsed;

      if (axisRef.current === 'y') {
        if (y < 0 && hasNextItem && onNextItem && (y < -65 || (y < -35 && velocityY > 0.38))) {
          touchStartRef.current = null;
          axisRef.current = null;
          setIsDragging(false);
          setDragOffset({ x: 0, y: 0 });
          onNextItem();
          return;
        }
        if (y > 0 && hasPrevItem && onPrevItem && (y > 65 || (y > 35 && velocityY > 0.38))) {
          touchStartRef.current = null;
          axisRef.current = null;
          setIsDragging(false);
          setDragOffset({ x: 0, y: 0 });
          onPrevItem();
          return;
        }
        if (!hasPrevItem && y > 0 && (y > 110 || (y > 55 && velocityY > 0.45))) {
          onClose();
          return;
        }
      }
      if (axisRef.current === 'x' && total > 1) {
        if (x < -55 && slideIndex < total - 1) goToSlide(slideIndex + 1);
        else if (x > 55 && slideIndex > 0) goToSlide(slideIndex - 1);
      }
    }

    touchStartRef.current = null;
    axisRef.current = null;
    setIsDragging(false);
    setDragOffset({ x: 0, y: 0 });
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (scale > 1.05) return;
    if (!hasNextItem && !hasPrevItem) return;
    const now = Date.now();
    if (now < wheelLockUntilRef.current) return;
    if (Math.abs(e.deltaY) < 28 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

    if (e.deltaY > 0 && hasNextItem && onNextItem) {
      wheelLockUntilRef.current = now + 460;
      onNextItem();
    } else if (e.deltaY < 0 && hasPrevItem && onPrevItem) {
      wheelLockUntilRef.current = now + 460;
      onPrevItem();
    }
  };

  const dismissProgress = !hasPrevItem && dragOffset.y > 0 ? Math.min(1, dragOffset.y / 300) : 0;
  const viewerScale = 1 - dismissProgress * 0.16;
  const backdropOpacity = 1 - dismissProgress * 0.72;

  const isCleanFullView = isExpanded || isLandscapeMode;
  const portraitColumnClass =
    activeAspectRatio !== null && activeAspectRatio < 0.62
      ? 'lg:flex-none lg:w-[31%] xl:w-[27%] lg:border-r lg:border-white/[0.08]'
      : activeAspectRatio !== null && activeAspectRatio < 0.85
      ? 'lg:flex-none lg:w-[36%] xl:w-[32%] lg:border-r lg:border-white/[0.08]'
      : 'lg:flex-none lg:w-[40%] xl:w-[36%] lg:border-r lg:border-white/[0.08]';

  const triggerLandscapeReveal = () => {
    if (!isLandscapeMode) return;
    setLandscapeControlsVisible(true);
    setLandscapeRevealTick((t) => t + 1);
  };

  return (
    <motion.div
      ref={rootRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      onMouseMove={triggerLandscapeReveal}
      onPointerMove={triggerLandscapeReveal}
      onTouchStart={triggerLandscapeReveal}
      onClick={triggerLandscapeReveal}
      className="fixed inset-0 z-[200010] flex flex-col lg:flex-row bg-black text-white select-none"
      style={{ backgroundColor: `rgba(0, 0, 0, ${backdropOpacity})` }}
      role="dialog"
      aria-modal="true"
      aria-label={displayCaption || displayAccount || 'Penampil media'}
    >
      {/* Left Column: Opened Media hugs its true aspect ratio to eliminate empty black bars */}
      <div
        className={`relative flex flex-col justify-between min-h-0 min-w-0 flex-1 ${
          hasSidebar && !isCleanFullView
            ? isPortrait
              ? portraitColumnClass
              : 'lg:flex-1 lg:border-r lg:border-white/[0.08]'
            : 'w-full h-full'
        }`}
      >
        {/* Floating Top Safe-Area Bar (auto-hides with 1s timer in Landscape Mode) */}
        <div
          className={`absolute inset-x-0 top-0 z-40 flex items-center justify-between px-2.5 sm:px-3 pt-[max(0.45rem,env(safe-area-inset-top))] pb-1 pointer-events-none transition-opacity duration-200 ${
            isLandscapeMode && !landscapeControlsVisible ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isLandscapeMode) {
                toggleLandscapeMode();
              } else if (isExpanded) {
                toggleExpand();
              } else {
                onClose();
              }
            }}
            aria-label={
              isLandscapeMode
                ? 'Keluar mode landscape'
                : isExpanded
                ? 'Keluar layar penuh'
                : 'Tutup'
            }
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-xl border border-white/[0.16] active:scale-95 flex items-center justify-center text-white/95 hover:text-white transition-all duration-150 cursor-pointer ${
              isLandscapeMode && !landscapeControlsVisible
                ? 'pointer-events-none'
                : 'pointer-events-auto'
            }`}
          >
            {isCleanFullView ? (
              <Minimize2 size={17} strokeWidth={1.9} />
            ) : (
              <X size={19} strokeWidth={1.9} />
            )}
          </button>

          {!isCleanFullView && (
            <div className="flex items-center gap-1.5 min-w-0">
              {total > 1 && (
                <div className="rounded-full bg-black/45 backdrop-blur-xl border border-white/[0.14] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-white/95">
                  {slideIndex + 1}/{total}
                </div>
              )}
              {queueInfo && queueInfo.total > 1 && (
                <div className="rounded-full bg-black/38 backdrop-blur-xl border border-white/[0.1] px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-white/80">
                  {queueInfo.mediaType === 'video' ? 'Video' : 'Foto'} {queueInfo.index + 1}/{queueInfo.total}
                </div>
              )}
              {(decryptTimeMs !== null || currentMediaLoadMs !== null) && (
                <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-black/45 backdrop-blur-xl border border-white/[0.12] px-2.5 py-0.5 text-[10px] font-mono tabular-nums text-white/75">
                  {decryptTimeMs !== null && <span>Dekripsi {decryptTimeMs} ms</span>}
                  {decryptTimeMs !== null && currentMediaLoadMs !== null && <span aria-hidden="true">·</span>}
                  {currentMediaLoadMs !== null && <span>Muat {currentMediaLoadMs} ms</span>}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5 pointer-events-auto">
            {hasSidebar && !isCleanFullView && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMobileOthers(true);
                }}
                aria-label="Lihat konten lainnya"
                className="lg:hidden h-9 px-2.5 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-xl border border-white/[0.14] text-[10.5px] font-medium text-white inline-flex items-center gap-1 active:scale-95 transition-all duration-150 cursor-pointer"
              >
                <LayoutGrid size={13} />
                <span>Lainnya ({otherItems.length})</span>
              </button>
            )}
            {isLandscapeVideo && !isCleanFullView && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleLandscapeMode();
                }}
                aria-label="Mode landscape penuh"
                title="Mode landscape penuh"
                className="h-9 sm:h-10 px-2.5 rounded-full bg-black/45 hover:bg-[#1d9bf0]/80 backdrop-blur-xl border border-white/[0.16] active:scale-95 inline-flex items-center gap-1 text-[11px] font-semibold text-white transition-all duration-150 cursor-pointer"
              >
                <RectangleHorizontal size={16} strokeWidth={1.9} />
                <span className="hidden sm:inline">Landscape</span>
              </button>
            )}
            {isImageSlide && !isCleanFullView ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand();
                }}
                aria-label="Perlebar layar"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-xl border border-white/[0.14] active:scale-95 flex items-center justify-center text-white/90 hover:text-white transition-all duration-150 cursor-pointer"
              >
                <Maximize2 size={16} strokeWidth={1.9} />
              </button>
            ) : !isLandscapeVideo && !isCleanFullView ? (
              <div className="w-9 h-9 shrink-0 hidden lg:block" aria-hidden="true" />
            ) : null}
          </div>
        </div>

        {/* Main Gesture Media Stage — full edge-to-edge ratio */}
        <div
          className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden p-0"
          onTouchStart={isLandscapeMode ? undefined : handleTouchStart}
          onTouchMove={isLandscapeMode ? undefined : handleTouchMove}
          onTouchEnd={isLandscapeMode ? undefined : handleTouchEnd}
          onTouchCancel={isLandscapeMode ? undefined : handleTouchEnd}
          onWheel={isLandscapeMode ? undefined : handleWheel}
        >
          <motion.div
            key={item.id}
            initial={{ opacity: 0.4, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="w-full h-full flex items-center justify-center"
          >
            <div
              className="w-full h-full flex items-center justify-center will-change-transform"
              style={{
                transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(${viewerScale})`,
                transition: isDragging ? 'none' : 'transform 160ms ease-out',
              }}
            >
              {youtubeEmbedUrl && (!activeMedia || activeMedia.type !== 'video' || isLocalVideoRefUrl(activeMedia.url) === false && !/\.(mp4|webm|mov|m4v|m3u8)(\?|$)/i.test(activeMedia.url)) ? (
                <ViewerYoutubeSlide
                  key={`${item.id}-yt-${slideIndex}`}
                  embedUrl={youtubeEmbedUrl}
                  sourceUrl={safeSource || item.sourceUrl}
                  alt={displayCaption || displayAccount || 'YouTube Video'}
                  onLoadTime={(ms) => {
                    setCurrentMediaLoadMs(ms);
                    onMediaLoadTime?.(ms, 'embed');
                  }}
                />
              ) : activeMedia && activeMedia.type === 'video' ? (
                <ViewerVideoSlide
                  key={`${item.id}-${slideIndex}`}
                  media={activeMedia}
                  sourceUrl={safeSource || item.sourceUrl}
                  alt={displayCaption || displayAccount || 'Video'}
                  isActive
                  isMuted={isMuted}
                  isExpanded={isExpanded}
                  isLandscapeMode={isLandscapeMode}
                  isLandscapeVideo={isLandscapeVideo}
                  revealSignal={landscapeRevealTick}
                  onToggleMute={onToggleMute}
                  onToggleExpand={toggleExpand}
                  onToggleLandscapeMode={toggleLandscapeMode}
                  onControlsVisibilityChange={setLandscapeControlsVisible}
                  onPlaybackFailed={(u) => onPlaybackFailed?.(item.id, u)}
                  onAspectRatio={(r) => setActiveAspectRatio(r)}
                  onLoadTime={(ms) => {
                    setCurrentMediaLoadMs(ms);
                    onMediaLoadTime?.(ms, 'video');
                  }}
                />
              ) : activeMedia ? (
                <ViewerImageSlide
                  key={`${item.id}-${slideIndex}`}
                  media={activeMedia}
                  sourceUrl={safeSource || item.sourceUrl}
                  alt={displayCaption || displayAccount || 'Gambar'}
                  scale={scale}
                  translate={translate}
                  onAspectRatio={(r) => setActiveAspectRatio(r)}
                  onLoadTime={(ms) => {
                    setCurrentMediaLoadMs(ms);
                    onMediaLoadTime?.(ms, 'image');
                  }}
                />
              ) : null}
            </div>
          </motion.div>

          {/* Desktop Carousel Arrows */}
          {!isCleanFullView && total > 1 && slideIndex > 0 && (
            <button
              type="button"
              onClick={() => goToSlide(slideIndex - 1)}
              aria-label="Sebelumnya"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 text-white items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronLeft size={20} />
            </button>
          )}
          {!isCleanFullView && total > 1 && slideIndex < total - 1 && (
            <button
              type="button"
              onClick={() => goToSlide(slideIndex + 1)}
              aria-label="Berikutnya"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 text-white items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronRight size={20} />
            </button>
          )}

          {/* Desktop Vertical Queue Arrows (matching media type only) */}
          {!isCleanFullView && (hasPrevItem || hasNextItem) && (
            <div className="hidden sm:flex flex-col gap-1.5 absolute right-2.5 bottom-20 z-20">
              <button
                type="button"
                disabled={!hasPrevItem}
                onClick={() => onPrevItem?.()}
                aria-label="Konten sebelumnya"
                className="w-9 h-9 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer transition-colors disabled:cursor-default"
              >
                <ChevronUp size={18} />
              </button>
              <button
                type="button"
                disabled={!hasNextItem}
                onClick={() => onNextItem?.()}
                aria-label="Konten berikutnya"
                className="w-9 h-9 rounded-full bg-black/55 border border-white/15 hover:bg-white/15 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer transition-colors disabled:cursor-default"
              >
                <ChevronDown size={18} />
              </button>
            </div>
          )}
        </div>

        {/* Carousel Dots (hidden when enlarged/landscape mode) */}
        {!isCleanFullView && total > 1 && (
          <div className="relative z-20 flex items-center justify-center gap-1.5 py-1 bg-black/40">
            {mediaList.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goToSlide(i)}
                aria-label={`Slide ${i + 1}`}
                className={`h-1 rounded-full transition-all duration-150 cursor-pointer ${
                  i === slideIndex ? 'w-4 bg-[#1d9bf0]' : 'w-1 bg-white/35'
                }`}
              />
            ))}
          </div>
        )}

        {/* Slimmer, Thinner Frosted-Glass Caption Strip */}
        {!isCleanFullView && (displayAccount || displayCaption || item.category) && (
          <div
            className="relative z-20 px-3 py-1 bg-black/28 backdrop-blur-lg border-t border-white/[0.06] cursor-pointer"
            onClick={() => {
              if (displayCaption.length > 60) setCaptionExpanded((v) => !v);
            }}
          >
            <div className="max-w-[760px] mx-auto flex flex-col gap-0">
              <div className="flex items-center gap-1.5 min-w-0 text-[11px] leading-tight">
                {displayAccount && (
                  <p className="font-semibold text-white/95 truncate shrink-0 max-w-[45%]">
                    {displayAccount}
                  </p>
                )}
                {displayAccount && item.category && (
                  <span className="text-white/30 shrink-0" aria-hidden="true">·</span>
                )}
                {item.category && (
                  <span className="shrink-0 max-w-[130px] truncate text-[10px] font-medium text-white/60">
                    {item.category}
                  </span>
                )}
                {!captionExpanded && displayCaption && (
                  <>
                    {(displayAccount || item.category) && (
                      <span className="text-white/25 shrink-0" aria-hidden="true">—</span>
                    )}
                    <p className="text-[11px] text-white/75 truncate min-w-0 flex-1">
                      {displayCaption}
                    </p>
                  </>
                )}
              </div>
              {captionExpanded && displayCaption && (
                <p className="text-[11px] leading-snug text-white/80 max-h-24 overflow-y-auto whitespace-pre-line pt-1">
                  {displayCaption}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Compact Floating Frosted-Glass Action Dock */}
        {!isCleanFullView && (
          <div className="relative z-20 px-2.5 pt-1 pb-[max(0.45rem,env(safe-area-inset-bottom))] bg-black/45">
            <div className="max-w-[420px] mx-auto flex items-center justify-around gap-0.5 px-1.5 py-0.5 rounded-xl bg-white/[0.06] backdrop-blur-2xl border border-white/[0.11]">
              {safeSource ? (
                <a
                  href={safeSource}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  referrerPolicy="no-referrer"
                  aria-label="Buka sumber asli"
                  title="Buka sumber asli"
                  className="group flex-1 h-9 rounded-lg hover:bg-white/[0.12] active:scale-[0.94] flex flex-col items-center justify-center gap-0.5 text-white/80 hover:text-white transition-all duration-150"
                >
                  <ExternalLink size={15} strokeWidth={1.75} />
                  <span className="text-[9px] font-medium leading-none text-white/60 group-hover:text-white/95 hidden sm:block">
                    Sumber
                  </span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-label="Sumber tidak tersedia"
                  className="flex-1 h-9 rounded-lg flex flex-col items-center justify-center gap-0.5 text-white/25"
                >
                  <ExternalLink size={15} strokeWidth={1.75} />
                  <span className="text-[9px] font-medium leading-none hidden sm:block">Sumber</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onCopy(item.id, safeSource || activeMedia?.url || '')}
                aria-label="Salin link"
                title="Salin link"
                className="group flex-1 h-9 rounded-lg hover:bg-white/[0.12] active:scale-[0.94] flex flex-col items-center justify-center gap-0.5 text-white/80 hover:text-white transition-all duration-150 cursor-pointer"
              >
                {isCopied ? (
                  <Check size={15} strokeWidth={2.2} className="text-[#38bdf8]" />
                ) : (
                  <Copy size={15} strokeWidth={1.75} />
                )}
                <span className={`text-[9px] font-medium leading-none hidden sm:block ${isCopied ? 'text-[#38bdf8]' : 'text-white/60 group-hover:text-white/95'}`}>
                  {isCopied ? 'Disalin' : 'Salin'}
                </span>
              </button>

              <button
                type="button"
                disabled={isDownloading || !activeMedia}
                onClick={() => {
                  if (!activeMedia) return;
                  onDownload(activeMedia, displayCaption || displayAccount || 'media', slideIndex, downloadKey);
                }}
                aria-label="Unduh"
                title="Unduh media"
                className="group flex-1 h-9 rounded-lg hover:bg-white/[0.12] active:scale-[0.94] disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-white/80 hover:text-white transition-all duration-150 cursor-pointer"
              >
                {isDownloading ? (
                  <Loader2 size={15} className="animate-spin text-[#38bdf8]" />
                ) : isDownloaded ? (
                  <Check size={15} strokeWidth={2.2} className="text-emerald-400" />
                ) : (
                  <Download size={15} strokeWidth={1.75} />
                )}
                <span className={`text-[9px] font-medium leading-none hidden sm:block ${isDownloaded ? 'text-emerald-400' : 'text-white/60 group-hover:text-white/95'}`}>
                  {isDownloaded ? 'Selesai' : 'Unduh'}
                </span>
              </button>

              {(onOpenHistory || canModify) && (
                <span className="h-5 w-px bg-white/[0.12] shrink-0 mx-0.5" aria-hidden="true" />
              )}

              {onOpenHistory && (
                <button
                  type="button"
                  onClick={() => onOpenHistory(item)}
                  aria-label="Riwayat"
                  title="Riwayat versi"
                  className="group flex-1 h-9 rounded-lg hover:bg-white/[0.12] active:scale-[0.94] flex flex-col items-center justify-center gap-0.5 text-white/80 hover:text-white transition-all duration-150 cursor-pointer"
                >
                  <History size={14.5} strokeWidth={1.75} />
                  <span className="text-[9px] font-medium leading-none text-white/60 group-hover:text-white/95 hidden sm:block">
                    Riwayat
                  </span>
                </button>
              )}

              {canModify && (
                <>
                  <button
                    type="button"
                    onClick={() => onEdit(item)}
                    aria-label="Edit"
                    title="Edit media"
                    className="group flex-1 h-9 rounded-lg hover:bg-white/[0.12] active:scale-[0.94] flex flex-col items-center justify-center gap-0.5 text-white/80 hover:text-white transition-all duration-150 cursor-pointer"
                  >
                    <Pencil size={14.5} strokeWidth={1.75} />
                    <span className="text-[9px] font-medium leading-none text-white/60 group-hover:text-white/95 hidden sm:block">
                      Edit
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRequestDelete(item)}
                    aria-label="Hapus"
                    title="Hapus media"
                    className="group flex-1 h-9 rounded-lg hover:bg-rose-500/20 active:scale-[0.94] flex flex-col items-center justify-center gap-0.5 text-rose-300/90 hover:text-rose-200 transition-all duration-150 cursor-pointer"
                  >
                    <Trash2 size={14.5} strokeWidth={1.75} />
                    <span className="text-[9px] font-medium leading-none text-rose-300/75 group-hover:text-rose-200 hidden sm:block">
                      Hapus
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right Sidebar (Desktop): Top nav beside 'Konten Lainnya' + compact masonry grid */}
      {hasSidebar && !isCleanFullView && (
        <aside
          aria-label="Konten lainnya"
          className={`hidden lg:flex flex-col min-h-0 min-w-0 bg-zinc-950 ${
            isPortrait ? 'flex-1' : 'w-[320px] xl:w-[370px] shrink-0'
          }`}
        >
          <div className="shrink-0 px-3.5 pt-2.5 pb-2.5 border-b border-white/[0.08] space-y-2">
            {/* Row 1: "Konten Lainnya" on left, navigation bar slightly toward center */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="shrink-0 min-w-0">
                <h2 className="text-[13px] font-bold text-white leading-tight">Konten Lainnya</h2>
                <p className="text-[10.5px] text-zinc-500 tabular-nums leading-tight">
                  {filteredOtherItems.length}/{otherItems.length} item · rasio asli
                </p>
              </div>

              {(onNavigateTab || onAddLink || onLogout) && (
                <nav
                  aria-label="Navigasi Secret Lock"
                  className="flex-1 flex items-center justify-center flex-wrap gap-1 min-w-0 px-1.5 py-1 rounded-2xl bg-white/[0.05] backdrop-blur-xl border border-white/[0.10]"
                >
                  {onNavigateTab &&
                    (
                      [
                        { id: 'home' as const, label: 'Beranda', Icon: Home },
                        { id: 'search' as const, label: 'Cari', Icon: Search },
                        { id: 'history' as const, label: 'History', Icon: History },
                        { id: 'trash' as const, label: 'Sampah', Icon: Trash2 },
                        { id: 'settings' as const, label: 'Pengaturan', Icon: Settings },
                      ] as const
                    ).map(({ id, label, Icon }) => {
                      const active = activeTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onNavigateTab(id)}
                          title={label}
                          aria-label={label}
                          className={`h-8 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-[11px] font-medium transition-all duration-150 cursor-pointer active:scale-95 whitespace-nowrap ${
                            active
                              ? 'bg-white text-zinc-950 shadow-sm'
                              : 'text-white/75 hover:text-white hover:bg-white/[0.10]'
                          }`}
                        >
                          <Icon size={13} strokeWidth={1.85} />
                          <span className="hidden xl:inline">{label}</span>
                          {id === 'trash' && trashCount > 0 && (
                            <span className="text-[9.5px] font-semibold px-1 rounded-md bg-rose-500/20 text-rose-300 tabular-nums">
                              {trashCount}
                            </span>
                          )}
                        </button>
                      );
                    })}

                  {onAddLink && canModify && (
                    <button
                      type="button"
                      onClick={onAddLink}
                      title="Tambahkan Link"
                      aria-label="Tambahkan Link"
                      className="h-8 px-2.5 rounded-xl bg-[#1d9bf0]/90 hover:bg-[#1d9bf0] text-white inline-flex items-center gap-1 text-[11px] font-semibold transition-all duration-150 active:scale-95 cursor-pointer whitespace-nowrap"
                    >
                      <Plus size={13} strokeWidth={2.3} />
                      <span className="hidden xl:inline">Tambah Link</span>
                    </button>
                  )}

                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      title="Keluar"
                      aria-label="Keluar"
                      className="h-8 px-2.5 rounded-xl hover:bg-rose-500/18 text-white/70 hover:text-rose-200 inline-flex items-center gap-1 text-[11px] font-medium transition-all duration-150 active:scale-95 cursor-pointer whitespace-nowrap"
                    >
                      <LogOut size={13} strokeWidth={1.85} />
                      <span className="hidden xl:inline">Keluar</span>
                    </button>
                  )}
                </nav>
              )}
            </div>

            {sidebarCategories.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => setSidebarCategory('all')}
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer ${
                    sidebarCategory === 'all'
                      ? 'bg-white text-zinc-950 border-transparent'
                      : 'bg-white/[0.04] text-zinc-300 border-white/[0.12] hover:border-white/[0.28]'
                  }`}
                >
                  Semua ({otherItems.length})
                </button>
                {sidebarCategories.map((cat) => {
                  const active = sidebarCategory === cat.name;
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => setSidebarCategory(active ? 'all' : cat.name)}
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1d9bf0] text-white border-transparent'
                          : 'bg-white/[0.04] text-zinc-300 border-white/[0.12] hover:border-white/[0.28]'
                      }`}
                    >
                      {cat.name} ({cat.count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3">
            {filteredOtherItems.length === 0 ? (
              <p className="py-12 text-center text-xs text-zinc-500">
                Tidak ada konten lain di kategori ini.
              </p>
            ) : (
              <div
                className={
                  isPortrait
                    ? 'columns-2 sm:columns-3 lg:columns-3 xl:columns-4 gap-2.5'
                    : 'columns-2 xl:columns-3 gap-2.5'
                }
              >
                {filteredOtherItems.map((other) => (
                  <VaultFeedCard
                    key={other.id}
                    item={other}
                    preserveOriginalRatio
                    compact
                    size="xs"
                    onOpen={(target, sIdx) => onSelectItem?.(target, sIdx)}
                    onCategoryClick={(cat) =>
                      setSidebarCategory((prev) => (prev === cat ? 'all' : cat))
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Mobile Drawer: All other contents in original aspect ratio + quick nav */}
      {hasSidebar && !isCleanFullView && showMobileOthers && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/55 backdrop-blur-sm flex flex-col justify-end"
          onClick={() => setShowMobileOthers(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85dvh] bg-zinc-950/82 backdrop-blur-2xl border-t border-white/[0.14] rounded-t-2xl flex flex-col overflow-hidden"
          >
            <div className="shrink-0 px-3.5 py-2.5 border-b border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[13.5px] font-bold text-white leading-tight">Konten Lainnya</h2>
                  <p className="text-[10.5px] text-zinc-500 tabular-nums">
                    {filteredOtherItems.length} item · rasio asli
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMobileOthers(false)}
                  aria-label="Tutup daftar lainnya"
                  className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 flex items-center justify-center cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {(onNavigateTab || onAddLink || onLogout) && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {onNavigateTab &&
                    (
                      [
                        { id: 'home' as const, label: 'Beranda', Icon: Home },
                        { id: 'search' as const, label: 'Cari', Icon: Search },
                        { id: 'history' as const, label: 'History', Icon: History },
                        { id: 'trash' as const, label: 'Sampah', Icon: Trash2 },
                        { id: 'settings' as const, label: 'Pengaturan', Icon: Settings },
                      ] as const
                    ).map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setShowMobileOthers(false);
                          onNavigateTab(id);
                        }}
                        className={`shrink-0 h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium border cursor-pointer ${
                          activeTab === id
                            ? 'bg-white text-zinc-950 border-transparent'
                            : 'bg-white/[0.05] text-zinc-200 border-white/[0.12]'
                        }`}
                      >
                        <Icon size={12.5} />
                        <span>{label}</span>
                      </button>
                    ))}
                  {onAddLink && canModify && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileOthers(false);
                        onAddLink();
                      }}
                      className="shrink-0 h-8 px-2.5 rounded-lg bg-[#1d9bf0] text-white inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <Plus size={12.5} />
                      <span>Tambah</span>
                    </button>
                  )}
                  {onLogout && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileOthers(false);
                        onLogout();
                      }}
                      className="shrink-0 h-8 px-2.5 rounded-lg border border-white/[0.14] text-rose-300 inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                    >
                      <LogOut size={12.5} />
                      <span>Keluar</span>
                    </button>
                  )}
                </div>
              )}

              {sidebarCategories.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    onClick={() => setSidebarCategory('all')}
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer ${
                      sidebarCategory === 'all'
                        ? 'bg-white text-zinc-950 border-transparent'
                        : 'bg-white/[0.04] text-zinc-300 border-white/[0.12]'
                    }`}
                  >
                    Semua ({otherItems.length})
                  </button>
                  {sidebarCategories.map((cat) => {
                    const active = sidebarCategory === cat.name;
                    return (
                      <button
                        key={cat.name}
                        type="button"
                        onClick={() => setSidebarCategory(active ? 'all' : cat.name)}
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1d9bf0] text-white border-transparent'
                            : 'bg-white/[0.04] text-zinc-300 border-white/[0.12]'
                        }`}
                      >
                        {cat.name} ({cat.count})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="columns-2 sm:columns-3 gap-2.5">
                {filteredOtherItems.map((other) => (
                  <VaultFeedCard
                    key={other.id}
                    item={other}
                    preserveOriginalRatio
                    compact
                    size="xs"
                    onOpen={(target, sIdx) => {
                      setShowMobileOthers(false);
                      onSelectItem?.(target, sIdx);
                    }}
                    onCategoryClick={(cat) =>
                      setSidebarCategory((prev) => (prev === cat ? 'all' : cat))
                    }
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
