import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ChangeEvent, ClipboardEvent, FormEvent, RefObject } from 'react';
import {
  buildSocialProxyUrl,
  getVaultItemMedia,
  isLocalVideoRefUrl,
  isSafeRasterDataUrl,
  isSocialCdnNeedingProxy,
  isSocialCdnProxyEligible,
  type SecretVaultItem,
  type SocialPlatform,
  type VaultMediaItem,
} from '../../lib/secretVault';
import { PlatformBrandIcon } from './VaultFeedCard';

interface DeleteConfirmSheetProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteConfirmSheet({
  open,
  title,
  description,
  confirmLabel = 'Hapus',
  busy = false,
  onCancel,
  onConfirm,
}: DeleteConfirmSheetProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onCancel}
          className="fixed inset-0 z-[200030] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] bg-black/82 backdrop-blur-2xl border-t sm:border border-white/[0.14] rounded-t-2xl sm:rounded-2xl shadow-2xl px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5"
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto" />
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-full bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 size={20} strokeWidth={1.9} />
              </div>
              <div className="min-w-0">
                <h3 className="text-[17px] font-semibold text-white">{title}</h3>
                <p className="text-sm text-zinc-400 mt-1 leading-relaxed">{description}</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="flex-1 min-h-[48px] rounded-full border border-white/[0.16] text-white text-[15px] font-medium hover:bg-white/[0.08] active:scale-[0.98] transition-all cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                className="flex-1 min-h-[48px] rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[15px] font-semibold active:scale-[0.98] transition-all cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {busy && <Loader2 size={18} className="animate-spin" />}
                <span>{confirmLabel}</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function resolvePreviewImageSrc(rawUrl?: string): { src: string; proxied: boolean } {
  if (!rawUrl) return { src: '', proxied: false };
  if (isLocalVideoRefUrl(rawUrl)) return { src: '', proxied: false };
  if (isSafeRasterDataUrl(rawUrl)) return { src: rawUrl, proxied: false };
  if (isSocialCdnNeedingProxy(rawUrl)) {
    return { src: buildSocialProxyUrl(rawUrl), proxied: true };
  }
  return { src: rawUrl, proxied: false };
}

function PreviewImageSlide({
  rawUrl,
  alt,
  className,
  onDimensions,
  onReady,
}: {
  rawUrl: string;
  alt: string;
  className?: string;
  onDimensions?: (url: string, width: number, height: number) => void;
  onReady?: () => void;
}) {
  const [state, setState] = useState<{ src: string; proxied: boolean; failed: boolean }>(() => {
    const initial = resolvePreviewImageSrc(rawUrl);
    return { ...initial, failed: false };
  });

  useEffect(() => {
    const initial = resolvePreviewImageSrc(rawUrl);
    setState({ ...initial, failed: false });
  }, [rawUrl]);

  if (!state.src || state.failed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-white/35">
        <ImageIcon size={28} strokeWidth={1.4} />
        <span className="text-[11px]">Pratinjau tidak tersedia</span>
      </div>
    );
  }

  return (
    <img
      src={state.src}
      alt={alt}
      referrerPolicy="no-referrer"
      decoding="async"
      onLoad={(e) => {
        const el = e.currentTarget;
        if (el.naturalWidth > 0 && el.naturalHeight > 0) {
          onDimensions?.(rawUrl, el.naturalWidth, el.naturalHeight);
          onReady?.();
        }
      }}
      onError={() => {
        if (!state.proxied && rawUrl && isSocialCdnProxyEligible(rawUrl)) {
          setState({ src: buildSocialProxyUrl(rawUrl), proxied: true, failed: false });
          return;
        }
        setState((prev) => ({ ...prev, failed: true }));
      }}
      className={className}
    />
  );
}

