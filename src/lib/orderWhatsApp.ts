/**
 * Konfigurasi terpusat nomor WhatsApp admin (format internasional tanpa tanda +).
 * Ubah satu nilai ini jika nomor admin berganti.
 */
export const ADMIN_WHATSAPP_NUMBER = '6282394549268';

/**
 * Menghasilkan kode pemesanan khusus berisi tepat 6 digit angka (100000 - 999999).
 */
export function generateOrderCode(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Mengecek apakah string adalah kode pemesanan 6 digit angka yang valid.
 */
export function isValidOrderCode(code?: string | null): boolean {
  return /^\d{6}$/.test(String(code || '').trim());
}

/**
 * Normalisasi nomor WhatsApp ke format internasional angka saja (tanpa +, spasi, atau strip).
 * Contoh: "0823-9454-9268" -> "6282394549268", "+62 823..." -> "6282394549268".
 */
export function normalizeWhatsAppNumber(rawPhone?: string): string {
  let digits = String(rawPhone || ADMIN_WHATSAPP_NUMBER).replace(/\D/g, '');
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  }
  return digits || ADMIN_WHATSAPP_NUMBER;
}

export interface OrderWhatsAppMessageInput {
  orderCode?: string;
  namaPemesan: string;
  namaBrand?: string;
  nomorHp: string;
  email?: string;
  linkGoogleDrive?: string;
  linkGambarReferensi?: string;
  hasUploadedReferenceImage?: boolean;
}

/**
 * Menyusun teks pesan WhatsApp otomatis.
 * Setiap baris opsional hanya ditambahkan jika nilainya terisi (baris kosong otomatis dilewati).
 * Untuk menambah atau mengurangi baris, cukup tambah/hapus entri di dalam array `lines`.
 */
export function buildOrderWhatsAppMessage(input: OrderWhatsAppMessageInput): string {
  const clean = (value?: string) => String(value || '').trim();

  const orderCode = clean(input.orderCode);
  const namaPemesan = clean(input.namaPemesan);
  const namaBrand = clean(input.namaBrand);
  const nomorHp = clean(input.nomorHp);
  const email = clean(input.email);
  const linkGoogleDrive = clean(input.linkGoogleDrive);
  const rawRefLink = clean(input.linkGambarReferensi);
  const hasOpenableRefLink = /^https?:\/\//i.test(rawRefLink);

  const lines: string[] = [
    'Halo, saya ingin memesan jasa desain.',
  ];

  if (orderCode) {
    lines.push(`Kode pemesanan: ${orderCode}`);
  }
  if (namaPemesan) {
    lines.push(`Nama pemesan: ${namaPemesan}`);
  }
  if (namaBrand) {
    lines.push(`Nama brand: ${namaBrand}`);
  }
  if (nomorHp) {
    lines.push(`Nomor HP: ${nomorHp}`);
  }
  if (email) {
    lines.push(`Email: ${email}`);
  }
  if (linkGoogleDrive) {
    lines.push(`Link Google Drive: ${linkGoogleDrive}`);
  }
  if (hasOpenableRefLink) {
    lines.push(`Link gambar referensi: ${rawRefLink}`);
  } else if (input.hasUploadedReferenceImage) {
    lines.push('Link gambar referensi: Gambar referensi terlampir di formulir');
  }

  lines.push('Saya akan mengirim gambar ringkasan pesanan setelah ini.');

  return lines.join('\n');
}

/**
 * Membangun URL https://wa.me/NOMOR_ADMIN?text=...
 * Menggunakan encodeURIComponent sehingga setiap baris baru (`\n`) berubah menjadi `%0A`.
 */
export function buildOrderWhatsAppUrl(adminPhone: string, message: string): string {
  const targetPhone = normalizeWhatsAppNumber(adminPhone);
  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(message)}`;
}

/**
 * Membentuk nama file unduhan PNG:
 * - Dengan kode: pesanan-482913-NamaPemesan-YYYY-MM-DD.png
 * - Tanpa kode:  pesanan-NamaPemesan-YYYY-MM-DD.png
 */
export function buildOrderSummaryFilename(
  namaPemesan: string,
  orderCode?: string,
  date = new Date()
): string {
  const cleanCode = isValidOrderCode(orderCode) ? String(orderCode).trim() : '';
  const cleanName =
    String(namaPemesan || 'Pelanggan')
      .trim()
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'Pelanggan';

  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return cleanCode
    ? `pesanan-${cleanCode}-${cleanName}-${yyyy}-${mm}-${dd}.png`
    : `pesanan-${cleanName}-${yyyy}-${mm}-${dd}.png`;
}
