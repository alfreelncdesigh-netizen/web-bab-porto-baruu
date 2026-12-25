import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SiteSettings, defaultSettings, HeroBanner } from '../types/site';
import { getStoredSettings, saveStoredSettings, fetchSettingsFromBlob } from '../lib/contentStorage';
import { compressAndUpload, ensurePersistedAssetUrl, uploadImageToStorage } from '../lib/storageUploader';
import { renderPdfFirstPageToImage } from '../lib/pdfHelper';
import { Loader2, Check, Upload, Plus, Trash2, ArrowUp, ArrowDown, Eye, EyeOff, Tag, Image as ImageIcon, Download, AlertCircle, X } from 'lucide-react';
import { resolveImageUrl } from '../lib/imageResolver';
import { useAdminSaveState } from '../hooks/useAdminSaveState';
import { downloadMediaInAdmin } from '../lib/contentProtection';
import ConfirmModal from './ConfirmModal';
import HeroBannerCropModal, {
  HERO_BANNER_TARGET_WIDTH,
  HERO_BANNER_TARGET_HEIGHT,
  HERO_BANNER_RATIO,
  HERO_BANNER_EXPORT_WIDTH,
  HERO_BANNER_EXPORT_HEIGHT,
  HERO_BANNER_EXPORT_QUALITY,
} from './HeroBannerCropModal';

const HERO_BG_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const HERO_BG_RATIO_TOLERANCE = 0.03; // ±3%
const HERO_BG_ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const HERO_BG_ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

interface HeroBannerCropSource {
  url: string;
  fileName: string;
}

