import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  ExternalLink,
  Copy,
  Check,
  X,
  RefreshCw,
  SlidersHorizontal,
  Layers,
} from 'lucide-react';
import type {
  CosmosColorFamily,
  CosmosPosterReference,
  CosmosSearchResponse,
  CosmosVisualCharacter,
} from '../../api/_lib/cosmosService';
import CosmosPosterArtwork from './CosmosPosterArtwork';

const COLOR_PRESETS: Array<{ label: string; hex: string; family: CosmosColorFamily }> = [
  { label: 'Semua', hex: '', family: 'All' },
  { label: 'Cobalt Blue', hex: '#1E3A8A', family: 'Blue' },
  { label: 'Klein Blue', hex: '#0047BB', family: 'Blue' },
  { label: 'Terracotta', hex: '#B4533C', family: 'Earth' },
  { label: 'Mocha Earth', hex: '#A47764', family: 'Earth' },
  { label: 'Signal Red', hex: '#D92638', family: 'Red' },
  { label: 'Forest Green', hex: '#14532D', family: 'Green' },
  { label: 'Signal Yellow', hex: '#FACC15', family: 'Yellow' },
  { label: 'Monochrome', hex: '#111113', family: 'Monochrome' },
];

const CHARACTERS: CosmosVisualCharacter[] = [
  'All',
  'Minimalist',
  'Editorial',
  'Swiss Grid',
  'Typography',
  'Poster Art',
  'Brutalist',
  'Packaging',
  'Monochrome',
];

