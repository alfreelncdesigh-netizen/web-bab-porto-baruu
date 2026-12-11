import { useState, useEffect, useMemo } from 'react';
import {
  X,
  ExternalLink,
  Copy,
  Check,
  ArrowLeft,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { PinterestPinItem, PinterestSearchResponse } from '../../../api/_lib/pinterestService';
import type {
  CosmosPosterReference,
  CosmosSearchResponse,
} from '../../../api/_lib/cosmosService';
import CosmosPosterArtwork from '../CosmosPosterArtwork';

export type HubImageModalTarget =
  | {
      kind: 'pinterest';
      pin: PinterestPinItem;
      contextPins: PinterestPinItem[];
      queryContext: string;
    }
  | {
      kind: 'cosmos';
      item: CosmosPosterReference;
      contextItems: CosmosPosterReference[];
    };

interface HubImageDetailModalProps {
  target: HubImageModalTarget | null;
  onClose: () => void;
  onSelectTarget: (next: HubImageModalTarget) => void;
}

function hexDistance(hexA: string, hexB: string): number {
  const parse = (h: string) => {
    const clean = h.replace('#', '').trim();
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean.slice(0, 6);
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return [128, 128, 128];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function derivePinterestSimilarQuery(pin: PinterestPinItem, fallback: string): string {
  const raw =
    pin.title && pin.title !== 'Pinterest Visual Pin'
      ? pin.title
      : pin.boardName || pin.description || fallback;
  const cleaned = raw
    .replace(/[|•·/\\()[\]{}"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter((w) => w.length > 2).slice(0, 5);
  return words.join(' ') || fallback || 'poster graphic design';
}

export default function HubImageDetailModal({
  target,
  onClose,
  onSelectTarget,
}: HubImageDetailModalProps) {
  const [history, setHistory] = useState<HubImageModalTarget[]>([]);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [imgSrcOverride, setImgSrcOverride] = useState<string | null>(null);

  const [similarPins, setSimilarPins] = useState<PinterestPinItem[]>([]);
  const [similarCosmos, setSimilarCosmos] = useState<CosmosPosterReference[]>([]);
  const [similarLoading, setSimilarLoading] = useState(false);

  // Reset fallback image src & load live similar inspiration whenever target changes
  useEffect(() => {
    if (!target) {
      setHistory([]);
      setSimilarPins([]);
      setSimilarCosmos([]);
      setImgSrcOverride(null);
      return;
    }

    setImgSrcOverride(null);
    const controller = new AbortController();

    if (target.kind === 'pinterest') {
      const { pin, contextPins, queryContext } = target;
      const localMatches = contextPins
        .filter((p) => p.id !== pin.id)
        .sort(
          (a, b) =>
            hexDistance(pin.dominantColor, a.dominantColor) -
            hexDistance(pin.dominantColor, b.dominantColor)
        )
        .slice(0, 8);
      setSimilarPins(localMatches);

      const relatedQuery = derivePinterestSimilarQuery(pin, queryContext);
      setSimilarLoading(true);

      fetch(`/api/pinterest?q=${encodeURIComponent(relatedQuery)}`, {
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((data: PinterestSearchResponse) => {
          if (!data?.ok || !Array.isArray(data.pins)) return;
          const seen = new Set<string>([pin.id]);
          const combined: PinterestPinItem[] = [];
          for (const candidate of [...data.pins, ...localMatches]) {
            if (!candidate?.id || seen.has(candidate.id)) continue;
            seen.add(candidate.id);
            combined.push(candidate);
            if (combined.length >= 12) break;
          }
          setSimilarPins(combined);
        })
        .catch(() => {})
        .finally(() => setSimilarLoading(false));
    } else {
      const { item, contextItems } = target;
      const localMatches = contextItems
        .filter((c) => c.id !== item.id)
        .sort((a, b) => {
          const sameCharA = a.character === item.character ? -40 : 0;
          const sameCharB = b.character === item.character ? -40 : 0;
          return (
            hexDistance(item.dominantHex, a.dominantHex) +
            sameCharA -
            (hexDistance(item.dominantHex, b.dominantHex) + sameCharB)
          );
        })
        .slice(0, 6);
      setSimilarCosmos(localMatches);
      setSimilarLoading(true);

      fetch(`/api/cosmos?hex=${encodeURIComponent(item.dominantHex)}`, {
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((data: CosmosSearchResponse) => {
          if (!data?.ok || !Array.isArray(data.items)) return;
          const seen = new Set<string>([item.id]);
          const merged: CosmosPosterReference[] = [];
          for (const candidate of [...data.items, ...localMatches]) {
            if (!candidate?.id || seen.has(candidate.id)) continue;
            seen.add(candidate.id);
            merged.push(candidate);
            if (merged.length >= 8) break;
          }
          setSimilarCosmos(merged);
        })
        .catch(() => {})
        .finally(() => setSimilarLoading(false));
    }

    return () => controller.abort();
  }, [target]);

  // Escape key & scroll lock
  useEffect(() => {
    if (!target) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [target, onClose]);

  const handleCopy = (hex: string) => {
    navigator.clipboard?.writeText(hex).catch(() => {});
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex((p) => (p === hex ? null : p)), 1200);
  };

  const handleDiveSimilar = (next: HubImageModalTarget) => {
    if (target) {
      setHistory((prev) => [...prev, target]);
    }
    onSelectTarget(next);
  };

  const handleBack = () => {
    if (history.length === 0) return;
    const prevTarget = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    onSelectTarget(prevTarget);
  };

  const activeImgSrc = useMemo(() => {
    if (!target || target.kind !== 'pinterest') return '';
    return imgSrcOverride || target.pin.imageOrig || target.pin.imageHigh || target.pin.imageThumb;
  }, [target, imgSrcOverride]);

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-5 overflow-hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Detail Referensi Visual"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[94dvh] sm:h-auto sm:max-h-[90dvh] sm:max-w-5xl rounded-t-xl sm:rounded-xl overflow-hidden bg-white dark:bg-[#111114] border border-zinc-200/80 dark:border-zinc-800 shadow-2xl grid grid-cols-1 md:grid-cols-12"
      >
        {/* Left / Top: Primary Image Stage (Preserves Original Ratio) */}
        <div
          className="md:col-span-7 relative flex items-center justify-center p-4 sm:p-6 bg-[#141417] min-h-[260px] max-h-[46dvh] md:max-h-[90dvh] overflow-hidden"
        >
          {/* Floating Close on Mobile Top-Right */}
          <button
            type="button"
            onClick={onClose}
            className="md:hidden absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
            aria-label="Tutup popup"
          >
            <X className="w-4 h-4" />
          </button>

          {target.kind === 'pinterest' ? (
            <img
              src={activeImgSrc}
              alt={target.pin.title}
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => {
                if (imgSrcOverride !== target.pin.imageHigh && target.pin.imageHigh) {
                  setImgSrcOverride(target.pin.imageHigh);
                } else if (imgSrcOverride !== target.pin.imageThumb) {
                  setImgSrcOverride(target.pin.imageThumb);
                }
              }}
              className="max-h-full max-w-full w-auto h-auto object-contain rounded-md select-none"
            />
          ) : (
            <div
              className="h-full max-h-[40dvh] md:max-h-[76dvh] w-auto max-w-full rounded-md overflow-hidden shadow-2xl"
              style={{ aspectRatio: target.item.aspectRatio }}
            >
              <CosmosPosterArtwork composition={target.item.composition} />
            </div>
          )}
        </div>

        {/* Right / Bottom: Metadata + Independently Scrollable Similar Inspiration */}
        <div className="md:col-span-5 flex flex-col min-h-0 max-h-[48dvh] md:max-h-[90dvh] bg-white dark:bg-[#111114] border-t md:border-t-0 md:border-l border-zinc-200/80 dark:border-zinc-800">
          {/* Top Action Bar */}
          <div className="px-4 sm:px-5 py-3 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                  title="Kembali ke gambar sebelumnya"
                  aria-label="Kembali ke gambar sebelumnya"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
                {target.kind === 'pinterest' ? 'Pinterest Pin Detail' : 'Cosmos Visual Detail'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={
                  target.kind === 'pinterest'
                    ? target.pin.pinUrl
                    : target.item.cosmosSearchUrl
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:text-[#1E3A8A] dark:hover:text-blue-400 transition-colors"
              >
                <span>View Original</span>
                <ExternalLink className="w-3 h-3" />
              </a>

              <button
                type="button"
                onClick={onClose}
                className="hidden md:inline-flex w-7 h-7 rounded-md items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                aria-label="Tutup popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Independently Scrollable Details & Similar Inspiration */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
            {target.kind === 'pinterest' ? (
              <div className="space-y-3">
                <div>
                  <h3 className="text-base font-bold text-zinc-950 dark:text-white leading-snug">
                    {target.pin.title}
                  </h3>
                  {target.pin.description && (
                    <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {target.pin.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-y border-zinc-100 dark:border-zinc-800/80">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {target.pin.pinnerAvatar ? (
                      <img
                        src={target.pin.pinnerAvatar}
                        alt={target.pin.pinnerName}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-[11px] font-bold shrink-0">
                        {target.pin.pinnerName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                        {target.pin.pinnerName}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {target.pin.boardName || target.pin.sourceDomain || 'Pinterest'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopy(target.pin.dominantColor.toUpperCase())}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-100 dark:bg-zinc-800/80 text-[11px] font-mono text-zinc-700 dark:text-zinc-200 cursor-pointer shrink-0"
                  >
                    <span
                      className="w-3 h-3 rounded-xs border border-black/15"
                      style={{ backgroundColor: target.pin.dominantColor }}
                    />
                    <span>{target.pin.dominantColor.toUpperCase()}</span>
                    {copiedHex === target.pin.dominantColor.toUpperCase() ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3 opacity-50" />
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <div className="text-[11px] font-mono text-[#1E3A8A] dark:text-blue-400">
                    {target.item.character} · {target.item.colorFamily}
                  </div>
                  <h3 className="text-base font-bold text-zinc-950 dark:text-white leading-snug mt-0.5">
                    {target.item.title}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {target.item.usageNote}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] py-2.5 border-y border-zinc-100 dark:border-zinc-800/80">
                  <div>
                    <span className="text-zinc-400 block">Typography</span>
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                      {target.item.typographyPairing}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">Grid System</span>
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                      {target.item.gridSpec}
                    </span>
                  </div>
                </div>

                {/* Color Palette Strip */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {target.item.paletteHexes.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => handleCopy(hex)}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-zinc-100 dark:bg-zinc-800/80 text-[10px] font-mono text-zinc-700 dark:text-zinc-200 hover:text-[#1E3A8A] cursor-pointer"
                    >
                      <span
                        className="w-3 h-3 rounded-xs border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                      <span>{copiedHex === hex ? 'Tersalin' : hex}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Similar Inspiration Section */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-blue-400" />
                  <h4 className="text-xs font-semibold text-zinc-950 dark:text-white">
                    Similar Inspiration
                  </h4>
                </div>
                {similarLoading && (
                  <Loader2 className="w-3 h-3 animate-spin text-zinc-400" />
                )}
              </div>

              {target.kind === 'pinterest' ? (
                similarPins.length === 0 && !similarLoading ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                    Tidak ada referensi serupa tambahan yang dimuat saat ini.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {similarPins.map((sim) => (
                      <button
                        key={sim.id}
                        type="button"
                        onClick={() =>
                          handleDiveSimilar({
                            kind: 'pinterest',
                            pin: sim,
                            contextPins: similarPins,
                            queryContext: target.queryContext,
                          })
                        }
                        className="group relative aspect-[3/4] rounded-md overflow-hidden bg-zinc-100 dark:bg-zinc-900 cursor-pointer text-left focus:outline-none"
                        title={sim.title}
                      >
                        <img
                          src={sim.imageThumb}
                          alt={sim.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                        <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/70 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                          <span className="text-[10px] text-white line-clamp-1">
                            {sim.title}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              ) : similarCosmos.length === 0 && !similarLoading ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                  Tidak ada referensi poster serupa tambahan ditemukan.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {similarCosmos.map((sim) => (
                    <button
                      key={sim.id}
                      type="button"
                      onClick={() =>
                        handleDiveSimilar({
                          kind: 'cosmos',
                          item: sim,
                          contextItems: similarCosmos,
                        })
                      }
                      className="group relative aspect-[3/4] rounded-md overflow-hidden bg-zinc-100 dark:bg-zinc-900 cursor-pointer text-left focus:outline-none"
                      title={sim.title}
                    >
                      <CosmosPosterArtwork
                        composition={sim.composition}
                        className="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                      {typeof sim.matchPercent === 'number' && (
                        <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/75 text-white text-[9px] font-mono">
                          {sim.matchPercent}%
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
