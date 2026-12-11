import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, Image as ImageIcon, ZoomIn } from 'lucide-react';
import HubPanelShell from './HubPanelShell';
import HubImageDetailModal, { type HubImageModalTarget } from './HubImageDetailModal';
import type {
  PinterestPinItem,
  PinterestSearchResponse,
} from '../../../api/_lib/pinterestService';
import type { PinterestPanelState } from './hubTypes';

interface PinterestPanelProps {
  state: PinterestPanelState;
  onStateChange: (next: PinterestPanelState) => void;
  isSingleView: boolean;
  onMaximizeToggle: () => void;
}

export default function PinterestPanel({
  state,
  onStateChange,
  isSingleView,
  onMaximizeToggle,
}: PinterestPanelProps) {
  const [loading, setLoading] = useState(!state.loadedOnce);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalTarget, setModalTarget] = useState<HubImageModalTarget | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;

  const loadPins = useCallback(
    async (qText: string, nextBookmark?: string, signal?: AbortSignal) => {
      const clean = qText.trim() || 'Poster Minimalist';
      const isAppend = Boolean(nextBookmark);
      if (isAppend) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const params = new URLSearchParams({ q: clean });
        if (nextBookmark) params.set('bookmark', nextBookmark);

        const res = await fetch(`/api/pinterest?${params.toString()}`, { signal });
        const data: PinterestSearchResponse = await res.json();
        const nextUrl = data.officialSearchUrl || stateRef.current.officialUrl;

        if (!res.ok || !data.ok) {
          throw new Error(
            data.error ||
              'Pinterest membatasi framing/feed sementara. Buka situs resmi di tab baru.'
          );
        }

        const prevPins = stateRef.current.pins;
        const mergedPins = isAppend
          ? [...prevPins, ...data.pins.filter((p) => !prevPins.some((e) => e.id === p.id))]
          : data.pins.slice(0, 30);

        onStateChange({
          ...stateRef.current,
          query: qText,
          pins: mergedPins,
          bookmark: data.bookmark,
          hasMore: Boolean(data.hasMore && data.bookmark),
          officialUrl: nextUrl,
          loadedOnce: true,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(
          err?.message ||
            'Tidak dapat memuat feed Pinterest saat ini. Buka situs resmi di tab baru.'
        );
        if (!isAppend) {
          onStateChange({
            ...stateRef.current,
            pins: [],
            hasMore: false,
          });
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [onStateChange]
  );

  useEffect(() => {
    if (stateRef.current.loadedOnce) return;
    const controller = new AbortController();
    void loadPins(stateRef.current.query, undefined, controller.signal);
    return () => controller.abort();
  }, [loadPins]);

  const openPinPopup = (pin: PinterestPinItem) => {
    setModalTarget({
      kind: 'pinterest',
      pin,
      contextPins: state.pins,
      queryContext: state.query,
    });
  };

  const toolbar = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void loadPins(state.query);
      }}
      className="flex items-center gap-1.5"
    >
      <div className={`relative ${isSingleView ? 'w-52 sm:w-64 md:w-72' : 'flex-1 min-w-0'}`}>
        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={state.query}
          onChange={(e) => onStateChange({ ...state, query: e.target.value })}
          placeholder="Cari inspirasi visual..."
          className="w-full h-8 pl-8 pr-2.5 rounded-md bg-zinc-100/80 dark:bg-zinc-900 border border-transparent focus:border-[#1E3A8A]/70 dark:focus:border-blue-400/70 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none transition-colors"
        />
      </div>
      <button
        type="submit"
        className="px-3 h-8 rounded-md bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-medium shrink-0 cursor-pointer transition-colors"
      >
        Cari
      </button>
    </form>
  );

  return (
    <>
      <HubPanelShell
        id="pinterest"
        title="Pinterest Inspiration"
        icon={<ImageIcon className="w-3.5 h-3.5" />}
        externalUrl={state.officialUrl}
        loading={loading}
        error={error}
        isSingleView={isSingleView}
        toolbar={toolbar}
        onRefresh={() => void loadPins(state.query)}
        onMaximizeToggle={onMaximizeToggle}
      >
        {loading && state.pins.length === 0 ? (
          <div
            className={
              isSingleView
                ? 'columns-2 sm:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6 gap-3 space-y-3'
                : 'columns-2 sm:columns-3 gap-2.5 space-y-2.5'
            }
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div
                key={i}
                className={`break-inside-avoid rounded-lg bg-zinc-100 dark:bg-zinc-800/60 animate-pulse ${
                  i % 3 === 0 ? 'aspect-[3/4]' : i % 2 === 0 ? 'aspect-[4/5]' : 'aspect-square'
                }`}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Authentic Borderless Masonry Waterfall */}
            <div
              className={
                isSingleView
                  ? 'columns-2 sm:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6 gap-3.5 space-y-3.5'
                  : 'columns-2 sm:columns-3 gap-2.5 space-y-2.5'
              }
            >
              {state.pins.map((pin) => (
                <article
                  key={pin.id}
                  onClick={() => openPinPopup(pin)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openPinPopup(pin);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className="group break-inside-avoid cursor-zoom-in focus:outline-none"
                >
                  <div
                    className="relative w-full overflow-hidden rounded-lg transition-transform duration-200 group-hover:scale-[1.01]"
                    style={{
                      backgroundColor: pin.dominantColor || '#18181b',
                      aspectRatio: `${pin.width} / ${pin.height}`,
                    }}
                  >
                    <img
                      src={pin.imageThumb}
                      alt={pin.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-full object-cover select-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end justify-between p-2.5">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/60 shrink-0"
                        style={{ backgroundColor: pin.dominantColor }}
                        title={pin.dominantColor}
                      />
                      <span className="w-7 h-7 rounded-full bg-white/90 text-zinc-950 flex items-center justify-center">
                        <ZoomIn className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>

                  <p className="mt-1.5 px-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate">
                    {pin.title}
                  </p>
                </article>
              ))}
            </div>

            {state.hasMore && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadPins(state.query, state.bookmark)}
                  className="px-4 py-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {loadingMore ? 'Memuat...' : 'Muat Pin Lainnya'}
                </button>
              </div>
            )}
          </div>
        )}
      </HubPanelShell>

      <HubImageDetailModal
        target={modalTarget}
        onClose={() => setModalTarget(null)}
        onSelectTarget={(next) => setModalTarget(next)}
      />
    </>
  );
}