export default function CosmosPage() {
  const [query, setQuery] = useState('');
  const [colorFamily, setColorFamily] = useState<CosmosColorFamily>('All');
  const [character, setCharacter] = useState<CosmosVisualCharacter>('All');
  const [hexFilter, setHexFilter] = useState('');
  const [pickerHex, setPickerHex] = useState('#1E3A8A');
  const [items, setItems] = useState<CosmosPosterReference[]>([]);
  const [officialSearchUrl, setOfficialSearchUrl] = useState('https://www.cosmos.so/explore');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<CosmosPosterReference | null>(null);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  const fetchReferences = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        if (colorFamily !== 'All') params.set('colorFamily', colorFamily);
        if (character !== 'All') params.set('character', character);
        if (hexFilter.trim()) params.set('hex', hexFilter.trim());

        const res = await fetch(`/api/cosmos?${params.toString()}`, { signal });
        if (!res.ok) throw new Error(`Gagal memuat referensi Cosmos (${res.status})`);
        const data: CosmosSearchResponse = await res.json();
        setItems(Array.isArray(data.items) ? data.items : []);
        if (data.officialSearchUrl) setOfficialSearchUrl(data.officialSearchUrl);
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Gagal memuat katalog referensi poster Cosmos.');
      } finally {
        setLoading(false);
      }
    },
    [query, colorFamily, character, hexFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchReferences(controller.signal);
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchReferences]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedItem) setSelectedItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem]);

  const handleCopyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex).catch(() => {});
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex((prev) => (prev === hex ? null : prev)), 1500);
  };

  return (
    <section className="min-h-screen py-6 sm:py-10 relative">
      <div className="w-full max-w-[1600px] mx-auto px-5 sm:px-8 md:px-10 lg:px-14">
        {/* Clean Editorial Header */}
        <div className="flex flex-col gap-5 pb-6 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#1E3A8A] dark:text-blue-400 mb-2">
                Cosmos Design Finder · Color &amp; Visual Reference
              </p>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.08]">
                Cosmos Color Explorer
              </h1>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
                Temukan referensi poster, tata letak editorial, dan karakter desain grafis berdasarkan palet warna dominan serta kode HEX.
              </p>
            </div>

            <a
              href={officialSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold transition-colors w-fit shrink-0 whitespace-nowrap"
            >
              <span>Buka di Cosmos.so</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Search & Color Matching Bar */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari karakter poster atau warna (contoh: poster minimalis berwarna biru, swiss grid, earth tone)..."
                className="w-full h-11 pl-10 pr-9 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-blue-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* HEX Color Picker Matcher */}
            <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 h-11">
              <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                Cocokkan Warna:
              </span>
              <input
                type="color"
                value={pickerHex}
                onChange={(e) => {
                  const next = e.target.value.toUpperCase();
                  setPickerHex(next);
                  setHexFilter(next);
                  setColorFamily('All');
                }}
                className="w-7 h-7 rounded border border-zinc-300 dark:border-zinc-700 cursor-pointer bg-transparent p-0"
                aria-label="Pilih warna HEX"
              />
              <input
                type="text"
                value={hexFilter}
                onChange={(e) => setHexFilter(e.target.value.toUpperCase())}
                placeholder="#1E3A8A"
                maxLength={7}
                className="w-20 bg-transparent text-xs font-mono text-zinc-900 dark:text-white focus:outline-none uppercase"
              />
              {hexFilter && (
                <button
                  type="button"
                  onClick={() => setHexFilter('')}
                  className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  aria-label="Reset filter HEX"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Color Swatch Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 mr-1">
              Warna:
            </span>
            {COLOR_PRESETS.map((preset) => {
              const active =
                preset.hex === ''
                  ? !hexFilter && colorFamily === 'All'
                  : hexFilter.toUpperCase() === preset.hex || colorFamily === preset.family && !hexFilter;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    if (preset.hex === '') {
                      setHexFilter('');
                      setColorFamily('All');
                    } else {
                      setPickerHex(preset.hex);
                      setHexFilter(preset.hex);
                      setColorFamily('All');
                    }
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                      : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  {preset.hex && (
                    <span
                      className="w-3 h-3 rounded-xs border border-black/15 shrink-0"
                      style={{ backgroundColor: preset.hex }}
                    />
                  )}
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>

          {/* Character Style Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 mr-1.5">
              Karakter Visual:
            </span>
            {CHARACTERS.map((char) => {
              const active = character === char;
              return (
                <button
                  key={char}
                  type="button"
                  onClick={() => setCharacter(char)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-zinc-950 dark:border-white'
                      : 'bg-transparent text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  {char}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results Meta */}
        <div className="flex items-center justify-between py-4 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="font-mono tabular-nums">
            {loading ? 'Memuat referensi poster...' : `${items.length} referensi poster ditemukan`}
            {hexFilter ? ` · Kecocokan terhadap ${hexFilter}` : ''}
          </div>
          <button
            type="button"
            onClick={() => void fetchReferences()}
            className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {/* Error State */}
        {error && (
          <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchReferences()}
                className="px-3 py-1.5 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
              >
                Coba Lagi
              </button>
              <a
                href={officialSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
              >
                Buka Cosmos.so
              </a>
            </div>
          </div>
        )}

        {/* Grid of Poster References */}
        {!loading && items.length === 0 ? (
          <div className="py-16 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
            <Layers className="w-8 h-8 text-zinc-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Belum ada referensi lokal yang cocok dengan kombinasi filter ini.
            </p>
            <p className="text-xs text-zinc-500 mt-1 mb-4">
              Coba reset filter atau telusuri langsung di situs resmi Cosmos.so dengan kata kunci yang sama.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setColorFamily('All');
                  setCharacter('All');
                  setHexFilter('');
                }}
                className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                Reset Filter
              </button>
              <a
                href={officialSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold"
              >
                <span>Buka Cosmos.so</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {items.map((item) => (
              <article
                key={item.id}
                className="group bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden flex flex-col hover:border-[#1E3A8A]/60 dark:hover:border-blue-500/60 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="relative w-full aspect-[3/4] overflow-hidden bg-zinc-100 dark:bg-zinc-950 cursor-pointer text-left"
                >
                  <CosmosPosterArtwork
                    composition={item.composition}
                    className="transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  {typeof item.matchPercent === 'number' && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-zinc-950/85 text-white text-[10px] font-mono tabular-nums">
                      {item.matchPercent}% match
                    </span>
                  )}
                </button>

                <div className="p-3.5 flex flex-col gap-2.5 flex-1">
                  <div>
                    <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                      {item.character} · {item.colorFamily}
                    </div>
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-white mt-0.5 line-clamp-1">
                      {item.title}
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                      {item.subtitle}
                    </p>
                  </div>

                  {/* Interactive Color Swatch Strip */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 mt-auto">
                    <div className="flex items-center gap-1">
                      {item.paletteHexes.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => handleCopyHex(hex)}
                          title={`Salin ${hex}`}
                          className="w-5 h-5 rounded-xs border border-black/15 cursor-pointer hover:scale-110 transition-transform"
                          style={{ backgroundColor: hex }}
                          aria-label={`Salin warna ${hex}`}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyHex(item.dominantHex)}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-600 dark:text-zinc-300 hover:text-[#1E3A8A] dark:hover:text-blue-400 cursor-pointer"
                    >
                      {copiedHex === item.dominantHex ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{item.dominantHex}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Poster Reference Inspector Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="w-full max-w-3xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-[0.95fr_1.05fr] max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-zinc-100 dark:bg-zinc-950 p-5 flex items-center justify-center">
              <div className="w-full max-w-[280px] aspect-[3/4] shadow-lg overflow-hidden rounded-lg border border-black/10">
                <CosmosPosterArtwork composition={selectedItem.composition} />
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#1E3A8A] dark:text-blue-400">
                      {selectedItem.character} · {selectedItem.colorFamily}
                    </p>
                    <h3 className="text-xl font-bold text-zinc-950 dark:text-white mt-1">
                      {selectedItem.title}
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      {selectedItem.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                    aria-label="Tutup detail"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Palet Warna (Klik untuk Salin HEX)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {selectedItem.paletteHexes.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => handleCopyHex(hex)}
                        className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-4 h-4 rounded-xs border border-black/15"
                            style={{ backgroundColor: hex }}
                          />
                          <span className="text-xs font-mono text-zinc-900 dark:text-zinc-100">
                            {hex}
                          </span>
                        </div>
                        {copiedHex === hex ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-zinc-400" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 text-xs border-t border-zinc-100 dark:border-zinc-800 pt-3">
                  <div>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">Tipografi: </span>
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {selectedItem.typographyPairing}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">Struktur Grid: </span>
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {selectedItem.gridSpec}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">Catatan Desain: </span>
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {selectedItem.usageNote}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                <a
                  href={selectedItem.cosmosSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                >
                  <span>Cari Serupa di Cosmos.so</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setHexFilter(selectedItem.dominantHex);
                    setSelectedItem(null);
                  }}
                  className="px-3.5 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Filter Warna Ini
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
