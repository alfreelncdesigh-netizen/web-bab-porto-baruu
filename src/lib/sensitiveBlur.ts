import type { SensitiveRegion } from './aiAssistantClient';
import { resolveImageUrl, unwrapOriginalMediaUrl } from './imageResolver';

function dataUrlToFile(dataUrl: string, fileName: string): File {
  const parts = dataUrl.split(';base64,');
  const mimeType = parts[0]?.split(':')[1] || 'image/webp';
  const raw = window.atob(parts[1] || '');
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return new File([blob], fileName, { type: mimeType, lastModified: Date.now() });
}

export async function loadFileFromExistingImageUrl(rawUrl: string): Promise<File> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('URL gambar kosong.');
  }

  const cleanFileName =
    unwrapOriginalMediaUrl(trimmed).split('/').pop()?.split('?')[0] ||
    `karya_${Date.now()}.webp`;

  if (trimmed.startsWith('data:image/')) {
    return dataUrlToFile(trimmed, cleanFileName);
  }

  const candidateUrls = Array.from(
    new Set(
      [
        resolveImageUrl(trimmed),
        unwrapOriginalMediaUrl(trimmed),
        trimmed,
      ].filter((u) => Boolean(u) && !u.startsWith('data:image/svg+xml'))
    )
  );

  // 1. Coba fetch langsung (same-origin /uploads, /api/media-cache, atau CORS-enabled Vercel Blob)
  for (const url of candidateUrls) {
    try {
      const fetchTarget =
        url.startsWith('/') && typeof window !== 'undefined'
          ? `${window.location.origin}${url}`
          : url;
      const resp = await fetch(fetchTarget, { mode: 'cors', credentials: 'omit' });
      if (!resp.ok) continue;
      const blob = await resp.blob();
      if (!blob || blob.size === 0) continue;
      const mime = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/webp';
      return new File([blob], cleanFileName, { type: mime, lastModified: Date.now() });
    } catch {
      // Lanjut ke kandidat berikutnya / proxy server
    }
  }

  // 2. Fallback aman via proxy server admin untuk URL eksternal tanpa header CORS
  const remoteCandidate = candidateUrls.find((u) => /^https?:\/\//i.test(u));
  if (remoteCandidate) {
    const proxyRes = await fetch('/api/ai-assistant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': 'alfreelnc_admin_auth_verified',
      },
      body: JSON.stringify({
        action: 'fetch-image',
        imageUrl: remoteCandidate,
      }),
    });
    const payload = await proxyRes.json().catch(() => null);
    if (proxyRes.ok && payload?.ok && payload?.dataUrl) {
      return dataUrlToFile(payload.dataUrl, payload.fileName || cleanFileName);
    }
    throw new Error(payload?.error || 'Gagal memuat gambar dari URL untuk dianalisis.');
  }

  throw new Error('Gagal memuat file gambar yang sudah ada untuk dianalisis AI.');
}