export default function SettingsAdmin() {
 const [settings, setSettings] = useState<SiteSettings>(() => getStoredSettings());
 const [loading, setLoading] = useState(true);
 const [saving, setSaving] = useState(false);
 const [uploading, setUploading] = useState(false);
 const [toast, setToast] = useState<{msg: string, type: 'success' | 'error'} | null>(null);
 const { isSaved, markSaved } = useAdminSaveState(settings);

 // State khusus Banner Beranda (belakang header)
 const [cropSource, setCropSource] = useState<HeroBannerCropSource | null>(null);
 const [heroBannerError, setHeroBannerError] = useState<string | null>(null);
 const [savingHeroBanner, setSavingHeroBanner] = useState(false);
 const [deletingHeroBanner, setDeletingHeroBanner] = useState(false);
 const [showDeleteHeroBannerConfirm, setShowDeleteHeroBannerConfirm] = useState(false);
 const [processingHeroBanner, setProcessingHeroBanner] = useState(false);
 const heroBgInputRef = useRef<HTMLInputElement | null>(null);

 useEffect(() => {
   return () => {
     if (cropSource?.url) {
       try {
         URL.revokeObjectURL(cropSource.url);
       } catch {}
     }
   };
 }, [cropSource]);

 useEffect(() => {
  let isMounted = true;
  const loadSettings = async () => {
   setLoading(true);
   try {
    const cloudSettings = await fetchSettingsFromBlob();
    if (isMounted) {
     setSettings(cloudSettings);
    }
   } catch (e: any) {
    if (isMounted) {
     showToast(e?.message || 'Gagal memuat pengaturan dari Vercel Blob.', 'error');
    }
   } finally {
    if (isMounted) setLoading(false);
   }
  };
  loadSettings();
  return () => { isMounted = false; };
 }, []);

 useEffect(() => {
   const handleSettingsUpdate = (e: any) => {
     const next = e?.detail as SiteSettings | undefined;
     if (!next) return;
     setSettings((prev) => ({
       ...prev,
       heroBackgroundBanner:
         next.heroBackgroundBanner !== undefined
           ? next.heroBackgroundBanner
           : prev.heroBackgroundBanner,
       heroBanners: Array.isArray(next.heroBanners) ? next.heroBanners : prev.heroBanners,
       collaboration: next.collaboration ?? prev.collaboration,
     }));
   };
   window.addEventListener('app_settings_updated', handleSettingsUpdate);
   return () => window.removeEventListener('app_settings_updated', handleSettingsUpdate);
 }, []);

 const bannerSaveTimerRef = useRef<number | null>(null);
 const pendingBannerUpdatesRef = useRef<Map<string, Partial<HeroBanner>>>(new Map());

 const flushPendingBannerUpdates = async () => {
   if (bannerSaveTimerRef.current) {
     window.clearTimeout(bannerSaveTimerRef.current);
     bannerSaveTimerRef.current = null;
   }
   const entries = Array.from(pendingBannerUpdatesRef.current.entries());
   if (entries.length === 0) return;
   pendingBannerUpdatesRef.current.clear();

   const patchMap = new Map(entries);
   const latest = getStoredSettings();
   const updatedBanners = (latest.heroBanners || []).map((b) => {
     const patch = patchMap.get(b.id);
     return patch ? { ...b, ...patch } : b;
   });
   const updated: SiteSettings = { ...latest, heroBanners: updatedBanners, savedAt: Date.now() };
   await saveStoredSettings(updated);
   markSaved(updated);
 };

 useEffect(() => {
   return () => {
     void flushPendingBannerUpdates().catch(() => {});
   };
 }, []);

 const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
  setToast({ msg: msg, type: type });
  setTimeout(() => setToast(null), 3200);
 };

 const handleSave = async (e: React.FormEvent) => {
  e.preventDefault();
  setSaving(true);
  
  try {
   const latest = getStoredSettings();
   const merged: SiteSettings = {
     ...latest,
     ...settings,
     heroBackgroundBanner:
       settings.heroBackgroundBanner !== undefined
         ? settings.heroBackgroundBanner
         : latest.heroBackgroundBanner,
     collaboration: latest.collaboration ?? settings.collaboration,
     savedAt: Date.now(),
   };
   await saveStoredSettings(merged);
   setSettings(merged);
   markSaved(merged);
   showToast('Perubahan berhasil disimpan ke backend & langsung tampil di website!');
  } catch (err: any) {
   console.error("Save error:", err);
   showToast(err?.message || 'Gagal menyimpan perubahan ke backend.', 'error');
  } finally {
   setSaving(false);
  }
 };

 const hasActiveAdminSession = (): boolean => {
   if (typeof window === 'undefined') return false;
   try {
     return Boolean(sessionStorage.getItem('admin_auth_user'));
   } catch {
     return false;
   }
 };

 const clearCropSource = () => {
   setCropSource((prev) => {
     if (prev?.url) {
       try {
         URL.revokeObjectURL(prev.url);
       } catch {}
     }
     return null;
   });
 };

 const validateHeroBannerFile = (file: File): string | null => {
   const lowerName = (file.name || '').toLowerCase();
   const dotIdx = lowerName.lastIndexOf('.');
   const ext = dotIdx !== -1 ? lowerName.slice(dotIdx) : '';
   const mime = (file.type || '').toLowerCase();

   const validMime = mime ? HERO_BG_ALLOWED_MIMES.has(mime) : false;
   const validExt = ext ? HERO_BG_ALLOWED_EXTS.has(ext) : false;
   if (!validMime && !validExt) {
     return 'Format file tidak didukung. Gunakan gambar JPG, PNG, atau WebP.';
   }
   if (mime && !validMime) {
     return 'Format file tidak didukung. Gunakan gambar JPG, PNG, atau WebP.';
   }
   if (file.size > HERO_BG_MAX_BYTES) {
     const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
     return `Ukuran file (${sizeMb} MB) melebihi batas maksimal 2 MB.`;
   }
   return null;
 };

 const loadHeroBannerImage = (url: string): Promise<HTMLImageElement> => {
   return new Promise((resolve, reject) => {
     const img = new Image();
     img.onload = () => resolve(img);
     img.onerror = () => {
       reject(new Error('File gagal dibaca sebagai gambar. Pastikan file JPG, PNG, atau WebP valid.'));
     };
     img.src = url;
   });
 };

 const compressMatchedHeroBanner = (img: HTMLImageElement, fileName: string): Promise<File> => {
   return new Promise((resolve, reject) => {
     try {
       const origW = img.naturalWidth || img.width;
       const origH = img.naturalHeight || img.height;
       if (!origW || !origH) {
         reject(new Error('Dimensi gambar tidak valid.'));
         return;
       }

       const targetW =
         origW >= 1400
           ? HERO_BANNER_EXPORT_WIDTH
           : origW >= HERO_BANNER_TARGET_WIDTH
           ? HERO_BANNER_TARGET_WIDTH
           : origW;
       const targetH =
         origW >= 1400
           ? HERO_BANNER_EXPORT_HEIGHT
           : origW >= HERO_BANNER_TARGET_WIDTH
           ? HERO_BANNER_TARGET_HEIGHT
           : origH;

       const canvas = document.createElement('canvas');
       canvas.width = targetW;
       canvas.height = targetH;
       const ctx = canvas.getContext('2d');
       if (!ctx) {
         reject(new Error('Browser tidak mendukung pemrosesan canvas untuk kompresi gambar.'));
         return;
       }

       ctx.imageSmoothingEnabled = true;
       ctx.imageSmoothingQuality = 'high';
       ctx.drawImage(img, 0, 0, targetW, targetH);

       const baseName =
         fileName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') ||
         'hero-banner';

       const finishWithBlob = (blob: Blob | null, outMime: string, outExt: string) => {
         if (!blob || blob.size === 0) {
           reject(new Error('Gagal mengompres gambar banner. Coba gunakan file lain.'));
           return;
         }
         if (blob.size > HERO_BG_MAX_BYTES) {
           const outMb = (blob.size / (1024 * 1024)).toFixed(2);
           reject(new Error(`Hasil kompresi masih ${outMb} MB (melebihi batas 2 MB). Pilih gambar beresolusi lebih kecil.`));
           return;
         }
         resolve(
           new File([blob], `${baseName}${outExt}`, {
             type: outMime,
             lastModified: Date.now(),
           })
         );
       };

       canvas.toBlob(
         (webpBlob) => {
           if (webpBlob && webpBlob.size > 0 && webpBlob.type === 'image/webp') {
             finishWithBlob(webpBlob, 'image/webp', '.webp');
           } else {
             canvas.toBlob(
               (jpegBlob) => finishWithBlob(jpegBlob, 'image/jpeg', '.jpg'),
               'image/jpeg',
               HERO_BANNER_EXPORT_QUALITY
             );
           }
         },
         'image/webp',
         HERO_BANNER_EXPORT_QUALITY
       );
     } catch (err: any) {
       reject(new Error(err?.message || 'Gagal memproses gambar banner.'));
     }
   });
 };

 const uploadAndPersistHeroBanner = async (file: File, successMessage: string) => {
   setHeroBannerError(null);
   if (!hasActiveAdminSession()) {
     setHeroBannerError('Akses ditolak: Sesi admin tidak aktif. Silakan login ulang.');
     return;
   }

   setSavingHeroBanner(true);
   try {
     const uploadedUrl = await uploadImageToStorage(
       file,
       file.name,
       undefined,
       'banners',
       30000,
       true
     );
     if (!uploadedUrl || !/^https:\/\/res\.cloudinary\.com\//i.test(uploadedUrl)) {
       throw new Error('Gagal memperoleh URL Cloudinary yang valid untuk Banner Beranda.');
     }

     const latest = getStoredSettings();
     const updated: SiteSettings = {
       ...latest,
       heroBackgroundBanner: uploadedUrl,
       collaboration: latest.collaboration ?? settings.collaboration,
       savedAt: Date.now(),
     };
     await saveStoredSettings(updated);
     const persisted = getStoredSettings();
     setSettings(persisted);
     markSaved(persisted);
     showToast(successMessage);
   } catch (err: any) {
     const msg = err?.message || 'Gagal menyimpan Banner Beranda.';
     setHeroBannerError(msg);
     showToast(msg, 'error');
   } finally {
     setSavingHeroBanner(false);
   }
 };

 const handleSelectHeroBackgroundBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
   const file = e.target.files?.[0];
   if (e.target) e.target.value = '';
   if (!file) return;

   setHeroBannerError(null);
   if (!hasActiveAdminSession()) {
     setHeroBannerError('Sesi admin tidak aktif. Silakan login kembali terlebih dahulu.');
     return;
   }

   const validationError = validateHeroBannerFile(file);
   if (validationError) {
     setHeroBannerError(validationError);
     return;
   }

   setProcessingHeroBanner(true);
   const sourceUrl = URL.createObjectURL(file);
   try {
     const img = await loadHeroBannerImage(sourceUrl);
     const origW = img.naturalWidth || img.width;
     const origH = img.naturalHeight || img.height;
     if (!origW || !origH) {
       throw new Error('File gambar tidak valid atau dimensi tidak terbaca.');
     }

     const imgRatio = origW / origH;
     const ratioDiff = Math.abs(imgRatio - HERO_BANNER_RATIO) / HERO_BANNER_RATIO;

     if (ratioDiff <= HERO_BG_RATIO_TOLERANCE) {
       // Rasio sudah sesuai 957:500 (±3%) -> langsung kompres, unggah, dan simpan tanpa langkah crop
       const compressedFile = await compressMatchedHeroBanner(img, file.name);
       URL.revokeObjectURL(sourceUrl);
       setProcessingHeroBanner(false);
       await uploadAndPersistHeroBanner(
         compressedFile,
         'Rasio banner sudah pas (957:500). Banner langsung dipasang di Beranda!'
       );
       return;
     }

     // Rasio belum sesuai -> buka editor pemotong 957:500
     setCropSource((prev) => {
       if (prev?.url) {
         try {
           URL.revokeObjectURL(prev.url);
         } catch {}
       }
       return { url: sourceUrl, fileName: file.name };
     });
   } catch (err: any) {
     try {
       URL.revokeObjectURL(sourceUrl);
     } catch {}
     setHeroBannerError(err?.message || 'Gagal memproses file banner.');
   } finally {
     setProcessingHeroBanner(false);
   }
 };

 const handleApplyCroppedHeroBanner = async (croppedFile: File) => {
   clearCropSource();
   await uploadAndPersistHeroBanner(
     croppedFile,
     'Banner Beranda berhasil dipotong (957:500) dan disimpan!'
   );
 };

 const handleConfirmDeleteHeroBackgroundBanner = async () => {
   setHeroBannerError(null);
   if (!hasActiveAdminSession()) {
     setShowDeleteHeroBannerConfirm(false);
     setHeroBannerError('Akses ditolak: Sesi admin tidak aktif. Silakan login ulang.');
     return;
   }

   setDeletingHeroBanner(true);
   try {
     const latest = getStoredSettings();
     const updated: SiteSettings = {
       ...latest,
       collaboration: latest.collaboration ?? settings.collaboration,
       heroBackgroundBanner: '',
       savedAt: Date.now(),
     };
     await saveStoredSettings(updated);
     const persisted = getStoredSettings();
     setSettings(persisted);
     markSaved(persisted);
     clearCropSource();
     setShowDeleteHeroBannerConfirm(false);
     showToast('Banner Beranda dihapus. Halaman utama kembali ke latar polos.');
   } catch (err: any) {
     const msg = err?.message || 'Gagal menghapus Banner Beranda.';
     setHeroBannerError(msg);
     showToast(msg, 'error');
   } finally {
     setDeletingHeroBanner(false);
   }
 };

  const compressImage = async (file: File): Promise<string> => {
    // Dukungan format PDF
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const rendered = await renderPdfFirstPageToImage(file);
      if (rendered) return rendered.dataUrl;
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 1400;
          const MAX_HEIGHT = 1400;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height = Math.round((height * MAX_WIDTH) / width);
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width = Math.round((width * MAX_HEIGHT) / height);
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(img.src);

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          // Konversi semua gambar ke WebP (mendukung transparansi penuh dengan ukuran jauh lebih kecil)
          try {
            resolve(canvas.toDataURL('image/webp', 0.8));
          } catch {
            resolve(canvas.toDataURL('image/jpeg', 0.8));
          }
        };
        img.onerror = (error) => reject(error);
      };
      reader.onerror = (error) => reject(error);
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, field: 'aboutImage' | 'heroImage' | 'promoWidgetImage' = 'aboutImage') => {
    if (!e.target.files || e.target.files.length === 0) return;
    const fileToUpload = e.target.files[0];
    setUploading(true);
    const previousValue = settings[field];

    try {
      const targetFolder = field === 'aboutImage' ? 'about' : (field === 'heroImage' ? 'hero' : 'posters');
      const rawUrl = await compressAndUpload(fileToUpload, targetFolder, 1400, 0.85);
      const finalUrl = await ensurePersistedAssetUrl(rawUrl, targetFolder);

      const targetLabel = targetFolder === 'hero' ? 'Cloudinary' : 'Vercel Blob';
      if (!finalUrl || finalUrl.startsWith('blob:')) {
        throw new Error(`Gagal memperoleh tautan publik dari ${targetLabel}.`);
      }

      const latest = getStoredSettings();
      const updated: SiteSettings = {
        ...latest,
        [field]: finalUrl,
        savedAt: Date.now()
      };

      await saveStoredSettings(updated);
      setSettings(updated);
      markSaved(updated);

      showToast(
        field === 'aboutImage'
          ? "Gambar profil berhasil diunggah & disimpan!"
          : `Foto berhasil diunggah & disimpan ke ${targetLabel}!`
      );
    } catch (err: any) {
      console.error("Upload settings image failed:", err);
      setSettings(prev => ({ ...prev, [field]: previousValue }));
      showToast(err?.message || "Gagal mengunggah gambar.", "error");
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const compressBannerImage = async (file: File): Promise<string> => {
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const rendered = await renderPdfFirstPageToImage(file);
      if (rendered) return rendered.dataUrl;
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 1800;
          let width = img.width;
          let height = img.height;
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(img.src);

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          // Pertahankan transparansi jika PNG
          const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
          if (isPng) {
            try {
              resolve(canvas.toDataURL('image/png'));
              return;
            } catch {}
          }
          try {
            resolve(canvas.toDataURL('image/webp', 0.85));
          } catch {
            resolve(canvas.toDataURL('image/jpeg', 0.8));
          }
        };
        img.onerror = (error) => reject(error);
      };
      reader.onerror = (error) => reject(error);
    });
  };

  const handleAddBanner = async () => {
    const newBanner: HeroBanner = {
      id: `banner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      image: '',
      title: '',
      subtitle: '',
      badge: 'PROMO',
      link: '#portfolio',
      linkText: '',
      active: true,
      overlayText: false,
    };
    try {
      await flushPendingBannerUpdates();
      const latest = getStoredSettings();
      const list = Array.isArray(latest.heroBanners) ? [...latest.heroBanners] : [];
      const updatedBanners = [newBanner, ...list];
      const updated: SiteSettings = { ...latest, heroBanners: updatedBanners, savedAt: Date.now() };
      await saveStoredSettings(updated);
      setSettings(updated);
      markSaved(updated);
      showToast('Banner baru ditambahkan & tersimpan di backend.');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyimpan banner baru ke backend.', 'error');
    }
  };

  const handleUpdateBanner = async (id: string, updates: Partial<HeroBanner>) => {
    const prevPending = pendingBannerUpdatesRef.current.get(id) || {};
    pendingBannerUpdatesRef.current.set(id, { ...prevPending, ...updates });

    setSettings((prev) => {
      const nextBanners = (prev.heroBanners || []).map((b) =>
        b.id === id ? { ...b, ...updates } : b
      );
      return { ...prev, heroBanners: nextBanners, savedAt: Date.now() };
    });

    if (bannerSaveTimerRef.current) {
      window.clearTimeout(bannerSaveTimerRef.current);
    }
    bannerSaveTimerRef.current = window.setTimeout(async () => {
      try {
        await flushPendingBannerUpdates();
      } catch (err: any) {
        showToast(err?.message || 'Gagal menyimpan pembaruan banner ke backend.', 'error');
      }
    }, 350);
  };

  const handleDeleteBanner = async (id: string) => {
    pendingBannerUpdatesRef.current.delete(id);
    try {
      await flushPendingBannerUpdates();
      const latest = getStoredSettings();
      const updatedBanners = (latest.heroBanners || []).filter((b) => b.id !== id);
      const updated: SiteSettings = { ...latest, heroBanners: updatedBanners, savedAt: Date.now() };
      await saveStoredSettings(updated);
      setSettings(updated);
      markSaved(updated);
      showToast('Banner dihapus secara permanen dari backend.');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menghapus banner dari backend.', 'error');
    }
  };

  const handleMoveBanner = async (index: number, direction: 'up' | 'down') => {
    try {
      await flushPendingBannerUpdates();
      const latest = getStoredSettings();
      const banners = [...(latest.heroBanners || [])];
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= banners.length) return;
      const temp = banners[index];
      banners[index] = banners[targetIndex];
      banners[targetIndex] = temp;
      const updated: SiteSettings = { ...latest, heroBanners: banners, savedAt: Date.now() };
      await saveStoredSettings(updated);
      setSettings(updated);
      markSaved(updated);
    } catch (err: any) {
      showToast(err?.message || 'Gagal memperbarui urutan banner di backend.', 'error');
    }
  };

  const handleBannerImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, bannerId: string) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const fileToUpload = e.target.files[0];
    setUploading(true);

    try {
      const rawUrl = await compressAndUpload(fileToUpload, 'banners', 1600, 0.85);
      const finalUrl = await ensurePersistedAssetUrl(rawUrl, 'banners');

      if (!finalUrl || !/^https:\/\/res\.cloudinary\.com\//i.test(finalUrl)) {
        throw new Error("Gagal memperoleh tautan Cloudinary yang valid untuk aset banner.");
      }

      await flushPendingBannerUpdates();
      const latest = getStoredSettings();
      const updatedBanners = (latest.heroBanners || []).map((b) =>
        b.id === bannerId ? { ...b, image: finalUrl } : b
      );
      const updated: SiteSettings = { ...latest, heroBanners: updatedBanners, savedAt: Date.now() };
      await saveStoredSettings(updated);
      setSettings(updated);
      markSaved(updated);
      showToast("Gambar banner berhasil diunggah ke Cloudinary & tersimpan!");
    } catch (err: any) {
      console.error("Upload banner failed:", err);
      showToast(err?.message || "Gagal mengunggah atau menyimpan gambar banner.", "error");
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

 if (loading) {
  return <div className="p-8 text-center text-black">Memuat pengaturan...</div>;
 }

 return (
  <div className="relative">
   <AnimatePresence>
    {toast && (
     <motion.div
      initial={{ opacity: 0, y: -24, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -20, scale: 0.95 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed top-20 sm:top-24 left-1/2 -translate-x-1/2 z-[999] px-6 py-3 rounded-full text-xs font-bold flex items-center gap-2.5 shadow-2xl backdrop-blur-md border ${
       toast.type === "error"
        ? "bg-red-500/95 text-white border-red-400"
        : "bg-zinc-900/95 text-white dark:bg-white/95 dark:text-black border-zinc-700/50 dark:border-zinc-300"
      }`}
     >
      {toast.type === "error" ? (
       <div className="w-4 h-4 rounded-full border-2 border-white flex items-center justify-center text-[10px] font-black">!</div>
      ) : (
       <Check size={16} className="text-emerald-400 dark:text-emerald-600 stroke-[3]" />
      )}
      <span>{toast.msg}</span>
     </motion.div>
    )}
   </AnimatePresence>

   <form onSubmit={handleSave} className="bg-white dark:bg-[#050505] border border-zinc-200 dark:border-zinc-800 p-4 md:p-6 rounded-2xl space-y-6 md:space-y-8">
    
    {/* Teks Beranda */}
    <div>
     <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-2 mb-6">
      <h3 className="text-lg font-semibold text-black dark:text-white">Beranda (Hero Section)</h3>
      <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
       Full-Width Background
      </span>
     </div>
     
     <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-5">
       <div>
        <label className="text-xs font-medium text-black dark:text-white mb-2 block flex items-center justify-between">
         <span>Badge Sub-Judul (Melayang)</span>
         <span className="text-[10px] text-zinc-400 font-normal">Huruf Kapital Otomatis</span>
        </label>
        <input 
         type="text" 
         value={settings.heroBadge ?? "PORTFOLIO DESIGN"} 
         onChange={e => setSettings({...settings, heroBadge: e.target.value})} 
         placeholder="PORTFOLIO DESIGN"
         className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white uppercase tracking-wider font-semibold" 
        />
       </div>

       <div>
        <label className="text-xs font-medium text-black dark:text-white mb-2 block">Judul Baris 1 (Utama)</label>
        <input 
         type="text" 
         value={settings.heroTitle1} 
         onChange={e => setSettings({...settings, heroTitle1: e.target.value})} 
         className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white font-bold" 
        />
       </div>

       <div>
        <label className="text-xs font-medium text-black dark:text-white mb-2 block">Judul Baris 2 (Sorotan)</label>
        <input 
         type="text" 
         value={settings.heroTitle2} 
         onChange={e => setSettings({...settings, heroTitle2: e.target.value})} 
         className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white" 
        />
       </div>

       <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <p className="font-semibold text-black dark:text-zinc-200 mb-1">Tata Letak Hero 3-Elemen Bersih:</p>
        Sesuai spesifikasi desain terbaru, teks paragraf deskripsi disembunyikan agar tampilan Hero Beranda tetap rapi, fokus, dan estetik langsung ke tombol CTA.
       </div>
      </div>
      
      <div>
       <label className="text-xs font-semibold text-black dark:text-white mb-2 block flex items-center justify-between">
        <span>Foto Utama Beranda / Desainer (Di Samping Judul)</span>
        <span className="text-[10px] text-zinc-400 font-normal">Format PNG, JPG, WebP, PDF</span>
       </label>
       <div className="relative w-full aspect-[4/3] sm:aspect-[1/1] max-h-[300px] bg-zinc-100 dark:bg-zinc-900 border-2 border-dashed border-zinc-300 dark:border-zinc-800/60 hover:border-black dark:hover:border-white transition-colors rounded-2xl overflow-hidden flex flex-col items-center justify-center group cursor-pointer shadow-xs">
        <input type="file" accept="image/png, image/jpeg, image/jpg, image/webp, image/svg+xml, application/pdf, .pdf" onChange={(e) => handleImageUpload(e, 'heroImage')} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" disabled={uploading} />
        {uploading ? (
         <div className="flex flex-col items-center text-black dark:text-white">
          <Loader2 size={32} className="animate-spin mb-3" />
          <span className="text-xs font-medium">Mengompres & memproses gambar...</span>
         </div>
        ) : settings.heroImage ? (
         <>
          <img src={resolveImageUrl(settings.heroImage)} alt="Foto Utama Beranda" className="w-full h-full object-contain object-center absolute inset-0 p-2 select-none" />
          <div className="absolute inset-0 bg-black/60 backdrop-blur-xs opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col items-center justify-center z-0">
           <Upload size={24} className="text-white mb-2" />
           <span className="text-white text-xs font-semibold">Ganti Gambar Utama</span>
           <span className="text-white/70 text-[10px] mt-1">Klik atau seret gambar baru di sini</span>
          </div>
         </>
        ) : (
         <div className="flex flex-col items-center text-black dark:text-white text-center p-4">
          <Upload size={28} className="mb-3 text-zinc-400" />
          <span className="text-xs font-semibold mb-1">Unggah Foto Utama Beranda</span>
          <span className="text-[10px] text-zinc-400">Mendukung PNG transparan, JPG, WebP, & PDF</span>
         </div>
        )}
       </div>

       <div className="mt-2.5 flex items-center gap-2">
        <input 
         type="text" 
         value={settings.heroImage || ''} 
         onChange={(e) => {
           const val = e.target.value;
           setSettings(prev => ({ ...prev, heroImage: val, savedAt: Date.now() }));
         }} 
         onBlur={async (e) => {
           const val = e.target.value.trim();
           const updated = { ...settings, heroImage: val, savedAt: Date.now() };
           try {
             await saveStoredSettings(updated);
             setSettings(updated);
           } catch (err: any) {
             showToast(err?.message || 'Gagal menyimpan URL gambar utama ke Vercel Blob.', 'error');
           }
         }}
         placeholder="URL gambar (https://... atau hasil unggahan)" 
         className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs rounded-xl text-black dark:text-white outline-none focus:border-black dark:focus:border-white transition-all font-mono"
        />
        <button
         type="button"
         onClick={async () => {
           const val = (settings.heroImage || '').trim();
           const updated = { ...settings, heroImage: val, savedAt: Date.now() };
           try {
             await saveStoredSettings(updated);
             setSettings(updated);
             markSaved(updated);
             showToast('Link gambar utama berhasil disimpan permanen ke Vercel Blob & website!');
           } catch (err: any) {
             showToast(err?.message || 'Gagal menyimpan URL gambar utama ke Vercel Blob.', 'error');
           }
         }}
         title="Terapkan dan simpan permanen ke Vercel Blob"
         className="px-3.5 py-2 text-xs font-semibold bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-85 rounded-xl transition-all shrink-0 cursor-pointer flex items-center gap-1.5"
        >
         <span>Terapkan</span>
        </button>
        {settings.heroImage && (
         <>
          <button
           type="button"
           onClick={async () => {
             try {
               await downloadMediaInAdmin(settings.heroImage, 'hero-beranda');
               showToast('Foto utama beranda berhasil diunduh.');
             } catch (err: any) {
               showToast(err?.message || 'Gagal mengunduh gambar.', 'error');
             }
           }}
           title="Unduh gambar utama (Admin)"
           className="p-2 text-xs text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-900/40 transition-colors shrink-0 cursor-pointer"
          >
           <Download size={14} />
          </button>
          <button
           type="button"
           onClick={async () => {
             const updated = { ...settings, heroImage: '__RESET_DEFAULT__', savedAt: Date.now() };
             try {
               await saveStoredSettings(updated);
               const resetState = { ...settings, heroImage: defaultSettings.heroImage };
               setSettings(resetState);
               markSaved(resetState);
               showToast('Foto utama beranda dikembalikan ke default bawaan.');
             } catch (err: any) {
               showToast(err?.message || 'Gagal mereset foto utama di Vercel Blob.', 'error');
             }
           }}
           title="Reset gambar ke default bawaan"
           className="p-2 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl border border-red-200 dark:border-red-900/40 transition-colors shrink-0 cursor-pointer"
          >
           <Trash2 size={14} />
          </button>
         </>
        )}
       </div>
       <div className="flex items-center justify-between gap-2 mt-2">
        <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
         Foto tampil di sebelah judul di layar desktop dan di bawah judul di layar mobile.
        </p>
        {settings.heroImage && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 shrink-0">
           <Check size={11} />
           Tersimpan di Vercel Blob
          </span>
        )}
       </div>
      </div>
     </div>
    </div>

    {/* Banner Beranda (Latar Belakang Hero di Belakang Header) */}
    <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800">
     <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-zinc-200 dark:border-zinc-800">
      <div>
       <div className="flex items-center gap-2">
        <span className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white">
         <ImageIcon size={18} />
        </span>
        <h3 className="text-lg font-semibold text-black dark:text-white">
         Banner Beranda
        </h3>
       </div>
       <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl">
        Gambar latar belakang di paling atas Beranda (di belakang header) dengan gradasi bawah yang menyatu otomatis ke tema gelap & terang. Ukuran ideal 957×500 px, format JPG/PNG/WebP, maksimal 2 MB.
       </p>
      </div>
      <span
       className={`self-start sm:self-auto px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
        settings.heroBackgroundBanner
         ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
         : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
       }`}
      >
       {settings.heroBackgroundBanner ? 'Aktif' : 'Nonaktif (Latar Polos)'}
      </span>
     </div>

     <input
      ref={heroBgInputRef}
      type="file"
      accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
      onChange={handleSelectHeroBackgroundBanner}
      className="sr-only"
      disabled={savingHeroBanner || deletingHeroBanner || processingHeroBanner}
     />

     {heroBannerError && (
      <div
       role="alert"
       className="mb-4 flex items-start gap-2.5 rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300"
      >
       <AlertCircle size={16} className="shrink-0 mt-0.5" />
       <span className="leading-relaxed flex-1">{heroBannerError}</span>
       <button
        type="button"
        onClick={() => setHeroBannerError(null)}
        aria-label="Tutup pesan error"
        className="text-red-500 hover:text-red-700 dark:hover:text-red-200 cursor-pointer"
       >
        <X size={14} />
       </button>
      </div>
     )}

     {(() => {
      const isBusy = savingHeroBanner || deletingHeroBanner || processingHeroBanner;
      const previewSrc = settings.heroBackgroundBanner
       ? resolveImageUrl(settings.heroBackgroundBanner)
       : '';

      if (previewSrc) {
       return (
        <div className="space-y-4">
         {/* Pratinjau Banner rasio 957:500 dengan simulasi overlay gelap & gradasi bawah */}
         <div className="relative w-full max-w-[760px] aspect-[957/500] rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-[var(--bg-main)] shadow-sm">
          <img
           src={previewSrc}
           alt="Pratinjau Banner Beranda"
           className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-black/28 pointer-events-none" />
          <div
           className="absolute inset-0 pointer-events-none"
           style={{
            background: 'linear-gradient(to bottom, transparent 50%, var(--bg-main) 100%)',
           }}
          />
          <div className="relative z-10 flex items-start justify-between p-3">
           <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-black/55 text-white backdrop-blur-md">
            Banner Aktif Saat Ini
           </span>
           <span className="px-2.5 py-1 rounded-full text-[10px] font-medium bg-black/55 text-white/90 backdrop-blur-md">
            Rasio 957:500
           </span>
          </div>
          {savingHeroBanner && (
           <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/45 backdrop-blur-sm text-white text-xs font-medium">
            <Loader2 size={20} className="animate-spin" />
            <span>Mengunggah & Menyimpan Banner...</span>
           </div>
          )}
         </div>

         <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Jika rasio gambar yang dipilih sudah mendekati <strong>957:500 (±3%)</strong>, banner langsung dipasang otomatis. Jika berbeda, editor pemotong akan terbuka.
         </p>

         <div className="flex flex-wrap items-center gap-2.5">
          <button
           type="button"
           onClick={() => heroBgInputRef.current?.click()}
           disabled={isBusy}
           className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-85 transition-opacity disabled:opacity-50 cursor-pointer"
          >
           {processingHeroBanner || savingHeroBanner ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
           <span>
            {savingHeroBanner
             ? 'Menyimpan...'
             : processingHeroBanner
             ? 'Memproses...'
             : 'Ganti Gambar'}
           </span>
          </button>
          <button
           type="button"
           onClick={() => setShowDeleteHeroBannerConfirm(true)}
           disabled={isBusy}
           className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
           <Trash2 size={14} />
           <span>Hapus Banner</span>
          </button>
         </div>
        </div>
       );
      }

      return (
       <div className="w-full max-w-[760px] p-8 text-center border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl bg-zinc-50/60 dark:bg-zinc-900/30">
        <ImageIcon className="w-10 h-10 mx-auto text-zinc-400 mb-3" />
        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
         Belum Ada Banner Beranda
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto mb-4">
         Ukuran ideal 957×500 px (±3% otomatis terpasang tanpa crop), format JPG/PNG/WebP, maksimal 2 MB. Saat kosong, Beranda tampil polos mengikuti tema.
        </p>
        <button
         type="button"
         onClick={() => heroBgInputRef.current?.click()}
         disabled={isBusy}
         className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-85 transition-opacity disabled:opacity-50 cursor-pointer"
        >
         {processingHeroBanner || savingHeroBanner ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
         <span>
          {savingHeroBanner
           ? 'Mengunggah & Menyimpan...'
           : processingHeroBanner
           ? 'Memproses...'
           : 'Unggah Banner'}
         </span>
        </button>
       </div>
      );
     })()}
    </div>

    {/* Hero Carousel Banner Promosi (Rasio 3:1) */}
    <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800">
     <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-zinc-200 dark:border-zinc-800">
      <div>
       <div className="flex items-center gap-2">
        <span className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white">
         <ImageIcon size={18} />
        </span>
        <h3 className="text-lg font-semibold text-black dark:text-white">
         Hero Carousel Banner (Promosi 3:1)
        </h3>
       </div>
       <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl">
        Banner kartu promosi horizontal yang tampil di Beranda tepat di bawah gambar utama. Anda dapat menambahkan berapa pun jumlah banner. Setiap banner memiliki rasio lebar 3:1 dan mendukung desain grafis penuh ataupun teks judul overlay.
       </p>
      </div>

      <button
       type="button"
       onClick={handleAddBanner}
       className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-black text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-85 transition-opacity shadow-sm self-start sm:self-auto cursor-pointer"
      >
       <Plus size={16} /> Tambah Banner Baru
      </button>
     </div>

     {/* Banner Cards List */}
     {(!settings.heroBanners || settings.heroBanners.length === 0) ? (
      <div className="p-8 text-center border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl bg-zinc-50/50 dark:bg-zinc-900/20">
       <ImageIcon className="w-10 h-10 mx-auto text-zinc-400 mb-3" />
       <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Belum Ada Banner Promosi</p>
       <p className="text-xs text-zinc-500 max-w-md mx-auto mb-4">
        Klik tombol "Tambah Banner Baru" di atas untuk menambahkan slide banner promosi beranda.
       </p>
       <button
        type="button"
        onClick={handleAddBanner}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors shadow-sm cursor-pointer"
       >
        <Plus size={14} /> Tambah Banner Pertama
       </button>
      </div>
     ) : (
      <div className="space-y-6">
       {settings.heroBanners.map((banner, index) => {
        const isFirst = index === 0;
        const isLast = index === settings.heroBanners!.length - 1;
        
        return (
         <div 
          key={banner.id}
          className="border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 bg-zinc-50/70 dark:bg-zinc-900/40 space-y-4 shadow-sm"
         >
          {/* Header Bar */}
          <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-zinc-200/70 dark:border-zinc-800/70">
           <div className="flex items-center gap-3">
            <span className="px-3 py-1 rounded-full bg-zinc-200 dark:bg-zinc-800 text-black dark:text-zinc-300 text-xs font-bold">
             Banner #{index + 1}
            </span>
            <span className={`text-[11px] font-semibold flex items-center gap-1 px-2.5 py-0.5 rounded-full ${banner.active !== false ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'}`}>
             {banner.active !== false ? '● Aktif' : '○ Disembunyikan'}
            </span>
           </div>

           <div className="flex items-center gap-1.5">
            {/* Reorder Buttons */}
            <button
             type="button"
             disabled={isFirst}
             onClick={() => handleMoveBanner(index, 'up')}
             title="Geser ke Atas"
             className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
            >
             <ArrowUp size={14} />
            </button>
            <button
             type="button"
             disabled={isLast}
             onClick={() => handleMoveBanner(index, 'down')}
             title="Geser ke Bawah"
             className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
            >
             <ArrowDown size={14} />
            </button>

            {/* Visibility Toggle */}
            <button
             type="button"
             onClick={() => handleUpdateBanner(banner.id, { active: banner.active === false ? true : false })}
             title={banner.active !== false ? "Sembunyikan dari Beranda" : "Tampilkan di Beranda"}
             className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
            >
             {banner.active !== false ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>

            {/* Download Button */}
            {banner.image && (
             <button
              type="button"
              onClick={async () => {
                try {
                  await downloadMediaInAdmin(banner.image, banner.title || `banner-${index + 1}`);
                  showToast(`Banner #${index + 1} berhasil diunduh.`);
                } catch (err: any) {
                  showToast(err?.message || 'Gagal mengunduh gambar banner.', 'error');
                }
              }}
              title="Unduh Gambar Banner (Admin)"
              className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors cursor-pointer"
             >
              <Download size={14} />
             </button>
            )}

            {/* Delete Button */}
            <button
             type="button"
             onClick={() => handleDeleteBanner(banner.id)}
             title="Hapus Banner Ini"
             className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/40 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors ml-1 cursor-pointer"
            >
             <Trash2 size={14} />
            </button>
           </div>
          </div>

          {/* Banner Body: Preview & Fields */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
           {/* Left column: 3:1 Banner Preview & Image Upload (5 cols) */}
           <div className="lg:col-span-5 space-y-3">
            <label className="text-xs font-semibold text-black dark:text-zinc-300 block">
             Pratinjau & Gambar Banner (Rasio 3:1)
            </label>
            
            <div className="relative w-full aspect-[3/1] bg-zinc-100 dark:bg-zinc-900 border-2 border-dashed border-zinc-300 dark:border-zinc-800 hover:border-black dark:hover:border-white transition-all rounded-xl sm:rounded-2xl overflow-hidden flex flex-col items-center justify-center group cursor-pointer shadow-sm">
             <input
              type="file"
              accept="image/png, image/jpeg, image/jpg, image/webp, image/svg+xml, application/pdf, .pdf"
              onChange={(e) => handleBannerImageUpload(e, banner.id)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
              disabled={uploading}
             />

             {banner.image ? (
              <>
               <img
                src={resolveImageUrl(banner.image)}
                alt="Banner Preview"
                className="w-full h-full object-cover absolute inset-0"
               />
               <div className="absolute inset-0 bg-black/60 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center z-10 text-white">
                <Upload size={20} className="mb-1" />
                <span className="text-[10px] sm:text-xs font-semibold">Ganti Gambar (3:1)</span>
               </div>
              </>
             ) : (
              <div className="flex flex-col items-center text-zinc-500 dark:text-zinc-400 p-2 text-center">
               <Upload size={22} className="mb-1.5 text-zinc-400" />
               <span className="text-xs font-semibold mb-0.5">Unggah Banner 3:1</span>
               <span className="text-[10px] text-zinc-400">Rasio 3:1 (e.g. 1500 x 500 px)</span>
              </div>
             )}
            </div>

            {/* Direct URL input fallback */}
            <div>
             <label className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 block mb-1">
              Atau Tempel URL Gambar:
             </label>
             <input
              type="text"
              placeholder="https://... / path gambar banner"
              value={banner.image}
              onChange={(e) => handleUpdateBanner(banner.id, { image: e.target.value })}
              className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs focus:border-black dark:focus:border-white outline-none rounded-xl text-black dark:text-white"
             />
            </div>
           </div>

           {/* Right column: Banner Info & Options (7 cols) */}
           <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
             <div>
              <label className="text-xs font-medium text-black dark:text-zinc-300 mb-1 block">
               Judul Banner (Opsional)
              </label>
              <input
               type="text"
               placeholder="Contoh: Praktis Bayar Tagihan BCA Finance"
               value={banner.title || ''}
               onChange={(e) => handleUpdateBanner(banner.id, { title: e.target.value })}
               className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-xs focus:border-black dark:focus:border-white outline-none rounded-xl text-black dark:text-white"
              />
             </div>

             <div>
              <label className="text-xs font-medium text-black dark:text-zinc-300 mb-1 block">
               Label / Badge (Opsional)
              </label>
              <input
               type="text"
               placeholder="Contoh: PROMO SPESIAL / HOT"
               value={banner.badge || ''}
               onChange={(e) => handleUpdateBanner(banner.id, { badge: e.target.value })}
               className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-xs focus:border-black dark:focus:border-white outline-none rounded-xl text-black dark:text-white"
              />
             </div>
            </div>

            <div>
             <label className="text-xs font-medium text-black dark:text-zinc-300 mb-1 block">
              Subjudul / Deskripsi Pendek (Opsional)
             </label>
             <input
              type="text"
              placeholder="Contoh: Sekarang Bisa di DANA & Dapatkan Diskon Khusus"
              value={banner.subtitle || ''}
              onChange={(e) => handleUpdateBanner(banner.id, { subtitle: e.target.value })}
              className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-xs focus:border-black dark:focus:border-white outline-none rounded-xl text-black dark:text-white"
             />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
             <div>
              <label className="text-xs font-medium text-black dark:text-zinc-300 mb-1 block">
               Link URL Tujuan (Opsional)
              </label>
              <input
               type="text"
               placeholder="#portfolio, #store, atau URL website"
               value={banner.link || ''}
               onChange={(e) => handleUpdateBanner(banner.id, { link: e.target.value })}
               className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-xs focus:border-black dark:focus:border-white outline-none rounded-xl text-black dark:text-white"
              />
             </div>

             <div>
              <label className="text-xs font-medium text-black dark:text-zinc-300 mb-1 block">
               Teks Tombol CTA (Opsional)
              </label>
              <input
               type="text"
               placeholder="Contoh: Lihat Promo / Buka Link"
               value={banner.linkText || ''}
               onChange={(e) => handleUpdateBanner(banner.id, { linkText: e.target.value })}
               className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-xs focus:border-black dark:focus:border-white outline-none rounded-xl text-black dark:text-white"
              />
             </div>
            </div>

            {/* Checkbox for text overlay */}
            <div className="pt-2">
             <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
               type="checkbox"
               checked={banner.overlayText || false}
               onChange={(e) => handleUpdateBanner(banner.id, { overlayText: e.target.checked })}
               className="mt-0.5 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
              />
              <div className="text-xs">
               <span className="font-semibold text-black dark:text-zinc-200">
                Tampilkan teks judul & tombol di atas gambar banner
               </span>
               <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                Jangan centang jika gambar banner Anda sudah berupa desain poster/iklan grafis jadi (seperti contoh BCA Finance di DANA).
               </p>
              </div>
             </label>
            </div>

           </div>
          </div>
         </div>
        );
       })}
      </div>
     )}
    </div>

    {/* Profil & Pendekatan */}
    <div>
     <h3 className="text-lg font-semibold text-black dark:text-white mb-6 border-b border-zinc-200 dark:border-zinc-800 pb-2">Profil & Pendekatan Desain</h3>
     <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
      <div className="space-y-6">
       <div>
        <label className="text-xs font-medium text-black mb-2 block">Judul Profil Baris 1</label>
        <input type="text" value={settings.aboutTitle1} onChange={e => setSettings({...settings, aboutTitle1: e.target.value})} className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white" />
       </div>
       <div>
        <label className="text-xs font-medium text-black mb-2 block">Judul Profil Baris 2</label>
        <input type="text" value={settings.aboutTitle2} onChange={e => setSettings({...settings, aboutTitle2: e.target.value})} className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white" />
       </div>
       <div>
        <label className="text-xs font-medium text-black mb-2 block">Pendekatan Desain (Paragraf 1)</label>
        <textarea rows={4} value={settings.aboutDescription1} onChange={e => setSettings({...settings, aboutDescription1: e.target.value})} className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white"></textarea>
       </div>
       <div>
        <label className="text-xs font-medium text-black mb-2 block">Pengalaman / Biografi (Paragraf 2)</label>
        <textarea rows={4} value={settings.aboutDescription2} onChange={e => setSettings({...settings, aboutDescription2: e.target.value})} className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white"></textarea>
       </div>
      </div>
      <div>
       <label className="text-xs font-medium text-black mb-2 block">Gambar Profil / Latar Belakang</label>
       <div className="relative w-full aspect-[4/3] bg-zinc-100 dark:bg-zinc-900 border-2 border-dashed border-zinc-300 dark:border-zinc-800/50 hover:border-black dark:hover:border-white transition-colors rounded-2xl overflow-hidden flex flex-col items-center justify-center group cursor-pointer">
        <input 
         type="file" 
         accept="image/png, image/jpeg, image/jpg, image/webp, image/svg+xml, application/pdf, .pdf" 
         onChange={(e) => handleImageUpload(e, 'aboutImage')} 
         className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" 
         disabled={uploading}
        />
        
        {uploading ? (
         <div className="flex flex-col items-center text-black">
          <Loader2 size={32} className="animate-spin mb-3" />
          <span className="text-xs font-semibold">Mengunggah...</span>
         </div>
        ) : settings.aboutImage ? (
         <>
          <img 
           src={resolveImageUrl(settings.aboutImage)} 
           alt="Profile" 
           className="w-full h-full object-cover absolute inset-0" 
          />
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col items-center justify-center z-0">
           <Upload size={24} className="text-white mb-2" />
           <span className="text-white text-xs font-semibold">Ganti Gambar</span>
          </div>
         </>
        ) : (
         <div className="flex flex-col items-center text-black group-hover:text-black dark:group-hover:text-white transition-colors">
          <Upload size={28} className="mb-3" />
          <span className="text-xs font-semibold mb-1">Unggah Gambar</span>
         </div>
        )}
       </div>
       {settings.aboutImage && (
        <div className="mt-2.5 flex justify-end">
         <button
          type="button"
          onClick={async () => {
            try {
              await downloadMediaInAdmin(settings.aboutImage, 'profil-about');
              showToast('Gambar profil berhasil diunduh.');
            } catch (err: any) {
              showToast(err?.message || 'Gagal mengunduh gambar profil.', 'error');
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-900/40 transition-colors cursor-pointer"
         >
          <Download size={13} />
          <span>Unduh Gambar (Admin)</span>
         </button>
        </div>
       )}
      </div>
     </div>
    </div>
    
    {/* Kontak */}
    <div>
     <h3 className="text-lg font-semibold text-black dark:text-white mb-6 border-b border-zinc-200 dark:border-zinc-800 pb-2">Kontak Info</h3>
     <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div>
       <label className="text-xs font-medium text-black mb-2 block">Email</label>
       <input type="text" value={settings.contactEmail} onChange={e => setSettings({...settings, contactEmail: e.target.value})} className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white" />
      </div>
      <div>
       <label className="text-xs font-medium text-black mb-2 block">Telepon / WhatsApp</label>
       <input type="text" value={settings.contactPhone} onChange={e => setSettings({...settings, contactPhone: e.target.value})} className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white" />
      </div>
      <div>
       <label className="text-xs font-medium text-black mb-2 block">Lokasi</label>
       <input type="text" value={settings.contactLocation} onChange={e => setSettings({...settings, contactLocation: e.target.value})} className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none rounded-2xl text-black dark:text-white" />
      </div>
     </div>
    </div>

    {/* Widget Promosi Poster Vertikal (Rasio 4:5) */}
    <div>
     <div className="flex items-center justify-between mb-4 border-b border-zinc-200 dark:border-zinc-800 pb-2">
      <div>
       <h3 className="text-lg font-semibold text-black dark:text-white flex items-center gap-2">
        <Tag size={18} className="text-amber-500" />
        Widget Promosi Sticky (3 Poster Acak)
       </h3>
       <p className="text-xs text-zinc-500 mt-0.5">
        Kini dikelola melalui menu khusus dengan dukungan 3 poster berputar dan deteksi Cookie
       </p>
      </div>
      <button
       type="button"
       onClick={() => setSettings({ ...settings, promoWidgetActive: settings.promoWidgetActive === false ? true : false })}
       className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
        settings.promoWidgetActive !== false
         ? 'bg-emerald-500 text-white'
         : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
       }`}
      >
       {settings.promoWidgetActive !== false ? <Eye size={14} /> : <EyeOff size={14} />}
       {settings.promoWidgetActive !== false ? 'Widget Aktif' : 'Widget Nonaktif'}
      </button>
     </div>

     <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div>
       <span className="font-bold block mb-1 text-sm">Tersedia Menu Khusus "Widget Promosi" di Dasbor:</span>
       <p className="leading-relaxed">
        Anda sekarang dapat menambahkan dan mengelola hingga <strong>3 Poster Promosi</strong> sekaligus dengan rotasi acak, interval kemunculan otomatis (<strong>20 detik untuk user baru</strong>, <strong>1 menit untuk user lama</strong>), dan penyimpanan riwayat via <strong>Cookie browser</strong>.
       </p>
      </div>
     </div>
    </div>

    <div className="flex justify-end pt-6 border-t border-zinc-200 dark:border-zinc-800">
     <button type="submit" disabled={saving || uploading || isSaved} className="bg-black text-white dark:bg-white dark:text-black px-8 py-3 text-sm font-semibold hover:opacity-80 transition-opacity rounded-2xl flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
      {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
      <span>{saving ? 'Menyimpan...' : isSaved ? 'Tersimpan' : 'Simpan Perubahan'}</span>
     </button>
    </div>
   </form>

   <HeroBannerCropModal
    isOpen={Boolean(cropSource)}
    imageUrl={cropSource?.url || ''}
    originalFileName={cropSource?.fileName || 'hero-banner.jpg'}
    onCancel={() => clearCropSource()}
    onReplaceImage={() => {
     clearCropSource();
     setTimeout(() => heroBgInputRef.current?.click(), 50);
    }}
    onApply={(croppedFile) => {
     void handleApplyCroppedHeroBanner(croppedFile);
    }}
   />

   <ConfirmModal
    isOpen={showDeleteHeroBannerConfirm}
    title="Hapus Banner Beranda?"
    message="Banner di bagian belakang header Beranda akan dihapus. Tampilan Beranda akan kembali polos sesuai tema gelap dan terang."
    confirmText="Hapus Banner"
    cancelText="Batal"
    variant="danger"
    isProcessing={deletingHeroBanner}
    onConfirm={handleConfirmDeleteHeroBackgroundBanner}
    onClose={() => {
     if (!deletingHeroBanner) setShowDeleteHeroBannerConfirm(false);
    }}
   />
  </div>
 );
}
