import { useState, useEffect, useCallback, useRef } from 'react';
import { Palette, Search, Copy, Check, X, ExternalLink, Loader2 } from 'lucide-react';
import HubPanelShell from './HubPanelShell';
import type { PantoneColorEntry, PantoneLiveDetail } from '../../../api/_lib/pantoneService';
import type { PantonePanelState } from './hubTypes';

interface PantonePanelProps {
  state: PantonePanelState;
  onStateChange: (next: PantonePanelState) => void;
  isSingleView: boolean;
  onMaximizeToggle: () => void;
}

const FAMILIES = [
  'All',
  'Blue',
  'Brown',
  'Neutral',
  'Red',
  'Green',
  'Orange',
  'Yellow',
  'Purple',
  'Pink',
];

export default function PantonePanel({
  state,
  onStateChange,
  isSingleView,
  onMaximizeToggle,
}: PantonePanelProps) {
  const [loading, setLoading] = useState(!state.loadedOnce);
  const [error, setError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const [selectedSwatch, setSelectedSwatch] = useState<PantoneColorEntry | null>(null);
  const [liveDetail, setLiveDetail] = useState<PantoneLiveDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadOverview = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/pantone', { signal });
        if (!res.ok) throw new Error(`Gagal memuat Pantone (${res.status})`);
        const data = await res.json();
        onStateChange({
          ...stateRef.current,
          coty: Array.isArray(data.coty) ? data.coty.slice(0, 4) : [],
          swatches: Array.isArray(data.finder?.items) ? data.finder.items : [],
          loadedOnce: true,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Gagal terhubung ke referensi warna Pantone.');
      } finally {
        setLoading(false);
      }
    },
    [onStateChange]
  );

  const searchColors = useCallback(
    async (qVal: string, famVal: string, sysVal: string, hexVal: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ mode: 'finder' });
        if (qVal.trim()) params.set('q', qVal.trim());
        if (famVal !== 'All') params.set('family', famVal);
        if (sysVal !== 'All') params.set('system', sysVal);
        if (hexVal.trim()) params.set('hex', hexVal.trim());

        const res = await fetch(`/api/pantone?${params.toString()}`, { signal });
        if (!res.ok) throw new Error(`Gagal mencari warna Pantone (${res.status})`);
        const data = await res.json();
        onStateChange({
          ...stateRef.current,
          swatches: Array.isArray(data.items) ? data.items : [],
          loadedOnce: true,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Gagal memfilter katalog warna Pantone.');
      } finally {
        setLoading(false);
      }
    },
    [onStateChange]
  );

  useEffect(() => {
    if (stateRef.current.loadedOnce) return;
    const controller = new AbortController();
    void loadOverview(controller.signal);
    return () => controller.abort();
  }, [loadOverview]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  useEffect(() => {
    if (!selectedSwatch) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedSwatch(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSwatch]);

  const triggerFilter = (
    nextQuery: string,
    nextFamily: string,
    nextSystem: string,
    nextHex: string,
    immediate = false
  ) => {
    onStateChange({
      ...state,
      query: nextQuery,
      family: nextFamily,
      system: nextSystem,
      matchHex: nextHex,
    });
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const run = () => {
      if (!nextQuery.trim() && nextFamily === 'All' && nextSystem === 'All' && !nextHex.trim()) {
        void loadOverview();
      } else {
        void searchColors(nextQuery, nextFamily, nextSystem, nextHex);
      }
    };
    if (immediate) {
      run();
    } else {
      debounceRef.current = setTimeout(run, 180);
    }
  };

  const inspectSwatch = async (swatch: PantoneColorEntry) => {
    setSelectedSwatch(swatch);
    setLiveDetail(null);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/pantone?mode=lookup&code=${encodeURIComponent(swatch.slug)}`);
      if (res.ok) {
        const data: PantoneLiveDetail = await res.json();
        setLiveDetail(data);
      }
    } catch {
      // keep local swatch fallback
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCopy = (value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedText(value);
    setTimeout(() => setCopiedText((p) => (p === value ? null : p)), 1200);
  };

  const officialUrl = state.query.trim()
    ? `https://www.pantone.com/color-finder?q=${encodeURIComponent(state.query.trim())}`
    : 'https://www.pantone.com/color-finder';

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className={`relative ${isSingleView ? 'w-44 sm:w-56' : 'flex-1 min-w-[130px]'}`}>
        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={state.query}
          onChange={(e) =>
            triggerFilter(e.target.value, state.family, state.system, state.matchHex)
          }
          placeholder="Cari kode PMS / nama..."
          className="w-full h-8 pl-8 pr-2.5 rounded-md bg-zinc-100/80 dark:bg-zinc-900 border border-transparent focus:border-[#1E3A8A]/70 dark:focus:border-blue-400/70 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none transition-colors"
        />
      </div>

      <select
        value={state.family}
        onChange={(e) => triggerFilter(state.query, e.target.value, state.system, '', true)}
        aria-label="Filter keluarga warna Pantone"
        className="h-8 px-2 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
      >
        {FAMILIES.map((fam) => (
          <option key={fam} value={fam}>
            {fam === 'All' ? 'Semua Warna' : fam}
          </option>
        ))}
      </select>

      {isSingleView && (
        <select
          value={state.system}
          onChange={(e) =>
            triggerFilter(state.query, state.family, e.target.value, state.matchHex, true)
          }
          aria-label="Filter sistem Pantone"
          className="h-8 px-2 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
        >
          <option value="All">Semua Sistem</option>
          <option value="Graphics">PMS Graphics</option>
          <option value="Fashion">Fashion TCX</option>
        </select>
      )}

      <label
        className="flex items-center gap-1.5 px-2 h-8 rounded-md bg-zinc-100/80 dark:bg-zinc-900 cursor-pointer shrink-0"
        title="Cocokkan warna HEX"
      >
        <input
          type="color"
          value={state.matchHex || '#1E3A8A'}
          onChange={(e) =>
            triggerFilter(state.query, 'All', state.system, e.target.value.toUpperCase(), true)
          }
          className="w-4 h-4 rounded border-0 bg-transparent p-0 cursor-pointer"
          aria-label="Pilih warna Pantone"
        />
        <span className="text-[10px] font-mono text-zinc-600 dark:text-zinc-300">
          {state.matchHex || 'HEX'}
        </span>
      </label>

      {(state.query || state.family !== 'All' || state.system !== 'All' || state.matchHex) && (
        <button
          type="button"
          onClick={() => triggerFilter('', 'All', 'All', '', true)}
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
        id="pantone"
        title="Pantone Color Explorer"
        icon={<Palette className="w-3.5 h-3.5" />}
        externalUrl={officialUrl}
        loading={loading}
        error={error}
        isSingleView={isSingleView}
        toolbar={toolbar}
        onRefresh={() =>
          state.query || state.family !== 'All' || state.system !== 'All' || state.matchHex
            ? void searchColors(state.query, state.family, state.system, state.matchHex)
            : void loadOverview()
        }
        onMaximizeToggle={onMaximizeToggle}
      >
        <div className="space-y-4">
          {/* Clean Large Swatch Catalog Grid */}
          <div
            className={`grid gap-3 ${
              isSingleView
                ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7'
                : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'
            }`}
          >
            {state.swatches.map((swatch) => (
              <div
                key={swatch.code}
                className="group flex flex-col rounded-lg overflow-hidden bg-zinc-50/70 dark:bg-zinc-900/50 transition-transform duration-150 hover:-translate-y-0.5"
              >
                <button
                  type="button"
                  onClick={() => void inspectSwatch(swatch)}
                  className={`${
                    isSingleView ? 'h-24 sm:h-28' : 'h-16 sm:h-20'
                  } w-full relative cursor-pointer focus:outline-none text-left`}
                  style={{ backgroundColor: swatch.hex }}
                  title={`Lihat spesifikasi ${swatch.code}`}
                >
                  {typeof swatch.matchPercent === 'number' && (
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">
                      {swatch.matchPercent}%
                    </span>
                  )}
                </button>

                <div className="p-2.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                        PANTONE {swatch.code}
                      </div>
                      <button
                        type="button"
                        onClick={() => void inspectSwatch(swatch)}
                        className="text-xs font-semibold text-zinc-950 dark:text-white truncate block text-left hover:text-[#1E3A8A] dark:hover:text-blue-400 cursor-pointer w-full"
                      >
                        {swatch.name}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                    <button
                      type="button"
                      onClick={() => handleCopy(swatch.hex)}
                      className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      title={`Salin ${swatch.hex}`}
                    >
                      {copiedText === swatch.hex ? (
                        <Check className="w-2.5 h-2.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-2.5 h-2.5 opacity-60" />
                      )}
                      <span>{swatch.hex}</span>
                    </button>
                    <span className="tabular-nums opacity-75">
                      R{swatch.rgb.r} G{swatch.rgb.g} B{swatch.rgb.b}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </HubPanelShell>

      {/* In-Panel Pantone Swatch Inspector Popup */}
      {selectedSwatch && (
        <div
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-5"
          onClick={() => setSelectedSwatch(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Detail warna ${selectedSwatch.code}`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg rounded-t-xl sm:rounded-xl overflow-hidden bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 shadow-2xl"
          >
            <div
              className="h-36 sm:h-44 w-full relative p-4 flex items-end justify-between"
              style={{ backgroundColor: selectedSwatch.hex }}
            >
              <button
                type="button"
                onClick={() => setSelectedSwatch(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                aria-label="Tutup detail warna"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="px-2.5 py-1 rounded bg-black/70 text-white text-xs font-mono">
                PANTONE {selectedSwatch.code}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-zinc-950 dark:text-white">
                    {selectedSwatch.name}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {selectedSwatch.system} · {selectedSwatch.library}
                  </p>
                </div>
                <a
                  href={selectedSwatch.pantoneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-[#1E3A8A] shrink-0"
                >
                  <span>pantone.com</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                {[
                  { label: 'HEX (Digital)', val: selectedSwatch.hex },
                  {
                    label: 'RGB',
                    val: `${selectedSwatch.rgb.r}, ${selectedSwatch.rgb.g}, ${selectedSwatch.rgb.b}`,
                  },
                  {
                    label: 'CMYK',
                    val: `${selectedSwatch.cmyk.c}/${selectedSwatch.cmyk.m}/${selectedSwatch.cmyk.y}/${selectedSwatch.cmyk.k}`,
                  },
                ].map((spec) => (
                  <button
                    key={spec.label}
                    type="button"
                    onClick={() => handleCopy(spec.val)}
                    className="p-2.5 rounded-md bg-zinc-50 dark:bg-zinc-900 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <span className="block text-[10px] text-zinc-400">{spec.label}</span>
                    <span className="font-semibold text-zinc-950 dark:text-white flex items-center justify-between gap-1 mt-0.5">
                      <span className="truncate">{spec.val}</span>
                      {copiedText === spec.val ? (
                        <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 opacity-40 shrink-0" />
                      )}
                    </span>
                  </button>
                ))}
              </div>

              {detailLoading ? (
                <div className="flex items-center gap-2 text-xs text-zinc-500 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memuat harmoni Pantone...</span>
                </div>
              ) : (
                liveDetail?.harmonies &&
                liveDetail.harmonies.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-mono text-zinc-500 uppercase">
                      Color Harmonies
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {liveDetail.harmonies.slice(0, 6).map((h) => (
                        <a
                          key={h.code}
                          href={h.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-100 dark:bg-zinc-900 text-[11px] text-zinc-700 dark:text-zinc-300 hover:text-[#1E3A8A]"
                        >
                          {h.hex && (
                            <span
                              className="w-3 h-3 rounded-xs border border-black/15"
                              style={{ backgroundColor: h.hex }}
                            />
                          )}
                          <span>{h.name || h.code}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
