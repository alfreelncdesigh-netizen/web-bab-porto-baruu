import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  Image as ImageIcon,
  ZoomIn,
  ExternalLink,
  Clock,
  Bookmark,
  BookmarkCheck,
  ShieldCheck,
  ArrowUpRight,
} from 'lucide-react';
import HubPanelShell from './HubPanelShell';
import HubImageDetailModal, { type HubImageModalTarget } from './HubImageDetailModal';
import type {
  PinterestPinItem,
  PinterestSearchResponse,
} from '../../../api/_lib/pinterestService';
import type { PinterestPanelState } from './hubTypes';
import {
  getCachedHubResponse,
  loadHubPreferences,
  recordHubSearch,
  recordRecentlyViewed,
  setCachedHubResponse,
  toggleHubFavorite,
} from './hubPreferences';

interface PinterestPanelProps {
  state: PinterestPanelState;
  onStateChange: (next: PinterestPanelState) => void;
  isSingleView: boolean;
  onMaximizeToggle: () => void;
}

const DEFAULT_CATEGORIES = [
  {
    label: 'Poster Minimalist',
    query: 'poster graphic design minimalist',
    officialUrl: 'https://www.pinterest.com/search/pins/?q=poster%20graphic%20design%20minimalist',
  },
  {
    label: 'Swiss Typography',
    query: 'swiss typography poster grid',
    officialUrl: 'https://www.pinterest.com/search/pins/?q=swiss%20typography%20poster%20grid',
  },
  {
    label: 'Editorial Layout',
    query: 'editorial magazine spread layout',
    officialUrl: 'https://www.pinterest.com/search/pins/?q=editorial%20magazine%20spread%20layout',
  },
  {
    label: 'Brand Identity',
    query: 'modern brand identity packaging',
    officialUrl: 'https://www.pinterest.com/search/pins/?q=modern%20brand%20identity%20packaging',
  },
  {
    label: 'Packaging Design',
    query: 'minimalist packaging design bottle box',
    officialUrl: 'https://www.pinterest.com/search/pins/?q=minimalist%20packaging%20design%20bottle%20box',
  },
  {
    label: '3D & Motion',
    query: '3d chrome typography poster motion',
    officialUrl: 'https://www.pinterest.com/search/pins/?q=3d%20chrome%20typography%20poster%20motion',
  },
];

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
  const [recentQueries, setRecentQueries] = useState<string[]>(
    () => loadHubPreferences().recentSearches.pinterest
  );
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(
    () =>
      new Set(
        loadHubPreferences()
          .favorites.filter((f) => f.platform === 'pinterest')
          .map((f) => f.id)
      )
  );

  const stateRef = useRef(state);
  stateRef.current = state;
  const activeControllerRef = useRef<AbortController | null>(null);

  const loadPins = useCallback(
    async (qText: string, nextBookmark?: string, recordHistory = false) => {
      const clean = qText.trim() || 'Poster Minimalist';
      const isAppend = Boolean(nextBookmark);

      if (recordHistory) {
        const updatedPrefs = recordHubSearch('pinterest', clean);
        setRecentQueries(updatedPrefs.recentSearches.pinterest);
      }

      const params = new URLSearchParams({ q: clean });
      if (nextBookmark) params.set('bookmark', nextBookmark);
      const cacheKey = `pinterest:${params.toString()}`;

      if (!isAppend) {
        const cached = getCachedHubResponse<PinterestSearchResponse>(cacheKey);
        if (cached) {
          onStateChange({
            ...stateRef.current,
            query: qText,
            pins: cached.pins.slice(0, 30),
            bookmark: cached.bookmark,
            hasMore: Boolean(cached.hasMore && cached.bookmark),
            officialUrl: cached.officialSearchUrl || stateRef.current.officialUrl,
            apiStatus: cached.apiStatus || 'pending_approval',
            oauthConfigured: Boolean(cached.oauthConfigured),
            appIdConfigured: Boolean(cached.appIdConfigured),
            oauthUrl: cached.oauthUrl,
            statusMessage: cached.statusMessage,
            categories:
              Array.isArray(cached.categories) && cached.categories.length > 0
                ? cached.categories
                : DEFAULT_CATEGORIES,
            loadedOnce: true,
          });
          setLoading(false);
          setError(null);
          return;
        }
      }

      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
      const controller = new AbortController();
      activeControllerRef.current = controller;

      if (isAppend) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const res = await fetch(`/api/pinterest?${params.toString()}`, {
          signal: controller.signal,
        });
        const data: PinterestSearchResponse = await res.json();
        const nextUrl =
          data.officialSearchUrl ||
          `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(clean)}`;

        if (!res.ok || !data.ok) {
          throw new Error(
            data.error ||
              'Pinterest API tidak dapat dijangkau saat ini. Gunakan tautan pencarian resmi Pinterest.'
          );
        }

        setCachedHubResponse(cacheKey, data);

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
          apiStatus: data.apiStatus || 'pending_approval',
          oauthConfigured: Boolean(data.oauthConfigured),
          appIdConfigured: Boolean(data.appIdConfigured),
          oauthUrl: data.oauthUrl,
          statusMessage: data.statusMessage,
          categories:
            Array.isArray(data.categories) && data.categories.length > 0
              ? data.categories
              : DEFAULT_CATEGORIES,
          loadedOnce: true,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(
          err?.message ||
            'Tidak dapat memuat respons Pinterest saat ini. Buka pencarian resmi di tab baru.'
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [onStateChange]
  );

  useEffect(() => {
    if (!stateRef.current.loadedOnce) {
      void loadPins(stateRef.current.query);
    }
    return () => {
      activeControllerRef.current?.abort();
    };
  }, [loadPins]);

  const openPinPopup = (pin: PinterestPinItem) => {
    recordRecentlyViewed({
      id: pin.id,
      platform: 'pinterest',
      label: pin.title,
      hex: pin.dominantColor,
    });
    setModalTarget({
      kind: 'pinterest',
      pin,
      contextPins: state.pins,
      queryContext: state.query,
    });
  };

  const handleToggleFavoriteQuery = (queryText: string) => {
    const clean = queryText.trim();
    if (!clean) return;
    const { prefs } = toggleHubFavorite({
      id: `pin-query:${clean.toLowerCase()}`,
      platform: 'pinterest',
      label: clean,
      sublabel: 'Pencarian Resmi Pinterest',
      url: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(clean)}`,
    });
    setFavoriteIds(
      new Set(prefs.favorites.filter((f) => f.platform === 'pinterest').map((f) => f.id))
    );
  };

  const handleToggleFavoritePin = (pin: PinterestPinItem) => {
    const { prefs } = toggleHubFavorite({
      id: pin.id,
      platform: 'pinterest',
      label: pin.title,
      sublabel: pin.pinnerName,
      hex: pin.dominantColor,
      url: pin.pinUrl,
    });
    setFavoriteIds(
      new Set(prefs.favorites.filter((f) => f.platform === 'pinterest').map((f) => f.id))
    );
  };

  const officialSearchHref = `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(
    state.query.trim() || 'poster graphic design'
  )}`;
  const queryFavId = `pin-query:${(state.query.trim() || 'Poster Minimalist').toLowerCase()}`;
  const isQuerySaved = favoriteIds.has(queryFavId);

  const toolbar = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void loadPins(state.query, undefined, true);
      }}
      className="flex flex-wrap items-center gap-1.5"
    >
      <div className={`relative ${isSingleView ? 'w-48 sm:w-64' : 'flex-1 min-w-[140px]'}`}>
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

      <button
        type="button"
        onClick={() => handleToggleFavoriteQuery(state.query)}
        className={`h-8 w-8 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
          isQuerySaved
            ? 'bg-blue-50 dark:bg-blue-950/50 text-[#1E3A8A] dark:text-blue-400'
            : 'bg-zinc-100/80 dark:bg-zinc-900 text-zinc-500 hover:text-zinc-950 dark:hover:text-white'
        }`}
        title={isQuerySaved ? 'Hapus dari favorit' : 'Simpan kueri ke favorit'}
        aria-label={isQuerySaved ? 'Hapus kueri dari favorit' : 'Simpan kueri ke favorit'}
      >
        {isQuerySaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
      </button>

      {state.apiStatus === 'pending_approval' && (
        <a
          href={officialSearchHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-[#1E3A8A] dark:hover:text-blue-400 transition-colors"
        >
          <span>Buka di Pinterest</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </form>
  );

  const categories = state.categories.length > 0 ? state.categories : DEFAULT_CATEGORIES;

  return (
    <>
      <HubPanelShell
        id="pinterest"
        title="Pinterest Inspiration"
        icon={<ImageIcon className="w-3.5 h-3.5" />}
        externalUrl={officialSearchHref}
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
                ? 'columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-3 space-y-3'
                : 'columns-2 sm:columns-3 gap-2.5 space-y-2.5'
            }
          >
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className={`break-inside-avoid rounded-lg bg-zinc-100 dark:bg-zinc-800/60 animate-pulse ${
                  i % 2 === 0 ? 'aspect-[4/5]' : 'aspect-[3/4]'
                }`}
              />
            ))}
          </div>
        ) : state.apiStatus === 'official_api' && state.pins.length > 0 ? (
          <div className="space-y-5">
            {/* Live Official API v5 Masonry */}
            <div
              className={
                isSingleView
                  ? 'columns-2 sm:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6 gap-3.5 space-y-3.5'
                  : 'columns-2 sm:columns-3 gap-2.5 space-y-2.5'
              }
            >
              {state.pins.map((pin) => {
                const saved = favoriteIds.has(pin.id);
                return (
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
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleFavoritePin(pin);
                            }}
                            className="w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                            aria-label="Simpan Pin ke favorit"
                          >
                            {saved ? (
                              <BookmarkCheck className="w-3.5 h-3.5 text-blue-300" />
                            ) : (
                              <Bookmark className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span className="w-7 h-7 rounded-full bg-white/90 text-zinc-950 flex items-center justify-center">
                            <ZoomIn className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </div>
                    </div>

                    <p className="mt-1.5 px-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate">
                      {pin.title}
                    </p>
                  </article>
                );
              })}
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
        ) : (
          /* Honest Pending Trial Access Official Search & Category Workspace */
          <div className="space-y-5">
            {/* Transparent Official API Readiness Notice */}
            <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-blue-400 shrink-0" />
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#1E3A8A] dark:text-blue-400">
                    Pinterest API v5 · Menunggu Trial Access
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {state.statusMessage ||
                    'Feed otomatis dalam panel siap aktif segera setelah persetujuan Trial Access dan token server tersedia. Gunakan tautan pencarian resmi Pinterest di bawah.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {state.oauthUrl && (
                  <a
                    href={state.oauthUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <span>OAuth Siap</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <a
                  href={officialSearchHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                >
                  <span>Cari &ldquo;{state.query.trim() || 'Poster Minimalist'}&rdquo;</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Recent Searches (Non-PII Local History) */}
            {recentQueries.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-400 mr-1">
                  <Clock className="w-3 h-3" /> Terakhir:
                </span>
                {recentQueries.map((rq) => (
                  <a
                    key={rq}
                    href={`https://www.pinterest.com/search/pins/?q=${encodeURIComponent(rq)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onStateChange({ ...state, query: rq })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-[11px] text-zinc-700 dark:text-zinc-300 hover:text-[#1E3A8A] dark:hover:text-blue-400 transition-colors"
                  >
                    <span>{rq}</span>
                    <ArrowUpRight className="w-2.5 h-2.5 opacity-60" />
                  </a>
                ))}
              </div>
            )}

            {/* Curated Official Search Categories Grid */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                  Kategori Pencarian Resmi Pinterest
                </span>
                <span className="text-[10px] font-mono text-zinc-400">
                  Direct to pinterest.com
                </span>
              </div>

              <div
                className={`grid gap-2.5 ${
                  isSingleView
                    ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
                    : 'grid-cols-2 sm:grid-cols-3'
                }`}
              >
                {categories.map((cat) => (
                  <a
                    key={cat.label}
                    href={cat.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      const next = recordHubSearch('pinterest', cat.query);
                      setRecentQueries(next.recentSearches.pinterest);
                      onStateChange({ ...state, query: cat.label, officialUrl: cat.officialUrl });
                    }}
                    className="group p-3 rounded-lg bg-zinc-50/80 dark:bg-zinc-900/50 border border-zinc-200/70 dark:border-zinc-800/70 hover:border-[#1E3A8A]/60 dark:hover:border-blue-400/60 transition-colors flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#1E3A8A] dark:group-hover:text-blue-400">
                        {cat.label}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-[#1E3A8A] dark:group-hover:text-blue-400 shrink-0" />
                    </div>
                    <span className="text-[10.5px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                      {cat.query}
                    </span>
                  </a>
                ))}
              </div>
            </div>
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
