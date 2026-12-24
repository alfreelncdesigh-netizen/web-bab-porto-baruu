import { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ZoomIn, ZoomOut, RotateCcw, Upload, Check, Move } from 'lucide-react';

export const HERO_BANNER_TARGET_WIDTH = 957;
export const HERO_BANNER_TARGET_HEIGHT = 500;
export const HERO_BANNER_RATIO = HERO_BANNER_TARGET_WIDTH / HERO_BANNER_TARGET_HEIGHT;
export const HERO_BANNER_EXPORT_WIDTH = 1914; // 2x retina (957 * 2)
export const HERO_BANNER_EXPORT_HEIGHT = 1000; // 2x retina (500 * 2)
export const HERO_BANNER_EXPORT_QUALITY = 0.82;

interface HeroBannerCropModalProps {
  isOpen: boolean;
  imageUrl: string;
  originalFileName: string;
  onCancel: () => void;
  onReplaceImage: () => void;
  onApply: (croppedFile: File, width: number, height: number) => void;
}

interface Offset {
  x: number;
  y: number;
}

export default function HeroBannerCropModal({
  isOpen,
  imageUrl,
  originalFileName,
  onCancel,
  onReplaceImage,
  onApply,
}: HeroBannerCropModalProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [cropError, setCropError] = useState<string | null>(null);

  // Hitung ukuran dasar agar gambar selalu menutup penuh bingkai 957:500 (cover)
  const getBaseDisplaySize = useCallback(
    (natW: number, natH: number, frmW: number, frmH: number) => {
      if (!natW || !natH || !frmW || !frmH) {
        return { w: frmW, h: frmH };
      }
      const imgAspect = natW / natH;
      const frameAspect = frmW / frmH;
      if (imgAspect > frameAspect) {
        // Gambar lebih lebar dari bingkai: sesuaikan tinggi
        return { w: frmH * imgAspect, h: frmH };
      }
      // Gambar lebih tinggi dari bingkai: sesuaikan lebar
      return { w: frmW, h: frmW / imgAspect };
    },
    []
  );

  // Batasi geseran agar tidak ada area kosong di tepi bingkai
  const clampOffset = useCallback(
    (next: Offset, currentZoom: number, natW: number, natH: number, frmW: number, frmH: number): Offset => {
      const base = getBaseDisplaySize(natW, natH, frmW, frmH);
      const dispW = base.w * currentZoom;
      const dispH = base.h * currentZoom;
      const maxX = Math.max(0, (dispW - frmW) / 2);
      const maxY = Math.max(0, (dispH - frmH) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, next.x)),
        y: Math.min(maxY, Math.max(-maxY, next.y)),
      };
    },
    [getBaseDisplaySize]
  );

  // Reset saat gambar berubah / modal dibuka
  useEffect(() => {
    if (!isOpen) return;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setCropError(null);
    setIsExporting(false);
  }, [isOpen, imageUrl]);

  // Ukur bingkai secara responsif
  useEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      const el = frameRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ w: rect.width, h: rect.height });
        setOffset((prev) =>
          clampOffset(prev, zoom, naturalSize.w, naturalSize.h, rect.width, rect.height)
        );
      }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && frameRef.current) ro.observe(frameRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [isOpen, zoom, naturalSize.w, naturalSize.h, clampOffset]);

  // Tutup dengan Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isExporting, onCancel]);

  const handleZoomChange = (nextZoomRaw: number) => {
    const nextZoom = Math.min(3, Math.max(1, Number(nextZoomRaw.toFixed(2))));
    setZoom(nextZoom);
    setOffset((prev) =>
      clampOffset(prev, nextZoom, naturalSize.w, naturalSize.h, frameSize.w, frameSize.h)
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!naturalSize.w || !frameSize.w) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setOffset(
      clampOffset(
        { x: drag.originX + dx, y: drag.originY + dy },
        zoom,
        naturalSize.w,
        naturalSize.h,
        frameSize.w,
        frameSize.h
      )
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      dragStateRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    handleZoomChange(zoom + delta);
  };

  const handleApplyCrop = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || !naturalSize.w || !naturalSize.h || !frameSize.w || !frameSize.h) {
      setCropError('Gambar belum siap dipotong. Tunggu sebentar lalu coba lagi.');
      return;
    }

    setIsExporting(true);
    setCropError(null);

    try {
      const base = getBaseDisplaySize(naturalSize.w, naturalSize.h, frameSize.w, frameSize.h);
      const dispW = base.w * zoom;
      const dispH = base.h * zoom;

      // Posisi kiri-atas gambar relatif terhadap bingkai (0,0)
      const imgLeft = (frameSize.w - dispW) / 2 + offset.x;
      const imgTop = (frameSize.h - dispH) / 2 + offset.y;

      // Konversi area bingkai ke koordinat piksel asli gambar
      const scaleToNaturalX = naturalSize.w / dispW;
      const scaleToNaturalY = naturalSize.h / dispH;
      const srcX = Math.max(0, -imgLeft * scaleToNaturalX);
      const srcY = Math.max(0, -imgTop * scaleToNaturalY);
      const srcW = Math.min(naturalSize.w - srcX, frameSize.w * scaleToNaturalX);
      const srcH = Math.min(naturalSize.h - srcY, frameSize.h * scaleToNaturalY);

      // Ekspor tajam 1914×1000 jika resolusi sumber cukup, selain itu 957×500
      const useHighRes = srcW >= 1200 || naturalSize.w >= 1400;
      const outW = useHighRes ? HERO_BANNER_EXPORT_WIDTH : HERO_BANNER_TARGET_WIDTH;
      const outH = useHighRes ? HERO_BANNER_EXPORT_HEIGHT : HERO_BANNER_TARGET_HEIGHT;

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas browser tidak tersedia untuk memotong gambar.');
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgEl, srcX, srcY, srcW, srcH, 0, 0, outW, outH);

      const baseName =
        originalFileName
          .replace(/\.[^/.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'hero-banner';

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (webpBlob) => {
            if (webpBlob && webpBlob.size > 0 && webpBlob.type === 'image/webp') {
              resolve(webpBlob);
              return;
            }
            canvas.toBlob(
              (jpegBlob) => {
                if (jpegBlob && jpegBlob.size > 0) {
                  resolve(jpegBlob);
                } else {
                  reject(new Error('Gagal mengekspor hasil potongan gambar.'));
                }
              },
              'image/jpeg',
              HERO_BANNER_EXPORT_QUALITY
            );
          },
          'image/webp',
          HERO_BANNER_EXPORT_QUALITY
        );
      });

      const outExt = blob.type === 'image/jpeg' ? '.jpg' : '.webp';
      const croppedFile = new File([blob], `${baseName}-957x500${outExt}`, {
        type: blob.type || 'image/webp',
        lastModified: Date.now(),
      });

      onApply(croppedFile, outW, outH);
    } catch (err: any) {
      setCropError(err?.message || 'Terjadi kesalahan saat memotong gambar.');
    } finally {
      setIsExporting(false);
    }
  };

  if (!isOpen) return null;

  const baseDisplay = getBaseDisplaySize(
    naturalSize.w,
    naturalSize.h,
    frameSize.w,
    frameSize.h
  );
  const displayW = baseDisplay.w * zoom;
  const displayH = baseDisplay.h * zoom;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        onClick={() => {
          if (!isExporting) onCancel();
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-3xl bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl overflow-hidden text-left"
        >
          {/* Header Modal */}
          <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-zinc-950 dark:text-white tracking-tight">
                Sesuaikan Potongan Banner (957×500)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1.5">
                <Move size={12} className="shrink-0" />
                <span>Geser dan perbesar gambar hingga pas di dalam bingkai rasio 957:500.</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onCancel}
              disabled={isExporting}
              aria-label="Tutup editor crop"
              className="p-2 rounded-xl text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
            >
              <X size={18} />
            </button>
          </div>

          {/* Area Frame Crop 957:500 */}
          <div className="p-5 space-y-4">
            <div
              ref={frameRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              className="relative w-full aspect-[957/500] rounded-2xl overflow-hidden bg-zinc-950 border-2 border-zinc-900 dark:border-white/30 cursor-grab active:cursor-grabbing select-none touch-none"
            >
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Gambar yang akan dipotong"
                draggable={false}
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setNaturalSize({
                    w: target.naturalWidth || target.width,
                    h: target.naturalHeight || target.height,
                  });
                }}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: displayW > 0 ? `${displayW}px` : '100%',
                  height: displayH > 0 ? `${displayH}px` : '100%',
                  transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                  pointerEvents: 'none',
                  userSelect: 'none',
                }}
              />

              {/* Simulasi lembut area gradasi bawah agar admin mudah memposisikan objek utama */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(to bottom, rgba(0,0,0,0.18) 0%, transparent 50%, rgba(0,0,0,0.35) 100%)',
                }}
              />

              {/* Garis Bantu Rule-of-Thirds */}
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-35">
                <div className="border-r border-b border-white/60" />
                <div className="border-r border-b border-white/60" />
                <div className="border-b border-white/60" />
                <div className="border-r border-b border-white/60" />
                <div className="border-r border-b border-white/60" />
                <div className="border-b border-white/60" />
                <div className="border-r border-white/60" />
                <div className="border-r border-white/60" />
                <div />
              </div>

              <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-black/60 text-white backdrop-blur-md pointer-events-none">
                Bingkai Tetap 957:500
              </span>
              <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full text-[10px] font-medium bg-black/60 text-white/90 backdrop-blur-md pointer-events-none">
                Area bawah memudar ke latar halaman
              </span>
            </div>

            {/* Kontrol Zoom */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleZoomChange(zoom - 0.15)}
                aria-label="Perkecil"
                className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ZoomOut size={16} />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={zoom}
                onChange={(e) => handleZoomChange(Number(e.target.value))}
                aria-label="Zoom gambar banner"
                className="flex-1 accent-zinc-900 dark:accent-white cursor-pointer"
              />
              <button
                type="button"
                onClick={() => handleZoomChange(zoom + 0.15)}
                aria-label="Perbesar"
                className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ZoomIn size={16} />
              </button>
              <span className="w-12 text-right text-xs font-mono text-zinc-600 dark:text-zinc-300 shrink-0">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
                title="Reset posisi & zoom"
                className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw size={15} />
              </button>
            </div>

            {cropError && (
              <p className="text-xs text-red-600 dark:text-red-400 font-medium">{cropError}</p>
            )}

            {/* Tombol Aksi */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={onReplaceImage}
                disabled={isExporting}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Upload size={14} />
                <span>Ganti Gambar</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isExporting}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleApplyCrop}
                  disabled={isExporting || !naturalSize.w}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold hover:opacity-85 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>{isExporting ? 'Memotong...' : 'Terapkan'}</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
