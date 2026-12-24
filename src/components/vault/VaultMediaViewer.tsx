import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { motion } from 'motion/react';
import Hls from 'hls.js';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Maximize2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  buildSocialHlsProxyUrl,
  buildSocialProxyUrl,
  buildSocialVideoProxyUrl,
  getCachedMediaObjectUrl,
  getLocalVideoObjectUrl,
  getVaultItemMedia,
  isHlsVideoUrl,
  isLocalVideoRefUrl,
  isSafeRasterDataUrl,
  isSocialCdnNeedingProxy,
  isSocialCdnProxyEligible,
  sanitizeExternalUrl,
  type SecretVaultItem,
  type VaultMediaItem,
} from '../../lib/secretVault';

interface VaultMediaViewerProps {
  item: SecretVaultItem;
  initialSlideIndex?: number;
  canModify: boolean;
  isMuted: boolean;
  copiedId: string | null;
  downloadingKey: string | null;
  downloadedKey: string | null;
  onToggleMute: () => void;
  onClose: () => void;
  onCopy: (id: string, url: string) => void;
  onDownload: (media: VaultMediaItem, label: string, slideIndex: number, btnKey: string) => void;
  onEdit: (item: SecretVaultItem) => void;
  onRequestDelete: (item: SecretVaultItem) => void;
  onSlideChange?: (idx: number) => void;
  onPlaybackFailed?: (itemId: string, mediaUrl: string) => void;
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
  isActive,
  isMuted,
  onToggleMute,
  onPlaybackFailed,
}: {
  media: VaultMediaItem;
  alt: string;
  isActive: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  onPlaybackFailed?: (mediaUrl: string) => void;
}) {
  const isLocal = isLocalVideoRefUrl(media.url);
  const isHls = !isLocal && (media.format === 'hls' || isHlsVideoUrl(media.url));

  const [src, setSrc] = useState<string>(() => {
    if (isLocal || isHls) return '';
    if (isSocialCdnNeedingProxy(media.url)) return buildSocialVideoProxyUrl(media.url);
    return media.url;
  });
  const [posterSrc, setPosterSrc] = useState<string | undefined>(() => {
    if (!media.poster) return undefined;
    if (isSafeRasterDataUrl(media.poster)) return media.poster;
    if (isSocialCdnNeedingProxy(media.poster)) return buildSocialProxyUrl(media.poster);
    return media.poster;
  });
  const [useHlsProxy, setUseHlsProxy] = useState<boolean>(isSocialCdnNeedingProxy(media.url));
  const [usedVideoProxy, setUsedVideoProxy] = useState<boolean>(isSocialCdnNeedingProxy(media.url));
  const [ready, setReady] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [bufferedEnd, setBufferedEnd] = useState<number>(0);
  const [isSeeking, setIsSeeking] = useState<boolean>(false);
  const [centerFlash, setCenterFlash] = useState<'play' | 'pause' | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const isSeekingRef = useRef<boolean>(false);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const triggerCenterFlash = useCallback((state: 'play' | 'pause') => {
    setCenterFlash(state);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setCenterFlash(null), 550);
  }, []);

  useEffect(() => {
    let active = true;
    setReady(false);
    setFailed(false);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setUseHlsProxy(isSocialCdnNeedingProxy(media.url));
    setUsedVideoProxy(isSocialCdnNeedingProxy(media.url));

    if (isLocal) {
      setSrc('');
      void getLocalVideoObjectUrl(media.url).then((objectUrl) => {
        if (!active) return;
        if (objectUrl) setSrc(objectUrl);
        else setFailed(true);
      });
    } else if (!isHls) {
      setSrc(
        isSocialCdnNeedingProxy(media.url) ? buildSocialVideoProxyUrl(media.url) : media.url
      );
    }

    if (media.poster && !isSafeRasterDataUrl(media.poster)) {
      void getCachedMediaObjectUrl(media.poster).then((blobUrl) => {
        if (!active || !blobUrl) return;
        setPosterSrc(blobUrl);
      });
    }

    return () => {
      active = false;
    };
  }, [media.url, media.poster, isLocal, isHls]);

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
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (!data.fatal) return;
        hls.destroy();
        if (!useHlsProxy) {
          setUseHlsProxy(true);
          return;
        }
        setFailed(true);
        onPlaybackFailed?.(media.url);
      });
      return () => {
        hls.destroy();
      };
    } else if (vid.canPlayType('application/vnd.apple.mpegurl')) {
      vid.src = hlsUrl;
    } else {
      setFailed(true);
      onPlaybackFailed?.(media.url);
    }
  }, [isHls, media.url, useHlsProxy, failed, onPlaybackFailed]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isActive && !failed) {
      vid.play().catch(() => {
        vid.muted = true;
        vid.play().catch(() => {});
      });
    } else {
      vid.pause();
    }
  }, [isActive, failed, src, useHlsProxy]);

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

  const handleTogglePlayPause = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || failed) return;
    if (vid.paused || vid.ended) {
      vid.play().catch(() => {});
      triggerCenterFlash('play');
    } else {
      vid.pause();
      triggerCenterFlash('pause');
    }
  }, [failed, triggerCenterFlash]);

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
  }, [duration]);

  const handleScrubStart = () => {
    isSeekingRef.current = true;
    setIsSeeking(true);
  };

  const handleScrubChange = (nextVal: number) => {
    setCurrentTime(nextVal);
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
  };

  const handleFullscreen = () => {
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const container = stageRef.current;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (container?.requestFullscreen) {
      container.requestFullscreen().catch(() => {
        if (vid?.webkitEnterFullscreen) {
          try { vid.webkitEnterFullscreen(); } catch {}
        }
      });
    } else if (vid?.webkitEnterFullscreen) {
      try { vid.webkitEnterFullscreen(); } catch {}
    }
  };

  const handleVideoError = () => {
    if (isHls && !useHlsProxy) {
      setUseHlsProxy(true);
      return;
    }
    if (!isLocal && !isHls && !usedVideoProxy) {
      setUsedVideoProxy(true);
      setSrc(buildSocialVideoProxyUrl(media.url));
      return;
    }
    setFailed(true);
    onPlaybackFailed?.(media.url);
  };

  const stopGesturePropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, Math.max(0, (bufferedEnd / duration) * 100)) : 0;

  if (failed) {
    return (
      <div className="flex flex-col items-center justify-center w-full h-full px-6 text-center gap-3">
        {posterSrc && (
          <img
            src={posterSrc}
            alt={alt}
            referrerPolicy="no-referrer"
            className="max-h-[60vh] max-w-full rounded-2xl object-contain opacity-80"
          />
        )}
        <p className="text-sm text-zinc-400">Video tidak dapat diputar langsung di sini.</p>
      </div>
    );
  }

  return (
    <div ref={stageRef} className="flex flex-col items-center justify-center w-full h-full bg-black/0">
      {/* Video Display Surface */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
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
            <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-sm border border-white/15 flex items-center justify-center text-white animate-ping [animation-iteration-count:1] [animation-duration:450ms]">
              {centerFlash === 'play' ? <Play size={26} fill="currentColor" className="ml-0.5" /> : <Pause size={26} fill="currentColor" />}
            </div>
          </div>
        )}

        <video
          ref={videoRef}
          src={isHls ? undefined : src || undefined}
          poster={posterSrc}
          controls={false}
          playsInline
          preload="metadata"
          loop
          muted={isMuted}
          onClick={(e) => {
            e.stopPropagation();
            handleTogglePlayPause();
          }}
          onLoadedMetadata={(e) => {
            setReady(true);
            syncDuration(e.currentTarget);
            syncBuffered(e.currentTarget);
          }}
          onDurationChange={(e) => syncDuration(e.currentTarget)}
          onCanPlay={(e) => {
            setReady(true);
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
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => {
            setReady(true);
            setIsBuffering(false);
            setIsPlaying(true);
          }}
          onSeeked={(e) => {
            setIsBuffering(false);
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onError={handleVideoError}
          className={`max-h-full max-w-full w-auto h-auto object-contain rounded-lg cursor-pointer transition-opacity duration-150 ${
            ready ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>

      {/* Dedicated Smooth Video Navigation Controls Bar (isolated from viewer swipe gestures) */}
      <div
        className="relative z-30 w-full max-w-2xl mx-auto px-3 sm:px-4 pt-2 pb-2 shrink-0 select-none"
        onTouchStart={stopGesturePropagation}
        onTouchMove={stopGesturePropagation}
        onTouchEnd={stopGesturePropagation}
        onTouchCancel={stopGesturePropagation}
        onPointerDown={stopGesturePropagation}
        onPointerMove={stopGesturePropagation}
        onPointerUp={stopGesturePropagation}
        onMouseDown={stopGesturePropagation}
        onClick={stopGesturePropagation}
      >
        <div className="rounded-2xl bg-zinc-950/90 backdrop-blur-md border border-white/12 px-3 sm:px-4 py-2.5 shadow-2xl space-y-1.5">
          {/* Timeline Scrubber + Time Readout */}
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] sm:text-xs font-mono tabular-nums text-zinc-200 min-w-[38px] text-left">
              {formatVideoTime(currentTime)}
            </span>

            <div className="relative flex-1 h-8 flex items-center group">
              {/* Background Track */}
              <div className="pointer-events-none absolute left-0 right-0 h-1.5 rounded-full bg-white/20 overflow-hidden">
                {/* Buffered Track */}
                <div
                  className="h-full bg-white/30 transition-all duration-150"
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

            <span className="text-[11px] sm:text-xs font-mono tabular-nums text-zinc-400 min-w-[38px] text-right">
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
                className="w-10 h-10 rounded-full bg-white text-black hover:bg-zinc-200 active:scale-95 flex items-center justify-center cursor-pointer transition-all"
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
                className="h-10 px-2.5 rounded-full hover:bg-white/10 active:scale-95 text-zinc-200 hover:text-white flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <RotateCcw size={16} />
                <span>10d</span>
              </button>

              <button
                type="button"
                onClick={() => handleSkipBy(10)}
                aria-label="Maju 10 detik"
                title="Maju 10 detik"
                className="h-10 px-2.5 rounded-full hover:bg-white/10 active:scale-95 text-zinc-200 hover:text-white flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <RotateCw size={16} />
                <span>10d</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Aktifkan suara' : 'Bisukan suara'}
                title={isMuted ? 'Aktifkan suara' : 'Bisukan suara'}
                className="w-10 h-10 rounded-full hover:bg-white/10 active:scale-95 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                {isMuted ? <VolumeX size={19} /> : <Volume2 size={19} />}
              </button>

              <button
                type="button"
                onClick={handleFullscreen}
                aria-label="Layar penuh"
                title="Layar penuh"
                className="w-10 h-10 rounded-full hover:bg-white/10 active:scale-95 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <Maximize2 size={17} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ViewerImageSlide({
  media,
  alt,
  scale,
  translate,
}: {
  media: VaultMediaItem;
  alt: string;
  scale: number;
  translate: { x: number; y: number };
}) {
  const [src, setSrc] = useState<string>(() => {
    if (isSafeRasterDataUrl(media.url)) return media.url;
    if (isSocialCdnNeedingProxy(media.url)) return buildSocialProxyUrl(media.url);
    return media.url;
  });
  const [usedProxy, setUsedProxy] = useState<boolean>(isSocialCdnNeedingProxy(media.url));
  const [loaded, setLoaded] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoaded(false);
    setUsedProxy(isSocialCdnNeedingProxy(media.url));
    setSrc(
      isSafeRasterDataUrl(media.url)
        ? media.url
        : isSocialCdnNeedingProxy(media.url)
        ? buildSocialProxyUrl(media.url)
        : media.url
    );
    if (media.url && !isSafeRasterDataUrl(media.url)) {
      void getCachedMediaObjectUrl(media.url).then((blobUrl) => {
        if (!active || !blobUrl) return;
        setSrc(blobUrl);
      });
    }
    return () => {
      active = false;
    };
  }, [media.url]);

  return (
    <div className="relative flex items-center justify-center w-full h-full overflow-hidden select-none">
      {!loaded && (
        <Loader2 className="absolute w-7 h-7 text-[#1d9bf0] animate-spin pointer-events-none" />
      )}
      <img
        src={src}
        alt={alt}
        draggable={false}
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (!usedProxy && isSocialCdnProxyEligible(media.url)) {
            setUsedProxy(true);
            setSrc(buildSocialProxyUrl(media.url));
          } else {
            setLoaded(true);
          }
        }}
        style={{
          transform: `translate3d(${translate.x}px, ${translate.y}px, 0) scale(${scale})`,
          transition: scale === 1 && translate.x === 0 && translate.y === 0 ? 'transform 180ms ease-out' : 'none',
        }}
        className={`max-h-[82dvh] max-w-full object-contain touch-none will-change-transform transition-opacity duration-150 ${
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
  canModify,
  isMuted,
  copiedId,
  downloadingKey,
  downloadedKey,
  onToggleMute,
  onClose,
  onCopy,
  onDownload,
  onEdit,
  onRequestDelete,
  onSlideChange,
  onPlaybackFailed,
}: VaultMediaViewerProps) {
  const mediaList = getVaultItemMedia(item);
  const total = Math.max(1, mediaList.length);
  const [slideIndex, setSlideIndex] = useState<number>(() =>
    Math.min(Math.max(0, initialSlideIndex), total - 1)
  );

  // Gesture state for image zoom & pan
  const [scale, setScale] = useState<number>(1);
  const [translate, setTranslate] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  // Gesture state for swipe-down to close & swipe-horizontal carousel
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [activeLabel, setActiveLabel] = useState<string | null>(null);

  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; startScale: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const axisRef = useRef<'x' | 'y' | null>(null);
  const labelTimerRef = useRef<number | null>(null);

  const activeMedia = mediaList[slideIndex] || mediaList[0];
  const isImageSlide = activeMedia?.type === 'image';
  const safeSource = sanitizeExternalUrl(item.sourceUrl || '');
  const downloadKey = `${item.id}_${slideIndex}`;
  const isDownloading = downloadingKey === downloadKey;
  const isDownloaded = downloadedKey === downloadKey;
  const isCopied = copiedId === item.id;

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

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && slideIndex < total - 1) {
        goToSlide(slideIndex + 1);
      } else if (e.key === 'ArrowLeft' && slideIndex > 0) {
        goToSlide(slideIndex - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, slideIndex, total, goToSlide]);

  // Lock body scroll while viewer is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
      if (labelTimerRef.current) window.clearTimeout(labelTimerRef.current);
    };
  }, []);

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
        setDragOffset({ x: 0, y: Math.max(0, dy) });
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
      const velocityY = y / elapsed;

      if (axisRef.current === 'y' && (y > 110 || (y > 55 && velocityY > 0.45))) {
        onClose();
        return;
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

  const showHoldLabel = (label: string) => {
    setActiveLabel(label);
    if (labelTimerRef.current) window.clearTimeout(labelTimerRef.current);
    labelTimerRef.current = window.setTimeout(() => setActiveLabel(null), 1300);
  };

  const dismissProgress = Math.min(1, dragOffset.y / 300);
  const viewerScale = 1 - dismissProgress * 0.16;
  const backdropOpacity = 1 - dismissProgress * 0.72;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[200010] flex flex-col justify-between bg-black text-white select-none"
      style={{ backgroundColor: `rgba(0, 0, 0, ${backdropOpacity})` }}
      role="dialog"
      aria-modal="true"
      aria-label={item.title || 'Penampil media'}
    >
      {/* Top Safe-Area Bar: Close (top-left) & Counter ("2/5") */}
      <div className="relative z-20 flex items-center justify-between px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          title="Tutup"
          className="w-12 h-12 rounded-full bg-black/55 hover:bg-white/15 active:scale-95 flex items-center justify-center text-white transition-colors cursor-pointer"
        >
          <X size={24} strokeWidth={2} />
        </button>

        {total > 1 ? (
          <div className="rounded-full bg-black/65 border border-white/15 px-3.5 py-1.5 text-[13px] font-semibold tabular-nums text-white">
            {slideIndex + 1}/{total}
          </div>
        ) : (
          <span className="max-w-[60vw] truncate text-sm font-medium text-zinc-200">
            {item.title || item.category || ''}
          </span>
        )}

        <div className="w-12 h-12 shrink-0" aria-hidden="true" />
      </div>

      {/* Main Gesture Media Stage */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden px-1"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <div
          className="w-full h-full flex items-center justify-center will-change-transform"
          style={{
            transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(${viewerScale})`,
            transition: isDragging ? 'none' : 'transform 180ms ease-out',
          }}
        >
          {activeMedia && activeMedia.type === 'video' ? (
            <ViewerVideoSlide
              key={`${item.id}-${slideIndex}`}
              media={activeMedia}
              alt={item.title || 'Video'}
              isActive
              isMuted={isMuted}
              onToggleMute={onToggleMute}
              onPlaybackFailed={(u) => onPlaybackFailed?.(item.id, u)}
            />
          ) : activeMedia ? (
            <ViewerImageSlide
              key={`${item.id}-${slideIndex}`}
              media={activeMedia}
              alt={item.title || 'Gambar'}
              scale={scale}
              translate={translate}
            />
          ) : null}
        </div>

        {/* Desktop Carousel Arrows */}
        {total > 1 && slideIndex > 0 && (
          <button
            type="button"
            onClick={() => goToSlide(slideIndex - 1)}
            aria-label="Sebelumnya"
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-black/65 border border-white/15 hover:bg-white/15 text-white items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronLeft size={24} />
          </button>
        )}
        {total > 1 && slideIndex < total - 1 && (
          <button
            type="button"
            onClick={() => goToSlide(slideIndex + 1)}
            aria-label="Berikutnya"
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-black/65 border border-white/15 hover:bg-white/15 text-white items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronRight size={24} />
          </button>
        )}
      </div>

      {/* Hold / Hover Action Tooltip */}
      {activeLabel && (
        <div className="pointer-events-none absolute bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 rounded-full bg-zinc-900 border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg">
          {activeLabel}
        </div>
      )}

      {/* Carousel Dots */}
      {total > 1 && (
        <div className="relative z-20 flex items-center justify-center gap-1.5 pb-1.5">
          {mediaList.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => goToSlide(i)}
              aria-label={`Slide ${i + 1}`}
              className={`h-1.5 rounded-full transition-all duration-150 cursor-pointer ${
                i === slideIndex ? 'w-5 bg-[#1d9bf0]' : 'w-1.5 bg-white/35'
              }`}
            />
          ))}
        </div>
      )}

      {/* Bottom Action Bar (>= 48x48px evenly spaced, safe-area inset) */}
      <div className="relative z-20 border-t border-white/[0.1] bg-black/90 px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="max-w-[600px] mx-auto flex items-center justify-around">
          {safeSource ? (
            <a
              href={safeSource}
              target="_blank"
              rel="noopener noreferrer nofollow"
              referrerPolicy="no-referrer"
              title="Buka sumber asli"
              aria-label="Buka sumber asli"
              onContextMenu={() => showHoldLabel('Buka sumber asli')}
              onPointerEnter={() => setActiveLabel('Buka sumber asli')}
              onPointerLeave={() => setActiveLabel(null)}
              className="w-12 h-12 rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center text-zinc-200 hover:text-white transition-colors"
            >
              <ExternalLink size={21} strokeWidth={1.85} />
            </a>
          ) : (
            <button
              type="button"
              disabled
              aria-label="Sumber tidak tersedia"
              className="w-12 h-12 rounded-full flex items-center justify-center text-zinc-700"
            >
              <ExternalLink size={21} strokeWidth={1.85} />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onCopy(item.id, safeSource || activeMedia?.url || '');
              showHoldLabel('Link disalin');
            }}
            title="Salin link"
            aria-label="Salin link"
            onPointerEnter={() => setActiveLabel('Salin link')}
            onPointerLeave={() => setActiveLabel(null)}
            className="w-12 h-12 rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center text-zinc-200 hover:text-white transition-colors cursor-pointer"
          >
            {isCopied ? (
              <Check size={21} strokeWidth={2.2} className="text-[#1d9bf0]" />
            ) : (
              <Copy size={21} strokeWidth={1.85} />
            )}
          </button>

          <button
            type="button"
            disabled={isDownloading || !activeMedia}
            onClick={() => {
              if (!activeMedia) return;
              onDownload(activeMedia, item.title || item.category || 'media', slideIndex, downloadKey);
              showHoldLabel('Mengunduh...');
            }}
            title="Unduh"
            aria-label="Unduh"
            onPointerEnter={() => setActiveLabel('Unduh')}
            onPointerLeave={() => setActiveLabel(null)}
            className="w-12 h-12 rounded-full hover:bg-white/10 active:scale-95 disabled:opacity-40 flex items-center justify-center text-zinc-200 hover:text-white transition-colors cursor-pointer"
          >
            {isDownloading ? (
              <Loader2 size={21} className="animate-spin text-[#1d9bf0]" />
            ) : isDownloaded ? (
              <Check size={21} strokeWidth={2.2} className="text-emerald-400" />
            ) : (
              <Download size={21} strokeWidth={1.85} />
            )}
          </button>

          {canModify && (
            <>
              <button
                type="button"
                onClick={() => onEdit(item)}
                title="Edit"
                aria-label="Edit"
                onPointerEnter={() => setActiveLabel('Edit')}
                onPointerLeave={() => setActiveLabel(null)}
                className="w-12 h-12 rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center text-zinc-200 hover:text-white transition-colors cursor-pointer"
              >
                <Pencil size={20} strokeWidth={1.85} />
              </button>

              <button
                type="button"
                onClick={() => onRequestDelete(item)}
                title="Hapus"
                aria-label="Hapus"
                onPointerEnter={() => setActiveLabel('Hapus')}
                onPointerLeave={() => setActiveLabel(null)}
                className="w-12 h-12 rounded-full hover:bg-rose-500/15 active:scale-95 flex items-center justify-center text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
              >
                <Trash2 size={20} strokeWidth={1.85} />
              </button>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}
