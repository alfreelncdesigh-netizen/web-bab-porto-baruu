import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Layers,
  Search,
  Copy,
  Check,
  ExternalLink,
  X,
  Palette,
  Bookmark,
  BookmarkCheck,
  Clock,
  Info,
} from 'lucide-react';
import HubPanelShell from './HubPanelShell';
import HubImageDetailModal, { type HubImageModalTarget } from './HubImageDetailModal';
import CosmosPosterArtwork from '../CosmosPosterArtwork';
import type {
  CosmosColorFamily,
  CosmosPosterReference,
  CosmosSearchResponse,
  CosmosVisualCharacter,
} from '../../../api/_lib/cosmosService';
import type { PantoneCotyEntry } from '../../../api/_lib/pantoneService';
import type { CosmosPanelState } from './hubTypes';
import {
  getCachedHubResponse,
  loadHubPreferences,
  recordHubSearch,
  recordRecentlyViewed,
  setCachedHubResponse,
  toggleHubFavorite,
} from './hubPreferences';

interface CosmosPanelProps {
  state: CosmosPanelState;
  onStateChange: (next: CosmosPanelState) => void;
  isSingleView: boolean;
  onMaximizeToggle: () => void;
}

// All 12 required color families
const COLOR_FAMILIES: Array<{ value: CosmosColorFamily; label: string; dotHex?: string }> = [
  { value: 'All', label: 'Semua 12 Warna' },
  { value: 'Blue', label: 'Blue', dotHex: '#1D4ED8' },
  { value: 'Red', label: 'Red', dotHex: '#D92638' },
  { value: 'Green', label: 'Green', dotHex: '#14532D' },
  { value: 'Yellow', label: 'Yellow', dotHex: '#FACC15' },
  { value: 'Purple', label: 'Purple', dotHex: '#5B21B6' },
  { value: 'Orange', label: 'Orange', dotHex: '#F25C2A' },
  { value: 'Pink', label: 'Pink', dotHex: '#E11D48' },
  { value: 'Brown', label: 'Brown', dotHex: '#6E473B' },
  { value: 'Earth Tone', label: 'Earth Tone', dotHex: '#B4533C' },
  { value: 'Neutral', label: 'Neutral', dotHex: '#E7E2DA' },
  { value: 'Pastel', label: 'Pastel', dotHex: '#F4A6C1' },
  { value: 'Monochrome', label: 'Monochrome', dotHex: '#111113' },
];

const CHARACTERS: Array<{ value: CosmosVisualCharacter; label: string }> = [
  { value: 'All', label: 'Semua Gaya' },
  { value: 'Swiss Grid', label: 'Swiss Grid' },
  { value: 'Minimalist', label: 'Minimalist' },
  { value: 'Editorial', label: 'Editorial' },
  { value: 'Typography', label: 'Typography' },
  { value: 'Poster Art', label: 'Poster Art' },
  { value: 'Brutalist', label: 'Brutalist' },
  { value: 'Packaging', label: 'Packaging' },
  { value: 'Monochrome', label: 'Monochrome' },
];

const COLOR_QUICK_CHIPS: Array<{ family: CosmosColorFamily; label: string; hex: string }> = [
  { family: 'Blue', label: 'Blue', hex: '#1E3A8A' },
  { family: 'Red', label: 'Red', hex: '#D92638' },
  { family: 'Green', label: 'Green', hex: '#14532D' },
  { family: 'Yellow', label: 'Yellow', hex: '#FACC15' },
  { family: 'Purple', label: 'Purple', hex: '#5B21B6' },
  { family: 'Orange', label: 'Orange', hex: '#F25C2A' },
  { family: 'Pink', label: 'Pink', hex: '#E11D48' },
  { family: 'Brown', label: 'Brown', hex: '#6E473B' },
  { family: 'Earth Tone', label: 'Earth Tone', hex: '#B4533C' },
  { family: 'Neutral', label: 'Neutral', hex: '#E7E2DA' },
  { family: 'Pastel', label: 'Pastel', hex: '#F4A6C1' },
  { family: 'Monochrome', label: 'Mono', hex: '#111113' },
];

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