interface AddEditBottomSheetProps {
  open: boolean;
  isEditing: boolean;
  floatingOverViewer?: boolean;
  primaryUrlInput: string;
  onPrimaryUrlChange: (v: string) => void;
  onPrimaryUrlPaste: (e: ClipboardEvent<HTMLInputElement>) => void;
  onPasteFromClipboard: () => void;
  onExtractNow: () => void;
  isExtracting: boolean;
  extractError: string;
  titleInput: string;
  onTitleChange: (v: string) => void;
  accountNameInput?: string;
  onAccountNameChange?: (v: string) => void;
  captionInput?: string;
  onCaptionChange?: (v: string) => void;
  categoryInput: string;
  onCategoryChange: (v: string) => void;
  availableCategories: string[];
  previewMedia: VaultMediaItem[];
  onRemovePreviewSlide: (idx: number) => void;
  onMediaDimensions?: (url: string, width: number, height: number) => void;
  showManualOptions: boolean;
  onToggleManualOptions: () => void;
  manualImageUrlsInput: string;
  onManualImageUrlsChange: (v: string) => void;
  isUploadingManual: boolean;
  isUploadingVideo: boolean;
  onManualFileUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onManualVideoUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  videoFileInputRef: RefObject<HTMLInputElement | null>;
  formError: string;
  autoSaveStatus?: string;
  isDuplicate?: boolean;
  onPreviewMediaReady?: () => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function AddEditBottomSheet({
  open,
  isEditing,
  floatingOverViewer = false,
  primaryUrlInput,
  onPrimaryUrlChange,
  onPrimaryUrlPaste,
  onPasteFromClipboard,
  onExtractNow,
  isExtracting,
  extractError,
  titleInput,
  onTitleChange,
  accountNameInput = '',
  onAccountNameChange,
  captionInput = '',
  onCaptionChange,
  categoryInput,
  onCategoryChange,
  availableCategories,
  previewMedia,
  onRemovePreviewSlide,
  onMediaDimensions,
  showManualOptions,
  onToggleManualOptions,
  manualImageUrlsInput,
  onManualImageUrlsChange,
  isUploadingManual,
  isUploadingVideo,
  onManualFileUpload,
  onManualVideoUpload,
  fileInputRef,
  videoFileInputRef,
  formError,
  autoSaveStatus = '',
  isDuplicate = false,
  onPreviewMediaReady,
  onClose,
  onSubmit,
}: AddEditBottomSheetProps) {
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [playingVideoUrl, setPlayingVideoUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setActiveSlideIdx(0);
      setPlayingVideoUrl(null);
      return;
    }
    if (activeSlideIdx >= previewMedia.length) {
      setActiveSlideIdx(Math.max(0, previewMedia.length - 1));
    }
  }, [open, previewMedia.length, activeSlideIdx]);

  useEffect(() => {
    setPlayingVideoUrl(null);
  }, [activeSlideIdx]);

  const activeMedia = previewMedia[activeSlideIdx] || null;
  const activeVideoSrc =
    activeMedia?.type === 'video' && !isLocalVideoRefUrl(activeMedia.url)
      ? isSocialCdnNeedingProxy(activeMedia.url)
        ? buildSocialProxyUrl(activeMedia.url)
        : activeMedia.url
      : '';
  const activeVideoPosterSrc =
    activeMedia?.type === 'video' && activeMedia.poster ? activeMedia.poster : '';

  const compact = floatingOverViewer;
  const inputHeightClass = compact ? 'min-h-[38px] text-[13px] px-3' : 'min-h-[42px] text-[14px] px-3.5';
  const labelClass = compact
    ? 'block text-[11px] font-medium text-white/55'
    : 'block text-[12px] font-medium text-white/60';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className={`fixed inset-0 z-[200020] flex items-start justify-center pt-[max(0.55rem,env(safe-area-inset-top))] sm:pt-5 px-2 sm:px-5 ${
            compact
              ? 'bg-black/35 backdrop-blur-[3px]'
              : 'bg-black/55 backdrop-blur-md'
          }`}
        >
          {/* Single unified black frosted-glass shape docked at top-center (landscape on desktop) */}
          <motion.form
            onSubmit={onSubmit}
            initial={{ y: -24, opacity: 0, scale: 0.985 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -18, opacity: 0, scale: 0.985 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full overflow-hidden bg-black/82 backdrop-blur-2xl border border-white/[0.14] shadow-[0_28px_80px_rgba(0,0,0,0.78)] rounded-2xl ${
              compact
                ? 'max-w-[960px] h-[min(56dvh,470px)] sm:h-[min(52dvh,500px)] grid grid-cols-12'
                : 'max-w-[1040px] max-h-[82dvh] sm:h-[min(58dvh,510px)] grid grid-cols-1 sm:grid-cols-12'
            }`}
          >
            {/* Floating close button on top-right of the unified shape */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className={`absolute z-20 rounded-full bg-black/55 hover:bg-white/[0.16] backdrop-blur-xl border border-white/[0.14] text-white/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer ${
                compact ? 'top-2 right-2 w-7 h-7' : 'top-3 right-3 w-9 h-9'
              }`}
            >
              <X size={compact ? 14 : 17} />
            </button>

            {/* LEFT COLUMN: ALL inputs, controls, errors, and Simpan button */}
            <div
              className={`min-h-0 flex flex-col ${
                compact
                  ? 'col-span-7 sm:col-span-6 lg:col-span-5'
                  : 'sm:col-span-6 lg:col-span-5'
              }`}
            >
              {/* Title header inside left column */}
              <div
                className={`shrink-0 flex items-center justify-between border-b border-white/[0.08] ${
                  compact ? 'px-3 py-2' : 'px-4 sm:px-5 pt-3.5 pb-3 pr-14 sm:pr-5'
                }`}
              >
                <h2
                  className={`${
                    compact ? 'text-[13px] sm:text-[14px]' : 'text-[16px] sm:text-[17px]'
                  } font-semibold text-white tracking-tight truncate`}
                >
                  {isEditing ? 'Edit Media' : 'Tambah Link Baru'}
                </h2>
              </div>

              {/* Scrollable form fields */}
              <div
                className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${
                  compact ? 'px-3 py-2.5 space-y-2' : 'px-4 sm:px-5 py-3.5 space-y-3'
                }`}
              >
                {/* Paste Link Input */}
                <div className="space-y-1">
                  <label className={labelClass}>
                    Link (Instagram, X, Threads, MP4/M3U8)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="url"
                      inputMode="url"
                      autoFocus={!isEditing}
                      value={primaryUrlInput}
                      onChange={(e) => onPrimaryUrlChange(e.target.value)}
                      onPaste={onPrimaryUrlPaste}
                      placeholder="https://..."
                      className={`flex-1 min-w-0 rounded-xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] text-white placeholder:text-white/25 outline-none transition-colors ${inputHeightClass}`}
                    />
                    <button
                      type="button"
                      onClick={onPasteFromClipboard}
                      aria-label="Tempel dari clipboard"
                      title="Tempel"
                      className={`${
                        compact ? 'w-[38px] h-[38px]' : 'w-[42px] h-[42px]'
                      } shrink-0 rounded-xl border border-white/[0.14] bg-white/[0.04] hover:border-[#1d9bf0] hover:text-[#1d9bf0] text-white/80 flex items-center justify-center cursor-pointer transition-colors`}
                    >
                      <ClipboardPaste size={compact ? 15 : 17} />
                    </button>
                  </div>
                  {primaryUrlInput.trim() && !isExtracting && previewMedia.length === 0 && (
                    <button
                      type="button"
                      onClick={onExtractNow}
                      className="text-[11.5px] font-medium text-[#38bdf8] hover:underline cursor-pointer pt-0.5"
                    >
                      Ambil media dari link ini
                    </button>
                  )}
                </div>

                {/* Extraction Status / Error */}
                {isExtracting && (
                  <div className="flex items-center gap-2 rounded-xl border border-[#1d9bf0]/25 bg-[#1d9bf0]/10 px-3 py-2 text-[12px] text-[#7cc8fb]">
                    <Loader2 size={14} className="animate-spin shrink-0" />
                    <span>Mengambil media...</span>
                  </div>
                )}

                {autoSaveStatus && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-950/40 px-3 py-2 text-[11.5px] text-emerald-200 leading-snug">
                    <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />
                    <span>{autoSaveStatus}</span>
                  </div>
                )}

                {extractError && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-950/35 px-3 py-2 text-[11.5px] text-amber-200 leading-snug">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>{extractError}</span>
                  </div>
                )}

                {/* Category Picker */}
                <div className="space-y-1">
                  <label className={labelClass}>Kategori</label>
                  <input
                    type="text"
                    list="vault-category-list"
                    value={categoryInput}
                    onChange={(e) => onCategoryChange(e.target.value)}
                    placeholder="Desain, Referensi, Inspirasi"
                    className={`w-full rounded-xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] text-white placeholder:text-white/25 outline-none transition-colors ${inputHeightClass}`}
                  />
                  <datalist id="vault-category-list">
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                  {availableCategories.length > 0 && (
                    <div className="flex items-center gap-1 overflow-x-auto pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {availableCategories.slice(0, 12).map((cat) => {
                        const active = categoryInput.trim() === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => onCategoryChange(active ? '' : cat)}
                            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1d9bf0] text-white'
                                : 'border border-white/[0.12] bg-white/[0.04] text-white/70 hover:bg-white/[0.1]'
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Title & Account Name */}
                <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'}>
                  <div className="space-y-1">
                    <label className={labelClass}>Judul (opsional)</label>
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => onTitleChange(e.target.value)}
                      placeholder="Judul singkat..."
                      className={`w-full rounded-xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] text-white placeholder:text-white/25 outline-none transition-colors ${inputHeightClass}`}
                    />
                  </div>
                  {onAccountNameChange && (
                    <div className="space-y-1">
                      <label className={labelClass}>Nama akun</label>
                      <input
                        type="text"
                        value={accountNameInput}
                        onChange={(e) => onAccountNameChange(e.target.value)}
                        placeholder="@namaakun"
                        className={`w-full rounded-xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] text-white placeholder:text-white/25 outline-none transition-colors ${inputHeightClass}`}
                      />
                    </div>
                  )}
                </div>

                {/* Caption */}
                {onCaptionChange && (
                  <div className="space-y-1">
                    <label className={labelClass}>Caption</label>
                    <textarea
                      rows={compact ? 2 : 3}
                      value={captionInput}
                      onChange={(e) => onCaptionChange(e.target.value)}
                      placeholder="Teks caption konten..."
                      className={`w-full rounded-xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] text-white placeholder:text-white/25 outline-none transition-colors resize-none ${
                        compact ? 'px-3 py-2 text-[12.5px]' : 'px-3.5 py-2.5 text-[14px]'
                      }`}
                    />
                  </div>
                )}

                {/* Collapsible Manual Upload Fallback */}
                <div className="space-y-2 pt-0.5">
                  <button
                    type="button"
                    onClick={onToggleManualOptions}
                    className="text-[11.5px] font-medium text-white/50 hover:text-white cursor-pointer transition-colors"
                  >
                    {showManualOptions ? 'Sembunyikan unggah manual' : 'Unggah gambar/video manual'}
                  </button>

                  {showManualOptions && (
                    <div className="space-y-2.5 rounded-xl border border-white/[0.1] bg-white/[0.03] p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isUploadingManual}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full border border-white/[0.14] bg-white/[0.05] hover:bg-white/[0.12] text-[12px] text-white cursor-pointer"
                        >
                          {isUploadingManual ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Upload size={14} />
                          )}
                          <span>Gambar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => videoFileInputRef.current?.click()}
                          disabled={isUploadingVideo}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full border border-white/[0.14] bg-white/[0.05] hover:bg-white/[0.12] text-[12px] text-white cursor-pointer"
                        >
                          {isUploadingVideo ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Film size={14} />
                          )}
                          <span>Video</span>
                        </button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={onManualFileUpload}
                          className="hidden"
                        />
                        <input
                          ref={videoFileInputRef}
                          type="file"
                          accept="video/*"
                          onChange={onManualVideoUpload}
                          className="hidden"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={manualImageUrlsInput}
                        onChange={(e) => onManualImageUrlsChange(e.target.value)}
                        placeholder="Atau tempel URL gambar/video langsung (1 per baris)..."
                        className="w-full rounded-xl border border-white/[0.12] focus:border-[#1d9bf0] bg-black/50 px-3 py-2 text-[12px] text-white placeholder:text-white/25 outline-none resize-none font-mono"
                      />
                    </div>
                  )}
                </div>

                {formError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-950/45 px-3 py-2 text-[12px] text-rose-200 leading-snug">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}
              </div>

              {/* Pinned action footer inside left column */}
              <div
                className={`shrink-0 border-t border-white/[0.08] bg-black/35 flex items-center gap-2 ${
                  compact
                    ? 'px-3 py-2'
                    : 'px-4 sm:px-5 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] sm:pb-3.5'
                }`}
              >
                <button
                  type="submit"
                  disabled={isExtracting || isUploadingManual || isUploadingVideo}
                  className={`flex-1 ${
                    compact ? 'min-h-[38px] text-[13px]' : 'min-h-[44px] text-[14.5px]'
                  } rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-50 text-white font-semibold active:scale-[0.985] transition-all duration-150 cursor-pointer inline-flex items-center justify-center gap-2 shadow-lg shadow-[#1d9bf0]/20`}
                >
                  {(isExtracting || isUploadingManual || isUploadingVideo) && (
                    <Loader2 size={compact ? 14 : 16} className="animate-spin" />
                  )}
                  <span>{isEditing ? 'Simpan Perubahan' : 'Simpan'}</span>
                </button>
              </div>
            </div>

            {/* RIGHT COLUMN: Full-ratio media preview filling the shape height */}
            <div
              className={`relative min-h-0 flex flex-col bg-black/45 ${
                compact
                  ? 'col-span-5 sm:col-span-6 lg:col-span-7 border-l border-white/[0.08]'
                  : 'sm:col-span-6 lg:col-span-7 h-[220px] sm:h-full border-t sm:border-t-0 sm:border-l border-white/[0.08]'
              }`}
            >
              <div className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden p-2 sm:p-4">
                {activeMedia ? (
                  <>
                    {activeMedia.type === 'video' ? (
                      playingVideoUrl === activeMedia.url && activeVideoSrc ? (
                        <video
                          src={activeVideoSrc}
                          poster={
                            activeVideoPosterSrc
                              ? resolvePreviewImageSrc(activeVideoPosterSrc).src
                              : undefined
                          }
                          controls
                          autoPlay
                          playsInline
                          onLoadedMetadata={() => onPreviewMediaReady?.()}
                          onCanPlay={() => onPreviewMediaReady?.()}
                          className="w-full h-full max-w-full max-h-full object-contain rounded-xl"
                        />
                      ) : activeVideoPosterSrc ? (
                        <div className="relative w-full h-full flex items-center justify-center">
                          <PreviewImageSlide
                            rawUrl={activeVideoPosterSrc}
                            alt={`Pratinjau video ${activeSlideIdx + 1}`}
                            onDimensions={onMediaDimensions}
                            onReady={
                              !isEditing && !isDuplicate && activeVideoSrc
                                ? undefined
                                : onPreviewMediaReady
                            }
                            className="w-full h-full max-w-full max-h-full object-contain rounded-xl"
                          />
                          {!isEditing && !isDuplicate && activeVideoSrc && (
                            <video
                              src={activeVideoSrc}
                              preload="metadata"
                              muted
                              playsInline
                              className="hidden"
                              aria-hidden="true"
                              onLoadedMetadata={() => onPreviewMediaReady?.()}
                              onCanPlay={() => onPreviewMediaReady?.()}
                            />
                          )}
                          {activeVideoSrc && (
                            <button
                              type="button"
                              onClick={() => setPlayingVideoUrl(activeMedia.url)}
                              aria-label="Putar pratinjau video"
                              className="absolute inset-0 m-auto w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-black/65 hover:bg-black/80 backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                            >
                              <Play size={22} fill="currentColor" className="ml-0.5" />
                            </button>
                          )}
                        </div>
                      ) : activeVideoSrc ? (
                        <video
                          src={activeVideoSrc}
                          controls
                          playsInline
                          preload="metadata"
                          onLoadedMetadata={() => onPreviewMediaReady?.()}
                          onCanPlay={() => onPreviewMediaReady?.()}
                          className="w-full h-full max-w-full max-h-full object-contain rounded-xl"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-2 text-white/45">
                          <Film size={32} strokeWidth={1.5} />
                          <span className="text-[12px]">Video lokal siap disimpan</span>
                        </div>
                      )
                    ) : (
                      <PreviewImageSlide
                        rawUrl={activeMedia.url}
                        alt={`Pratinjau ${activeSlideIdx + 1}`}
                        onDimensions={onMediaDimensions}
                        onReady={onPreviewMediaReady}
                        className="w-full h-full max-w-full max-h-full object-contain rounded-xl"
                      />
                    )}

                    {/* Loading overlay when re-extracting */}
                    {isExtracting && (
                      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px] flex items-center justify-center">
                        <Loader2 size={24} className="animate-spin text-white/80" />
                      </div>
                    )}

                    {/* Remove current slide button */}
                    <button
                      type="button"
                      onClick={() => onRemovePreviewSlide(activeSlideIdx)}
                      aria-label={`Hapus slide ${activeSlideIdx + 1}`}
                      title="Hapus slide ini"
                      className={`absolute left-2.5 top-2.5 z-10 rounded-full bg-black/65 hover:bg-rose-600/85 backdrop-blur-md border border-white/[0.14] text-white/85 hover:text-white flex items-center gap-1 px-2.5 ${
                        compact ? 'h-6 text-[10px]' : 'h-7 text-[11px]'
                      } cursor-pointer transition-colors`}
                    >
                      <Trash2 size={compact ? 11 : 12} />
                      <span>Hapus</span>
                    </button>

                    {/* Carousel prev/next */}
                    {previewMedia.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveSlideIdx((i) => (i - 1 + previewMedia.length) % previewMedia.length)
                          }
                          aria-label="Slide sebelumnya"
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/[0.16] text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveSlideIdx((i) => (i + 1) % previewMedia.length)}
                          aria-label="Slide berikutnya"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/[0.16] text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <ChevronRight size={16} />
                        </button>
                        <div className="absolute bottom-2.5 right-3 rounded-full bg-black/65 backdrop-blur-md border border-white/[0.14] px-2.5 py-0.5 text-[11px] font-medium text-white/90 tabular-nums">
                          {activeSlideIdx + 1} / {previewMedia.length}
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2.5 text-center px-4">
                    {isExtracting ? (
                      <>
                        <Loader2 size={compact ? 22 : 28} className="animate-spin text-[#38bdf8]" />
                        <p className={`${compact ? 'text-[11px]' : 'text-[13px]'} text-white/60`}>
                          Mengambil pratinjau...
                        </p>
                      </>
                    ) : (
                      <>
                        <div
                          className={`${
                            compact ? 'w-10 h-10' : 'w-14 h-14'
                          } rounded-2xl bg-white/[0.05] border border-white/[0.1] flex items-center justify-center text-white/30`}
                        >
                          <ImageIcon size={compact ? 18 : 24} strokeWidth={1.5} />
                        </div>
                        <p className={`${compact ? 'text-[11px]' : 'text-[13px]'} text-white/40 max-w-[200px]`}>
                          Pratinjau konten tampil penuh di sini
                        </p>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Mini carousel thumbnail selector strip */}
              {previewMedia.length > 1 && (
                <div className="shrink-0 border-t border-white/[0.08] bg-black/30 px-2.5 py-2 flex items-center justify-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {previewMedia.map((m, idx) => {
                    const thumbRaw = m.type === 'video' ? m.poster || '' : m.url;
                    const active = idx === activeSlideIdx;
                    return (
                      <button
                        key={`${m.url}-${idx}`}
                        type="button"
                        onClick={() => setActiveSlideIdx(idx)}
                        className={`relative shrink-0 rounded-lg overflow-hidden border transition-all cursor-pointer ${
                          compact ? 'w-8 h-10' : 'w-10 h-12'
                        } ${
                          active
                            ? 'border-[#1d9bf0] ring-1 ring-[#1d9bf0]/60 opacity-100'
                            : 'border-white/[0.14] opacity-55 hover:opacity-90'
                        }`}
                      >
                        {thumbRaw ? (
                          <PreviewImageSlide
                            rawUrl={thumbRaw}
                            alt={`Thumb ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-zinc-900 flex items-center justify-center text-white/40">
                            <Film size={12} />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface DuplicateLinkModalProps {
  item: SecretVaultItem | null;
  onClose: () => void;
  onOpenExisting: (item: SecretVaultItem) => void;
}

export function DuplicateLinkModal({
  item,
  onClose,
  onOpenExisting,
}: DuplicateLinkModalProps) {
  const mediaList = item ? getVaultItemMedia(item) : [];
  const primary = mediaList[0];
  const isVideo = primary?.type === 'video';
  const rawThumb = item
    ? isVideo
      ? primary?.poster ||
        mediaList.find((m) => m.type === 'image')?.url ||
        (item.imageUrl && !/\.(mp4|webm|mov|m4v|m3u8)(\?|$)/i.test(item.imageUrl)
          ? item.imageUrl
          : '')
      : primary?.url || item.imageUrl || ''
    : '';

  const itemPlatform: SocialPlatform = item?.platform || 'website';
  const platformLabel =
    itemPlatform === 'x'
      ? 'X'
      : itemPlatform === 'instagram'
      ? 'Instagram'
      : itemPlatform === 'threads'
      ? 'Threads'
      : 'Browser';
  const accountLabel = (item?.accountName || item?.hostname || '').trim();
  const displayAccount =
    accountLabel && accountLabel !== 'lokal'
      ? (itemPlatform === 'x' || itemPlatform === 'instagram' || itemPlatform === 'threads') &&
        !accountLabel.startsWith('@') &&
        !accountLabel.includes(' ') &&
        !accountLabel.includes('.')
        ? `@${accountLabel}`
        : accountLabel
      : '';
  const displayCaption = (item?.caption || item?.title || item?.note || '').trim();

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[200040] bg-black/65 backdrop-blur-md flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.94, y: 12, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, y: 8, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] rounded-2xl bg-black/84 backdrop-blur-2xl border border-amber-400/25 shadow-[0_28px_80px_rgba(0,0,0,0.82)] overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/[0.08]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/25 text-amber-300 flex items-center justify-center shrink-0">
                  <AlertCircle size={20} strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[16px] font-semibold text-white leading-tight">
                    Konten Sudah Ada
                  </h3>
                  <p className="text-[12.5px] text-amber-200/80 mt-1 leading-snug">
                    Link yang sama tidak bisa ditambahkan dua kali ke Secret Lock.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pemberitahuan"
                className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-white/60 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Existing Content Preview */}
            <div className="p-4">
              <div className="flex gap-3 rounded-xl bg-white/[0.04] border border-white/[0.1] p-2.5 items-start">
                <div className="relative w-20 aspect-[4/5] rounded-lg overflow-hidden bg-zinc-950 border border-white/[0.1] shrink-0">
                  {rawThumb ? (
                    <PreviewImageSlide
                      rawUrl={rawThumb}
                      alt={displayCaption || displayAccount || 'Konten yang sudah ada'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/35">
                      <Film size={20} />
                    </div>
                  )}
                  {isVideo && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
                      <div className="w-7 h-7 rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white">
                        <Play size={12} fill="currentColor" className="ml-0.5" />
                      </div>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5 py-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] border border-white/[0.12] px-2 py-0.5 text-[10px] font-medium text-white/90">
                      <PlatformBrandIcon platform={itemPlatform} className="w-3 h-3" />
                      <span>{platformLabel}</span>
                    </span>
                    {item.category && (
                      <span className="truncate rounded-full bg-[#1d9bf0]/15 border border-[#1d9bf0]/30 px-2 py-0.5 text-[10px] font-medium text-[#7cc8fb]">
                        {item.category}
                      </span>
                    )}
                  </div>

                  {displayAccount && (
                    <p className="text-[13px] font-semibold text-white truncate">
                      {displayAccount}
                    </p>
                  )}

                  <p className="text-[12px] text-zinc-400 leading-snug line-clamp-3">
                    {displayCaption || item.sourceUrl || 'Tanpa caption'}
                  </p>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2.5 px-4 pb-4">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[42px] rounded-xl border border-white/[0.15] bg-white/[0.04] hover:bg-white/[0.1] text-white/90 text-[13.5px] font-medium transition-colors cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => onOpenExisting(item)}
                className="flex-1 min-h-[42px] rounded-xl bg-[#1d9bf0] hover:bg-[#1a8cd8] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-lg shadow-[#1d9bf0]/20"
              >
                <ExternalLink size={15} />
                <span>Buka Konten</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}


