import { useState, useEffect } from 'react';
import {
  Lock,
  KeyRound,
  Plus,
  Trash2,
  Edit3,
  ExternalLink,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Upload,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  addPrivateGalleryItem,
  deletePrivateGalleryItem,
  downloadPrivateDirectImage,
  fetchPrivateGallery,
  getPrivateMediaProxyUrl,
  setPrivateGalleryPassword,
  updatePrivateGalleryItem,
  type PrivateGalleryItem,
  type PrivateGalleryItemType,
} from '../lib/privateGalleryClient';
import { compressAndUpload } from '../lib/storageUploader';
import { handleImageError } from '../lib/imageResolver';

export default function PrivateGalleryAdmin() {
  const [items, setItems] = useState<PrivateGalleryItem[]>([]);
  const [hasPassword, setHasPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  // Form tetapkan password Galeri Privat
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPw, setShowPw] = useState<boolean>(false);
  const [isSavingPassword, setIsSavingPassword] = useState<boolean>(false);

  // Form tambah / edit item Galeri Privat
  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemType, setItemType] = useState<PrivateGalleryItemType>('gdrive');
  const [title, setTitle] = useState<string>('');
  const [url, setUrl] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [isSavingItem, setIsSavingItem] = useState<boolean>(false);
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchPrivateGallery({ asAdmin: true });
      setHasPassword(res.hasPassword);
      setItems(res.items);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memuat data Galeri Privat.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!successMsg) return;
    const t = window.setTimeout(() => setSuccessMsg(''), 4000);
    return () => window.clearTimeout(t);
  }, [successMsg]);

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const pw = newPassword.trim();
    if (pw.length < 4 || pw.length > 128) {
      setErrorMsg('Password Galeri Privat minimal 4 karakter dan maksimal 128 karakter.');
      return;
    }
    if (pw !== confirmPassword.trim()) {
      setErrorMsg('Konfirmasi password tidak sama dengan password baru.');
      return;
    }

    setIsSavingPassword(true);
    try {
      const res = await setPrivateGalleryPassword(pw);
      setHasPassword(res.hasPassword);
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Password Galeri Privat berhasil ditetapkan dan diperbarui.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan password Galeri Privat.');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const resetItemForm = () => {
    setEditingId(null);
    setItemType('gdrive');
    setTitle('');
    setUrl('');
    setDescription('');
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!title.trim()) {
      setErrorMsg('Judul item Galeri Privat wajib diisi.');
      return;
    }
    if (!url.trim()) {
      setErrorMsg(
        itemType === 'gdrive'
          ? 'Link Google Drive wajib diisi.'
          : 'URL gambar langsung wajib diisi.'
      );
      return;
    }

    setIsSavingItem(true);
    try {
      if (editingId) {
        const res = await updatePrivateGalleryItem({
          id: editingId,
          title: title.trim(),
          itemType,
          url: url.trim(),
          description: description.trim(),
        });
        setItems(res.items);
        setSuccessMsg('Item Galeri Privat berhasil diperbarui.');
      } else {
        const res = await addPrivateGalleryItem({
          title: title.trim(),
          itemType,
          url: url.trim(),
          description: description.trim(),
          asAdmin: true,
        });
        setItems(res.items);
        setSuccessMsg('Item baru berhasil ditambahkan ke Galeri Privat.');
      }
      resetItemForm();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan item Galeri Privat.');
    } finally {
      setIsSavingItem(false);
    }
  };

  const handleEditClick = (item: PrivateGalleryItem) => {
    setEditingId(item.id);
    setItemType(item.itemType);
    setTitle(item.title);
    setUrl(item.url || '');
    setDescription(item.description || '');
    setErrorMsg('');
  };

  const handleDeleteClick = async (item: PrivateGalleryItem) => {
    setErrorMsg('');
    setDeletingId(item.id);
    try {
      const updatedItems = await deletePrivateGalleryItem(item.id);
      setItems(updatedItems);
      if (editingId === item.id) {
        resetItemForm();
      }
      setSuccessMsg(`Item "${item.title}" berhasil dihapus.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menghapus item.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleUploadDirectImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingImage(true);
    setErrorMsg('');
    try {
      const uploadedUrl = await compressAndUpload(file, 'works');
      setItemType('image');
      setUrl(uploadedUrl);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^/.]+$/, ''));
      }
      setSuccessMsg('Gambar berhasil diunggah ke Vercel Blob dan siap disimpan.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengunggah gambar ke Vercel Blob.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-zinc-950 dark:text-white flex items-center gap-2">
            <Lock className="w-5 h-5" />
            <span>Kelola Galeri Privat &amp; Password</span>
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Atur password akses Galeri Privat, kelola link Google Drive, dan simpan gambar langsung yang terenkripsi di server.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141416] text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-black dark:hover:border-white cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs sm:text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Kartu 1: Tetapkan Password Galeri Privat */}
      <form
        onSubmit={handleSavePassword}
        className="p-5 rounded-2xl bg-zinc-50/80 dark:bg-[#101012] border border-zinc-200/80 dark:border-zinc-800 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                Password Galeri Privat
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Pengunjung wajib memasukkan password ini sebelum membuka atau mengunduh link Google Drive / gambar.
              </p>
            </div>
          </div>

          <span
            className={`self-start sm:self-auto px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider ${
              hasPassword
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
            }`}
          >
            {hasPassword ? 'Password Aktif' : 'Belum Diatur'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {hasPassword ? 'Password Baru' : 'Tetapkan Password Baru'}
            </label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 4 karakter..."
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                aria-label="Toggle password visibility"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Konfirmasi Password
            </label>
            <input
              type={showPw ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password baru..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSavingPassword}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {isSavingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{hasPassword ? 'Perbarui Password Galeri' : 'Simpan Password Galeri'}</span>
          </button>
        </div>
      </form>

      {/* Kartu 2: Tambah / Edit Link Google Drive atau Gambar Langsung */}
      <form
        onSubmit={handleSaveItem}
        className="p-5 rounded-2xl bg-zinc-50/80 dark:bg-[#101012] border border-zinc-200/80 dark:border-zinc-800 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-950 dark:text-white flex items-center gap-2">
              {editingId ? <Edit3 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{editingId ? 'Edit Item Galeri Privat' : 'Tambah Item Galeri Privat'}</span>
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Simpan tautan Google Drive atau gambar langsung (bisa unggah file ke Vercel Blob atau tempel URL).
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0">
            <button
              type="button"
              onClick={() => setItemType('gdrive')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                itemType === 'gdrive'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Link Google Drive</span>
            </button>
            <button
              type="button"
              onClick={() => setItemType('image')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                itemType === 'image'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Gambar Langsung</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Judul Item *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                itemType === 'gdrive'
                  ? 'Misal: File Mentah Desain Klien A'
                  : 'Misal: Poster Final Resolusi Tinggi'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                {itemType === 'gdrive' ? 'URL Google Drive *' : 'URL Gambar Langsung *'}
              </label>
              {itemType === 'image' && (
                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                  {isUploadingImage ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Upload className="w-3 h-3" />
                  )}
                  <span>{isUploadingImage ? 'Mengunggah...' : 'Upload File'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp,image/*"
                    onChange={handleUploadDirectImage}
                    disabled={isUploadingImage}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={
                itemType === 'gdrive'
                  ? 'https://drive.google.com/file/d/... atau /drive/folders/...'
                  : 'https://.../gambar.webp'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
            Deskripsi / Catatan (Opsional)
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Catatan singkat untuk klien atau tim..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
          />
        </div>

        <div className="flex justify-end gap-2">
          {editingId && (
            <button
              type="button"
              onClick={resetItemForm}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Batal Edit</span>
            </button>
          )}
          <button
            type="submit"
            disabled={isSavingItem || isUploadingImage}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {isSavingItem && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{editingId ? 'Simpan Perubahan' : 'Tambahkan ke Galeri Privat'}</span>
          </button>
        </div>
      </form>

      {/* Kartu 3: Daftar Item Galeri Privat */}
      <div className="p-5 rounded-2xl bg-zinc-50/80 dark:bg-[#101012] border border-zinc-200/80 dark:border-zinc-800 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
            Daftar Item Tersimpan ({items.length})
          </h3>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center text-xs text-zinc-500">
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
            <span>Memuat item Galeri Privat...</span>
          </div>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            Belum ada link Google Drive atau gambar langsung di Galeri Privat.
          </p>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-2xl bg-white dark:bg-[#161619] border border-zinc-200/80 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.itemType === 'image' ? (
                    <img
                      src={getPrivateMediaProxyUrl(item.id)}
                      alt={item.title}
                      onError={handleImageError}
                      className="w-12 h-12 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700 shrink-0 bg-zinc-100 dark:bg-zinc-900"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                      <FolderOpen className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                        {item.itemType === 'gdrive' ? 'Google Drive' : 'Gambar'}
                      </span>
                      <h4 className="text-xs sm:text-sm font-bold text-zinc-950 dark:text-white truncate">
                        {item.title}
                      </h4>
                    </div>
                    {item.description && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {item.description}
                      </p>
                    )}
                    {item.url && (
                      <p className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate mt-0.5">
                        {item.url}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {item.itemType === 'gdrive' && item.openUrl ? (
                    <a
                      href={item.openUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={downloadingId === item.id}
                      onClick={async () => {
                        setDownloadingId(item.id);
                        try {
                          await downloadPrivateDirectImage(item.id, item.title, {
                            asAdmin: true,
                          });
                        } catch (err: any) {
                          setErrorMsg(err?.message || 'Gagal mengunduh gambar.');
                        } finally {
                          setDownloadingId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 cursor-pointer"
                    >
                      {downloadingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Unduh</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleEditClick(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleDeleteClick(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/60 text-[11px] font-semibold text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 cursor-pointer"
                  >
                    {deletingId === item.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
