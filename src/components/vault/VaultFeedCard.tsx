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

/**
 * X-style minimalist feed card:
 * - Pure black surface with subtle hairline bottom divider in Secret Lock
 * - Clean theme-aware card with 16:9 video framing when embedded in public Video menu
 * - Zero original social media account identity / header chrome
 * - Lazy-loaded image / poster-first video badge / carousel counter
 * - Title and small category chip below media
 */
export const VaultFeedCard = memo(function VaultFeedCard({
  item,
  onOpen,
  onCategoryClick,
  embeddedMode = false,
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
  const [aspectRatio, setAspectRatio] = useState<number>(isVideo ? 16 / 9 : 4 / 5);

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

  const displayTitle = (item.title || '').trim();
  const displayCategory = (item.category || '').trim();
  const hasMultiple = mediaList.length > 1;
  const clampedAspect = embeddedMode && isVideo
    ? 16 / 9
    : Math.max(0.75, Math.min(1.91, aspectRatio));

  return (
    <article
      className={
        embeddedMode
          ? 'flex flex-col transition-colors duration-150'
          : 'border-b border-white/[0.09] px-4 py-3.5 bg-black transition-colors duration-150'
      }
    >
      {/* Media frame (zero social account chrome) */}
      <button
        type="button"
        onClick={() => onOpen(item, 0)}
        aria-label={displayTitle ? `Buka ${displayTitle}` : 'Buka media'}
        className={`group relative block w-full overflow-hidden rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1d9bf0] cursor-pointer active:scale-[0.992] transition-transform duration-150 ${
          embeddedMode
            ? 'border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-100 dark:bg-zinc-950 max-h-[calc(100dvh-160px)]'
            : 'border border-white/[0.1] bg-zinc-950'
        }`}
        style={{ aspectRatio: String(clampedAspect) }}
      >
        {/* Skeleton shimmer while loading */}
        {!loaded && !failed && (
          <div
            className={`absolute inset-0 animate-pulse ${
              embeddedMode ? 'bg-zinc-200 dark:bg-zinc-900' : 'bg-zinc-900'
            }`}
            aria-hidden="true"
          />
        )}

        {src && !failed ? (
          <img
            src={src}
            alt={displayTitle || displayCategory || 'Media tersimpan'}
            loading="lazy"
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const el = e.currentTarget;
              if (!embeddedMode && el.naturalWidth > 0 && el.naturalHeight > 0) {
                setAspectRatio(el.naturalWidth / el.naturalHeight);
              } else if (embeddedMode && !isVideo && el.naturalWidth > 0 && el.naturalHeight > 0) {
                setAspectRatio(el.naturalWidth / el.naturalHeight);
              }
              setLoaded(true);
            }}
            onError={handleImgError}
            className={`h-full w-full ${
              embeddedMode && isVideo ? 'object-cover' : 'object-cover'
            } block transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          />
        ) : (
          <div
            className={`absolute inset-0 flex flex-col items-center justify-center gap-2 ${
              embeddedMode
                ? 'bg-zinc-100 dark:bg-zinc-950 text-zinc-400 dark:text-zinc-600'
                : 'bg-zinc-950 text-zinc-600'
            }`}
          >
            <Film className="w-8 h-8" strokeWidth={1.5} />
            {isVideo && (
              <span className="text-xs font-medium text-zinc-500">Video</span>
            )}
          </div>
        )}

        {/* Centered clean play badge for videos (poster-first, zero decode lag) */}
        {isVideo && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15">
            <div className="w-14 h-14 rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white transition-transform duration-150 group-hover:scale-105">
              <Play className="w-6 h-6 translate-x-[1.5px] fill-white" strokeWidth={1.75} />
            </div>
          </div>
        )}

        {/* Minimal carousel slide count badge */}
        {hasMultiple && (
          <div className="pointer-events-none absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-black/75 border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white tabular-nums">
            <Layers className="w-3 h-3" strokeWidth={2} />
            <span>1/{mediaList.length}</span>
          </div>
        )}
      </button>

      {/* Title & category chip below media */}
      {(displayTitle || displayCategory) && (
        <div className="mt-2.5 flex items-start justify-between gap-3">
          {displayTitle ? (
            <button
              type="button"
              onClick={() => onOpen(item, 0)}
              className={`text-[15px] leading-snug font-medium text-left line-clamp-2 transition-colors cursor-pointer ${
                embeddedMode
                  ? 'text-zinc-900 dark:text-white hover:opacity-75'
                  : 'text-white hover:text-zinc-200'
              }`}
            >
              {displayTitle}
            </button>
          ) : (
            <span />
          )}

          {displayCategory && (
            <button
              type="button"
              onClick={() => onCategoryClick?.(displayCategory)}
              className={`shrink-0 max-w-[45%] truncate rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 cursor-pointer border ${
                embeddedMode
                  ? 'border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600'
                  : 'border-white/[0.14] bg-white/[0.06] hover:bg-[#1d9bf0]/15 hover:border-[#1d9bf0]/50 hover:text-[#1d9bf0] text-zinc-300'
              }`}
            >
              {displayCategory}
            </button>
          )}
        </div>
      )}
    </article>
  );
});

export function VaultFeedSkeleton({ embeddedMode = false }: { embeddedMode?: boolean }) {
  if (embeddedMode) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-label="Memuat video">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="space-y-2.5">
            <div
              className="w-full rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse"
              style={{ aspectRatio: '16 / 9' }}
            />
            <div className="flex items-center justify-between gap-4">
              <div className="h-4 w-3/5 rounded-full bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
              <div className="h-6 w-20 rounded-full bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="divide-y divide-white/[0.08]" aria-label="Memuat media">
      {[0, 1, 2].map((idx) => (
        <div key={idx} className="px-4 py-3.5 space-y-2.5">
          <div
            className="w-full rounded-2xl bg-zinc-900/90 border border-white/[0.06] animate-pulse"
            style={{ aspectRatio: idx === 1 ? '16 / 9' : '4 / 5' }}
          />
          <div className="flex items-center justify-between gap-4">
            <div className="h-4 w-3/5 rounded-full bg-zinc-900 animate-pulse" />
            <div className="h-6 w-20 rounded-full bg-zinc-900 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}
