import { memo, useEffect, useState } from 'react';
import { Film, Layers, Play } from 'lucide-react';
import {
  buildSocialProxyUrl,
  getCachedMediaObjectUrl,
  getVaultItemMedia,
  isLocalVideoRefUrl,
  isSafeRasterDataUrl,
  isSocialCdnNeedingProxy,
  isSocialCdnProxyEligible,
  type SecretVaultItem,
} from '../../lib/secretVault';

interface VaultFeedCardProps {
  item: SecretVaultItem;
  onOpen: (item: SecretVaultItem, slideIndex: number) => void;
  onCategoryClick?: (category: string) => void;
  embeddedMode?: boolean;
  preserveOriginalRatio?: boolean;
  compact?: boolean;
  size?: 'default' | 'small' | 'xs';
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
}: VaultFeedCardProps) {
  const mediaList = getVaultItemMedia(item);
  const primary = mediaList[0];
  const isVideo = primary?.type === 'video';
  const rawThumb = isVideo ? primary?.poster || '' : primary?.url || item.imageUrl || '';

  const initial = getCardImageSrc(rawThumb);
  const [src, setSrc] = useState<string>(initial.src);
  const [usedProxy, setUsedProxy] = useState<boolean>(initial.proxied);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);
  const [aspectRatio, setAspectRatio] = useState<number>(() =>
    getInitialMediaAspectRatio(primary, isVideo, preserveOriginalRatio)
  );

  useEffect(() => {
    setAspectRatio(getInitialMediaAspectRatio(primary, isVideo, preserveOriginalRatio));
  }, [primary?.width, primary?.height, isVideo, preserveOriginalRatio, item.id]);

  useEffect(() => {
    let active = true;
    const next = getCardImageSrc(rawThumb);
    setSrc(next.src);
    setUsedProxy(next.proxied);
    setLoaded(false);
    setFailed(false);

    if (rawThumb && !isSafeRasterDataUrl(rawThumb) && !isLocalVideoRefUrl(rawThumb)) {
      void getCachedMediaObjectUrl(rawThumb).then((blobUrl) => {
        if (!active || !blobUrl) return;
        setSrc(blobUrl);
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

  return (
    <article className={`flex flex-col min-w-0 ${articleMarginClass}`}>
      {/* Media Thumbnail */}
      <button
        type="button"
        onClick={() => onOpen(item, 0)}
        aria-label={displayCaption || displayAccount || 'Buka media'}
        className={`group relative block w-full overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1d9bf0] cursor-pointer active:scale-[0.985] transition-all duration-150 ${thumbRadiusClass} ${
          compact
            ? 'border border-white/[0.12] hover:border-[#1d9bf0]/65 bg-zinc-950'
            : isLightSurface
            ? 'border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-100 dark:bg-zinc-950 hover:border-zinc-400 dark:hover:border-zinc-600'
            : 'border border-white/[0.1] bg-zinc-950'
        }`}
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
            src={src}
            alt={displayCaption || displayAccount || displayCategory || 'Media tersimpan'}
            loading="lazy"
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
            className={`h-full w-full object-cover block transition-opacity duration-200 ${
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