function loadImageFromFile(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Gagal membaca gambar "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

export async function prepareImageForAiAnalysis(
  file: File,
  maxDimension = 1280
): Promise<{ dataUrl: string; mimeType: string; width: number; height: number }> {
  const { img, objectUrl } = await loadImageFromFile(file);
  try {
    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDimension / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung Canvas 2D untuk menganalisis gambar.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const mimeType = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, 0.86);

    return {
      dataUrl,
      mimeType,
      width: natW,
      height: natH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function createPreviewDataUrl(file: File, maxDimension = 480): Promise<string> {
  const { dataUrl } = await prepareImageForAiAnalysis(file, maxDimension);
  return dataUrl;
}

/**
 * Menerapkan blur multi-pass (downscale-upscale smooth + pikselasi acak halus)
 * pada koordinat ternormalisasi [ymin, xmin, ymax, xmax] (0..1000).
 * Tidak bergantung pada `ctx.filter` sehingga bekerja konsisten di semua browser termasuk iOS Safari.
 */
export async function blurSensitiveRegionsOnFile(
  file: File,
  regions: SensitiveRegion[]
): Promise<{
  file: File;
  appliedCount: number;
  previewDataUrl: string;
}> {
  if (!Array.isArray(regions) || regions.length === 0) {
    const previewDataUrl = await createPreviewDataUrl(file, 480);
    return {
      file,
      appliedCount: 0,
      previewDataUrl,
    };
  }

  const { img, objectUrl } = await loadImageFromFile(file);
  try {
    const W = img.naturalWidth || img.width || 1;
    const H = img.naturalHeight || img.height || 1;

    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = W;
    mainCanvas.height = H;
    const ctx = mainCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung Canvas 2D untuk mem-blur data sensitif.');
    }

    ctx.drawImage(img, 0, 0, W, H);

    let appliedCount = 0;

    for (const region of regions) {
      if (!region?.box_2d || region.box_2d.length < 4) continue;
      const [ymin, xmin, ymax, xmax] = region.box_2d;

      const rawX = (xmin / 1000) * W;
      const rawY = (ymin / 1000) * H;
      const rawW = ((xmax - xmin) / 1000) * W;
      const rawH = ((ymax - ymin) / 1000) * H;

      if (rawW <= 2 || rawH <= 2) continue;

      // Padding aman agar tepi angka NIK / KK / alamat tertutup sempurna
      const padX = Math.max(4, rawW * 0.06);
      const padY = Math.max(4, rawH * 0.14);

      const x = Math.max(0, Math.floor(rawX - padX));
      const y = Math.max(0, Math.floor(rawY - padY));
      const x2 = Math.min(W, Math.ceil(rawX + rawW + padX));
      const y2 = Math.min(H, Math.ceil(rawY + rawH + padY));
      const boxW = Math.max(4, x2 - x);
      const boxH = Math.max(4, y2 - y);

      // 1. Ambil potongan area asli
      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = boxW;
      srcCanvas.height = boxH;
      const srcCtx = srcCanvas.getContext('2d');
      if (!srcCtx) continue;
      srcCtx.drawImage(mainCanvas, x, y, boxW, boxH, 0, 0, boxW, boxH);

      // 2. Pass-1 downscale agresif untuk menghilangkan bentuk huruf/angka secara permanen
      const tinyW = Math.max(2, Math.min(14, Math.round(boxW / 18)));
      const tinyH = Math.max(2, Math.min(10, Math.round(boxH / 16)));
      const tinyCanvas = document.createElement('canvas');
      tinyCanvas.width = tinyW;
      tinyCanvas.height = tinyH;
      const tinyCtx = tinyCanvas.getContext('2d');
      if (!tinyCtx) continue;
      tinyCtx.imageSmoothingEnabled = true;
      tinyCtx.imageSmoothingQuality = 'high';
      tinyCtx.drawImage(srcCanvas, 0, 0, boxW, boxH, 0, 0, tinyW, tinyH);

      // 3. Pass-2 upscale halus + lapisan blur lembut
      const blurredCanvas = document.createElement('canvas');
      blurredCanvas.width = boxW;
      blurredCanvas.height = boxH;
      const blurredCtx = blurredCanvas.getContext('2d');
      if (!blurredCtx) continue;
      blurredCtx.imageSmoothingEnabled = true;
      blurredCtx.imageSmoothingQuality = 'high';
      blurredCtx.drawImage(tinyCanvas, 0, 0, tinyW, tinyH, 0, 0, boxW, boxH);

      // Tambahan frosted blur lembut jika browser mendukung ctx.filter (aman jika tidak didukung)
      try {
        if ('filter' in blurredCtx) {
          const blurRadius = Math.max(8, Math.round(Math.min(boxW, boxH) * 0.25));
          const tempPass = document.createElement('canvas');
          tempPass.width = boxW;
          tempPass.height = boxH;
          const tempCtx = tempPass.getContext('2d');
          if (tempCtx) {
            tempCtx.filter = `blur(${blurRadius}px)`;
            tempCtx.drawImage(blurredCanvas, 0, 0);
            blurredCtx.drawImage(tempPass, 0, 0);
          }
        }
      } catch {
        // Fallback aman: pass downscale-upscale sudah mengaburkan teks secara permanen
      }

      // Lapisan tipis frosted netral agar batas privasi bersih namun tetap menyatu
      blurredCtx.fillStyle = 'rgba(24, 24, 27, 0.14)';
      blurredCtx.fillRect(0, 0, boxW, boxH);

      // 4. Tempel hasil blur dengan sudut membulat rapi ke kanvas utama
      const radius = Math.max(3, Math.min(12, Math.round(Math.min(boxW, boxH) * 0.2)));
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + boxW - radius, y);
      ctx.quadraticCurveTo(x + boxW, y, x + boxW, y + radius);
      ctx.lineTo(x + boxW, y + boxH - radius);
      ctx.quadraticCurveTo(x + boxW, y + boxH, x + boxW - radius, y + boxH);
      ctx.lineTo(x + radius, y + boxH);
      ctx.quadraticCurveTo(x, y + boxH, x, y + boxH - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(blurredCanvas, 0, 0, boxW, boxH, x, y, boxW, boxH);
      ctx.restore();

      appliedCount++;
    }

    const outputMime =
      file.type === 'image/png'
        ? 'image/png'
        : file.type === 'image/jpeg' || file.type === 'image/jpg'
        ? 'image/jpeg'
        : 'image/webp';

    const blob = await new Promise<Blob>((resolve, reject) => {
      mainCanvas.toBlob(
        (b) => {
          if (b && b.size > 0) resolve(b);
          else reject(new Error('Gagal menyimpan hasil gambar yang sudah di-blur.'));
        },
        outputMime,
        0.93
      );
    });

    const redactedFile = new File([blob], file.name || `redacted_${Date.now()}.webp`, {
      type: outputMime,
      lastModified: Date.now(),
    });

    // Buat thumbnail preview 480px dari hasil yang sudah di-blur
    const previewScale = Math.min(1, 480 / Math.max(W, H));
    const prevCanvas = document.createElement('canvas');
    prevCanvas.width = Math.max(1, Math.round(W * previewScale));
    prevCanvas.height = Math.max(1, Math.round(H * previewScale));
    const prevCtx = prevCanvas.getContext('2d');
    if (prevCtx) {
      prevCtx.drawImage(mainCanvas, 0, 0, prevCanvas.width, prevCanvas.height);
    }
    const previewDataUrl = prevCanvas.toDataURL('image/jpeg', 0.84);

    return {
      file: redactedFile,
      appliedCount,
      previewDataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
