import { memo, useEffect, useRef, useState } from 'react';
import { Film, Globe, Layers, Play } from 'lucide-react';
import {
  buildSocialProxyUrl,
  cacheSingleVaultMediaUrl,
  getCachedMediaObjectUrl,
  getVaultItemMedia,
  isLocalVideoRefUrl,
  isSafeRasterDataUrl,
  isSocialCdnNeedingProxy,
  isSocialCdnProxyEligible,
  type SecretVaultItem,
  type SocialPlatform,
} from '../../lib/secretVault';

export function PlatformBrandIcon({
  platform,
  className = 'w-3.5 h-3.5',
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  if (platform === 'x') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  if (platform === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (platform === 'threads') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19.25 12c0-4.4-3.1-7.5-7.25-7.5S4.75 7.6 4.75 12s3.1 7.5 7.25 7.5c2.25 0 4.3-.78 5.6-2.05" />
        <path d="M15.1 12.2c0 2.15-1.2 3.35-3.05 3.35-1.7 0-2.8-1-2.8-2.4 0-1.45 1.15-2.35 3.1-2.35.95 0 1.85.15 2.75.45" />
        <path d="M15.1 12.2V9.8c0-1.55-.95-2.55-2.65-2.55-1.1 0-2.1.38-2.85 1.05" />
        <path d="M15.1 12.2c0 2.05 1.05 3.15 2.55 3.15 1 0 1.6-.72 1.6-2.15V12" />
      </svg>
    );
  }
  return <Globe className={className} strokeWidth={2} />;
}

interface VaultFeedCardProps {
  item: SecretVaultItem;
  onOpen: (item: SecretVaultItem, slideIndex: number) => void;
  onCategoryClick?: (category: string) => void;
  embeddedMode?: boolean;
  preserveOriginalRatio?: boolean;
  compact?: boolean;
  size?: 'default' | 'small' | 'xs';
  platformTheme?: 'all' | SocialPlatform;
  showPlatformBadge?: boolean;
  viewCount?: number;
  priority?: boolean;
}

function getCardImageSrc(rawUrl?: string): { src: string; proxied: boolean } {
  if (!rawUrl) return { src: '', proxied: false };
  if (isLocalVideoRefUrl(rawUrl)) return { src: '', proxied: false };
  if (isSafeRasterDataUrl(rawUrl)) return { src: rawUrl, proxied: false };
  if (isSocialCdnNeedingProxy(rawUrl)) {
    return { src: buildSocialProxyUrl(rawUrl), proxied: true };
  }
  return { src: rawUrl, proxied: false };
}