export default function CosmosPanel({
  state,
  onStateChange,
  isSingleView,
  onMaximizeToggle,
}: CosmosPanelProps) {
  const [loading, setLoading] = useState(!state.loadedOnce);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [modalTarget, setModalTarget] = useState<HubImageModalTarget | null>(null);
  const [recentQueries, setRecentQueries] = useState<string[]>(
    () => loadHubPreferences().recentSearches.cosmos
  );
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(
    () =>
      new Set(
        loadHubPreferences()
          .favorites.filter((f) => f.platform === 'cosmos')
          .map((f) => f.id)
      )
  );

  // Public Historical Color of the Year reference toggle
  const [cotyList, setCotyList] = useState<PantoneCotyEntry[]>([]);
  const [selectedCotyYear, setSelectedCotyYear] = useState<number | null>(null);
  const [cotyExpanded, setCotyExpanded] = useState<boolean>(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeControllerRef = useRef<AbortController | null>(null);

  const loadCosmos = useCallback(
    async (
      qVal: string,
      hexVal: string,
      famVal: CosmosColorFamily,
      charVal: CosmosVisualCharacter,
      offsetVal = 0
    ) => {
      const isAppend = offsetVal > 0;
      const params = new URLSearchParams({ limit: '12', offset: String(offsetVal) });
      if (qVal.trim()) params.set('q', qVal.trim());
      if (hexVal.trim()) params.set('hex', hexVal.trim());
      if (famVal !== 'All') params.set('colorFamily', famVal);
      if (charVal !== 'All') params.set('character', charVal);

      const cacheKey = `cosmos:${params.toString()}`;
      if (!isAppend) {
        const cached = getCachedHubResponse<CosmosSearchResponse>(cacheKey);
        if (cached) {
          onStateChange({
            ...stateRef.current,
            query: qVal,
            hexFilter: hexVal,
            colorFamily: famVal,
            character: charVal,
            items: Array.isArray(cached.items) ? cached.items : [],
            total: Number(cached.total || 0),
            hasMore: Boolean(cached.hasMore),
            officialUrl: cached.officialSearchUrl || stateRef.current.officialUrl,
            apiStatus: cached.apiStatus || 'unconfirmed_api',
            statusMessage: cached.statusMessage,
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
        const res = await fetch(`/api/cosmos?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Gagal memuat referensi Cosmos (${res.status})`);
        const data: CosmosSearchResponse = await res.json();
        setCachedHubResponse(cacheKey, data);

        const incoming = Array.isArray(data.items) ? data.items : [];
        const prevItems = stateRef.current.items;
        const merged = isAppend
          ? [...prevItems, ...incoming.filter((it) => !prevItems.some((p) => p.id === it.id))]
          : incoming;

        onStateChange({
          ...stateRef.current,
          query: qVal,
          hexFilter: hexVal,
          colorFamily: famVal,
          character: charVal,
          items: merged,
          total: Number(data.total || merged.length),
          hasMore: Boolean(data.hasMore),
          officialUrl: data.officialSearchUrl || stateRef.current.officialUrl,
          apiStatus: data.apiStatus || 'unconfirmed_api',
          statusMessage: data.statusMessage,
          loadedOnce: true,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Gagal memuat panel Cosmos Design Finder.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [onStateChange]
  );

  useEffect(() => {
    if (!stateRef.current.loadedOnce) {
      void loadCosmos(
        stateRef.current.query,
        stateRef.current.hexFilter,
        stateRef.current.colorFamily,
        stateRef.current.character,
        0
      );
    }
    return () => {
      activeControllerRef.current?.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [loadCosmos]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/pantone', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.coty)) return;
        const list = data.coty as PantoneCotyEntry[];
        setCotyList(list);
        if (list.length > 0) setSelectedCotyYear(list[0].year);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const handleFilterChange = (
    nextQ: string,
    nextHex: string,
    nextFam: CosmosColorFamily,
    nextChar: CosmosVisualCharacter,
    immediate = false
  ) => {
    onStateChange({
      ...state,
      query: nextQ,
      hexFilter: nextHex,
      colorFamily: nextFam,
      character: nextChar,
    });
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const run = () => {
      if (nextQ.trim()) {
        const updated = recordHubSearch('cosmos', nextQ.trim());
        setRecentQueries(updated.recentSearches.cosmos);
      }
      void loadCosmos(nextQ, nextHex, nextFam, nextChar, 0);
    };
    if (immediate) {
      run();
    } else {
      debounceRef.current = setTimeout(run, 220);
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedText(val);
    setTimeout(() => setCopiedText((p) => (p === val ? null : p)), 1200);
  };

  const handleToggleFavorite = (item: CosmosPosterReference) => {
    const { prefs } = toggleHubFavorite({
      id: item.id,
      platform: 'cosmos',
      label: item.title,
      sublabel: `${item.colorFamily} · ${item.dominantHex}`,
      hex: item.dominantHex,
      url: item.cosmosSearchUrl,
    });
    setFavoriteIds(
      new Set(prefs.favorites.filter((f) => f.platform === 'cosmos').map((f) => f.id))
    );
  };

  const activeCoty = useMemo(() => {
    if (cotyList.length === 0) return null;
    return cotyList.find((c) => c.year === selectedCotyYear) || cotyList[0];
  }, [cotyList, selectedCotyYear]);

  const openCosmosPopup = (item: CosmosPosterReference) => {
    recordRecentlyViewed({
      id: item.id,
      platform: 'cosmos',
      label: item.title,
      hex: item.dominantHex,
    });
    setModalTarget({
      kind: 'cosmos',
      item,
      contextItems: state.items,
    });
  };

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className={`relative ${isSingleView ? 'w-44 sm:w-56' : 'flex-1 min-w-[130px]'}`}>
        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={state.query}
          onChange={(e) =>
            handleFilterChange(e.target.value, state.hexFilter, state.colorFamily, state.character)
          }
          placeholder="Cari poster, tema, atau warna..."
          className="w-full h-8 pl-8 pr-2.5 rounded-md bg-zinc-100/80 dark:bg-zinc-900 border border-transparent focus:border-[#1E3A8A]/70 dark:focus:border-blue-400/70 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none transition-colors"
        />
      </div>

      <select
        value={state.colorFamily}
        onChange={(e) =>
          handleFilterChange(
            state.query,
            '',
            e.target.value as CosmosColorFamily,
            state.character,
            true
          )
        }
        aria-label="Filter 12 keluarga warna Cosmos"
        className="h-8 px-2 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
      >
        {COLOR_FAMILIES.map((fam) => (
          <option key={fam.value} value={fam.value}>
            {fam.label}
          </option>
        ))}
      </select>

      {isSingleView && (
        <select
          value={state.character}
          onChange={(e) =>
            handleFilterChange(
              state.query,
              state.hexFilter,
              state.colorFamily,
              e.target.value as CosmosVisualCharacter,
              true
            )
          }
          aria-label="Filter gaya visual Cosmos"
          className="h-8 px-2 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
        >
          {CHARACTERS.map((ch) => (
            <option key={ch.value} value={ch.value}>
              {ch.label}
            </option>
          ))}
        </select>
      )}

      {/* Color Picker + Typed HEX Support */}
      <label
        className="flex items-center gap-1.5 px-2 h-8 rounded-md bg-zinc-100/80 dark:bg-zinc-900 cursor-pointer shrink-0"
        title="Pilih warna HEX untuk mencocokkan komposisi"
      >
        <input
          type="color"
          value={state.hexFilter || '#1E3A8A'}
          onChange={(e) =>
            handleFilterChange(
              state.query,
              e.target.value.toUpperCase(),
              'All',
              state.character,
              true
            )
          }
          className="w-4 h-4 rounded border-0 bg-transparent p-0 cursor-pointer"
          aria-label="Color picker Cosmos"
        />
        <span className="text-[10px] font-mono text-zinc-600 dark:text-zinc-300">
          {state.hexFilter || 'HEX'}
        </span>
      </label>

      {(state.query || state.hexFilter || state.colorFamily !== 'All' || state.character !== 'All') && (
        <button
          type="button"
          onClick={() => handleFilterChange('', '', 'All', 'All', true)}
          className="h-8 px-2 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
          title="Reset filter"
          aria-label="Reset filter"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <>
      <HubPanelShell
        id="cosmos"
        title="Cosmos Visual & Color"
        icon={<Layers className="w-3.5 h-3.5" />}
        externalUrl={state.officialUrl}
        loading={loading}
        error={error}
        isSingleView={isSingleView}
        toolbar={toolbar}
        onRefresh={() =>
          void loadCosmos(state.query, state.hexFilter, state.colorFamily, state.character, 0)
        }
        onMaximizeToggle={onMaximizeToggle}
      >
        <div className="space-y-4">
          {/* Honest Adapter Status + Direct Cosmos.so Link */}
          {state.apiStatus !== 'official_api' && (
            <div className="rounded-lg bg-zinc-50/80 dark:bg-zinc-900/40 border border-zinc-200/70 dark:border-zinc-800/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-blue-400 shrink-0" />
                <span>
                  {state.statusMessage ||
                    'Studi Komposisi Warna Internal (Simulasi Lokal). Akses API resmi Cosmos.so belum aktif.'}
                </span>
              </p>
              <a
                href={state.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline shrink-0"
              >
                <span>Eksplor di cosmos.so</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          {/* 12 Color Filter Chips */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono text-zinc-500 mr-0.5 flex items-center gap-1">
                <Palette className="w-3 h-3" /> Warna:
              </span>
              {COLOR_QUICK_CHIPS.map((chip) => {
                const active = state.colorFamily === chip.family;
                return (
                  <button
                    key={chip.family}
                    type="button"
                    onClick={() =>
                      handleFilterChange(
                        state.query,
                        '',
                        active ? 'All' : chip.family,
                        state.character,
                        true
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E3A8A] text-white'
                        : 'bg-zinc-100/80 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/20"
                      style={{ backgroundColor: chip.hex }}
                    />
                    <span>{chip.label}</span>
                  </button>
                );
              })}
            </div>

            {activeCoty && (
              <button
                type="button"
                onClick={() => setCotyExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/20"
                  style={{ backgroundColor: activeCoty.hex }}
                />
                <span>
                  {cotyExpanded
                    ? 'Tutup Color of the Year'
                    : `Color of the Year (${activeCoty.year})`}
                </span>
              </button>
            )}
          </div>

          {/* Recent Searches */}
          {recentQueries.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-zinc-400">
                <Clock className="w-3 h-3" /> Terakhir:
              </span>
              {recentQueries.map((rq) => (
                <button
                  key={rq}
                  type="button"
                  onClick={() =>
                    handleFilterChange(rq, state.hexFilter, state.colorFamily, state.character, true)
                  }
                  className="px-2 py-0.5 rounded bg-zinc-100/80 dark:bg-zinc-900 text-[10.5px] text-zinc-600 dark:text-zinc-300 hover:text-[#1E3A8A] cursor-pointer"
                >
                  {rq}
                </button>
              ))}
            </div>
          )}

          {/* Color of the Year Quick Showcase */}
          {cotyExpanded && activeCoty && (
            <section
              aria-label="Referensi Color of the Year"
              className="rounded-xl overflow-hidden bg-zinc-50/80 dark:bg-[#101014] border border-zinc-200/70 dark:border-zinc-800/80"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12">
                <div
                  className="lg:col-span-4 p-4 flex flex-col justify-between min-h-[120px]"
                  style={{
                    backgroundColor: activeCoty.hex,
                    color: isLightHex(activeCoty.hex) ? '#18181B' : '#FFFFFF',
                  }}
                >
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] opacity-80">
                    Referensi Historis {activeCoty.year}
                  </div>
                  <div className="mt-3">
                    <div className="text-[11px] font-mono opacity-80">{activeCoty.code}</div>
                    <h3 className="text-lg font-bold tracking-tight">{activeCoty.name}</h3>
                  </div>
                </div>

                <div className="lg:col-span-8 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {cotyList.map((entry) => (
                        <button
                          key={entry.year}
                          type="button"
                          onClick={() => setSelectedCotyYear(entry.year)}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                            entry.year === activeCoty.year
                              ? 'bg-[#1E3A8A] text-white'
                              : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {entry.year}
                        </button>
                      ))}
                    </div>
                    <a
                      href={activeCoty.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline"
                    >
                      <span>pantone.com</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    {activeCoty.description}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(activeCoty.hex)}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 text-[11px] font-mono cursor-pointer"
                    >
                      <span>HEX {copiedText === activeCoty.hex ? 'Disalin' : activeCoty.hex}</span>
                      {copiedText === activeCoty.hex ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3 opacity-50" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleFilterChange(
                          state.query,
                          activeCoty.hex,
                          'All',
                          state.character,
                          true
                        )
                      }
                      className="px-2.5 py-1 rounded bg-[#1E3A8A] hover:bg-blue-800 text-white text-[11px] font-medium cursor-pointer"
                    >
                      Cocokkan Komposisi
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Editorial Masonry Visual Gallery */}
          {state.items.length === 0 && !loading ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Belum ada komposisi studi lokal yang cocok dengan filter tersebut.
              </p>
              <a
                href={state.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1E3A8A] text-white text-xs font-medium"
              >
                <span>Cari langsung di Cosmos.so</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className={
                  isSingleView
                    ? 'columns-2 sm:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6 gap-4 space-y-4'
                    : 'columns-2 xl:columns-3 gap-3 space-y-3'
                }
              >
                {state.items.map((item) => {
                  const saved = favoriteIds.has(item.id);
                  return (
                    <article
                      key={item.id}
                      onClick={() => openCosmosPopup(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openCosmosPopup(item);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className="group break-inside-avoid cursor-zoom-in focus:outline-none"
                    >
                      <div
                        className="relative w-full overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-950 transition-transform duration-200 group-hover:scale-[1.01]"
                        style={{ aspectRatio: item.aspectRatio }}
                      >
                        <CosmosPosterArtwork composition={item.composition} />

                        {typeof item.matchPercent === 'number' && (
                          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono">
                            {item.matchPercent}%
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFavorite(item);
                          }}
                          className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/65 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer"
                          aria-label={saved ? 'Hapus dari favorit' : 'Simpan komposisi'}
                        >
                          {saved ? (
                            <BookmarkCheck className="w-3 h-3 text-blue-300" />
                          ) : (
                            <Bookmark className="w-3 h-3" />
                          )}
                        </button>

                        <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/70 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono text-white/90 truncate">
                            {item.colorFamily}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {item.paletteHexes.slice(0, 3).map((hex) => (
                              <span
                                key={hex}
                                className="w-2.5 h-2.5 rounded-full border border-white/50"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="mt-1.5 px-0.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {item.title}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                          {item.dominantHex}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>

              {state.hasMore && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() =>
                      void loadCosmos(
                        state.query,
                        state.hexFilter,
                        state.colorFamily,
                        state.character,
                        state.items.length
                      )
                    }
                    className="px-4 py-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {loadingMore ? 'Memuat...' : `Muat Lainnya (${state.items.length}/${state.total})`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </HubPanelShell>

      <HubImageDetailModal
        target={modalTarget}
        onClose={() => setModalTarget(null)}
        onSelectTarget={(next) => setModalTarget(next)}
      />
    </>
  );
}
