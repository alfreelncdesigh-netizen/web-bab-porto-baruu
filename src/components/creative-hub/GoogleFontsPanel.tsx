import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Type,
  Search,
  Download,
  Copy,
  Check,
  ExternalLink,
  X,
  Columns2,
  FileArchive,
  FileText,
  SlidersHorizontal,
} from 'lucide-react';
import HubPanelShell from './HubPanelShell';
import type {
  GoogleFontEntry,
  GoogleFontManifestResponse,
  GoogleFontSearchResponse,
} from '../../../api/_lib/googleFontsService';
import { ensureGoogleFontStylesheet } from '../../lib/googleFontLoader';
import type { GoogleFontsPanelState } from './hubTypes';

interface GoogleFontsPanelProps {
  state: GoogleFontsPanelState;
  onStateChange: (next: GoogleFontsPanelState) => void;
  isSingleView: boolean;
  onMaximizeToggle: () => void;
}

const CATEGORIES = ['All', 'Sans Serif', 'Serif', 'Display', 'Handwriting', 'Monospace'];
const WEIGHT_OPTIONS = [300, 400, 500, 600, 700, 800];

export default function GoogleFontsPanel({
  state,
  onStateChange,
  isSingleView,
  onMaximizeToggle,
}: GoogleFontsPanelProps) {
  const [loading, setLoading] = useState(!state.loadedOnce);
  const [error, setError] = useState<string | null>(null);
  const [copiedFamily, setCopiedFamily] = useState<string | null>(null);
  const [fontStatus, setFontStatus] = useState<Record<string, 'loaded' | 'error'>>({});
  const [cardWeightOverride, setCardWeightOverride] = useState<Record<string, number>>({});

  // Font Detail & File Download Modal
  const [activeFontModal, setActiveFontModal] = useState<GoogleFontEntry | null>(null);
  const [fontManifest, setFontManifest] = useState<GoogleFontManifestResponse | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadFontStylesheets = useCallback((entries: GoogleFontEntry[]) => {
    entries.forEach((f) => {
      ensureGoogleFontStylesheet(f.family, f.cssUrl, (st) => {
        setFontStatus((prev) =>
          prev[f.family] === st ? prev : { ...prev, [f.family]: st }
        );
      });
    });
  }, []);

  const loadFonts = useCallback(
    async (qVal: string, catVal: string, sortVal: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ limit: '24', sort: sortVal || 'popularity' });
        if (qVal.trim()) params.set('q', qVal.trim());
        if (catVal !== 'All') params.set('category', catVal);

        const res = await fetch(`/api/fonts?${params.toString()}`, { signal });
        if (!res.ok) throw new Error(`Gagal memuat Google Fonts (${res.status})`);
        const data: GoogleFontSearchResponse = await res.json();
        const incoming = Array.isArray(data.items) ? data.items : [];
        loadFontStylesheets(incoming);

        onStateChange({
          ...stateRef.current,
          query: qVal,
          category: catVal,
          sort: sortVal,
          fonts: incoming,
          officialUrl: data.officialSearchUrl || stateRef.current.officialUrl,
          loadedOnce: true,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Gagal memuat daftar font Google Fonts.');
      } finally {
        setLoading(false);
      }
    },
    [onStateChange, loadFontStylesheets]
  );

  useEffect(() => {
    if (stateRef.current.loadedOnce) {
      loadFontStylesheets(stateRef.current.fonts);
      return;
    }
    const controller = new AbortController();
    void loadFonts(
      stateRef.current.query,
      stateRef.current.category,
      stateRef.current.sort,
      controller.signal
    );
    return () => controller.abort();
  }, [loadFonts, loadFontStylesheets]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  useEffect(() => {
    if (!activeFontModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveFontModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFontModal]);

  const handleFilterChange = (
    nextQ: string,
    nextCat: string,
    nextSort: string,
    immediate = false
  ) => {
    onStateChange({
      ...state,
      query: nextQ,
      category: nextCat,
      sort: nextSort,
    });
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (immediate) {
      void loadFonts(nextQ, nextCat, nextSort);
    } else {
      debounceRef.current = setTimeout(() => {
        void loadFonts(nextQ, nextCat, nextSort);
      }, 180);
    }
  };

  const toggleCompare = (family: string) => {
    const exists = state.compareFamilies.includes(family);
    const next = exists
      ? state.compareFamilies.filter((f) => f !== family)
      : [...state.compareFamilies.slice(-2), family];
    onStateChange({ ...state, compareFamilies: next });
  };

  const openDetailModal = async (font: GoogleFontEntry) => {
    setActiveFontModal(font);
    setFontManifest(null);
    setManifestLoading(true);
    ensureGoogleFontStylesheet(font.family, font.cssUrl);
    try {
      const res = await fetch(`/api/fonts?mode=files&family=${encodeURIComponent(font.family)}`);
      if (res.ok) {
        const data: GoogleFontManifestResponse = await res.json();
        setFontManifest(data);
      }
    } catch {
      // handled gracefully in modal
    } finally {
      setManifestLoading(false);
    }
  };

  const handleDownloadZip = (family: string) => {
    const link = document.createElement('a');
    link.href = `/api/fonts?mode=download-zip&family=${encodeURIComponent(family)}`;
    link.download = `${family.replace(/[^a-zA-Z0-9_-]+/g, '_')}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleDownloadSingleFile = (fileUrl: string, filename: string) => {
    const link = document.createElement('a');
    link.href = `/api/fonts?mode=download-file&url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(filename)}`;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopyCss = (family: string, cssUrl: string) => {
    const snippet = `<link rel="stylesheet" href="${cssUrl}">`;
    navigator.clipboard?.writeText(snippet).catch(() => {});
    setCopiedFamily(family);
    setTimeout(() => setCopiedFamily((p) => (p === family ? null : p)), 1200);
  };

  const getEffectiveWeight = (font: GoogleFontEntry): number => {
    const requested = cardWeightOverride[font.family] ?? state.previewWeight;
    const numericWeights = font.weights.map(Number).filter(Number.isFinite);
    if (numericWeights.length === 0) return 400;
    if (numericWeights.includes(requested)) return requested;
    return numericWeights.reduce((best, curr) =>
      Math.abs(curr - requested) < Math.abs(best - requested) ? curr : best
    );
  };

  const comparedFonts = state.fonts.filter((f) => state.compareFamilies.includes(f.family));

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className={`relative ${isSingleView ? 'w-36 sm:w-44' : 'w-36 sm:w-40'}`}>
        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={state.query}
          onChange={(e) => handleFilterChange(e.target.value, state.category, state.sort)}
          placeholder="Cari font..."
          className="w-full h-8 pl-8 pr-2.5 rounded-md bg-zinc-100/80 dark:bg-zinc-900 border border-transparent focus:border-[#1E3A8A]/70 dark:focus:border-blue-400/70 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none transition-colors"
        />
      </div>

      <input
        type="text"
        value={state.previewText}
        onChange={(e) => onStateChange({ ...state, previewText: e.target.value })}
        placeholder="Ketik teks preview real-time..."
        aria-label="Teks preview font"
        className={`${
          isSingleView ? 'w-48 sm:w-64' : 'flex-1 min-w-[140px]'
        } h-8 px-2.5 rounded-md bg-zinc-100/80 dark:bg-zinc-900 border border-transparent focus:border-[#1E3A8A]/70 dark:focus:border-blue-400/70 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none transition-colors`}
      />

      <select
        value={state.category}
        onChange={(e) => handleFilterChange(state.query, e.target.value, state.sort, true)}
        aria-label="Filter kategori font"
        className="h-8 px-2 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
      >
        {CATEGORIES.map((cat) => (
          <option key={cat} value={cat}>
            {cat === 'All' ? 'Semua Kategori' : cat}
          </option>
        ))}
      </select>

      <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-zinc-100/80 dark:bg-zinc-900">
        <SlidersHorizontal className="w-3 h-3 text-zinc-400 hidden sm:block" />
        <span className="text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-300 w-8">
          {state.previewSize}px
        </span>
        <input
          type="range"
          min={16}
          max={56}
          value={state.previewSize}
          onChange={(e) => onStateChange({ ...state, previewSize: Number(e.target.value) })}
          className="w-16 sm:w-20 accent-[#1E3A8A] cursor-pointer"
          aria-label="Ukuran teks preview"
        />
      </div>

      <select
        value={state.previewWeight}
        onChange={(e) => onStateChange({ ...state, previewWeight: Number(e.target.value) })}
        aria-label="Ketebalan font"
        className="h-8 px-2 rounded-md bg-zinc-100/80 dark:bg-zinc-900 text-xs font-mono text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
      >
        {WEIGHT_OPTIONS.map((w) => (
          <option key={w} value={w}>
            W{w}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <HubPanelShell
        id="fonts"
        title="Google Fonts Explorer"
        icon={<Type className="w-3.5 h-3.5" />}
        externalUrl={state.officialUrl}
        loading={loading}
        error={error}
        isSingleView={isSingleView}
        toolbar={toolbar}
        onRefresh={() => void loadFonts(state.query, state.category, state.sort)}
        onMaximizeToggle={onMaximizeToggle}
      >
        <div className="space-y-5">
          {/* Side-by-Side Comparison Tray (Up to 3 Fonts) */}
          {comparedFonts.length > 0 && (
            <section className="rounded-xl bg-zinc-50/90 dark:bg-[#101014] border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Columns2 className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-blue-400" />
                  <h3 className="text-xs font-semibold text-zinc-950 dark:text-white">
                    Perbandingan Font ({comparedFonts.length}/3)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onStateChange({ ...state, compareFamilies: [] })}
                  className="text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Bersihkan
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 divide-y md:divide-y-0 md:divide-x divide-zinc-200/80 dark:divide-zinc-800">
                {comparedFonts.map((font) => (
                  <div key={font.family} className="pt-2 md:pt-0 md:pl-4 first:pl-0 first:pt-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-bold text-zinc-950 dark:text-white truncate"
                        style={{ fontFamily: `"${font.family}", sans-serif` }}
                      >
                        {font.family}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleCompare(font.family)}
                        className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        aria-label={`Hapus ${font.family} dari perbandingan`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p
                      className="text-zinc-900 dark:text-zinc-100 leading-snug break-words"
                      style={{
                        fontFamily: `"${font.family}", sans-serif`,
                        fontSize: `${Math.min(state.previewSize, 32)}px`,
                        fontWeight: getEffectiveWeight(font),
                      }}
                    >
                      {state.previewText.trim() || font.family}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Editorial Typographic Specimen Rows (NOT an image gallery grid) */}
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
            {state.fonts.map((font) => {
              const activeWeight = getEffectiveWeight(font);
              const isCompared = state.compareFamilies.includes(font.family);
              const failedLoad = fontStatus[font.family] === 'error';

              return (
                <article
                  key={font.family}
                  className="py-4 first:pt-1 last:pb-2 space-y-2.5 group"
                >
                  {/* Row Header: Real-font title + Metadata + Per-card Weight + Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => void openDetailModal(font)}
                        className="text-left text-lg sm:text-xl font-bold text-zinc-950 dark:text-white hover:text-[#1E3A8A] dark:hover:text-blue-400 transition-colors cursor-pointer truncate"
                        style={{ fontFamily: `"${font.family}", sans-serif` }}
                      >
                        {font.family}
                      </button>

                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        {font.category} · {font.variantsCount} styles
                        {font.isVariable ? ' · Variable' : ''}
                      </span>

                      {failedLoad && (
                        <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                          Fallback sistem aktif
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {/* Per-font Weight Selector */}
                      {font.weights.length > 1 && (
                        <select
                          value={activeWeight}
                          onChange={(e) =>
                            setCardWeightOverride((prev) => ({
                              ...prev,
                              [font.family]: Number(e.target.value),
                            }))
                          }
                          aria-label={`Pilih weight ${font.family}`}
                          className="h-7 px-1.5 rounded bg-zinc-100/80 dark:bg-zinc-900 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 focus:outline-none cursor-pointer"
                        >
                          {font.weights.map((w) => (
                            <option key={w} value={Number(w)}>
                              {w}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleCompare(font.family)}
                        className={`h-7 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                          isCompared
                            ? 'bg-[#1E3A8A] text-white'
                            : 'bg-zinc-100/80 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                        title="Bandingkan font berdampingan"
                      >
                        {isCompared ? 'Dibandingkan' : 'Compare'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void openDetailModal(font)}
                        className="h-7 px-2.5 rounded bg-zinc-100/80 dark:bg-zinc-900 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        Detail
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadZip(font.family)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-[#1E3A8A] hover:bg-blue-800 text-white text-[11px] font-semibold cursor-pointer transition-colors"
                        title={`Unduh ${font.family} (.zip)`}
                      >
                        <Download className="w-3 h-3" />
                        <span>Unduh</span>
                      </button>

                      <a
                        href={font.specimenUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-7 w-7 inline-flex items-center justify-center rounded bg-zinc-100/80 dark:bg-zinc-900 text-zinc-500 hover:text-[#1E3A8A] dark:hover:text-blue-400"
                        title={`Buka ${font.family} di Google Fonts`}
                        aria-label={`Buka ${font.family} di Google Fonts`}
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  {/* Live Real-Time Specimen Canvas */}
                  <div
                    onClick={() => void openDetailModal(font)}
                    className="text-zinc-950 dark:text-zinc-100 leading-[1.28] break-words cursor-pointer pt-0.5"
                    style={{
                      fontFamily: `"${font.family}", system-ui, sans-serif`,
                      fontSize: `${isSingleView ? state.previewSize : Math.min(state.previewSize, 26)}px`,
                      fontWeight: activeWeight,
                    }}
                  >
                    {state.previewText.trim() || `${font.family} — The quick brown fox`}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </HubPanelShell>

      {/* In-Panel Google Font Detail & Official Files Modal */}
      {activeFontModal && (
        <div
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-5"
          onClick={() => setActiveFontModal(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Detail font ${activeFontModal.family}`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[90dvh] sm:max-w-2xl rounded-t-xl sm:rounded-xl overflow-hidden bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#1E3A8A] dark:text-blue-400">
                  Google Fonts · {activeFontModal.category}
                </span>
                <h3
                  className="text-2xl font-bold text-zinc-950 dark:text-white truncate mt-0.5"
                  style={{ fontFamily: `"${activeFontModal.family}", sans-serif` }}
                >
                  {activeFontModal.family}
                </h3>
                {activeFontModal.designers.length > 0 && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Desainer: {activeFontModal.designers.join(', ')}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveFontModal(null)}
                className="w-8 h-8 rounded-md flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                aria-label="Tutup detail font"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Weight Waterfall Specimen inside Modal */}
              <div className="space-y-2.5 pb-4 border-b border-zinc-200/70 dark:border-zinc-800">
                <div className="text-[11px] font-mono text-zinc-500 uppercase">
                  Variasi Ketebalan ({activeFontModal.weights.join(', ')})
                </div>
                <div className="space-y-2">
                  {activeFontModal.weights.slice(0, 6).map((w) => (
                    <div key={w} className="flex items-baseline gap-3">
                      <span className="text-[10px] font-mono text-zinc-400 w-9 shrink-0">
                        {w}
                      </span>
                      <div
                        className="text-base sm:text-lg text-zinc-950 dark:text-zinc-100 truncate"
                        style={{
                          fontFamily: `"${activeFontModal.family}", sans-serif`,
                          fontWeight: Number(w) || 400,
                        }}
                      >
                        {state.previewText.trim() || activeFontModal.family}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* CSS Link Embed */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono text-zinc-500 uppercase">
                    Embed CSS Google Fonts
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCss(activeFontModal.family, activeFontModal.cssUrl)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-blue-400 cursor-pointer"
                  >
                    {copiedFamily === activeFontModal.family ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span>Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Salin &lt;link&gt;</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-2.5 rounded-md bg-zinc-100 dark:bg-zinc-900 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 overflow-x-auto">
                  {`<link rel="stylesheet" href="${activeFontModal.cssUrl}">`}
                </pre>
              </div>

              {/* Official Downloads (.zip + Individual .ttf/.woff2 files) */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-zinc-500 uppercase">
                    Unduh Resmi
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadZip(activeFontModal.family)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      <FileArchive className="w-3.5 h-3.5" />
                      <span>Unduh Semua (.zip)</span>
                    </button>
                    <a
                      href={activeFontModal.specimenUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-[#1E3A8A]"
                    >
                      <span>fonts.google.com</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {manifestLoading ? (
                  <p className="text-xs text-zinc-500">Memuat berkas font resmi...</p>
                ) : fontManifest?.files && fontManifest.files.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {fontManifest.files.slice(0, 8).map((file) => (
                      <button
                        key={file.filename}
                        type="button"
                        onClick={() => handleDownloadSingleFile(file.url, file.filename)}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="truncate">{file.filename}</span>
                        </span>
                        <span className="text-[10px] font-mono uppercase text-[#1E3A8A] dark:text-blue-400 shrink-0">
                          {file.format}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
