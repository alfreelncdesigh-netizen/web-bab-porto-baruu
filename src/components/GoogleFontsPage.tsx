import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Download,
  ExternalLink,
  Copy,
  Check,
  X,
  RefreshCw,
  Type,
  FileArchive,
  FileText,
} from 'lucide-react';
import type {
  GoogleFontEntry,
  GoogleFontManifestResponse,
  GoogleFontSearchResponse,
} from '../../api/_lib/googleFontsService';
import { ensureGoogleFontStylesheet } from '../lib/googleFontLoader';

const CATEGORIES = ['All', 'Sans Serif', 'Serif', 'Display', 'Handwriting', 'Monospace'];
const SORTS = [
  { value: 'popularity', label: 'Paling Populer' },
  { value: 'alpha', label: 'Nama A–Z' },
  { value: 'styles', label: 'Variasi Terbanyak' },
  { value: 'date', label: 'Terbaru' },
];

export default function GoogleFontsPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState('popularity');
  const [previewText, setPreviewText] = useState(
    'Design communicates clarity, hierarchy, and timeless visual form.'
  );
  const [previewSize, setPreviewSize] = useState(28);
  const [previewWeight, setPreviewWeight] = useState(500);

  const [fonts, setFonts] = useState<GoogleFontEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [officialSearchUrl, setOfficialSearchUrl] = useState('https://fonts.google.com/');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeFontModal, setActiveFontModal] = useState<GoogleFontEntry | null>(null);
  const [fontManifest, setFontManifest] = useState<GoogleFontManifestResponse | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  const fetchFonts = useCallback(
    async (offsetVal = 0, append = false, signal?: AbortSignal) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const params = new URLSearchParams({
          limit: '24',
          offset: String(offsetVal),
          sort,
        });
        if (query.trim()) params.set('q', query.trim());
        if (category !== 'All') params.set('category', category);

        const res = await fetch(`/api/fonts?${params.toString()}`, { signal });
        if (!res.ok) throw new Error(`Gagal memuat Google Fonts (${res.status})`);
        const data: GoogleFontSearchResponse = await res.json();

        const incoming = Array.isArray(data.items) ? data.items : [];
        incoming.forEach((f) => ensureGoogleFontStylesheet(f.family, f.cssUrl));

        setFonts((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((p) => p.family));
          return [...prev, ...incoming.filter((p) => !seen.has(p.family))];
        });
        setTotalCount(Number(data.total || incoming.length));
        setHasMore(Boolean(data.hasMore));
        if (data.officialSearchUrl) setOfficialSearchUrl(data.officialSearchUrl);
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Gagal memuat katalog Google Fonts.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [query, category, sort]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchFonts(0, false, controller.signal);
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchFonts]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeFontModal) setActiveFontModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFontModal]);

  const openDownloadModal = async (entry: GoogleFontEntry) => {
    setActiveFontModal(entry);
    setFontManifest(null);
    setManifestLoading(true);
    ensureGoogleFontStylesheet(entry.family, entry.cssUrl);
    try {
      const res = await fetch(`/api/fonts?mode=files&family=${encodeURIComponent(entry.family)}`);
      const data: GoogleFontManifestResponse = await res.json();
      setFontManifest(data);
    } catch {
      setFontManifest({
        ok: false,
        family: entry.family,
        zipName: `${entry.family.replace(/\s+/g, '_')}.zip`,
        files: [],
        specimenUrl: entry.specimenUrl,
        source: 'fonts.google.com',
        error: 'Gagal mengambil daftar file font. Anda tetap dapat mengunduh melalui situs resmi.',
      });
    } finally {
      setManifestLoading(false);
    }
  };

  const triggerZipDownload = (family: string) => {
    const url = `/api/fonts?mode=download-zip&family=${encodeURIComponent(family)}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = `${family.replace(/[^a-zA-Z0-9_-]+/g, '_')}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const triggerSingleFileDownload = (fileUrl: string, filename: string) => {
    const url = `/api/fonts?mode=download-file&url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(filename)}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedSnippet(key);
    setTimeout(() => setCopiedSnippet((prev) => (prev === key ? null : prev)), 1500);
  };

  return (
    <section className="min-h-screen py-6 sm:py-10 relative">
      <div className="w-full max-w-[1600px] mx-auto px-5 sm:px-8 md:px-10 lg:px-14">
        {/* Header */}
        <div className="flex flex-col gap-5 pb-6 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#1E3A8A] dark:text-blue-400 mb-2">
                Google Fonts Explorer · Preview &amp; Download
              </p>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.08]">
                Google Fonts Studio
              </h1>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
                Cari ratusan keluarga font resmi Google Fonts, uji tipografi secara langsung, salin CSS embed, dan unduh berkas font (.zip / .ttf).
              </p>
            </div>

            <a
              href={officialSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold transition-colors w-fit shrink-0 whitespace-nowrap"
            >
              <span>Buka di Google Fonts</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Search + Preview Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-4 relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama font atau gaya (contoh: Jakarta, Grotesk, serif editorial)..."
                className="w-full h-11 pl-10 pr-9 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#1E3A8A]"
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

            <div className="lg:col-span-5 relative">
              <Type className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
                placeholder="Ketik teks pratinjau langsung..."
                className="w-full h-11 pl-10 pr-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>

            <div className="lg:col-span-3 flex items-center gap-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 h-11">
              <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap">
                {previewSize}px
              </span>
              <input
                type="range"
                min={16}
                max={56}
                value={previewSize}
                onChange={(e) => setPreviewSize(Number(e.target.value))}
                className="flex-1 accent-[#1E3A8A] cursor-pointer"
                aria-label="Ukuran pratinjau font"
              />
              <select
                value={previewWeight}
                onChange={(e) => setPreviewWeight(Number(e.target.value))}
                className="bg-transparent text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:outline-none cursor-pointer"
                aria-label="Ketebalan font"
              >
                {[300, 400, 500, 600, 700].map((w) => (
                  <option key={w} value={w} className="bg-white dark:bg-zinc-900">
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Category + Sort Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500">Urutkan:</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none cursor-pointer"
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Status Meta */}
        <div className="flex items-center justify-between py-4 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="font-mono tabular-nums">
            {loading
              ? 'Memuat katalog Google Fonts...'
              : `Menampilkan ${fonts.length} dari ${totalCount} keluarga font`}
          </span>
          <button
            type="button"
            onClick={() => void fetchFonts(0, false)}
            className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>

        {/* Error */}
        {error && (
          <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 flex items-center justify-between gap-3 mb-6">
            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            <button
              type="button"
              onClick={() => void fetchFonts(0, false)}
              className="px-3 py-1.5 rounded-lg bg-zinc-950 text-white text-xs font-semibold cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Font Specimen List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {fonts.map((font) => (
            <article
              key={font.family}
              className="bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-[#1E3A8A]/60 dark:hover:border-blue-500/60 transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-zinc-950 dark:text-white">
                      {font.family}
                    </h2>
                    <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                      {font.category} · {font.variantsCount} styles
                      {font.isVariable ? ' · Variable' : ''}
                    </span>
                  </div>
                  {font.designers.length > 0 && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      Oleh {font.designers.join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => triggerZipDownload(font.family)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    title={`Unduh paket ZIP ${font.family}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh ZIP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void openDownloadModal(font)}
                    className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    File &amp; CSS
                  </button>
                </div>
              </div>

              {/* Live Specimen Preview */}
              <div
                onClick={() => void openDownloadModal(font)}
                className="py-3 px-1 border-t border-zinc-100 dark:border-zinc-800/80 text-zinc-950 dark:text-zinc-100 leading-[1.3] break-words cursor-pointer"
                style={{
                  fontFamily: `"${font.family}", sans-serif`,
                  fontSize: `${previewSize}px`,
                  fontWeight: previewWeight,
                }}
              >
                {previewText.trim() || font.family}
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 pt-2 border-t border-zinc-100 dark:border-zinc-800/70">
                <span>Bobot: {font.weights.join(', ')}</span>
                <a
                  href={font.specimenUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-400 hover:text-[#1E3A8A] dark:hover:text-blue-400"
                >
                  <span>Specimen</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </article>
          ))}
        </div>

        {/* Load More Pagination */}
        {hasMore && (
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchFonts(fonts.length, true)}
              className="px-5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-900 dark:text-white hover:border-[#1E3A8A] cursor-pointer disabled:opacity-50"
            >
              {loadingMore ? 'Memuat font berikutnya...' : 'Muat Lebih Banyak Font'}
            </button>
          </div>
        )}
      </div>

      {/* Font Files, Embed CSS & Download Modal */}
      {activeFontModal && (
        <div
          className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setActiveFontModal(null)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#1E3A8A] dark:text-blue-400">
                  {activeFontModal.category} · Google Fonts
                </p>
                <h3 className="text-xl font-bold text-zinc-950 dark:text-white mt-0.5">
                  {activeFontModal.family}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveFontModal(null)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Live Specimen Banner */}
              <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <p
                  className="text-2xl text-zinc-950 dark:text-white leading-snug"
                  style={{ fontFamily: `"${activeFontModal.family}", sans-serif` }}
                >
                  Aa Bb Cc 0123456789 — {previewText || activeFontModal.family}
                </p>
              </div>

              {/* Primary ZIP Download + Official Specimen */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => triggerZipDownload(activeFontModal.family)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <FileArchive className="w-4 h-4" />
                  <span>Unduh Semua Font (.ZIP)</span>
                </button>
                <a
                  href={activeFontModal.specimenUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <span>Buka di Google Fonts</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* CSS Link Embed */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Embed HTML &lt;link&gt;
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'link',
                        `<link rel="stylesheet" href="${activeFontModal.cssUrl}">`
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 cursor-pointer"
                  >
                    {copiedSnippet === 'link' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin HTML</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-zinc-950 text-zinc-200 text-[11px] font-mono overflow-x-auto">
                  {`<link rel="stylesheet" href="${activeFontModal.cssUrl}">`}
                </pre>
              </div>

              {/* Individual Static/Variable Font Files */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Berkas Font Individu (.ttf / Variable)
                </div>

                {manifestLoading ? (
                  <div className="py-4 text-xs text-zinc-500">
                    Mengambil daftar berkas resmi dari Google Fonts...
                  </div>
                ) : fontManifest?.files && fontManifest.files.length > 0 ? (
                  <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg max-h-56 overflow-y-auto">
                    {fontManifest.files.map((fileRef) => (
                      <div
                        key={fileRef.filename}
                        className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="font-mono text-zinc-800 dark:text-zinc-200 truncate">
                            {fileRef.filename}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            triggerSingleFileDownload(fileRef.url, fileRef.filename)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:border-[#1E3A8A] text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 shrink-0 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>{fileRef.format.toUpperCase()}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">
                    {fontManifest?.error ||
                      'Daftar berkas individu tidak tersedia; gunakan tombol Unduh Semua Font (.ZIP).'}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
