import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Download,
  ExternalLink,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Info,
  Loader2,
  Image as ImageIcon,
  Copy,
  Check,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import html2canvas from 'html2canvas';
import { useTheme } from '../contexts/ThemeContext';
import {
  buildOrderSummaryFilename,
  buildOrderWhatsAppMessage,
  buildOrderWhatsAppUrl,
} from '../lib/orderWhatsApp';
import { resolveImageUrl } from '../lib/imageResolver';

export interface OrderSummaryBreakdownItem {
  label: string;
  price: number;
}

export interface OrderWhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProceedWhatsApp: () => void;
  adminPhone: string;
  nama: string;
  whatsapp: string;
  email: string;
  sosmed: string;
  layanan: string;
  jumlah: string;
  deadlineFormatted: string;
  estimasiWaktu: string;
  format: string;
  gaya: string;
  budget: string;
  materi: string;
  materiPendukung: string;
  referensiUrl: string;
  catatan: string;
  breakdown: OrderSummaryBreakdownItem[];
  totalEstimasi: number;
  formatIDR: (val: number) => string;
  orderCode: string;
  syncNotice?: string | null;
}

const REFERENCE_PLACEHOLDER_SVG =
  'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <rect width="96" height="96" rx="14" fill="#e4e4e7"/>
      <rect x="24" y="28" width="48" height="40" rx="6" fill="none" stroke="#71717a" stroke-width="3"/>
      <circle cx="38" cy="42" r="5" fill="#71717a"/>
      <path d="M28 62l13-13 9 9 8-8 10 12" fill="none" stroke="#71717a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  );

const WHATSAPP_STEPS = [
  'Tekan Simpan Gambar. Atau ambil tangkapan layar kartu ringkasan.',
  'Tekan Lanjutkan ke WhatsApp. Pesan teks sudah terisi otomatis, lalu tekan kirim.',
  'Di chat WhatsApp, tekan ikon klip/lampiran, pilih Galeri, dan pilih gambar ringkasan pesanan yang tadi disimpan.',
  'Kirim gambar tersebut.',
];

