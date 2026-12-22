// Universal Color (16,777,216 sRGB colors), Shape/Background Vector Specimens, & Trusted Wikimedia Commons Image Lookup
// Zero AI-generated images — all historical/reference photos come directly from Wikimedia Commons public-domain/CC sources.

export type ColorQueryIntent = 'codes' | 'meaning' | 'function' | 'usage' | 'suggestion' | 'palette' | 'contrast' | 'full';

export interface ColorInsightData {
  hex: string;
  displayName: string;
  rgb: { r: number; g: number; b: number };
  rgbPercent: { r: number; g: number; b: number };
  hsl: { h: number; s: number; l: number };
  hsv: { h: number; s: number; v: number };
  cmyk: { c: number; m: number; y: number; k: number };
  decimal: number;
  luminance: number;
  contrastWhite: number;
  contrastBlack: number;
  recommendedText: '#FFFFFF' | '#09090B';
  family: string;
  meaning: string;
  functionText: string;
  usage: string;
  suggestions: string;
  palette: {
    complementary: string;
    analogous1: string;
    analogous2: string;
    triadic1: string;
    triadic2: string;
    tint: string;
    shade: string;
  };
  relatedShades: Array<{ name: string; hex: string }>;
}

export interface VisualSpecimen {
  kind: 'shape' | 'background';
  id: string;
  title: string;
  meaning: string;
  functionText: string;
  usage: string;
  suggestion: string;
}

export interface TrustedWebImage {
  url: string;
  title: string;
  artist?: string;
  license?: string;
  sourcePage: string;
  provider: string;
}

const NAMED_COLORS: Array<[string, string]> = [
  // Merah
  ['merah marun', '#800000'], ['maroon', '#800000'],
  ['merah crimson', '#DC143C'], ['crimson', '#DC143C'],
  ['merah koral', '#FF6F61'], ['coral', '#FF6F61'], ['koral', '#FF6F61'],
  ['merah bata', '#B22222'], ['terakota', '#C85A32'], ['terracotta', '#C85A32'],
  ['merah muda', '#F472B6'], ['merah delima', '#9B111E'], ['ruby', '#9B111E'],
  ['burgundy', '#6D071A'], ['merah anggur', '#722F37'], ['wine', '#722F37'],
  ['merah', '#DC2626'], ['red', '#DC2626'], ['scarlet', '#FF2400'], ['vermilion', '#E34234'],
  ['salmon', '#FA8072'], ['peach', '#FFCBA4'], ['persik', '#FFCBA4'],
  ['rose gold', '#B76E79'], ['dusty rose', '#C08081'], ['rose', '#F43F5E'],
  ['pink', '#EC4899'], ['fuchsia', '#D946EF'], ['magenta', '#C026D3'], ['hot pink', '#FF69B4'],
  ['blush', '#F2C6C2'], ['mauve', '#B784A7'],
  // Biru
  ['biru navy', '#1E3A8A'], ['navy', '#1E3A8A'], ['biru dongker', '#0F172A'],
  ['biru langit', '#38BDF8'], ['sky blue', '#38BDF8'], ['azure', '#007FFF'],
  ['biru royal', '#2563EB'], ['royal blue', '#2563EB'],
  ['biru kobalt', '#0047AB'], ['cobalt', '#0047AB'],
  ['biru midnight', '#191970'], ['midnight blue', '#191970'],
  ['biru toska', '#0D9488'], ['toska', '#0D9488'], ['turquoise', '#40E0D0'], ['aqua', '#00FFFF'],
  ['teal', '#0F766E'], ['cyan', '#06B6D4'], ['cerulean', '#007BA7'],
  ['biru denim', '#1560BD'], ['steel blue', '#4682B4'], ['cornflower', '#6495ED'],
  ['powder blue', '#B0E0E6'], ['baby blue', '#89CFF0'], ['ice blue', '#D6F0F7'],
  ['indigo', '#4338CA'], ['biru nila', '#4338CA'], ['periwinkle', '#8E9AE6'],
  ['biru', '#2563EB'], ['blue', '#2563EB'], ['sapphire', '#0F52BA'], ['safir', '#0F52BA'],
  // Hijau
  ['hijau sage', '#7C9082'], ['sage', '#7C9082'], ['sage green', '#7C9082'],
  ['hijau zaitun', '#6B705C'], ['olive', '#6B705C'], ['zaitun', '#6B705C'],
  ['hijau zamrud', '#059669'], ['emerald', '#059669'], ['zamrud', '#059669'],
  ['hijau mint', '#6EE7B7'], ['mint', '#6EE7B7'],
  ['hijau botol', '#064E3B'], ['forest green', '#14532D'], ['hijau hutan', '#14532D'],
  ['hijau army', '#4B5320'], ['army', '#4B5320'], ['moss', '#5A6D44'],
  ['hijau lumut', '#5A6D44'], ['jade', '#00A86B'], ['pine', '#01796F'],
  ['lime', '#84CC16'], ['hijau limau', '#84CC16'], ['chartreuse', '#A3E635'],
  ['pistachio', '#93C572'], ['seafoam', '#9FE2BF'], ['eucalyptus', '#44D7A8'],
  ['hijau', '#16A34A'], ['green', '#16A34A'],
  // Kuning, Emas & Oranye
  ['kuning emas', '#D4AF37'], ['emas', '#D4AF37'], ['gold', '#D4AF37'],
  ['kuning mustard', '#CA8A04'], ['mustard', '#CA8A04'],
  ['kuning lemon', '#FDE047'], ['lemon', '#FDE047'],
  ['amber', '#F59E0B'], ['madu', '#D97706'], ['honey', '#D97706'],
  ['ochre', '#CC7722'], ['kuning kunyit', '#EAB308'], ['kunyit', '#EAB308'],
  ['champagne', '#F7E7CE'], ['butter', '#FFF3B0'], ['cream', '#FAF3E0'], ['krem', '#F5EFE0'],
  ['kuning', '#EAB308'], ['yellow', '#EAB308'],
  ['burnt orange', '#CC5500'], ['oranye bata', '#CC5500'], ['rust', '#B7410E'],
  ['apricot', '#FBCEB1'], ['tangerine', '#F97316'], ['oranye', '#EA580C'],
  ['jingga', '#EA580C'], ['orange', '#EA580C'], ['perunggu', '#CD7F32'], ['bronze', '#CD7F32'],
  ['tembaga', '#B87333'], ['copper', '#B87333'],
  // Ungu
  ['lavender', '#A78BFA'], ['lilac', '#C4B5FD'], ['ungu muda', '#C4B5FD'],
  ['plum', '#6B21A8'], ['violet', '#7C3AED'], ['amethyst', '#9966CC'],
  ['terong', '#4A044E'], ['eggplant', '#4A044E'], ['orchid', '#DA70D6'],
  ['ungu', '#7C3AED'], ['purple', '#7C3AED'],
  // Cokelat & Netral
  ['cokelat tua', '#3E2723'], ['coklat tua', '#3E2723'], ['espresso', '#3C2A21'],
  ['kopi', '#4E342E'], ['coffee', '#4E342E'], ['moka', '#6F4E37'], ['mocha', '#6F4E37'],
  ['karamel', '#AF6E4D'], ['caramel', '#AF6E4D'], ['taupe', '#8B7D6B'],
  ['pasir', '#D6C6B2'], ['sand', '#D6C6B2'], ['beige', '#E8DFD1'],
  ['gading', '#FFFFF0'], ['ivory', '#FFFFF0'], ['khaki', '#C3B091'],
  ['sienna', '#A0522D'], ['tan', '#D2B48C'], ['chestnut', '#954535'],
  ['cokelat', '#78350F'], ['coklat', '#78350F'], ['brown', '#78350F'],
  ['abu abu', '#6B7280'], ['abu-abu', '#6B7280'], ['abu', '#6B7280'],
  ['gray', '#6B7280'], ['grey', '#6B7280'], ['charcoal', '#27272A'], ['arang', '#27272A'],
  ['slate', '#475569'], ['silver', '#A1A1AA'], ['perak', '#A1A1AA'],
  ['ash', '#B2BEB5'], ['stone', '#78716C'], ['zinc', '#71717A'],
  ['hitam pekat', '#000000'], ['hitam', '#09090B'], ['black', '#09090B'],
  ['putih tulang', '#F8F6F0'], ['off white', '#F8F6F0'], ['putih', '#FFFFFF'], ['white', '#FFFFFF'],
];

