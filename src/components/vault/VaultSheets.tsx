import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ClipboardPaste,
  Film,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ChangeEvent, ClipboardEvent, FormEvent, RefObject } from 'react';
import type { VaultMediaItem } from '../../lib/secretVault';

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
            className="w-full max-w-[460px] bg-zinc-950/80 backdrop-blur-2xl border-t sm:border border-white/[0.14] rounded-t-2xl sm:rounded-2xl shadow-2xl px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5"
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
  onClose,
  onSubmit,
}: AddEditBottomSheetProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className={`fixed inset-0 z-[200020] flex justify-center ${
            floatingOverViewer
              ? 'items-start bg-black/30 backdrop-blur-[2px] pt-[max(0.6rem,env(safe-area-inset-top))] sm:pt-4 px-2.5 sm:px-5'
              : 'items-end sm:items-center bg-black/65 backdrop-blur-sm sm:p-4'
          }`}
        >
          <motion.div
            initial={floatingOverViewer ? { y: -28, opacity: 0, scale: 0.98 } : { y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={floatingOverViewer ? { y: -24, opacity: 0, scale: 0.98 } : { y: 40, opacity: 0 }}
            transition={{ duration: 0.19, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full overflow-y-auto bg-zinc-950/78 backdrop-blur-2xl border border-white/[0.14] shadow-[0_24px_64px_rgba(0,0,0,0.6)] ${
              floatingOverViewer
                ? 'max-w-[460px] lg:max-w-[920px] max-h-[56dvh] sm:max-h-[48dvh] rounded-2xl'
                : 'max-w-[540px] max-h-[90dvh] border-b-0 sm:border-b rounded-t-2xl sm:rounded-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]'
            }`}
          >
            <div
              className={`sticky top-0 z-10 bg-zinc-950/70 backdrop-blur-xl border-b border-white/[0.08] flex items-center justify-between ${
                floatingOverViewer ? 'px-3.5 py-2' : 'px-4 pt-2.5 pb-3'
              }`}
            >
              <div>
                {!floatingOverViewer && (
                  <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mb-2.5 -mt-1" />
                )}
                <h2 className={`${floatingOverViewer ? 'text-[14px] sm:text-[15px]' : 'text-[17px]'} font-semibold text-white`}>
                  {isEditing ? 'Edit Media' : 'Tambah Link Baru'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className={`${
                  floatingOverViewer ? 'w-8 h-8' : 'w-10 h-10 -mr-1.5'
                } rounded-full hover:bg-white/[0.12] text-white/65 hover:text-white flex items-center justify-center transition-colors cursor-pointer`}
              >
                <X size={floatingOverViewer ? 17 : 20} />
              </button>
            </div>

            <form
              onSubmit={onSubmit}
              className={
                floatingOverViewer
                  ? 'p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 items-start'
                  : 'p-4 space-y-4'
              }
            >
              <div className={floatingOverViewer ? 'lg:col-span-6 space-y-2.5' : 'space-y-4'}>
              {/* Paste Link Input */}
              <div className="space-y-1.5">
                <label className="block text-[13px] font-medium text-zinc-400">
                  Link (Instagram, X, Threads, atau URL MP4/M3U8)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    inputMode="url"
                    autoFocus={!isEditing}
                    value={primaryUrlInput}
                    onChange={(e) => onPrimaryUrlChange(e.target.value)}
                    onPaste={onPrimaryUrlPaste}
                    placeholder="https://..."
                    className="flex-1 min-w-0 min-h-[48px] rounded-2xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] px-4 text-[15px] text-white placeholder:text-zinc-600 outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={onPasteFromClipboard}
                    aria-label="Tempel dari clipboard"
                    title="Tempel"
                    className="w-12 h-12 shrink-0 rounded-2xl border border-white/[0.14] hover:border-[#1d9bf0] hover:text-[#1d9bf0] text-zinc-200 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ClipboardPaste size={19} />
                  </button>
                </div>
                {primaryUrlInput.trim() && !isExtracting && previewMedia.length === 0 && (
                  <button
                    type="button"
                    onClick={onExtractNow}
                    className="text-[13px] font-medium text-[#1d9bf0] hover:underline cursor-pointer pt-0.5"
                  >
                    Ambil media dari link ini
                  </button>
                )}
              </div>

              {/* Extraction Status / Error */}
              {isExtracting && (
                <div className="flex items-center gap-2.5 rounded-2xl border border-[#1d9bf0]/25 bg-[#1d9bf0]/10 px-4 py-3 text-sm text-[#7cc8fb]">
                  <Loader2 size={17} className="animate-spin shrink-0" />
                  <span>Mengambil media dari link...</span>
                </div>
              )}

              {extractError && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-950/35 px-4 py-3 text-[13px] text-amber-200 leading-relaxed">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{extractError}</span>
                </div>
              )}

              {/* Compact Media Preview Strip */}
              {previewMedia.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {previewMedia.map((m, idx) => (
                    <div
                      key={`${m.url}-${idx}`}
                      className="relative w-20 h-24 shrink-0 rounded-xl overflow-hidden border border-white/[0.14] bg-zinc-900"
                    >
                      {m.type === 'video' ? (
                        m.poster ? (
                          <img
                            src={m.poster}
                            alt={`Slide ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-500">
                            <Film size={20} />
                          </div>
                        )
                      ) : (
                        <img
                          src={m.url}
                          alt={`Slide ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => onRemovePreviewSlide(idx)}
                        aria-label={`Hapus slide ${idx + 1}`}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              </div>

              <div className={floatingOverViewer ? 'lg:col-span-6 space-y-2.5' : 'space-y-4'}>
              {/* Category Picker */}
              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-white/60">
                  Kategori
                </label>
                <input
                  type="text"
                  list="vault-category-list"
                  value={categoryInput}
                  onChange={(e) => onCategoryChange(e.target.value)}
                  placeholder="Contoh: Desain, Referensi, Inspirasi"
                  className="w-full min-h-[48px] rounded-2xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] px-4 text-[15px] text-white placeholder:text-zinc-600 outline-none transition-colors"
                />
                <datalist id="vault-category-list">
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
                {availableCategories.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {availableCategories.slice(0, 12).map((cat) => {
                      const active = categoryInput.trim() === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => onCategoryChange(active ? '' : cat)}
                          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1d9bf0] text-white'
                              : 'border border-white/[0.14] text-zinc-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Optional Title */}
              <div className="space-y-1.5">
                <label className="block text-[13px] font-medium text-zinc-400">
                  Judul (opsional)
                </label>
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => onTitleChange(e.target.value)}
                  placeholder="Tambahkan judul singkat..."
                  className="w-full min-h-[48px] rounded-2xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] px-4 text-[15px] text-white placeholder:text-zinc-600 outline-none transition-colors"
                />
              </div>

              {/* Account Name */}
              {onAccountNameChange && (
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-medium text-zinc-400">
                    Nama akun
                  </label>
                  <input
                    type="text"
                    value={accountNameInput}
                    onChange={(e) => onAccountNameChange(e.target.value)}
                    placeholder="Contoh: @namaakun atau nama kreator"
                    className="w-full min-h-[48px] rounded-2xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] px-4 text-[15px] text-white placeholder:text-zinc-600 outline-none transition-colors"
                  />
                </div>
              )}

              {/* Caption */}
              {onCaptionChange && (
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-medium text-zinc-400">
                    Caption
                  </label>
                  <textarea
                    rows={3}
                    value={captionInput}
                    onChange={(e) => onCaptionChange(e.target.value)}
                    placeholder="Teks caption konten..."
                    className="w-full rounded-2xl border border-white/[0.12] focus:border-[#1d9bf0] bg-white/[0.06] px-4 py-3 text-[15px] text-white placeholder:text-zinc-600 outline-none transition-colors resize-none"
                  />
                </div>
              )}

              {/* Collapsible Manual Upload Fallback */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={onToggleManualOptions}
                  className="text-[13px] font-medium text-zinc-400 hover:text-white cursor-pointer"
                >
                  {showManualOptions ? 'Sembunyikan unggah manual' : 'Unggah gambar/video manual'}
                </button>

                {showManualOptions && (
                  <div className="space-y-3 rounded-2xl border border-white/[0.1] bg-black p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploadingManual}
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-white/[0.16] hover:bg-white/[0.08] text-sm text-white cursor-pointer"
                      >
                        {isUploadingManual ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : (
                          <Upload size={16} />
                        )}
                        <span>Gambar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => videoFileInputRef.current?.click()}
                        disabled={isUploadingVideo}
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-white/[0.16] hover:bg-white/[0.08] text-sm text-white cursor-pointer"
                      >
                        {isUploadingVideo ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : (
                          <Film size={16} />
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
                      className="w-full rounded-2xl border border-white/[0.12] focus:border-[#1d9bf0] bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none resize-none font-mono"
                    />
                  </div>
                )}
              </div>

              {formError && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-[13px] text-rose-200 leading-relaxed">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isExtracting || isUploadingManual || isUploadingVideo}
                className={`w-full ${
                  floatingOverViewer ? 'min-h-[42px] text-[13.5px]' : 'min-h-[48px] text-[15px]'
                } rounded-2xl bg-[#1d9bf0] hover:bg-[#1a8cd8] disabled:opacity-50 text-white font-semibold active:scale-[0.985] transition-all duration-150 cursor-pointer inline-flex items-center justify-center gap-2`}
              >
                {isExtracting && <Loader2 size={17} className="animate-spin" />}
                <span>Simpan</span>
              </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