export default function OrderWhatsAppModal({
  isOpen,
  onClose,
  onProceedWhatsApp,
  adminPhone,
  nama,
  whatsapp,
  email,
  sosmed,
  layanan,
  jumlah,
  deadlineFormatted,
  estimasiWaktu,
  format,
  gaya,
  budget,
  materi,
  materiPendukung,
  referensiUrl,
  catatan,
  breakdown,
  totalEstimasi,
  formatIDR,
  orderCode,
  syncNotice,
}: OrderWhatsAppModalProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const cardRef = useRef<HTMLDivElement | null>(null);

  const [isSavingImage, setIsSavingImage] = useState(false);
  const [savedFilename, setSavedFilename] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [refImgFailed, setRefImgFailed] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  // Full-screen zoomable "Selesai" popup state
  const [showFinishPopup, setShowFinishPopup] = useState(false);
  const [isPreparingFinish, setIsPreparingFinish] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const pinchRef = useRef<{ dist: number; startScale: number } | null>(null);
  const panRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const resetFinishZoom = () => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (isOpen) {
      setSavedFilename(null);
      setExportError(null);
      setPreviewDataUrl(null);
      setRefImgFailed(false);
      setCodeCopied(false);
      setShowFinishPopup(false);
      setIsPreparingFinish(false);
      resetFinishZoom();
    }
  }, [isOpen, referensiUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showFinishPopup) {
          setShowFinishPopup(false);
          resetFinishZoom();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose, showFinishPopup]);

  const resolvedRefUrl = referensiUrl ? resolveImageUrl(referensiUrl) : '';
  const isInlineRefUrl =
    resolvedRefUrl.startsWith('data:') || resolvedRefUrl.startsWith('blob:');
  const openableRefLink = /^https?:\/\//i.test(referensiUrl.trim())
    ? referensiUrl.trim()
    : /^https?:\/\//i.test(resolvedRefUrl)
    ? resolvedRefUrl
    : '';

  const cleanOrderCode = (orderCode || '').replace(/\D/g, '').slice(0, 6);

  const message = buildOrderWhatsAppMessage({
    orderCode: cleanOrderCode,
    namaPemesan: nama,
    namaBrand: sosmed,
    nomorHp: whatsapp,
    email,
    linkGoogleDrive: materiPendukung,
    linkGambarReferensi: openableRefLink,
    hasUploadedReferenceImage: Boolean(referensiUrl.trim()),
  });

  const handleCopyOrderCode = async () => {
    if (!cleanOrderCode) return;
    try {
      await navigator.clipboard.writeText(cleanOrderCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = cleanOrderCode;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCodeCopied(true);
        setTimeout(() => setCodeCopied(false), 2000);
      } catch {
        // Ignore copy failure
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const waUrl = buildOrderWhatsAppUrl(adminPhone, message);
  const detailMeta = [
    format.trim() && `Format: ${format.trim()}`,
    gaya.trim() && `Gaya: ${gaya.trim()}`,
    budget.trim() && `Budget: ${budget.trim()}`,
  ]
    .filter(Boolean)
    .join(' · ');

  const dataUrlToBlob = (dataUrl: string): Blob | null => {
    try {
      const parts = dataUrl.split(',');
      if (parts.length < 2) return null;
      const mimeMatch = parts[0].match(/data:([^;]+)/i);
      const mime = mimeMatch ? mimeMatch[1] : 'image/png';
      const binary = atob(parts[1]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    } catch {
      return null;
    }
  };

  const triggerDownload = (dataUrl: string, filename: string) => {
    const blob = dataUrlToBlob(dataUrl);
    if (blob) {
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = filename;
      link.href = blobUrl;
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
      return;
    }
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const inlineExternalImagesForExport = async (root: HTMLElement): Promise<Array<() => void>> => {
    const restores: Array<() => void> = [];
    const imgs = Array.from(root.querySelectorAll('img'));
    await Promise.all(
      imgs.map(async (img) => {
        const currentSrc = img.getAttribute('src') || '';
        if (!currentSrc || currentSrc.startsWith('data:')) return;
        const origSrc = currentSrc;
        const origCrossOrigin = img.getAttribute('crossorigin');
        const restore = () => {
          img.setAttribute('src', origSrc);
          if (origCrossOrigin !== null) img.setAttribute('crossorigin', origCrossOrigin);
          else img.removeAttribute('crossorigin');
        };
        try {
          const resp = await fetch(currentSrc, { mode: 'cors', credentials: 'omit' });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const blob = await resp.blob();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('FileReader gagal'));
            reader.readAsDataURL(blob);
          });
          if (dataUrl.startsWith('data:')) {
            img.removeAttribute('crossorigin');
            img.setAttribute('src', dataUrl);
            restores.push(restore);
            return;
          }
        } catch {
          // Fallback ke placeholder aman agar canvas tidak tainted / gagal CORS
        }
        img.removeAttribute('crossorigin');
        img.setAttribute('src', REFERENCE_PLACEHOLDER_SVG);
        restores.push(restore);
      })
    );
    return restores;
  };

  const renderSummaryPngDataUrl = async (): Promise<string> => {
    const node = cardRef.current;
    if (!node) throw new Error('Kartu ringkasan belum siap.');
    const backgroundColor = isDark ? '#111113' : '#FFFFFF';
    let restores: Array<() => void> = [];
    try {
      restores = await inlineExternalImagesForExport(node);
      let dataUrl = '';
      try {
        dataUrl = await toPng(node, {
          pixelRatio: 2,
          cacheBust: false,
          backgroundColor,
          skipAutoScale: true,
          style: { margin: '0' },
        });
      } catch (primaryErr) {
        console.warn('[OrderWhatsAppModal] toPng retry with skipFonts:', primaryErr);
        try {
          dataUrl = await toPng(node, {
            pixelRatio: 2,
            cacheBust: false,
            skipFonts: true,
            backgroundColor,
            skipAutoScale: true,
            style: { margin: '0' },
          });
        } catch (secondErr) {
          console.warn('[OrderWhatsAppModal] toPng fallback to html2canvas:', secondErr);
          const canvas = await html2canvas(node, {
            scale: 2,
            useCORS: true,
            allowTaint: false,
            backgroundColor,
            logging: false,
          });
          dataUrl = canvas.toDataURL('image/png');
        }
      }
      if (!dataUrl || !dataUrl.startsWith('data:image/png')) {
        throw new Error('Hasil gambar PNG tidak valid.');
      }
      return dataUrl;
    } finally {
      restores.forEach((fn) => fn());
    }
  };

  const handleSaveImage = async () => {
    if (!cardRef.current || isSavingImage) return;
    setIsSavingImage(true);
    setExportError(null);
    const filename = buildOrderSummaryFilename(nama, cleanOrderCode);
    try {
      const dataUrl = previewDataUrl || (await renderSummaryPngDataUrl());
      setPreviewDataUrl(dataUrl);
      triggerDownload(dataUrl, filename);
      setSavedFilename(filename);
    } catch (err) {
      console.error('[OrderWhatsAppModal] Gagal membuat gambar ringkasan:', err);
      setExportError(
        'Gambar ringkasan gagal dibuat otomatis di perangkat ini. Silakan ambil tangkapan layar (screenshot) kartu di atas, lalu Anda tetap dapat langsung menekan Lanjutkan ke WhatsApp.'
      );
    } finally {
      setIsSavingImage(false);
    }
  };

  const handleOpenFinishPopup = async () => {
    if (isPreparingFinish) return;
    resetFinishZoom();
    setShowFinishPopup(true);
    if (previewDataUrl) return;
    setIsPreparingFinish(true);
    try {
      const dataUrl = await renderSummaryPngDataUrl();
      setPreviewDataUrl(dataUrl);
    } catch (err) {
      console.warn('[OrderWhatsAppModal] Preview finish popup fallback:', err);
    } finally {
      setIsPreparingFinish(false);
    }
  };

  const handleFinishZoomBy = (delta: number) => {
    setZoomScale((prev) => {
      const next = Math.max(1, Math.min(4, Number((prev + delta).toFixed(2))));
      if (next <= 1.02) setPanOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleFinishTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchRef.current = {
        dist: getTouchDist(e.touches[0], e.touches[1]),
        startScale: zoomScale,
      };
      panRef.current = null;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const now = Date.now();
      if (lastTapRef.current && now - lastTapRef.current.time < 280) {
        const d = Math.hypot(t.clientX - lastTapRef.current.x, t.clientY - lastTapRef.current.y);
        if (d < 40) {
          lastTapRef.current = null;
          if (zoomScale > 1.05) {
            resetFinishZoom();
          } else {
            setZoomScale(2.2);
          }
          return;
        }
      }
      lastTapRef.current = { time: now, x: t.clientX, y: t.clientY };
      if (zoomScale > 1.05) {
        panRef.current = {
          x: t.clientX,
          y: t.clientY,
          origX: panOffset.x,
          origY: panOffset.y,
        };
      }
    }
  };

  const handleFinishTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const ratio = getTouchDist(e.touches[0], e.touches[1]) / Math.max(1, pinchRef.current.dist);
      const next = Math.max(1, Math.min(4, pinchRef.current.startScale * ratio));
      setZoomScale(next);
      if (next <= 1.02) setPanOffset({ x: 0, y: 0 });
      return;
    }
    if (e.touches.length === 1 && panRef.current && zoomScale > 1.05) {
      const t = e.touches[0];
      const maxPan = 420 * (zoomScale - 1);
      setPanOffset({
        x: Math.max(-maxPan, Math.min(maxPan, panRef.current.origX + (t.clientX - panRef.current.x))),
        y: Math.max(-maxPan, Math.min(maxPan, panRef.current.origY + (t.clientY - panRef.current.y))),
      });
    }
  };

  const handleFinishTouchEnd = () => {
    pinchRef.current = null;
    panRef.current = null;
  };

  const handleFinishMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoomScale <= 1.05) return;
    panRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: panOffset.x,
      origY: panOffset.y,
    };
  };

  const handleFinishMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!panRef.current || zoomScale <= 1.05) return;
    const maxPan = 420 * (zoomScale - 1);
    setPanOffset({
      x: Math.max(-maxPan, Math.min(maxPan, panRef.current.origX + (e.clientX - panRef.current.x))),
      y: Math.max(-maxPan, Math.min(maxPan, panRef.current.origY + (e.clientY - panRef.current.y))),
    });
  };

  const handleFinishWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    handleFinishZoomBy(delta);
  };

  const handleConfirmEditBack = () => {
    setShowFinishPopup(false);
    resetFinishZoom();
    onClose();
  };

  const surfaceCardBg = isDark ? '#111113' : '#FFFFFF';
  const surfaceBorder = isDark ? '#27272A' : '#E4E4E7';
  const dividerColor = isDark ? '#27272A' : '#E4E4E7';
  const labelColor = isDark ? '#A1A1AA' : '#71717A';
  const headingColor = isDark ? '#FAFAFA' : '#09090B';
  const bodyColor = isDark ? '#D4D4D8' : '#3F3F46';
  const subtleColor = isDark ? '#A1A1AA' : '#52525B';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[180] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="wa-confirm-title"
        >
          <motion.div
            initial={{ y: 36, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 36, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-white dark:bg-[#0D0D10] border-t sm:border border-zinc-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
          >
            {/* Header Modal */}
            <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
              <div>
                <h3
                  id="wa-confirm-title"
                  className="text-base sm:text-lg font-extrabold text-zinc-950 dark:text-white tracking-tight"
                >
                  Siapkan Ringkasan Pesanan
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Simpan kartu di bawah lalu lampirkan di chat WhatsApp.
                </p>
                {cleanOrderCode && (
                  <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Kode
                    </span>
                    <span className="text-xs font-mono font-extrabold tracking-widest text-zinc-950 dark:text-white">
                      #{cleanOrderCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyOrderCode}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      aria-label="Salin kode pemesanan"
                    >
                      {codeCopied ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Disalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pop-up"
                className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Area Scroll: Pemberitahuan + Kartu Ringkasan + Petunjuk */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
              {/* Pemberitahuan Wajib */}
              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <p>
                  Gambar ringkasan pesanan tidak terkirim otomatis. Simpan gambar di bawah ini, lalu kirim sendiri sebagai lampiran di chat WhatsApp.
                </p>
              </div>

              {syncNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/60 text-xs leading-relaxed text-blue-900 dark:text-blue-200"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                  <p>{syncNotice}</p>
                </div>
              )}

              {/* Pratinjau Kartu Ringkasan Pesanan (Target Export PNG — TANPA tombol Ubah) */}
              <div
                ref={cardRef}
                style={{
                  backgroundColor: surfaceCardBg,
                  borderColor: surfaceBorder,
                  color: headingColor,
                }}
                className="rounded-2xl border p-4 sm:p-5 shadow-sm"
              >
                <div
                  style={{ borderBottomColor: dividerColor }}
                  className="pb-3 mb-1 border-b flex items-start justify-between gap-2"
                >
                  <div>
                    <p
                      style={{ color: labelColor }}
                      className="text-[10px] font-mono font-bold uppercase tracking-[0.16em]"
                    >
                      Ringkasan Pesanan
                    </p>
                    <p
                      style={{ color: headingColor }}
                      className="text-sm font-extrabold tracking-tight mt-0.5"
                    >
                      Alfreelnc Design
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {cleanOrderCode && (
                      <div
                        style={{
                          backgroundColor: isDark ? '#FAFAFA' : '#09090B',
                          color: isDark ? '#09090B' : '#FAFAFA',
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-extrabold tracking-[0.12em] leading-none"
                      >
                        KODE #{cleanOrderCode}
                      </div>
                    )}
                    <span
                      style={{
                        color: subtleColor,
                        borderColor: surfaceBorder,
                      }}
                      className="text-[10px] font-mono px-2.5 py-0.5 rounded-full border"
                    >
                      {new Date().toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                </div>

                {/* Data Pemesan */}
                <div
                  style={{ borderBottomColor: dividerColor }}
                  className="py-3.5 border-b space-y-1"
                >
                  <p
                    style={{ color: labelColor }}
                    className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] mb-1.5"
                  >
                    Data Pemesan
                  </p>
                  <p style={{ color: headingColor }} className="text-sm font-semibold">
                    {nama.trim() || '-'}
                  </p>
                  <p style={{ color: subtleColor }} className="text-xs sm:text-sm">
                    {whatsapp.trim() || '-'}
                    {email.trim() ? ` · ${email.trim()}` : ''}
                  </p>
                  {sosmed.trim() && (
                    <p style={{ color: labelColor }} className="text-xs">
                      Brand/Instansi: {sosmed.trim()}
                    </p>
                  )}
                </div>

                {/* Detail Pesanan */}
                <div
                  style={{ borderBottomColor: dividerColor }}
                  className="py-3.5 border-b space-y-1"
                >
                  <p
                    style={{ color: labelColor }}
                    className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] mb-1.5"
                  >
                    Detail Pesanan
                  </p>
                  <p style={{ color: headingColor }} className="text-sm font-semibold">
                    {layanan || '-'}
                    {jumlah.trim() ? ` (${jumlah.trim()} pcs)` : ''}
                  </p>
                  <p style={{ color: subtleColor }} className="text-xs sm:text-sm">
                    Deadline: {deadlineFormatted} · {estimasiWaktu}
                  </p>
                  {detailMeta && (
                    <p style={{ color: labelColor }} className="text-xs">
                      {detailMeta}
                    </p>
                  )}
                </div>

                {/* Catatan & Materi */}
                <div
                  style={{ borderBottomColor: dividerColor }}
                  className="py-3.5 border-b space-y-1.5"
                >
                  <p
                    style={{ color: labelColor }}
                    className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] mb-1.5"
                  >
                    Catatan &amp; Materi
                  </p>
                  {materi.trim() ? (
                    <p
                      style={{ color: bodyColor }}
                      className="text-xs sm:text-sm whitespace-pre-line break-words"
                    >
                      {materi.trim()}
                    </p>
                  ) : (
                    <p style={{ color: labelColor }} className="text-xs">
                      Briefing detail dapat dilanjutkan langsung di WhatsApp.
                    </p>
                  )}
                  {materiPendukung.trim() && (
                    <p style={{ color: subtleColor }} className="text-xs break-all">
                      Drive/Aset: {materiPendukung.trim()}
                    </p>
                  )}
                  {referensiUrl.trim() && (
                    <div className="flex items-center gap-2.5 pt-1">
                      <img
                        src={refImgFailed ? REFERENCE_PLACEHOLDER_SVG : resolvedRefUrl}
                        alt="Referensi"
                        crossOrigin={refImgFailed || isInlineRefUrl ? undefined : 'anonymous'}
                        onError={() => setRefImgFailed(true)}
                        style={{
                          borderColor: '#10b981',
                          backgroundColor: isDark ? '#27272A' : '#E4E4E7',
                        }}
                        className="w-11 h-11 rounded-lg object-cover border shrink-0"
                      />
                      <span
                        style={{ color: isDark ? '#6EE7B7' : '#047857' }}
                        className="text-xs font-medium flex items-center gap-1"
                      >
                        <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {refImgFailed
                            ? 'Gambar referensi terlampir (pratinjau diganti)'
                            : 'Gambar referensi terlampir'}
                        </span>
                      </span>
                    </div>
                  )}
                  {catatan.trim() && (
                    <p style={{ color: labelColor }} className="text-xs pt-0.5 break-words">
                      Catatan: {catatan.trim()}
                    </p>
                  )}
                </div>

                {/* Estimasi Biaya */}
                <div className="pt-3.5 space-y-2">
                  <p
                    style={{ color: labelColor }}
                    className="text-[11px] font-mono font-bold uppercase tracking-[0.14em]"
                  >
                    Estimasi Biaya
                  </p>
                  {breakdown.length > 0 ? (
                    <div className="space-y-1.5">
                      {breakdown.map((item, idx) => (
                        <div
                          key={idx}
                          style={{ color: subtleColor }}
                          className="flex items-center justify-between gap-3 text-xs sm:text-sm"
                        >
                          <span>{item.label}</span>
                          <span
                            style={{ color: headingColor }}
                            className="tabular-nums font-medium shrink-0"
                          >
                            {formatIDR(item.price)}
                          </span>
                        </div>
                      ))}
                      <div
                        style={{ borderTopColor: dividerColor }}
                        className="pt-2.5 border-t flex items-baseline justify-between gap-3"
                      >
                        <span style={{ color: headingColor }} className="text-sm font-bold">
                          Total estimasi
                        </span>
                        <span
                          style={{ color: headingColor }}
                          className="text-lg sm:text-xl font-black tabular-nums"
                        >
                          {formatIDR(totalEstimasi)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p style={{ color: labelColor }} className="text-xs">
                      Harga akhir akan dikonfirmasi kembali setelah briefing ditinjau di WhatsApp.
                    </p>
                  )}
                </div>
              </div>

              {/* Status Simpan Gambar */}
              {savedFilename && (
                <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-200 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    <p className="break-all">
                      Gambar siap sebagai <strong>{savedFilename}</strong>. Jika unduhan tidak muncul otomatis, tekan tahan gambar di bawah lalu simpan atau tekan tombol Unduh Lagi.
                    </p>
                  </div>
                  {previewDataUrl && (
                    <div className="flex items-center gap-3 pt-1">
                      <img
                        src={previewDataUrl}
                        alt="Pratinjau ringkasan pesanan"
                        className="w-16 h-16 rounded-lg object-cover border border-emerald-300/70 dark:border-emerald-700/70 shrink-0 bg-white dark:bg-zinc-900"
                      />
                      <button
                        type="button"
                        onClick={() => triggerDownload(previewDataUrl, savedFilename)}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh Lagi</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {exportError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-2xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  <p>{exportError}</p>
                </div>
              )}

              {/* Petunjuk Bernomor */}
              <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-4">
                <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400 mb-2.5">
                  Petunjuk Pengiriman
                </p>
                <ol className="space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {WHATSAPP_STEPS.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Footer Aksi */}
            <div className="px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0D0D10] space-y-2.5 shrink-0">
              {!savedFilename && !exportError && (
                <p className="text-[11px] text-center text-amber-700 dark:text-amber-300">
                  Pengingat: Anda belum menyimpan gambar ringkasan. Anda tetap bisa lanjut, namun disarankan menekan <strong>Simpan Gambar</strong> dulu.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleSaveImage}
                  disabled={isSavingImage}
                  className="min-h-[48px] px-4 rounded-2xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {isSavingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span>{isSavingImage ? 'Membuat Gambar...' : 'Simpan Gambar'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleOpenFinishPopup()}
                  className="min-h-[48px] px-4 rounded-2xl bg-[#25D366] hover:bg-[#20bd5a] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-[#25D366]/20 transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>Lanjutkan ke WhatsApp</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] px-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Kembali / Ubah</span>
              </button>
            </div>
          </motion.div>

          {/* Full-Screen Zoomable "Selesai" Popup before entering WhatsApp */}
          <AnimatePresence>
            {showFinishPopup && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[220] bg-zinc-950/96 backdrop-blur-md flex flex-col"
                role="dialog"
                aria-modal="true"
                aria-label="Selesai"
              >
                {/* Minimal Top Bar */}
                <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 border-b border-white/10 text-white">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-5 h-5 text-[#25D366] shrink-0" />
                    <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
                      Selesai
                    </h2>
                  </div>

                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleFinishZoomBy(-0.4)}
                      disabled={zoomScale <= 1.01}
                      aria-label="Perkecil"
                      className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <span className="min-w-[46px] text-center text-[11px] font-mono tabular-nums text-zinc-200 select-none">
                      {Math.round(zoomScale * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => handleFinishZoomBy(0.4)}
                      disabled={zoomScale >= 4}
                      aria-label="Perbesar"
                      className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    {zoomScale > 1.02 && (
                      <button
                        type="button"
                        onClick={resetFinishZoom}
                        aria-label="Reset zoom"
                        className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSaveImage()}
                      disabled={isSavingImage}
                      aria-label="Simpan gambar"
                      title="Unduh gambar"
                      className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {isSavingImage ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Full-Screen Smooth Zoom & Pan Image Viewport */}
                <div
                  onWheel={handleFinishWheel}
                  onTouchStart={handleFinishTouchStart}
                  onTouchMove={handleFinishTouchMove}
                  onTouchEnd={handleFinishTouchEnd}
                  onTouchCancel={handleFinishTouchEnd}
                  onMouseDown={handleFinishMouseDown}
                  onMouseMove={handleFinishMouseMove}
                  onMouseUp={handleFinishTouchEnd}
                  onMouseLeave={handleFinishTouchEnd}
                  onDoubleClick={() => (zoomScale > 1.05 ? resetFinishZoom() : setZoomScale(2.2))}
                  className={`flex-1 min-h-0 overflow-hidden flex items-center justify-center p-3 sm:p-6 select-none touch-none ${
                    zoomScale > 1.05 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                  }`}
                >
                  {isPreparingFinish && !previewDataUrl ? (
                    <div className="flex flex-col items-center gap-3 text-white/80">
                      <Loader2 className="w-8 h-8 animate-spin text-[#25D366]" />
                      <p className="text-xs sm:text-sm font-medium">
                        Menyiapkan gambar informasi pemesanan...
                      </p>
                    </div>
                  ) : previewDataUrl ? (
                    <img
                      src={previewDataUrl}
                      alt="Ringkasan Informasi Pemesanan"
                      draggable={false}
                      style={{
                        transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
                        transition: pinchRef.current || panRef.current ? 'none' : 'transform 180ms ease-out',
                      }}
                      className="max-h-full max-w-full w-auto h-auto object-contain rounded-2xl shadow-2xl"
                    />
                  ) : (
                    <div
                      style={{
                        transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
                        transition: pinchRef.current || panRef.current ? 'none' : 'transform 180ms ease-out',
                      }}
                      className="max-h-full max-w-lg w-full overflow-y-auto rounded-2xl bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 p-5 text-zinc-900 dark:text-zinc-100 shadow-2xl"
                    >
                      <p className="text-xs font-mono uppercase tracking-widest text-zinc-500">
                        Kode Pesanan #{cleanOrderCode}
                      </p>
                      <p className="text-lg font-bold mt-1">{nama || '-'}</p>
                      <p className="text-sm text-zinc-500 mt-0.5">{layanan} · {deadlineFormatted}</p>
                      <p className="text-base font-bold text-[#25D366] mt-3">
                        {formatIDR(totalEstimasi)}
                      </p>
                      <p className="text-xs text-zinc-500 mt-3">
                        Cubitan dua jari atau klik ganda untuk memperbesar / memperkecil.
                      </p>
                    </div>
                  )}
                </div>

                {/* Bottom Action Buttons: Edit Kembali & Selesai */}
                <div className="shrink-0 px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-zinc-950/95">
                  <div className="max-w-xl mx-auto grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={handleConfirmEditBack}
                      className="min-h-[48px] px-4 rounded-2xl border border-white/20 bg-white/5 hover:bg-white/15 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4 shrink-0" />
                      <span>Edit Kembali</span>
                    </button>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setShowFinishPopup(false);
                        resetFinishZoom();
                        onProceedWhatsApp();
                      }}
                      className="min-h-[48px] px-4 rounded-2xl bg-[#25D366] hover:bg-[#20bd5a] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-[#25D366]/25 transition-colors cursor-pointer"
                    >
                      <Check className="w-4 h-4 shrink-0" />
                      <span>Selesai</span>
                    </a>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
