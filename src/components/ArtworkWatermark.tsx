import { isWatermarkProxiedUrl } from '../lib/imageResolver';

interface ArtworkWatermarkProps {
  src?: string | null;
  variant?: 'card' | 'detail' | 'lightbox' | 'thumb';
  forceShow?: boolean;
}

/**
 * Lapisan cadangan watermark logo ALFREELNC berukuran besar dengan opacity 20%.
 * Secara default aktif ketika media belum diproses lewat server-side watermark (?wm=1),
 * misalnya file SVG atau fallback tampilan lokal, agar tidak menumpuk ganda saat server
 * sudah menyematkan watermark ke dalam piksel gambar.
 */
export default function ArtworkWatermark({
  src,
  variant = 'detail',
  forceShow = false,
}: ArtworkWatermarkProps) {
  if (!forceShow && isWatermarkProxiedUrl(src)) {
    return null;
  }

  const sizeClass =
    variant === 'thumb'
      ? 'w-[70%] max-w-[110px]'
      : variant === 'card'
      ? 'w-[64%] max-w-[260px]'
      : variant === 'lightbox'
      ? 'w-[60%] max-w-[520px]'
      : 'w-[62%] max-w-[420px]';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 z-[15] flex items-center justify-center overflow-hidden"
    >
      <img
        src="/assets/aistudio/logo_text_putih_60d2d29e.png"
        alt=""
        draggable={false}
        loading="eager"
        decoding="async"
        className={`${sizeClass} h-auto object-contain opacity-20 drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]`}
      />
    </div>
  );
}
