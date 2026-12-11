import { useEffect, useState } from 'react';
import { isAdminModeActive } from '../lib/contentProtection';
import { getProtectionState, subscribeProtectionState } from '../lib/protection';

interface ArtworkWatermarkProps {
  src?: string | null;
  variant?: 'card' | 'detail' | 'lightbox' | 'thumb';
}

/**
 * Lapisan perlindungan watermark terpisah dari file gambar utama.
 * - Pada tampilan normal di layar, selalu mengembalikan null sehingga gambar karya tampil 100% bersih
 *   tanpa watermark, logo, teks, atau overlay tersembunyi apa pun.
 * - Hanya aktif apabila detektor browser yang didukung (misalnya Print / Save-as-PDF via beforeprint,
 *   atau event keyboard PrintScreen bila diteruskan OS) benar-benar mendeteksi upaya capture.
 */
export default function ArtworkWatermark({
  variant = 'detail',
}: ArtworkWatermarkProps) {
  const [protectionState, setProtectionState] = useState(() => getProtectionState());

  useEffect(() => {
    setProtectionState(getProtectionState());
    return subscribeProtectionState(setProtectionState);
  }, []);

  if (isAdminModeActive() || !protectionState.active) {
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
      className="pointer-events-none select-none absolute inset-0 z-[18] flex items-center justify-center overflow-hidden bg-black/25 backdrop-blur-[1px] transition-none"
    >
      {variant !== 'thumb' && (
        <div className="absolute -inset-12 flex flex-wrap items-center justify-center gap-6 sm:gap-10 -rotate-24 opacity-40 pointer-events-none">
          {Array.from({ length: variant === 'card' ? 6 : 12 }).map((_, i) => (
            <img
              key={i}
              src="/assets/aistudio/logo_text_putih_60d2d29e.png"
              alt=""
              draggable={false}
              loading="eager"
              decoding="sync"
              className={`${
                variant === 'card' ? 'w-20 sm:w-28' : 'w-28 sm:w-36 md:w-44'
              } h-auto object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]`}
            />
          ))}
        </div>
      )}

      <img
        src="/assets/aistudio/logo_text_putih_60d2d29e.png"
        alt=""
        draggable={false}
        loading="eager"
        decoding="sync"
        className={`${sizeClass} relative z-10 h-auto object-contain opacity-70 drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)] transition-none`}
      />
    </div>
  );
}

/**
 * Lapisan perlindungan global yang sepenuhnya terpisah dari DOM normal.
 * Hanya muncul ketika mekanisme deteksi browser yang didukung benar-benar aktif
 * (misalnya dialog Print / Save-as-PDF atau event tombol PrintScreen yang diteruskan browser).
 */
export function GlobalScreenshotWatermark() {
  const [protectionState, setProtectionState] = useState(() => getProtectionState());

  useEffect(() => {
    setProtectionState(getProtectionState());
    return subscribeProtectionState(setProtectionState);
  }, []);

  if (isAdminModeActive() || !protectionState.active) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[99990] pointer-events-none select-none overflow-hidden flex items-center justify-center transition-none"
    >
      <div className="absolute -inset-24 flex flex-wrap items-center justify-center gap-12 sm:gap-16 -rotate-24 opacity-25">
        {Array.from({ length: 18 }).map((_, i) => (
          <img
            key={i}
            src="/assets/aistudio/logo_text_putih_60d2d29e.png"
            alt=""
            draggable={false}
            loading="eager"
            decoding="sync"
            className="w-36 sm:w-48 md:w-56 h-auto object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]"
          />
        ))}
      </div>
    </div>
  );
}
