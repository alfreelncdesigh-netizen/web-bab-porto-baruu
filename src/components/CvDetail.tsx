import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { defaultCvSections, SiteSettings, CvSectionItem } from '../types/site';
import { getStoredSettings, subscribeCvRealtime, subscribeContentBlobErrors, fetchSettingsFromBlob } from '../lib/contentStorage';
import { Download, Mail, Phone, MapPin, Link as LinkIcon, Copy, Check, X, ChevronLeft, ChevronRight, Maximize2, ImageOff, Image as ImageIcon, AlertTriangle, RefreshCw } from 'lucide-react';

import { resolveImageUrl, getServerMediaCacheUrl, handleImageError as globalHandleImageError } from '../lib/imageResolver';
import { useHideHeaderWhileOpen } from '../lib/overlayVisibility';
import { useLanguage } from '../contexts/LanguageContext';

// Variasi rotasi alami ala Instagram Chat Stacked (-3° hingga 3°)
const STACK_ROTATIONS = [-3, 2, -2, 3, -2.5, 1.8, -1.5, 2.5];

// Helper untuk memastikan URL gambar valid dan absolute dengan proteksi token Firebase Storage
export const formatImageUrl = (url?: string): string => {
  return resolveImageUrl(url);
};

interface IrregularPhotoCollageProps {
  images: string[];
  title: string;
  onImageClick: (images: string[], index: number, title: string) => void;
  variant?: 'mobile' | 'desktop';
}

/**
 * Irregular Photo Collage Component (Instagram Chat Stacked Style)
 * Menampilkan galeri foto dengan efek gambar bertumpuk (Instagram Chat Stacked) di SEMUA DEVICE:
 * 1. Overlapping alami dengan margin-left minus (-18px hingga -24px).
 * 2. Rotasi acak halus (-3° hingga 3°) pada tiap gambar.
 * 3. Hapus border / stroke putih tebal, diganti soft drop-shadow (0 4px 12px rgba(0,0,0,0.15)).
 * 4. Interaksi hover / tap: transform scale(1.08) rotate(0deg) dan z-index terdepan (z-50).
 * 5. Konsisten di semua device (Mobile, Tablet, Desktop) tanpa kembali ke grid rapi.
 */
