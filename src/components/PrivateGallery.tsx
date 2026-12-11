import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  Unlock,
  Plus,
  ExternalLink,
  Download,
  Image as ImageIcon,
  FolderOpen,
  Eye,
  EyeOff,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import {
  addPrivateGalleryItem,
  downloadPrivateDirectImage,
  fetchPrivateGallery,
  getPrivateMediaProxyUrl,
  openPrivateGalleryItem,
  verifyPrivateGalleryPassword,
  type PrivateGalleryItem,
  type PrivateGalleryItemType,
} from '../lib/privateGalleryClient';
import { useHideHeaderWhileOpen } from '../lib/overlayVisibility';
import { handleImageError } from '../lib/imageResolver';

type FilterMode = 'all' | 'gdrive' | 'image';

interface PendingAction {
  item: PrivateGalleryItem;
  intent: 'open' | 'download';
}

export default function PrivateGallery() {
  const [items, setItems] = useState<PrivateGalleryItem[]>([]);
  const [hasPassword, setHasPassword] = useState<boolean>(false);
  const [unlocked, setUnlocked] = useState<boolean>(false);
  const [unlockToken, setUnlockToken] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Menu tambah link Google Drive atau gambar langsung
  const [isAddPanelOpen, setIsAddPanelOpen] = useState<boolean>(false);
  const [newItemType, setNewItemType] = useState<PrivateGalleryItemType>('gdrive');
  const [newTitle, setNewTitle] = useState<string>('');
  const [newUrl, setNewUrl] = useState<string>('');
  const [newDescription, setNewDescription] = useState<string>('');
  const [newPasswordInput, setNewPasswordInput] = useState<string>('');
  const [showAddPassword, setShowAddPassword] = useState<boolean>(false);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState<boolean>(false);
  const [addError, setAddError] = useState<string>('');
  const [addSuccess, setAddSuccess] = useState<string>('');

  // Modal password saat membuka / mengunduh / membuka kunci galeri
  const [passwordModalOpen, setPasswordModalOpen] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [modalPassword, setModalPassword] = useState<string>('');
  const [showModalPassword, setShowModalPassword] = useState<boolean>(false);
  const [isVerifyingPassword, setIsVerifyingPassword] = useState<boolean>(false);
  const [passwordError, setPasswordError] = useState<string>('');

  // Modal preview item (gambar langsung / Google Drive)
  const [activePreviewItem, setActivePreviewItem] = useState<PrivateGalleryItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string>('');

  useHideHeaderWhileOpen(
    Boolean(activePreviewItem || passwordModalOpen),
    'private-gallery-overlay'
  );

  const loadGallery = async (tokenOverride?: string) => {
    setLoading(true);
    setLoadError('');
    try {
      const effectiveToken = tokenOverride !== undefined ? tokenOverride : unlockToken;
      const res = await fetchPrivateGallery({
        token: effectiveToken || null,
        asAdmin: false,
      });
      setHasPassword(res.hasPassword);
      setUnlocked(Boolean(res.unlocked && effectiveToken));
      setItems(res.items);
    } catch (err: any) {
      setLoadError(err?.message || 'Gagal memuat daftar Galeri Privat.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGallery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!actionNotice) return;
    const timer = window.setTimeout(() => setActionNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [actionNotice]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterMode !== 'all' && item.itemType !== filterMode) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.itemType === 'gdrive' ? 'google drive gdrive' : 'gambar image').includes(q)
      );
    });
  }, [items, filterMode, searchQuery]);

  const handleLockGallery = () => {
    setUnlockToken('');
    setUnlocked(false);
    setActivePreviewItem(null);
    loadGallery('');
  };

  const openUnlockOnlyModal = () => {
    setPendingAction(null);
    setModalPassword('');
    setPasswordError('');
    setShowModalPassword(false);
    setPasswordModalOpen(true);
  };

  const executeUnlockedAction = async (
    resolvedItem: PrivateGalleryItem,
    intent: 'open' | 'download',
    token: string
  ) => {
    if (intent === 'open') {
      setActivePreviewItem(resolvedItem);
      return;
    }

    if (resolvedItem.itemType === 'image') {
      setDownloadingId(resolvedItem.id);
      try {
        await downloadPrivateDirectImage(resolvedItem.id, resolvedItem.title, {
          token,
          asAdmin: false,
        });
        setActionNotice(`Berhasil mengunduh "${resolvedItem.title}".`);
      } catch (err: any) {
        setActionNotice(err?.message || 'Gagal mengunduh gambar.');
      } finally {
        setDownloadingId(null);
      }
      return;
    }

    // Untuk link Google Drive saat diklik Unduh lewat modal password:
    // Buka modal siap-unduh dengan link <a> langsung agar aman dari popup blocker dan tidak memakai window.open
    setActivePreviewItem(resolvedItem);
  };

  const handleRequestItemAction = async (
    item: PrivateGalleryItem,
    intent: 'open' | 'download'
  ) => {
    if (!hasPassword) {
      setPasswordError('Password Galeri Privat belum ditetapkan oleh Admin.');
      setPendingAction({ item, intent });
      setPasswordModalOpen(true);
      return;
    }

    if (unlocked && unlockToken && !item.locked) {
      await executeUnlockedAction(item, intent, unlockToken);
      return;
    }

    if (unlockToken) {
      try {
        const opened = await openPrivateGalleryItem(item.id, {
          token: unlockToken,
          asAdmin: false,
        });
        const nextToken = opened.token || unlockToken;
        setUnlockToken(nextToken);
        setUnlocked(true);
        setItems((prev) => prev.map((it) => (it.id === opened.item.id ? opened.item : it)));
        await executeUnlockedAction(opened.item, intent, nextToken);
        return;
      } catch {
        setUnlockToken('');
        setUnlocked(false);
      }
    }

    setPendingAction({ item, intent });
    setModalPassword('');
    setPasswordError('');
    setShowModalPassword(false);
    setPasswordModalOpen(true);
  };

  const handleSubmitPasswordModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPw = modalPassword.trim();
    if (!trimmedPw) {
      setPasswordError('Masukkan password Galeri Privat terlebih dahulu.');
      return;
    }

    setIsVerifyingPassword(true);
    setPasswordError('');

    try {
      if (pendingAction) {
        const res = await openPrivateGalleryItem(pendingAction.item.id, {
          password: trimmedPw,
          asAdmin: false,
        });
        const token = res.token;
        setUnlockToken(token);
        setUnlocked(true);
        setPasswordModalOpen(false);
        setModalPassword('');

        // Sinkronkan seluruh item terbuka di memori
        fetchPrivateGallery({ token, asAdmin: false })
          .then((listRes) => {
            setItems(listRes.items);
            setHasPassword(listRes.hasPassword);
          })
          .catch(() => {
            setItems((prev) => prev.map((it) => (it.id === res.item.id ? res.item : it)));
          });

        const currentAction = pendingAction;
        setPendingAction(null);
        await executeUnlockedAction(res.item, currentAction.intent, token);
      } else {
        const verified = await verifyPrivateGalleryPassword(trimmedPw);
        setUnlockToken(verified.token);
        setUnlocked(true);
        setItems(verified.items);
        setPasswordModalOpen(false);
        setModalPassword('');
        setActionNotice('Galeri Privat berhasil dibuka.');
      }
    } catch (err: any) {
      setPasswordError(err?.message || 'Password salah atau akses ditolak.');
    } finally {
      setIsVerifyingPassword(false);
    }
  };

  const handleSubmitAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');
    setAddSuccess('');

    if (!newTitle.trim()) {
      setAddError('Judul item wajib diisi.');
      return;
    }
    if (!newUrl.trim()) {
      setAddError(
        newItemType === 'gdrive'
          ? 'Link Google Drive wajib diisi.'
          : 'URL gambar langsung wajib diisi.'
      );
      return;
    }
    if (!unlocked && !newPasswordInput.trim()) {
      setAddError('Masukkan password Galeri Privat untuk menyimpan item baru.');
      return;
    }

    setIsSubmittingAdd(true);
    try {
      const res = await addPrivateGalleryItem({
        title: newTitle.trim(),
        itemType: newItemType,
        url: newUrl.trim(),
        description: newDescription.trim(),
        password: newPasswordInput.trim(),
        token: unlockToken || undefined,
        asAdmin: false,
      });

      if (res.token) {
        setUnlockToken(res.token);
        setUnlocked(true);
      }
      setItems(res.items);
      setNewTitle('');
      setNewUrl('');
      setNewDescription('');
      setNewPasswordInput('');
      setAddSuccess('Item berhasil ditambahkan ke Galeri Privat.');
      setTimeout(() => setAddSuccess(''), 3500);
    } catch (err: any) {
      setAddError(err?.message || 'Gagal menambahkan link atau gambar.');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  return (
    <section
      id="private-gallery"
      className="py-10 sm:py-14 md:py-16 w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-10 lg:px-14 xl:px-18 transition-colors"
    >
      {/* Header Galeri Privat */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-8">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-[11px] font-mono uppercase tracking-wider text-zinc-600 dark:text-zinc-300 mb-3">
            {unlocked ? (
              <>
                <Unlock className="w-3.5 h-3.5 text-emerald-500" />
                <span>Akses Terbuka</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-amber-500" />
                <span>Dilindungi Password</span>
              </>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-zinc-950 dark:text-white">
            Galeri Privat
          </h1>
          <p className="text-sm sm:text-[15px] text-zinc-600 dark:text-zinc-400 mt-1.5 max-w-2xl leading-relaxed">
            Simpan dan akses link Google Drive maupun gambar langsung secara privat. Password diatur melalui Mode Admin dan wajib dimasukkan sebelum membuka atau mengunduh konten.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setAddError('');
              setAddSuccess('');
              setIsAddPanelOpen((prev) => !prev);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer active:scale-95 ${
              isAddPanelOpen
                ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-950 dark:text-white'
                : 'bg-zinc-950 text-white dark:bg-white dark:text-black hover:opacity-90 shadow-sm'
            }`}
          >
            {isAddPanelOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{isAddPanelOpen ? 'Tutup Form' : 'Tambah Link G-Drive / Gambar'}</span>
          </button>

          {unlocked ? (
            <button
              type="button"
              onClick={handleLockGallery}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:border-black dark:hover:border-white transition-all cursor-pointer active:scale-95"
            >
              <Lock className="w-4 h-4" />
              <span>Kunci Kembali</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openUnlockOnlyModal}
              disabled={!hasPassword}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:border-black dark:hover:border-white disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer active:scale-95"
            >
              <KeyRound className="w-4 h-4" />
              <span>Buka Kunci</span>
            </button>
          )}
        </div>
      </div>

      {/* Peringatan jika Admin belum menetapkan password */}
      {!loading && !hasPassword && (
        <div className="mb-6 p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-start gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-bold">Password Galeri Privat belum ditetapkan</p>
            <p className="text-amber-800/85 dark:text-amber-300/85 mt-0.5">
              Masuk ke <b>Mode Admin &rarr; Galeri Privat</b> untuk menetapkan password terlebih dahulu sebelum mengunci atau membuka item di galeri ini.
            </p>
          </div>
        </div>
      )}

      {/* Toast notifikasi aksi */}
      <AnimatePresence>
        {actionNotice && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mb-5 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-2.5 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{actionNotice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Menu Form Memasukkan Link Google Drive atau Gambar Langsung */}
      <AnimatePresence>
        {isAddPanelOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -10, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden mb-8"
          >
            <form
              onSubmit={handleSubmitAddItem}
              className="p-5 sm:p-6 rounded-3xl bg-zinc-50/90 dark:bg-[#101012] border border-zinc-200/90 dark:border-zinc-800/90 shadow-sm space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-zinc-950 dark:text-white">
                    Masukkan Link Google Drive atau Gambar Langsung
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Pilih tipe tautan dan simpan ke Galeri Privat berpassword.
                  </p>
                </div>

                {/* Pilihan Tipe: Link Google Drive vs Gambar Langsung */}
                <div className="inline-flex p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setNewItemType('gdrive');
                      setAddError('');
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      newItemType === 'gdrive'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Link Google Drive</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewItemType('image');
                      setAddError('');
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      newItemType === 'image'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Gambar Langsung</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Judul / Nama File *
                  </label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={
                      newItemType === 'gdrive'
                        ? 'Misal: Master File Poster Client X (Google Drive)'
                        : 'Misal: Preview Final Desain Kemasan HD'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {newItemType === 'gdrive' ? 'URL Link Google Drive *' : 'URL Gambar Langsung *'}
                  </label>
                  <input
                    type="url"
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    placeholder={
                      newItemType === 'gdrive'
                        ? 'https://drive.google.com/file/d/... atau /drive/folders/...'
                        : 'https://.../nama-gambar.webp atau .jpg / .png'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
                  />
                </div>
              </div>

              <div className={`grid grid-cols-1 ${!unlocked ? 'md:grid-cols-2' : ''} gap-4`}>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Catatan / Keterangan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Deskripsi singkat isi folder atau detail resolusi gambar..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
                  />
                </div>

                {!unlocked && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Password Galeri Privat *
                    </label>
                    <div className="relative">
                      <input
                        type={showAddPassword ? 'text' : 'password'}
                        value={newPasswordInput}
                        onChange={(e) => setNewPasswordInput(e.target.value)}
                        placeholder="Masukkan password dari Admin..."
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-white dark:bg-[#17171a] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAddPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                        aria-label="Tampilkan atau sembunyikan password"
                      >
                        {showAddPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {addError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{addError}</span>
                </div>
              )}

              {addSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{addSuccess}</span>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddPanelOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAdd || !hasPassword}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-zinc-950 text-white dark:bg-white dark:text-black hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  {isSubmittingAdd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan ke Galeri Privat</span>
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Filter & Pencarian */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: `Semua (${items.length})` },
            { id: 'gdrive', label: 'Google Drive' },
            { id: 'image', label: 'Gambar Langsung' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id as FilterMode)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                filterMode === tab.id
                  ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-black dark:border-white'
                  : 'bg-white dark:bg-[#111113] border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari item Galeri Privat..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20"
            />
          </div>
          <button
            type="button"
            onClick={() => loadGallery()}
            disabled={loading}
            className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-zinc-600 dark:text-zinc-300 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
            title="Muat ulang daftar"
            aria-label="Muat ulang daftar Galeri Privat"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* State Error */}
      {loadError && (
        <div className="mb-6 p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs sm:text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadGallery()}
            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Grid Daftar Item Galeri Privat */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-2xl border border-zinc-200/70 dark:border-zinc-800/80 bg-white dark:bg-[#111113] p-4 space-y-3"
            >
              <div className="aspect-[16/10] rounded-xl animate-shimmer" />
              <div className="h-4 w-2/3 rounded-md animate-shimmer" />
              <div className="h-3 w-full rounded-md animate-shimmer" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-16 px-6 rounded-3xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-zinc-50/50 dark:bg-[#0d0d0f] text-center">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center mx-auto mb-3 text-zinc-500">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-white">
            {items.length === 0 ? 'Belum ada item di Galeri Privat' : 'Tidak ada item yang cocok'}
          </h3>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
            {items.length === 0
              ? 'Klik tombol "Tambah Link G-Drive / Gambar" di atas atau tambahkan melalui Mode Admin.'
              : 'Coba ubah kata kunci pencarian atau pilih filter lain.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const isItemLocked = item.locked || !unlocked || !unlockToken;
            const imageSrc =
              !isItemLocked && item.itemType === 'image'
                ? getPrivateMediaProxyUrl(item.id, unlockToken, false)
                : '';

            return (
              <div
                key={item.id}
                className="group rounded-2xl border border-zinc-200/80 dark:border-zinc-800/90 bg-white dark:bg-[#111113] overflow-hidden flex flex-col justify-between shadow-2xs hover:shadow-md transition-all"
              >
                {/* Visual Card Area */}
                <div>
                  <div
                    data-protected-media="true"
                    className="relative aspect-[16/10] bg-zinc-100 dark:bg-zinc-900/90 border-b border-zinc-200/70 dark:border-zinc-800/80 overflow-hidden flex items-center justify-center select-none"
                  >
                    {isItemLocked ? (
                      <div className="flex flex-col items-center justify-center text-center px-4">
                        <div className="w-12 h-12 rounded-2xl bg-white/90 dark:bg-zinc-800/90 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shadow-sm mb-2.5 text-zinc-800 dark:text-zinc-100">
                          <Lock className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                          Konten Terkunci
                        </span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Masukkan password untuk membuka &amp; mengunduh
                        </span>
                      </div>
                    ) : item.itemType === 'image' && imageSrc ? (
                      <img
                        src={imageSrc}
                        alt={item.title}
                        loading="lazy"
                        draggable={false}
                        onError={handleImageError}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-center px-4">
                        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-600 dark:text-blue-400 mb-2.5">
                          <FolderOpen className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">
                          {item.isFolder ? 'Folder Google Drive Siap Dibuka' : 'File Google Drive Siap Dibuka'}
                        </span>
                        <span className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5 font-medium">
                          Akses Terverifikasi
                        </span>
                      </div>
                    )}

                    {/* Badge Tipe di Pojok Kiri Atas */}
                    <span
                      className={`absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border backdrop-blur-md ${
                        item.itemType === 'gdrive'
                          ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-400/30'
                          : 'bg-zinc-900/75 text-white border-white/15'
                      }`}
                    >
                      {item.itemType === 'gdrive' ? (
                        <>
                          <FolderOpen className="w-3 h-3" />
                          <span>Google Drive</span>
                        </>
                      ) : (
                        <>
                          <ImageIcon className="w-3 h-3" />
                          <span>Gambar</span>
                        </>
                      )}
                    </span>

                    {/* Status Kunci di Pojok Kanan Atas */}
                    <span
                      className={`absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold backdrop-blur-md ${
                        isItemLocked
                          ? 'bg-zinc-950/75 text-amber-300 border border-white/10'
                          : 'bg-emerald-600/85 text-white border border-emerald-400/30'
                      }`}
                    >
                      {isItemLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      <span>{isItemLocked ? 'Terkunci' : 'Terbuka'}</span>
                    </span>
                  </div>

                  {/* Metadata */}
                  <div className="p-4">
                    <h3 className="text-sm sm:text-[15px] font-bold text-zinc-950 dark:text-white line-clamp-2">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Tombol Aksi Buka & Unduh */}
                <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRequestItemAction(item, 'open')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-zinc-950 text-white dark:bg-white dark:text-black hover:opacity-90 transition-all cursor-pointer active:scale-95"
                  >
                    {isItemLocked ? <Lock className="w-3.5 h-3.5" /> : <ExternalLink className="w-3.5 h-3.5" />}
                    <span>Buka</span>
                  </button>

                  {!isItemLocked && item.itemType === 'gdrive' && (item.downloadUrl || item.openUrl) ? (
                    <a
                      href={item.downloadUrl || item.openUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:border-black dark:hover:border-white transition-all active:scale-95"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={downloadingId === item.id}
                      onClick={() => handleRequestItemAction(item, 'download')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:border-black dark:hover:border-white disabled:opacity-60 transition-all cursor-pointer active:scale-95"
                    >
                      {downloadingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isItemLocked ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{downloadingId === item.id ? 'Mengunduh...' : 'Unduh'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Masukkan Password Galeri Privat */}
      <AnimatePresence>
        {passwordModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => {
              if (!isVerifyingPassword) {
                setPasswordModalOpen(false);
                setPendingAction(null);
              }
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-zinc-950 text-white dark:bg-white dark:text-black flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                      Masukkan Password Galeri Privat
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {pendingAction
                        ? `${pendingAction.intent === 'download' ? 'Untuk mengunduh' : 'Untuk membuka'}: ${pendingAction.item.title}`
                        : 'Masukkan password yang ditetapkan melalui Mode Admin.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPasswordModalOpen(false);
                    setPendingAction(null);
                  }}
                  className="p-1.5 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                  aria-label="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitPasswordModal} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showModalPassword ? 'text' : 'password'}
                      autoFocus
                      value={modalPassword}
                      onChange={(e) => setModalPassword(e.target.value)}
                      placeholder="Masukkan password Galeri Privat..."
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#19191d] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      aria-label="Tampilkan atau sembunyikan password"
                    >
                      {showModalPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {passwordError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{passwordError}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordModalOpen(false);
                      setPendingAction(null);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isVerifyingPassword || !hasPassword}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-zinc-950 text-white dark:bg-white dark:text-black hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {isVerifyingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Verifikasi &amp; Lanjutkan</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Preview & Unduh Item Terbuka */}
      <AnimatePresence>
        {activePreviewItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1250] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
            onClick={() => setActivePreviewItem(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl max-h-[90vh] rounded-3xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col shadow-2xl"
            >
              {/* Modal Top Bar */}
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      {activePreviewItem.itemType === 'gdrive' ? 'Google Drive' : 'Gambar Langsung'}
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-zinc-950 dark:text-white truncate">
                      {activePreviewItem.title}
                    </h3>
                  </div>
                  {activePreviewItem.description && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {activePreviewItem.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActivePreviewItem(null)}
                  className="p-2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer shrink-0"
                  aria-label="Tutup Preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Preview Body */}
              <div className="flex-1 overflow-auto bg-zinc-100 dark:bg-[#09090b] p-4 sm:p-6 flex items-center justify-center">
                {activePreviewItem.itemType === 'image' ? (
                  <img
                    src={getPrivateMediaProxyUrl(activePreviewItem.id, unlockToken, false)}
                    alt={activePreviewItem.title}
                    onError={handleImageError}
                    className="max-w-full max-h-[62vh] object-contain rounded-xl shadow-lg"
                  />
                ) : activePreviewItem.previewUrl ? (
                  <div className="w-full h-[56vh] rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-black">
                    <iframe
                      src={activePreviewItem.previewUrl}
                      title={activePreviewItem.title}
                      className="w-full h-full border-0"
                      allow="autoplay"
                    />
                  </div>
                ) : (
                  <div className="py-12 px-6 text-center max-w-md">
                    <div className="w-14 h-14 rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-4">
                      <FolderOpen className="w-7 h-7" />
                    </div>
                    <h4 className="text-base font-bold text-zinc-900 dark:text-white">
                      {activePreviewItem.isFolder ? 'Folder Google Drive Siap Dibuka' : 'Tautan Google Drive Terverifikasi'}
                    </h4>
                    <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                      Gunakan tombol di bawah ini untuk membuka atau mengunduh berkas langsung dari Google Drive.
                    </p>
                  </div>
                )}
              </div>

              {/* Modal Action Footer */}
              <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] flex flex-wrap items-center justify-end gap-2.5">
                {activePreviewItem.itemType === 'image' ? (
                  <button
                    type="button"
                    disabled={downloadingId === activePreviewItem.id}
                    onClick={async () => {
                      setDownloadingId(activePreviewItem.id);
                      try {
                        await downloadPrivateDirectImage(activePreviewItem.id, activePreviewItem.title, {
                          token: unlockToken,
                          asAdmin: false,
                        });
                        setActionNotice(`Berhasil mengunduh "${activePreviewItem.title}".`);
                      } catch (err: any) {
                        setActionNotice(err?.message || 'Gagal mengunduh gambar.');
                      } finally {
                        setDownloadingId(null);
                      }
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-zinc-950 text-white dark:bg-white dark:text-black hover:opacity-90 transition-all cursor-pointer"
                  >
                    {downloadingId === activePreviewItem.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>Unduh Gambar</span>
                  </button>
                ) : (
                  <>
                    {activePreviewItem.openUrl && (
                      <a
                        href={activePreviewItem.openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:border-black dark:hover:border-white transition-all"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Buka di Google Drive</span>
                      </a>
                    )}
                    {(activePreviewItem.downloadUrl || activePreviewItem.openUrl) && (
                      <a
                        href={activePreviewItem.downloadUrl || activePreviewItem.openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-zinc-950 text-white dark:bg-white dark:text-black hover:opacity-90 transition-all"
                      >
                        <Download className="w-4 h-4" />
                        <span>Unduh dari Google Drive</span>
                      </a>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
