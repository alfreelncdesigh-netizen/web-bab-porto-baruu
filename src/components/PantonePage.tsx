import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Palette,
  Search,
  Copy,
  Check,
  ExternalLink,
  X,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import type {
  PantoneColorEntry,
  PantoneCotyEntry,
  PantoneLiveDetail,
} from '../../api/_lib/pantoneService';

interface PantoneOverviewResponse {
  coty: PantoneCotyEntry[];
  liveSyncedCount: number;
  source: string;
  finder: {
    items: PantoneColorEntry[];
    families: string[];
    totalCatalog: number;
    matchedHex?: string;
  };
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  if (clean.length < 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  // Relative perceptual luminance
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68;
}

export default function PantonePage() {
  const [activeTab, setActiveTab] = useState<'coty' | 'finder'>('coty');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Color of the Year state
  const [cotyList, setCotyList] = useState<PantoneCotyEntry[]>([]);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [liveSyncedCount, setLiveSyncedCount] = useState<number>(0);

  // Color Finder state
  const [allColors, setAllColors] = useState<PantoneColorEntry[]>([]);
  const [finderResults, setFinderResults] = useState<PantoneColorEntry[]>([]);
  const [families, setFamilies] = useState<string[]>([
    'All',
    'Red',
    'Orange',
    'Yellow',
    'Green',
    'Blue',
    'Purple',
    'Pink',
    'Brown',
    'Neutral',
  ]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFamily, setSelectedFamily] = useState('All');
  const [selectedSystem, setSelectedSystem] = useState('All');
  const [matchHex, setMatchHex] = useState('');
  const [pickerHex, setPickerHex] = useState('#A47764');
  const [finderLoading, setFinderLoading] = useState(false);

  // Detail modal & copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<PantoneColorEntry | null>(null);
  const [liveDetail, setLiveDetail] = useState<PantoneLiveDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/pantone');
      if (!res.ok) throw new Error(`Gagal memuat data Pantone (${res.status})`);
      const data: PantoneOverviewResponse = await res.json();
      setCotyList(Array.isArray(data.coty) ? data.coty : []);
      setLiveSyncedCount(Number(data.liveSyncedCount || 0));
      if (data.coty?.[0]?.year) {
        setSelectedYear(data.coty[0].year);
      }
      if (data.finder) {
        setAllColors(data.finder.items || []);
        setFinderResults(data.finder.items || []);
        if (Array.isArray(data.finder.families) && data.finder.families.length > 0) {
          setFamilies(data.finder.families);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal terhubung ke layanan data Pantone.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  // Run server-backed Find Pantone Colours query whenever filters/HEX change
  useEffect(() => {
    if (allColors.length === 0 && !searchQuery && selectedFamily === 'All' && selectedSystem === 'All' && !matchHex) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setFinderLoading(true);
      try {
        const params = new URLSearchParams({ mode: 'finder' });
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (selectedFamily !== 'All') params.set('family', selectedFamily);
        if (selectedSystem !== 'All') params.set('system', selectedSystem);
        if (matchHex.trim()) params.set('hex', matchHex.trim());

        const res = await fetch(`/api/pantone?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const json = await res.json();
          setFinderResults(Array.isArray(json.items) ? json.items : []);
        }
      } catch (e: any) {
        if (e?.name !== 'AbortError') {
          // fallback filter locally if offline
        }
      } finally {
        setFinderLoading(false);
      }
    }, 160);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, selectedFamily, selectedSystem, matchHex, allColors.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedColor) {
        setSelectedColor(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedColor]);

  const activeCoty = useMemo(
    () => cotyList.find((c) => c.year === selectedYear) || cotyList[0] || null,
    [cotyList, selectedYear]
  );

  const handleCopy = (label: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(label);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === label ? null : prev));
    }, 1600);
  };

  const openPantoneColorModal = async (color: PantoneColorEntry) => {
    setSelectedColor(color);
    setLiveDetail(null);
    setLoadingDetail(true);
    try {
      const res = await fetch(
        `/api/pantone?mode=lookup&code=${encodeURIComponent(color.slug || color.code)}`
      );
      if (res.ok) {
        const detail: PantoneLiveDetail = await res.json();
        setLiveDetail(detail);
      }
    } catch {
      // Optional live detail enrichment
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleJumpToFinderFromCoty = (code: string, hex: string) => {
    setActiveTab('finder');
    setSearchQuery('');
    setSelectedFamily('All');
    setSelectedSystem('All');
    setMatchHex(hex);
    setPickerHex(hex);
    const match = allColors.find((c) => c.code.toLowerCase() === code.toLowerCase());
    if (match) {
      openPantoneColorModal(match);
    }
  };

  return (
    <section className="min-h-screen py-6 sm:py-10 relative">
      <div className="w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-10 lg:px-14 xl:px-18">
        {/* Top Studio Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-zinc-200/80 dark:border-zinc-800/80">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400 mb-2">
              <Palette className="w-3.5 h-3.5" />
              <span>Terintegrasi Pantone.com</span>
              {liveSyncedCount > 0 && (
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  · Live Sync
                </span>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.1]">
              Pantone Color Studio
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Switcher Tabs */}
            <div className="inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setActiveTab('coty')}
                className={`px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-[13px] font-semibold transition-all cursor-pointer ${
                  activeTab === 'coty'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-black shadow-2xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white'
                }`}
              >
                Color of the Year
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('finder')}
                className={`px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-[13px] font-semibold transition-all cursor-pointer ${
                  activeTab === 'finder'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-black shadow-2xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white'
                }`}
              >
                Find Pantone Colours
              </button>
            </div>

            <a
              href={
                activeTab === 'coty'
                  ? activeCoty?.officialUrl || 'https://www.pantone.com/color-of-the-year'
                  : 'https://www.pantone.com/color-finder'
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
            >
              <span>Pantone.com</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Loading / Error State */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-500">
            <div className="w-7 h-7 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs sm:text-sm font-medium">
              Menyinkronkan data warna dari pantone.com...
            </span>
          </div>
        ) : error ? (
          <div className="my-8 p-5 rounded-2xl bg-red-500/10 border border-red-500/25 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <p className="text-xs sm:text-sm text-red-700 dark:text-red-300 font-medium">{error}</p>
            <button
              type="button"
              onClick={loadOverview}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer hover:bg-red-700"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
            </button>
          </div>
        ) : activeTab === 'coty' ? (
          /* ================================================================
             TAB 1: COLOR OF THE YEAR
             ================================================================ */
          <div className="pt-6 sm:pt-8 space-y-8">
            {/* Year Selector Strip */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {cotyList.map((item) => {
                const isSelected = item.year === (activeCoty?.year || 2026);
                return (
                  <button
                    key={item.year}
                    type="button"
                    onClick={() => setSelectedYear(item.year)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-all shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-black dark:border-white'
                        : 'bg-zinc-50 dark:bg-zinc-900/70 text-zinc-700 dark:text-zinc-300 border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15 dark:border-white/25 shrink-0"
                      style={{ backgroundColor: item.hex }}
                    />
                    <span className="tabular-nums">{item.year}</span>
                  </button>
                );
              })}
            </div>

            {/* Main Spotlight Card */}
            {activeCoty && (
              <motion.div
                key={activeCoty.year}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch"
              >
                {/* Left: Iconic Pantone Swatch Card */}
                <div className="lg:col-span-5 flex flex-col rounded-3xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-[#111113] shadow-sm">
                  <div className="relative flex-1 min-h-[260px] sm:min-h-[340px] flex flex-col justify-between p-6">
                    {activeCoty.secondaryColor ? (
                      <div className="absolute inset-0 grid grid-cols-2">
                        <div style={{ backgroundColor: activeCoty.hex }} />
                        <div style={{ backgroundColor: activeCoty.secondaryColor.hex }} />
                      </div>
                    ) : (
                      <div
                        className="absolute inset-0"
                        style={{ backgroundColor: activeCoty.hex }}
                      />
                    )}
                    <div className="relative z-10 flex items-center justify-between">
                      <span
                        className={`text-[11px] font-mono uppercase tracking-[0.16em] font-bold px-2.5 py-1 rounded-lg backdrop-blur-md ${
                          isLightHex(activeCoty.hex)
                            ? 'bg-black/8 text-zinc-900'
                            : 'bg-white/15 text-white'
                        }`}
                      >
                        Color of the Year {activeCoty.year}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('coty-hex-chip', activeCoty.hex)}
                        className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg backdrop-blur-md cursor-pointer transition-transform active:scale-95 ${
                          isLightHex(activeCoty.hex)
                            ? 'bg-black/8 text-zinc-900 hover:bg-black/15'
                            : 'bg-white/15 text-white hover:bg-white/25'
                        }`}
                      >
                        {copiedKey === 'coty-hex-chip' ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{activeCoty.hex}</span>
                      </button>
                    </div>
                  </div>

                  {/* Classic White/Dark Pantone Spec Label Footer */}
                  <div className="p-6 sm:p-7 bg-white dark:bg-[#141416] border-t border-zinc-200/70 dark:border-zinc-800">
                    <div className="text-xs font-extrabold tracking-[0.18em] uppercase text-zinc-950 dark:text-white mb-1">
                      PANTONE<sup className="text-[8px] ml-0.5">®</sup>
                    </div>
                    <div className="text-xl sm:text-2xl font-bold text-zinc-950 dark:text-white tracking-tight">
                      {activeCoty.code}
                    </div>
                    <div className="text-base sm:text-lg font-medium text-zinc-600 dark:text-zinc-300 mt-0.5">
                      {activeCoty.name}
                    </div>
                  </div>
                </div>

                {/* Right: Specs, Official Description, Harmonies Palette */}
                <div className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-8 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#111113]">
                  <div className="space-y-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-2 font-mono">
                        <span>EDISI {activeCoty.year}</span>
                        {activeCoty.liveSynced && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                            · Tersinkron langsung dengan pantone.com
                          </span>
                        )}
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight leading-snug">
                        {activeCoty.name} — {activeCoty.code}
                      </h2>
                      <p className="mt-2.5 text-sm sm:text-base font-medium text-zinc-700 dark:text-zinc-200 italic leading-relaxed">
                        &ldquo;{activeCoty.tagline}&rdquo;
                      </p>
                      <p className="mt-3 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-[1.75]">
                        {activeCoty.description}
                      </p>
                    </div>

                    {/* Copyable Color Values */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => handleCopy('spec-hex', activeCoty.hex)}
                        className="text-left p-3.5 rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                          <span>HEX</span>
                          {copiedKey === 'spec-hex' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
                          )}
                        </div>
                        <div className="text-sm font-mono font-bold text-zinc-950 dark:text-white">
                          {activeCoty.hex}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'spec-rgb',
                            `rgb(${activeCoty.rgb.r}, ${activeCoty.rgb.g}, ${activeCoty.rgb.b})`
                          )
                        }
                        className="text-left p-3.5 rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                          <span>RGB</span>
                          {copiedKey === 'spec-rgb' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
                          )}
                        </div>
                        <div className="text-sm font-mono font-bold text-zinc-950 dark:text-white">
                          {activeCoty.rgb.r}, {activeCoty.rgb.g}, {activeCoty.rgb.b}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'spec-cmyk',
                            `${activeCoty.cmyk.c}, ${activeCoty.cmyk.m}, ${activeCoty.cmyk.y}, ${activeCoty.cmyk.k}`
                          )
                        }
                        className="text-left p-3.5 rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                          <span>CMYK (%)</span>
                          {copiedKey === 'spec-cmyk' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
                          )}
                        </div>
                        <div className="text-sm font-mono font-bold text-zinc-950 dark:text-white">
                          {activeCoty.cmyk.c} · {activeCoty.cmyk.m} · {activeCoty.cmyk.y} ·{' '}
                          {activeCoty.cmyk.k}
                        </div>
                      </button>
                    </div>

                    {/* Curated Color Harmonies Strip */}
                    <div>
                      <span className="block text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">
                        Palet Harmoni Pendamping (Klik untuk salin HEX)
                      </span>
                      <div className="grid grid-cols-5 gap-2 sm:gap-2.5">
                        {activeCoty.paletteHexes.map((palHex) => (
                          <button
                            key={palHex}
                            type="button"
                            onClick={() => handleCopy(`pal-${palHex}`, palHex)}
                            className="group rounded-xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#17171A] cursor-pointer active:scale-95 transition-transform"
                            title={`Salin ${palHex}`}
                          >
                            <div
                              className="h-12 sm:h-14 w-full"
                              style={{ backgroundColor: palHex }}
                            />
                            <div className="px-1.5 py-1.5 text-[10px] font-mono font-semibold text-zinc-700 dark:text-zinc-300 truncate text-center">
                              {copiedKey === `pal-${palHex}` ? 'Tersalin' : palHex}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="pt-6 mt-6 border-t border-zinc-200/80 dark:border-zinc-800 flex flex-wrap items-center gap-3">
                    <a
                      href={activeCoty.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity"
                    >
                      <span>Buka Halaman Resmi Pantone {activeCoty.year}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleJumpToFinderFromCoty(activeCoty.code, activeCoty.hex)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200 hover:border-zinc-500 transition-colors cursor-pointer"
                    >
                      <span>Cari Warna Serupa di Color Finder</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Archive Grid */}
            <div>
              <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white tracking-tight mb-4">
                Arsip Pantone Color of the Year
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
                {cotyList.map((item) => {
                  const isActive = item.year === activeCoty?.year;
                  return (
                    <button
                      key={item.year}
                      type="button"
                      onClick={() => setSelectedYear(item.year)}
                      className={`text-left rounded-2xl overflow-hidden border transition-all cursor-pointer bg-white dark:bg-[#121214] ${
                        isActive
                          ? 'ring-2 ring-zinc-950 dark:ring-white border-transparent'
                          : 'border-zinc-200/80 dark:border-zinc-800 hover:-translate-y-0.5'
                      }`}
                    >
                      <div
                        className="h-20 w-full relative"
                        style={{ backgroundColor: item.hex }}
                      >
                        {item.secondaryColor && (
                          <div
                            className="absolute inset-y-0 right-0 w-1/2"
                            style={{ backgroundColor: item.secondaryColor.hex }}
                          />
                        )}
                      </div>
                      <div className="p-3">
                        <div className="text-[11px] font-mono font-bold text-zinc-500 dark:text-zinc-400">
                          {item.year}
                        </div>
                        <div className="text-xs font-bold text-zinc-950 dark:text-white truncate mt-0.5">
                          {item.name}
                        </div>
                        <div className="text-[10.5px] font-mono text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {item.code}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* ================================================================
             TAB 2: FIND PANTONE COLOURS
             ================================================================ */
          <div className="pt-6 sm:pt-8 space-y-6">
            {/* Search & HEX Matcher Toolbar */}
            <div className="p-4 sm:p-5 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/80 dark:bg-[#111113] space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Text Search */}
                <div className="lg:col-span-6 relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari kode Pantone atau nama warna (contoh: 485 C, Cloud Dancer, Tiffany, 17-1230)..."
                    className="w-full min-h-[44px] pl-10 pr-9 py-2.5 rounded-xl bg-white dark:bg-[#0A0A0C] border border-zinc-200/90 dark:border-zinc-800 text-xs sm:text-sm text-zinc-950 dark:text-white placeholder-zinc-400 focus:border-zinc-950 dark:focus:border-white outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      aria-label="Hapus pencarian"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* HEX Color Picker Matcher */}
                <div className="lg:col-span-4 flex items-center gap-2">
                  <label
                    className="relative flex items-center gap-2 px-3 min-h-[44px] rounded-xl bg-white dark:bg-[#0A0A0C] border border-zinc-200/90 dark:border-zinc-800 cursor-pointer shrink-0"
                    title="Pilih warna untuk mencari Pantone terdekat"
                  >
                    <input
                      type="color"
                      value={pickerHex}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setPickerHex(val);
                        setMatchHex(val);
                      }}
                      className="w-6 h-6 rounded-md border-0 p-0 bg-transparent cursor-pointer"
                      aria-label="Pilih warna HEX"
                    />
                    <span className="text-xs font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                      Match HEX
                    </span>
                  </label>
                  <input
                    type="text"
                    value={matchHex}
                    onChange={(e) => setMatchHex(e.target.value.toUpperCase())}
                    placeholder="#DA291C"
                    maxLength={7}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A0A0C] border border-zinc-200/90 dark:border-zinc-800 text-xs sm:text-sm font-mono text-zinc-950 dark:text-white placeholder-zinc-400 focus:border-zinc-950 dark:focus:border-white outline-none"
                  />
                  {matchHex && (
                    <button
                      type="button"
                      onClick={() => setMatchHex('')}
                      className="px-3 min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-black dark:hover:text-white cursor-pointer shrink-0"
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* System Filter */}
                <div className="lg:col-span-2 flex items-center">
                  <div className="relative w-full">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={selectedSystem}
                      onChange={(e) => setSelectedSystem(e.target.value)}
                      className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#0A0A0C] border border-zinc-200/90 dark:border-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 outline-none cursor-pointer"
                      aria-label="Filter Sistem Pantone"
                    >
                      <option value="All">Semua Sistem</option>
                      <option value="Graphics">PMS Coated</option>
                      <option value="Fashion">Fashion TCX</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Family Filter Chips */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
                {families.map((fam) => {
                  const active = selectedFamily === fam;
                  return (
                    <button
                      key={fam}
                      type="button"
                      onClick={() => setSelectedFamily(fam)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all shrink-0 cursor-pointer ${
                        active
                          ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-black dark:border-white'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400'
                      }`}
                    >
                      {fam === 'All' ? 'Semua Warna' : fam}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Result Summary */}
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                Menampilkan <strong className="text-zinc-900 dark:text-white">{finderResults.length}</strong> warna Pantone
                {matchHex ? ` · diurutkan berdasarkan kemiripan dengan ${matchHex}` : ''}
              </span>
              {finderLoading && <span className="font-mono">Memfilter...</span>}
            </div>

            {/* Swatch Grid */}
            {finderResults.length === 0 ? (
              <div className="py-16 text-center rounded-3xl border border-dashed border-zinc-300 dark:border-zinc-800">
                <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                  Tidak ada warna Pantone yang cocok dengan filter tersebut.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedFamily('All');
                    setSelectedSystem('All');
                    setMatchHex('');
                  }}
                  className="mt-3 px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold cursor-pointer"
                >
                  Tampilkan Semua Warna
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {finderResults.map((color) => (
                  <div
                    key={color.code}
                    onClick={() => openPantoneColorModal(color)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openPantoneColorModal(color);
                      }
                    }}
                    className="group rounded-2xl overflow-hidden border border-zinc-200/85 dark:border-zinc-800 bg-white dark:bg-[#131315] hover:-translate-y-0.5 hover:shadow-md transition-all cursor-pointer text-left focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white"
                  >
                    <div
                      className="h-32 sm:h-36 w-full relative p-3 flex items-start justify-between"
                      style={{ backgroundColor: color.hex }}
                    >
                      {typeof color.matchPercent === 'number' && (
                        <span
                          className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-md backdrop-blur-sm ${
                            isLightHex(color.hex)
                              ? 'bg-black/10 text-zinc-900'
                              : 'bg-black/30 text-white'
                          }`}
                        >
                          {color.matchPercent}% match
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopy(`chip-${color.code}`, color.hex);
                        }}
                        className={`ml-auto p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                          isLightHex(color.hex)
                            ? 'bg-black/10 text-zinc-900 hover:bg-black/20'
                            : 'bg-white/20 text-white hover:bg-white/30'
                        }`}
                        title={`Salin ${color.hex}`}
                        aria-label={`Salin HEX ${color.hex}`}
                      >
                        {copiedKey === `chip-${color.code}` ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="p-3.5 bg-white dark:bg-[#141416]">
                      <div className="text-[10px] font-extrabold tracking-[0.14em] uppercase text-zinc-400 dark:text-zinc-500">
                        PANTONE
                      </div>
                      <div className="text-sm font-bold text-zinc-950 dark:text-white truncate mt-0.5">
                        {color.code}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                          {color.name}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 shrink-0">
                          {color.hex}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ====================================================================
          MODAL DETAIL WARNA PANTONE & LIVE HARMONIES DARI PANTONE.COM
          ==================================================================== */}
      <AnimatePresence>
        {selectedColor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setSelectedColor(null)}
            className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-3xl overflow-hidden bg-white dark:bg-[#121214] border border-zinc-200 dark:border-zinc-800 shadow-2xl my-auto"
            >
              {/* Color Header Swatch */}
              <div
                className="h-44 sm:h-52 p-5 sm:p-6 flex flex-col justify-between relative"
                style={{ backgroundColor: selectedColor.hex }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg ${
                      isLightHex(selectedColor.hex)
                        ? 'bg-black/10 text-zinc-900'
                        : 'bg-black/25 text-white'
                    }`}
                  >
                    {selectedColor.library} · {selectedColor.family}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedColor(null)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      isLightHex(selectedColor.hex)
                        ? 'bg-black/10 text-zinc-900 hover:bg-black/20'
                        : 'bg-black/30 text-white hover:bg-black/45'
                    }`}
                    aria-label="Tutup Detail Warna"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div
                  className={
                    isLightHex(selectedColor.hex) ? 'text-zinc-950' : 'text-white'
                  }
                >
                  <div className="text-[11px] font-mono uppercase tracking-[0.18em] opacity-80">
                    PANTONE®
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {selectedColor.code}
                  </div>
                  <div className="text-sm sm:text-base font-medium opacity-90">
                    {selectedColor.name}
                  </div>
                </div>
              </div>

              {/* Detail Specs & Harmonies */}
              <div className="p-5 sm:p-7 space-y-5">
                {/* Specs */}
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleCopy('modal-hex', selectedColor.hex)}
                    className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-left cursor-pointer hover:border-zinc-400"
                  >
                    <div className="text-[10px] font-mono text-zinc-500">HEX</div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-zinc-950 dark:text-white mt-0.5">
                      {copiedKey === 'modal-hex' ? 'Tersalin!' : selectedColor.hex}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'modal-rgb',
                        `rgb(${selectedColor.rgb.r}, ${selectedColor.rgb.g}, ${selectedColor.rgb.b})`
                      )
                    }
                    className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-left cursor-pointer hover:border-zinc-400"
                  >
                    <div className="text-[10px] font-mono text-zinc-500">RGB</div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-zinc-950 dark:text-white mt-0.5">
                      {copiedKey === 'modal-rgb'
                        ? 'Tersalin!'
                        : `${selectedColor.rgb.r}, ${selectedColor.rgb.g}, ${selectedColor.rgb.b}`}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'modal-cmyk',
                        `${selectedColor.cmyk.c}, ${selectedColor.cmyk.m}, ${selectedColor.cmyk.y}, ${selectedColor.cmyk.k}`
                      )
                    }
                    className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-left cursor-pointer hover:border-zinc-400"
                  >
                    <div className="text-[10px] font-mono text-zinc-500">CMYK</div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-zinc-950 dark:text-white mt-0.5">
                      {copiedKey === 'modal-cmyk'
                        ? 'Tersalin!'
                        : `${selectedColor.cmyk.c}/${selectedColor.cmyk.m}/${selectedColor.cmyk.y}/${selectedColor.cmyk.k}`}
                    </div>
                  </button>
                </div>

                {/* Live Pantone.com Description & Harmonies */}
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Sparkles className="w-3.5 h-3.5" />
                      Data Pantone.com
                    </span>
                    {loadingDetail ? (
                      <span>Menyinkronkan...</span>
                    ) : liveDetail?.liveFetched ? (
                      <span className="text-emerald-600 dark:text-emerald-400">Terhubung</span>
                    ) : null}
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    {liveDetail?.description ||
                      `PANTONE ${selectedColor.code} ${selectedColor.name} dari sistem ${selectedColor.system} (${selectedColor.library}).`}
                  </p>

                  {liveDetail?.harmonies && liveDetail.harmonies.length > 0 && (
                    <div className="pt-2">
                      <span className="block text-[11px] font-mono uppercase tracking-wider text-zinc-500 mb-2">
                        Harmoni Resmi dari Pantone.com
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {liveDetail.harmonies.map((h) => (
                          <a
                            key={h.code}
                            href={h.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-zinc-400"
                          >
                            {h.hex && (
                              <span
                                className="w-3 h-3 rounded-full border border-black/15"
                                style={{ backgroundColor: h.hex }}
                              />
                            )}
                            <span>{h.code}</span>
                            {h.name && h.name !== h.code && (
                              <span className="text-zinc-500">· {h.name}</span>
                            )}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Links */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleCopy('modal-code', `PANTONE ${selectedColor.code}`)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    {copiedKey === 'modal-code' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedKey === 'modal-code' ? 'Kode Tersalin' : `Salin ${selectedColor.code}`}
                    </span>
                  </button>

                  <a
                    href={selectedColor.pantoneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-90"
                  >
                    <span>Buka di Pantone Color Finder</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