export function IrregularPhotoCollage({
  images,
  title,
  onImageClick,
  variant = 'desktop'
}: IrregularPhotoCollageProps) {
  // Error state per image index
  const [error, setError] = useState<Record<number, boolean>>({});
  // Server cache fallback URL map per image index
  const [fallbackUrls, setFallbackUrls] = useState<Record<number, string>>({});
  // Loaded state per image index for skeleton shimmer
  const [loadedMap, setLoadedMap] = useState<Record<number, boolean>>({});
  // Hover/tap state untuk memicu transform scale(1.08) rotate(0deg) dan z-index terdepan
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const handleImageError = (index: number, originalUrl?: string) => {
    const alreadyUsingFallback = Boolean(fallbackUrls[index]);
    if (!alreadyUsingFallback && originalUrl && /^https?:\/\//i.test(originalUrl) && !originalUrl.includes('/api/media-cache?')) {
      const serverCacheUrl = getServerMediaCacheUrl(originalUrl);
      if (serverCacheUrl) {
        setFallbackUrls((prev) => ({ ...prev, [index]: serverCacheUrl }));
        return;
      }
    }
    if (originalUrl) {
      console.error('[CvDetail] Gagal memuat gambar kolase CV:', originalUrl);
    }
    setError((prev) => ({ ...prev, [index]: true }));
    setLoadedMap((prev) => ({ ...prev, [index]: true }));
  };

  if (!images || images.length === 0) return null;

  // Placeholder netral jika gambar gagal dimuat
  const renderPlaceholder = (iconSize: string = "w-5 h-5") => (
    <div
      className="w-full h-full flex flex-col items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 rounded-[12px] select-none transition-colors p-2 text-center"
      aria-label="Gambar gagal dimuat"
    >
      <ImageOff className={`${iconSize} opacity-40 shrink-0`} />
    </div>
  );

  return (
    <div 
      className={`w-full flex items-center ${
        variant === 'mobile' ? 'justify-start' : 'justify-start sm:justify-start lg:justify-center'
      } py-2.5 px-1 overflow-visible select-none`}
    >
      <div className="flex items-center overflow-visible pl-1.5 py-1.5">
        {images.map((imgUrl, imgIdx) => {
          const isError = Boolean(error[imgIdx]);
          const isImgLoaded = Boolean(loadedMap[imgIdx]);
          const rotation = STACK_ROTATIONS[imgIdx % STACK_ROTATIONS.length];
          const isInteracting = activeIdx === imgIdx;

          // 1. EFEK GAMBAR BERTUMPUK (OVERLAPPING & ROTATION):
          // Gambar pertama ml-0, gambar ke-2 dan seterusnya menggunakan margin-left minus
          const marginClass = imgIdx === 0
            ? 'ml-0'
            : '-ml-[18px] sm:-ml-[22px] lg:-ml-[24px]';

          // Urutan penumpukan: gambar berikutnya sedikit menutupi gambar sebelumnya
          // Saat di-hover atau di-tap, z-index menjadi paling tinggi (50)
          const zIndexVal = isInteracting ? 50 : 10 + imgIdx;

          return (
            <div
              key={imgIdx}
              onClick={() => !isError && onImageClick(images, imgIdx, title)}
              onMouseEnter={() => setActiveIdx(imgIdx)}
              onMouseLeave={() => setActiveIdx(null)}
              onTouchStart={() => setActiveIdx(imgIdx)}
              onTouchEnd={() => {
                setTimeout(() => setActiveIdx(null), 350);
              }}
              style={{
                // 3. INTERAKSI SAAT DI-TAP / HOVER: scale(1.08) rotate(0deg)
                transform: isInteracting 
                  ? 'scale(1.08) rotate(0deg)' 
                  : `rotate(${rotation}deg)`,
                zIndex: zIndexVal,
                // 2. HAPUS BORDER PUTIH TEBAL: diganti soft drop-shadow halus
                boxShadow: isInteracting 
                  ? '0 10px 24px -4px rgba(0, 0, 0, 0.28), 0 4px 12px rgba(0, 0, 0, 0.16)' 
                  : '0 4px 12px rgba(0, 0, 0, 0.15)',
              }}
              className={`relative shrink-0 w-[76px] h-[76px] min-[400px]:w-[86px] min-[400px]:h-[86px] sm:w-[94px] sm:h-[94px] md:w-[104px] md:h-[104px] lg:w-[116px] lg:h-[116px] aspect-square rounded-[12px] overflow-hidden bg-zinc-200 dark:bg-zinc-800 transition-all duration-300 ease-out origin-center cursor-pointer ${marginClass} ${
                isError ? 'cursor-default' : 'active:scale-105'
              }`}
              title={isError ? "Gambar gagal dimuat" : `Foto ${imgIdx + 1} - Ketuk untuk memperbesar`}
            >
              {/* Skeleton loading shimmer saat gambar sedang dimuat */}
              {!isImgLoaded && !isError && (
                <div className="absolute inset-0 z-0 bg-zinc-200 dark:bg-zinc-800 animate-shimmer" />
              )}

              {isError ? (
                renderPlaceholder("w-4 h-4 sm:w-5 sm:h-5")
              ) : (
                <img
                  src={fallbackUrls[imgIdx] || imgUrl}
                  alt={`${title} ${imgIdx + 1}`}
                  className={`w-full h-full object-cover select-none pointer-events-none relative z-[1] transition-opacity duration-300 ${
                    isImgLoaded ? 'opacity-100' : 'opacity-0'
                  }`}
                  loading="lazy"
                  onLoad={() => setLoadedMap((prev) => ({ ...prev, [imgIdx]: true }))}
                  onError={() => handleImageError(imgIdx, imgUrl)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function CvDetail() {
  const { translateDynamic, translateHtml } = useLanguage();
  const [settings, setSettings] = useState<SiteSettings>(() => {
    const stored = getStoredSettings();
    if (!stored.cvSections || stored.cvSections.length === 0) {
      stored.cvSections = defaultCvSections;
    }
    return stored;
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [cvError, setCvError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Lightbox state
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);
  const [lightboxError, setLightboxError] = useState(false);
  const [lightboxLoaded, setLightboxLoaded] = useState(false);
  const [lightboxFallbackUrl, setLightboxFallbackUrl] = useState<string | null>(null);
  useHideHeaderWhileOpen(Boolean(lightbox), 'cv-lightbox');

  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail) {
        setSettings(e.detail as SiteSettings);
        setIsLoading(false);
      }
    };
    window.addEventListener('app_settings_updated', handleUpdate);

    // Berlangganan CV & settings melalui singleton shared subscription
    const unsubscribeCv = subscribeCvRealtime((nextSettings) => {
      const finalSections = (nextSettings.cvSections && nextSettings.cvSections.length > 0)
        ? nextSettings.cvSections
        : defaultCvSections;
      setSettings({ ...nextSettings, cvSections: finalSections });
      setIsLoading(false);
    });

    const unsubscribeErrors = subscribeContentBlobErrors((errs) => {
      const err = errs.cv || errs.settings;
      setCvError(err);
      if (err) setIsLoading(false);
    });

    const safetyTimer = setTimeout(() => {
      setIsLoading(false);
    }, 1500);

    return () => {
      clearTimeout(safetyTimer);
      unsubscribeCv();
      unsubscribeErrors();
      window.removeEventListener('app_settings_updated', handleUpdate);
    };
  }, []);

  // Keyboard navigation for Lightbox
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!lightbox) return;
      if (e.key === 'Escape') setLightbox(null);
      if (e.key === 'ArrowRight' && lightbox.images.length > 1) {
        setLightbox(prev => prev ? ({ ...prev, index: (prev.index + 1) % prev.images.length }) : null);
      }
      if (e.key === 'ArrowLeft' && lightbox.images.length > 1) {
        setLightbox(prev => prev ? ({ ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }) : null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightbox]);

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(settings.portfolioLink || window.location.origin);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openLightbox = (images: string[], index: number, title: string) => {
    setLightboxError(false);
    setLightboxLoaded(false);
    setLightboxFallbackUrl(null);
    setLightbox({ images, index, title });
  };

  const sectionsToRender: CvSectionItem[] = (settings.cvSections && settings.cvSections.length > 0)
    ? settings.cvSections
    : defaultCvSections;

  if (isLoading) {
    return (
      <section id="cv" className="pt-2 sm:pt-4 pb-8 md:pb-12 bg-white dark:bg-[#0A0A0A] min-h-screen">
        <div className="w-full mx-auto px-4 sm:px-6 md:px-8 lg:px-12 xl:px-16 animate-pulse">
          {/* Skeleton Header */}
          <div className="flex flex-row justify-between items-center mb-5 md:mb-7 gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="h-4 w-28 bg-zinc-200 dark:bg-zinc-800 rounded-full" />
              <div className="h-6 w-52 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
              <div className="h-3.5 w-32 bg-zinc-100 dark:bg-zinc-800/60 rounded-md" />
            </div>
            <div className="h-9 w-28 bg-zinc-200 dark:bg-zinc-800 rounded-full shrink-0" />
          </div>

          {/* Skeleton Integrated Contact Card */}
          <div className="h-44 w-full bg-[#f8f9fa] dark:bg-zinc-900/60 rounded-[16px] border border-zinc-200/60 dark:border-zinc-800/60 mb-6 p-4 flex flex-col justify-around">
            <div className="h-4 w-3/4 bg-zinc-200 dark:bg-zinc-800 rounded" />
            <div className="h-4 w-2/3 bg-zinc-200 dark:bg-zinc-800 rounded" />
            <div className="h-4 w-1/2 bg-zinc-200 dark:bg-zinc-800 rounded" />
            <div className="h-4 w-3/5 bg-zinc-200 dark:bg-zinc-800 rounded" />
          </div>

          {/* Skeleton Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="p-6 md:p-8 rounded-3xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800/60 flex flex-col gap-4"
              >
                <div className="flex items-center justify-between">
                  <div className="h-5 w-44 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
                  <div className="h-3 w-16 bg-zinc-200 dark:bg-zinc-800 rounded-full" />
                </div>
                <div className="space-y-2 pt-2">
                  <div className="h-3.5 w-full bg-zinc-200/80 dark:bg-zinc-800/80 rounded" />
                  <div className="h-3.5 w-5/6 bg-zinc-200/80 dark:bg-zinc-800/80 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="cv" className="pt-2 sm:pt-4 pb-8 md:pb-12 bg-white dark:bg-[#0A0A0A] min-h-screen selection:bg-zinc-200 dark:selection:bg-zinc-800 selection:text-black dark:selection:text-white">
      <div className="w-full mx-auto px-4 sm:px-6 md:px-8 lg:px-12 xl:px-16">
        
        {/* Header Section Ringkas: Badge + Nama (20px bold) & Jabatan di kiri, Unduh PL di kanan */}
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="flex items-center justify-between mb-5 md:mb-7 gap-4"
        >
          <div className="flex flex-col items-start text-left">
            <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700/60 text-[10px] font-bold text-zinc-500 dark:text-zinc-400 tracking-widest uppercase mb-1">
              CURRICULUM VITAE
            </div>
            <h1 className="text-[20px] font-bold text-black dark:text-white tracking-tight leading-tight">
              {settings.fullName || 'Muhammad Albiansyah'}
            </h1>
            <p className="text-[13px] font-normal text-zinc-500 dark:text-zinc-400 mt-0.5">
              {translateDynamic(settings.cvRole || 'Desainer Grafis')}
            </p>
          </div>
          
          <div className="relative inline-flex shrink-0 rounded-full group">
            {/* Soft dark-blue to purple aura orbiting the button edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-[3px] rounded-full overflow-hidden blur-[7px] opacity-90 group-hover:opacity-100 transition-opacity duration-300"
            >
              <span className="absolute left-1/2 top-1/2 w-[240%] aspect-square pl-orbit-beam-1" />
              <span className="absolute left-1/2 top-1/2 w-[240%] aspect-square pl-orbit-beam-2 opacity-90" />
            </div>

            {/* Crisp 2px rotating dark-blue-to-purple rim around the button */}
            <div className="relative inline-flex rounded-full p-[2px] overflow-hidden bg-indigo-950/35 dark:bg-indigo-950/50 shadow-[0_0_20px_-2px_rgba(67,56,202,0.58),0_0_28px_-4px_rgba(124,58,237,0.48)] group-hover:shadow-[0_0_26px_0px_rgba(79,70,229,0.72),0_0_34px_-2px_rgba(147,51,234,0.62)] transition-shadow duration-300">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 w-[240%] aspect-square pl-orbit-beam-1"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 w-[240%] aspect-square pl-orbit-beam-2 opacity-90"
              />

              <a 
                href={
                  settings.cvPdfFile && settings.cvPdfFile.includes('cloudinary.com') && settings.cvPdfFile.includes('/upload/') 
                    ? settings.cvPdfFile.replace('/upload/', '/upload/fl_attachment/') 
                    : (settings.cvPdfFile || '#')
                } 
                download={Boolean(settings.cvPdfFile)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={translateDynamic('Unduh PL')}
                title={translateDynamic('Unduh PL')}
                onClick={(e) => {
                  if (!settings.cvPdfFile) {
                    e.preventDefault();
                    window.print();
                  }
                }}
                className="relative z-10 inline-flex items-center gap-2 bg-zinc-950 text-white dark:bg-white dark:text-black px-4 py-2 sm:px-5 sm:py-2.5 rounded-full text-xs sm:text-[13px] font-semibold group-hover:scale-[1.02] active:scale-95 transition-all duration-200 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> 
                <span>{translateDynamic('Unduh PL')}</span>
              </a>
            </div>
          </div>
        </motion.div>

        {cvError && (
          <div className="mb-6 p-4 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-300 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
              <span>{translateDynamic(cvError)}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchSettingsFromBlob().catch(() => {})}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors shrink-0 w-fit cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> {translateDynamic('Muat Ulang')}
            </button>
          </div>
        )}

        {/* Integrated Contact Card (Single Container: #f8f9fa, border-radius 16px, padding 16px) */}
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="bg-[#f8f9fa] dark:bg-[#18181b] rounded-[16px] p-[16px] border border-zinc-200/60 dark:border-zinc-800/60 shadow-none mb-6 md:mb-8"
        >
          <div className="flex flex-col">
            {/* Row 1: Email (clickable mailto) */}
            <div className="flex items-center justify-between py-2.5 text-[13px]">
              <div className="flex items-center gap-3 overflow-hidden">
                <Mail className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
                <span className="text-zinc-400 dark:text-zinc-500 text-xs hidden sm:inline">Email:</span>
                <a 
                  href={`mailto:${settings.contactEmail || 'alfreelnc.desigh@gmail.com'}`}
                  className="font-medium text-zinc-800 dark:text-zinc-200 hover:text-black dark:hover:text-white transition-colors truncate"
                >
                  {settings.contactEmail || 'alfreelnc.desigh@gmail.com'}
                </a>
              </div>
              <a 
                href={`mailto:${settings.contactEmail || 'alfreelnc.desigh@gmail.com'}`}
                className="text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors shrink-0 ml-2"
              >
                {translateDynamic('Kirim Email')}
              </a>
            </div>

            {/* Row 2: Telepon + WhatsApp (clickable link) */}
            <div className="flex items-center justify-between py-2.5 text-[13px]">
              <div className="flex items-center gap-3 overflow-hidden">
                <Phone className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                <span className="text-zinc-400 dark:text-zinc-500 text-xs hidden sm:inline">WhatsApp:</span>
                <a 
                  href="https://wa.me/6282394549268"
                  target="_blank" 
                  rel="noreferrer"
                  className="font-medium text-zinc-800 dark:text-zinc-200 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors truncate"
                >
                  {settings.contactPhone || '+62 823-9454-9268'}
                </a>
              </div>
              <a 
                href="https://wa.me/6282394549268"
                target="_blank" 
                rel="noreferrer"
                className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium hover:underline shrink-0 ml-2"
              >
                {translateDynamic('Chat WA')}
              </a>
            </div>

            {/* Row 3: Lokasi (Kabupaten Sinjai Utara) */}
            <div className="flex items-center justify-between py-2.5 text-[13px]">
              <div className="flex items-center gap-3 overflow-hidden">
                <MapPin className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
                <span className="text-zinc-400 dark:text-zinc-500 text-xs hidden sm:inline">{translateDynamic('Lokasi')}:</span>
                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  {translateDynamic(settings.contactLocation || 'Kabupaten Sinjai Utara')}
                </span>
              </div>
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0 ml-2">Sinjai, Sulsel</span>
            </div>

            {/* Row 4: Salin Tautan Portofolio (dengan tombol copy-to-clipboard kecil di pojok kanan) */}
            <div className="flex items-center justify-between pt-2.5 text-[13px]">
              <div className="flex items-center gap-3 overflow-hidden">
                <LinkIcon className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  {translateDynamic('Salin Tautan Portofolio')}
                </span>
              </div>
              <button 
                onClick={handleCopyUrl} 
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 border border-zinc-200/80 dark:border-zinc-700/80 transition-all duration-150 text-xs cursor-pointer shadow-xs active:scale-95 shrink-0"
                title={translateDynamic('Salin Tautan Portofolio')}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">{translateDynamic('Tersalin')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-400" />
                    <span className="text-[11px] font-medium">{translateDynamic('Salin')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>

        {/* Dynamic Sections Container */}
        <motion.div 
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4 sm:space-y-6"
        >
          {sectionsToRender.map((section: CvSectionItem, index: number) => {
            const rawImages: string[] = Array.isArray(section.images) && section.images.length > 0
              ? section.images
              : (section.image ? [section.image] : []);

            const images = rawImages
              .filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
              .map(img => formatImageUrl(img));

            const hasImages = images.length > 0;

            return (
              <div 
                key={index} 
                className="bg-zinc-50/40 dark:bg-[#111111]/40 border border-zinc-200/60 dark:border-zinc-800/60 rounded-2xl md:rounded-3xl p-4 sm:p-6 md:p-8 lg:p-10 transition-all duration-300 hover:bg-zinc-50 dark:hover:bg-[#141414] hover:shadow-xl hover:shadow-black/5 dark:hover:shadow-white/5 hover:border-zinc-300 dark:hover:border-zinc-700 group overflow-hidden"
              >
                {/* 1. Judul Blok/Card (Teks Tebal / Bold) */}
                <h3 className="text-base sm:text-2xl md:text-3xl font-extrabold text-black dark:text-white tracking-tight mb-2 sm:mb-4 text-left w-full">
                  {translateDynamic(section.title)}
                </h3>

                {/* 2. LAYOUT RESPONSIVE BERDASARKAN BREAKPOINT */}
                {hasImages ? (
                  <div>
                    {/* A. MOBILE (< 640px): Kolase Foto Instagram Chat Stacked di ATAS sebelum Teks Deskripsi */}
                    <div className="block sm:hidden mb-3 overflow-visible">
                      <IrregularPhotoCollage
                        images={images}
                        title={translateDynamic(section.title)}
                        onImageClick={openLightbox}
                        variant="mobile"
                      />
                    </div>

                    {/* B. TABLET (640px-1024px) & DESKTOP (>1024px): 2 KOLOM DALAM CARD */}
                    <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-6 lg:gap-8 xl:gap-10 w-full overflow-visible">
                      {/* KOLOM KIRI: Irregular Photo Collage Instagram Chat Stacked (Hidden on Mobile) */}
                      <div className="hidden sm:flex shrink-0 items-start justify-start self-start pt-1 overflow-visible">
                        <IrregularPhotoCollage
                          images={images}
                          title={translateDynamic(section.title)}
                          onImageClick={openLightbox}
                          variant="desktop"
                        />
                      </div>

                      {/* KOLOM KANAN: Teks Deskripsi */}
                      <div className="w-full min-w-0">
                        <p 
                          className="text-xs sm:text-sm md:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed md:leading-loose whitespace-pre-wrap text-left w-full" 
                          dangerouslySetInnerHTML={{ __html: translateHtml(section.content || '') }} 
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Blok Tanpa Foto: Teks Deskripsi Lebar Penuh */
                  <div className="w-full min-w-0">
                    <p 
                      className="text-xs sm:text-sm md:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed md:leading-loose whitespace-pre-wrap text-left w-full" 
                      dangerouslySetInnerHTML={{ __html: translateHtml(section.content || '') }} 
                    />
                  </div>
                )}
              </div>
            );
          })}
        </motion.div>

        {/* ================================================================= */}
        {/* LIGHTBOX POP-UP GAMBAR PENUH (INTERACTIVE MODAL)                  */}
        {/* ================================================================= */}
        <AnimatePresence>
          {lightbox && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLightbox(null)}
              className="fixed inset-0 z-[300] bg-black/95 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 md:p-6 cursor-zoom-out"
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 25 }}
                onClick={(e) => e.stopPropagation()}
                className="relative max-w-5xl max-h-[96vh] w-full bg-zinc-950 border-0 sm:border border-zinc-800 rounded-none sm:rounded-3xl p-0 sm:p-5 shadow-2xl flex flex-col items-center cursor-default overflow-hidden"
              >
                {/* Header Lightbox */}
                <div className="w-full flex items-center justify-between p-3 sm:pb-3 sm:px-2 mb-0 sm:mb-3 text-white shrink-0 bg-black/40 sm:bg-transparent">
                  <div className="flex items-center gap-2 truncate pr-4">
                    <span className="text-xs sm:text-sm font-bold truncate">
                      {translateDynamic(lightbox.title)}
                    </span>
                    {lightbox.images.length > 1 && (
                      <span className="text-[10px] sm:text-xs font-semibold px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 shrink-0">
                        {lightbox.index + 1} / {lightbox.images.length}
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => setLightbox(null)}
                    className="p-1.5 sm:p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors shrink-0 cursor-pointer"
                    title={translateDynamic('Tutup (Esc)')}
                  >
                    <X className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                </div>

                {/* Display Gambar Penuh: Rasio Utuh & Memenuhi Kanan Kiri di Mobile */}
                <div className="relative w-full flex-1 flex items-center justify-center p-0 sm:p-2 min-h-[260px] max-h-[85vh] bg-black">
                  {!lightboxLoaded && !lightboxError && (
                    <div className="absolute inset-0 bg-zinc-900 animate-shimmer z-0" />
                  )}
                  {lightboxError ? (
                    <div className="w-64 h-64 flex flex-col items-center justify-center bg-zinc-900 border border-dashed border-zinc-800 rounded-2xl text-zinc-400 p-4 text-center select-none z-10 m-auto">
                      <ImageOff className="w-10 h-10 opacity-50 mb-2" />
                      <span className="text-sm font-semibold">{translateDynamic('Gambar Gagal Dimuat')}</span>
                      <span className="text-xs text-zinc-500 mt-1">{translateDynamic('Sumber file tidak dapat diakses')}</span>
                    </div>
                  ) : (
                    <img
                      key={lightbox.index + '_' + (lightboxFallbackUrl || lightbox.images[lightbox.index])}
                      src={lightboxFallbackUrl || formatImageUrl(lightbox.images[lightbox.index])}
                      alt={`Foto ${lightbox.index + 1}`}
                      loading="lazy"
                      decoding="async"
                      className={`w-full sm:w-auto h-auto max-h-[82vh] object-contain rounded-none sm:rounded-xl select-none shadow-lg relative z-[1] transition-opacity duration-300 block mx-auto ${
                        lightboxLoaded ? 'opacity-100' : 'opacity-0'
                      }`}
                      onLoad={() => setLightboxLoaded(true)}
                      onError={(e) => {
                        const rawSrc = formatImageUrl(lightbox.images[lightbox.index]);
                        if (!lightboxFallbackUrl && rawSrc && /^https?:\/\//i.test(rawSrc) && !rawSrc.includes('/api/media-cache?')) {
                          const proxyUrl = getServerMediaCacheUrl(rawSrc);
                          if (proxyUrl) {
                            setLightboxFallbackUrl(proxyUrl);
                            return;
                          }
                        }
                        console.error('[CvDetail] Gagal memuat gambar lightbox CV:', lightbox.images[lightbox.index]);
                        setLightboxError(true);
                        setLightboxLoaded(true);
                        globalHandleImageError(e);
                      }}
                    />
                  )}

                  {/* Tombol Navigasi Kiri */}
                  {lightbox.images.length > 1 && (
                    <button
                      onClick={() => {
                        setLightboxError(false);
                        setLightboxLoaded(false);
                        setLightboxFallbackUrl(null);
                        setLightbox(prev => prev ? ({ ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }) : null);
                      }}
                      className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 p-2 sm:p-3 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/10 backdrop-blur-sm transition-transform active:scale-95 shadow-md"
                      title="Foto Sebelumnya (Panah Kiri)"
                    >
                      <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
                    </button>
                  )}

                  {/* Tombol Navigasi Kanan */}
                  {lightbox.images.length > 1 && (
                    <button
                      onClick={() => {
                        setLightboxError(false);
                        setLightboxLoaded(false);
                        setLightboxFallbackUrl(null);
                        setLightbox(prev => prev ? ({ ...prev, index: (prev.index + 1) % prev.images.length }) : null);
                      }}
                      className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 p-2 sm:p-3 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/10 backdrop-blur-sm transition-transform active:scale-95 shadow-md"
                      title="Foto Berikutnya (Panah Kanan)"
                    >
                      <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
                    </button>
                  )}
                </div>

                {/* Thumbnail bar di bagian bawah jika lebih dari 1 foto */}
                {lightbox.images.length > 1 && (
                  <div className="w-full flex items-center justify-center gap-2 pt-3 overflow-x-auto py-1">
                    {lightbox.images.map((img, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          setLightboxError(false);
                          setLightboxFallbackUrl(null);
                          setLightbox(prev => prev ? ({ ...prev, index: i }) : null);
                        }}
                        className={`w-10 h-10 sm:w-12 sm:h-12 rounded-lg overflow-hidden border-2 transition-all shrink-0 ${
                          lightbox.index === i 
                            ? 'border-white scale-105 opacity-100 shadow-md' 
                            : 'border-transparent opacity-50 hover:opacity-80'
                        }`}
                      >
                        <img 
                          src={formatImageUrl(img)} 
                          alt="thumb" 
                          loading="lazy" 
                          decoding="async"
                          className="w-full h-full object-cover" 
                          onError={globalHandleImageError}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

      </div>
    </section>
  );
}
