import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  ExternalLink,
  X,
  RefreshCw,
  Copy,
  Check,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import type { PinterestPinItem, PinterestSearchResponse } from '../../api/_lib/pinterestService';

const QUICK_TOPICS = [
  'Poster Graphic Design',
  'Editorial Typography',
  'Brand Identity Minimalist',
  'Packaging Design Modern',
  'UI UX Mobile Interface',
  '3D Chrome Typography',
  'Streetwear Graphic',
  'Print Layout Magazine',
];

export default function PinterestPage() {
  const [inputQuery, setInputQuery] = useState('Poster Graphic Design');
  const [activeQuery, setActiveQuery] = useState('Poster Graphic Design');
  const [pins, setPins] = useState<PinterestPinItem[]>([]);
  const [bookmark, setBookmark] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [officialSearchUrl, setOfficialSearchUrl] = useState(
    'https://www.pinterest.com/search/pins/?q=Poster%20Graphic%20Design'
  );
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPin, setSelectedPin] = useState<PinterestPinItem | null>(null);
  const [copiedColor, setCopiedColor] = useState<string | null>(null);

  const runSearch = useCallback(async (queryText: string, nextBookmark?: string) => {
    const cleanQ = queryText.trim() || 'Poster Graphic Design';
    const isAppend = Boolean(nextBookmark);

    if (isAppend) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setError(null);
      setActiveQuery(cleanQ);
    }

    try {
      const params = new URLSearchParams({ q: cleanQ });
      if (nextBookmark) {
        params.set('bookmark', nextBookmark);
      }

      const res = await fetch(`/api/pinterest?${params.toString()}`);
      const data: PinterestSearchResponse = await res.json();

      if (data.officialSearchUrl) {
        setOfficialSearchUrl(data.officialSearchUrl);
      }

      if (!res.ok || !data.ok) {
        throw new Error(
          data.error || 'Gagal memuat hasil pencarian dari Pinterest saat ini.'
        );
      }

      setPins((prev) => {
        if (!isAppend) return data.pins;
        const seen = new Set(prev.map((p) => p.id));
        const uniqueNew = data.pins.filter((p) => !seen.has(p.id));
        return [...prev, ...uniqueNew];
      });
      setBookmark(data.bookmark);
      setHasMore(Boolean(data.hasMore && data.bookmark));
    } catch (err: any) {
      setError(
        err?.message ||
          'Pinterest membatasi permintaan sementara. Anda tetap dapat membuka pencarian langsung di Pinterest.'
      );
      if (!isAppend) {
        setPins([]);
        setHasMore(false);
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    runSearch('Poster Graphic Design');
  }, [runSearch]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedPin) {
        setSelectedPin(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPin]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(inputQuery);
  };

  const handleSelectTopic = (topic: string) => {
    setInputQuery(topic);
    runSearch(topic);
  };

  const handleCopyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex).catch(() => {});
    setCopiedColor(hex);
    setTimeout(() => setCopiedColor((prev) => (prev === hex ? null : prev)), 1500);
  };

  return (
    <section className="min-h-screen py-6 sm:py-10 relative">
      <div className="w-full max-w-[1600px] mx-auto px-5 sm:px-8 md:px-10 lg:px-14">
        {/* Header & Pinterest Search Bar */}
        <div className="flex flex-col gap-5 pb-6 border-b border-zinc-200/80 dark:border-zinc-800/80">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400 mb-2">
                <span className="w-2 h-2 rounded-full bg-[#E60023]" />
                <span>Pinterest Visual Search · Live Feed</span>
              </div>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.1]">
                Pinterest Explore
              </h1>
            </div>

            <a
              href={officialSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#E60023] text-white text-xs font-semibold hover:bg-[#ad081b] transition-colors w-fit shrink-0"
            >
              <span>Buka di Pinterest.com</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Search Input Form */}
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                placeholder="Cari gambar, poster, tipografi, branding, packaging, ilustrasi di Pinterest..."
                className="w-full min-h-[48px] pl-11 pr-10 py-3 rounded-2xl bg-zinc-100/90 dark:bg-[#141416] border border-zinc-200/80 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white placeholder-zinc-500 focus:bg-white dark:focus:bg-[#0A0A0C] focus:border-zinc-950 dark:focus:border-white outline-none transition-all"
              />
              {inputQuery && (
                <button
                  type="button"
                  onClick={() => setInputQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  aria-label="Hapus kata kunci"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] px-6 rounded-2xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs sm:text-sm font-semibold hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60 shrink-0"
            >
              {loading ? 'Mencari...' : 'Cari Pin'}
            </button>
          </form>

          {/* Topic Chips */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {QUICK_TOPICS.map((topic) => {
              const isSelected = activeQuery.toLowerCase() === topic.toLowerCase();
              return (
                <button
                  key={topic}
                  type="button"
                  onClick={() => handleSelectTopic(topic)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-black dark:border-white'
                      : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400'
                  }`}
                >
                  {topic}
                </button>
              );
            })}
          </div>
        </div>

        {/* Feed Content */}
        <div className="pt-6">
          {loading ? (
            <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 gap-4 space-y-4">
              {Array.from({ length: 15 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`break-inside-avoid rounded-2xl bg-zinc-200/70 dark:bg-zinc-900/70 animate-pulse ${
                    idx % 3 === 0 ? 'aspect-[3/4]' : idx % 2 === 0 ? 'aspect-[4/5]' : 'aspect-square'
                  }`}
                />
              ))}
            </div>
          ) : error && pins.length === 0 ? (
            <div className="my-10 p-6 sm:p-8 rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111113] text-center max-w-xl mx-auto space-y-4">
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => runSearch(activeQuery)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Coba Muat Lagi
                </button>
                <a
                  href={officialSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#E60023] text-white text-xs font-semibold"
                >
                  <span>Buka di Pinterest.com</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : pins.length === 0 ? (
            <div className="py-16 text-center rounded-3xl border border-dashed border-zinc-300 dark:border-zinc-800">
              <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                Tidak ada pin ditemukan untuk &ldquo;{activeQuery}&rdquo;.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-4 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span>
                  Hasil untuk <strong className="text-zinc-950 dark:text-white">&ldquo;{activeQuery}&rdquo;</strong> ·{' '}
                  <span className="tabular-nums">{pins.length}</span> pin dimuat
                </span>
              </div>

              {/* Authentic Pinterest Masonry Waterfall */}
              <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 gap-3.5 sm:gap-4 space-y-3.5 sm:space-y-4">
                {pins.map((pin) => (
                  <div
                    key={pin.id}
                    onClick={() => setSelectedPin(pin)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedPin(pin);
                      }
                    }}
                    className="group break-inside-avoid cursor-zoom-in focus:outline-none"
                  >
                    <div
                      className="relative w-full overflow-hidden rounded-2xl border border-zinc-200/70 dark:border-zinc-800/80 transition-transform duration-200 group-hover:scale-[1.01]"
                      style={{
                        backgroundColor: pin.dominantColor || '#27272a',
                        aspectRatio: `${pin.width} / ${pin.height}`,
                      }}
                    >
                      <img
                        src={pin.imageThumb}
                        alt={pin.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        className="w-full h-full object-cover select-none"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end justify-between p-3">
                        <span className="text-[11px] font-semibold text-white line-clamp-1 pr-2">
                          {pin.title}
                        </span>
                        <span className="w-7 h-7 rounded-full bg-white/90 text-black flex items-center justify-center shrink-0">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>

                    <div className="mt-1.5 px-0.5 flex items-center justify-between gap-2">
                      <p className="text-[11.5px] font-medium text-zinc-800 dark:text-zinc-200 line-clamp-1">
                        {pin.title}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Load More */}
              {hasMore && (
                <div className="pt-10 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => runSearch(activeQuery, bookmark)}
                    className="min-h-[46px] px-7 py-2.5 rounded-2xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs sm:text-sm font-semibold hover:opacity-90 active:scale-95 transition-all cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
                  >
                    {loadingMore ? (
                      <>
                        <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        <span>Memuat pin lainnya...</span>
                      </>
                    ) : (
                      <span>Muat Lebih Banyak Pin</span>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ====================================================================
          PIN INSPECTOR LIGHTBOX MODAL
          ==================================================================== */}
      <AnimatePresence>
        {selectedPin && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setSelectedPin(null)}
            className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl rounded-3xl overflow-hidden bg-white dark:bg-[#121214] border border-zinc-200 dark:border-zinc-800 shadow-2xl my-auto grid grid-cols-1 md:grid-cols-12"
            >
              {/* Left Image Preview */}
              <div
                className="md:col-span-7 flex items-center justify-center p-4 sm:p-6 max-h-[75vh] overflow-hidden"
                style={{ backgroundColor: selectedPin.dominantColor || '#18181b' }}
              >
                <img
                  src={selectedPin.imageHigh}
                  alt={selectedPin.title}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="max-h-[65vh] w-auto max-w-full rounded-2xl object-contain shadow-xl select-none"
                />
              </div>

              {/* Right Details */}
              <div className="md:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Pinterest Pin Detail
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedPin(null)}
                      className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      aria-label="Tutup Detail Pin"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-zinc-950 dark:text-white leading-snug">
                      {selectedPin.title}
                    </h2>
                    {selectedPin.description && (
                      <p className="mt-2 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-h-36 overflow-y-auto">
                        {selectedPin.description}
                      </p>
                    )}
                  </div>

                  {/* Creator & Board */}
                  <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 flex items-center gap-3">
                    {selectedPin.pinnerAvatar ? (
                      <img
                        src={selectedPin.pinnerAvatar}
                        alt={selectedPin.pinnerName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-xs font-bold shrink-0">
                        {selectedPin.pinnerName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-950 dark:text-white truncate">
                        {selectedPin.pinnerName}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {selectedPin.boardName || `@${selectedPin.pinnerUsername || 'pinterest'}`}
                      </div>
                    </div>
                  </div>

                  {/* Dominant Color & Dimensions */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleCopyHex(selectedPin.dominantColor)}
                      className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center gap-2.5 text-left cursor-pointer hover:border-zinc-400"
                    >
                      <span
                        className="w-5 h-5 rounded-md border border-black/15 shrink-0"
                        style={{ backgroundColor: selectedPin.dominantColor }}
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono text-zinc-500">WARNA</div>
                        <div className="text-xs font-mono font-bold text-zinc-950 dark:text-white truncate flex items-center gap-1">
                          <span>
                            {copiedColor === selectedPin.dominantColor
                              ? 'Tersalin'
                              : selectedPin.dominantColor.toUpperCase()}
                          </span>
                          {copiedColor === selectedPin.dominantColor ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3 opacity-50" />
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
                      <div className="text-[10px] font-mono text-zinc-500">DIMENSI</div>
                      <div className="text-xs font-mono font-bold text-zinc-950 dark:text-white mt-0.5 tabular-nums">
                        {selectedPin.width} × {selectedPin.height}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="space-y-2.5 pt-3 border-t border-zinc-200/80 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      const nextQ =
                        selectedPin.title && selectedPin.title !== 'Pinterest Visual Pin'
                          ? selectedPin.title.split('|')[0].slice(0, 48)
                          : activeQuery;
                      setSelectedPin(null);
                      handleSelectTopic(nextQ);
                    }}
                    className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs font-semibold text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Cari Visual Serupa di Sini</span>
                  </button>

                  <a
                    href={selectedPin.pinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#E60023] text-white text-xs font-semibold hover:bg-[#ad081b] flex items-center justify-center gap-2"
                  >
                    <span>Buka Pin di Pinterest.com</span>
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