const SHADE_MODIFIERS: Array<{ words: string[]; dl: number; ds: number }> = [
  { words: ['gelap', 'tua', 'pekat', 'dark', 'deep'], dl: -18, ds: 6 },
  { words: ['muda', 'terang', 'cerah', 'light', 'bright'], dl: 18, ds: 4 },
  { words: ['pastel', 'lembut', 'soft', 'pale', 'pucat'], dl: 24, ds: -22 },
  { words: ['neon', 'electric', 'menyala'], dl: 8, ds: 35 },
  { words: ['redup', 'kusam', 'muted', 'dusty', 'kalem'], dl: -4, ds: -28 },
];

const COLOR_FAMILY_MEANINGS: Record<string, { meaning: string; fn: string; usage: string; suggestion: string }> = {
  Merah: {
    meaning: 'Melambangkan energi tinggi, keberanian, gairah, urgensi, kehangatan, serta daya tarik perhatian paling cepat dalam persepsi visual manusia.',
    fn: 'Berfungsi sebagai penarik fokus utama (focal point), penanda peringatan/error kritis, pemicu aksi cepat (tombol beli/diskon), serta pembangkit rasa lapar pada sektor kuliner.',
    usage: 'Ideal untuk tombol promosi terbatas, identitas kuliner/olahraga/hiburan, poster pengumuman mendesak, dan aksen visual di atas ruang netral putih atau hitam arang.',
    suggestion: 'Gunakan maksimal 10% luas kanvas sebagai aksen agar tidak memicu kelelahan visual. Pasangkan dengan putih hangat (#FAF7F2), hitam arang (#18181B), atau abu-abu dingin untuk keseimbangan modern.',
  },
  Oranye: {
    meaning: 'Memancarkan antusiasme, kreativitas, optimisme, kehangatan sosial, dan kesan ramah yang mudah didekati tanpa terasa seagresif merah murni.',
    fn: 'Berfungsi mendorong interaksi pengguna, memperkuat nuansa energik/dinamis, serta menciptakan pembeda kuat di antara merek korporat yang didominasi warna biru.',
    usage: 'Cocok untuk UMKM kuliner, produk kebugaran, edukasi kreatif, tombol ajakan tindakan (CTA), serta label penawaran ramah anggaran.',
    suggestion: 'Untuk tampilan elegan dan dewasa, turunkan sedikit kecerahan menuju arah terakota atau burnt orange. Hindari teks putih di atas oranye terlalu muda karena rasio kontrasnya rendah.',
  },
  Kuning: {
    meaning: 'Menggambarkan keceriaan, kejernihan pikiran, inovasi, kehangatan matahari, serta tanda waspada yang langsung terdeteksi mata bahkan dari jarak jauh.',
    fn: 'Berfungsi menyoroti informasi kunci, memperkuat nuansa optimistis merek, menjadi penanda peringatan sedang (warning), serta memancing keterlihatan cepat di ruang publik.',
    usage: 'Sangat efektif untuk rambu peringatan, sorotan promosi, industri anak/kreatif, kopi artisan (mustard), serta aksen elegan (emas/gold) di atas latar hitam pekat.',
    suggestion: 'Jangan pernah menggunakan teks kuning terang di atas latar putih murni. Selalu pasangkan latar kuning dengan teks hitam arang (#09090B) atau navy pekat agar lulus standar kontras WCAG 2.2 AA.',
  },
  Hijau: {
    meaning: 'Diasosiasikan dengan keseimbangan, pertumbuhan, alam, kesegaran, kesehatan, keberlanjutan lingkungan, serta rasa aman dan stabilitas finansial.',
    fn: 'Berfungsi mengomunikasikan status berhasil/aman (success state), menegaskan identitas produk ramah lingkungan atau organik, serta menenangkan beban visual pembaca.',
    usage: 'Unggul untuk layanan kesehatan, pertanian organik, skincare botani, perbankan/investasi, serta kampanye keberlanjutan (ESG/ekonomi sirkular).',
    suggestion: 'Hindari pasangan merah-hijau murni sebagai satu-satunya pembeda status karena tidak ramah penderita buta warna. Padukan hijau sage/zamrud dengan krem alami atau abu-abu gelap untuk rasa premium.',
  },
  Biru: {
    meaning: 'Menyiratkan kepercayaan, profesionalisme, ketenangan, kecerdasan logis, keteraturan, dan keandalan jangka panjang secara lintas budaya global.',
    fn: 'Berfungsi membangun kredibilitas merek sejak pandangan pertama, menjaga stabilitas tata letak korporat, serta menuntun navigasi tautan di antarmuka digital.',
    usage: 'Sangat tepat untuk teknologi/SaaS, keuangan, klinik medis, pendidikan, transportasi, serta identitas korporat B2B dan institusi publik.',
    suggestion: 'Karena biru sangat sering dipakai kompetitor, berikan karakter unik lewat nuansa navy pekat, teal dingin, atau paduan aksen hangat tipis (amber/terakota) agar identitas tetap menonjol.',
  },
  Ungu: {
    meaning: 'Berkaitan dengan imajinasi, kreativitas tinggi, kemewahan, misteri, inovasi masa depan, dan kedalaman spiritual atau ekspresi artistik.',
    fn: 'Berfungsi membedakan produk bernilai eksklusif atau kreatif, membangun kesan visioner di bidang teknologi/kecantikan, dan menambah nuansa emosional puitis.',
    usage: 'Cocok untuk industri kecantikan, musik/seni, pendidikan kreatif, produk digital inovatif, serta kemasan edisi terbatas.',
    suggestion: 'Pilih lavender lembut untuk tampilan tenang modern atau ungu plum gelap untuk kesan mewah. Pastikan kontras teks cukup tinggi ketika latar memakai ungu sedang.',
  },
  Cokelat: {
    meaning: 'Menghadirkan rasa bumi, kehangatan otentik, kenyamanan rumah, kejujuran material alami, tradisi kerajinan, serta kestabilan yang membumi.',
    fn: 'Berfungsi menciptakan nuansa artisanal dan akrab, menurunkan kesan steril digital, serta menguatkan identitas produk pangan, kopi, kayu, dan mode klasik.',
    usage: 'Ideal untuk coffee shop, roti artisan, cokelat, furnitur kayu, produk kulit, kosmetik alami, dan kemasan kertas kraft ramah lingkungan.',
    suggestion: 'Imbangi cokelat hangat dengan putih tulang (#FAF7F2), hijau zaitun, atau biru slate agar tampil kontemporer dan tidak terasa berat atau kuno.',
  },
  Netral: {
    meaning: 'Melambangkan kejelasan, ketenangan, objektivitas, ketepatan struktur, serta kemewahan minimalis yang memberi panggung penuh bagi konten utama.',
    fn: 'Berfungsi sebagai fondasi ruang kosong (60% aturan 60-30-10), penjaga keterbacaan teks paragraf panjang, serta penyangga harmonis bagi warna aksen apa pun.',
    usage: 'Wajib digunakan dalam seluruh sistem desain modern—mulai dari latar halaman, garis pembatas tipis, teks utama, ikon sekunder, hingga kemasan editorial mewah.',
    suggestion: 'Hindari hitam-putih absolut (#000 di atas #FFF) pada bacaan panjang di layar gelap; gunakan tangga abu-abu arang lembut (#09090B–#27272A) dan putih tulang (#FAFAFA) untuk kenyamanan mata.',
  },
  Pink: {
    meaning: 'Mencerminkan kehangatan kasih sayang, kelembutan modern, keceriaan, kepercayaan diri ekspresif, serta kedekatan emosional personal.',
    fn: 'Berfungsi menghumanisasi merek, menarik segmen gaya hidup/kecantikan/kreatif, serta menciptakan aksen segar yang berani bila dipadukan dengan hitam atau navy.',
    usage: 'Efektif untuk produk perawatan kulit, bakery, mode remaja, kampanye komunitas, serta merek kreatif kontemporer.',
    suggestion: 'Gunakan dusty rose atau blush untuk kesan elegan dewasa, sedangkan hot pink/magenta cukup dipakai sebagai aksen tipis di atas latar gelap atau netral.',
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${h(r)}${h(g)}${h(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
      case gn: h = (bn - rn) / d + 2; break;
      case bn: h = (rn - gn) / d + 4; break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

function rgbToCmyk(r: number, g: number, b: number): { c: number; m: number; y: number; k: number } {
  if (r === 0 && g === 0 && b === 0) return { c: 0, m: 0, y: 0, k: 100 };
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  const c = (1 - rn - k) / (1 - k);
  const m = (1 - gn - k) / (1 - k);
  const y = (1 - bn - k) / (1 - k);
  return {
    c: Math.round(c * 100),
    m: Math.round(m * 100),
    y: Math.round(y * 100),
    k: Math.round(k * 100),
  };
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  return {
    h: Math.round(h * 360),
    s: max === 0 ? 0 : Math.round((d / max) * 100),
    v: Math.round(max * 100),
  };
}

export function detectColorIntent(rawQuery: string): ColorQueryIntent {
  const q = rawQuery.toLowerCase();
  if (/\b(kode|hex|rgb|hsl|hsv|hsb|cmyk|code|angka)\b/.test(q) && !/makna|arti|psikologi|fungsi|kegunaan|saran|palet/.test(q)) {
    return 'codes';
  }
  if (/\b(makna|arti|filosofi|psikologi|melambangkan)\b/.test(q) && !/fungsi|kegunaan|saran|kode/.test(q)) {
    return 'meaning';
  }
  if (/\b(fungsi|peran)\b/.test(q) && !/makna|kegunaan|saran|kode/.test(q)) {
    return 'function';
  }
  if (/\b(kegunaan|dipakai|cocok untuk|untuk apa)\b/.test(q) && !/makna|fungsi|saran|kode/.test(q)) {
    return 'usage';
  }
  if (/\b(palet|kombinasi|paduan|pasangan|cocok dengan)\b/.test(q)) {
    return 'palette';
  }
  if (/\b(kontras|wcag|teks di atas|terbaca)\b/.test(q)) {
    return 'contrast';
  }
  if (/\b(saran|rekomendasi|tips)\b/.test(q) && !/makna|fungsi|kegunaan|kode/.test(q)) {
    return 'suggestion';
  }
  return 'full';
}

function getRelatedShadesForFamily(family: string): Array<{ name: string; hex: string }> {
  const seen = new Set<string>();
  const out: Array<{ name: string; hex: string }> = [];
  for (const [name, hex] of NAMED_COLORS) {
    const up = hex.toUpperCase();
    if (seen.has(up)) continue;
    const rgb = hexToRgb(up);
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (classifyFamily(hsl.h, hsl.s, hsl.l) === family) {
      seen.add(up);
      out.push({
        name: name.replace(/\b\w/g, (c) => c.toUpperCase()),
        hex: up,
      });
    }
    if (out.length >= 14) break;
  }
  return out;
}

function relLuminance(r: number, g: number, b: number): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function contrastRatio(l1: number, l2: number): number {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

function classifyFamily(h: number, s: number, l: number): string {
  if (s <= 13 || l <= 8 || l >= 95) return 'Netral';
  if (h >= 18 && h <= 45 && l < 42 && s < 65) return 'Cokelat';
  if (h < 15 || h >= 345) return l > 62 ? 'Pink' : 'Merah';
  if (h < 42) return l < 38 ? 'Cokelat' : 'Oranye';
  if (h < 68) return 'Kuning';
  if (h < 165) return 'Hijau';
  if (h < 252) return 'Biru';
  if (h < 312) return 'Ungu';
  return 'Pink';
}

function buildColorInsightFromHex(hex: string, displayName: string): ColorInsightData {
  const rgb = hexToRgb(hex);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  const cmyk = rgbToCmyk(rgb.r, rgb.g, rgb.b);
  const lum = relLuminance(rgb.r, rgb.g, rgb.b);
  const cw = contrastRatio(lum, 1);
  const cb = contrastRatio(lum, 0.003);
  const family = classifyFamily(hsl.h, hsl.s, hsl.l);
  const info = COLOR_FAMILY_MEANINGS[family] || COLOR_FAMILY_MEANINGS.Netral;

  const compRgb = hslToRgb(hsl.h + 180, hsl.s, hsl.l);
  const ana1Rgb = hslToRgb(hsl.h - 28, hsl.s, hsl.l);
  const ana2Rgb = hslToRgb(hsl.h + 28, hsl.s, hsl.l);
  const tri1Rgb = hslToRgb(hsl.h + 120, hsl.s, hsl.l);
  const tri2Rgb = hslToRgb(hsl.h + 240, hsl.s, hsl.l);
  const tintRgb = hslToRgb(hsl.h, Math.max(8, hsl.s - 10), Math.min(93, hsl.l + 28));
  const shadeRgb = hslToRgb(hsl.h, Math.min(100, hsl.s + 6), Math.max(12, hsl.l - 26));

  const toneNote =
    hsl.l < 28
      ? 'Karakter nada gelapnya memberi bobot stabil, tenang, dan berwibawa—sangat cocok sebagai latar kontras tinggi atau teks utama.'
      : hsl.l > 76
      ? 'Karakter nada terangnya terasa ringan, lega, dan lembut—ideal sebagai latar ruang napas dengan teks gelap ber-kontras tinggi.'
      : hsl.s > 72
      ? 'Tingkat saturasinya yang tinggi segera menyita perhatian sehingga sebaiknya dibatasi sebagai aksen terukur (sekitar 10%).'
      : 'Keseimbangan saturasi dan kecerahannya terasa dewasa serta mudah dipadukan lintas media digital maupun cetak.';

  const wcagAdvice =
    cw >= 4.5 && cb >= 4.5
      ? `Lulus kontras WCAG 2.2 AA baik dengan teks putih (${cw}:1) maupun hitam (${cb}:1).`
      : cw >= 4.5
      ? `Gunakan teks putih (#FFFFFF) di atas warna ini agar lulus WCAG 2.2 AA (rasio ${cw}:1).`
      : `Gunakan teks hitam pekat (#09090B) di atas warna ini agar lulus WCAG 2.2 AA (rasio ${cb}:1).`;

  const cleanHex = rgbToHex(rgb.r, rgb.g, rgb.b);

  return {
    hex: cleanHex,
    displayName,
    rgb,
    rgbPercent: {
      r: Math.round((rgb.r / 255) * 100),
      g: Math.round((rgb.g / 255) * 100),
      b: Math.round((rgb.b / 255) * 100),
    },
    hsl,
    hsv,
    cmyk,
    decimal: parseInt(cleanHex.slice(1), 16),
    luminance: Math.round(lum * 1000) / 1000,
    contrastWhite: cw,
    contrastBlack: cb,
    recommendedText: cw >= cb ? '#FFFFFF' : '#09090B',
    family,
    meaning: `${info.meaning} ${toneNote}`,
    functionText: info.fn,
    usage: info.usage,
    suggestions: `${info.suggestion} ${wcagAdvice} Paduan komplementer: ${rgbToHex(compRgb.r, compRgb.g, compRgb.b)}, analogus: ${rgbToHex(ana1Rgb.r, ana1Rgb.g, ana1Rgb.b)} & ${rgbToHex(ana2Rgb.r, ana2Rgb.g, ana2Rgb.b)}.`,
    palette: {
      complementary: rgbToHex(compRgb.r, compRgb.g, compRgb.b),
      analogous1: rgbToHex(ana1Rgb.r, ana1Rgb.g, ana1Rgb.b),
      analogous2: rgbToHex(ana2Rgb.r, ana2Rgb.g, ana2Rgb.b),
      triadic1: rgbToHex(tri1Rgb.r, tri1Rgb.g, tri1Rgb.b),
      triadic2: rgbToHex(tri2Rgb.r, tri2Rgb.g, tri2Rgb.b),
      tint: rgbToHex(tintRgb.r, tintRgb.g, tintRgb.b),
      shade: rgbToHex(shadeRgb.r, shadeRgb.g, shadeRgb.b),
    },
    relatedShades: getRelatedShadesForFamily(family),
  };
}

/**
 * Resolves ANY of the 16,777,216 sRGB colors (#000000–#FFFFFF), rgb(), hsl(),
 * or 160+ Indonesian/English color names + shade modifiers (tua, muda, pastel, neon, dll.).
 */
export function resolveColorInsight(rawQuery: string): ColorInsightData | null {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return null;

  // 1. Direct HEX (#RGB or #RRGGBB)
  const hexMatch = q.match(/(?:^|\s)(#(?:[0-9a-f]{3}|[0-9a-f]{6}))(?:\b|$)/i);
  if (hexMatch) {
    const rawHex = hexMatch[1];
    const fullHex = rawHex.length === 4
      ? `#${rawHex[1]}${rawHex[1]}${rawHex[2]}${rawHex[2]}${rawHex[3]}${rawHex[3]}`.toUpperCase()
      : rawHex.toUpperCase();
    return buildColorInsightFromHex(fullHex, `Warna ${fullHex}`);
  }

  // 2. Direct rgb(r, g, b)
  const rgbMatch = q.match(/rgb\s*\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)/i);
  if (rgbMatch) {
    const r = clamp(Number(rgbMatch[1]), 0, 255);
    const g = clamp(Number(rgbMatch[2]), 0, 255);
    const b = clamp(Number(rgbMatch[3]), 0, 255);
    const hex = rgbToHex(r, g, b);
    return buildColorInsightFromHex(hex, `Warna RGB(${r}, ${g}, ${b})`);
  }

  // 3. Direct hsl(h, s%, l%)
  const hslMatch = q.match(/hsl\s*\(\s*(\d{1,3})\s*,\s*(\d{1,3})%?\s*,\s*(\d{1,3})%?\s*\)/i);
  if (hslMatch) {
    const h = Number(hslMatch[1]) % 360;
    const s = clamp(Number(hslMatch[2]), 0, 100);
    const l = clamp(Number(hslMatch[3]), 0, 100);
    const rgb = hslToRgb(h, s, l);
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    return buildColorInsightFromHex(hex, `Warna HSL(${h}, ${s}%, ${l}%)`);
  }

  // 4. Named colors (longest match first so "biru navy" beats "biru")
  const normalized = q.replace(/[^\p{L}\p{N}\s\-]/gu, ' ').replace(/\s+/g, ' ');
  let matchedName = '';
  let matchedHex = '';
  for (const [name, hex] of NAMED_COLORS) {
    const re = new RegExp(`(?:^|\\s)${name.replace('-', '[- ]')}(?:\\s|$)`, 'i');
    if (re.test(normalized) && name.length > matchedName.length) {
      matchedName = name;
      matchedHex = hex;
    }
  }
  if (!matchedHex) return null;

  // Apply natural-language shade modifiers if user typed e.g. "hijau pastel" or "biru gelap"
  let dl = 0;
  let ds = 0;
  let modLabel = '';
  for (const mod of SHADE_MODIFIERS) {
    const hit = mod.words.find((w) => new RegExp(`(?:^|\\s)${w}(?:\\s|$)`, 'i').test(normalized) && !matchedName.includes(w));
    if (hit) {
      dl += mod.dl;
      ds += mod.ds;
      modLabel = modLabel ? `${modLabel} ${hit}` : hit;
    }
  }

  const baseRgb = hexToRgb(matchedHex);
  const baseHsl = rgbToHsl(baseRgb.r, baseRgb.g, baseRgb.b);
  const nextS = baseHsl.s > 5 ? clamp(baseHsl.s + ds, 18, 100) : clamp(baseHsl.s + ds, 0, 100);
  const nextL = clamp(baseHsl.l + dl, 6, 94);
  const adjRgb = dl !== 0 || ds !== 0 ? hslToRgb(baseHsl.h, nextS, nextL) : baseRgb;
  const finalHex = rgbToHex(adjRgb.r, adjRgb.g, adjRgb.b);
  const fullLabel = modLabel ? `${matchedName} ${modLabel}` : matchedName;
  const displayName = `Warna ${fullLabel.replace(/\b\w/g, (c) => c.toUpperCase())}`;

  return buildColorInsightFromHex(finalHex, displayName);
}

const SHAPE_SPECS: Array<{ keys: string[]; spec: VisualSpecimen }> = [
  {
    keys: ['lingkaran', 'circle', 'bulat', 'bundar'],
    spec: {
      kind: 'shape', id: 'circle', title: 'Lingkaran (Circle)',
      meaning: 'Melambangkan keutuhan, kesatuan, harmoni, kesinambungan tanpa awal dan akhir, serta rasa ramah dan inklusif.',
      functionText: 'Melembutkan kesan kaku tata letak, memusatkan fokus ke ikon/foto profil, serta menjadi penanda progres atau tombol melayang.',
      usage: 'Umum pada logo komunitas, avatar pengguna, badge simbol, lencana sertifikat, dan identitas produk organik/kesehatan.',
      suggestion: 'Terapkan koreksi optis (overshoot) sekitar 2–3% agar tinggi visual lingkaran tampak setara dengan huruf persegi di sampingnya.',
    },
  },
  {
    keys: ['persegi', 'kotak', 'square', 'rectangle'],
    spec: {
      kind: 'shape', id: 'square', title: 'Persegi & Kotak (Square / Rectangle)',
      meaning: 'Mewakili stabilitas, keandalan, struktur, keteraturan matematis, keamanan, serta profesionalisme formal.',
      functionText: 'Menjadi wadah utama sistem grid, kartu konten, tombol standar, bingkai foto, serta pembagi ruang yang efisien.',
      usage: 'Dominan dalam arsitektur UI modern, bento grid, logo korporat/keuangan, brosur, dan buku editorial.',
      suggestion: 'Gunakan sudut membulat (border-radius) halus 6–12px untuk nuansa modern ramah, atau sudut tajam 0px untuk karakter editorial tegas.',
    },
  },
  {
    keys: ['segitiga', 'triangle', 'piramida'],
    spec: {
      kind: 'shape', id: 'triangle', title: 'Segitiga (Triangle)',
      meaning: 'Menggambarkan arah, kemajuan, energi dinamis, kekuatan struktural, keseimbangan (puncak ke atas), atau ketegangan (terbalik).',
      functionText: 'Mengarahkan mata pembaca ke titik tertentu, menjadi simbol play/navigasi, dan membangun ritme diagonal berenergi.',
      usage: 'Sering dipakai pada poster olahraga, merek teknologi/ekspedisi, diagram hierarki, serta penunjuk arah antarmuka.',
      suggestion: 'Saat menaruh ikon segitiga di dalam tombol lingkaran, geser 1–2px ke arah ujung runcing agar terlihat benar-benar seimbang secara optis.',
    },
  },
  {
    keys: ['heksagon', 'hexagon', 'segienam', 'segi enam'],
    spec: {
      kind: 'shape', id: 'hexagon', title: 'Heksagon (Segi Enam)',
      meaning: 'Terinspirasi geometri sarang lebah yang efisien di alam; melambangkan kolaborasi, teknologi presisi, dan efisiensi ruang.',
      functionText: 'Menyatukan susunan modular rapat tanpa celah terbuang (tessellation) serta menonjolkan kesan futuristik-teknis.',
      usage: 'Populer pada identitas sains, teknik, energi terbarukan, perangkat keras, dan platform komunitas.',
      suggestion: 'Pertahankan jarak celah (gutter) seragam antar heksagon agar pola tidak tampak sesak di layar ponsel.',
    },
  },
  {
    keys: ['bintang', 'star'],
    spec: {
      kind: 'shape', id: 'star', title: 'Bintang (Star)',
      meaning: 'Simbol keunggulan, kualitas unggulan, aspirasi, apresiasi, panduan, serta sorotan spesial pada momen perayaan.',
      functionText: 'Menunjukkan rating/ulasan produk, menandai item unggulan, atau menjadi aksen dekoratif era retro-futurism.',
      usage: 'Umum pada ulasan e-commerce, penghargaan, kemasan edisi terbatas, serta poster musik/event.',
      suggestion: 'Gunakan bintang berujung tegas 4–5 titik secara hemat agar tidak mengaburkan fokus judul utama.',
    },
  },
  {
    keys: ['spiral', 'fibonacci'],
    spec: {
      kind: 'shape', id: 'spiral', title: 'Spiral & Golden Ratio',
      meaning: 'Melambangkan pertumbuhan alami, evolusi berkelanjutan, kedalaman gerak, dan keseimbangan proporsi semesta.',
      functionText: 'Mengarahkan alur pandang secara hipnotis dari tepi luar menuju inti pesan atau membantu membagi skala proporsi.',
      usage: 'Digunakan dalam eksplorasi komposisi fotografi, poster seni, identitas kesejahteraan/alam, serta ilustrasi ilmiah.',
      suggestion: 'Jadikan spiral sebagai panduan awal penempatan fokus, bukan aturan kaku yang membatasi kejelasan teks.',
    },
  },
  {
    keys: ['gelombang', 'wave', 'kurva', 'organik'],
    spec: {
      kind: 'shape', id: 'wave', title: 'Gelombang & Bentuk Organik (Wave / Organic)',
      meaning: 'Mencerminkan keluwesan, aliran alami, ketenangan, kreativitas bebas, dan kedekatan dengan ritme alam/air.',
      functionText: 'Memecah batas kaku antar bagian halaman (section divider) serta menghadirkan rasa hangat dan manusiawi.',
      usage: 'Efektif untuk produk minuman, pariwisata pantai, kesehatan mental, edukasi kreatif, dan brand gaya hidup.',
      suggestion: 'Jaga amplitudo gelombang tetap halus agar tidak memakan terlalu banyak ruang vertikal pada layar ponsel.',
    },
  },
  {
    keys: ['garis', 'line', 'stroke'],
    spec: {
      kind: 'shape', id: 'line', title: 'Garis & Divider (Line / Hairline)',
      meaning: 'Elemen paling mendasar yang mewakili arah, koneksi, ketegasan pemisah, ritme, serta ketertiban struktur.',
      functionText: 'Memisahkan kelompok informasi secara ringan tanpa menambah kotak berat, sekaligus membangun sumbu penyelarasan.',
      usage: 'Menjadi tulang punggung desain editorial minimalis, tabel data, halaman legal/kebijakan, dan antarmuka modern.',
      suggestion: 'Pakai ketebalan 1px dengan kontras lembut (hairline) agar tata letak terasa lapang, rapi, dan tidak ramai.',
    },
  },
  {
    keys: ['diamond', 'belah ketupat', 'rhombus'],
    spec: {
      kind: 'shape', id: 'diamond', title: 'Belah Ketupat (Diamond)',
      meaning: 'Menyiratkan nilai tinggi, presisi, elegansi tajam, transformasi, dan pusat perhatian bergengsi.',
      functionText: 'Memberi aksen pemisah klasik pada tipografi editorial serta menonjolkan simbol utama di antara pola kotak datar.',
      usage: 'Cocok untuk perhiasan, butik mewah, label sertifikasi, serta ikon navigasi geometris.',
      suggestion: 'Padukan dengan ruang kosong luas dan bobot garis seragam agar terlihat tajam dan mahal.',
    },
  },
  {
    keys: ['grid', 'kisi', 'latar grid'],
    spec: {
      kind: 'background', id: 'grid', title: 'Background Grid (Kisi Modular)',
      meaning: 'Latar berbasis kisi presisi yang menegaskan kesan teknis, terstruktur, terukur, dan rasional ala Swiss Design.',
      functionText: 'Membantu mata merasakan keselarasan halaman sekaligus memberi tekstur halus di belakang tipografi besar.',
      usage: 'Sangat populer untuk portofolio desain, dokumentasi teknis, SaaS, presentasi data, dan arsitektur.',
      suggestion: 'Jaga opasitas garis grid sangat tipis (5%–10%) supaya teks utama tetap menjadi bintang dengan kontras maksimal.',
    },
  },
  {
    keys: ['dot', 'titik', 'polkadot', 'halftone'],
    spec: {
      kind: 'background', id: 'dots', title: 'Background Dot / Halftone',
      meaning: 'Terinspirasi teknik cetak koran klasik dan Pop Art; memberi nuansa kreatif, taktil, teratur namun ringan.',
      functionText: 'Menambah kedalaman atmosfer tanpa membuat latar terlihat gelap atau mengganggu keterbacaan paragraf.',
      usage: 'Cocok untuk papan moodboard, produk edukasi, portofolio kreator, poster retro, dan buku catatan digital.',
      suggestion: 'Batasi kontras titik rendah dan gunakan jarak renggang (16–24px) agar nyaman dilihat di layar resolusi tinggi.',
    },
  },
  {
    keys: ['gradasi', 'gradient', 'mesh'],
    spec: {
      kind: 'background', id: 'gradient', title: 'Background Gradasi Halus (Gradient)',
      meaning: 'Menciptakan ilusi cahaya, transisi ruang, energi dinamis, serta kesan modern dan mendalam.',
      functionText: 'Mengalihkan kesan datar pada bidang warna solid menjadi atmosfer yang hidup di belakang headline atau mockup.',
      usage: 'Efektif untuk hero website, poster peluncuran produk digital, sampul slide, dan konten media sosial modern.',
      suggestion: 'Gunakan 2–3 hue berdekatan (analogus) dan tambahkan noise tipis 1–2% guna mencegah garis color banding.',
    },
  },
  {
    keys: ['garis diagonal', 'stripe', 'arsir'],
    spec: {
      kind: 'background', id: 'stripes', title: 'Background Stripe / Garis Ritmis',
      meaning: 'Menciptakan kesan gerak, disiplin ritme, kecepatan, serta kerapian grafis modern.',
      functionText: 'Menekankan arah baca, membedakan area status, dan memberi karakter tanpa memerlukan ilustrasi berat.',
      usage: 'Populer pada identitas olahraga, fashion klasik, poster musik, dan kemasan bergaya editorial.',
      suggestion: 'Pastikan teks di atas pola garis ditempatkan pada blok solid bersih agar tidak bergetar di mata pembaca.',
    },
  },
];

export function resolveVisualSpecimen(rawQuery: string, topicName = '', category = ''): VisualSpecimen | null {
  const haystack = `${rawQuery} ${topicName} ${category}`.toLowerCase();
  const isShapeOrBgQuery =
    /bentuk|shape|geometr|latar|background|beground|pola|pattern|tekstur|grid|gradient|gradasi|halftone|lingkaran|persegi|segitiga|heksagon|spiral|gelombang|diamond|bintang/.test(haystack);
  if (!isShapeOrBgQuery) return null;

  for (const entry of SHAPE_SPECS) {
    if (entry.keys.some((k) => new RegExp(`(?:^|\\s|\\-)${k}(?:\\s|\\-|$)`, 'i').test(rawQuery.toLowerCase()))) {
      return entry.spec;
    }
  }
  for (const entry of SHAPE_SPECS) {
    if (entry.keys.some((k) => topicName.toLowerCase().includes(k))) {
      return entry.spec;
    }
  }
  return null;
}

// Curated Wikimedia Commons search terms for authentic, non-AI historical & design photos
const WIKIMEDIA_TERM_MAP: Array<[RegExp, string]> = [
  [/bauhaus/i, 'Bauhaus Dessau building'],
  [/art nouveau|mucha/i, 'Alphonse Mucha poster'],
  [/art deco/i, 'Chrysler Building Art Deco'],
  [/de stijl|mondrian/i, 'Piet Mondrian Composition'],
  [/swiss design|international typographic|brockmann/i, 'Josef Muller-Brockmann poster'],
  [/gutenberg|mesin cetak/i, 'Gutenberg Bible'],
  [/helvetica|garamond|futura/i, 'Helvetica typeface specimen'],
  [/pop art|warhol/i, 'Halftone dots printing'],
  [/brutalism|brutalisme/i, 'Brutalist architecture concrete'],
  [/postmodern|new wave/i, 'Graphic design poster typography'],
  [/sejarah desain grafis/i, 'Gutenberg printing press'],
  [/mid.?century/i, 'Eames lounge chair design'],
  [/olympic|pictogram|isotype/i, 'Isotype pictogram Otto Neurath'],
  [/minimalisme jepang|wabi/i, 'Japanese zen garden minimalist'],
  [/roda warna|teori warna|albers/i, 'RYB color wheel'],
  [/cmyk/i, 'CMYK color separation printing'],
  [/rgb/i, 'Additive color RGB'],
  [/pantone/i, 'Color swatch book pantone'],
  [/cetak|offset|kertas/i, 'Offset printing press'],
  [/tipografi|serif|kaligrafi/i, 'Metal movable type printing'],
  [/kemasan|packaging/i, 'Cardboard packaging design'],
  [/golden ratio|fibonacci/i, 'Fibonacci spiral nature'],
  [/lingkaran|circle/i, 'Geometric circle architecture'],
  [/segitiga|triangle/i, 'Louvre pyramid geometry'],
  [/heksagon|hexagon/i, 'Honeycomb hexagon geometry'],
  [/spiral/i, 'Nautilus shell spiral'],
  [/sejarah/i, 'Vintage poster graphic design'],
];

const imageCache = new Map<string, TrustedWebImage | null>();

export function getWikimediaQueryForResult(rawQuery: string, topicName: string, category: string): string | null {
  const combined = `${rawQuery} ${topicName}`;
  for (const [re, term] of WIKIMEDIA_TERM_MAP) {
    if (re.test(combined)) return term;
  }
  if (category === 'Sejarah Desain') return `${topicName} design history`;
  if (category === 'Warna & Teori Warna') return 'Color wheel diagram';
  return null;
}

/**
 * Fetches an authentic, non-AI public-domain / CC-licensed image directly from Wikimedia Commons.
 * Uses CORS (origin=*) so zero backend serverless functions are added.
 */
export async function fetchTrustedWikimediaImage(searchTerm: string): Promise<TrustedWebImage | null> {
  if (!searchTerm.trim()) return null;
  const key = searchTerm.toLowerCase().trim();
  if (imageCache.has(key)) return imageCache.get(key) ?? null;

  try {
    const endpoint =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=6` +
      `&gsrsearch=${encodeURIComponent(searchTerm)}&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=800&format=json&origin=*`;
    const res = await fetch(endpoint);
    if (!res.ok) {
      imageCache.set(key, null);
      return null;
    }
    const data = await res.json();
    const pagesObj = data?.query?.pages;
    if (!pagesObj) {
      imageCache.set(key, null);
      return null;
    }
    const pages = Object.values(pagesObj) as Array<any>;
    pages.sort((a, b) => (a.index || 99) - (b.index || 99));

    for (const p of pages) {
      const info = p?.imageinfo?.[0];
      const mime: string = info?.mime || '';
      const url: string = info?.thumburl || info?.url || '';
      if (!url) continue;
      if (!/^image\/(jpeg|jpg|png|webp)$/i.test(mime)) continue;
      if (/icon|logo|flag|stub/i.test(p?.title || '')) continue;

      const meta = info?.extmetadata || {};
      const stripHtml = (s?: string) => (s ? s.replace(/<[^>]+>/g, '').trim() : undefined);
      const item: TrustedWebImage = {
        url,
        title: (p?.title || searchTerm).replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' '),
        artist: stripHtml(meta.Artist?.value),
        license: stripHtml(meta.LicenseShortName?.value) || 'Wikimedia Commons',
        sourcePage: info?.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p?.title || '')}`,
        provider: 'Wikimedia Commons',
      };
      imageCache.set(key, item);
      return item;
    }
    imageCache.set(key, null);
    return null;
  } catch {
    imageCache.set(key, null);
    return null;
  }
}