function formatDisplayAccount(item: SecretVaultItem): string {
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

function getInitialMediaAspectRatio(
  primary: { width?: number; height?: number } | undefined,
  isVideo: boolean,
  preserveOriginalRatio: boolean
): number {
  if (
    primary &&
    typeof primary.width === 'number' &&
    typeof primary.height === 'number' &&
    primary.width > 0 &&
    primary.height > 0
  ) {
    return primary.width / primary.height;
  }
  if (preserveOriginalRatio) {
    return isVideo ? 16 / 9 : 4 / 5;
  }
  return 4 / 5;
}

/**
 * Clean card for Secret Lock and Video menu:
 * - Preserves exact original aspect ratio when preserveOriginalRatio is enabled
 * - Supports compact/small/xs density modes for 4-col grid and viewer side panel
 * - Always displays account name, caption, and category below the thumbnail
 */
export const VaultFeedCard = memo(function VaultFeedCard({
  item,
  onOpen,
  onCategoryClick,
  embeddedMode = false,
  preserveOriginalRatio = false,
  compact = false,
  size,
  platformTheme = 'all',
  showPlatformBadge = false,
  viewCount,
  priority = false,
}: VaultFeedCardProps) {
  const mediaList = getVaultItemMedia(item);
  const primary = mediaList[0];
  const isVideo = primary?.type === 'video';
  const fallbackSlideThumb =
    mediaList.find((m) => m.type === 'image')?.url ||
    mediaList.find((m) => m.type === 'video' && m.poster)?.poster ||
    '';
  const safeLegacyThumb =
    item.imageUrl && !/\.(mp4|webm|mov|m4v|m3u8)(\?|$)/i.test(item.imageUrl)
      ? item.imageUrl
      : '';
  const rawThumb = isVideo
    ? primary?.poster || fallbackSlideThumb || safeLegacyThumb
    : primary?.url || safeLegacyThumb || fallbackSlideThumb;

  const isRecentItem =
    typeof item.createdAt === 'string' &&
    Date.now() - Date.parse(item.createdAt) < 30_000;

  const imgRef = useRef<HTMLImageElement | null>(null);
  const prevRawThumbRef = useRef<string>(rawThumb);
  const initial = getCardImageSrc(rawThumb);
  const [src, setSrc] = useState<string>(initial.src);
  const [usedProxy, setUsedProxy] = useState<boolean>(initial.proxied);
  const [loaded, setLoaded] = useState<boolean>(() =>
    isSafeRasterDataUrl(rawThumb)
  );
  const [failed, setFailed] = useState<boolean>(false);
  const [aspectRatio, setAspectRatio] = useState<number>(() =>
    getInitialMediaAspectRatio(primary, isVideo, preserveOriginalRatio)
  );

  useEffect(() => {
    setAspectRatio(getInitialMediaAspectRatio(primary, isVideo, preserveOriginalRatio));
  }, [primary?.width, primary?.height, isVideo, preserveOriginalRatio, item.id]);

  useEffect(() => {
    let active = true;
    const rawChanged = prevRawThumbRef.current !== rawThumb;
    prevRawThumbRef.current = rawThumb;

    const next = getCardImageSrc(rawThumb);
    if (rawChanged) {
      setSrc(next.src);
      setUsedProxy(next.proxied);
      setFailed(false);
      // Skip skeleton flicker for data URLs or already-decoded browser cache images
      const alreadyDecoded =
        isSafeRasterDataUrl(rawThumb) ||
        Boolean(imgRef.current?.complete && imgRef.current.naturalWidth > 0 && imgRef.current.currentSrc.includes(next.src));
      setLoaded(alreadyDecoded);
    } else if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    }

    if (rawThumb && !isSafeRasterDataUrl(rawThumb) && !isLocalVideoRefUrl(rawThumb)) {
      void getCachedMediaObjectUrl(rawThumb).then((blobUrl) => {
        if (!active) return;
        if (blobUrl) {
          setSrc(blobUrl);
        } else {
          // Persist thumbnail into browser Cache API in background so next load is instant
          void cacheSingleVaultMediaUrl(rawThumb);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [rawThumb]);

  const handleImgError = () => {
    if (!usedProxy && rawThumb && isSocialCdnProxyEligible(rawThumb)) {
      setUsedProxy(true);
      setSrc(buildSocialProxyUrl(rawThumb));
      return;
    }
    setFailed(true);
    setLoaded(true);
  };

  const displayAccount = formatDisplayAccount(item);
  const displayCaption = (item.caption || item.title || item.note || '').trim();
  const displayCategory = (item.category || '').trim();
  const hasMultiple = mediaList.length > 1;
  const effectiveAspect = preserveOriginalRatio
    ? Math.max(0.25, Math.min(4, aspectRatio))
    : embeddedMode && isVideo
    ? 16 / 9
    : embeddedMode
    ? Math.max(0.75, Math.min(1.91, aspectRatio))
    : 4 / 5;

  const isLightSurface = embeddedMode && !compact;
  const resolvedSize: 'default' | 'small' | 'xs' = size ?? (compact ? 'xs' : 'default');

  const articleMarginClass = !preserveOriginalRatio
    ? ''
    : resolvedSize === 'xs'
    ? 'break-inside-avoid mb-2.5'
    : resolvedSize === 'small'
    ? 'break-inside-avoid mb-3 sm:mb-3.5'
    : 'break-inside-avoid mb-4 sm:mb-6';

  const thumbRadiusClass =
    resolvedSize === 'xs'
      ? 'rounded-lg'
      : resolvedSize === 'small'
      ? 'rounded-xl'
      : isLightSurface
      ? 'rounded-2xl'
      : 'rounded-xl';

  const playCircleClass =
    resolvedSize === 'xs'
      ? 'w-7 h-7'
      : resolvedSize === 'small'
      ? 'w-9 h-9'
      : isLightSurface
      ? 'w-12 h-12 sm:w-14 sm:h-14'
      : 'w-10 h-10 sm:w-11 sm:h-11';

  const playIconClass =
    resolvedSize === 'xs'
      ? 'w-3 h-3'
      : resolvedSize === 'small'
      ? 'w-3.5 h-3.5'
      : isLightSurface
      ? 'w-5 h-5 sm:w-6 sm:h-6'
      : 'w-4 h-4 sm:w-5 sm:h-5';

  const itemPlatform: SocialPlatform = item.platform || 'website';
  const activeTheme = platformTheme === 'all' ? (showPlatformBadge ? itemPlatform : 'all') : platformTheme;

  const platformCardBorder =
    activeTheme === 'instagram'
      ? 'border-pink-400/35 dark:border-pink-500/30 hover:border-pink-500/70'
      : activeTheme === 'x'
      ? 'border-zinc-300/80 dark:border-white/[0.16] hover:border-[#1d9bf0]/75'
      : activeTheme === 'threads'
      ? 'border-zinc-300/90 dark:border-zinc-700/80 hover:border-zinc-900 dark:hover:border-white/70'
      : activeTheme === 'website'
      ? 'border-sky-300/60 dark:border-sky-500/25 hover:border-sky-500/70'
      : compact
      ? 'border-white/[0.12] hover:border-[#1d9bf0]/65'
      : isLightSurface
      ? 'border-zinc-200/80 dark:border-zinc-800/80 hover:border-zinc-400 dark:hover:border-zinc-600'
      : 'border-white/[0.1]';

  const platformBadgeClass =
    itemPlatform === 'instagram'
      ? 'bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white'
      : itemPlatform === 'x'
      ? 'bg-black text-white border border-white/25'
      : itemPlatform === 'threads'
      ? 'bg-zinc-950 text-white border border-white/20 dark:bg-white dark:text-zinc-950'
      : 'bg-sky-600 text-white';

  const browserHost = (item.hostname || 'web').replace(/^www\./i, '');

  return (
    <article
      className={`flex flex-col min-w-0 ${articleMarginClass} ${
        platformTheme === 'threads' && !compact
          ? 'pb-2.5 border-b border-zinc-200/70 dark:border-zinc-800/70'
          : ''
      }`}
    >
      {/* Mini browser address strip when inside Web Browser room */}
      {platformTheme === 'website' && !compact && (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-t-xl bg-zinc-100 dark:bg-zinc-900 border border-b-0 border-sky-300/60 dark:border-sky-500/25 text-[10px] text-zinc-500 dark:text-zinc-400">
          <span className="flex items-center gap-0.5 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400/80" />
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80" />
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
          </span>
          <span className="truncate font-mono text-[9.5px]">{browserHost}</span>
        </div>
      )}

      {/* Media Thumbnail */}
      <button
        type="button"
        onClick={() => onOpen(item, 0)}
        aria-label={displayCaption || displayAccount || 'Buka media'}
        className={`group relative block w-full overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1d9bf0] cursor-pointer active:scale-[0.985] transition-all duration-150 border ${
          platformTheme === 'website' && !compact ? 'rounded-b-xl rounded-t-none' : thumbRadiusClass
        } ${platformCardBorder} ${isLightSurface ? 'bg-zinc-100 dark:bg-zinc-950' : 'bg-zinc-950'}`}
        style={{ aspectRatio: String(effectiveAspect) }}
      >
        {/* Skeleton shimmer while loading */}
        {!loaded && !failed && (
          <div
            className={`absolute inset-0 animate-pulse ${
              isLightSurface ? 'bg-zinc-200 dark:bg-zinc-900' : 'bg-zinc-900'
            }`}
            aria-hidden="true"
          />
        )}

        {src && !failed ? (
          <img
            ref={imgRef}
            src={src}
            alt={displayCaption || displayAccount || displayCategory || 'Media tersimpan'}
            loading={priority || isRecentItem || compact ? 'eager' : 'lazy'}
            fetchPriority={priority || isRecentItem ? 'high' : 'auto'}
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const el = e.currentTarget;
              if (
                (preserveOriginalRatio || (embeddedMode && !isVideo)) &&
                el.naturalWidth > 0 &&
                el.naturalHeight > 0
              ) {
                setAspectRatio(el.naturalWidth / el.naturalHeight);
              }
              setLoaded(true);
            }}
            onError={handleImgError}
            className={`h-full w-full object-cover block transition-opacity duration-150 ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : (
          <div
            className={`absolute inset-0 flex flex-col items-center justify-center gap-1 ${
              isLightSurface
                ? 'bg-zinc-100 dark:bg-zinc-950 text-zinc-400 dark:text-zinc-600'
                : 'bg-zinc-950 text-zinc-600'
            }`}
          >
            <Film
              className={resolvedSize === 'xs' ? 'w-4 h-4' : resolvedSize === 'small' ? 'w-5 h-5' : 'w-7 h-7'}
              strokeWidth={1.5}
            />
            {isVideo && (
              <span
                className={`${
                  resolvedSize === 'xs' ? 'text-[9px]' : resolvedSize === 'small' ? 'text-[10px]' : 'text-[11px]'
                } font-medium text-zinc-500`}
              >
                Video
              </span>
            )}
          </div>
        )}

        {/* Centered clean play badge for videos */}
        {isVideo && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15">
            <div
              className={`${playCircleClass} rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white transition-transform duration-150 group-hover:scale-105`}
            >
              <Play className={`${playIconClass} translate-x-[1px] fill-white`} strokeWidth={1.75} />
            </div>
          </div>
        )}

        {/* Subtle platform glyph badge */}
        {showPlatformBadge && (
          <div
            className={`pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center justify-center rounded-full shadow-sm ${platformBadgeClass} ${
              resolvedSize === 'xs' ? 'w-4 h-4' : 'w-5 h-5'
            }`}
            title={
              itemPlatform === 'x'
                ? 'X'
                : itemPlatform === 'instagram'
                ? 'Instagram'
                : itemPlatform === 'threads'
                ? 'Threads'
                : 'Browser'
            }
          >
            <PlatformBrandIcon
              platform={itemPlatform}
              className={resolvedSize === 'xs' ? 'w-2.5 h-2.5' : 'w-3 h-3'}
            />
          </div>
        )}

        {/* Minimal carousel slide count badge */}
        {hasMultiple && (
          <div
            className={`pointer-events-none absolute top-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-black/75 border border-white/15 font-semibold text-white tabular-nums ${
              resolvedSize === 'xs' ? 'px-1.5 py-0.5 text-[8.5px]' : 'px-1.5 py-0.5 text-[9.5px]'
            }`}
          >
            <Layers className="w-2.5 h-2.5" strokeWidth={2} />
            <span>{mediaList.length}</span>
          </div>
        )}

        {/* Subtle view count pill for Story & History */}
        {typeof viewCount === 'number' && viewCount > 0 && (
          <div
            className={`pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center rounded-full bg-black/65 backdrop-blur-md border border-white/[0.18] font-semibold text-white/95 tabular-nums ${
              resolvedSize === 'xs' ? 'px-1.5 py-0.5 text-[8.5px]' : 'px-2 py-0.5 text-[9.5px]'
            }`}
            title={`Dibuka ${viewCount} kali`}
          >
            ×{viewCount}
          </div>
        )}
      </button>

      {/* Account Name & Caption clearly below every thumbnail */}
      <button
        type="button"
        onClick={() => onOpen(item, 0)}
        className={`${
          resolvedSize === 'xs' ? 'mt-1' : resolvedSize === 'small' ? 'mt-1.5' : 'mt-2'
        } px-0.5 text-left flex flex-col gap-0.5 cursor-pointer group min-w-0`}
      >
        {displayAccount && (
          <span
            className={`truncate font-semibold ${
              resolvedSize === 'xs'
                ? 'text-[10.5px] leading-tight'
                : resolvedSize === 'small'
                ? 'text-[11.5px] leading-tight'
                : 'text-[12px] sm:text-[13px]'
            } ${isLightSurface ? 'text-zinc-900 dark:text-white' : 'text-white'}`}
          >
            {displayAccount}
          </span>
        )}
        {displayCaption ? (
          <span
            className={`leading-snug line-clamp-2 ${
              resolvedSize === 'xs'
                ? 'text-[9.5px]'
                : resolvedSize === 'small'
                ? 'text-[10.5px]'
                : 'text-[11px] sm:text-[12px]'
            } ${
              isLightSurface
                ? 'text-zinc-600 dark:text-zinc-400'
                : 'text-zinc-400 group-hover:text-zinc-200'
            }`}
          >
            {displayCaption}
          </span>
        ) : (
          !displayAccount && (
            <span
              className={`${
                resolvedSize === 'xs' ? 'text-[9px]' : 'text-[10.5px]'
              } text-zinc-500 italic`}
            >
              Tanpa caption
            </span>
          )
        )}
      </button>

      {displayCategory && (
        <div className={`${resolvedSize === 'xs' ? 'mt-0.5' : 'mt-1'} px-0.5`}>
          <button
            type="button"
            onClick={() => onCategoryClick?.(displayCategory)}
            className={`max-w-full truncate rounded-full font-medium transition-colors duration-150 cursor-pointer border ${
              resolvedSize === 'xs'
                ? 'px-1.5 py-[1px] text-[8.5px]'
                : resolvedSize === 'small'
                ? 'px-2 py-[1px] text-[9.5px]'
                : 'px-2 py-0.5 text-[10px]'
            } ${
              compact
                ? 'border-white/[0.14] bg-white/[0.06] hover:bg-[#1d9bf0]/20 hover:border-[#1d9bf0]/50 hover:text-[#1d9bf0] text-zinc-300'
                : isLightSurface
                ? 'border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600'
                : 'border-white/[0.12] bg-white/[0.05] hover:bg-[#1d9bf0]/15 hover:border-[#1d9bf0]/50 hover:text-[#1d9bf0] text-zinc-400'
            }`}
          >
            {displayCategory}
          </button>
        </div>
      )}
    </article>
  );
});

export function VaultFeedSkeleton({
  embeddedMode = false,
  preserveOriginalRatio = false,
}: {
  embeddedMode?: boolean;
  preserveOriginalRatio?: boolean;
}) {
  if (preserveOriginalRatio) {
    const ratios = ['3 / 4', '16 / 9', '1 / 1', '9 / 16', '4 / 3', '4 / 5', '3 / 4', '16 / 9'];
    return (
      <div className="columns-2 sm:columns-3 lg:columns-4 gap-2.5 sm:gap-3" aria-label="Memuat media">
        {ratios.map((ratio, idx) => (
          <div key={idx} className="break-inside-avoid mb-3 sm:mb-3.5 space-y-1.5">
            <div
              className="w-full rounded-xl bg-zinc-200 dark:bg-zinc-900 animate-pulse"
              style={{ aspectRatio: ratio }}
            />
            <div className="h-3 w-2/5 rounded-full bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
            <div className="h-2.5 w-4/5 rounded-full bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
          </div>
        ))}
      </div>
    );
  }
  if (embeddedMode) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6" aria-label="Memuat video">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div key={idx} className="space-y-2">
            <div
              className="w-full rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse"
              style={{ aspectRatio: '16 / 9' }}
            />
            <div className="h-3.5 w-2/5 rounded-full bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
            <div className="h-3 w-4/5 rounded-full bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 px-3 py-3" aria-label="Memuat media">
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <div key={idx} className="space-y-2">
          <div
            className="w-full rounded-xl bg-zinc-900/90 border border-white/[0.06] animate-pulse"
            style={{ aspectRatio: '4 / 5' }}
          />
          <div className="h-3 w-1/2 rounded-full bg-zinc-900 animate-pulse" />
          <div className="h-2.5 w-4/5 rounded-full bg-zinc-900 animate-pulse" />
        </div>
      ))}
    </div>
  );
}
