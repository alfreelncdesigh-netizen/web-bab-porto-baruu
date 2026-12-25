import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Image as ImageIcon,
  Link2,
  Upload,
  RefreshCw,
  Check,
  AlertCircle,
  Globe,
} from 'lucide-react';
import {
  Project,
  categories,
  getInvitationUrl,
  isUndanganProject,
  sanitizeHttpsProjectUrl,
} from '../types/project';
import { saveProjectToBlob } from '../lib/contentStorage';
import { uploadPortfolioImageToVercelBlob } from '../lib/storageUploader';
import { resolveImageUrl } from '../lib/imageResolver';
import { useHideHeaderWhileOpen } from '../lib/overlayVisibility';

export interface AddKaryaModalProps {
  isOpen: boolean;
  editingProject?: Project | null;
  onClose: () => void;
  onSaved?: (saved: Project) => void;
}

type KaryaMode = 'image' | 'undangan';

const IMAGE_CATEGORIES = categories.filter(
  (cat) => cat !== 'Semua' && cat !== 'Undangan Digital'
);

interface FetchedPreview {
  thumbnailUrl: string;
  title: string;
  warning?: string;
}

async function fetchWebsiteThumbnail(rawUrl: string): Promise<FetchedPreview> {
  const safeUrl = sanitizeHttpsProjectUrl(rawUrl);
  if (!safeUrl) {
    return { thumbnailUrl: '', title: '', warning: 'Masukkan tautan HTTPS yang valid terlebih dahulu.' };
  }

  try {
    const res = await fetch(`/api/social-preview?url=${encodeURIComponent(safeUrl)}`, {
      method: 'GET',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!data) {
      return { thumbnailUrl: '', title: '', warning: 'Gagal membaca respons dari server.' };
    }

    const firstImage =
      Array.isArray(data.images) && data.images.length > 0
        ? String(data.images[0]?.proxyUrl || data.images[0]?.url || '').trim()
        : '';

    return {
      thumbnailUrl: firstImage,
      title: String(data.title || '').trim(),
      warning: firstImage
        ? undefined
        : String(
            data.warning ||
              'Thumbnail otomatis tidak ditemukan. Silakan unggah thumbnail secara manual.'
          ),
    };
  } catch {
    return {
      thumbnailUrl: '',
      title: '',
      warning: 'Gagal mengambil pratinjau tautan. Silakan unggah thumbnail secara manual.',
    };
  }
}

export default function AddKaryaModal({
  isOpen,
  editingProject = null,
  onClose,
  onSaved,
}: AddKaryaModalProps) {
  useHideHeaderWhileOpen(isOpen, 'add-karya-modal');

  const isEditing = Boolean(editingProject);
  const [mode, setMode] = useState<KaryaMode>('undangan');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Undangan Digital');
  const [description, setDescription] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [imageWidth, setImageWidth] = useState<number | undefined>(undefined);
  const [imageHeight, setImageHeight] = useState<number | undefined>(undefined);

  const [isFetchingPreview, setIsFetchingPreview] = useState(false);
  const [isUploadingThumb, setIsUploadingThumb] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [thumbBroken, setThumbBroken] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    setErrorMsg(null);
    setInfoMsg(null);
    setThumbBroken(false);

    if (editingProject) {
      const editIsUndangan = isUndanganProject(editingProject);
      setMode(editIsUndangan ? 'undangan' : 'image');
      setTitle(editingProject.title || '');
      setCategory(
        editingProject.category || (editIsUndangan ? 'Undangan Digital' : 'Poster')
      );
      setDescription(editingProject.description || '');
      setUrlInput(editIsUndangan ? getInvitationUrl(editingProject) || editingProject.link || '' : editingProject.link || '');
      setThumbnailUrl(editingProject.thumbnailUrl || editingProject.image || '');
      setImageWidth(editingProject.imageWidth);
      setImageHeight(editingProject.imageHeight);
    } else {
      setMode('undangan');
      setTitle('');
      setCategory('Undangan Digital');
      setDescription('');
      setUrlInput('');
      setThumbnailUrl('');
      setImageWidth(undefined);
      setImageHeight(undefined);
    }
  }, [isOpen, editingProject]);

  const handleSwitchMode = (nextMode: KaryaMode) => {
    if (isEditing) return;
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
    setThumbBroken(false);
    if (nextMode === 'undangan') {
      setCategory('Undangan Digital');
    } else if (category === 'Undangan Digital') {
      setCategory('Poster');
    }
  };

  const handleAutoFetchThumbnail = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setErrorMsg('Masukkan URL undangan terlebih dahulu.');
      return;
    }
    const safeUrl = sanitizeHttpsProjectUrl(trimmed);
    if (!safeUrl) {
      setErrorMsg('URL harus diawali https:// dan menuju domain publik yang valid.');
      return;
    }

    setIsFetchingPreview(true);
    const result = await fetchWebsiteThumbnail(safeUrl);
    setIsFetchingPreview(false);

    if (result.thumbnailUrl) {
      setThumbnailUrl(result.thumbnailUrl);
      setThumbBroken(false);
      setInfoMsg('Thumbnail otomatis berhasil diambil.');
    } else if (result.warning) {
      setErrorMsg(result.warning);
    }

    if (result.title && !title.trim()) {
      setTitle(result.title);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    setErrorMsg(null);
    setInfoMsg(null);
    setIsUploadingThumb(true);
    try {
      const uploaded = await uploadPortfolioImageToVercelBlob(file);
      setThumbnailUrl(uploaded.url);
      setImageWidth(uploaded.width);
      setImageHeight(uploaded.height);
      setThumbBroken(false);
      setInfoMsg(
        mode === 'undangan'
          ? 'Thumbnail manual berhasil diunggah.'
          : 'Gambar karya berhasil diunggah.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengunggah gambar. Pastikan format JPG/PNG/WebP maks 5 MB.');
    } finally {
      setIsUploadingThumb(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isUploadingThumb || isFetchingPreview) return;

    setErrorMsg(null);
    setInfoMsg(null);

    if (mode === 'undangan') {
      const trimmedInput = urlInput.trim();
      const normalizedCandidate =
        trimmedInput && !/^(https?|javascript|data|file|vbscript|blob):/i.test(trimmedInput)
          ? `https://${trimmedInput.replace(/^\/+/, '')}`
          : /^http:\/\//i.test(trimmedInput)
          ? trimmedInput.replace(/^http:\/\//i, 'https://')
          : trimmedInput;
      const safeUrl = sanitizeHttpsProjectUrl(normalizedCandidate);
      if (!safeUrl) {
        setErrorMsg('URL undangan tidak valid. Masukkan tautan website yang valid (contoh: https://undangan.com/nama).');
        return;
      }
      if (safeUrl !== trimmedInput) {
        setUrlInput(safeUrl);
      }

      let resolvedThumb = thumbnailUrl.trim();
      let resolvedTitle = title.trim();

      // Auto-fetch thumbnail if user saved directly without clicking "Ambil Thumbnail"
      if (!resolvedThumb || !resolvedTitle) {
        setIsSaving(true);
        const fetched = await fetchWebsiteThumbnail(safeUrl);
        if (!resolvedThumb && fetched.thumbnailUrl) {
          resolvedThumb = fetched.thumbnailUrl;
          setThumbnailUrl(resolvedThumb);
          setThumbBroken(false);
        }
        if (!resolvedTitle && fetched.title) {
          resolvedTitle = fetched.title;
          setTitle(resolvedTitle);
        }
      }

      if (!resolvedTitle) {
        setIsSaving(false);
        setErrorMsg('Judul undangan wajib diisi (misalnya nama pasangan atau acara).');
        return;
      }

      const finalCategory = category.trim() || 'Undangan Digital';
      const nowMs = Date.now();
      const projectId = editingProject?.id ?? nowMs;

      const payload: Project = {
        ...(editingProject || {}),
        id: projectId,
        type: 'undangan',
        url: safeUrl,
        link: safeUrl,
        liveUrl: safeUrl,
        title: resolvedTitle,
        category: finalCategory,
        thumbnailUrl: resolvedThumb,
        image: resolvedThumb,
        images: resolvedThumb ? [resolvedThumb] : [],
        description: description.trim() || editingProject?.description || '',
        date: editingProject?.date || new Date().toISOString().split('T')[0],
        role: editingProject?.role || 'Undangan Digital',
        createdAt: editingProject?.createdAt ?? nowMs,
        updatedAt: nowMs,
        draft: editingProject?.draft ?? false,
        ...(imageWidth && imageHeight
          ? { imageWidth, imageHeight, aspectRatio: `${imageWidth} / ${imageHeight}` }
          : {}),
      };

      setIsSaving(true);
      try {
        const res = await saveProjectToBlob(payload);
        if (res.persistedToCloud === false) {
          setErrorMsg('Link belum tersimpan permanen di server backend. Silakan coba klik Simpan lagi.');
          return;
        }
        onSaved?.(res.item);
        onClose();
      } catch (err: any) {
        setErrorMsg(err?.message || 'Gagal menyimpan undangan digital. Silakan coba lagi.');
      } finally {
        setIsSaving(false);
      }
      return;
    }

    // Mode: Karya Gambar
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Judul karya wajib diisi.');
      return;
    }
    if (!thumbnailUrl.trim()) {
      setErrorMsg('Unggah gambar karya terlebih dahulu.');
      return;
    }

    const nowMs = Date.now();
    const projectId = editingProject?.id ?? nowMs;
    const finalCategory = category.trim() || 'Poster';

    const payload: Project = {
      ...(editingProject || {}),
      id: projectId,
      type: 'image',
      title: cleanTitle,
      category: finalCategory,
      image: thumbnailUrl.trim(),
      thumbnailUrl: thumbnailUrl.trim(),
      images:
        editingProject && Array.isArray(editingProject.images) && editingProject.images.length > 1
          ? [thumbnailUrl.trim(), ...editingProject.images.filter((u) => u !== thumbnailUrl.trim())]
          : [thumbnailUrl.trim()],
      description: description.trim(),
      date: editingProject?.date || new Date().toISOString().split('T')[0],
      role: editingProject?.role || 'Desain Grafis',
      createdAt: editingProject?.createdAt ?? nowMs,
      updatedAt: nowMs,
      draft: editingProject?.draft ?? false,
      ...(imageWidth && imageHeight
        ? { imageWidth, imageHeight, aspectRatio: `${imageWidth} / ${imageHeight}` }
        : {}),
    };

    setIsSaving(true);
    try {
      const res = await saveProjectToBlob(payload);
      onSaved?.(res.item);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan karya gambar. Silakan coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const previewSrc = thumbnailUrl.trim() && !thumbBroken ? resolveImageUrl(thumbnailUrl.trim()) : '';

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        className="fixed inset-0 z-[9990] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800 shadow-2xl"
        >
          {/* Header */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-white/95 dark:bg-[#111113]/95 backdrop-blur-md border-b border-zinc-200/70 dark:border-zinc-800/80">
            <div>
              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
                {isEditing
                  ? mode === 'undangan'
                    ? 'Edit Undangan Digital'
                    : 'Edit Karya Gambar'
                  : 'Tambah Karya'}
              </h3>
              <p className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400">
                {isEditing
                  ? 'Perbarui detail karya yang tampil di menu Karya.'
                  : 'Pilih jenis karya yang ingin ditambahkan.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              aria-label="Tutup form"
              className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
            {/* Mode Switch (create only) */}
            {!isEditing && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => handleSwitchMode('image')}
                  className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    mode === 'image'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Gambar</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('undangan')}
                  className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    mode === 'undangan'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <Link2 className="w-4 h-4" />
                  <span>Link Undangan Digital</span>
                </button>
              </div>
            )}

            {/* URL Field (for Link Undangan Digital) */}
            {mode === 'undangan' && (
              <div className="space-y-2">
                <label
                  htmlFor="karya-undangan-url"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  URL Undangan (HTTPS)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Globe className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="karya-undangan-url"
                      type="url"
                      required
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://nama-undangan.com/..."
                      className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-colors"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoFetchThumbnail}
                    disabled={isFetchingPreview || !urlInput.trim()}
                    className="min-h-[44px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 transition-all cursor-pointer active:scale-95"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isFetchingPreview ? 'animate-spin' : ''}`} />
                    <span>{isFetchingPreview ? 'Mengambil...' : 'Ambil Thumbnail'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Link disimpan langsung di backend website (bukan di Vercel Blob).
                </p>
              </div>
            )}

            {/* Title */}
            <div className="space-y-1.5">
              <label
                htmlFor="karya-title"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                {mode === 'undangan' ? 'Judul Undangan (nama pasangan / acara)' : 'Judul Karya'}
              </label>
              <input
                id="karya-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  mode === 'undangan'
                    ? 'Contoh: Pernikahan Raka & Dinda'
                    : 'Contoh: Poster Event Musik 2026'
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-colors"
              />
            </div>

            {/* Category */}
            <div className="space-y-1.5">
              <label
                htmlFor="karya-category"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Kategori
              </label>
              <input
                id="karya-category"
                type="text"
                list="add-karya-category-options"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder={mode === 'undangan' ? 'Undangan Digital' : 'Poster'}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-colors"
              />
              <datalist id="add-karya-category-options">
                {mode === 'undangan' ? (
                  <option value="Undangan Digital" />
                ) : (
                  IMAGE_CATEGORIES.map((c) => <option key={c} value={c} />)
                )}
              </datalist>
            </div>

            {/* Thumbnail / Image Upload */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {mode === 'undangan' ? 'Pratinjau Thumbnail' : 'Gambar Karya'}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingThumb}
                  className="min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isUploadingThumb
                      ? 'Mengunggah...'
                      : mode === 'undangan'
                      ? 'Unggah thumbnail manual'
                      : previewSrc
                      ? 'Ganti gambar'
                      : 'Unggah gambar'}
                  </span>
                </button>
              </div>

              <div
                className="relative w-full overflow-hidden rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/60 flex items-center justify-center min-h-[160px]"
                style={
                  previewSrc && imageWidth && imageHeight
                    ? { aspectRatio: `${imageWidth} / ${imageHeight}`, maxHeight: '360px' }
                    : undefined
                }
              >
                {previewSrc ? (
                  <>
                    <img
                      src={previewSrc}
                      alt={title || 'Pratinjau thumbnail'}
                      onLoad={(e) => {
                        const el = e.currentTarget;
                        if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                          setImageWidth(el.naturalWidth);
                          setImageHeight(el.naturalHeight);
                        }
                      }}
                      onError={() => setThumbBroken(true)}
                      className="w-full h-full max-h-[360px] object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setThumbnailUrl('');
                        setImageWidth(undefined);
                        setImageHeight(undefined);
                        setThumbBroken(false);
                      }}
                      aria-label="Hapus thumbnail"
                      className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-10 flex flex-col items-center justify-center gap-1.5 px-4 text-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                  >
                    <ImageIcon className="w-6 h-6 opacity-70" />
                    <span className="text-xs font-medium">
                      {mode === 'undangan' ? 'Unggah thumbnail manual' : 'Pilih gambar (JPG/PNG/WebP)'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Optional Description (image mode) */}
            {mode === 'image' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="karya-desc"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  Deskripsi (opsional)
                </label>
                <textarea
                  id="karya-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Catatan singkat tentang karya ini..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-colors resize-none"
                />
              </div>
            )}

            {/* Status messages */}
            {errorMsg && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            {infoMsg && !errorMsg && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs">
                <Check className="w-4 h-4 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving || isUploadingThumb || isFetchingPreview}
                className="min-h-[44px] px-5 rounded-xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 transition-all cursor-pointer active:scale-95"
              >
                {isSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{isEditing ? 'Simpan Perubahan' : 'Simpan Karya'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
