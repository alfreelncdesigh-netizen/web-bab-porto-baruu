import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Layers,
  Search,
  Copy,
  Check,
  ExternalLink,
  X,
  ShieldCheck,
  Palette,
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

interface CosmosPanelProps {
  state: CosmosPanelState;
  onStateChange: (next: CosmosPanelState) => void;
  isSingleView: boolean;
  onMaximizeToggle: () => void;
}

const COLOR_FAMILIES: Array<{ value: CosmosColorFamily; label: string }> = [
  { value: 'All', label: 'Semua Warna' },
  { value: 'Blue', label: 'Biru' },
  { value: 'Earth', label: 'Earth Tone' },
  { value: 'Red', label: 'Merah' },
  { value: 'Green', label: 'Hijau' },
  { value: 'Orange', label: 'Oranye' },
  { value: 'Yellow', label: 'Kuning' },
  { value: 'Purple', label: 'Ungu' },
  { value: 'Monochrome', label: 'Monokrom' },
  { value: 'Neutral', label: 'Neutral' },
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

const EXPLORE_PALETTE_SWATCHES = [
  { hex: '#F0EEE9', label: 'Cloud Dancer' },
  { hex: '#A47764', label: 'Mocha Earth' },
  { hex: '#1E3A8A', label: 'Cobalt' },
  { hex: '#D92638', label: 'Signal Red' },
  { hex: '#14532D', label: 'Forest' },
  { hex: '#111113', label: 'Obsidian' },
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
  const [error, setError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [modalTarget, setModalTarget] = useState<HubImageModalTarget | null>(null);

  // Verified Pantone Color of the Year data from /api/pantone
  const [verifiedCoty, setVerifiedCoty] = useState<PantoneCotyEntry[]>([]);
  const [selectedCotyYear, setSelectedCotyYear] = useState<number | null>(null);
  const [cotyExpanded, setCotyExpanded] = useState<boolean>(isSingleView);
  const [cotyUserToggled, setCotyUserToggled] = useState(false);

  useEffect(() => {
    if (!cotyUserToggled) {
      setCotyExpanded(isSingleView);
    }
  }, [isSingleView, cotyUserToggled]);

  const stateRef = useRef(state);
  stateRef.current = state;
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadCosmos = useCallback(
    async (
      qVal: string,
      hexVal: string,
      famVal: CosmosColorFamily,
      charVal: CosmosVisualCharacter,
      signal?: AbortSignal
    ) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (qVal.trim()) params.set('q', qVal.trim());
        if (hexVal.trim()) params.set('hex', hexVal.trim());
        if (famVal !== 'All') params.set('colorFamily', famVal);
        if (charVal !== 'All') params.set('character', charVal);

        const res = await fetch(`/api/cosmos?${params.toString()}`, { signal });
        if (!res.ok) throw new Error(`Gagal memuat referensi Cosmos (${res.status})`);
        const data: CosmosSearchResponse = await res.json();
        onStateChange({
          ...stateRef.current,
          query: qVal,
          hexFilter: hexVal,
          colorFamily: famVal,
          character: charVal,
          items: Array.isArray(data.items) ? data.items : [],
          officialUrl: data.officialSearchUrl || stateRef.current.officialUrl,
          loadedOnce: true,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Gagal memuat panel Cosmos Design Finder.');
      } finally {
        setLoading(false);
      }
    },
    [onStateChange]
  );

  // Initial poster load
  useEffect(() => {
    if (stateRef.current.loadedOnce) return;
    const controller = new AbortController();
    void loadCosmos(
      stateRef.current.query,
      stateRef.current.hexFilter,
      stateRef.current.colorFamily,
      stateRef.current.character,
      controller.signal
    );
    return () => controller.abort();
  }, [loadCosmos]);

  // Fetch verified Pantone Color of the Year data live
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/pantone', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.coty)) return;
        // Display only entries verified live against pantone.com
        const verifiedOnly = (data.coty as PantoneCotyEntry[]).filter((c) => c.liveSynced);
        setVerifiedCoty(verifiedOnly);
        if (verifiedOnly.length > 0) {
          setSelectedCotyYear(verifiedOnly[0].year);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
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
    if (immediate) {
      void loadCosmos(nextQ, nextHex, nextFam, nextChar);
    } else {
      debounceRef.current = setTimeout(() => {
        void loadCosmos(nextQ, nextHex, nextFam, nextChar);
      }, 180);
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedText(val);
    setTimeout(() => setCopiedText((p) => (p === val ? null : p)), 1200);
  };

  const activeCoty = useMemo(() => {
    if (verifiedCoty.length === 0) return null;
    return verifiedCoty.find((c) => c.year === selectedCotyYear) || verifiedCoty[0];
  }, [verifiedCoty, selectedCotyYear]);

  const openCosmosPopup = (item: CosmosPosterReference) => {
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
          placeholder="Cari poster atau kode warna..."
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
        aria-label="Filter keluarga warna poster Cosmos"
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

      <label
        className="flex items-center gap-1.5 px-2 h-8 rounded-md bg-zinc-100/80 dark:bg-zinc-900 cursor-pointer shrink-0"
        title="Filter poster berdasarkan HEX"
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
          aria-label="Filter warna Cosmos"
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
        title="Cosmos Design Finder"
        icon={<Layers className="w-3.5 h-3.5" />}
        externalUrl={state.officialUrl}
        loading={loading}
        error={error}
        isSingleView={isSingleView}
        toolbar={toolbar}
        onRefresh={() =>
          void loadCosmos(state.query, state.hexFilter, state.colorFamily, state.character)
        }
        onMaximizeToggle={onMaximizeToggle}
      >
        <div className="space-y-6">
          {/* Quick Color Palette Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono text-zinc-500 mr-1 flex items-center gap-1">
                <Palette className="w-3 h-3" /> Palet:
              </span>
              {EXPLORE_PALETTE_SWATCHES.map((sw) => {
                const active = state.hexFilter === sw.hex;
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    onClick={() =>
                      handleFilterChange(
                        state.query,
                        active ? '' : sw.hex,
                        'All',
                        state.character,
                        true
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E3A8A] text-white'
                        : 'bg-zinc-100/80 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/20"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <span>{sw.label}</span>
                  </button>
                );
              })}
            </div>

            {activeCoty && (
              <button
                type="button"
                onClick={() => {
                  setCotyUserToggled(true);
                  setCotyExpanded((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#1E3A8A] dark:text-blue-400 hover:underline cursor-pointer"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/20"
                  style={{ backgroundColor: activeCoty.hex }}
                />
                <span>
                  {cotyExpanded
                    ? 'Ringkas Color of the Year'
                    : `Color of the Year ${activeCoty.year}: ${activeCoty.name}`}
                </span>
              </button>
            )}
          </div>

          {/* Dedicated COLOR OF THE YEAR Showcase (Verified from pantone.com) */}
          {cotyExpanded && (
            <section
              aria-label="Color of the Year"
              className="rounded-xl overflow-hidden bg-zinc-50/80 dark:bg-[#101014] border border-zinc-200/70 dark:border-zinc-800/80"
            >
              {activeCoty ? (
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  {/* Visual Color Swatch Block */}
                  <div
                    className="lg:col-span-4 p-5 flex flex-col justify-between min-h-[150px]"
                    style={{
                      backgroundColor: activeCoty.hex,
                      color: isLightHex(activeCoty.hex) ? '#18181B' : '#FFFFFF',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-[0.16em] opacity-80">
                        COLOR OF THE YEAR
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono opacity-85">
                        <ShieldCheck className="w-3 h-3" />
                        <span>Pantone {activeCoty.year}</span>
                      </span>
                    </div>

                    <div className="mt-4">
                      <div className="text-[11px] font-mono opacity-75">
                        PANTONE {activeCoty.code}
                      </div>
                      <h3 className="text-xl sm:text-2xl font-bold tracking-tight">
                        {activeCoty.name}
                      </h3>
                    </div>
                  </div>

                  {/* Metadata, Digital Conversion Specs, Philosophy & Application */}
                  <div className="lg:col-span-8 p-4 sm:p-5 flex flex-col justify-between gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {verifiedCoty.map((entry) => (
                          <button
                            key={entry.year}
                            type="button"
                            onClick={() => setSelectedCotyYear(entry.year)}
                            className={`px-2.5 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                              entry.year === activeCoty.year
                                ? 'bg-[#1E3A8A] text-white'
                                : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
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
                        <span>Sumber Resmi Pantone.com</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                      {activeCoty.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      {/* Digital Approximations (Clearly Labeled) */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono">
                        {[
                          { label: 'HEX', value: activeCoty.hex },
                          {
                            label: 'RGB',
                            value: `${activeCoty.rgb.r}, ${activeCoty.rgb.g}, ${activeCoty.rgb.b}`,
                          },
                          {
                            label: 'CMYK',
                            value: `${activeCoty.cmyk.c}/${activeCoty.cmyk.m}/${activeCoty.cmyk.y}/${activeCoty.cmyk.k}`,
                          },
                        ].map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => handleCopy(item.value)}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:border-[#1E3A8A] cursor-pointer"
                            title={`Salin ${item.label}`}
                          >
                            <span className="text-zinc-400">{item.label}</span>
                            <span>{copiedText === item.value ? 'Disalin' : item.value}</span>
                            {copiedText === item.value ? (
                              <Check className="w-2.5 h-2.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-2.5 h-2.5 opacity-45" />
                            )}
                          </button>
                        ))}
                      </div>

                      {/* Harmonious Palette + Match Poster Action */}
                      <div className="flex items-center gap-1.5">
                        {activeCoty.paletteHexes.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              handleFilterChange(state.query, hex, 'All', state.character, true)
                            }
                            className="w-5 h-5 rounded-full border border-black/15 hover:scale-110 transition-transform cursor-pointer"
                            style={{ backgroundColor: hex }}
                            title={`Cari referensi desain dengan warna ${hex}`}
                            aria-label={`Cari referensi warna ${hex}`}
                          />
                        ))}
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
                          className="ml-1 px-2.5 py-1 rounded bg-[#1E3A8A] hover:bg-blue-800 text-white text-[11px] font-medium cursor-pointer transition-colors"
                        >
                          Inspirasi Warna Ini
                        </button>
                      </div>
                    </div>

                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      Catatan: Kode {activeCoty.code} berasal dari pengumuman resmi Pantone; nilai
                      HEX/RGB/CMYK di atas adalah konversi pendekatan digital untuk tampilan layar.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  <span>
                    COLOR OF THE YEAR: Data resmi pantone.com belum terverifikasi pada sesi ini.
                  </span>
                  <a
                    href="https://www.pantone.com/color-of-the-year"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1E3A8A] dark:text-blue-400 font-medium hover:underline"
                  >
                    <span>Kunjungi Halaman Resmi Pantone</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </section>
          )}

          {/* Editorial Masonry Visual Gallery */}
          <div
            className={
              isSingleView
                ? 'columns-2 sm:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6 gap-4 space-y-4'
                : 'columns-2 xl:columns-3 gap-3 space-y-3'
            }
          >
            {state.items.map((item) => (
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

                  <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/70 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-white/90 truncate">
                      {item.character}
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
            ))}
          </div>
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
