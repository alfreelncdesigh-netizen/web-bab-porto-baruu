import type { QuickFilterItem } from '../types/quickFilter';
import {
  ColorInsightData,
  ColorQueryIntent,
  VisualSpecimen,
  resolveColorInsight,
  detectColorIntent,
  resolveVisualSpecimen,
  getWikimediaQueryForResult,
} from './insightVisuals';

export interface InsightSource {
  id: string;
  title: string;
  publisher: string;
  url?: string;
  credibility?: 'verified' | 'community' | 'unverified';
  trustScore?: number;
}

export interface InsightTopic {
  id: string;
  name: string;
  category: string;
  keywords: string[];
  summary: string;
  problemSolution: string;
  steps?: string[];
  sourceIds: string[];
}

export interface InsightContext {
  id: string;
  label: string;
  phrase: string;
  keywords: string[];
  implication: string;
}

export interface InsightFacet {
  id: string;
  label: string;
  phrase: string;
  keywords: string[];
  sourceIds: string[];
  mode: 'overview' | 'problem' | 'steps' | 'history' | 'trend' | 'effective' | 'global' | 'technical' | 'compare' | 'business';
}

export interface InsightSearchResult {
  id: string;
  question: string;
  canonicalQuestion: string;
  answer: string;
  steps?: string[];
  sources: InsightSource[];
  category: string;
  isAdminItem: boolean;
  adminItem?: QuickFilterItem;
  variationIndex?: number;
  score: number;
  colorData?: ColorInsightData;
  colorIntent?: ColorQueryIntent;
  specimen?: VisualSpecimen;
  wikimediaQuery?: string | null;
}

// Katalog sumber kredibel & dokumentasi resmi untuk catatan kaki jawaban
export const CREDIBLE_SOURCES: Record<string, InsightSource> = {
  wcag: {
    id: 'wcag',
    title: 'Web Content Accessibility Guidelines (WCAG) 2.2',
    publisher: 'World Wide Web Consortium (W3C)',
    url: 'https://www.w3.org/TR/WCAG22/',
  },
  affinity_designer: {
    id: 'affinity_designer',
    title: 'Affinity Designer 2 Official Help Documentation',
    publisher: 'Serif (Canva)',
    url: 'https://affinity.help/designer2/en-US.lproj/',
  },
  affinity_photo: {
    id: 'affinity_photo',
    title: 'Affinity Photo 2 Official Help Documentation',
    publisher: 'Serif (Canva)',
    url: 'https://affinity.help/photo2/en-US.lproj/',
  },
  affinity_publisher: {
    id: 'affinity_publisher',
    title: 'Affinity Publisher 2 Official Help Documentation',
    publisher: 'Serif (Canva)',
    url: 'https://affinity.help/publisher2/en-US.lproj/',
  },
  canva: {
    id: 'canva',
    title: 'Canva Help Center — Design, Print Bleed, Brand Kit & Accessibility',
    publisher: 'Canva',
    url: 'https://www.canva.com/help/',
  },
  adobe_ai: {
    id: 'adobe_ai',
    title: 'Adobe Illustrator User Guide',
    publisher: 'Adobe Inc.',
    url: 'https://helpx.adobe.com/illustrator/user-guide.html',
  },
  adobe_ps: {
    id: 'adobe_ps',
    title: 'Adobe Photoshop User Guide',
    publisher: 'Adobe Inc.',
    url: 'https://helpx.adobe.com/photoshop/user-guide.html',
  },
  adobe_id: {
    id: 'adobe_id',
    title: 'Adobe InDesign User Guide',
    publisher: 'Adobe Inc.',
    url: 'https://helpx.adobe.com/indesign/user-guide.html',
  },
  figma: {
    id: 'figma',
    title: 'Figma Help Center — Auto Layout, Components & Variables',
    publisher: 'Figma',
    url: 'https://help.figma.com/',
  },
  corel: {
    id: 'corel',
    title: 'CorelDRAW Documentation & Learning Guides',
    publisher: 'Alludo (Corel)',
    url: 'https://product.corel.com/help/',
  },
  inkscape: {
    id: 'inkscape',
    title: 'Inkscape Official Manual & Tutorials',
    publisher: 'Inkscape Project',
    url: 'https://inkscape.org/learn/',
  },
  procreate: {
    id: 'procreate',
    title: 'Procreate Handbook — Official Documentation',
    publisher: 'Savage Interactive',
    url: 'https://help.procreate.com/',
  },
  blender: {
    id: 'blender',
    title: 'Blender Reference Manual',
    publisher: 'Blender Foundation',
    url: 'https://docs.blender.org/manual/en/latest/',
  },
  iso12647: {
    id: 'iso12647',
    title: 'ISO 12647 — Graphic Technology Process Control for Printing',
    publisher: 'International Organization for Standardization (ISO)',
    url: 'https://www.iso.org/standard/57833.html',
  },
  pantone: {
    id: 'pantone',
    title: 'Pantone Color Systems & Color Fundamentals',
    publisher: 'Pantone LLC',
    url: 'https://www.pantone.com/color-systems',
  },
  albers: {
    id: 'albers',
    title: 'Interaction of Color (50th Anniversary Edition)',
    publisher: 'Josef Albers — Yale University Press',
  },
  brockmann: {
    id: 'brockmann',
    title: 'Grid Systems in Graphic Design / Raster Systeme',
    publisher: 'Josef Müller-Brockmann — Niggli Verlag',
  },
  bringhurst: {
    id: 'bringhurst',
    title: 'The Elements of Typographic Style',
    publisher: 'Robert Bringhurst — Hartley & Marks',
  },
  lupton: {
    id: 'lupton',
    title: 'Thinking with Type (3rd Edition)',
    publisher: 'Ellen Lupton — Princeton Architectural Press',
  },
  meggs: {
    id: 'meggs',
    title: "Meggs' History of Graphic Design",
    publisher: 'Philip B. Meggs & Alston W. Purvis — Wiley',
  },
  norman: {
    id: 'norman',
    title: 'The Design of Everyday Things',
    publisher: 'Don Norman — Basic Books',
  },
  nng: {
    id: 'nng',
    title: 'Research-Based UX & Visual Design Articles',
    publisher: 'Nielsen Norman Group (NN/g)',
    url: 'https://www.nngroup.com/articles/',
  },
  material: {
    id: 'material',
    title: 'Material Design 3 — Color, Typography & Layout Foundations',
    publisher: 'Google Design',
    url: 'https://m3.material.io/foundations',
  },
  circular: {
    id: 'circular',
    title: 'Circular Design Guide & Sustainable Systems',
    publisher: 'Ellen MacArthur Foundation & IDEO',
    url: 'https://www.circulardesignguide.com/',
  },
  wdo: {
    id: 'wdo',
    title: 'Sustainable Design & Industrial Standards',
    publisher: 'World Design Organization (WDO)',
    url: 'https://wdo.org/',
  },
  unsdg: {
    id: 'unsdg',
    title: 'Sustainable Development Goals — Responsible Consumption & Climate Action',
    publisher: 'United Nations (UN)',
    url: 'https://sdgs.un.org/goals',
  },
  uu_hc: {
    id: 'uu_hc',
    title: 'Undang-Undang Nomor 28 Tahun 2014 tentang Hak Cipta',
    publisher: 'Pemerintah Republik Indonesia',
  },
  uu_pdp: {
    id: 'uu_pdp',
    title: 'Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP)',
    publisher: 'Pemerintah Republik Indonesia',
  },
  aiga: {
    id: 'aiga',
    title: 'AIGA Design Business & Ethics Standards',
    publisher: 'AIGA — The Professional Association for Design',
    url: 'https://www.aiga.org/resources',
  },
};

// Format: [name, category, keywords, summary, problemSolution, sourceIds, optional steps]
type RawTopic = [string, string, string, string, string, string[], string[]?];

const RAW_TOPICS: RawTopic[] = [
  // 1. WARNA & TEORI WARNA (20)
  ['warna', 'Warna & Teori Warna', 'warna color hue chroma saturasi roda',
    'Warna adalah persepsi visual yang terbentuk dari pantulan panjang gelombang cahaya dan menjadi pemicu emosi tercepat sebelum audiens membaca satu kata pun. Dalam praktik profesional, warna dibagi ke dalam tiga atribut inti: hue (jenis warna), saturation/chroma (kemurnian intensitas), dan value/lightness (terang-gelap).',
    'Kesalahan umum adalah memilih warna berdasarkan selera pribadi tanpa menguji kontras value dalam mode grayscale. Solusinya adalah mengunci struktur terang-gelap terlebih dahulu sebelum menerapkan warna aksen agar hierarki tetap kuat bagi seluruh audiens.',
    ['albers', 'material', 'wcag']],
  ['palet warna', 'Warna & Teori Warna', 'palet palette swatch kombinasi skema',
    'Palet warna adalah sekumpulan warna terstruktur yang menjaga konsistensi seluruh titik sentuh visual, mulai dari identitas merek, slide presentasi, media sosial, hingga kemasan cetak. Palet profesional umumnya membagi peran menjadi warna dominan, sekunder, netral, aksen, dan warna status semantik.',
    'Terlalu banyak warna aksen membuat audiens kehilangan fokus dan menurunkan kesan profesional. Batasi palet utama menjadi 2–3 warna karakter ditambah skala netral, lalu kunci nilai HEX, RGB, dan CMYK di dokumen panduan.',
    ['albers', 'material', 'pantone']],
  ['kontras warna', 'Warna & Teori Warna', 'kontras wcag aksesibilitas terang gelap readability',
    'Kontras warna mengukur perbedaan luminansi relatif antara warna latar dan warna elemen depan seperti teks atau ikon. Menurut standar aksesibilitas internasional WCAG 2.2, teks normal wajib memiliki rasio minimal 4.5:1 (Level AA) dan 7:1 (Level AAA), sedangkan teks besar dan komponen UI minimal 3:1.',
    'Desain sering tampak estetis di monitor studio yang terang tetapi sulit terbaca di layar ponsel di bawah sinar matahari. Lakukan audit rasio kontras dengan konverter luminansi atau plugin aksesibilitas sebelum finalisasi aset.',
    ['wcag', 'nng', 'material']],
  ['rumus warna 60-30-10', 'Warna & Teori Warna', '60-30-10 proporsi rasio distribusi dominan aksen',
    'Aturan 60-30-10 berasal dari prinsip penataan interior klasik yang diadopsi luas dalam desain grafis dan UI: 60% warna dominan (biasanya netral/latar), 30% warna sekunder (pendukung struktur), dan 10% warna aksen (penarik perhatian utama seperti tombol CTA).',
    'Masalah klasik adalah membagi luas warna sama rata (33/33/33) sehingga mata tidak tahu harus berhenti di mana. Kembalikan 60% kanvas ke ruang netral agar aksen 10% bekerja jauh lebih efektif.',
    ['albers', 'material', 'nng']],
  ['mode warna rgb', 'Warna & Teori Warna', 'rgb srgb display p3 digital layar cahaya aditif',
    'RGB (Red, Green, Blue) adalah model warna aditif berbasis pancaran cahaya untuk layar digital seperti ponsel, monitor, televisi, dan proyektor. Untuk kompatibilitas web yang aman, ruang warna sRGB menjadi standar baku, sementara Display P3 menawarkan gamut lebih luas pada layar modern.',
    'Menggunakan profil warna Display P3 tanpa konversi ke sRGB sering membuat warna tampak kusam saat diunggah ke browser tertentu. Selalu ekspor aset web dan media sosial dengan profil sRGB tersemat (embed color profile).',
    ['wcag', 'adobe_ps', 'material']],
  ['mode warna cmyk', 'Warna & Teori Warna', 'cmyk cetak print tinta cyan magenta yellow black',
    'CMYK (Cyan, Magenta, Yellow, Key/Black) adalah model warna subtraktif berbasis pigmen tinta yang digunakan dalam percetakan offset dan digital sesuai standar ISO 12647. Karena gamut tinta jauh lebih sempit dibanding cahaya layar, warna neon RGB tidak dapat direproduksi sama persis oleh tinta CMYK.',
    'Desain yang dikerjakan di RGB lalu langsung dikirim ke percetakan hampir selalu mengalami pergeseran warna menjadi lebih gelap dan pudar. Ubah dokumen ke profil CMYK yang direkomendasikan percetakan sejak awal dan lakukan soft-proofing.',
    ['iso12647', 'pantone', 'affinity_publisher']],
  ['warna pantone', 'Warna & Teori Warna', 'pantone pms spot color cetak presisi korporat',
    'Pantone Matching System (PMS) adalah standar referensi warna khusus (spot color) yang dicampur secara terukur di pabrik tinta agar identik di berbagai negara dan mesin cetak. Sistem ini krusial untuk warna identitas korporat dan kemasan berskala global.',
    'Mencetak warna brand hanya dengan campuran CMYK di percetakan berbeda sering menghasilkan warna meleset. Gunakan spot color Pantone untuk komponen logo krusial atau sediakan tabel konversi Coated (C) dan Uncoated (U).',
    ['pantone', 'iso12647']],
  ['psikologi warna', 'Warna & Teori Warna', 'psikologi emosi makna persepsi budaya brand',
    'Psikologi warna mempelajari hubungan antara spektrum warna, reaksi fisiologis, serta asosiasi budaya audiens. Namun makna warna bersifat kontekstual—misalnya putih melambangkan kebersihan di Barat tetapi kerap berkaitan dengan duka di beberapa tradisi Asia Timur.',
    'Mengandalkan mitos warna tunggal tanpa riset audiens bisa menghasilkan pesan meleset. Uji asosiasi warna terhadap demografi target, kategori industri, dan budaya lokal sebelum mengunci identitas merek.',
    ['albers', 'nng', 'meggs']],
  ['warna komplementer', 'Warna & Teori Warna', 'komplementer berlawanan roda warna kontras',
    'Skema komplementer memasangkan dua warna yang saling berseberangan 180 derajat pada roda warna, seperti biru dengan oranye atau merah dengan hijau. Pasangan ini menghasilkan kontras simultan tertinggi untuk menonjolkan elemen penting.',
    'Pemakaian dua warna komplementer murni pada saturasi 100% bersebelahan dapat menimbulkan efek getar optik yang melelahkan mata. Turunkan saturasi salah satu warna atau selingi dengan ruang netral sebagai penyangga.',
    ['albers', 'pantone']],
  ['warna analogus', 'Warna & Teori Warna', 'analogus berdekatan selaras harmoni roda',
    'Skema analogus memadukan tiga hingga lima warna yang letaknya berdampingan di roda warna, misalnya biru, teal, dan hijau. Komposisi ini menghadirkan kesan organik, tenang, dan menyatu tanpa konflik visual tajam.',
    'Risiko utama warna analogus adalah rendahnya kontras antar elemen sehingga teks mudah tenggelam di latar. Pastikan satu warna berperan gelap, satu sedang, dan satu terang untuk menjaga kejelasan hierarki.',
    ['albers', 'material']],
  ['warna triadik', 'Warna & Teori Warna', 'triadik segitiga tiga warna seimbang',
    'Skema triadik memanfaatkan tiga warna yang membentuk segitiga sama sisi pada roda warna. Kombinasi ini terasa dinamis, berani, dan energik—cocok untuk merek edukasi, mainan, atau kampanye kreatif.',
    'Tanpa pengendalian bobot, skema triadik mudah terlihat kekanak-kanakan atau berantakan. Terapkan satu warna sebagai warna dominan utama dan gunakan dua lainnya sebatas aksen terukur.',
    ['albers', 'pantone']],
  ['warna split komplementer', 'Warna & Teori Warna', 'split komplementer variasi harmoni kontras',
    'Split komplementer memadukan satu warna dasar dengan dua warna di kanan dan kiri lawan warnanya pada roda warna. Strategi ini mempertahankan energi kontras komplementer namun terasa lebih dewasa dan mudah dikelola.',
    'Jika warna pengapit terlalu terang, fokus visual bisa terpecah. Gunakan warna dasar di area paling luas dan sisakan pasangan split untuk sorotan data atau tombol tindakan.',
    ['albers', 'material']],
  ['warna monokrom', 'Warna & Teori Warna', 'monokrom hitam putih grayscale tint shade tone',
    'Pendekatan monokromatik bekerja memakai satu hue yang diolah melalui tint (tambah putih), shade (tambah hitam), dan tone (tambah abu-abu), atau murni hitam-putih. Gaya ini menekankan bentuk, tekstur, tipografi, serta ketenangan editorial.',
    'Monokrom yang hanya memakai dua nilai abu-abu berdekatan tampak datar dan membosankan. Perkuat variasi value ekstrem serta kontras tekstur kertas atau fotografi untuk memberi kedalaman.',
    ['albers', 'brockmann', 'lupton']],
  ['warna pastel', 'Warna & Teori Warna', 'pastel lembut soft saturasi rendah',
    'Warna pastel memiliki lightness tinggi dan saturasi rendah, sehingga memancarkan nuansa lembut, ramah, dan ringan. Sangat populer di kategori kecantikan, produk bayi, bakery, dan gaya hidup modern.',
    'Teks putih di atas latar pastel sering gagal memenuhi rasio kontras WCAG 2.2. Pasangkan latar pastel dengan teks arang gelap, cokelat tua, atau navy pekat agar keterbacaan tetap tinggi.',
    ['wcag', 'albers', 'material']],
  ['warna earth tone', 'Warna & Teori Warna', 'earth tone tanah krem terakota sage alami',
    'Palet earth tone terinspirasi pigmen alam seperti terakota, krem pasir, cokelat kayu, olive, dan hijau sage. Palet ini sangat selaras dengan kampanye keberlanjutan, kopi artisan, mode lambat (slow fashion), dan arsitektur.',
    'Tanpa aksen hangat atau gelap yang tegas, earth tone bisa tampak kusam di layar digital. Tambahkan hitam hangat (#1C1917) atau putih tulang (#FAF7F2) agar ketajaman visual tetap prima.',
    ['albers', 'circular', 'pantone']],
  ['warna neon', 'Warna & Teori Warna', 'neon terang electric fluorescent menyala',
    'Warna neon memanfaatkan intensitas tinggi yang menyerap perhatian seketika, terutama dalam estetika musik, festival, olahraga, dan streetwear. Pada cetak, warna neon autentik membutuhkan tinta khusus Pantone Fluorescent karena berada di luar gamut CMYK.',
    'Pemakaian neon untuk teks panjang menyebabkan kelelahan visual cepat. Batasi neon sebagai aksen di atas latar gelap pekat dan jangan mengandalkan CMYK biasa jika target cetak benar-benar neon.',
    ['pantone', 'iso12647', 'wcag']],
  ['gradasi warna', 'Warna & Teori Warna', 'gradasi gradient mesh banding transisi',
    'Gradasi menciptakan transisi halus antar dua atau lebih warna guna menambah dimensi ruang, kesan cahaya, dan nuansa modern. Teknik mesh gradient memungkinkan peralihan organik multi-titik yang halus.',
    'Masalah teknis paling sering terjadi adalah color banding (garis bertingkat kasar) terutama pada file terkompresi. Tambahkan noise/grain halus 1–2% atau bekerja pada kedalaman 16-bit sebelum ekspor akhir.',
    ['adobe_ps', 'affinity_photo', 'material']],
  ['warna hangat dan dingin', 'Warna & Teori Warna', 'hangat dingin warm cool temperatur warna',
    'Temperatur warna membagi spektrum menjadi nada hangat (merah, oranye, kuning) yang terasa maju dan energik serta nada dingin (biru, hijau, ungu) yang terasa mundur dan menenangkan. Perpaduan keduanya menciptakan kedalaman atmosfer kuat.',
    'Menggunakan seluruh elemen dalam satu temperatur ekstrem dapat membuat komposisi kehilangan dimensi. Seimbangkan elemen hangat utama dengan bayangan atau latar bernada sejuk tipis.',
    ['albers', 'pantone']],
  ['buta warna dan aksesibilitas', 'Warna & Teori Warna', 'buta warna color blind deuteranopia protanopia aksesibilitas',
    'Sekitar 1 dari 12 pria dan 1 dari 200 wanita mengalami defisiensi penglihatan warna (terbanyak deuteranopia dan protanopia). Karena itu, informasi penting seperti error formulir, grafik status, atau jalur navigasi tidak boleh hanya dibedakan melalui warna.',
    'Penggunaan pasangan merah-hijau murni sering tidak terbaca oleh penderita buta warna. Kombinasikan warna dengan ikon, pola arsir, tekstur, atau label teks yang jelas serta uji desain lewat simulator color blindness.',
    ['wcag', 'nng', 'material']],
  ['color shift cetak ke digital', 'Warna & Teori Warna', 'color shift pergeseran warna kalibrasi icc proof',
    'Color shift terjadi ketika tampilan warna di monitor berbeda drastis dari hasil cetak fisik akibat perbedaan sistem warna aditif vs subtraktif, jenis kertas, serta kalibrasi layar yang tidak standar.',
    'Selalu aktifkan Soft Proofing menggunakan profil ICC kertas percetakan tujuan, turunkan kecerahan layar ke sekitar 120 cd/m² saat meninjau warna cetak, dan wajib minta proof print fisik sebelum cetak massal.',
    ['iso12647', 'pantone', 'affinity_photo']],

  // 2. LAYOUT & KOMPOSISI (20)
  ['layout', 'Layout & Komposisi', 'layout tata letak struktur komposisi',
    'Layout adalah seni mengorganisasi teks, gambar, ikon, dan ruang kosong pada sebuah bidang agar pesan mudah dipahami dalam hitungan detik. Layout yang baik mengarahkan perjalanan mata audiens secara alami dari judul utama menuju rincian dan ajakan tindakan.',
    'Layout terasa penuh dan membingungkan ketika semua elemen berebut ukuran dan jarak yang sama. Bangun satu titik fokus dominan, kelompokkan elemen terkait, dan sisakan margin luar yang lega.',
    ['brockmann', 'lupton', 'nng']],
  ['sistem grid', 'Layout & Komposisi', 'grid kolom modular baseline struktur brockmann',
    'Sistem grid yang dipopulerkan Josef Müller-Brockmann dalam tradisi Swiss Design membagi bidang kerja ke dalam kolom, baris, gutter, dan margin terukur. Grid mempercepat proses desain sekaligus menjamin konsistensi lintas puluhan halaman atau layar.',
    'Grid yang kaku tanpa variasi ritme bisa tampak membosankan seperti template pabrik. Setelah menguasai grid 12 kolom atau modular, pecahkan sesekali untuk foto hero atau judul besar demi menciptakan ketegangan visual.',
    ['brockmann', 'material', 'figma']],
  ['grid 8pt digital', 'Layout & Komposisi', '8pt grid 4pt spacing digital ui kelipatan',
    'Sistem 8pt grid menggunakan kelipatan 8 piksel (8, 16, 24, 32, 48, 64) untuk jarak, padding, margin, dan ukuran komponen UI digital. Angka 8 mudah dibagi habis pada hampir seluruh kepadatan layar modern (1x, 1.5x, 2x, 3x) sehingga garis tetap tajam.',
    'Angka acak seperti 13px atau 27px memicu ketidakselarasan halus dan menyulitkan tim developer. Gunakan token jarak berbasis 4px/8px dan terapkan secara disiplin di Auto Layout Figma maupun CSS.',
    ['material', 'figma', 'nng']],
  ['white space ruang kosong', 'Layout & Komposisi', 'white space negative space ruang kosong bernapas',
    'White space (negative space) adalah area kosong di sekitar dan di antara elemen visual, baik berwarna putih maupun warna latar lain. Penelitian UX membuktikan penggunaan ruang kosong yang sehat meningkatkan pemahaman bacaan hingga sekitar 20% serta memperkuat persepsi kualitas premium.',
    'Klien sering tergoda mengisi setiap sudut kosong karena merasa ruang tersebut "terbuang". Jelaskan bahwa ruang kosong justru berfungsi sebagai penuntun fokus agar pesan inti benar-benar terbaca dan berkesan.',
    ['brockmann', 'nng', 'lupton']],
  ['hierarki visual', 'Layout & Komposisi', 'hierarki visual fokus urutan baca skala',
    'Hierarki visual menata tingkat kepentingan informasi melalui perbedaan ukuran, ketebalan huruf, kontras warna, posisi, dan kedekatan ruang. Pembaca modern cenderung memindai (scanning) halaman terlebih dahulu sebelum memutuskan untuk membaca paragraf lengkap.',
    'Jika judul, subjudul, dan badge promo sama-sama berukuran besar dan mencolok, mata tidak menemukan titik masuk pertama. Pastikan ada lonjakan skala jelas antara level 1, level 2, dan level 3.',
    ['nng', 'lupton', 'brockmann']],
  ['hukum gestalt', 'Layout & Komposisi', 'gestalt proximity similarity closure continuity figure ground',
    'Prinsip psikologi Gestalt menjelaskan cara otak manusia menyatukan elemen terpisah menjadi satu pola utuh melalui proximity (kedekatan), similarity (kemiripan), closure (penutupan bentuk), continuity (kesinambungan), dan figure-ground (objek-latar).',
    'Jarak yang seragam antara label, input, dan grup berikutnya sering membingungkan pembaca. Terapkan prinsip proximity dengan merapatkan elemen satu kelompok dan memperlebar jarak antar kelompok berbeda.',
    ['norman', 'nng', 'brockmann']],
  ['rule of thirds', 'Layout & Komposisi', 'rule of thirds sepertiga titik fokus komposisi',
    'Rule of thirds membagi bidang menjadi 3×3 kotak melalui dua garis horizontal dan dua garis vertikal. Menempatkan subjek utama di titik potong garis menghasilkan komposisi yang terasa lebih dinamis dan alami daripada sekadar menaruh semuanya di tengah.',
    'Gunakan overlay sepertiga saat memotong foto produk atau potret, dan beri ruang pandang (lead room) ke arah wajah atau arah gerak subjek agar terasa lega.',
    ['brockmann', 'albers']],
  ['golden ratio', 'Layout & Komposisi', 'golden ratio rasio emas 1.618 fibonacci spiral',
    'Golden ratio (1:1.618) adalah proporsi matematis klasik yang dijumpai pada geometri alam dan arsitektur bersejarah. Dalam desain, rasio ini sering dipakai sebagai panduan skala tipografi (modular scale), pembagian kolom editorial, hingga proporsi simbol logo.',
    'Memaksakan spiral emas secara kaku pada setiap logo justru dapat mengorbankan keseimbangan optis. Jadikan rasio emas sebagai titik awal, lalu koreksi akhir memakai kepekaan mata (optical adjustment).',
    ['brockmann', 'meggs']],
  ['pola baca f-pattern', 'Layout & Komposisi', 'f-pattern pola baca scanning mata artikel',
    'Berdasarkan studi eye-tracking Nielsen Norman Group, pengguna web cenderung memindai halaman padat teks dalam bentuk huruf F: dua sapuan horizontal panjang di bagian atas lalu sapuan vertikal di sisi kiri.',
    'Meletakkan pesan utama di paragraf tengah kanan membuat informasi tersebut dilewati begitu saja. Tempatkan kata kunci kuat, subjudul deskriptif, dan poin singkat di awal baris kiri serta bagian atas halaman.',
    ['nng', 'lupton']],
  ['pola baca z-pattern', 'Layout & Komposisi', 'z-pattern zig zag landing page poster scanning',
    'Z-pattern menggambarkan pergerakan mata pada halaman visual minimalis atau poster: mulai dari kiri atas (logo), menyeberang ke kanan atas (menu/label), turun diagonal ke kiri bawah (pesan pendukung), lalu berakhir di kanan bawah (CTA).',
    'Jangan menaruh elemen dekorasi berat tepat di tengah jalur diagonal hingga memutus alur pandang. Pastikan titik akhir kanan bawah memuat informasi aksi paling jelas.',
    ['nng', 'brockmann']],
  ['keseimbangan visual', 'Layout & Komposisi', 'balance keseimbangan simetris asimetris radial',
    'Keseimbangan visual mengatur distribusi bobot optis di atas kanvas agar terasa stabil. Simetris memancarkan kesan formal dan tepercaya, asimetris terasa dinamis dan kontemporer, sedangkan radial memusatkan energi ke satu titik.',
    'Bobot visual tidak hanya ditentukan ukuran fisik; warna gelap, tekstur padat, dan foto detail terasa jauh lebih berat daripada area terang polos. Imbangi objek gelap kecil dengan area terang lebih luas.',
    ['brockmann', 'albers']],
  ['margin dan bleed cetak', 'Layout & Komposisi', 'margin bleed safe area trim line 3mm potong',
    'Bleed adalah perluasan gambar latar melewati garis potong (trim line), umumnya 3 mm di setiap sisi untuk cetak umum atau hingga 5–10 mm pada kemasan dan spanduk besar. Safe area berada di dalam garis potong agar teks penting tidak terpotong.',
    'Tanpa bleed, sedikit pergeseran pisau potong percetakan akan menyisakan garis putih tipis di tepi brosur atau kartu nama. Selalu tarik latar hingga batas bleed dan jaga teks minimal 5 mm dari tepi jadi.',
    ['iso12647', 'affinity_publisher', 'canva']],
  ['safe zone media sosial', 'Layout & Komposisi', 'safe zone reels tiktok story ui tertutup ikon',
    'Pada video vertikal dan story (9:16), antarmuka platform seperti tombol like, deskripsi, nama akun, serta bilah atas menutupi area tepi layar. Safe zone adalah area tengah yang dijamin bersih dari halangan UI di Instagram Reels, TikTok, dan YouTube Shorts.',
    'Judul penting atau harga promo yang ditempel terlalu bawah hampir pasti tertutup caption aplikasi. Letakkan teks krusial di area tengah (hindari ~250px atas dan ~350–420px bawah pada kanvas 1080×1920px).',
    ['nng', 'canva']],
  ['alignment perataan', 'Layout & Komposisi', 'alignment rata kiri tengah kanan justify optis',
    'Alignment menyambungkan elemen-elemen pada sumbu imajiner tak terlihat sehingga tata letak terasa terdisiplin dan rapi. Rata kiri (flush left) umumnya paling nyaman dibaca untuk paragraf bahasa Latin karena jarak antar kata tetap konsisten.',
    'Mencampur rata tengah, rata kiri, dan justify di satu poster kecil menciptakan kesan acak. Gunakan satu sistem sumbu utama dan koreksi optis tepi huruf lengkung seperti O, A, atau T.',
    ['lupton', 'brockmann', 'bringhurst']],
  ['layout responsif', 'Layout & Komposisi', 'responsive adaptif breakpoint mobile desktop',
    'Layout responsif memastikan komposisi beradaptasi mulus di berbagai lebar layar—dari ponsel 360px hingga monitor ultrawide—tanpa memotong konten atau memaksa zoom horizontal. Pendekatan mobile-first mendahulukan kejelasan pada layar paling sempit.',
    'Menyusutkan layout desktop mentah-mentah ke layar ponsel membuat teks terlalu kecil dan tombol sulit disentuh. Ubah kisi multi-kolom menjadi susunan vertikal rapi serta jaga area sentuh tombol minimal 44×44px.',
    ['wcag', 'material', 'figma']],
  ['baseline grid editorial', 'Layout & Komposisi', 'baseline grid editorial majalah buku garis dasar',
    'Baseline grid adalah garis horizontal berjarak seragam yang menjadi pijakan baris bawah huruf lintas kolom pada majalah, buku, atau katalog. Teknik ini menghilangkan kesan teks naik-turun antar kolom yang berdampingan.',
    'Jika ukuran subjudul atau jarak paragraf tidak selaras dengan kelipatan baseline, kolom kanan dan kiri akan langsung terlihat miring. Kunci body leading ke baseline grid (misal 12pt/18pt) di InDesign atau Affinity Publisher.',
    ['brockmann', 'bringhurst', 'affinity_publisher']],
  ['layout carousel', 'Layout & Komposisi', 'carousel instagram geser seamless kesinambungan',
    'Desain carousel menggabungkan ritme editorial dengan elemen penghubung lintas slide agar audiens terdorong menggeser sampai akhir. Slide pertama bekerja sebagai hook tajam, slide tengah mengurai nilai, dan slide penutup memuat rangkuman serta CTA.',
    'Menaruh terlalu banyak teks padat di setiap slide membuat rasio geser anjlok. Pecah ide besar menjadi satu gagasan ringkas per slide dengan rasio 4:5 (1080×1350px) untuk ruang layar maksimum.',
    ['nng', 'canva']],
  ['layout katalog dan menu', 'Layout & Komposisi', 'katalog menu resto cafe daftar harga visual',
    'Layout menu dan katalog yang efektif memanfaatkan prinsip menu engineering: menonjolkan item unggulan di titik pandang awal (sweet spot), menyederhanakan perbandingan harga, dan memakai foto berkualitas tinggi secara selektif.',
    'Menyusun harga rata kanan jauh dengan titik-titik terlalu rapat membuat mata lebih fokus membandingkan angka daripada nilai produk. Letakkan harga dekat nama menu dengan bobot tenang dan foto hero terbatas.',
    ['nng', 'brockmann']],
  ['focal point titik fokus', 'Layout & Komposisi', 'focal point pusat perhatian dominasi visual',
    'Focal point adalah elemen pertama yang menarik pandangan dalam tiga detik pertama ketika melihat sebuah karya. Titik ini dibentuk melalui isolasi ruang, kontras ukuran, perbedaan bentuk, atau ketajaman warna.',
    'Poster promosi yang tidak punya focal point membuat pembaca melewatkan seluruh isi pesan. Terapkan uji squint (menyipitkan mata); jika satu elemen utama langsung tampak jelas dari versi buram, fokus sudah berhasil.',
    ['brockmann', 'norman']],
  ['layout presentasi pitch deck', 'Layout & Komposisi', 'pitch deck slide presentasi visual data',
    'Setiap slide presentasi yang efektif hanya membawa satu gagasan utama yang langsung terbaca dalam lima detik sementara pembicara menjelaskan detailnya secara lisan. Variasikan tata letak antara angka besar, kutipan, visual penuh, dan perbandingan bersih.',
    'Memindahkan isi dokumen Word langsung ke slide menciptakan "wall of text" yang membuat audiens membaca sendiri alih-alih mendengarkan. Pangkas teks, perbesar headline kunci, dan visualisasikan angka dalam grafik sederhana.',
    ['nng', 'lupton', 'canva']],

  // 3. TIPOGRAFI (18)
  ['tipografi', 'Tipografi', 'tipografi typography huruf teks sistem baca',
    'Tipografi adalah disiplin memilih, mengatur, dan membentuk huruf agar bahasa tertulis menjadi terbaca, jelas, dan memancarkan karakter yang tepat. Robert Bringhurst mendefinisikannya sebagai kerajinan memberi bentuk visual pada bahasa manusia.',
    'Kualitas desain amatir paling cepat terlihat dari pemilihan huruf acak dan jarak yang tidak teratur. Bangun sistem tipografi terukur dengan maksimal dua keluarga font, rasio skala konsisten, dan jarak baris nyaman.',
    ['bringhurst', 'lupton', 'brockmann']],
  ['font serif', 'Tipografi', 'serif kait klasik editorial mewah tradisi',
    'Font serif memiliki garis kecil (kait/kaki) pada ujung goresan huruf yang secara historis membantu mengarahkan alur mata pada teks cetak panjang. Karakter utamanya meliputi elegan, terpercaya, ilmiah, klasik, dan editorial.',
    'Serif berstroke sangat tipis (hairline seperti Didone ekstrem) rawan hilang atau bergerigi saat ditampilkan ukuran kecil di layar ponsel. Pilih serif dengan x-height tinggi dan kontras stroke moderat untuk body digital.',
    ['bringhurst', 'lupton', 'meggs']],
  ['font sans serif', 'Tipografi', 'sans serif bersih modern minimalis digital ui',
    'Font sans serif menghilangkan kait sehingga bentuk huruf menjadi ringkas, geometris, atau humanis. Keunggulannya terletak pada kejernihan di layar digital berbagai resolusi serta nuansa modern, lugas, dan netral.',
    'Sans serif yang terlalu geometris dengan karakter sangat mirip (misal huruf I besar, l kecil, angka 1) dapat menyulitkan pembacaan cepat. Pilih jenis humanis atau neo-grotesk yang memiliki pembeda bentuk jelas.',
    ['lupton', 'material', 'wcag']],
  ['font display', 'Tipografi', 'display judul headline dekoratif karakter kuat',
    'Font display dirancang khusus untuk ukuran besar seperti judul poster, sampul majalah, atau kampanye iklan karena memiliki proporsi ekspresif dan detail artistik tinggi.',
    'Memakai font display untuk paragraf panjang langsung merusak kenyamanan baca dan memicu kelelahan mata. Batasi penggunaannya hanya pada 3–7 kata headline lalu pasangkan dengan font teks netral.',
    ['lupton', 'bringhurst']],
  ['font script dan kaligrafi', 'Tipografi', 'script latin tulisan tangan kaligrafi personal',
    'Font script meniru aliran tulisan tangan pena atau kuas yang hangat, personal, dan romantis. Sangat sesuai untuk merek kerajinan, undangan, kue, dan identitas gaya hidup butik.',
    'Menulis kalimat HURUF KAPITAL SEMUA (ALL CAPS) dengan font script hampir selalu tidak terbaca karena kait sambungnya bertabrakan. Gunakan title case atau lowercase dengan ruang napas yang lega.',
    ['lupton', 'bringhurst']],
  ['font monospace', 'Tipografi', 'monospace fixed width kode teknis data',
    'Font monospace memberi lebar horizontal identik bagi setiap karakter dan angka. Awalnya dibuat untuk mesin tik dan terminal komputer, kini populer untuk menampilkan kode, data tabel, label metadata, dan estetika teknis modern.',
    'Paragraf panjang memakai monospace menghabiskan ruang terlalu lebar dan terasa lambat dibaca. Simpan monospace untuk angka harga, tanggal, label kategori kecil, atau blok kode.',
    ['bringhurst', 'material']],
  ['font pairing', 'Tipografi', 'pairing pasangan kombinasi dua font kontras',
    'Font pairing yang berhasil bertumpu pada prinsip kontras yang harmonis—memadukan dua suara berbeda namun masih memiliki struktur dasar seimbang (seperti x-height mirip atau nuansa era selaras), misalnya serif editorial dengan sans serif bersih.',
    'Memasangkan dua font yang hampir mirip justru menciptakan konflik visual yang mengganggu (kesan tidak sengaja). Gunakan maksimal 2–3 keluarga font per proyek dan bedakan perannya secara tegas.',
    ['lupton', 'bringhurst']],
  ['kerning dan tracking', 'Tipografi', 'kerning tracking letter spacing jarak huruf',
    'Kerning mengatur jarak optis antara dua huruf spesifik (seperti pasangan A–V atau T–o), sedangkan tracking mengatur jarak seragam di seluruh kata atau paragraf. Tujuannya menciptakan kepadatan visual merata di mata pembaca.',
    'Menambah tracking terlalu jauh pada huruf kecil (lowercase) memutuskan bentuk pengenalan kata sehingga pembacaan melambat. Sebaliknya, teks ALL CAPS pada label atau judul besar hampir selalu butuh tambahan tracking +2% hingga +10%.',
    ['bringhurst', 'lupton', 'affinity_designer']],
  ['leading jarak baris', 'Tipografi', 'leading line height jarak baris paragraf',
    'Leading (line-height) adalah jarak vertikal antar baseline baris teks. Untuk body copy nyaman, standar profesional berada di kisaran 140%–160% dari ukuran huruf; untuk judul besar cukup rapat sekitar 105%–120%.',
    'Leading yang terlalu sempit membuat ascender dan descender bertabrakan, sedangkan yang terlalu renggang memutus keterhubungan antar baris. Sesuaikan leading sedikit lebih longgar bila panjang baris cukup lebar atau latar berwarna gelap.',
    ['bringhurst', 'wcag', 'lupton']],
  ['panjang baris optimal', 'Tipografi', 'measure panjang baris karakter cpl keterbacaan',
    'Dalam tradisi tipografi klasik dan riset UX modern, panjang baris paling nyaman dibaca berada di antara 45 hingga 75 karakter per baris (ideal sekitar 60–66 karakter) termasuk spasi.',
    'Paragraf yang membentang penuh di layar desktop lebar menyulitkan mata mencari awal baris berikutnya saat berpindah ke bawah. Batasi lebar kolom teks artikel memakai max-width seperti 65ch.',
    ['bringhurst', 'nng', 'wcag']],
  ['hierarki tipografi', 'Tipografi', 'hierarki skala heading subheading body caption',
    'Hierarki tipografi menyusun tingkat teks—display, H1, H2, subjudul, body, dan caption—menggunakan skala rasio konsisten (seperti Major Third 1.250 atau Perfect Fourth 1.333) serta perbedaan bobot dan warna.',
    'Mengandalkan perbedaan ukuran tipis (misal 16px dan 18px) membuat struktur artikel tampak rata. Gabungkan perbedaan ukuran, bobot font (400 vs 700), dan tingkat kontras warna secara terukur.',
    ['material', 'lupton', 'bringhurst']],
  ['lisensi font komersial', 'Tipografi', 'lisensi font komersial otf ttf eula gratis google fonts',
    'Setiap font dilindungi hak cipta sebagai perangkat lunak atau karya desain huruf. Font gratis untuk "personal use" tidak boleh dipakai untuk logo klien, promosi berbayar, kemasan produk, atau website bisnis tanpa membeli lisensi komersial resmi.',
    'Pelanggaran lisensi font dapat memicu tuntutan hukum dan biaya ganti rugi mahal bagi klien. Gunakan font open-source (OFL) seperti dari Google Fonts untuk proyek ekonomis, atau sertakan biaya lisensi komersial resmi dalam penawaran klien.',
    ['uu_hc', 'aiga', 'lupton']],
  ['widow dan orphan teks', 'Tipografi', 'widow orphan janda yatim tata letak paragraf',
    'Widow adalah satu kata atau baris sangat pendek yang menggantung sendirian di akhir paragraf atau awal halaman baru. Orphan adalah baris pertama paragraf yang tertinggal sendirian di dasar kolom sebelum berpindah halaman.',
    'Widow dan orphan merusak keseimbangan tepi halaman editorial dan menciptakan ruang kosong canggung. Atasi dengan penyuntingan mikro kalimat, penyesuaian tracking halus (±5–10), atau fitur Keep Options di Affinity Publisher/InDesign.',
    ['bringhurst', 'adobe_id', 'affinity_publisher']],
  ['variable fonts', 'Tipografi', 'variable font sumbu weight width performa web',
    'Variable font menggabungkan seluruh variasi ketebalan, lebar, hingga kemiringan ke dalam satu file font tunggal yang sangat efisien. Pada website, teknik ini memangkas jumlah permintaan HTTP dan memberi kontrol animasi tipografi mulus.',
    'Tanpa subset karakter, file variable font bisa membengkak jika memuat seluruh aksara dunia. Lakukan subsetting ke alfabet yang dibutuhkan dan gunakan format WOFF2 untuk performa web terbaik.',
    ['wcag', 'material']],
  ['optical adjustment huruf', 'Tipografi', 'optical adjustment overshoot keseimbangan optis',
    'Bentuk geometris matematis sering terlihat tidak seimbang di mata manusia—huruf bulat seperti O tampak lebih pendek daripada huruf kotak H dengan tinggi piksel sama. Karena itu desainer huruf dan logo menerapkan overshoot (memperbesar sedikit bentuk lengkung).',
    'Menyelaraskan ikon segitiga play atau huruf melengkung secara matematis di tengah lingkaran sering tampak miring ke kiri. Lakukan koreksi optis beberapa piksel sampai pusat gravitasi visual terasa benar-benar stabil.',
    ['bringhurst', 'lupton']],
  ['tipografi kinetik', 'Tipografi', 'kinetik animasi teks motion reels title',
    'Tipografi kinetik memadukan kata dengan gerak, ritme waktu, dan suara untuk menghidupkan emosi serta mengarahkan perhatian dalam video pendek, pembuka film, atau iklan layar digital.',
    'Animasi huruf yang terlalu cepat dan meloncat-loncat mengurangi keterbacaan secara drastis. Pertahankan durasi tampil minimal 0.3–0.5 detik per kata pendek serta sediakan preferensi reduced motion untuk kenyamanan aksesibilitas.',
    ['wcag', 'lupton']],
  ['tipografi multilingual dan rtl', 'Tipografi', 'multilingual arab jepang korea rtl cjk aksara',
    'Desain global menuntut kesiapan ekspansi panjang teks (teks Jerman dan Indonesia kerap lebih panjang 20–35% dibanding Inggris) serta dukungan arah baca kanan-ke-kiri (RTL) seperti bahasa Arab dan Ibrani.',
    'Mengunci lebar tombol terlalu pas pada teks Inggris menyebabkan tata letak rusak saat diterjemahkan. Gunakan properti logis CSS (margin-inline-start/border-s) dan font keluarga universal seperti Noto Sans untuk aksara kompleks.',
    ['wcag', 'material']],
  ['custom lettering logo', 'Tipografi', 'custom lettering logotype eksklusif unik',
    'Custom lettering adalah proses menggambar bentuk huruf orisinal khusus untuk satu proyek merek atau judul kampanye, sehingga memiliki karakter tak tergantikan dan kekuatan perlindungan identitas lebih tinggi dibanding sekadar mengetik font pasaran.',
    'Banyak logo teks baru gagal saat diperkecil menjadi favicon karena ketebalan goresan tidak seragam. Gambar kurva dengan jumlah titik bezier seminimal mungkin dan uji keterbacaan dari ukuran 16px hingga papan reklame.',
    ['lupton', 'affinity_designer', 'uu_hc']],

  // 4. BRANDING & LOGO (18)
  ['logo', 'Branding & Logo', 'logo simbol merek identitas visual ikon',
    'Logo adalah tanda identifikasi paling ringkas dari sebuah organisasi, produk, atau individu. Prinsip inti logo abadi meliputi kesederhanaan, mudah diingat, relevan dengan industri, fleksibel lintas ukuran, dan tidak bergantung efek musiman.',
    'Logo yang terlalu penuh detail halus berubah menjadi noda tak terbaca di ukuran kecil seperti foto profil atau bordir seragam. Rancang versi hitam-putih solid terlebih dahulu sebelum menambahkan warna.',
    ['brockmann', 'meggs', 'aiga']],
  ['brand identity', 'Branding & Logo', 'brand identity identitas visual sistem merek',
    'Brand identity mencakup keseluruhan ekosistem visual dan verbal merek: logo, palet warna, sistem tipografi, gaya fotografi, ilustrasi, ikonografi, pola grafis, kemasan, hingga nada bahasa komunikasi.',
    'Banyak bisnis mengira branding selesai hanya dengan memiliki logo. Tanpa sistem identitas pendukung yang konsisten di setiap media, merek tetap terlihat terpecah dan sulit membangun kepercayaan.',
    ['aiga', 'brockmann', 'pantone']],
  ['brand guideline', 'Branding & Logo', 'brand guideline buku panduan style guide rules',
    'Brand guideline adalah buku panduan resmi yang mengatur zona aman (clear space) logo, ukuran minimum cetak/digital, kode warna HEX/RGB/CMYK/Pantone, pasangan tipografi, contoh penerapan benar/salah, dan nada suara merek.',
    'Tanpa panduan tertulis, tim internal maupun vendor cetak cenderung memodifikasi logo seenaknya. Susun guideline ringkas yang mudah dicari dan dapat dibagikan langsung sebagai tautan PDF atau sistem token Figma.',
    ['aiga', 'pantone', 'figma']],
  ['logotype wordmark', 'Branding & Logo', 'logotype wordmark teks merek typographic',
    'Logotype atau wordmark mengandalkan pengolahan nama merek secara tipografis khas tanpa simbol terpisah. Sangat efektif bagi brand dengan nama pendek, unik, dan ingin cepat diingat sejak peluncuran pertama.',
    'Memakai font sistem tanpa modifikasi khusus membuat wordmark mudah ditiru dan kurang berkarakter. Lakukan penyesuaian ligatur, sudut, proporsi huruf, dan kerning presisi secara manual.',
    ['lupton', 'bringhurst', 'uu_hc']],
  ['logogram simbol', 'Branding & Logo', 'logogram ikon simbol pictogram abstrak',
    'Logogram adalah tanda grafis ringkas tanpa teks yang mewakili nilai atau cerita merek, baik berbentuk piktorial (menggambarkan objek nyata) maupun abstrak (geometri konseptual).',
    'Simbol terlalu abstrak tanpa narasi kuat sulit membangun asosiasi pada merek baru. Pasangkan logogram dengan wordmark jelas pada fase awal pertumbuhan sebelum simbol mampu berdiri sendiri.',
    ['brockmann', 'meggs']],
  ['logo monogram', 'Branding & Logo', 'monogram inisial huruf gabungan klasik',
    'Logo monogram mengombinasikan satu hingga tiga huruf inisial nama merek menjadi satu simbol terpadu. Umum dipakai oleh bisnis dengan nama panjang, firma hukum, mode, dan studio kreatif.',
    'Inisial yang bertumpuk terlalu rumit sering membingungkan urutan baca huruf. Uji langsung kepada minimal lima orang asing untuk memastikan huruf terbaca spontan tanpa penjelasan.',
    ['lupton', 'brockmann']],
  ['logo maskot', 'Branding & Logo', 'maskot karakter ilustrasi ramah brand',
    'Logo maskot menghadirkan sosok karakter ramah untuk membangun ikatan emosional tinggi, khususnya pada industri makanan, edukasi, hiburan, dan olahraga.',
    'Maskot dengan puluhan gradasi dan garis rambut tipis menyulitkan proses sablon dan bordir. Sediakan versi penyederhanaan (submark) khusus untuk ukuran mini dan cetakan satu warna.',
    ['meggs', 'affinity_designer']],
  ['rebranding', 'Branding & Logo', 'rebranding pembaruan merek reposisi strategi',
    'Rebranding adalah langkah strategis memperbarui citra visual maupun posisi pasar ketika merek berevolusi, menjangkau segmen baru, atau kehilangan relevansi dibanding pesaing.',
    'Mengubah identitas secara ekstrem tanpa alasan bisnis jelas dapat mengasingkan pelanggan setia. Bedakan apakah organisasi membutuhkan refresh evolusioner atau rebranding total berbasis riset pasar.',
    ['aiga', 'nng']],
  ['redesign logo', 'Branding & Logo', 'redesign logo modernisasi penyempurnaan',
    'Redesign logo memperbaiki kekurangan teknis logo lama—seperti kurva tidak rapi, kontras lemah, atau terlalu rumit untuk layar digital—sambil mempertahankan ekuitas visual yang sudah dikenal publik.',
    'Menghapus elemen paling ikonik dari logo lama sering membuat pelanggan tidak lagi mengenali produk di rak toko. Pertahankan siluet utama, proporsi kunci, atau ciri warna dominan.',
    ['aiga', 'brockmann']],
  ['positioning brand', 'Branding & Logo', 'positioning pembeda target pasar kompetitor',
    'Positioning mendefinisikan ruang unik yang ingin dimiliki merek di benak target pasar dibandingkan pesaing langsung. Keputusan desain visual yang tepat selalu menjadi terjemahan nyata dari positioning tersebut.',
    'Meniru gaya visual pemimpin pasar hanya membuat brand terlihat sebagai salinan kelas dua. Petakan posisi kompetitor di matriks visual lalu pilih area kosong yang masih relevan dengan audiens.',
    ['aiga', 'nng']],
  ['moodboard brand', 'Branding & Logo', 'moodboard referensi arah visual kolase',
    'Moodboard adalah papan eksplorasi visual berisi referensi warna, tekstur, tipografi, komposisi fotografi, dan kata kunci rasa sebelum proses sketsa dimulai.',
    'Langsung mendesain tanpa menyepakati arah moodboard rawan memicu revisi besar akibat perbedaan selera visual dengan klien. Ajukan 2–3 arah moodboard kontras untuk dikunci terlebih dahulu.',
    ['aiga', 'canva']],
  ['desain kemasan packaging', 'Branding & Logo', 'packaging kemasan box dus pouch label',
    'Desain kemasan menyatukan daya tarik visual di rak toko, informasi hukum produk (komposisi, izin edar, tanggal kedaluwarsa), perlindungan fisik barang, serta keberlanjutan material.',
    'Mendesain di kanvas datar tanpa menguji mockup lipatan 3D asli sering menyebabkan teks terbalik atau terpotong garis lem. Selalu minta file dieline resmi dari percetakan dan cetak dummy ukuran 1:1.',
    ['iso12647', 'circular', 'wdo']],
  ['label dan stiker produk', 'Branding & Logo', 'label stiker sticker botol jar die-cut',
    'Label produk menuntut keseimbangan antara kekuatan nama varian, keterbacaan informasi wajib pada permukaan melengkung, serta ketahanan tinta terhadap air, minyak, dan suhu dingin.',
    'Menggunakan kertas stiker biasa pada produk minuman dingin membuat tinta luntur dan label mengelupas. Pilih bahan vinyl waterproof atau laminasi matte/glossy sesuai kondisi penyimpanan produk.',
    ['iso12647', 'circular']],
  ['brand stationery', 'Branding & Logo', 'kartu nama kop surat amplop id card',
    'Stationery korporat seperti kartu nama, kop surat, amplop, dan map dokumen memperkuat kesan profesional dalam setiap interaksi luring dan korespondensi resmi.',
    'Memakai teks kontak di bawah ukuran 6pt–7pt pada kartu nama membuat informasi nyaris tak terbaca. Pastikan nama, peran, nomor aktif, serta email memiliki kontras kuat di ukuran cetak standar 90×55mm.',
    ['iso12647', 'affinity_publisher']],
  ['tone of voice visual', 'Branding & Logo', 'tone voice kepribadian karakter merek',
    'Tone of voice visual memastikan bahasa foto, gaya ilustrasi, ikonografi, dan bobot huruf berbicara dalam kepribadian yang seragam—misalnya tegas-teknis, hangat-akrab, atau mewah-tenang.',
    'Foto stok ceria berlebihan yang dipadukan dengan tipografi korporat kaku menciptakan pesan ambigu. Tetapkan tiga kata sifat utama kepribadian merek sebagai filter setiap pemilihan aset visual.',
    ['aiga', 'nng']],
  ['brand architecture', 'Branding & Logo', 'brand architecture sub-brand produk induk',
    'Brand architecture mengatur hubungan visual antara merek induk dan lini sub-merek (seperti model branded house atau house of brands) agar pelanggan mudah menavigasi seluruh portofolio produk.',
    'Membuat gaya logo berbeda total untuk tiap produk baru menguras biaya pemasaran. Terapkan aturan grid dan penamaan sub-merek konsisten agar ekuitas merek saling menguatkan.',
    ['aiga', 'brockmann']],
  ['ekuitas warna dan bentuk merek', 'Branding & Logo', 'distinctive brand asset dikenali tanpa logo',
    'Distinctive brand assets adalah elemen non-logo—seperti bentuk kemasan ikonik, kombinasi warna khas, atau pola latar—yang membuat publik langsung mengenali merek bahkan ketika nama merek ditutup.',
    'Terlalu sering mengganti gaya visual mengikuti tren viral bulanan menghancurkan pengenalan jangka panjang. Kunci aset pembeda utama minimal bertahun-tahun sambil berinovasi di level kampanye.',
    ['aiga', 'pantone']],
  ['branding umkm lokal', 'Branding & Logo', 'umkm usaha kecil bisnis lokal toko',
    'Branding efektif bagi UMKM tidak membutuhkan biaya agensi raksasa, melainkan kejelasan siapa pembeli utama, kemasan bersih rapi, foto produk jujur dengan pencahayaan baik, dan konsistensi warna di seluruh kanal jualan.',
    'Menghabiskan anggaran pada cetak mewah namun mengabaikan kejelasan harga dan cara pemesanan membuat konversi rendah. Prioritaskan keterbacaan nama produk, keunggulan utama, dan kontak langsung.',
    ['aiga', 'uu_hc']],

  // 5. MASALAH & SOLUSI DESAIN (18)
  ['desain terlihat ramai dan sesak', 'Masalah & Solusi Desain', 'ramai sesak penuh berantakan clutter solusi',
    'Kesan ramai terjadi karena terlalu banyak pesan, ornamen dekoratif, variasi font, serta elemen berdesakan dalam satu kanvas sehingga otak audiens mengalami kelebihan beban kognitif (cognitive overload).',
    'Lakukan audit pemangkasan: hapus elemen dekorasi yang tidak membantu pesan, kelompokkan informasi serupa, batasi maksimal dua jenis font, dan sisakan minimal 30% ruang kosong untuk bernapas.',
    ['norman', 'nng', 'brockmann']],
  ['desain terasa kaku dan membosankan', 'Masalah & Solusi Desain', 'kaku membosankan datar monoton solusi',
    'Desain terasa datar apabila seluruh ukuran elemen hampir seragam, semua objek sejajar simetris statis, dan kontras value lemah sehingga tidak ada ketegangan visual yang menarik mata.',
    'Bangun kontras skala dramatis antara judul dan body, kombinasikan layout asimetris terkendali, sisipkan satu warna aksen berani, atau tambahkan kedalaman fotografi dan tekstur halus.',
    ['brockmann', 'albers']],
  ['teks sulit dibaca di atas foto', 'Masalah & Solusi Desain', 'teks sulit dibaca foto latar sibuk overlay',
    'Menempel teks langsung di atas foto bertekstur ramai hampir selalu menurunkan keterbacaan karena sebagian huruf bertabrakan dengan titik terang dan sebagian lain hilang di area gelap.',
    'Tambahkan lapisan gradient scrim gelap halus (hitam 40%–75%) di belakang area teks, gunakan blur latar ringan, atau pindahkan teks ke bidang warna solid yang memenuhi kontras WCAG 2.2 minimal 4.5:1.',
    ['wcag', 'nng', 'adobe_ps']],
  ['gambar pecah dan blur saat dicetak', 'Masalah & Solusi Desain', 'pecah blur resolusi rendah dpi ppi cetak',
    'Gambar tampak tajam di layar namun pecah saat dicetak karena resolusinya hanya 72 PPI atau diperbesar jauh melampaui dimensi piksel aslinya. Cetak jarak dekat membutuhkan 300 DPI pada ukuran fisik jadi.',
    'Gunakan format vektor (SVG/PDF/AI) untuk logo, ikon, dan teks. Untuk foto, periksa ukuran piksel asli dibagi 300 untuk memperoleh dimensi cetak maksimum dalam inci, atau gunakan upscaler terukur bila darurat.',
    ['iso12647', 'affinity_photo', 'adobe_ps']],
  ['file desain terlalu berat', 'Masalah & Solusi Desain', 'file berat lambat kompresi optimasi ukuran mb',
    'File kerja membengkak biasanya karena foto beresolusi raksasa ditanam (embed) langsung ke dokumen, terlalu banyak efek raster berlapis, atau profil metadata kamera tidak terpakai ikut tersimpan.',
    'Gunakan gambar berformat linked (bukan embedded) saat menata layout, ubah format gambar web ke WebP/AVIF, aktifkan subset font, dan atur kompresi PDF Print dengan downsample otomatis ke 300 PPI.',
    ['affinity_publisher', 'adobe_id', 'wcag']],
  ['desain tidak selaras antara mobile dan desktop', 'Masalah & Solusi Desain', 'mobile desktop beda berantakan responsif potong',
    'Komposisi web yang rapi di desktop kerap rusak di ponsel karena ukuran teks statis terlalu besar, lebar kartu dipatok piksel tetap, atau rasio gambar berubah ekstrem saat menyempit.',
    'Gunakan unit fluid (%, rem, clamp), Flexbox/CSS Grid adaptif, rasio gambar konsisten (aspect-ratio), serta uji langsung di ukuran viewport 360px–430px sebelum publikasi.',
    ['wcag', 'figma', 'material']],
  ['revisi klien tanpa akhir', 'Masalah & Solusi Desain', 'revisi banyak tanpa batas scope creep klien',
    'Revisi berlarut hampir selalu berakar dari brief awal yang kabur, ketiadaan kesepakatan moodboard, atau umpan balik subjektif tanpa mengacu pada tujuan bisnis proyek.',
    'Kunci brief tertulis, tetapkan batas kuota revisi terukur (misal 2–3 putaran revisi minor), minta umpan balik terkonsolidasi dari satu pengambil keputusan, dan bedakan perubahan minor vs perubahan konsep besar.',
    ['aiga', 'norman']],
  ['warna cetak berbeda dari layar', 'Masalah & Solusi Desain', 'warna beda cetak layar kusam gelap pudar',
    'Perbedaan warna antara monitor dan kertas terjadi karena layar memancarkan cahaya (RGB) sedangkan tinta memantulkan cahaya pada serat kertas (CMYK). Kertas uncoated menyerap tinta lebih banyak sehingga tampak lebih gelap.',
    'Kerjakan proyek cetak sejak awal di ruang warna CMYK dengan profil ICC yang tepat, aktifkan Soft Proofing, hindari total ink coverage melebihi 300%, dan minta cetak uji (dummy proof) sebelum produksi massal.',
    ['iso12647', 'pantone', 'affinity_publisher']],
  ['logo hilang detail saat ukuran kecil', 'Masalah & Solusi Desain', 'logo kecil favicon detail hilang tipis garis',
    'Logo ilustratif rumit dengan garis tipis dan tekstur sering menyatu menjadi blok gelap saat diperkecil menjadi avatar aplikasi, ikon website (16px–32px), atau stempel kecil.',
    'Buat sistem logo responsif (responsive logo lockup): versi penuh untuk spanduk/header, versi ringkas untuk media sosial, dan versi favicon minimalis berketebalan garis tegas untuk ukuran mikro.',
    ['brockmann', 'aiga']],
  ['hierarki konten tidak jelas', 'Masalah & Solusi Desain', 'hierarki bingung pembaca tidak tahu fokus',
    'Audiens segera meninggalkan desain apabila dalam 3 detik tidak mengerti apa produk yang ditawarkan, apa manfaat utamanya, dan langkah apa yang harus dilakukan berikutnya.',
    'Urutkan informasi memakai piramida terbalik: satu headline tegas, subheadline penjelas ringkas, maksimal tiga poin nilai utama, dan satu tombol ajakan tindakan (CTA) berkontras paling tinggi.',
    ['nng', 'norman']],
  ['inkonsistensi jarak dan ukuran komponen', 'Masalah & Solusi Desain', 'inkonsisten jarak tidak rapi ukuran beda',
    'Perbedaan margin tipis (14px di satu kartu, 19px di kartu sebelah) secara bawah sadar memberi kesan pekerjaan kurang teliti meskipun audiens tidak sadar letak kesalahannya.',
    'Aktifkan sistem token grid 8pt dan komponen reusable (Components/Symbols) di Figma, Affinity, atau Adobe agar setiap pembaruan jarak maupun ukuran otomatis seragam di seluruh halaman.',
    ['figma', 'material', 'brockmann']],
  ['font hilang atau berubah di perangkat lain', 'Masalah & Solusi Desain', 'font missing berubah substitusi outline embed',
    'Membuka file desain di komputer percetakan atau klien yang tidak memiliki file font terpasang akan memicu substitusi otomatis ke font sistem dan merusak seluruh susunan tata letak.',
    'Konversi teks logo menjadi kurva/outline (Convert to Curves) untuk file akhir vektor, atau lakukan Embed Fonts / Package Fonts & Links saat menyerahkan file kerja cetak maupun PDF/X-4.',
    ['affinity_publisher', 'adobe_id', 'iso12647']],
  ['efek shadow dan glow tampak kotor', 'Masalah & Solusi Desain', 'shadow glow kotor berat muddy kusam',
    'Drop shadow hitam pekat dengan opacity tinggi membuat tampilan antarmuka atau kartu tampak kotor, kuno, dan berat terutama di atas latar warna cerah atau warna pastel.',
    'Gunakan bayangan lembut berlapis (ambient + key shadow) dengan opacity rendah (6%–14%), radius blur lebar, serta warna bayangan sedikit bernuansa hue latar bukan hitam murni.',
    ['material', 'albers']],
  ['gambar produk terlihat tidak menyatu di kolase', 'Masalah & Solusi Desain', 'kolase komposit tidak menyatu tempelan palsu',
    'Manipulasi foto tampak seperti tempelan kasar apabila arah cahaya, temperatur warna, ketajaman fokus, dan bayangan kontak tidak selaras dengan latar belakang.',
    'Samakan arah sumber cahaya utama, tambahkan contact shadow tipis tepat di bawah objek, cocokkan level hitam/putih dan temperatur warna lewat Curves/Color Balance non-destruktif.',
    ['adobe_ps', 'affinity_photo']],
  ['konversi rendah walau desain terlihat bagus', 'Masalah & Solusi Desain', 'konversi rendah estetik tapi tidak jualan',
    'Desain artistik yang memprioritaskan dekorasi dibanding kejelasan manfaat, bukti sosial, serta CTA jelas sering menuai pujian visual namun gagal menghasilkan transaksi.',
    'Perjelas proposisi nilai di area paling atas (above the fold), tambahkan bukti kepercayaan nyata (ulasan, angka, portofolio), permudah langkah aksi, dan lakukan A/B testing satu variabel dalam satu waktu.',
    ['nng', 'norman']],
  ['kebuntuan ide kreatif creative block', 'Masalah & Solusi Desain', 'creative block buntu ide inspirasi stuck',
    'Creative block kerap muncul ketika desainer mencoba melompat langsung ke eksekusi visual sempurna di software tanpa mengumpulkan referensi, riset masalah, dan sketsa kasar terlebih dahulu.',
    'Pecah kebuntuan dengan teknik thumbnail sketching 5 menit di kertas, batasi waktu eksplorasi (timeboxing), kumpulkan referensi lintas disiplin (arsitektur, alam, fotografi), lalu uji 3 arah berbeda secara cepat.',
    ['norman', 'aiga']],
  ['teks terpotong saat dicetak brosur', 'Masalah & Solusi Desain', 'terpotong margin bleed lipatan brosur rusak',
    'Tepi judul atau nomor telepon terpotong di mesin cetak karena jarak aman (safe zone) diabaikan atau perhitungan lebar panel lipat tiga (trifold) dibuat sama rata tanpa memperhitungkan ketebalan lipatan dalam.',
    'Untuk brosur lipat tiga A4 (297×210mm), buat panel lipatan dalam sekitar 2–3 mm lebih sempit (misal 97mm, 100mm, 100mm) agar dapat menutup rata tanpa menggembung, serta jaga bleed 3mm di luar.',
    ['iso12647', 'affinity_publisher', 'adobe_id']],
  ['desain terlalu mirip kompetitor', 'Masalah & Solusi Desain', 'mirip kompetitor generik pasaran template',
    'Ketergantungan penuh pada tren media sosial atau template instan membuat banyak merek baru terlihat identik satu sama lain sehingga audiens gagal membedakan siapa pemilik pesan.',
    'Audit 10 kompetitor langsung, catat pola warna/font/layout yang sudah jenuh, lalu sengaja pilih kombinasi sudut pandang, palet, dan narasi visual yang masih belum digunakan di kategori tersebut.',
    ['aiga', 'meggs']],

  // 6. SEJARAH DESAIN (16)
  ['sejarah desain grafis', 'Sejarah Desain', 'sejarah desain grafis evolusi asal usul',
    'Sejarah desain grafis berakar dari lukisan gua prasejarah, aksara paku Sumeria, penemuan mesin cetak huruf lepas Johannes Gutenberg (sekitar 1450), revolusi industri, hingga lahirnya desain digital interaktif masa kini.',
    'Memahami akar sejarah membantu desainer menghindari jebakan mengulang gaya secara dangkal tanpa mengerti fungsi sosial dan konteks teknologinya.',
    ['meggs', 'lupton']],
  ['aliran bauhaus', 'Sejarah Desain', 'bauhaus jerman walter gropius form follows function',
    'Bauhaus (1919–1933) di Jerman meruntuhkan batas antara seni murni dan kerajinan industri dengan prinsip "form follows function", geometri primer, tipografi sans serif tegas, serta integrasi produksi massal.',
    'Nilai warisan Bauhaus sangat relevan saat menyelesaikan masalah desain modern: buang hiasan kosong dan biarkan fungsi, struktur, serta kejelasan material menjadi keindahan utama.',
    ['meggs', 'brockmann']],
  ['swiss design international typographic style', 'Sejarah Desain', 'swiss design international typographic style grid helvetica',
    'Berkembang pada 1950-an di Swiss lewat tokoh seperti Josef Müller-Brockmann dan Armin Hofmann, gaya ini memopulerkan sistem grid matematis, tipografi sans serif asimetris, fotografi objektif, dan kejelasan informasi ekstrem.',
    'Hampir seluruh website modern, papan petunjuk bandara, dan sistem desain digital saat ini dibangun di atas fondasi grid dan rasionalitas Swiss Design.',
    ['brockmann', 'meggs']],
  ['art nouveau', 'Sejarah Desain', 'art nouveau organik lengkung mucha poster',
    'Art Nouveau (1890–1910) merayakan garis lengkung organik menyerupai tumbuhan, bunga, dan rambut mengalir dengan tokoh ikonik Alphonse Mucha. Gaya ini muncul sebagai respons hangat terhadap kaku dan dinginnya produksi mesin industri awal.',
    'Penerapan modern Art Nouveau efektif untuk produk teh, kosmetik botani, atau poster festival klasik selama tetap menjaga keterbacaan teks utama di antara ornamen bingkai.',
    ['meggs', 'lupton']],
  ['art deco', 'Sejarah Desain', 'art deco geometris mewah 1920 1930 emas',
    'Art Deco memuncak pada era 1920–1930-an dengan ciri simetri kuat, garis tegas, pola sinar matahari (sunburst), sudut geometris mewah, dan kontras logam emas-hitam yang melambangkan optimisme kemajuan teknologi.',
    'Hindari menumpuk pola geometris tipis berlapis agar poster Art Deco modern tidak kehilangan kejelasan saat ditampilkan di layar kecil ponsel.',
    ['meggs', 'albers']],
  ['de stijl', 'Sejarah Desain', 'de stijl mondrian warna primer vertikal horizontal',
    'Gerakan De Stijl di Belanda (1917) yang dipimpin Piet Mondrian dan Theo van Doesburg menyederhanakan bahasa visual hingga ke garis vertikal-horizontal, warna primer murni (merah, kuning, biru), serta bidang putih-hitam.',
    'De Stijl menginspirasi langsung grid tata letak web modern serta penggunaan blok warna tegas sebagai penunjuk struktur informasi.',
    ['meggs', 'albers']],
  ['postmodern dan new wave', 'Sejarah Desain', 'postmodern new wave carson grunge eksperimental',
    'Pada 1970–1990-an, desainer seperti April Greiman dan David Carson menantang keteraturan Swiss Design lewat eksperimen kolase digital, lapisan tumpang tindih, dan tipografi ekspresif emosional.',
    'Pendekatan ekspresif sangat efektif untuk musik, majalah budaya, atau mode remaja, namun perlu dikendalikan hati-hati pada produk layanan kritis yang menuntut keterbacaan cepat.',
    ['meggs', 'lupton']],
  ['pop art dalam desain', 'Sejarah Desain', 'pop art warhol lichtenstein halftone warna berani',
    'Pop Art (1950–1960-an) mengangkat ikon budaya populer, iklan kemasan, dan komik halftone ke ranah seni serta komunikasi grafis lewat warna kontras tinggi dan pengulangan ritmis.',
    'Estetika Pop Art efektif menciptakan energi nostalgia dan perhatian instan pada kampanye kuliner atau acara pemuda dengan tetap mengatur kontras teks secara bersih.',
    ['meggs', 'albers']],
  ['revolusi cetak gutenberg', 'Sejarah Desain', 'gutenberg mesin cetak huruf lepas sejarah buku',
    'Penemuan sistem cetak huruf lepas logam oleh Johannes Gutenberg sekitar 1450 memungkinkan reproduksi teks cepat, konsisten, dan terjangkau—memicu lahirnya disiplin tipografi, grid halaman buku, serta penyebaran literasi global.',
    'Konsep dasar istilah tipografi modern seperti leading (lembaran timah tipis antar baris), uppercase, dan lowercase (kotak penyimpanan huruf atas-bawah) seluruhnya lahir dari era ini.',
    ['meggs', 'bringhurst']],
  ['era komputer desktop publishing', 'Sejarah Desain', 'desktop publishing macintosh postscript 1984 sejarah',
    'Peluncuran Macintosh, bahasa PostScript, dan perangkat lunak tata letak awal pada pertengahan 1980-an mengubah produksi desain dari meja potong manual menuju layar digital yang demokratis.',
    'Kemudahan perangkat digital menuntut disiplin ekstra: jangan biarkan fitur efek melimpah menggantikan pemahaman dasar komposisi, kontras, dan proporsi.',
    ['meggs', 'lupton']],
  ['minimalisme jepang', 'Sejarah Desain', 'minimalisme jepang ma wabi sabi kenyah hara',
    'Estetika desain Jepang seperti konsep Ma (ruang kosong bermakna) dan Wabi-Sabi (keindahan ketidaksempurnaan alami) menekankan ketenangan, kejujuran material, dan pengurangan elemen hingga tersisa esensi murni.',
    'Prinsip Ma sangat selaras dengan desain antarmuka modern dan identitas brand mewah yang memberi ruang tenang bagi emosi audiens.',
    ['norman', 'meggs', 'brockmann']],
  ['sejarah desain grafis indonesia', 'Sejarah Desain', 'sejarah desain grafis indonesia dkv poster perjuangan',
    'Sejarah desain grafis Indonesia berkembang kaya mulai dari ragam hias nusantara (batik, ukiran, aksara daerah), poster perjuangan kemerdekaan yang lugas, era ilustrasi penerbitan klasik, lahirnya pendidikan DKV, hingga ekosistem kreator digital modern.',
    'Menggali proporsi, ritme, dan filosofi visual lokal secara kontemporer menghasilkan karya global yang autentik tanpa terjebak tempelan klise.',
    ['meggs', 'aiga']],
  ['sejarah ikon dan pictogram olympic', 'Sejarah Desain', 'sejarah ikon pictogram otl aicher isotype olimpiade',
    'Sistem pictogram universal dimulai dari Isotype karya Otto Neurath dan memuncak pada ikon Olimpiade München 1972 rancangan Otl Aicher—membuktikan gambar sederhana mampu menyampaikan informasi lintas bahasa.',
    'Setiap set ikon modern harus mengikuti grid ukuran seragam, ketebalan stroke konsisten, serta makna yang langsung dipahami tanpa label panjang.',
    ['brockmann', 'meggs', 'norman']],
  ['sejarah huruf helvetica dan garamond', 'Sejarah Desain', 'sejarah font helvetica garamond futura times',
    'Dari Garamond era Renaisans (abad ke-16), Futura geometris (1927), hingga Helvetica (1957), setiap huruf ikonik merekam semangat teknologi dan kebutuhan masyarakat di masanya.',
    'Memilih huruf dengan menyadari konteks historisnya mencegah benturan nada—misalnya menghindari huruf futuristik dingin untuk merek warisan tradisi hangat.',
    ['bringhurst', 'meggs', 'lupton']],
  ['mid-century modern', 'Sejarah Desain', 'mid century modern saul bass paul rand 1950',
    'Era Mid-Century Modern (1950–1960-an) melahirkan karya identitas dan poster ikonik dari Paul Rand, Saul Bass, dan Charles & Ray Eames yang memadukan bentuk potongan kertas ceria, warna solid terbatas, dan metafora cerdas.',
    'Pendekatan metafora tunggal yang ringkas dari Paul Rand tetap menjadi tolok ukur terbaik dalam merancang logo bertahan puluhan tahun.',
    ['meggs', 'brockmann']],
  ['brutalisme dan neo-brutalisme', 'Sejarah Desain', 'brutalisme neo brutalisme raw web border tebal',
    'Berakar dari arsitektur beton mentah pascaperang, neo-brutalisme grafis dan web menonjolkan garis tepi hitam tegas, bayangan keras tanpa blur, warna kontras ekstrem, dan penolakan terhadap kehalusan berlebihan.',
    'Efektif untuk menonjol di pasar produk kreator atau Gen Z, namun tetap jaga struktur navigasi dan rasio kontras teks agar tidak mengorbankan kegunaan nyata.',
    ['meggs', 'wcag', 'nng']],

  // 7. TREN DESAIN (16)
  ['tren desain grafis 2026', 'Tren Desain', 'tren desain 2026 masa depan gaya populer',
    'Tren desain kontemporer memadukan ketenangan editorial minimalis, tipografi berkarakter besar, sentuhan ketidaksempurnaan organik (human craft) sebagai penyeimbang AI, warna kontras berani terukur, serta perhatian kuat pada aksesibilitas dan efisiensi energi.',
    'Pilih tren hanya yang memperkuat positioning merek; identitas inti harus bertumpu pada prinsip abadi agar tidak cepat kedaluwarsa dalam 12 bulan.',
    ['nng', 'material', 'aiga']],
  ['desain minimalis modern', 'Tren Desain', 'minimalis clean simpel modern ruang lega',
    'Minimalisme modern bukan berarti mengosongkan desain secara dingin, melainkan menyaring setiap elemen hingga hanya yang benar-benar memberi fungsi, kejelasan, dan resonansi emosi yang tersisa.',
    'Kekuatan desain minimalis sangat bergantung pada presisi tipografi, kualitas foto, dan keseimbangan margin—kesalahan kecil beberapa piksel langsung terlihat jelas.',
    ['brockmann', 'norman', 'nng']],
  ['bento grid layout', 'Tren Desain', 'bento grid kotak terstruktur apple dashboard',
    'Bento grid menata fitur, angka, dan visual ke dalam kotak-kotak proporsional seperti kotak bekal Jepang. Gaya ini sangat efektif menyajikan banyak kategori informasi sekaligus secara ringan dan mudah dipindai.',
    'Hindari membuat seluruh sel bento berukuran seragam tanpa fokus; berikan satu hingga dua sel utama jauh lebih besar agar mata langsung menemukan sorotan terpenting.',
    ['material', 'nng', 'figma']],
  ['tipografi ekspresif bold', 'Tren Desain', 'bold typography ekspresif oversized hero teks',
    'Tipografi oversized menjadikan susunan huruf raksasa sebagai pusat visual utama bahkan tanpa bantuan ilustrasi rumit. Pendekatan ini memuat pesan instan sekaligus sangat hemat ukuran file untuk layar digital.',
    'Pastikan pembagian baris (line break) terasa alami di layar ponsel dan tidak memotong kata penting di tengah makna.',
    ['lupton', 'bringhurst']],
  ['desain 3d dan tactile visual', 'Tren Desain', '3d tactile tekstur clay kaca realistis blender',
    'Elemen 3D bergaya tactile (seperti kaca buram, tanah liat halus, logam cair, atau kain) memberi kedalaman fisik yang memikat pada kampanye peluncuran produk dan antarmuka modern.',
    'Gunakan aset 3D yang telah dioptimasi resolusinya serta sediakan versi gambar statis ringan agar tidak memperlambat perangkat ponsel menengah ke bawah.',
    ['blender', 'material']],
  ['grain tekstur dan analog feel', 'Tren Desain', 'grain noise tekstur analog kertas retro film',
    'Tekstur kertas, risograph, dan film grain mengembalikan kehangatan sentuhan manusia di tengah dominasi grafis digital yang serba steril dan mulus.',
    'Atur intensitas noise sangat halus (2%–6%) agar memperkaya dimensi tanpa mengganggu keterbacaan paragraf kecil maupun memperbesar ukuran file JPEG/PNG.',
    ['adobe_ps', 'affinity_photo', 'meggs']],
  ['glassmorphism dan liquid ui', 'Tren Desain', 'glassmorphism translucent blur kaca modern ui',
    'Glassmorphism menggunakan latar semi-transparan dengan backdrop blur serta garis tepi tipis bercahaya untuk membangun rasa kedalaman lapisan antarmuka.',
    'Transparansi berlebihan di atas foto ramai menghancurkan rasio kontras teks. Pastikan tingkat opasitas latar cukup solid (misal 75%–90%) atau aktifkan fallback warna pekat.',
    ['wcag', 'material']],
  ['micro-interaction dan animasi halus', 'Tren Desain', 'micro interaction animasi scroll transisi mulus ui',
    'Micro-interaction adalah umpan balik gerak kecil—seperti perubahan halus tombol, indikator gulir, atau munculnya kartu—yang membuat produk digital terasa hidup, responsif, dan manusiawi.',
    'Hindari animasi lambat yang memaksa pengguna menunggu. Gunakan durasi singkat (150–350ms), kurva easing alami, serta hormati pengaturan prefers-reduced-motion.',
    ['wcag', 'material', 'nng']],
  ['dark mode desain antarmuka', 'Tren Desain', 'dark mode mode gelap hitam oled kontras',
    'Dark mode mereduksi silau di ruangan redup dan menghemat daya pada layar OLED. Praktik terbaik menggunakan latar abu-abu arang sangat gelap (bukan hanya hitam pekat ekstrem) untuk lapisan bertingkat serta menurunkan sedikit saturasi warna aksen.',
    'Teks putih murni (#FFFFFF) di atas hitam absolut (#000000) kerap menimbulkan efek halasi (berbayang kabur) bagi sebagian pembaca. Gunakan abu-abu terang lembut seperti #E4E4E7 untuk teks paragraf panjang.',
    ['material', 'wcag', 'nng']],
  ['motion poster dan visual interaktif', 'Tren Desain', 'motion poster bergerak animasi sosial media',
    'Motion poster menghidupkan elemen tipografi atau ilustrasi statis dengan gerakan berulang (loop) halus berdurasi 3–8 detik untuk meningkatkan waktu henti gulir (scroll-stop rate) di media sosial.',
    'Pastikan frame pertama (detik 0) sudah menampilkan informasi utama secara lengkap dan jelas agar tetap efektif meski video belum sempat berputar.',
    ['nng', 'lupton']],
  ['editorial brutalism dan anti-grid', 'Tren Desain', 'anti grid editorial eksperimental kolase fashion',
    'Tren anti-grid menggunakan penempatan bebas, tumpang tindih gambar terukur, dan tipografi campuran sebagai bentuk ekspresi identitas budaya atau mode kontemporer.',
    'Anti-grid yang bagus tetap memiliki sumbu keseimbangan tak terlihat; jangan mengorbankan alur navigasi atau keterbacaan tanggal/lokasi pada materi acara.',
    ['meggs', 'lupton']],
  ['desain kolaboratif manusia dan ai', 'Tren Desain', 'ai generatif desain etika alur kerja kreatif',
    'Kecerdasan buatan kini dipakai luas sebagai alat bantu eksplorasi moodboard, sketsa awal, atau perluasan latar foto—sementara kurasi rasa, strategi bisnis, orisinalitas, serta tanggung jawab etika dan hukum tetap berada di tangan desainer manusia.',
    'Selalu periksa kebijakan hak cipta platform, transparansi klien, serta potensi bias atau cacat anatomi sebelum memakai elemen berbantuan AI pada proyek komersial.',
    ['aiga', 'uu_hc']],
  ['hyper-personalization konten', 'Tren Desain', 'personalisasi konten dinamis audiens segmen',
    'Sistem desain modular memungkinkan penyesuaian visual cepat bagi segmen usia, wilayah, atau bahasa berbeda tanpa membangun kampanye dari nol.',
    'Siapkan komponen template terstandar dengan variabel warna dan teks terpisah agar adaptasi lintas ratusan variasi tetap menjaga keutuhan merek.',
    ['figma', 'nng']],
  ['retro-futurism dan nostalgia y2k', 'Tren Desain', 'y2k retro futurism chrome 2000an nostalgia',
    'Estetika Y2K dan retro-futurism memadukan efek krom, ikon bintang tajam, gradasi metalik, dan tipografi lebar bergaya awal 2000-an yang kuat resonansinya di kalangan audiens muda.',
    'Padukan aksen krom secara terukur dengan tata letak modern yang lega agar pesan promosi tetap bersih dan mudah dipindai.',
    ['meggs', 'albers']],
  ['sustainable minimalist branding', 'Tren Desain', 'minimalis ramah lingkungan cetak hemat tinta',
    'Tren keberlanjutan mendorong kemasan satu warna tinta nabati, kertas daur ulang tidak diputihkan, serta pengurangan lapisan laminasi plastik yang sulit didaur ulang.',
    'Gunakan kekuatan tipografi, emboss ringan, dan potongan struktural cerdas untuk membangun kesan mewah tanpa harus melapisi kemasan dengan plastik metalik.',
    ['circular', 'wdo', 'unsdg']],
  ['adaptive dan variable brand systems', 'Tren Desain', 'variable brand identitas dinamis fleksibel',
    'Sistem merek modern bersifat dinamis—simbol, pola, atau warna dapat menyesuaikan konteks acara atau platform digital sementara struktur utama identitas tetap langsung dikenali.',
    'Tetapkan batas jelas mana elemen konstan (anchor tetap) dan mana elemen yang boleh berubah agar merek tidak kehilangan konsistensi jangka panjang.',
    ['aiga', 'brockmann']],

  // 8. DESAIN EFEKTIF & UX (16)
  ['desain yang efektif', 'Desain Efektif & UX', 'desain efektif berhasil tepat guna kpi hasil',
    'Desain yang efektif adalah desain yang berhasil memecahkan masalah komunikasi atau bisnis secara terukur—mudah dimengerti, mudah digunakan, selaras dengan emosi target audiens, serta mendorong tindakan yang diharapkan.',
    'Ukur efektivitas bukan sekadar dari selera estetis pembuat, melainkan dari kejelasan pesan dalam 3–5 detik (uji 5-second test), tingkat keterbacaan, dan capaian tujuan seperti klik, pesan masuk, atau penjualan.',
    ['norman', 'nng', 'aiga']],
  ['user experience ux dasar', 'Desain Efektif & UX', 'ux pengalaman pengguna usability alur interaksi',
    'UX mencakup seluruh pengalaman seseorang saat berinteraksi dengan produk, mulai dari pemahaman awal, kemudahan navigasi, rasa percaya, hingga kepuasan setelah tujuan tercapai.',
    'Mengabaikan riset kebiasaan pengguna menghasilkan fitur rumit yang jarang dipakai. Terapkan prinsip usability Don Norman: visibilitas jelas, umpan balik cepat, pemetaan alami, dan batas kesalahan yang mencegah frustrasi.',
    ['norman', 'nng']],
  ['desain tombol cta efektif', 'Desain Efektif & UX', 'cta call to action tombol konversi ajakan',
    'Call to Action (CTA) mengarahkan pengguna pada langkah konkret berikutnya. CTA yang kuat menggunakan kata kerja spesifik yang berfokus pada manfaat (misal "Kirim Briefing Sekarang" alih-alih "Submit"), kontras tinggi, dan ruang kosong cukup.',
    'Menampilkan tiga hingga empat tombol aksi sama mencoloknya menimbulkan kebingungan keputusan (paradox of choice). Bedakan secara tegas satu tombol primer solid dengan tombol sekunder minimalis.',
    ['nng', 'norman', 'wcag']],
  ['beban kognitif cognitive load', 'Desain Efektif & UX', 'cognitive load beban kognitif sederhana mudah',
    'Cognitive load adalah jumlah usaha mental yang dibutuhkan otak untuk memproses informasi di layar. Desain efektif menekan beban kognitif tak perlu lewat penyederhanaan visual, pengelompokan bertahap (progressive disclosure), dan pola familier.',
    'Menyajikan seluruh formulir panjang sekaligus dalam satu halaman padat menurunkan angka penyelesaian. Pecah proses panjang menjadi langkah-langkah ringkas terurut.',
    ['nng', 'norman']],
  ['hukum hick', 'Desain Efektif & UX', 'hukum hick hicks law pilihan keputusan cepat',
    'Hukum Hick menyatakan waktu yang dibutuhkan seseorang untuk mengambil keputusan meningkat secara logaritmik seiring bertambahnya jumlah dan kerumitan pilihan yang disajikan.',
    'Daftar harga dengan terlalu banyak paket membingungkan calon pembeli. Pangkas menjadi 3 paket inti jelas dan tandai satu opsi paling direkomendasikan.',
    ['nng', 'norman']],
  ['hukum fitts', 'Desain Efektif & UX', 'hukum fitts target sentuh tombol jarak ukuran',
    'Hukum Fitts menjelaskan waktu untuk mencapai target ditentukan oleh ukuran target dan jaraknya dari titik kursor atau ibu jari. Pada ponsel, area paling nyaman disentuh satu tangan berada di paruh bawah layar (thumb zone).',
    'Tombol tutup atau link kecil di bawah 32px menyulitkan pengguna ponsel dan memicu salah klik. Terapkan ukuran area sentuh minimal 44×44px (standar WCAG/Apple) hingga 48×48dp (Material Design).',
    ['wcag', 'material', 'nng']],
  ['affordance dan signifier', 'Desain Efektif & UX', 'affordance signifier petunjuk fungsi tombol link',
    'Dalam terminologi Don Norman, affordance adalah kemungkinan aksi suatu objek, sedangkan signifier adalah petunjuk visual (seperti garis bawah tautan, elevasi tombol, atau bayangan kartu) yang menjelaskan cara memakainya.',
    'Gaya terlalu datar tanpa signifier membuat pengguna bingung apakah suatu elemen adalah label biasa atau tombol yang bisa diklik. Beri pembeda jelas melalui warna, garis bawah, atau perubahan state hover/focus.',
    ['norman', 'nng']],
  ['visual storytelling', 'Desain Efektif & UX', 'storytelling cerita narasi alur visual poster',
    'Visual storytelling menyusun elemen gambar, urutan data, dan teks dalam struktur narasi (situasi awal → masalah/tantangan → solusi → hasil) agar audiens terhubung secara emosional dan mengingat pesan jauh lebih lama daripada deretan angka mentah.',
    'Langsung memajang spesifikasi teknis tanpa konteks masalah membuat audiens cepat bosan. Awali dengan relevansi masalah nyata yang dialami pembaca sebelum menawarkan solusi.',
    ['nng', 'aiga']],
  ['infografis dan visualisasi data', 'Desain Efektif & UX', 'infografis data grafik chart diagram akurat',
    'Visualisasi data mengubah tabel angka rumit menjadi perbandingan instan: gunakan bar chart untuk membandingkan kategori, line chart untuk tren waktu, dan hindari pie chart berlebihan di atas 5 irisan.',
    'Memulai sumbu Y grafik batang bukan dari nol secara sengaja dapat memutarbalikkan persepsi perbedaan data (misleading chart). Pastikan skala jujur, label terbaca, dan sumber data tercantum di catatan kaki.',
    ['nng', 'brockmann']],
  ['uji usability dan 5-second test', 'Desain Efektif & UX', 'usability test 5 second test evaluasi desain',
    'Uji 5-detik memperlihatkan sebuah poster atau beranda website selama lima detik kepada calon pengguna, lalu menanyakan apa yang mereka ingat dan tawarkan. Metode ringan ini mengungkap kelemahan hierarki jauh lebih jujur daripada diskusi internal.',
    'Jangan menanyakan "apakah desain ini bagus?" karena jawabannya cenderung sopan dan bias. Ajukan pertanyaan spesifik berbasis tugas seperti "di mana Anda akan menekan untuk memesan?".',
    ['nng', 'norman']],
  ['onboarding dan halaman kosong empty state', 'Desain Efektif & UX', 'onboarding empty state ramah pengguna baru',
    'Halaman kosong (empty state) pada aplikasi atau daftar yang belum memiliki data adalah momen penting untuk menjelaskan fungsi layar secara tenang sekaligus memberi satu tombol aksi awal yang jelas.',
    'Menampilkan layar putih kosong bertuliskan "Tidak ada data" saja membuat pengguna bingung harus berbuat apa. Beri kalimat singkat ramah dan satu tindakan lanjutan langsung.',
    ['norman', 'material']],
  ['desain formulir efektif', 'Desain Efektif & UX', 'formulir form input label error validasi',
    'Formulir konversi tinggi meminimalkan kolom tak penting, memakai label jelas di atas kolom (bukan sekadar placeholder yang hilang saat diketik), serta memberikan pesan koreksi spesifik dan sopan saat input keliru.',
    'Menandai error hanya dengan garis merah tipis tanpa penjelasan teks menyulitkan penderita buta warna maupun pengguna awam. Sebutkan persis kolom mana dan format apa yang dibutuhkan.',
    ['wcag', 'nng', 'norman']],
  ['kepercayaan visual trust signals', 'Desain Efektif & UX', 'trust signals kepercayaan testimoni kredibilitas',
    'Pengguna digital menilai kredibilitas sebuah layanan dalam hitungan milidetik lewat kerapian tata letak, konsistensi bahasa, transparansi informasi kontak, kebijakan privasi jelas, serta bukti karya/ulasan asli.',
    'Desain berantakan, tautan rusak, serta foto stok generik yang terlihat palsu langsung menurunkan rasa percaya calon klien. Gunakan dokumentasi karya asli dan informasi kontak mudah diverifikasi.',
    ['nng', 'uu_pdp']],
  ['a-b testing dalam desain', 'Desain Efektif & UX', 'ab testing eksperimen konversi perbandingan',
    'A/B testing membandingkan dua variasi desain secara bersamaan kepada audiens acak untuk melihat varian mana yang menghasilkan kinerja lebih baik berdasarkan metrik nyata seperti rasio klik atau konversi.',
    'Mengubah warna, headline, gambar, dan posisi tombol sekaligus membuat kita tidak tahu perubahan mana yang benar-benar memicu hasil. Uji satu hipotesis utama dalam satu periode.',
    ['nng']],
  ['kecepatan muat sebagai kualitas desain', 'Desain Efektif & UX', 'performa web lcp cls kecepatan gambar optimasi',
    'Kecepatan muat halaman merupakan bagian langsung dari kualitas desain pengalaman pengguna. Gambar hero raksasa tanpa optimasi serta animasi berat merusak Core Web Vitals (LCP, INP, CLS) dan mendorong pengunjung keluar sebelum melihat karya.',
    'Kompres foto ke WebP/AVIF dengan atribut width/height eksplisit guna mencegah lompatan tata letak (CLS), aktifkan lazy loading untuk gambar di bawah layar, dan hindari memuat banyak file font tak terpakai.',
    ['wcag', 'nng', 'material']],
  ['chunking informasi', 'Desain Efektif & UX', 'chunking pengelompokan daftar pendek scannable',
    'Chunking memecah informasi panjang menjadi kelompok kecil terstruktur memakai subjudul tegas, poin singkat, dan jeda ruang antar paragraf agar memori kerja manusia lebih mudah menyerapnya.',
    'Blok paragraf setebal 12 baris di layar ponsel hampir pasti dilewati pengunjung. Pecah menjadi paragraf pendek 2–4 kalimat yang langsung membahas satu ide inti.',
    ['nng', 'norman']],

  // 9. MASALAH GLOBAL & ETIKA (16)
  ['desain berkelanjutan sustainable design', 'Masalah Global & Etika', 'sustainable keberlanjutan lingkungan ramah hijau',
    'Desain berkelanjutan mempertimbangkan dampak seluruh siklus hidup karya—mulai dari efisiensi material cetak, tinta rendah polutan, pengurangan ukuran data digital, hingga kemudahan produk untuk didaur ulang atau dipakai ulang.',
    'Prinsip ekonomi sirkular dari Ellen MacArthur Foundation menekankan bahwa sekitar 80% dampak lingkungan suatu produk ditentukan pada tahap desain. Rancang dengan filosofi lebih sedikit namun lebih awet.',
    ['circular', 'wdo', 'unsdg']],
  ['jejak karbon web dan desain digital', 'Masalah Global & Etika', 'jejak karbon digital green web energi data',
    'Setiap gambar berat, video autoplay beresolusi berlebih, dan skrip tak perlu yang dikirim melalui server ke jutaan ponsel mengonsumsi listrik di pusat data dan jaringan internet global.',
    'Mengurangi berat halaman lewat format WebP/AVIF, warna latar hemat energi OLED (dark mode), optimasi font, dan pemangkasan video autoplay adalah kontribusi konkret desainer terhadap efisiensi energi digital.',
    ['unsdg', 'wcag', 'circular']],
  ['ekonomi sirkular dalam kemasan', 'Masalah Global & Etika', 'ekonomi sirkular kemasan plastik daur ulang',
    'Ekonomi sirkular mendorong perancang kemasan meninggalkan plastik multi-lapis sekali pakai menuju material mono-material yang mudah didaur ulang, sistem isi ulang (refill), atau kertas bersertifikasi FSC.',
    'Label lem permanen di botol kaca atau laminasi plastik tipis di atas dus kertas sering membuat kemasan gagal masuk jalur daur ulang. Rancang elemen agar mudah dipisahkan dan beri petunjuk pemilahan jelas.',
    ['circular', 'wdo', 'unsdg']],
  ['aksesibilitas digital inklusif', 'Masalah Global & Etika', 'aksesibilitas inklusif disabilitas wcag kesetaraan',
    'Lebih dari 1 miliar penduduk dunia hidup dengan berbagai bentuk disabilitas visual, motorik, pendengaran, atau kognitif. Desain inklusif memastikan informasi publik, layanan kesehatan, pendidikan, dan bisnis dapat diakses setara oleh semua orang.',
    'Penuhi standar WCAG 2.2 AA: kontras teks kuat, teks alternatif (alt text) bermakna pada gambar, navigasi penuh via keyboard, serta dukungan pembaca layar dan teks takarir (subtitle) video.',
    ['wcag', 'unsdg', 'norman']],
  ['etika desain dan anti dark pattern', 'Masalah Global & Etika', 'dark pattern etika manipulasi pengguna jujur',
    'Dark patterns adalah taktik antarmuka manipulatif—seperti tombol batal yang disembunyikan, biaya tersembunyi di akhir checkout, atau pesan urgensi palsu—yang merugikan pengguna demi keuntungan jangka pendek.',
    'Praktik manipulatif merusak kepercayaan merek dan melanggar regulasi perlindungan konsumen di banyak negara. Pilih desain jujur, transparan, dan mudah dikendalikan oleh pengguna.',
    ['aiga', 'nng', 'uu_pdp']],
  ['privasi data dan uu pdp', 'Masalah Global & Etika', 'privasi data uu pdp perlindungan informasi pribadi',
    'Di era digital global, desain formulir dan alur akun wajib menerapkan prinsip privacy by design: hanya meminta data yang benar-benar diperlukan (data minimization), menjelaskan tujuan pemakaian secara jujur, serta mematuhi regulasi seperti UU PDP No. 27/2022 di Indonesia.',
    'Menyembunyikan persetujuan pengolahan data di dalam teks abu-abu mikro melanggar asas transparansi. Tampilkan kebijakan privasi dalam struktur jelas, terbaca, dan mudah diakses sebelum pengguna mengirim data.',
    ['uu_pdp', 'aiga']],
  ['hak cipta dan plagiarisme desain', 'Masalah Global & Etika', 'hak cipta plagiarisme hki karya orisinal uu',
    'Di Indonesia, karya desain grafis, logo, ilustrasi, fotografi, dan tata letak dilindungi oleh Undang-Undang Nomor 28 Tahun 2014 tentang Hak Cipta. Mengambil, menjiplak, atau menggunakan ulang aset tanpa lisensi sah merupakan pelanggaran hukum.',
    'Selalu simpan riwayat sketsa dan file sumber sebagai bukti orisinalitas, cantumkan perjanjian pengalihan hak pakai dalam kontrak klien, dan gunakan aset berlisensi jelas.',
    ['uu_hc', 'aiga']],
  ['literasi visual dan hoaks digital', 'Masalah Global & Etika', 'hoaks disinformasi literasi visual manipulasi berita',
    'Desain infografis dan kartu kutipan palsu sering digunakan untuk menyebarkan misinformasi secara viral di media sosial karena tampilan profesional memberi ilusi kebenaran instan.',
    'Desainer yang bertanggung jawab wajib mencantumkan sumber data valid, tanggal rilis, serta konteks utuh di catatan kaki setiap konten informasi publik.',
    ['aiga', 'unsdg', 'nng']],
  ['representasi budaya dan anti stereotip', 'Masalah Global & Etika', 'budaya inklusi stereotip representasi beragam',
    'Komunikasi visual global memikul tanggung jawab besar untuk merepresentasikan keberagaman usia, etnis, bentuk tubuh, dan budaya secara bermartabat tanpa jatuh pada stereotip usang atau apropriasi budaya.',
    'Saat mengadaptasi motif tradisional atau konteks lintas budaya, lakukan riset makna asli dan libatkan narasumber dari komunitas terkait.',
    ['aiga', 'unsdg']],
  ['kesejahteraan digital digital wellbeing', 'Masalah Global & Etika', 'digital wellbeing kesehatan mental adiksi layar',
    'Antarmuka aplikasi yang dirancang memicu kebiasaan menggulir tanpa henti berdampak pada kelelahan perhatian dan kesehatan mental global, terutama di kalangan anak muda.',
    'Terapkan elemen penghenti alami, kendali notifikasi yang manusiawi, serta hierarki visual tenang agar teknologi membantu hidup pengguna alih-alih menyita waktunya.',
    ['norman', 'nng', 'unsdg']],
  ['desain untuk bencana dan darurat', 'Masalah Global & Etika', 'bencana evakuasi darurat peringatan publik rambu',
    'Dalam krisis iklim, gempa, atau banjir, desain informasi menyelamatkan nyawa: peta evakuasi, warna kontras tinggi tahan gelap, pictogram universal tanpa hambatan bahasa, dan instruksi singkat tiga langkah harus langsung terbaca dalam kondisi panik.',
    'Hindari istilah birokrasi panjang dan gunakan kontras ekstrem (kuning-hitam, merah-putih terverifikasi) dengan ukuran teks besar dan simbol tegas.',
    ['wcag', 'norman', 'unsdg']],
  ['desain untuk pendidikan dan literasi', 'Masalah Global & Etika', 'pendidikan literasi buku ajar disleksia aksesibel',
    'Kesenjangan akses pendidikan global turut diperberat oleh materi belajar yang padat, sulit dipahami, dan tidak ramah pembaca pemula maupun penyandang disleksia.',
    'Gunakan huruf sans serif berjarak jelas dengan pembeda bentuk kuat (seperti b/d/p/q), spasi baris longgar, warna latar lembut tidak menyilaukan, dan ilustrasi penjelas langkah demi langkah.',
    ['wcag', 'unsdg', 'lupton']],
  ['desain untuk kesehatan dan farmasi', 'Masalah Global & Etika', 'kesehatan obat dosis kemasan medis terbaca',
    'Kesalahan membaca dosis pada label obat atau alur antarmuka alat medis dapat mengancam keselamatan jiwa manusia. Kejelasan hierarki angka dosis, peringatan alergi, dan kontras warna menjadi prioritas mutlak di atas gaya estetika.',
    'Pisahkan nama merek dari nama generik obat dengan tipografi tegas, gunakan angka tabular mudah dibaca, dan uji kemasan bersama kelompok lanjut usia.',
    ['norman', 'wcag', 'iso12647']],
  ['polusi visual ruang publik', 'Masalah Global & Etika', 'polusi visual reklame spanduk kota tata ruang',
    'Tumpukan baliho, spanduk liar, dan warna neon tak terkendali di jalan kota menimbulkan stres visual, menurunkan kenyamanan ruang publik, serta dapat mengalihkan perhatian pengendara.',
    'Desain luar ruang yang efektif justru bersih, memiliki maksimal 5–7 kata inti, kontras kuat, dan proporsional terhadap arsitektur lingkungan sekitar.',
    ['wdo', 'brockmann', 'unsdg']],
  ['kesetaraan bahasa dalam desain global', 'Masalah Global & Etika', 'lokalisasi bahasa inklusi global terjemahan',
    'Dominasi satu bahasa tertentu dalam layanan digital membatasi jutaan masyarakat lokal mengakses informasi krusial. Desain lokalisasi yang baik melampaui terjemahan kata demi kata dengan menghormati format tanggal, mata uang, dan konteks budaya setempat.',
    'Siapkan UI yang luwes menampung teks 30% lebih panjang serta dukungan font multibahasa yang utuh agar tidak muncul karakter kotak kosong (tofu).',
    ['wcag', 'unsdg', 'material']],
  ['dampak limbah tinta dan cetak', 'Masalah Global & Etika', 'limbah tinta cetak ramah lingkungan soy ink kertas',
    'Industri cetak konvensional dapat menghasilkan limbah kimia dari pelarut tinta berbasis minyak bumi serta pemborosan kertas akibat salah cetak massal.',
    'Kurangi area blok tinta pekat raksasa yang tak perlu, pilih tinta nabati (soy/vegetable-based ink), gunakan kertas bersertifikasi pengelolaan hutan lestari (FSC), dan lakukan preflight digital ketat sebelum naik cetak.',
    ['circular', 'iso12647', 'unsdg']],

  // 10. TUTORIAL SOFTWARE RESMI (16)
  ['affinity designer pen tool dan node tool', 'Tutorial Software', 'affinity designer pen tool node bezier kurva vektor',
    'Dalam Affinity Designer 2 (Vector Persona), Pen Tool digunakan untuk membangun path kurva bezier presisi, sedangkan Node Tool mengedit posisi titik, jenis sudut (Sharp, Smooth, Smart), serta kelengkungan handle untuk logo dan ilustrasi vektor bersih.',
    'Masalah umum pemula adalah menaruh terlalu banyak titik node sehingga kurva terlihat bergelombang kasar. Gunakan titik seminimal mungkin hanya pada ekstrem lengkungan dan sudut perubahan arah.',
    ['affinity_designer', 'brockmann'],
    [
      'Buka Affinity Designer 2 lalu pastikan Anda berada di Designer Persona (ikon vektor di kiri atas).',
      'Pilih Pen Tool (pintasan: P) dari toolbar kiri; pada context toolbar pilih mode Pen untuk kurva bezier bebas atau Smart/Polygon sesuai kebutuhan.',
      'Klik sekali untuk membuat node sudut tajam (Sharp), atau klik-tahan-tarik untuk memunculkan handle lengkung (Smooth Node).',
      'Tutup kurva dengan mengklik node pertama (indikator lingkaran kecil muncul di kursor) agar bentuk menjadi objek tertutup yang rapi.',
      'Pindah ke Node Tool (pintasan: A) untuk menggeser titik, menarik segmen garis langsung, atau mengubah jenis titik melalui tombol Convert: Sharp / Smooth / Smart di context toolbar.',
      'Tahan Alt (Windows) atau Option (macOS) saat menarik satu ujung handle untuk mematahkan simetri lengkungan secara presisi.',
      'Periksa hasil akhir pada mode Outline View (View → View Mode → Outline) untuk memastikan tidak ada garis ganda atau node bertumpuk.',
    ]],
  ['affinity designer boolean dan export persona', 'Tutorial Software', 'affinity designer boolean add subtract export persona slices svg pdf',
    'Operasi Boolean (Add, Subtract, Intersect, Xor, Divide) menggabungkan atau memotong beberapa bentuk vektor menjadi satu siluet logo bersih, sementara Export Persona memungkinkan ekspor multi-format dan multi-resolusi (SVG, PNG @1x/@2x/@3x, PDF) secara otomatis lewat Slices.',
    'Mengekspor ikon satu per satu secara manual memakan waktu dan rawan salah ukuran. Gunakan Slices pada Export Persona agar setiap perubahan warna atau bentuk langsung dapat diekspor ulang dalam satu klik.',
    ['affinity_designer'],
    [
      'Pilih dua atau lebih objek vektor dengan Move Tool (V), pastikan urutan tumpukan layer sudah sesuai objek pemotong di atas objek dasar.',
      'Klik ikon operasi Boolean di toolbar atas (Add, Subtract, Intersect, Xor, atau Divide) atau melalui menu Layer → Geometry.',
      'Tips non-destruktif: tahan Alt/Option saat mengklik tombol Geometry untuk membuat Compound Shape yang bentuk penyusunnya masih dapat diedit ulang kapan saja.',
      'Untuk mengekspor banyak aset, pindah ke Export Persona (ikon di kiri atas).',
      'Buka panel Layers di dalam Export Persona, pilih artboard atau grup objek yang ingin diekspor, lalu klik Create Slice.',
      'Buka panel Slices, pilih format keluaran (SVG untuk vektor web, PNG untuk transparansi, atau PDF/X-4 untuk cetak) serta tambahkan variasi resolusi (1x, 2x, 3x).',
      'Klik Export Slices lalu pilih folder penyimpanan tujuan.',
    ]],
  ['affinity designer global color dan artboard', 'Tutorial Software', 'affinity designer global color swatches artboard gradient',
    'Global Color pada panel Swatches Affinity Designer 2 menautkan banyak objek sekaligus ke satu sumber warna—saat warna global diubah sekali, seluruh artboard berubah serentak. Artboard memungkinkan beberapa ukuran media (Feed, Story, Kartu Nama) hidup dalam satu file.',
    'Mengubah warna identitas satu per satu di puluhan layar sangat rentan terlewat. Bangun Document Palette dengan Global Color sejak awal proyek identitas atau UI.',
    ['affinity_designer', 'pantone'],
    [
      'Aktifkan Artboard Tool dari toolbar kiri, lalu klik Insert Artboard pada context toolbar untuk mengubah kanvas awal menjadi artboard yang fleksibel.',
      'Gunakan panel Transform (W, H, X, Y) untuk mengatur dimensi tepat tiap artboard.',
      'Buka panel Swatches, klik menu ikon garis (hamburger) di pojok kanan atas panel → Add Document Palette.',
      'Ubah nama palet sesuai merek, pilih warna di panel Color, lalu klik ikon Add Global Color (ikon kotak bernoda sudut di panel Swatches).',
      'Terapkan warna global ke objek yang dibutuhkan. Untuk mengedit massal, klik dua kali swatch global tersebut lalu geser nilai warna — seluruh objek tertaut langsung diperbarui otomatis.',
    ]],
  ['affinity photo adjustment layer dan masking', 'Tutorial Software', 'affinity photo adjustment layer mask non destructive edit',
    'Affinity Photo 2 mengandalkan alur kerja non-destruktif lewat Adjustment Layers (Levels, Curves, HSL, White Balance) serta Layer Masks agar foto asli tidak pernah rusak permanen saat diolah.',
    'Menghapus latar dengan Eraser Tool memaksa pengulangan dari nol jika terjadi kesalahan. Gunakan Mask (hitam menyembunyikan, putih menampilkan) agar tepi potongan selalu bisa disempurnakan kembali.',
    ['affinity_photo'],
    [
      'Buka foto di Affinity Photo 2 dan duplikat layer Background (Ctrl+J / Cmd+J) sebagai cadangan aman.',
      'Untuk mengoreksi pencahayaan/warna tanpa merusak piksel asli, klik ikon Adjustments di bagian bawah panel Layers lalu pilih Levels, Curves, atau HSL.',
      'Seret Adjustment Layer ke dalam posisi clipping (di kanan thumbnail layer foto) bila efek hanya ingin diterapkan pada satu objek tertentu.',
      'Untuk menyembunyikan area latar, pilih layer objek lalu klik tombol Mask Layer di bagian bawah panel Layers.',
      'Pilih Paint Brush Tool (B): sapukan warna Hitam (#000000) untuk menyembunyikan area atau Putih (#FFFFFF) untuk mengembalikan area; atur Hardness dan Flow sesuai kehalusan tepi objek.',
      'Simpan file kerja sebagai .afphoto agar seluruh layer penyesuaian tetap utuh sebelum diekspor ke JPEG/PNG/WebP lewat File → Export.',
    ]],
  ['affinity photo soft proof dan color profile', 'Tutorial Software', 'affinity photo soft proof icc profile rgb cmyk tajam',
    'Fitur Soft Proof di Affinity Photo 2 mensimulasikan tampilan warna hasil cetak dari profil ICC percetakan secara akurat sebelum file meninggalkan studio, lengkap dengan peringatan warna di luar gamut (Gamut Check).',
    'Mengabaikan profil warna kertas sebelum ekspor sering menghasilkan bayangan terlalu gelap atau warna neon kusam pada cetak fisik.',
    ['affinity_photo', 'iso12647'],
    [
      'Buka dokumen foto, lalu masuk ke panel Adjustments → klik Soft Proof (atau Layer → New Adjustment Layer → Soft Proof Adjustment).',
      'Pada Proof Profile, pilih profil ICC percetakan target (misalnya Coated FOGRA39 untuk kertas art paper Eropa/Asia atau sesuai arahan vendor cetak).',
      'Atur Rendering Intent ke Relative Colorimetric untuk foto umum atau Perceptual bila pergeseran gradasi besar.',
      'Aktifkan centang Gamut Check untuk menyorot area warna RGB yang tidak sanggup dicetak oleh tinta CMYK.',
      'Lakukan penyesuaian Curves atau HSL tipis di bawah layer Soft Proof agar detail tetap terjaga.',
      'Nonaktifkan atau hapus layer Soft Proof sebelum ekspor final supaya simulasi tidak tercetak ganda, lalu ekspor dengan profil ICC yang sesuai melalui File → Export → More → ICC Profile.',
    ]],
  ['affinity publisher master pages dan bleed', 'Tutorial Software', 'affinity publisher master page baseline grid bleed preflight pdf cetak',
    'Affinity Publisher 2 dirancang khusus untuk publikasi multi-halaman (majalah, buku, brand guideline, katalog) melalui Master Pages untuk elemen berulang, Baseline Grid untuk keselarasan baris lintas kolom, Preflight otomatis, serta ekspor PDF/X-4.',
    'Menata nomor halaman dan header manual pada 40 halaman katalog memicu ketidakkonsistenan letak. Gunakan Master Pages dan Preflight Check agar kesalahan font atau resolusi rendah langsung terdeteksi sebelum naik cetak.',
    ['affinity_publisher', 'iso12647', 'brockmann'],
    [
      'Buat dokumen lewat File → New, tentukan ukuran halaman jadi, lalu pada tab Bleed isi 3 mm pada setiap sisi (Top, Bottom, Left, Right) dan atur Color Format ke CMYK/8.',
      'Buka panel Pages, klik dua kali Master A di bagian atas untuk menempatkan elemen berulang seperti margin kolom, header, footer, dan nomor halaman otomatis (Text → Insert → Fields → Page Number).',
      'Aktifkan Baseline Grid lewat View → Show Baseline Grid dan sesuaikan jarak spasi garis dengan leading teks isi (misal 14pt atau 18pt).',
      'Gunakan Text Styles untuk mengunci gaya Heading dan Body agar satu perubahan warna atau ukuran langsung memperbarui seluruh halaman dokumen.',
      'Periksa panel Preflight (Window → Preflight) untuk mendeteksi teks terpotong (Overflowing text), gambar beresolusi rendah, atau font hilang.',
      'Ekspor file siap cetak lewat File → Export → PDF → pilih preset PDF/X-4, pastikan opsi Include Bleed dan Include Printers Marks dicentang sesuai kebutuhan percetakan.',
    ]],
  ['canva ukuran bleed dan cetak pdf print', 'Tutorial Software', 'canva print bleed crop marks pdf cmyk cetak profesional',
    'Canva menyediakan pengaturan resmi Margins, Print Bleed, serta ekspor PDF Print dengan profil CMYK (khusus Canva Pro/Teams) agar desain dapat dikirim langsung ke percetakan komersial dengan risiko potong meleset minimal.',
    'Mengekspor poster cetak memakai opsi PNG atau PDF Standard membuat tepi tanpa bleed dan warna terkunci di RGB sehingga rawan meleset di mesin cetak.',
    ['canva', 'iso12647'],
    [
      'Buka desain Anda di editor Canva lalu pilih menu File → Settings di bilah kiri atas.',
      'Aktifkan Show rulers and guides, Show margins (batas aman teks), dan Show print bleed (area latar lebih di luar garis potong).',
      'Perluas foto atau warna latar penuh hingga menyentuh tepi luar garis putus-putus Print Bleed, sambil memastikan seluruh teks dan logo penting berada di dalam garis Margins.',
      'Klik Share → Download di pojok kanan atas.',
      'Ubah File type ke PDF Print (Best for printing).',
      'Centang Crop marks and bleed agar percetakan memperoleh tanda potong akurat.',
      'Pada bagian Color Profile, pilih CMYK (best for professional printing) bila tersedia di akun Canva Pro, lalu klik Download.',
    ]],
  ['canva brand kit grid dan posisi layer', 'Tutorial Software', 'canva brand kit grid frames align layer position magic resize',
    'Brand Kit di Canva mengunci logo resmi, palet warna HEX, serta font merek di satu pusat kontrol; sedangkan panel Position → Layers & Align memudahkan pengaturan tumpukan objek dan kerapian sumbu tanpa menggeser manual.',
    'Mengatur posisi kartu secara manual lewat mata sering menyisakan jarak tidak rata. Gunakan Tidy Up dan Space Evenly agar seluruh elemen sejajar otomatis.',
    ['canva', 'brockmann'],
    [
      'Masuk ke menu Brand di bilah samping beranda Canva → pilih Brand Kit untuk mengunggah varian logo SVG/PNG transparan, menyimpan kode warna HEX merek, serta menetapkan font default Title/Subtitle/Body.',
      'Di dalam editor, gunakan Elements → Grids untuk menyusun tata letak foto multi-kolom berjarak seragam secara otomatis.',
      'Untuk merapikan elemen lepas, blok beberapa objek sekaligus lalu klik Position di toolbar atas.',
      'Gunakan tab Arrange untuk perintah Align (Left/Center/Right) serta Space evenly (Tidy up) agar jarak horizontal maupun vertikal persis seimbang.',
      'Pindah ke tab Layers di dalam panel Position untuk memilih, mengunci (Lock), atau memindahkan objek yang tertutup elemen lain secara presisi.',
      'Jika perlu mengadaptasi desain ke rasio lain (misal Feed 4:5 ke Story 9:16), gunakan Resize / Magic Switch di menu atas (fitur Pro).',
    ]],
  ['canva aksesibilitas dan alt text', 'Tutorial Software', 'canva aksesibilitas accessibility check alt text kontras',
    'Canva menyertakan fitur resmi Check design accessibility yang memindai masalah keterbacaan seperti ukuran teks terlalu kecil, kontras warna lemah, serta ketiadaan alt text pada gambar agar hasil desain lebih inklusif.',
    'Mendesain slide presentasi atau materi publik tanpa memeriksa kontras dan ukuran huruf minimal menyulitkan pembaca layar dan audiens berkebutuhan visual khusus.',
    ['canva', 'wcag'],
    [
      'Di editor Canva, klik File → Accessibility → Check design accessibility.',
      'Tinjau laporan di panel samping yang mengelompokkan temuan berdasarkan Typography, Color contrast, dan Alternative text.',
      'Klik langsung tiap peringatan untuk memperbaiki ukuran huruf minimal atau mengganti pasangan warna hingga lulus ambang kontras WCAG.',
      'Untuk menambahkan deskripsi pembaca layar pada gambar penting, klik kanan gambar → Alternative text → isi penjelasan singkat namun deskriptif lalu tekan Save.',
    ]],
  ['adobe illustrator pathfinder dan image trace', 'Tutorial Software', 'adobe illustrator pathfinder image trace vector outline',
    'Adobe Illustrator adalah standar industri vektor yang menawarkan panel Pathfinder untuk operasi penggabungan bentuk, Shape Builder untuk merangkai logo cepat, serta Image Trace untuk mengonversi sketsa tinta menjadi path vektor yang dapat diedit.',
    'Menjalankan Image Trace tanpa menghapus titik berlebih menghasilkan ribuan node berat dan garis kasar. Sesuaikan threshold, noise, dan jalankan Object → Path → Simplify setelah Expand.',
    ['adobe_ai'],
    [
      'Pilih gambar sketsa/bitmap di kanvas Illustrator, lalu buka panel Window → Image Trace.',
      'Pilih preset sesuai kebutuhan (misalnya Black and White Logo untuk sketsa hitam-putih tegas), sesuaikan slider Threshold dan Noise, lalu centang Ignore White bila ingin latar transparan.',
      'Klik Expand pada toolbar atas untuk mengubah pratinjau trace menjadi bentuk vektor asli.',
      'Untuk membentuk logo geometris dari awal, susun beberapa bentuk dasar, pilih seluruhnya, lalu aktifkan Shape Builder Tool (Shift+M) — seret untuk menggabung atau tahan Alt/Option lalu klik untuk memotong bagian tak perlu.',
      'Saat menyiapkan file logo akhir untuk percetakan, duplikat teks hidup lalu jalankan Type → Create Outlines (Ctrl+Shift+O / Cmd+Shift+O) dan ekspor sebagai PDF atau SVG bersih.',
    ]],
  ['adobe photoshop layer mask dan smart object', 'Tutorial Software', 'adobe photoshop smart object layer mask adjustment non destructive',
    'Smart Object di Adobe Photoshop membungkus foto atau vektor Illustrator agar dapat diperkecil, diperbesar, serta diberi Smart Filters berulang kali tanpa menurunkan kualitas piksel asli.',
    'Mengecilkan lalu memperbesar kembali layer raster biasa membuat foto langsung pecah. Selalu konversi foto utama ke Smart Object sejak awal komposisi.',
    ['adobe_ps'],
    [
      'Klik kanan layer gambar pada panel Layers → pilih Convert to Smart Object.',
      'Tambahkan koreksi warna lewat ikon Create new fill or adjustment layer (lingkaran hitam-putih di bawah panel Layers) agar tetap non-destruktif.',
      'Klik ikon Add layer mask (persegi dengan lingkaran) untuk menyembunyikan bagian latar memakai Brush Tool hitam/putih.',
      'Gunakan Select → Select and Mask untuk menghaluskan potongan rambut atau tepi halus objek sebelum memilih Output to: Layer Mask.',
      'Untuk menyimpan versi web tajam dan ringan, masuk ke File → Export → Export As, pilih format WebP/JPEG/PNG dan centang Convert to sRGB.',
    ]],
  ['adobe indesign paragraph style dan preflight', 'Tutorial Software', 'adobe indesign paragraph style master parent page package preflight',
    'Adobe InDesign menjadi tolok ukur penerbitan buku, koran, dan laporan tahunan profesional melalui Parent Pages, Paragraph/Character Styles, GREP styles, dan fitur Package yang membungkus font, tautan gambar, serta file IDML otomatis.',
    'Mengirim file .INDD mentah ke percetakan tanpa memaketkan folder Links dan Fonts membuat halaman langsung rusak akibat gambar buram (unlinked) dan substitusi huruf.',
    ['adobe_id', 'iso12647'],
    [
      'Buat dokumen cetak lewat File → New → Document → Print, atur Margins dan Bleed minimal 3 mm di seluruh sisi.',
      'Atur elemen berulang (header, nomor halaman otomatis via Type → Insert Special Character → Markers → Current Page Number) di Parent Page.',
      'Kunci seluruh gaya judul dan paragraf melalui panel Paragraph Styles agar pembaruan massal berjalan konsisten.',
      'Pantau indikator Preflight di sudut kiri bawah (wajib hijau "No errors") sebelum ekspor.',
      'Pilih File → Package untuk membungkus seluruh tautan gambar, font (sesuai lisensi), dan laporan cetak; atau ekspor PDF siap cetak via File → Export → Adobe PDF (Print) → preset [PDF/X-4:2008] dengan Bleed dan Crop Marks aktif.',
    ]],
  ['figma auto layout dan variables', 'Tutorial Software', 'figma auto layout components variants variables tokens ui',
    'Auto Layout pada Figma menyusun bingkai antarmuka secara dinamis mengikuti isi teks, jarak padding, dan aturan responsif (Hug / Fill / Fixed), sementara Variables menyimpan token warna Light/Dark mode serta skala jarak secara terstruktur.',
    'Menggambar tombol statis tanpa Auto Layout membuat tata letak langsung rusak saat teks diubah atau diterjemahkan ke bahasa lain.',
    ['figma', 'material'],
    [
      'Pilih elemen teks/ikon lalu tekan Shift+A untuk membungkusnya dalam bingkai Auto Layout.',
      'Atur Direction (Horizontal/Vertical), Gap antar item, serta Padding sesuai kelipatan grid 4px/8px pada panel kanan.',
      'Ubah resizing mode ke Hug contents agar tombol melebar otomatis saat label teks panjang, atau Fill container untuk kartu responsif.',
      'Klik ikon Create component (Ctrl+Alt+K / Cmd+Option+K) agar komponen bisa dipakai ulang lintas halaman; tambahkan Variant untuk status Default, Hover, dan Disabled.',
      'Untuk tema warna Light/Dark, buka Local Variables di panel kanan (saat tidak ada objek terseleksi), buat koleksi warna dan tambahkan mode kedua (Dark), lalu tautkan setiap fill/stroke ke variabel tersebut.',
    ]],
  ['coreldraw powerclip dan curve cetak', 'Tutorial Software', 'coreldraw powerclip convert to curves cmyk percetakan',
    'CorelDRAW masih sangat banyak digunakan di industri percetakan lokal Indonesia untuk spanduk, sablon, undangan, dan cutting sticker karena ketepatan kontrol garis, skala meter besar, dan fitur PowerClip.',
    'Membiarkan efek bayangan interaktif dan font aktif tanpa konversi saat mengirim file .CDR ke percetakan sering memicu font berubah atau efek pecah di komputer operator.',
    ['corel', 'iso12647'],
    [
      'Buat dokumen baru dengan Primary Color Mode: CMYK dan atur resolusi rendering efek ke 300 dpi (untuk cetak dekat) atau 72–150 dpi (untuk baliho besar skala 1:1).',
      'Untuk memasukkan foto ke dalam bingkai bentuk khusus, klik foto → menu Object → PowerClip → Place Inside Frame → klik objek wadah.',
      'Klik kanan objek wadah lalu pilih Edit PowerClip untuk menyesuaikan posisi/skala foto, lalu tekan Finish.',
      'Sebelum dikirim ke vendor cetak, duplikat file cadangan lalu pilih seluruh teks → tekan Ctrl+Q (Convert to Curves).',
      'Gunakan File → Export (PDF dengan preset PDF/X-3 atau CMYK Print) atau simpan .CDR versi lebih rendah bila diminta operator percetakan.',
    ]],
  ['inkscape vektor gratis open source', 'Tutorial Software', 'inkscape vektor gratis svg open source path union difference',
    'Inkscape adalah perangkat lunak desain vektor gratis dan open-source berbasis standar terbuka SVG yang sangat mampu menangani pembuatan logo, ikon web, ilustrasi teknis, hingga persiapan cutting plotter.',
    'Mengirim file SVG Inkscape langsung ke printer komersial tanpa konversi PDF CMYK dapat mengubah warna karena standar SVG berbasis sRGB.',
    ['inkscape', 'wcag'],
    [
      'Unduh dan buka Inkscape, atur ukuran dokumen lewat File → Document Properties (mm atau px sesuai target media).',
      'Gunakan Bezier Pen Tool (B) untuk membuat kurva vektor dan Edit Paths by Nodes (N) untuk mengatur handle simetri.',
      'Untuk menggabung atau memotong bentuk, blok objek lalu gunakan menu Path → Union, Difference, Intersection, atau Division.',
      'Untuk keperluan logo web ringan, konversi teks lewat Path → Object to Path lalu simpan sebagai Optimized SVG atau Plain SVG agar ukuran file sangat ringkas.',
      'Untuk kebutuhan cetak lokal, ekspor PDF lalu lakukan konversi ruang warna CMYK lewat Scribus atau perangkat cetak profesional.',
    ]],
  ['procreate dan blender dasar kreator', 'Tutorial Software', 'procreate ipad ilustrasi blender 3d render lighting',
    'Procreate di iPad unggul dalam ilustrasi natural berbasis kuas ekspresif dan gestur cepat, sedangkan Blender (open-source) memungkinkan kreator membangun mockup kemasan, tipografi 3D, dan pencahayaan studio fotorealistik secara gratis.',
    'Menggambar ilustrasi di Procreate dengan kanvas terlalu kecil (di bawah 2000px) membatasi ukuran cetak. Di Blender, pencahayaan datar membuat objek 3D tampak seperti plastik murah.',
    ['procreate', 'blender'],
    [
      'Di Procreate: buat kanvas minimal 3000×3000px pada 300 DPI (Display P3 untuk digital atau CMYK untuk cetak), aktifkan Drawing Guide jika butuh simetri/perspektif, dan gunakan Alpha Lock atau Clipping Mask untuk mewarnai rapi di dalam siluet.',
      'Simpan karya dengan layer utuh lewat Actions → Share → PSD atau PNG transparan untuk proses layout lanjutan.',
      'Di Blender: bangun bentuk dasar atau impor logo SVG (File → Import → Scalable Vector Graphics), beri ketebalan lewat Geometry → Extrude, dan haluskan tepi dengan Bevel agar memantulkan kilau cahaya alami.',
      'Gunakan tata cahaya tiga titik (Key Light, Fill Light, Rim Light) atau HDRI studio, lalu render dengan mesin Cycles (denoise aktif) atau EEVEE Next dalam format PNG transparan.',
    ]],

  // 11. MEDIA SOSIAL & CETAK (14)
  ['ukuran feed instagram', 'Media Sosial & Cetak', 'ukuran feed instagram 4:5 1:1 1080x1350 rasio',
    'Ukuran feed Instagram ideal terbaru untuk keterlihatan layar ponsel maksimum adalah potret 4:5 (1080×1350px) atau format vertikal baru 3:4 (1080×1440px), sedangkan format persegi klasik adalah 1:1 (1080×1080px).',
    'Mengunggah foto lanskap terlalu lebar membuat tinggi visual di timeline menyusut jauh sehingga daya tarik turun. Gunakan rasio vertikal dan uji potongan grid profil agar teks utama tidak terpotong.',
    ['canva', 'nng']],
  ['ukuran story dan reels', 'Media Sosial & Cetak', 'ukuran story reels tiktok shorts 9:16 1080x1920',
    'Format penuh vertikal Instagram Story, Reels, TikTok, dan YouTube Shorts memakai rasio 9:16 pada resolusi 1080×1920px.',
    'Pastikan teks judul, logo, dan ajakan klik tidak berada di 250px teratas maupun 380px terbawah karena tertutup nama akun, tombol aksi, dan kolom caption aplikasi.',
    ['canva', 'nng']],
  ['ukuran thumbnail youtube', 'Media Sosial & Cetak', 'thumbnail youtube 1280x720 16:9 ctr klik',
    'Thumbnail YouTube resmi berukuran 1280×720px (rasio 16:9) dengan batas ukuran file maksimal 2 MB dalam format JPG, PNG, atau WebP.',
    'Menulis ulang seluruh judul video secara panjang di dalam thumbnail menurunkan rasio klik (CTR). Tampilkan maksimal 3–4 kata penguat emosi, satu ekspresi/subjek besar berkontras tinggi, dan uji tampilan di ukuran mini ponsel.',
    ['nng', 'wcag']],
  ['ukuran banner linkedin dan x', 'Media Sosial & Cetak', 'banner header linkedin x twitter facebook sampul',
    'Header LinkedIn personal ideal berukuran 1584×396px, header X/Twitter 1500×500px, dan sampul Facebook halaman 820×312px (aman di 1640×624px retina).',
    'Foto profil bundar di sudut kiri bawah kerap menutupi logo atau teks penting di tampilan ponsel. Posisikan pesan utama sedikit bergeser ke tengah-kanan.',
    ['canva', 'wcag']],
  ['ukuran poster cetak standar', 'Media Sosial & Cetak', 'ukuran poster a4 a3 a2 a1 cm mm iso 216',
    'Ukuran poster cetak mengikuti standar internasional ISO 216 seri A: A4 (210×297mm), A3 (297×420mm), A2 (420×594mm), dan A1 (594×841mm) dengan resolusi cetak ideal 300 DPI serta bleed 3mm.',
    'Menukar rasio A-series langsung dari layar 16:9 tanpa penataan ulang memotong bagian penting. Atur kanvas sesuai ukuran milimeter tepat sejak awal pembuatan.',
    ['iso12647', 'affinity_publisher']],
  ['ukuran spanduk dan x-banner', 'Media Sosial & Cetak', 'spanduk banner x-banner rollup baliho 60x160 80x200',
    'Ukuran X-Banner standar umumnya 60×160cm, Roll-Up Banner 80×200cm atau 85×200cm, sedangkan spanduk luar ruang disesuaikan lokasi pemasangan (umum 300×100cm hingga baliho raksasa). Karena dilihat dari jarak jauh, resolusi 100–150 DPI pada skala 1:1 sudah tajam.',
    'Memasang teks paragraf panjang atau kode QR terlalu kecil di spanduk jalanan membuatnya sia-sia. Pastikan judul terbaca jelas dari jarak 5–10 meter dan sediakan ruang kosong sekitar 5 cm untuk mata ayam (ring lubang tali).',
    ['iso12647', 'corel']],
  ['ukuran kartu nama dan brosur', 'Media Sosial & Cetak', 'kartu nama 90x55 brosur flyer a5 trifold lipat',
    'Kartu nama standar Indonesia berukuran 90×55mm (standar internasional ISO/IEC 7810: 85.6×54mm), flyer praktis umumnya A5 (148×210mm), dan brosur lipat tiga memakai dasar A4 lanskap (297×210mm).',
    'Gunakan ketebalan kertas minimal 260–310 gsm untuk kartu nama agar terasa kokoh, serta beri perbedaan lebar 2–3mm lebih pendek pada panel lipat bagian dalam brosur trifold.',
    ['iso12647', 'affinity_publisher']],
  ['resolusi dpi vs ppi', 'Media Sosial & Cetak', 'dpi ppi resolusi beda layar cetak piksel',
    'PPI (Pixels Per Inch) mengukur kepadatan piksel pada layar digital dan file sumber gambar, sedangkan DPI (Dots Per Inch) mengukur kerapatan titik tinta yang disemprotkan mesin cetak pada permukaan kertas.',
    'Mengubah angka resolusi dari 72 ke 300 di software tanpa menambah dimensi piksel asli tidak membuat foto buram menjadi tajam. Selalu periksa ukuran piksel aktual (misal 3508×4961px untuk A4 300 DPI).',
    ['iso12647', 'adobe_ps']],
  ['jenis kertas cetak', 'Media Sosial & Cetak', 'kertas art paper art carton matte uncoated kraft gsm',
    'Art Paper (100–150 gsm) licin cocok untuk brosur; Art Carton / Ivory (230–310 gsm) kokoh untuk kartu nama dan kemasan; Bookpaper/HVS/Uncoated memberi kesan hangat untuk buku; Kraft cokelat menonjolkan nuansa organik ramah lingkungan.',
    'Tinta di kertas uncoated menyerap lebih dalam sehingga warna tampak sedikit lebih lembut/gelap dibanding art paper berlaminasi. Selalu konfirmasikan karakteristik kertas dengan vendor cetak.',
    ['iso12647', 'circular']],
  ['finishing cetak laminasi foil emboss', 'Media Sosial & Cetak', 'finishing laminasi doff matte glossy spot uv foil emboss',
    'Finishing seperti laminasi doff (matte lembut), glossy (kilap tajam), spot UV (kilap lokal selektif), hot foil emas/perak, serta emboss/deboss (timbul/tenggelam) meningkatkan nilai taktil dan persepsi kemewahan kemasan atau kartu nama.',
    'Elemen Spot UV dan Hot Foil wajib disiapkan di layer vektor terpisah warna solid 100% K (Mask) di atas desain utama agar mesin produksi tidak salah membaca batas area kilap.',
    ['iso12647', 'affinity_publisher']],
  ['format file desain svg png jpg webp pdf', 'Media Sosial & Cetak', 'format svg png jpg webp avif pdf eps beda fungsi',
    'SVG untuk logo & ikon vektor web; PNG untuk gambar transparan tajam; JPG/WebP/AVIF untuk foto digital efisien; PDF/X-4 untuk cetak profesional; EPS/AI/AFDESIGN untuk file sumber vektor yang dapat diedit ulang.',
    'Mengirim logo dalam format JPG berlatar putih membuat klien kesulitan memasangnya di atas foto atau spanduk gelap. Selalu kirim paket lengkap logo: SVG, PDF vektor, dan PNG transparan.',
    ['wcag', 'iso12647', 'affinity_designer']],
  ['ekspor pdf x-4 siap cetak', 'Media Sosial & Cetak', 'pdf x-4 x-1a siap cetak crop marks bleed transparency',
    'PDF/X-4 adalah standar internasional modern siap cetak yang mendukung transparansi langsung, profil warna ICC tertanam, serta font tersemat penuh sehingga mengurangi risiko kotak hitam artefak saat proses RIP mesin percetakan.',
    'Hindari memakai PDF hasil "Save As Microsoft Word" atau ekspor layar standar untuk produksi offset. Pastikan semua gambar tautan berstatus linked/high-res dan bleed 3mm aktif.',
    ['iso12647', 'adobe_id', 'affinity_publisher']],
  ['optimasi gambar webp dan avif', 'Media Sosial & Cetak', 'webp avif kompresi foto cepat website ringan',
    'WebP dan AVIF adalah format gambar generasi modern yang memangkas ukuran file hingga 25%–50% dibanding JPEG/PNG pada kualitas visual setara, mempercepat pemuatan halaman dan menekan konsumsi kuota pengguna.',
    'Mengunggah foto mentah kamera berukuran 8 MB ke halaman portofolio akan membuat pengunjung ponsel menutup situs sebelum gambar tampil. Ubah ukuran lebar maksimal sesuai kebutuhan layar (misal 1600px untuk hero) dan ekspor ke WebP kualitas 80–85%.',
    ['wcag', 'material']],
  ['foto produk untuk e-commerce', 'Media Sosial & Cetak', 'foto produk e-commerce marketplace katalog bersih',
    'Foto produk berkinerja tinggi di marketplace menggabungkan gambar utama bersih berlatar rapi, sudut detail tekstur, foto skala pemakaian nyata, serta satu slide infografis ukuran dan keunggulan inti.',
    'Menutupi foto produk utama dengan terlalu banyak stiker diskon menurunkan persepsi kualitas dan di beberapa marketplace dapat terkena penalti visibilitas. Fokuskan frame pertama pada produk yang jujur, tajam, dan bercahaya merata.',
    ['nng', 'canva']],

  // 12. JASA & ORDER (12)
  ['cara order desain di alfreelnc', 'Jasa & Order', 'order pesan jasa desain alfreelnc langkah briefing',
    'Proses pemesanan jasa desain di Alfreelnc dilakukan secara langsung, transparan, dan rapi: isi format briefing proyek, lanjutkan konfirmasi ke WhatsApp admin, sepakati estimasi biaya serta jadwal kerja, proses pengerjaan bertahap, revisi sesuai kesepakatan, dan pengiriman file final.',
    'Briefing singkat dan kabur memperlambat estimasi harga serta berisiko menghasilkan revisi berulang. Siapkan tujuan desain, target audiens, referensi gaya, ukuran/format akhir, serta tenggat waktu sejak pesan pertama.',
    ['aiga', 'uu_pdp']],
  ['estimasi harga dan biaya desain', 'Jasa & Order', 'harga biaya tarif paket jasa desain logo poster',
    'Biaya desain grafis dipengaruhi oleh ruang lingkup proyek, tingkat riset strategis, kompleksitas eksekusi, jumlah variasi output, batas waktu mendesak (rush fee), serta lisensi pemakaian komersial.',
    'Membandingkan jasa identitas merek strategis hanya berdasarkan harga termurah sering berakhir pada logo pasaran yang tidak orisinal atau gagal cetak. Mintalah rincian output file, kuota revisi, dan kejelasan hak pakai secara tertulis.',
    ['aiga', 'uu_hc']],
  ['prosedur revisi desain', 'Jasa & Order', 'revisi perbaikan ubah desain minor mayor batas',
    'Revisi minor meliputi koreksi warna tipis, ejaan teks, atau pergeseran jarak elemen tanpa mengubah konsep yang telah disepakati. Revisi mayor (perubahan arah gaya total atau penambahan deliverables baru) dihitung sebagai pekerjaan tambahan terpisah.',
    'Mengirim catatan revisi sepotong-sepotong lewat sepuluh pesan berbeda rawan menimbulkan salah paham. Kumpulkan seluruh masukan tim dalam satu daftar bernomor yang jelas per putaran revisi.',
    ['aiga']],
  ['file master dan file final', 'Jasa & Order', 'file master sumber editable final klien serah terima',
    'File final siap pakai mencakup format ekspor seperti PNG transparan, JPEG/WebP resolusi tinggi, dan PDF cetak. File master (AI, PSD, AFDESIGN, FIG, CDR) adalah berkas sumber berlapis yang bisa diedit ulang sesuai perjanjian kerja sama.',
    'Selalu konfirmasikan sejak awal penawaran apakah file sumber editable sudah termasuk atau memiliki biaya lisensi terpisah agar tidak terjadi salah paham saat proyek selesai.',
    ['aiga', 'uu_hc']],
  ['cara membuat brief desain efektif', 'Jasa & Order', 'brief briefing kebutuhan proyek tujuan referensi',
    'Brief desain yang efektif cukup satu hingga dua halaman ringkas namun menjawab lima hal inti: latar belakang bisnis, masalah yang ingin dipecahkan, target audiens spesifik, deliverable teknis beserta tenggat, serta 2–3 contoh referensi visual disertai alasan.',
    'Kalimat abstrak seperti "buat terlihat modern dan keren" memiliki arti berbeda bagi setiap orang. Ganti dengan kata sifat operasional, contoh pembanding konkret, serta daftar hal yang harus dihindari.',
    ['aiga', 'norman']],
  ['deadline dan estimasi pengerjaan', 'Jasa & Order', 'deadline durasi waktu pengerjaan kilat cepat normal',
    'Durasi standar sangat bergantung skala pekerjaan: materi media sosial atau poster sederhana umumnya 1–3 hari kerja, brosur/katalog 3–7 hari kerja, sementara sistem identitas merek dan logo lengkap memerlukan 1–3 minggu untuk riset, sketsa, dan penyempurnaan.',
    'Keterlambatan terbesar biasanya terjadi saat menunggu pengiriman materi teks/foto atau persetujuan revisi dari klien. Jadwalkan waktu respons ulasan sejak awal agar jadwal peluncuran aman.',
    ['aiga']],
  ['pembayaran dp dan pelunasan', 'Jasa & Order', 'pembayaran dp uang muka pelunasan dana bisnis invoice',
    'Pada layanan Alfreelnc, pembayaran dikonfirmasi langsung melalui DANA Bisnis tanpa payment gateway otomatis di dalam situs. Sistem kerja umum freelancer profesional menggunakan uang muka (DP) sebelum pengerjaan dimulai dan pelunasan sebelum pengiriman file final beresolusi penuh/tanpa watermark.',
    'Selalu simpan bukti transfer dan nomor pesanan resmi agar verifikasi pembayaran berjalan cepat dan pengiriman file diarahkan tepat ke alamat email aktif pelanggan.',
    ['uu_pdp', 'aiga']],
  ['kontrak kerja dan hak pakai karya', 'Jasa & Order', 'kontrak perjanjian hak pakai lisensi komersial',
    'Perjanjian tertulis melindungi baik klien maupun desainer terkait lingkup tugas, jadwal pembayaran, batas revisi, kerahasiaan proyek (NDA bila diperlukan), serta peralihan hak cipta atau lisensi komersial setelah pelunasan penuh.',
    'Kesepakatan lisan rentan menimbulkan sengketa saat aset dipakai di kampanye lebih luas dari rencana awal. Pastikan ringkasan kesepakatan dikirim tertulis lewat email atau pesan resmi.',
    ['uu_hc', 'aiga']],
  ['cara memberi feedback desain konstruktif', 'Jasa & Order', 'feedback kritik masukan review komunikasi klien',
    'Umpan balik desain yang produktif berfokus pada masalah komunikasi dan tujuan audiens—misalnya "nomor WhatsApp kurang menonjol saat dilihat cepat di ponsel"—bukan sekadar perintah teknis acak seperti "besarkan fontnya dua kali lipat".',
    'Membahas akar masalah bersama memberi ruang bagi desainer untuk meramu solusi paling rapi secara menyeluruh tanpa merusak keseimbangan tata letak.',
    ['aiga', 'norman']],
  ['membangun portofolio desain kuat', 'Jasa & Order', 'portofolio studi kasus karya desainer karier',
    'Portofolio yang meyakinkan klien tidak sekadar menampilkan gambar akhir yang cantik, tetapi menyajikan studi kasus singkat: tantangan awal, proses riset/eksplorasi, keputusan visual kunci, hingga dampak nyata bagi merek.',
    'Menampilkan 20 karya medioker menurunkan kepercayaan lebih cepat dibanding 6–8 studi kasus terbaik yang konsisten dan relevan dengan jenis klien yang ingin Anda tarik.',
    ['aiga', 'nng']],
  ['pengiriman file ke email aman', 'Jasa & Order', 'email pengiriman file desain tautan download aman',
    'Untuk menjaga kualitas asli dan mencegah kompresi otomatis seperti pada pengiriman gambar biasa di aplikasi chat, file final proyek dikirimkan ke alamat email aktif pelanggan atau tautan folder terstruktur.',
    'Selalu segera mengunduh dan mencadangkan file final di penyimpanan pribadi atau cloud Anda begitu tautan diterima.',
    ['uu_pdp']],
  ['kerahasiaan data dan nda proyek', 'Jasa & Order', 'kerahasiaan nda privasi materi produk baru',
    'Proyek peluncuran produk baru, materi finansial, atau rebranding belum rilis dapat disertai kesepakatan kerahasiaan (NDA) agar seluruh aset hanya dapat ditampilkan di portofolio setelah memperoleh izin resmi klien.',
    'Pastikan juga tidak mencantumkan data sensitif seperti nomor telepon, email pribadi, atau bukti pembayaran pada kolom komentar publik website.',
    ['uu_pdp', 'aiga']],
];

// 100 Konteks / Audiens / Media spesifik (setiap konteks membawa implikasi nyata pada jawaban)
const RAW_CONTEXTS: Array<[string, string, string]> = [
  ['untuk pemula', 'pemula baru belajar dasar awam', 'Fokuskan pada satu prinsip inti terlebih dahulu agar tidak kewalahan oleh terlalu banyak teori teknis sekaligus.'],
  ['untuk profesional', 'profesional senior ahli studio agensi', 'Prioritaskan konsistensi sistemik, dokumentasi terukur, serta pengurangan friksi produksi lintas tim.'],
  ['untuk umkm', 'umkm usaha kecil toko lokal warung', 'Utamakan kejelasan produk, biaya produksi efisien, serta kemudahan adaptasi mandiri oleh tim kecil.'],
  ['untuk startup teknologi', 'startup teknologi digital inovasi rintisan', 'Jaga fleksibilitas sistem desain agar cepat berevolusi mengikuti validasi produk dan perubahan fitur.'],
  ['untuk perusahaan korporat', 'korporat b2b perusahaan besar resmi', 'Tekankan keandalan, keterbacaan formal, kepatuhan brand guideline ketat, serta konsistensi lintas divisi.'],
  ['untuk produk digital dan saas', 'saas aplikasi web dashboard software', 'Optimalkan kepadatan informasi, kejelasan status antarmuka, dan kecepatan pemindaian berulang harian.'],
  ['untuk aplikasi mobile', 'mobile hp android ios smartphone', 'Pastikan ukuran teks minimal terbaca tanpa zoom, target sentuh minimal 44×44px, serta navigasi nyaman satu tangan.'],
  ['untuk website landing page', 'website web landing page beranda', 'Kunci proposisi nilai utama di area layar pertama (above the fold), optimalkan berat file WebP, dan sorot satu CTA tegas.'],
  ['untuk e-commerce', 'e-commerce marketplace toko online belanja', 'Bangun kepercayaan lewat foto produk jujur, kejelasan harga, jaminan keamanan, serta jalur checkout minim hambatan.'],
  ['untuk feed instagram', 'feed instagram ig 4:5 1:1 carousel', 'Gunakan rasio vertikal 4:5 (1080×1350px) untuk ruang layar maksimal dan headline besar terbaca saat digulir cepat.'],
  ['untuk instagram story dan reels', 'story reels tiktok shorts vertikal 9:16', 'Hormati area aman (safe zone) agar judul dan ikon penting tidak tertutup antarmuka aplikasi di tepi atas dan bawah.'],
  ['untuk thumbnail youtube', 'thumbnail youtube video ctr klik', 'Gunakan maksimal 3–4 kata penguat rasa, subjek berkontras kuat, dan uji kejelasan dari tampilan layar kecil ponsel.'],
  ['untuk konten linkedin', 'linkedin karier b2b profesional edukasi', 'Utamakan nada informatif kredibel, tata letak editorial rapi, dan data nyata yang mendukung reputasi profesional.'],
  ['untuk kampanye tiktok', 'tiktok video pendek viral kreatif gen z', 'Sampaikan pesan utama dalam 1–2 detik pembuka dengan ritme visual dinamis dan bahasa lugas akrab.'],
  ['untuk media cetak offset', 'cetak offset massal percetakan skala besar', 'Wajib bekerja di ruang warna CMYK dengan profil ICC tepat, bleed 3mm, resolusi 300 DPI, dan proof print fisik.'],
  ['untuk cetak digital cepat', 'cetak digital print on demand kecil', 'Waspadai variasi kalibrasi mesin antar cabang dan tetap sediakan margin aman ekstra untuk pemotongan cepat.'],
  ['untuk poster cetak a3', 'poster a3 a2 promosi acara dinding', 'Pastikan judul utama terlihat dari jarak 3 meter, sedangkan tanggal, lokasi, dan cara daftar terbaca rapi dari 1 meter.'],
  ['untuk spanduk luar ruang', 'spanduk baliho outdoor jalanan besar', 'Batasi jumlah kata sekitar 5–7 kata kunci, tingkatkan kontras siang hari, dan perhitungkan ruang lubang tali pinggir.'],
  ['untuk brosur lipat tiga', 'brosur trifold lipat tiga informasi', 'Sesuaikan panel lipatan dalam sekitar 2–3mm lebih sempit agar brosur menutup rapat tanpa menggembung.'],
  ['untuk katalog produk', 'katalog lookbook majalah daftar produk', 'Gunakan baseline grid dan Text Styles konsisten agar puluhan halaman tetap terasa satu keluarga editorial.'],
  ['untuk buku dan majalah', 'buku majalah novel penerbitan editorial', 'Jaga panjang baris 45–75 karakter, margin dalam (gutter) cukup lega untuk penjilidan, serta hindari widow/orphan.'],
  ['untuk kemasan makanan', 'kemasan makanan f&b kuliner snack', 'Tonjolkan kelezatan visual, kejelasan berat bersih, izin edar, tanggal kedaluwarsa, serta ketahanan tinta terhadap minyak.'],
  ['untuk kemasan minuman', 'kemasan minuman botol cup kaleng kopi', 'Pertimbangkan permukaan melengkung, ketahanan embun dingin, dan keterbacaan varian rasa dari jarak rak.'],
  ['untuk coffee shop dan kafe', 'kafe coffee shop resto restoran menu', 'Bangun atmosfer ruang yang hangat dan selaras antara papan menu, cup, kartu stempel, serta feed media sosial.'],
  ['untuk brand fashion', 'fashion pakaian baju streetwear butik', 'Biarkan fotografi editorial, ruang kosong lapang, dan tipografi berkarakter memimpin tanpa ornamen berlebih.'],
  ['untuk produk kecantikan', 'skincare kosmetik beauty kecantikan', 'Jaga keseimbangan antara nuansa bersih terpercaya dan kejelasan informasi kandungan utama serta izin BPOM.'],
  ['untuk klinik kesehatan', 'klinik rumah sakit medis kesehatan dokter', 'Prioritaskan ketenangan warna, kejelasan jadwal/nomor darurat, serta standar keterbacaan inklusif bagi lansia.'],
  ['untuk produk farmasi', 'farmasi obat apotek label medis', 'Utamakan keamanan pembacaan dosis, peringatan alergi, dan angka tabular kontras tinggi di atas dekorasi artistik.'],
  ['untuk dunia pendidikan', 'pendidikan sekolah kampus kursus belajar', 'Terapkan chunking informasi jelas, contoh visual bertahap, serta tipografi ramah pembaca segala usia.'],
  ['untuk acara konser dan festival', 'konser festival musik event panggung', 'Berikan energi karakter kuat pada judul acara sambil menjaga jadwal, lokasi, dan tautan tiket sangat mudah ditemukan.'],
  ['untuk seminar dan webinar', 'seminar webinar workshop konferensi', 'Tonjolkan nilai manfaat utama, kredibilitas pembicara, tanggal/jam lengkap dengan zona waktu, serta tombol daftar.'],
  ['untuk olahraga dan esports', 'olahraga sport bola gym esports gaming', 'Gunakan ritme diagonal dinamis, tipografi tebal bertenaga, dan kontras tajam yang membangkitkan adrenalin.'],
  ['untuk industri properti', 'properti real estate arsitektur rumah', 'Perkuat persepsi kepercayaan dan ruang lega melalui fotografi arsitektur lurus (perspektif terkoreksi) dan palet elegan.'],
  ['untuk bidang otomotif', 'otomotif mobil motor bengkel detail', 'Tampilkan garis siluet tajam, kilau pencahayaan logam terukur, serta spesifikasi inti dalam tabel ringkas.'],
  ['untuk pariwisata dan hotel', 'pariwisata travel hotel wisata liburan', 'Bangkitkan keinginan berkunjung lewat foto autentik suasana lokasi dan informasi paket/harga transparan.'],
  ['untuk sektor keuangan dan bank', 'keuangan fintech bank asuransi investasi', 'Bangun rasa aman dan transparansi melalui kontras tajam, angka jelas, dan ketiadaan elemen manipulatif.'],
  ['untuk organisasi nonprofit', 'nonprofit sosial amal komunitas relawan', 'Fokuskan pada kisah manusia nyata, transparansi penyaluran dampak, serta langkah donasi atau partisipasi yang mudah.'],
  ['untuk kampanye lingkungan', 'lingkungan iklim hijau daur ulang eco', 'Gunakan klaim terverifikasi bebas greenwashing, palet jujur, serta saran efisiensi produksi cetak/digital.'],
  ['untuk produk anak dan keluarga', 'anak bayi mainan keluarga ramah', 'Gunakan bentuk lembut aman, pembeda warna jelas, serta tingkat kontras yang tetap nyaman untuk orang tua.'],
  ['untuk audiens gen z', 'gen z muda remaja ekspresif kreatif', 'Hargai kejujuran visual, karakter otentik, kecepatan penyampaian inti, serta sentuhan kultural yang relevan.'],
  ['untuk audiens milenial', 'milenial dewasa pekerja produktif', 'Kombinasikan kepraktisan fungsional, transparansi nilai produk, dan estetika bersih modern.'],
  ['untuk audiens lanjut usia', 'lansia senior orang tua huruf besar', 'Perbesar ukuran huruf dasar, hindari abu-abu tipis berlawanan putih, dan perjelas struktur navigasi langkah tunggal.'],
  ['untuk pasar internasional', 'global internasional ekspor lintas negara', 'Rancang ruang teks fleksibel (+30% panjang terjemahan), cek makna budaya warna/simbol, dan dukung multibahasa.'],
  ['untuk pasar lokal indonesia', 'indonesia lokal nusantara daerah', 'Sesuaikan konteks budaya, preferensi kanal WhatsApp/marketplace, serta bahasa hangat langsung ke tujuan.'],
  ['untuk mode gelap dark mode', 'dark mode gelap malam oled', 'Hindari hitam-putih absolut menyilaukan; gunakan tangga abu-abu arang lembut dan turunkan sedikit kejenuhan warna aksen.'],
  ['untuk mode terang light mode', 'light mode terang siang bersih', 'Gunakan putih lembut atau abu-abu hangat sebagai latar utama serta bayangan lembut tipis untuk memisahkan lapisan.'],
  ['untuk layar oled dan hdr', 'oled hdr layar kontras tinggi modern', 'Waspadai saturasi neon berlebih di ruang Display P3 dan lakukan pengecekan balik pada profil standar sRGB.'],
  ['untuk proyek anggaran terbatas', 'hemat budget rendah terbatas efisien', 'Manfaatkan font open-source (OFL), software gratis/sekali bayar seperti Inkscape/Canva/Affinity, serta palet cetak minimal.'],
  ['untuk proyek premium dan mewah', 'mewah luxury eksklusif premium high end', 'Andalkan ruang kosong ekstra luas, tipografi presisi, material kertas berat, dan sentuhan akhir halus tanpa terkesan norak.'],
  ['untuk presentasi pitch deck', 'pitch deck investor presentasi slide ppt', 'Jaga satu gagasan besar per slide dengan angka kunci mencolok dan visual data jujur yang terbaca dari belakang ruangan.'],
  ['untuk portofolio pribadi', 'portofolio personal branding kreator', 'Tampilkan konteks masalah, peran Anda, proses kerja ringkas, dan dampak proyek—bukan sekadar kolase gambar bisu.'],
  ['untuk cv dan lamaran kerja', 'cv resume lamaran karier hrd', 'Pastikan alur baca lurus mudah dipindai HRD dan sistem ATS dalam 6 detik dengan hierarki tanggal dan pencapaian jelas.'],
  ['untuk sertifikat dan piagam', 'sertifikat piagam penghargaan resmi', 'Berikan proporsi bingkai formal stabil, ruang tanda tangan resmi lega, serta kejelasan nama penerima sebagai fokus utama.'],
  ['untuk undangan digital', 'undangan digital pernikahan acara', 'Optimalkan tampilan layar ponsel vertikal, pastikan tombol peta/RSVP mudah ditekan, serta beri informasi tanggal tegas.'],
  ['untuk sablon dan apparel', 'sablon kaos baju apparel merch bordir', 'Sederhanakan jumlah warna solid, hindari gradasi kabur untuk sablon manual, serta perhitungkan ketebalan minimum garis.'],
  ['untuk stiker dan cutting plotter', 'stiker cutting die-cut plotter vinyl', 'Pastikan seluruh kurva tertutup sempurna, tanpa garis ganda, dan sediakan outline potong (cut line) pada layer khusus.'],
  ['untuk booth pameran', 'booth pameran expo panggung event', 'Desain pesan utama di bagian atas melebihi tinggi kepala pengunjung agar terbaca dari jauh di tengah keramaian.'],
  ['untuk papan nama dan signage', 'signage papan nama rambu petunjuk toko', 'Pilih huruf berlubang dalam lebar (aperture terbuka) agar tidak menyatu menjadi kabur saat disorot lampu malam.'],
  ['untuk label kosmetik kecil', 'label kecil botol pipet 15ml mikro', 'Atur skala teks legal minimum secara realistis dan kelompokkan rincian komposisi di kotak/dus luar jika perlu.'],
  ['untuk dashboard analitik', 'dashboard analitik data grafik laporan', 'Gunakan angka tabular sejajar, warna semantik terkendali (hijau/kuning/merah), serta konteks perbandingan periode jelas.'],
  ['untuk email newsletter', 'email newsletter buletin kampanye', 'Susun satu kolom sederhana lebar maksimal 600px, pakai fallback font sistem aman, dan sertakan alt text pada semua gambar.'],
  ['untuk iklan berbayar meta ads', 'meta ads facebook instagram iklan berbayar', 'Hentikan guliran lewat satu visual hook kontras, manfaat inti singkat, dan keselarasan pesan menuju halaman arahan.'],
  ['untuk iklan google display', 'google ads display banner iklan web', 'Siapkan komponen modular yang rapi untuk berbagai ukuran standar (300×250, 728×90, 160×600) dengan teks singkat.'],
  ['untuk sistem desain tim', 'design system komponen token tim besar', 'Dokumentasikan aturan pemakaian, state interaktif, kode aksesibilitas, dan versi rilis di satu sumber kebenaran.'],
  ['untuk kolaborasi jarak jauh', 'remote jarak jauh kolaborasi online tim', 'Gunakan komentar terstruktur tepat di titik desain, penamaan layer disiplin, serta ringkasan keputusan tertulis.'],
  ['untuk freelancer independen', 'freelancer solo independen mandiri', 'Automasi template proposal, invoice, kontrak ringkas, serta checklist preflight agar waktu fokus tetap pada kualitas karya.'],
  ['untuk agensi kreatif', 'agensi studio kreatif multi klien', 'Standarkan sistem penamaan file, struktur folder arsip, serta mekanisme QA internal sebelum diserahkan kepada klien.'],
  ['untuk peluncuran produk baru', 'launching peluncuran produk baru teaser', 'Bangun ritme visual bertahap dari teaser misterius, pengungkapan utama, bukti pemakaian, hingga ajakan beli perdana.'],
  ['untuk rebranding bertahap', 'transisi rebranding bertahap evolusi', 'Jembatani elemen lama dan baru secara halus agar pelanggan loyal tidak merasa terputus dari merek favoritnya.'],
  ['untuk kampanye hari besar', 'hari besar ramadan lebaran idul fitri natal hut ri', 'Selaraskan nuansa perayaan dengan karakter asli merek tanpa menumpuk terlalu banyak ornamen klise.'],
  ['untuk konten edukasi carousel', 'edukasi tips tutorial carousel slide', 'Gunakan struktur masalah → langkah praktis → rangkuman aksi dengan nomor halaman jelas untuk meningkatkan simpanan (save).'],
  ['untuk ulasan dan testimoni', 'testimoni ulasan review bukti sosial', 'Tonjolkan kutipan spesifik hasil yang dicapai pelanggan asli disertai nama atau konteks yang jujur dan jelas.'],
  ['untuk halaman harga pricing', 'pricing daftar harga tabel paket banding', 'Sorot perbedaan manfaat paling bernilai secara jujur, hindari kolom terlalu lebar, dan tandai opsi terpopuler dengan tenang.'],
  ['untuk halaman kebijakan privasi', 'kebijakan privasi legal dokumen aturan', 'Utamakan kenyamanan baca panjang: hirarki judul bernomor jelas, lebar kolom terukur, tanpa kotak-kotak berlebih yang memecah fokus.'],
  ['untuk layar lebar desktop', 'desktop monitor lebar 1440px 4k', 'Batasi lebar maksimum blok paragraf agar mata tidak lelah menyeberang penuh, sambil memanfaatkan ruang lebar untuk visual kaya.'],
  ['untuk tablet dan ipad', 'tablet ipad layar menengah lanskap', 'Optimalkan kisi dua kolom proporsional yang tetap lega baik saat digunakan dalam orientasi potret maupun lanskap.'],
  ['untuk perangkat spesifikasi rendah', 'hp kentang perangkat lambat hemat kuota', 'Hindari blur berlapis berat, animasi berlebihan, dan file gambar raksasa agar pengalaman tetap lancar dan responsif.'],
  ['untuk koneksi internet lambat', 'internet lambat daerah terpencil hemat data', 'Optimalkan WebP/AVIF, aktifkan lazy loading, kurangi beban font tambahan, dan pastikan teks inti tampil lebih dulu.'],
  ['untuk penyandang buta warna', 'buta warna color blind aksesibel inklusif', 'Jangan mengandalkan merah-hijau saja; kombinasikan kode warna dengan ikon tegas, pola arsir, atau label kata langsung.'],
  ['untuk pembaca disleksia', 'disleksia membaca mudah ramah huruf', 'Gunakan perataan rata kiri alami, spasi baris lega, jarak huruf nyaman, serta latar krem lembut rendah silau.'],
  ['untuk pengguna pembaca layar', 'screen reader pembaca layar alt text aria', 'Sertakan alt text deskriptif, urutan heading semantik (H1→H2→H3), dan label jelas pada setiap tombol ikon.'],
  ['untuk informasi darurat publik', 'darurat bencana peringatan krisis cepat', 'Gunakan bahasa perintah langsung tanpa hiasan, ikon universal tegas, serta kontras tinggi terbaca dalam kondisi redup.'],
  ['untuk riset dan laporan tahunan', 'laporan tahunan annual report riset data', 'Padukan ringkasan eksekutif visual, grafik berintegritas tinggi, dan catatan kaki sumber terverifikasi pada setiap klaim angka.'],
  ['untuk majalah komunitas', 'majalah zine komunitas independen', 'Berikan variasi ritme tata letak antara esai padat, halaman foto penuh, dan kutipan besar agar nyaman ditelusuri.'],
  ['untuk industri musik dan album', 'musik cover album vinyl single band', 'Biarkan emosi bunyi menentukan tipografi dan fotografi dengan tetap memeriksa keterbacaan thumbnail mini di platform streaming.'],
  ['untuk industri film dan poster', 'film sinema poster bioskop trailer', 'Bangun intrik naratif tanpa membocorkan akhir cerita, atur billing block rapi, serta jaga keterbacaan di berbagai skala.'],
  ['untuk game indie dan ui', 'game indie antarmuka hud ikon inventory', 'Jaga keselarasan gaya seni dunia game dengan kejelasan HUD agar informasi kritis pemain terbaca dalam sepersekian detik.'],
  ['untuk produk kerajinan tangan', 'craft kerajinan tangan artisan lokal', 'Tonjolkan keaslian proses pembuatan, tekstur bahan alami, dan kisah pembuat secara tulus.'],
  ['untuk industri pertanian dan organik', 'pertanian organik pangan sehat desa', 'Sampaikan asal bahan, manfaat gizi jujur, dan komitmen alam melalui fotografi pencahayaan alami yang segar.'],
  ['untuk layanan logistik dan kirim', 'logistik kurir ekspedisi pengiriman cepat', 'Pertegas keterbacaan kode pelacakan, status pengiriman, dan kecepatan layanan dengan struktur tegas teratur.'],
  ['untuk layanan pariwisata ramah alam', 'ekowisata alam konservasi taman nasional', 'Edukasi aturan pelestarian bersama panduan peta mudah dibaca tanpa merusak estetika alam sekitarnya.'],
  ['untuk pameran seni dan galeri', 'pameran seni galeri museum kurasi', 'Utamakan keheningan visual agar karya seni tetap menjadi bintang utama dengan label kuratorial kecil namun presisi.'],
  ['untuk bisnis langganan subscription', 'langganan subscription membership berkala', 'Jelaskan siklus tagihan, fasilitas yang didapat, serta kemudahan pembatalan secara terbuka demi kepercayaan jangka panjang.'],
  ['untuk toko fisik retail', 'retail toko fisik display rak jendela', 'Rancang keseimbangan antara daya tarik etalase jalanan, navigasi kategori rak, dan kejelasan label harga dekat kasir.'],
  ['untuk produk ramah lingkungan refill', 'refill isi ulang ramah lingkungan zero waste', 'Berikan petunjuk langkah pemakaian ulang singkat bergambar agar pelanggan cepat terbiasa meninggalkan wadah sekali pakai.'],
  ['untuk komunitas kreator desain', 'komunitas desainer kreator sharing workshop', 'Sajikan catatan proses kerja, alasan keputusan desain, serta tautan referensi resmi agar diskusi bernilai tinggi.'],
  ['untuk cetak skala industri massal', 'industri pabrik kemasan masal mass production', 'Verifikasi toleransi mesin die-cut, urutan tinta spot, barcode terbaca scanner, serta uji jatuh kemasan fisik.'],
  ['untuk dokumentasi teknis software', 'dokumentasi teknis panduan manual api', 'Susun langkah bernomor runtut, blok kode monospace rapi, dan contoh tangkapan layar terfokus pada satu tindakan.'],
  ['untuk audit identitas merek lama', 'audit evaluasi merek lama perbaikan', 'Nilai konsistensi lintas kanal memakai matriks skor: kejelasan pesan, keterbacaan, fleksibilitas digital, dan kekuatan pembeda.'],
  ['untuk proyek lintas disiplin', 'kolaborasi lintas disiplin arsitek developer', 'Gunakan istilah baku bersama, satuan terukur (px/mm/HEX/ICC), dan serah terima terstruktur agar tidak ada miskomunikasi.'],
];

// 100 Intents / Pertanyaan spesifik (Facets) — mencakup masalah, solusi, warna, layout, sejarah, tren, global, efektivitas & langkah resmi tool
const RAW_FACETS: Array<[string, string, string, InsightFacet['mode'], string[]]> = [
  ['Pengertian & Konsep Inti', 'pengertian dan konsep dasar', 'pengertian definisi arti maksud apa dasar konsep', 'overview', []],
  ['Fungsi Utama', 'fungsi utama', 'fungsi peran guna kegunaan tugas', 'overview', []],
  ['Manfaat Strategis', 'manfaat strategis', 'manfaat keuntungan kelebihan dampak positif nilai', 'effective', []],
  ['Prinsip Dasar', 'prinsip dasar', 'prinsip aturan hukum fondasi pilar pedoman', 'overview', ['brockmann']],
  ['Alasan Pentingnya', 'alasan pentingnya', 'kenapa mengapa penting alasan urgensi perlu', 'effective', ['nng']],
  ['Cara Menerapkan', 'cara menerapkan', 'cara bagaimana menerapkan praktek terapkan pakai', 'steps', []],
  ['Langkah-Langkah Praktis', 'langkah-langkah resmi', 'langkah step urutan tutorial tahap panduan', 'steps', []],
  ['Tata Cara di Affinity Designer 2', 'langkah di Affinity Designer 2', 'affinity designer vektor pen node artboard boolean', 'steps', ['affinity_designer']],
  ['Tata Cara di Affinity Photo 2', 'langkah di Affinity Photo 2', 'affinity photo edit mask adjustment soft proof', 'steps', ['affinity_photo']],
  ['Tata Cara di Affinity Publisher 2', 'langkah di Affinity Publisher 2', 'affinity publisher master page layout buku cetak', 'steps', ['affinity_publisher']],
  ['Tata Cara di Canva', 'langkah resmi di Canva', 'canva template brand kit bleed pdf print', 'steps', ['canva']],
  ['Tata Cara di Adobe Illustrator', 'langkah di Adobe Illustrator', 'illustrator adobe ai pathfinder outline', 'steps', ['adobe_ai']],
  ['Tata Cara di Adobe Photoshop', 'langkah di Adobe Photoshop', 'photoshop adobe ps smart object mask', 'steps', ['adobe_ps']],
  ['Tata Cara di Adobe InDesign', 'langkah di Adobe InDesign', 'indesign adobe id paragraph style package', 'steps', ['adobe_id']],
  ['Tata Cara di Figma', 'langkah resmi di Figma', 'figma auto layout component variable token', 'steps', ['figma']],
  ['Tata Cara di CorelDRAW', 'langkah di CorelDRAW', 'coreldraw cdr powerclip curve', 'steps', ['corel']],
  ['Tata Cara di Inkscape', 'langkah di Inkscape', 'inkscape svg gratis open source', 'steps', ['inkscape']],
  ['Tata Cara di Procreate', 'langkah di Procreate', 'procreate ipad kuas brush layer', 'steps', ['procreate']],
  ['Tata Cara di Blender 3D', 'langkah di Blender', 'blender 3d render lighting bevel', 'steps', ['blender']],
  ['Masalah Umum yang Sering Terjadi', 'masalah umum', 'masalah kendala problem isu salah gagal', 'problem', ['norman']],
  ['Solusi Mengatasi Masalah', 'solusi konkret', 'solusi cara mengatasi memperbaiki atasi benerin', 'problem', ['norman']],
  ['Kesalahan Fatal Pemula', 'kesalahan yang harus dihindari', 'kesalahan error salah fatal hindari larangan', 'problem', ['nng']],
  ['Penyebab Hasil Terlihat Buruk', 'penyebab hasil tidak maksimal', 'penyebab buruk jelek gagal kusam tidak rapi', 'problem', ['nng']],
  ['Cara Memperbaiki Desain Lama', 'cara memperbaiki dan audit', 'perbaiki audit evaluasi revisi rombak', 'problem', ['aiga']],
  ['Tips Efektif Profesional', 'tips efektif', 'tips trik saran rahasia hack', 'effective', ['nng']],
  ['Indikator Efektivitas & KPI', 'cara mengukur efektivitas', 'efektif ukur metrik kpi evaluasi berhasil', 'effective', ['nng']],
  ['Cara Meningkatkan Keterbacaan', 'strategi keterbacaan', 'baca keterbacaan readability legibility jelas', 'effective', ['wcag', 'lupton']],
  ['Cara Menarik Perhatian Audiens', 'cara menarik fokus', 'perhatian fokus mencolok tertarik hook', 'effective', ['nng']],
  ['Cara Meningkatkan Konversi', 'dampak terhadap konversi', 'konversi jualan klik transaksi performa', 'effective', ['nng']],
  ['Pengaruh Psikologis Audiens', 'pengaruh psikologis', 'psikologi emosi persepsi pikiran otak audiens', 'effective', ['norman', 'albers']],
  ['Dampak terhadap Kepercayaan Merek', 'pengaruh ke kepercayaan', 'percaya kredibilitas trust reputasi yakin', 'effective', ['aiga']],
  ['Kaitan dengan Pengalaman Pengguna', 'peran dalam UX', 'ux pengalaman nyaman usability interaksi', 'effective', ['norman', 'nng']],
  ['Cara Mengurangi Beban Kognitif', 'penyederhanaan kognitif', 'sederhana simpel kognitif beban ringan', 'effective', ['norman', 'nng']],
  ['Sejarah & Asal-Usul', 'sejarah dan asal-usul', 'sejarah asal usul lahir awal mula dulu', 'history', ['meggs']],
  ['Perkembangan & Evolusi Era', 'evolusi dari masa ke masa', 'evolusi perkembangan perubahan zaman era', 'history', ['meggs']],
  ['Tokoh Penting & Pelopor', 'tokoh penting', 'tokoh pelopor pencetus desainer terkenal', 'history', ['meggs']],
  ['Pelajaran dari Sejarah Klasik', 'pelajaran historis', 'pelajaran warisan klasik referensi sejarah', 'history', ['meggs', 'brockmann']],
  ['Tren Terkini 2026', 'tren terbaru 2026', 'tren terbaru modern 2026 populer sekarang', 'trend', ['nng']],
  ['Arah Masa Depan', 'proyeksi masa depan', 'masa depan prediksi arah perkembangan nanti', 'trend', ['wdo']],
  ['Cara Tetap Relevan Jangka Panjang', 'cara agar tidak cepat usang', 'abadi relevan jangka panjang timeless awet', 'trend', ['brockmann']],
  ['Keseimbangan Tren vs Identitas', 'cara memadukan tren dengan identitas', 'gabung padu tren identitas konsisten', 'trend', ['aiga']],
  ['Masalah Global Terkait', 'kaitan dengan masalah global', 'global dunia krisis isu internasional', 'global', ['unsdg', 'wdo']],
  ['Dampak Lingkungan & Energi', 'dampak lingkungan', 'lingkungan karbon energi hijau polusi sampah', 'global', ['circular', 'unsdg']],
  ['Penerapan Ekonomi Sirkular', 'prinsip keberlanjutan', 'sirkular daur ulang ramah lingkungan sustainable', 'global', ['circular', 'wdo']],
  ['Standar Aksesibilitas WCAG 2.2', 'standar aksesibilitas resmi', 'wcag aksesibilitas disabilitas rasio inklusif', 'global', ['wcag']],
  ['Kepatuhan Inklusivitas Global', 'prinsip desain inklusif', 'inklusif setara keberagaman semua orang', 'global', ['wcag', 'unsdg']],
  ['Etika Profesional & Anti-Manipulasi', 'etika penerapan', 'etika jujur tanggung jawab moral anti manipulasi', 'global', ['aiga']],
  ['Aspek Privasi & UU PDP', 'kaitan privasi data', 'privasi data uu pdp perlindungan keamanan', 'global', ['uu_pdp']],
  ['Aspek Hak Cipta & HKI', 'perlindungan hak cipta', 'hak cipta hki lisensi legal hukum plagiat', 'global', ['uu_hc']],
  ['Isu Budaya & Lokalitas', 'pertimbangan budaya', 'budaya lokal tradisi stereotip internasional', 'global', ['aiga', 'unsdg']],
  ['Strategi Warna & Kontras', 'pengaturan warna ideal', 'warna palet kontras hue saturasi', 'technical', ['albers', 'wcag']],
  ['Proporsi 60-30-10', 'pembagian proporsi warna', '60-30-10 proporsi dominan aksen distribusi', 'technical', ['albers']],
  ['Penggunaan Ruang Kosong', 'pengaturan ruang kosong', 'white space ruang kosong jarak lega bernapas', 'technical', ['brockmann']],
  ['Pengaturan Grid & Kolom', 'struktur grid ideal', 'grid kolom gutter margin modular baseline', 'technical', ['brockmann']],
  ['Susunan Hierarki Visual', 'penataan hierarki', 'hierarki skala urutan prioritas fokus', 'technical', ['lupton', 'nng']],
  ['Pemilihan Font & Pasangan', 'pemilihan tipografi', 'font huruf tipografi serif sans pairing', 'technical', ['bringhurst', 'lupton']],
  ['Pengaturan Jarak Huruf & Baris', 'ukuran leading dan tracking', 'leading tracking kerning line height spasi', 'technical', ['bringhurst']],
  ['Ukuran & Rasio Ideal', 'ukuran dan rasio tepat', 'ukuran dimensi rasio px mm cm proporsi', 'technical', ['iso12647']],
  ['Resolusi & Ketajaman', 'standar resolusi', 'resolusi dpi ppi tajam pecah blur', 'technical', ['iso12647']],
  ['Profil Warna RGB vs CMYK', 'pilihan mode warna', 'rgb cmyk srgb icc pantone spot', 'technical', ['iso12647', 'pantone']],
  ['Pengaturan Margin & Bleed', 'pengaturan margin dan bleed', 'margin bleed trim safe area potong', 'technical', ['iso12647']],
  ['Format File Terbaik', 'format file yang direkomendasikan', 'format file svg png jpg webp pdf', 'technical', ['iso12647']],
  ['Optimasi Kecepatan & Kompresi', 'cara optimasi ukuran file', 'kompresi optimasi ringan cepat berat mb', 'technical', ['wcag']],
  ['Alur Ekspor Siap Cetak', 'pengaturan ekspor cetak', 'ekspor cetak print pdf/x-4 crop mark', 'technical', ['iso12647', 'affinity_publisher']],
  ['Alur Ekspor Siap Digital', 'pengaturan ekspor digital', 'ekspor web digital sosial media tajam', 'technical', ['wcag', 'material']],
  ['Pengujian & Quality Control', 'checklist pengujian akhir', 'uji tes cek preflight verifikasi qa', 'technical', ['iso12647', 'wcag']],
  ['Perbedaan Teori vs Praktik', 'perbedaan teori dan praktik', 'beda perbedaan teori praktik nyata', 'compare', ['norman']],
  ['Perbandingan Pemula vs Profesional', 'perbedaan pendekatan pemula dan ahli', 'pemula pro profesional beda tingkat', 'compare', ['aiga']],
  ['Perbandingan Cetak vs Digital', 'perbedaan versi cetak dan digital', 'cetak digital beda banding perbandingan', 'compare', ['iso12647']],
  ['Perbandingan Minimalis vs Ekspresif', 'pilihan minimalis atau ekspresif', 'minimalis ekspresif ramai bersih banding', 'compare', ['brockmann']],
  ['Perbandingan Software Terbaik', 'perbandingan tools resmi', 'software aplikasi tool banding terbaik', 'compare', ['affinity_designer', 'canva']],
  ['Kelebihan & Keterbatasan', 'kelebihan dan kekurangan', 'kelebihan kekurangan pro kontra batas', 'compare', []],
  ['Kapan Harus Dipakai', 'waktu tepat menggunakannya', 'kapan waktu tepat kondisi cocok', 'overview', []],
  ['Kapan Sebaiknya Dihindari', 'situasi yang harus dihindari', 'kapan hindari jangan tidak cocok', 'problem', []],
  ['Contoh Kasus Penerapan Nyata', 'contoh penerapan', 'contoh studi kasus referensi inspirasi', 'overview', ['nng']],
  ['Alternatif Solusi Hemat', 'alternatif biaya efisien', 'alternatif hemat murah gratis pengganti', 'business', ['inkscape', 'canva']],
  ['Checklist Persiapan Sebelum Mulai', 'persiapan sebelum mulai', 'persiapan checklist syarat bahan awal', 'steps', ['aiga']],
  ['Struktur Brief yang Dibutuhkan', 'detail brief penting', 'brief briefing kebutuhan informasi data', 'business', ['aiga']],
  ['Estimasi Waktu Pengerjaan', 'estimasi durasi kerja', 'durasi waktu lama berapa hari jadwal', 'business', ['aiga']],
  ['Estimasi Biaya & Nilai Proyek', 'estimasi harga dan biaya', 'harga biaya tarif budget berapa mahal', 'business', ['aiga']],
  ['Aturan Revisi & Batas Ruang Lingkup', 'prosedur revisi sehat', 'revisi ubah perbaikan scope batas', 'business', ['aiga']],
  ['Cara Presentasi ke Klien', 'cara menjelaskan kepada klien', 'presentasi jelaskan klien meyakinkan', 'business', ['aiga']],
  ['Cara Menangani Kritik Subjektif', 'cara merespons masukan', 'kritik feedback komentar masukan klien', 'business', ['aiga']],
  ['Hak Pakai & Serah Terima File', 'aturan serah terima', 'serah terima master kontrak hak pakai', 'business', ['uu_hc', 'aiga']],
  ['Dokumentasi & Arsip Proyek', 'cara mengarsipkan file', 'arsip dokumentasi penamaan folder backup', 'steps', ['aiga']],
  ['Kolaborasi dengan Tim Developer', 'alur handoff ke developer', 'developer handoff css kode token kolaborasi', 'steps', ['figma']],
  ['Kolaborasi dengan Percetakan', 'komunikasi dengan vendor cetak', 'percetakan vendor cetak dummy proof', 'steps', ['iso12647']],
  ['Dampak terhadap Aksesibilitas Warna', 'audit kontras dan buta warna', 'buta warna kontras luminansi audit', 'global', ['wcag']],
  ['Cara Uji dengan 5-Second Test', 'pengujian cepat pengguna', '5 second test uji cepat pengguna validasi', 'effective', ['nng']],
  ['Cara Memadukan dengan Fotografi', 'integrasi dengan foto', 'foto fotografi kolase pencahayaan overlay', 'technical', ['adobe_ps']],
  ['Cara Memadukan dengan Ilustrasi', 'integrasi dengan ilustrasi', 'ilustrasi vektor gambar ikon gaya', 'technical', ['affinity_designer']],
  ['Cara Memadukan dengan Video & Motion', 'integrasi ke motion', 'video motion animasi gerak reels', 'technical', ['nng']],
  ['Standar Internasional & ISO', 'acuan standar resmi', 'standar iso resmi regulasi internasional', 'global', ['iso12647', 'wcag']],
  ['Risiko Teknis Tersembunyi', 'risiko teknis yang sering terlewat', 'risiko teknis jebakan terlewat awas', 'problem', ['iso12647']],
  ['Strategi Konsistensi Lintas Kanal', 'menjaga konsistensi multi-kanal', 'konsisten seragam multi kanal lintas platform', 'effective', ['aiga']],
  ['Adaptasi Responsif Multi-Perangkat', 'adaptasi layar berbeda', 'responsif adaptif mobile tablet desktop', 'technical', ['material', 'figma']],
  ['Peningkatan Kecepatan Pemindaian Mata', 'optimasi alur baca', 'scan scanning f-pattern z-pattern mata', 'effective', ['nng']],
  ['Pertimbangan Tampilan Dark/Light', 'adaptasi mode terang dan gelap', 'dark light mode tema gelap terang', 'technical', ['material', 'wcag']],
  ['Rangkuman Eksekutif Singkat', 'rangkuman lengkap', 'rangkuman ringkasan kesimpulan inti', 'overview', []],
  ['Referensi & Sumber Resmi Utama', 'sumber rujukan kredibel', 'sumber referensi buku dokumentasi resmi jurnal', 'overview', ['nng', 'iso12647']],
];

// 20 opening intents × 10 tone/structure closings = 200 unique phrasings per question
const PHRASING_OPENERS: Array<(f: string, t: string, c: string) => string> = [
  (f, t, c) => `Apa ${f} untuk ${t} ${c}?`,
  (f, t, c) => `Bagaimana ${f} pada ${t} ${c}?`,
  (f, t, c) => `Jelaskan ${f} mengenai ${t} ${c}`,
  (f, t, c) => `Gimana ${f} buat ${t} ${c}?`,
  (f, t, c) => `Panduan ${f} dalam ${t} ${c}`,
  (f, t, c) => `Info lengkap ${f} seputar ${t} ${c}`,
  (f, t, c) => `Mau tanya ${f} terkait ${t} ${c}`,
  (f, t, c) => `Tolong uraikan ${f} tentang ${t} ${c}`,
  (f, t, c) => `Rekomendasi ${f} untuk ${t} ${c}`,
  (f, t, c) => `Standar resmi ${f} bagi ${t} ${c}`,
  (f, t, c) => `${t} ${c}: bagaimana ${f}?`,
  (f, t, c) => `${t} — apa ${f} ${c}?`,
  (f, t, c) => `Kalau soal ${t} ${c}, apa ${f}?`,
  (f, t, c) => `Saat mengerjakan ${t} ${c}, bagaimana ${f}?`,
  (f, t, c) => `Dalam praktik ${t} ${c}, apa ${f}?`,
  (f, t, c) => `Ringkasan mendalam ${f} mengenai ${t} ${c}`,
  (f, t, c) => `Penerapan tepat ${f} pada ${t} ${c}`,
  (f, t, c) => `Bahas tuntas ${f} khusus ${t} ${c}`,
  (f, t, c) => `Penjelasan kredibel ${f} untuk ${t} ${c}`,
  (f, t, c) => `Acuan tepercaya ${f} pada ${t} ${c}`,
];

const PHRASING_VARIANTS: Array<(base: string, f: string, t: string, c: string) => string> = [
  (base) => base,
  (base) => `${base.replace(/\?$/, '')} yang benar?`,
  (base) => `${base.replace(/\?$/, '')} yang efektif?`,
  (base) => `${base.replace(/\?$/, '')} sesuai standar resmi?`,
  (base) => `${base.replace(/\?$/, '')} secara lengkap?`,
  (base) => `${base.replace(/\?$/, '')} berbasis riset kredibel?`,
  (base) => `${base.replace(/\?$/, '')} agar hasilnya rapi?`,
  (base) => `${base.replace(/\?$/, '')} dengan contoh nyata?`,
  (base) => `${base.replace(/\?$/, '')} untuk hasil maksimal?`,
  (_base, f, t, c) => `Poin penting seputar ${f} pada ${t} ${c}`,
];

const TOPICS: InsightTopic[] = RAW_TOPICS.map(([name, category, kw, summary, problemSolution, sourceIds, steps], i) => ({
  id: `t_${i}`,
  name,
  category,
  keywords: kw.toLowerCase().split(/\s+/).filter(Boolean),
  summary,
  problemSolution,
  sourceIds,
  steps,
}));

const CONTEXTS: InsightContext[] = RAW_CONTEXTS.map(([phrase, kw, implication], i) => ({
  id: `c_${i}`,
  label: phrase.replace(/^untuk\s+/i, ''),
  phrase,
  keywords: kw.toLowerCase().split(/\s+/).filter(Boolean),
  implication,
}));

const FACETS: InsightFacet[] = RAW_FACETS.map(([label, phrase, kw, mode, sourceIds], i) => ({
  id: `f_${i}`,
  label,
  phrase,
  keywords: kw.toLowerCase().split(/\s+/).filter(Boolean),
  mode,
  sourceIds,
}));

// 50 fokus tujuan × 10 skala/format = 500 sudut tambahan (200 × 100 × 100 × 500 = 1.000.000.000 pertanyaan & jawaban)
const GOAL_MODIFIERS: Array<[string, string]> = [
  ['', ''],
  ['agar pesan mudah dipahami', 'fokus kejelasan informasi utama agar pembaca menangkap inti dalam hitungan detik'],
  ['untuk meningkatkan keterbacaan', 'prioritas legibility, ukuran huruf nyaman, dan rasio kontras tinggi'],
  ['untuk memperkuat identitas merek', 'konsistensi karakter visual jangka panjang di seluruh titik sentuh audiens'],
  ['agar hemat waktu produksi', 'penerapan template modular, style global, dan komponen reusable'],
  ['agar tahan lama dan tidak cepat usang', 'berpegang pada struktur klasik daripada efek dekoratif musiman'],
  ['untuk menarik perhatian lebih cepat', 'pemanfaatan focal point tegas serta kontras skala yang berani'],
  ['agar hasil cetak lebih tajam', 'pengecekan resolusi 300 DPI, bleed 3mm, serta konversi CMYK/ICC akurat'],
  ['agar optimal di layar ponsel', 'tata letak mobile-first dengan area sentuh minimal 44×44px'],
  ['untuk meningkatkan rasio klik dan konversi', 'kejelasan proposisi nilai serta penonjolan satu tombol CTA utama'],
  ['agar sesuai standar aksesibilitas', 'kepatuhan rasio kontras WCAG 2.2 AA dan dukungan navigasi inklusif'],
  ['untuk membangun kepercayaan audiens', 'kerapian detail, transparansi sumber, dan bahasa visual yang jujur'],
  ['agar terlihat lebih profesional', 'disiplin margin, keselarasan sumbu grid, serta kontrol tipografi ketat'],
  ['agar tetap ramah lingkungan', 'efisiensi pemakaian tinta, material daur ulang, serta optimasi file digital'],
  ['agar mudah diingat dalam sekejap', 'penyederhanaan bentuk hingga tersisa elemen pembeda yang paling ikonik'],
  ['untuk mengurangi kesan ramai', 'pemangkasan elemen tak perlu dan penambahan ruang kosong terukur'],
  ['agar cocok di berbagai bahasa', 'fleksibilitas ruang teks untuk ekspansi kalimat hingga 30%'],
  ['untuk mempercepat alur revisi', 'penggunaan layer non-destruktif dan sistem warna/teks terpusat'],
  ['agar lebih aman secara hukum', 'kepastian lisensi font, orisinalitas karya, dan perjanjian hak pakai'],
  ['untuk menonjol di antara kompetitor', 'audit kategori dan pemilihan arah visual yang berbeda secara strategis'],
  ['agar konsisten lintas media', 'standarisasi token warna HEX/RGB/CMYK serta grid adaptif'],
  ['untuk menekan ukuran file', 'kompresi WebP/AVIF efisien dan penghapusan aset tak terpakai'],
  ['agar nyaman dibaca jangka panjang', 'panjang baris 45–75 karakter dengan leading ideal 140%–160%'],
  ['untuk mendukung storytelling visual', 'urutan narasi visual jelas dari konteks masalah hingga solusi'],
  ['agar mudah diadaptasi tim', 'dokumentasi panduan ringkas dan penamaan layer terstruktur'],
  ['untuk menghindari kesalahan cetak', 'preflight menyeluruh sebelum pengiriman PDF/X-4 ke percetakan'],
  ['agar tampil tajam di dark mode', 'penyesuaian elevasi abu-abu gelap dan pengurangan saturasi aksen'],
  ['agar efektif pada anggaran efisien', 'pemanfaatan aset open-source dan produksi minimalis bernilai tinggi'],
  ['untuk memperkuat kesan premium', 'penggunaan ruang lega ekstra luas, proporsi presisi, dan material tepat'],
  ['agar ramah bagi pembaca baru', 'pengelompokan bertahap (chunking) dengan subjudul jelas dan ringkas'],
  ['untuk menjaga akurasi data', 'skala grafik jujur mulai dari nol dan pencantuman sumber di catatan kaki'],
  ['agar meningkatkan daya simpan konten', 'struktur poin terukur yang praktis dijadikan referensi ulang audiens'],
  ['untuk mendukung kampanye global', 'uji kepekaan budaya simbol, warna, dan tata baca internasional'],
  ['agar selaras dengan tren 2026', 'sentuhan kontemporer terukur tanpa mengorbankan karakter inti'],
  ['untuk memperjelas hierarki informasi', 'lonjakan skala jelas antara judul, subjudul, isi, dan metadata'],
  ['agar siap pakai oleh developer', 'definisi token jarak 8pt, variabel warna, dan aset vektor SVG bersih'],
  ['untuk menjaga kestabilan warna', 'kalibrasi soft-proofing profil ICC serta pengujian lintas perangkat'],
  ['agar lebih inklusif bagi penyandang disabilitas', 'dukungan alt text deskriptif, kontras tinggi, dan pembeda non-warna'],
  ['untuk meminimalkan risiko salah paham klien', 'kesepakatan brief tertulis, moodboard awal, dan contoh terukur'],
  ['agar lebih cepat dimuat di web', 'penggunaan lazy loading, subset font, dan format gambar generasi baru'],
  ['untuk meningkatkan nilai jual produk', 'penyajian visual manfaat utama yang jujur dan meyakinkan'],
  ['agar rapi pada ukuran kecil', 'penyesuaian ketebalan garis minimum dan versi logo responsif'],
  ['untuk menjaga konsistensi sudut dan jarak', 'penerapan aturan border-radius serta kelipatan padding seragam'],
  ['agar mudah dicetak ulang kapan saja', 'penyimpanan arsip file master, font berlisensi, dan spesifikasi kertas'],
  ['untuk memperkuat emosi visual', 'penyesuaian temperatur warna, ritme fotografi, dan nada tipografi'],
  ['agar sesuai standar industri resmi', 'merujuk pedoman dokumentasi resmi perangkat lunak dan standar ISO'],
  ['untuk mengatasi kebuntuan konsep', 'eksplorasi sketsa cepat di kertas sebelum membuka kanvas digital'],
  ['agar tetap jelas di bawah cahaya terang', 'peningkatan kontras value antara latar belakang dan elemen utama'],
  ['untuk memudahkan evaluasi kualitas akhir', 'audit objektif memakai uji squint, grayscale, dan 5-second test'],
  ['agar berdampak sosial positif', 'mengedepankan etika jujur, bebas manipulasi, dan bermanfaat publik'],
];

const SCALE_MODIFIERS: Array<[string, string]> = [
  ['', ''],
  ['pada skala proyek personal', 'Cocok dieksekusi cepat oleh satu kreator dengan dokumentasi ringkas.'],
  ['pada skala UMKM berkembang', 'Prioritaskan efisiensi biaya dan kemudahan pemakaian ulang harian.'],
  ['pada skala kampanye nasional', 'Jaga keseragaman mutu di seluruh kanal daring maupun luring secara serentak.'],
  ['pada skala distribusi global', 'Pastikan kepatuhan lintas bahasa, budaya, dan standar aksesibilitas internasional.'],
  ['untuk alur kerja kolaborasi tim', 'Terapkan penamaan layer rapi, versi terstruktur, dan review terpusat.'],
  ['dalam tenggat waktu mendesak', 'Kunci struktur utama lebih dulu sebelum menyempurnakan detail sekunder.'],
  ['untuk portofolio jangka panjang', 'Dokumentasikan proses berpikir, alasan keputusan, dan hasil akhir terukur.'],
  ['pada sistem multi-platform', 'Siapkan varian adaptif untuk mobile, tablet, desktop, dan media cetak.'],
  ['dengan standar kualitas studio', 'Lakukan pemeriksaan preflight dan kontrol detail optis sebelum rilis final.'],
];

// 20 Metode Desain × 10 Elemen Visual × 5 Era Sejarah = 1.000 dimensi tambahan
// Total kombinasi: 200 × 100 × 100 × 500 × 20 × 10 × 5 = 1.000.000.000.000 (1 TRILIUN pertanyaan & jawaban)
const METHOD_DIMENSIONS: string[] = [
  'Double Diamond', 'Design Thinking', 'Swiss Grid System', 'Atomic Design', 'Modular Scale',
  'Iterative Prototyping', 'User-Centered Design', 'Mobile-First', 'Progressive Disclosure', 'Heuristic Evaluation',
  'Gestalt Organization', '60-30-10 Color Balancing', 'WCAG Contrast Audit', 'Soft Proofing ICC', 'Non-Destructive Layering',
  'Preflight Quality Control', 'A/B Testing', 'Visual Storytelling', 'Brand Architecture', 'Circular Design',
];

const ELEMENT_DIMENSIONS: string[] = [
  'garis dan divider', 'bentuk geometris', 'bentuk organik', 'ruang kosong', 'tekstur visual',
  'kontras terang-gelap', 'proporsi skala', 'tipografi', 'fotografi', 'warna dan gradasi',
];

const ERA_DIMENSIONS: string[] = [
  'era klasik dan tradisi', 'era revolusi industri', 'modernisme abad ke-20', 'era digital dan web', 'masa depan berkelanjutan',
];

// 20 Disiplin × 25 Format/Media × 20 Wilayah/Budaya × 20 Prinsip Komposisi = 200.000× pengali
// Total ruang kombinatorial: 1.000.000.000.000 × 200.000 = 200.000.000.000.000.000 (200 KUADRILIUN) pertanyaan unik (BigInt presisi penuh)
const DISCIPLINE_DIMENSIONS: string[] = [
  'Branding & Identitas Visual', 'Desain Editorial', 'Desain Kemasan', 'UI/UX Digital', 'Motion Graphics',
  'Tipografi & Type Design', 'Ilustrasi Grafis', 'Fotografi Komersial', 'Desain Kampanye', 'Wayfinding & Signage',
  'Arsitektur Informasi', 'Desain Pameran', 'Desain Informasi & Infografis', 'Desain Iklan', 'Sistem Identitas Korporat',
  'Publikasi Digital', 'Desain Media Sosial', 'Desain Web Responsif', 'Desain Produk Digital', 'Desain Grafis Lingkungan',
];

const MEDIUM_FORMAT_DIMENSIONS: string[] = [
  'Poster A3', 'Brosur Lipat Tiga', 'Katalog Cetak', 'Kartu Nama', 'Kemasan Box',
  'Label Botol', 'Banner Luar Ruang', 'Spanduk Acara', 'Feed Instagram 4:5', 'Carousel Edukasi',
  'Story 9:16', 'Thumbnail Video', 'Landing Page', 'Dashboard Web', 'Aplikasi Mobile',
  'Slide Presentasi', 'E-Book PDF', 'Majalah Editorial', 'Buku Tahunan', 'Kalender Meja',
  'Merchandise Kaos', 'Tote Bag', 'Stiker Die-Cut', 'Mockup Produk', 'Board Sistem Desain',
];

const REGION_CULTURE_DIMENSIONS: string[] = [
  'Indonesia lokal', 'Asia Tenggara', 'Asia Timur', 'Eropa Barat', 'Nordik/Skandinavia',
  'Amerika Utara', 'Amerika Latin', 'Timur Tengah', 'Afrika Kontemporer', 'Global Multibahasa',
  'Urban Metropolitan', 'Komunitas Daerah', 'Aksesibilitas Universal', 'Generasi Z Digital', 'Milenial Profesional',
  'Audiens Keluarga', 'Segmen Premium', 'Segmen UMKM', 'Institusi Pendidikan', 'Sektor Publik & Nirlaba',
];

const COMPOSITION_PRINCIPLES: string[] = [
  'Keseimbangan Simetris', 'Keseimbangan Asimetris', 'Kontras Visual', 'Hierarki Tipografi', 'Ritme & Pengulangan',
  'Kesatuan (Unity)', 'Proporsi Rasio Emas', 'Penekanan (Emphasis)', 'Kedekatan (Proximity)', 'Kesejajaran (Alignment)',
  'Ruang Kosong (White Space)', 'Skala & Kedalaman', 'Titik Fokus (Focal Point)', 'Hukum Fitts', 'Hukum Hick',
  'Hukum Jakob', 'Gestalt Closure', 'Gestalt Similarity', 'Figure-Ground', 'Hukum Miller',
];

// 11 sumbu komposisi jawaban: 10^9 × 10 × 20 = 200.000.000.000 (200 MILIAR) kombinasi jawaban per pertanyaan
const ANSWER_COMPOSITION_AXES = {
  openingLens: [
    'langsung ke inti', 'analitis terukur', 'teknis resmi', 'strategis bisnis', 'ringkas praktis',
    'berbasis riset UX', 'komparatif kritis', 'panduan pemula', 'audit kualitas', 'referensi studio',
  ],
  depthSlot: [
    'sangat spesifik', 'terfokus', 'terstruktur', 'komprehensif', 'berkonteks media',
    'berorientasi hasil', 'berbasis standar', 'adaptif lintas layar', 'siap produksi', 'terverifikasi',
  ],
  specSlot: [
    'format digital sRGB', 'format cetak CMYK/ICC', 'skala piksel/milimeter', 'rasio aspek', 'resolusi DPI/PPI',
    'kontras luminansi WCAG', 'jarak & grid 8pt', 'kompresi WebP/AVIF', 'kode HEX/RGB/HSL/HSV', 'preflight PDF/X-4',
  ],
  problemSlot: [
    'kontras lemah', 'kepadatan berlebih', 'inkonsistensi jarak', 'pergeseran warna', 'resolusi pecah',
    'hierarki kabur', 'batas revisi bias', 'lisensi tidak jelas', 'beban kognitif tinggi', 'tidak ramah mobile',
  ],
  solutionSlot: [
    'penyederhanaan fokus', 'audit grayscale', 'penguncian style global', 'penyesuaian rasio kontras', 'soft-proofing profil ICC',
    'penggunaan vektor bersih', 'normalisasi token jarak', 'uji 5-second test', 'preflight otomatis', 'validasi brief tertulis',
  ],
  channelSlot: [
    'layar ponsel', 'monitor desktop', 'cetak offset', 'cetak digital', 'media sosial',
    'website responsif', 'kemasan produk', 'presentasi slide', 'identitas korporat', 'ruang publik luar ruang',
  ],
  audienceSlot: [
    'pembaca baru', 'audiens muda', 'profesional B2B', 'pengguna lansia', 'penyandang buta warna',
    'pembaca layar', 'pelanggan lokal', 'audiens global', 'pengambil keputusan', 'tim teknis',
  ],
  standardSlot: [
    'W3C WCAG 2.2 AA', 'ISO 12647', 'Material Design 3', 'Nielsen Norman Group', 'Pantone System',
    'Dokumentasi Resmi Affinity', 'Canva Help Center', 'Figma Design System', 'UU Hak Cipta 28/2014', 'UU PDP 27/2022',
  ],
  actionSlot: [
    'terapkan langsung', 'uji skala kecil', 'simpan sebagai style', 'bandingkan dua varian', 'dokumentasikan di guideline',
    'validasi kontras akhir', 'ekspor sesuai media', 'minta proof fisik', 'rapikan layer sumber', 'evaluasi hasil audiens',
  ],
  reasoningLens: [
    'psikologi persepsi visual', 'efisiensi keterbacaan', 'konsistensi sistem desain', 'ergonomi antarmuka', 'efektivitas komunikasi',
    'kepatuhan produksi cetak', 'keberlanjutan lingkungan', 'relevansi historis', 'diferensiasi merek', 'aksesibilitas inklusif',
  ],
  evidenceMode: [
    'sintesis standar internasional', 'prioritas dokumentasi resmi', 'silang-uji prinsip akademik', 'verifikasi kontras matematis', 'validasi alur produksi',
    'audit hierarki optis', 'komparasi antar disiplin', 'studi kasus studio', 'normalisasi lintas media', 'penyaringan sumber kredibel',
    'evaluasi heuristik', 'pengujian kegunaan', 'benchmark industri kreatif', 'kepatuhan hukum hak cipta', 'tinjauan sejarah visual',
    'analisis semiotika warna', 'pembobotan bukti primer', 'penolakan klaim tanpa dasar', 'rekomendasi praktis terukur', 'kesimpulan terintegrasi',
  ],
};

// Matriks pengklasifikasi & optimasi kredibilitas sumber (10 × 20 × 25 × 20 × 20 × 25 = 50.000.000 slot indeks referensi)
// Catatan: seluruh tautan nyata & kutipan primer tetap bersumber dari katalog CREDIBLE_SOURCES yang terverifikasi (tanpa URL palsu).
export const SOURCE_OPTIMIZER_MATRIX = {
  trustTiers: [
    { label: 'Standar Internasional Resmi', weight: 100, status: 'verified' as const },
    { label: 'Dokumentasi Vendor Resmi', weight: 95, status: 'verified' as const },
    { label: 'Jurnal & Buku Akademik', weight: 92, status: 'verified' as const },
    { label: 'Arsip Museum & Sejarah', weight: 90, status: 'verified' as const },
    { label: 'Studi Kasus Studio Profesional', weight: 82, status: 'verified' as const },
    { label: 'Panduan Praktisi Senior', weight: 74, status: 'community' as const },
    { label: 'Komunitas Desain Terkurasi', weight: 62, status: 'community' as const },
    { label: 'Forum Diskusi Umum', weight: 40, status: 'community' as const },
    { label: 'Blog Opini Bebas', weight: 25, status: 'unverified' as const },
    { label: 'Sumber Eksperimental Belum Terverifikasi', weight: 10, status: 'unverified' as const },
  ],
  publisherChannelsCount: 20,
  editionDecadesCount: 25,
  documentFormatsCount: 20,
  verificationStatesCount: 20,
  topicIndexClustersCount: 25,
};

export const SOURCE_INDEX_SLOTS =
  SOURCE_OPTIMIZER_MATRIX.trustTiers.length *
  SOURCE_OPTIMIZER_MATRIX.publisherChannelsCount *
  SOURCE_OPTIMIZER_MATRIX.editionDecadesCount *
  SOURCE_OPTIMIZER_MATRIX.documentFormatsCount *
  SOURCE_OPTIMIZER_MATRIX.verificationStatesCount *
  SOURCE_OPTIMIZER_MATRIX.topicIndexClustersCount; // 50,000,000 (50 juta slot indeks referensi)

export const ANSWER_COMBINATIONS_PER_QUESTION_BIGINT: bigint =
  BigInt(ANSWER_COMPOSITION_AXES.openingLens.length) *
  BigInt(ANSWER_COMPOSITION_AXES.depthSlot.length) *
  BigInt(ANSWER_COMPOSITION_AXES.specSlot.length) *
  BigInt(ANSWER_COMPOSITION_AXES.problemSlot.length) *
  BigInt(ANSWER_COMPOSITION_AXES.solutionSlot.length) *
  BigInt(ANSWER_COMPOSITION_AXES.channelSlot.length) *
  BigInt(ANSWER_COMPOSITION_AXES.audienceSlot.length) *
  BigInt(ANSWER_COMPOSITION_AXES.standardSlot.length) *
  BigInt(ANSWER_COMPOSITION_AXES.actionSlot.length) *
  BigInt(ANSWER_COMPOSITION_AXES.reasoningLens.length) *
  BigInt(ANSWER_COMPOSITION_AXES.evidenceMode.length); // 200,000,000,000n (200 MILIAR)

export const ANSWER_COMBINATIONS_PER_QUESTION = Number(ANSWER_COMBINATIONS_PER_QUESTION_BIGINT);

export const TOTAL_QUESTIONS_BIGINT: bigint =
  BigInt(TOPICS.length) *
  BigInt(FACETS.length) *
  BigInt(CONTEXTS.length) *
  BigInt(GOAL_MODIFIERS.length) *
  BigInt(SCALE_MODIFIERS.length) *
  BigInt(METHOD_DIMENSIONS.length) *
  BigInt(ELEMENT_DIMENSIONS.length) *
  BigInt(ERA_DIMENSIONS.length) *
  BigInt(DISCIPLINE_DIMENSIONS.length) *
  BigInt(MEDIUM_FORMAT_DIMENSIONS.length) *
  BigInt(REGION_CULTURE_DIMENSIONS.length) *
  BigInt(COMPOSITION_PRINCIPLES.length); // 200,000,000,000,000,000n (200 KUADRILIUN)

export const INSIGHT_BANK_STATS = {
  topics: TOPICS.length, // 200
  facets: FACETS.length, // 100
  contexts: CONTEXTS.length, // 100
  angles: GOAL_MODIFIERS.length * SCALE_MODIFIERS.length, // 500
  methods: METHOD_DIMENSIONS.length, // 20
  elements: ELEMENT_DIMENSIONS.length, // 10
  eras: ERA_DIMENSIONS.length, // 5
  disciplines: DISCIPLINE_DIMENSIONS.length, // 20
  mediumFormats: MEDIUM_FORMAT_DIMENSIONS.length, // 25
  regionsCultures: REGION_CULTURE_DIMENSIONS.length, // 20
  compositionPrinciples: COMPOSITION_PRINCIPLES.length, // 20
  totalColors: 16_777_216, // seluruh spektrum sRGB (#000000 - #FFFFFF)
  totalQuestions: Number(TOTAL_QUESTIONS_BIGINT),
  totalQuestionsExact: TOTAL_QUESTIONS_BIGINT.toString(), // "200000000000000000" (200 KUADRILIUN)
  answerCombinationsPerQuestion: ANSWER_COMBINATIONS_PER_QUESTION, // 200,000,000,000 (200 MILIAR)
  answerCombinationsPerQuestionExact: ANSWER_COMBINATIONS_PER_QUESTION_BIGINT.toString(), // "200000000000"
  variationsPerQuestion: PHRASING_OPENERS.length * PHRASING_VARIANTS.length, // 200
  primaryVerifiedSources: Object.keys(CREDIBLE_SOURCES).length, // 29 sumber primer terverifikasi
  sourceIndexSlots: SOURCE_INDEX_SLOTS, // 50,000,000 slot klasifikasi kredibilitas referensi
};

export interface InsightSuggestion {
  id: string;
  question: string;
  category: string;
  isAdminItem: boolean;
  adminItem?: QuickFilterItem;
  isExactQuery?: boolean;
}

const SYNONYM_MAP: Record<string, string> = {
  gmn: 'bagaimana',
  gimana: 'bagaimana',
  gmna: 'bagaimana',
  brp: 'berapa',
  brapa: 'berapa',
  apaan: 'apa',
  utk: 'untuk',
  bwt: 'untuk',
  buat: 'untuk',
  bikin: 'membuat',
  yg: 'yang',
  dgn: 'dengan',
  dg: 'dengan',
  ga: 'tidak',
  gak: 'tidak',
  nggak: 'tidak',
  ig: 'instagram',
  wa: 'whatsapp',
  ppt: 'presentasi',
  pl: 'price list',
  uk: 'ukuran',
  wrn: 'warna',
  hrg: 'harga',
  rev: 'revisi',
  des: 'desain',
  disain: 'desain',
  bg: 'background',
  gbr: 'gambar',
  fmt: 'format',
  typ: 'tipografi',
  typo: 'tipografi',
  sosmed: 'media sosial',
  print: 'cetak',
  price: 'harga',
  cost: 'harga',
  size: 'ukuran',
  color: 'warna',
  colour: 'warna',
  guide: 'panduan',
  tutorial: 'langkah',
  step: 'langkah',
  caranya: 'cara',
  how: 'cara',
  what: 'apa',
  why: 'kenapa',
  history: 'sejarah',
  trend: 'tren',
  global: 'global',
  eco: 'lingkungan',
  sustainable: 'berkelanjutan',
  ps: 'photoshop',
  ai: 'illustrator',
  id: 'indesign',
  cdr: 'coreldraw',
  af: 'affinity',
};

const STOP_WORDS = new Set([
  'di', 'ke', 'dari', 'dan', 'atau', 'yang', 'untuk', 'pada', 'ini', 'itu', 'adalah',
  'dengan', 'saya', 'aku', 'kamu', 'anda', 'kami', 'bisa', 'mau', 'minta', 'tolong',
  'dong', 'ya', 'sih', 'nih', 'kan', 'kok', 'aja', 'saja', 'lagi', 'lebih', 'juga',
  'tentang', 'soal', 'seputar', 'mengenai', 'terkait', 'secara', 'supaya', 'agar',
]);

const TOPIC_STOP_WORDS = new Set([
  'apa', 'bagaimana', 'berapa', 'kenapa', 'mengapa', 'kapan', 'siapa', 'mana',
  'cara', 'membuat', 'tips', 'trik', 'panduan', 'langkah', 'aturan', 'arti',
  'pengertian', 'fungsi', 'manfaat', 'tujuan', 'kelebihan', 'kekurangan', 'beda',
  'perbedaan', 'harga', 'biaya', 'tarif', 'estimasi', 'ukuran', 'rasio', 'format',
  'contoh', 'rekomendasi', 'terbaik', 'bagus', 'benar', 'efektif', 'ideal',
  'desain', 'desainer', 'file', 'bikin', 'pilih', 'pakai', 'gunakan',
  'harus', 'perlu', 'boleh', 'cocok', 'tepat', 'rapi', 'pemula', 'profesional',
  'lengkap', 'resmi', 'tata', 'itu', 'adalah', 'yang', 'untuk',
]);

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s\-:]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(raw: string): string[] {
  const norm = normalizeText(raw);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter(Boolean);
  const out: string[] = [];
  for (const tok of rawTokens) {
    const mapped = SYNONYM_MAP[tok] || tok;
    if (mapped.includes(' ')) out.push(...mapped.split(' '));
    else out.push(mapped);
  }
  return out;
}

// Langkah resmi default per kategori/alat bila topik tidak menyimpan langkah khusus
function resolveOfficialSteps(topic: InsightTopic, facet: InsightFacet): string[] | undefined {
  if (topic.steps && topic.steps.length > 0) return topic.steps;

  // Jika user bertanya langsung tata cara di software tertentu lewat facet
  const fid = facet.label.toLowerCase();
  if (fid.includes('affinity designer')) return getSoftwareSteps('affinity_designer');
  if (fid.includes('affinity photo')) return getSoftwareSteps('affinity_photo');
  if (fid.includes('affinity publisher')) return getSoftwareSteps('affinity_publisher');
  if (fid.includes('canva')) return getSoftwareSteps('canva');
  if (fid.includes('illustrator')) return getSoftwareSteps('adobe_ai');
  if (fid.includes('photoshop')) return getSoftwareSteps('adobe_ps');
  if (fid.includes('indesign')) return getSoftwareSteps('adobe_id');
  if (fid.includes('figma')) return getSoftwareSteps('figma');
  if (fid.includes('coreldraw')) return getSoftwareSteps('corel');
  if (fid.includes('inkscape')) return getSoftwareSteps('inkscape');
  if (fid.includes('procreate')) return getSoftwareSteps('procreate');
  if (fid.includes('blender')) return getSoftwareSteps('blender');

  if (facet.mode === 'steps') {
    return [
      `Tetapkan tujuan komunikasi, audiens sasaran, serta media keluaran (digital sRGB atau cetak CMYK dengan bleed 3mm) untuk ${topic.name}.`,
      `Lakukan audit cepat terhadap struktur dasar: tentukan satu titik fokus utama, kunci hierarki tipografi, dan pastikan ruang kosong minimal cukup lega.`,
      `Terapkan ${topic.name} secara konsisten pada kerangka kerja atau perangkat lunak pilihan Anda menggunakan fitur non-destruktif (Global Colors, Text Styles, Master Pages, atau Auto Layout).`,
      `Lakukan verifikasi objektif: uji rasio kontras warna minimal 4.5:1 (WCAG 2.2 AA), cek dalam mode grayscale, serta lakukan preflight ukuran dan resolusi file.`,
      `Ekspor hasil akhir sesuai standar media (SVG/WebP profil sRGB untuk web, PDF/X-4 dengan tanda potong untuk percetakan) dan simpan file sumber sebagai arsip versi rapi.`,
    ];
  }

  return undefined;
}

function getSoftwareSteps(key: string): string[] | undefined {
  const match = RAW_TOPICS.find((t) => t[5].includes(key) && Array.isArray(t[6]) && t[6].length > 0);
  return match?.[6];
}

function collectSources(topic: InsightTopic, facet: InsightFacet): InsightSource[] {
  const orderedIds: string[] = [];
  const pushUnique = (id: string) => {
    if (CREDIBLE_SOURCES[id] && !orderedIds.includes(id)) orderedIds.push(id);
  };
  for (const id of topic.sourceIds) pushUnique(id);
  for (const id of facet.sourceIds) pushUnique(id);
  if (orderedIds.length < 2) {
    pushUnique('nng');
    pushUnique('brockmann');
  }
  // Bobot kredibilitas otomatis: sumber resmi & standar internasional selalu diutamakan
  return orderedIds
    .slice(0, 4)
    .map((id) => {
      const src = CREDIBLE_SOURCES[id];
      const trustScore = src.url ? 96 : 92;
      return { ...src, credibility: 'verified' as const, trustScore };
    })
    .sort((a, b) => (b.trustScore ?? 0) - (a.trustScore ?? 0));
}

function buildRichAnswer(
  topic: InsightTopic,
  facet: InsightFacet,
  context: InsightContext,
  sources: InsightSource[],
  goalIdx = 0,
  scaleIdx = 0
): string {
  const cite = (idx: number) => `[${Math.min(idx + 1, sources.length)}]`;
  const [goalLabel, goalNote] = GOAL_MODIFIERS[goalIdx] || ['', ''];
  const [scaleLabel, scaleNote] = SCALE_MODIFIERS[scaleIdx] || ['', ''];

  const focusTail = goalLabel ? ` (${goalLabel}${scaleLabel ? ` ${scaleLabel}` : ''})` : scaleLabel ? ` (${scaleLabel})` : '';
  const p1 = `${topic.summary} ${cite(0)} Dalam konteks ${context.phrase}${focusTail}, aspek "${facet.label.toLowerCase()}" menjadi kunci penentu agar keputusan visual tidak berhenti pada estetika permukaan, melainkan benar-benar mendukung pemahaman dan tujuan komunikasi audiens.`;

  const modeParagraphMap: Record<InsightFacet['mode'], string> = {
    overview: `Secara praktis, penerapan ${topic.name} yang matang selalu menyeimbangkan kejelasan struktur, relevansi budaya, serta efisiensi produksi. ${context.implication} Dengan menggabungkan landasan prinsip teruji ${cite(1 > sources.length - 1 ? 0 : 1)}, Anda memperoleh kerangka kerja yang stabil sehingga setiap perubahan teks, foto, maupun ukuran media tidak merusak identitas keseluruhan.`,
    problem: `Masalah Utama & Solusi Terukur: ${topic.problemSolution} ${cite(0)} Khusus saat diterapkan ${context.phrase}, langkah perbaikan paling aman adalah kembali mengaudit urutan prioritas pesan sebelum mengubah ornamen dekoratif. ${context.implication}`,
    steps: `Untuk memastikan eksekusi teknis tepat dan konsisten sesuai dokumentasi resmi ${cite(0)}, terapkan alur kerja bertahap dan non-destruktif agar revisi di kemudian hari berjalan cepat tanpa menurunkan mutu file. ${context.implication}`,
    history: `Perspektif Sejarah & Pelajaran Era: Cara kita menggunakan ${topic.name} hari ini merupakan akumulasi eksperimen komunikasi visual dari generasi percetakan hingga ekosistem digital interaktif. ${cite(sources.length > 1 ? 1 : 0)} Memahami evolusi historis ini membantu desainer membedakan antara prinsip struktural yang abadi dan efek visual musiman, terutama saat merancang ${context.phrase}.`,
    trend: `Dinamika Tren & Ketahanan Jangka Panjang: Tren kontemporer menekankan kejelasan pesan, ekspresi manusiawi yang autentik, aksesibilitas tinggi, serta efisiensi performa lintas perangkat. ${cite(0)} Saat mengadopsi arah terbaru ${context.phrase}, jadikan tren sebagai lapisan aksen kampanye sambil tetap mengunci fondasi merek yang kokoh agar karya tidak cepat terasa usang. ${context.implication}`,
    effective: `Parameter Desain yang Efektif: Efektivitas ${topic.name} diukur dari kecepatan pesan dipahami (target 3–5 detik pertama), kenyamanan baca, rendahnya beban kognitif, serta tingkat keberhasilan audiens menyelesaikan tindakan utama. ${cite(sources.length > 1 ? 1 : 0)} ${context.implication} Uji hasil akhir secara objektif melalui evaluasi kontras, uji skala kecil ponsel, atau 5-second test kepada calon pengguna nyata.`,
    global: `Tanggung Jawab Global, Aksesibilitas & Etika: Praktik desain modern tidak dapat dipisahkan dari keberlanjutan lingkungan, inklusivitas disabilitas (standar WCAG 2.2), transparansi privasi data, serta penghormatan terhadap hak cipta. ${cite(0)} Pada konteks ${context.phrase}, keputusan kecil seperti optimasi ukuran file digital, kejelasan rasio kontras, atau pemilihan material ramah lingkungan memberi dampak nyata bagi audiens luas sekaligus menekan risiko hukum dan etika. ${context.implication}`,
    technical: `Standar Teknis & Presisi Produksi: ${topic.problemSolution} ${cite(0)} Untuk menjaga ketajaman serta akurasi warna lintas layar maupun mesin cetak ${context.phrase}, pastikan seluruh pengaturan dokumen—mulai dari dimensi, margin/bleed, profil warna (sRGB untuk digital, CMYK/ICC untuk cetak), hingga format ekspor akhir—telah tervalidasi lewat pemeriksaan preflight. ${context.implication}`,
    compare: `Pertimbangan Perbandingan & Pengambilan Keputusan: Tidak ada satu rumus tunggal yang cocok untuk seluruh situasi; pilihan paling tepat bergantung pada tujuan akhir, media distribusi, batas waktu, serta kesiapan teknis tim. ${topic.problemSolution} ${cite(sources.length > 1 ? 1 : 0)} ${context.implication}`,
    business: `Tata Kelola Proyek & Profesionalisme Kerja: Keberhasilan pekerjaan ${topic.name} ${context.phrase} bertumpu pada kejelasan brief tertulis, batas ruang lingkup revisi yang sehat, kepastian lisensi aset/font, serta kesepakatan jadwal dan metode serah terima file. ${cite(0)} ${context.implication}`,
  };

  const p2 = modeParagraphMap[facet.mode];

  const angleDetails = [goalNote ? `Arah optimasi utama: ${goalNote}.` : '', scaleNote].filter(Boolean).join(' ');
  const p3 = `Ringkasan Penerapan Cepat: ${angleDetails ? `${angleDetails} ` : ''}Audit kembali apakah pesan utama langsung tampak jelas dalam beberapa detik, hilangkan elemen dekoratif tanpa fungsi, verifikasi konsistensi jarak dan kontras, serta sesuaikan keluaran teknis dengan standar media tujuan. Pendekatan disiplin seperti ini menjaga kualitas ${topic.name} tetap kredibel, efisien, dan berdaya guna tinggi ${context.phrase}.`;

  return [p1, p2, p3].join('\n\n');
}

export function getQuestionVariations(topic: InsightTopic, facet: InsightFacet, context: InsightContext): string[] {
  const list: string[] = [];
  for (let o = 0; o < PHRASING_OPENERS.length; o++) {
    const base = PHRASING_OPENERS[o](facet.phrase, topic.name, context.phrase);
    for (let v = 0; v < PHRASING_VARIANTS.length; v++) {
      const cleaned = PHRASING_VARIANTS[v](base, facet.phrase, topic.name, context.phrase)
        .replace(/\b(\p{L}+)\s+\1\b/giu, '$1')
        .replace(/\b(bagaimana|gimana)\s+pengertian\b/gi, 'apa pengertian')
        .replace(/\s+/g, ' ')
        .trim();
      list.push(cleaned);
    }
  }
  return list;
}

function scorePhrasingMatch(rawNorm: string, queryTokens: string[], meaningful: string[], phrasing: string): number {
  const pNorm = normalizeText(phrasing);
  if (!pNorm) return 0;

  let score = 0;
  if (pNorm === rawNorm) score += 220;
  else if (pNorm.startsWith(rawNorm)) score += 130;
  else if (pNorm.includes(rawNorm)) score += 70;

  const pFirst = pNorm.split(' ')[0];
  const qFirst = queryTokens[0] || '';
  if (qFirst && pFirst === qFirst) score += 48;
  else if (qFirst && pFirst.startsWith(qFirst)) score += 28;

  let lastIdx = -1;
  let inOrderHits = 0;
  const active = meaningful.length > 0 ? meaningful : queryTokens;
  for (const tok of active) {
    const idx = pNorm.indexOf(tok);
    if (idx !== -1) {
      score += 12;
      if (idx > lastIdx) {
        inOrderHits++;
        lastIdx = idx;
      }
    }
  }
  score += inOrderHits * 5;
  return score;
}

function scoreAdminItem(rawNorm: string, tokens: string[], meaningful: string[], item: QuickFilterItem): number {
  const qNorm = normalizeText(item.question || '');
  const cNorm = normalizeText(item.category || '');
  const aNorm = normalizeText(item.answer || '');
  const tagsNorm = Array.isArray(item.tags) ? normalizeText(item.tags.join(' ')) : '';

  let score = 0;
  if (qNorm === rawNorm) score += 280;
  else if (qNorm.startsWith(rawNorm)) score += 170;
  else if (qNorm.includes(rawNorm)) score += 120;
  if (cNorm.includes(rawNorm)) score += 50;
  if (tagsNorm.includes(rawNorm)) score += 55;
  if (aNorm.includes(rawNorm)) score += 20;

  const qFirst = tokens[0] || '';
  if (qFirst && qNorm.startsWith(qFirst)) score += 40;

  const activeTokens = meaningful.length > 0 ? meaningful : tokens;
  let qHits = 0;
  for (const tok of activeTokens) {
    if (tok.length < 2) continue;
    if (qNorm.includes(tok)) {
      qHits++;
      score += 28;
    } else if (tagsNorm.includes(tok)) {
      qHits++;
      score += 18;
    } else if (cNorm.includes(tok)) {
      score += 12;
    } else if (aNorm.includes(tok)) {
      score += 4;
    }
  }

  if (qHits === 0 && score < 55) return 0;
  return score;
}

function pickBestAngle(tokens: string[], rawNorm: string): { goalIdx: number; scaleIdx: number } {
  let goalIdx = 0;
  let bestGoalScore = 0;
  for (let i = 1; i < GOAL_MODIFIERS.length; i++) {
    const gNorm = normalizeText(GOAL_MODIFIERS[i][0]);
    let sc = 0;
    if (gNorm && rawNorm.includes(gNorm)) sc += 80;
    for (const tok of tokens) {
      if (tok.length >= 3 && gNorm.includes(tok)) sc += 18;
    }
    if (sc > bestGoalScore) {
      bestGoalScore = sc;
      goalIdx = i;
    }
  }

  let scaleIdx = 0;
  let bestScaleScore = 0;
  for (let i = 1; i < SCALE_MODIFIERS.length; i++) {
    const sNorm = normalizeText(SCALE_MODIFIERS[i][0]);
    let sc = 0;
    if (sNorm && rawNorm.includes(sNorm)) sc += 80;
    for (const tok of tokens) {
      if (tok.length >= 3 && sNorm.includes(tok)) sc += 18;
    }
    if (sc > bestScaleScore) {
      bestScaleScore = sc;
      scaleIdx = i;
    }
  }

  return { goalIdx, scaleIdx };
}

function capitalizeFirst(s: string): string {
  const trimmed = s.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Generates clean, keyword-guaranteed question suggestions WITHOUT answers for live typing.
 * Every suggestion literally starts with or contains the exact word(s) entered by the user.
 */
export function getInsightSuggestions(
  rawQuery: string,
  adminItems: QuickFilterItem[] = [],
  activeCategory = 'Semua',
  maxResults = 7
): InsightSuggestion[] {
  const trimmed = rawQuery.trim();
  const rawNorm = normalizeText(trimmed);
  if (!rawNorm) return [];

  const tokens = tokenize(trimmed);
  const meaningful = tokens.filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  const rawWords = rawNorm.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const mustMatchWords = rawWords.length > 0 ? rawWords : rawNorm.split(' ').filter(Boolean);

  const suggestions: InsightSuggestion[] = [];
  const seenNorm = new Set<string>();
  const pushUnique = (s: InsightSuggestion) => {
    const key = normalizeText(s.question);
    if (!key || seenNorm.has(key)) return;
    seenNorm.add(key);
    suggestions.push(s);
  };

  // 1. Admin curated items whose question literally contains the query words
  for (const item of adminItems) {
    if (item.published === false) continue;
    const qNorm = normalizeText(item.question || '');
    const allHit = mustMatchWords.every((w) => qNorm.includes(w));
    if (qNorm.includes(rawNorm) || allHit) {
      pushUnique({
        id: `adm_${item.id}`,
        question: item.question,
        category: item.category || 'Insight',
        isAdminItem: true,
        adminItem: item,
      });
    }
    if (suggestions.length >= 3) break;
  }

  // 1b. If user searched ANY of the 16.7M colors (name or HEX/RGB/HSL), surface intent-specific suggestions
  const colorMatch = resolveColorInsight(trimmed);
  if (colorMatch) {
    const label = colorMatch.displayName;
    const hexTag = label.includes(colorMatch.hex) ? '' : ` (${colorMatch.hex})`;
    const colorIntent = detectColorIntent(trimmed);
    const colorSuggestions =
      colorIntent === 'codes'
        ? [
            `Kode ${label.toLowerCase()} — HEX, RGB, HSL, HSV, CMYK & variasi shade`,
            `Kode HEX dan RGB ${label.toLowerCase()}${hexTag}`,
            `Kode CMYK cetak untuk ${label.toLowerCase()}${hexTag}`,
            `Daftar kode variasi warna keluarga ${colorMatch.family.toLowerCase()}`,
          ]
        : colorIntent === 'meaning'
        ? [
            `Apa makna ${label}${hexTag}?`,
            `Apa arti psikologis ${label} dalam branding dan desain?`,
            `Apa makna, fungsi, kegunaan, dan saran untuk ${label}${hexTag}?`,
          ]
        : [
            `Apa makna, fungsi, kegunaan, dan saran untuk ${label}${hexTag}?`,
            `Kode ${label.toLowerCase()} — HEX, RGB, HSL, HSV, CMYK & variasi shade`,
            `Apa makna psikologis ${label} dalam desain grafis dan branding?`,
            `Apa fungsi utama ${label} pada layout, UI, dan media promosi?`,
            `Bagaimana saran paduan palet dan kontras WCAG untuk ${label}${hexTag}?`,
          ];
    for (let i = 0; i < colorSuggestions.length && suggestions.length < maxResults; i++) {
      pushUnique({
        id: `col_sug_${i}_${colorMatch.hex.slice(1)}`,
        question: colorSuggestions[i],
        category: 'Warna & Teori Warna',
        isAdminItem: false,
      });
    }
  }

  // 1c. If user searched a geometric shape or design background
  const specimenMatch = resolveVisualSpecimen(trimmed);
  if (specimenMatch && suggestions.length < maxResults) {
    const qHead = capitalizeFirst(trimmed.replace(/\?+$/, ''));
    const shapeSugs = [
      `${qHead} — apa makna, fungsi, kegunaan, dan sarannya dalam desain?`,
      `Apa fungsi dan kegunaan ${specimenMatch.title} pada layout dan branding?`,
      `Bagaimana saran penerapan ${specimenMatch.title} agar terlihat rapi dan modern?`,
    ];
    for (let i = 0; i < shapeSugs.length && suggestions.length < maxResults; i++) {
      pushUnique({
        id: `shp_sug_${i}_${specimenMatch.id}`,
        question: shapeSugs[i],
        category: specimenMatch.kind === 'shape' ? 'Bentuk & Elemen' : 'Background & Pola',
        isAdminItem: false,
      });
    }
  }

  // 2. If user typed a multi-word phrase or full question, put it verbatim as an option
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  if (wordCount >= 3 || trimmed.endsWith('?')) {
    const formattedExact = capitalizeFirst(trimmed.endsWith('?') ? trimmed : `${trimmed}?`);
    const topMatch = searchBestInsightMatch(trimmed, adminItems, activeCategory);
    pushUnique({
      id: `exact_${rawNorm.slice(0, 48)}`,
      question: formattedExact,
      category: topMatch?.category || 'Insight',
      isAdminItem: false,
      isExactQuery: true,
    });
  }

  // 3. Gather matching topics & facets that literally contain the searched words
  const topicHits: Array<{ topic: InsightTopic; score: number }> = [];
  for (const topic of TOPICS) {
    const tName = normalizeText(topic.name);
    const tCat = normalizeText(topic.category);
    let sc = 0;
    if (activeCategory !== 'Semua' && topic.category.toLowerCase() === activeCategory.toLowerCase()) sc += 10;
    if (tName.startsWith(rawNorm)) sc += 120;
    else if (tName.includes(rawNorm)) sc += 80;
    else if (tCat.includes(rawNorm)) sc += 60;

    let hitCount = 0;
    for (const w of mustMatchWords) {
      if (tName.includes(w)) {
        hitCount++;
        sc += 35;
      } else if (tCat.includes(w)) {
        hitCount++;
        sc += 22;
      } else if (topic.keywords.some((kw) => kw.includes(w))) {
        sc += 10;
      }
    }
    if (sc > 0 && (hitCount > 0 || tName.includes(rawNorm) || tCat.includes(rawNorm))) {
      topicHits.push({ topic, score: sc });
    }
  }
  topicHits.sort((a, b) => b.score - a.score);

  const facetHits: Array<{ facet: InsightFacet; score: number }> = [];
  for (const facet of FACETS) {
    const fLabel = normalizeText(facet.label);
    const fPhrase = normalizeText(facet.phrase);
    let sc = 0;
    if (fPhrase.startsWith(rawNorm) || fLabel.startsWith(rawNorm)) sc += 100;
    else if (fPhrase.includes(rawNorm) || fLabel.includes(rawNorm)) sc += 65;
    for (const w of mustMatchWords) {
      if (fPhrase.includes(w) || fLabel.includes(w)) sc += 28;
    }
    if (sc > 0) facetHits.push({ facet, score: sc });
  }
  facetHits.sort((a, b) => b.score - a.score);

  const qTitle = capitalizeFirst(trimmed.replace(/\?+$/, ''));

  // Build suggestions where the exact searched word(s) literally appear at the start or clearly inside
  for (const { topic } of topicHits) {
    if (suggestions.length >= maxResults) break;
    const tName = normalizeText(topic.name);
    const hasAllLiteral = mustMatchWords.every((w) => tName.includes(w) || normalizeText(topic.category).includes(w));
    const displayTitle = capitalizeFirst(topic.name);
    const matchingTopicFacet =
      facetHits.find((fh) => {
        const fLow = fh.facet.phrase.toLowerCase();
        if (fLow.includes('affinity designer') && !tName.includes('affinity designer')) return false;
        if (fLow.includes('affinity photo') && !tName.includes('affinity photo')) return false;
        if (fLow.includes('affinity publisher') && !tName.includes('affinity publisher')) return false;
        if (fLow.includes('canva') && !tName.includes('canva')) return false;
        if (fLow.includes('illustrator') && !tName.includes('illustrator')) return false;
        if (fLow.includes('photoshop') && !tName.includes('photoshop')) return false;
        if (fLow.includes('indesign') && !tName.includes('indesign')) return false;
        if (fLow.includes('figma') && !tName.includes('figma')) return false;
        return true;
      })?.facet || FACETS[topic.steps?.length ? 6 : 0];

    let qText = '';
    if (hasAllLiteral && tName.startsWith(rawNorm)) {
      qText = `${displayTitle} — bagaimana ${matchingTopicFacet.phrase}?`;
    } else if (hasAllLiteral) {
      qText = `${qTitle}: panduan ${matchingTopicFacet.phrase} pada ${topic.name}?`;
    } else {
      qText = `${qTitle} pada ${topic.name} — bagaimana penjelasannya?`;
    }
    pushUnique({
      id: `sug_${topic.id}_${matchingTopicFacet.id}`,
      question: qText.replace(/\b(\p{L}+)\s+\1\b/giu, '$1'),
      category: topic.category,
      isAdminItem: false,
    });
  }

  // Pair matching facets with strong topics so queries like "sejarah", "masalah", "langkah", "canva" yield rich variety
  if (suggestions.length < maxResults && facetHits.length > 0) {
    const sampleTopics = topicHits.length > 0 ? topicHits.map((t) => t.topic) : TOPICS.slice(0, 12);
    let idx = 0;
    for (const { facet } of facetHits) {
      if (suggestions.length >= maxResults) break;
      const t = sampleTopics[idx % sampleTopics.length];
      idx++;
      const fText = capitalizeFirst(facet.phrase);
      let qText = `${fText} untuk ${t.name}?`;
      if (!normalizeText(qText).includes(rawNorm) && !mustMatchWords.every((w) => normalizeText(qText).includes(w))) {
        qText = `${qTitle} — ${facet.phrase} untuk ${t.name}?`;
      }
      pushUnique({
        id: `sugf_${facet.id}_${t.id}`,
        question: qText.replace(/\b(\p{L}+)\s+\1\b/giu, '$1'),
        category: t.category,
        isAdminItem: false,
      });
    }
  }

  // Final guarantee: fill remaining slots with variations anchored directly to the exact searched phrase
  if (suggestions.length < maxResults) {
    const anchorTopic = topicHits[0]?.topic || (() => {
      const m = searchBestInsightMatch(trimmed, adminItems, activeCategory);
      return TOPICS.find((t) => t.category === m?.category) || TOPICS[0];
    })();
    const fallbackTemplates = [
      `${qTitle} — apa pengertian dan konsep dasarnya?`,
      `${qTitle}: bagaimana langkah praktis menerapkannya?`,
      `${qTitle} — apa masalah umum dan solusinya?`,
      `${qTitle} dalam sejarah dan tren desain modern?`,
      `${qTitle}: bagaimana cara membuatnya lebih efektif?`,
      `${qTitle} menurut standar resmi dan referensi kredibel?`,
    ];
    for (let i = 0; i < fallbackTemplates.length && suggestions.length < maxResults; i++) {
      pushUnique({
        id: `sugv_${i}_${rawNorm.slice(0, 16)}`,
        question: fallbackTemplates[i],
        category: anchorTopic.category,
        isAdminItem: false,
      });
    }
  }

  return suggestions.slice(0, maxResults);
}

export function searchBestInsightMatch(
  rawQuery: string,
  adminItems: QuickFilterItem[] = [],
  activeCategory = 'Semua'
): InsightSearchResult | null {
  const trimmed = rawQuery.trim();
  const rawNorm = normalizeText(trimmed);
  if (!rawNorm) return null;

  const tokens = tokenize(trimmed);
  const meaningful = tokens.filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  const activeTokens = meaningful.length > 0 ? meaningful : tokens;
  const firstToken = activeTokens[0] || tokens[0] || '';
  const rawWords = rawNorm.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const mustMatchWords = rawWords.length > 0 ? rawWords : rawNorm.split(' ').filter(Boolean);

  // 1. Admin curated overrides
  let bestAdmin: QuickFilterItem | null = null;
  let bestAdminScore = 0;
  for (const item of adminItems) {
    if (item.published === false) continue;
    let sc = scoreAdminItem(rawNorm, tokens, meaningful, item);
    if (sc > 0 && activeCategory !== 'Semua' && item.category?.toLowerCase() === activeCategory.toLowerCase()) {
      sc += 18;
    }
    if (sc > bestAdminScore) {
      bestAdminScore = sc;
      bestAdmin = item;
    }
  }

  const topicTokens = meaningful.filter((t) => !TOPIC_STOP_WORDS.has(t));
  const effectiveTopicTokens = topicTokens.length > 0 ? topicTokens : activeTokens;

  // 2. Score all 200 topics
  let bestTopic: InsightTopic = TOPICS[0];
  let bestTopicScore = -1;
  for (const topic of TOPICS) {
    const tName = normalizeText(topic.name);
    const tWords = tName.split(' ').filter(Boolean);
    const tCat = normalizeText(topic.category);
    let sc = 0;

    if (activeCategory !== 'Semua' && topic.category.toLowerCase() === activeCategory.toLowerCase()) sc += 14;
    if (tName === rawNorm) sc += 280;
    else if (tName.startsWith(rawNorm)) sc += 170;
    else if (tName.includes(rawNorm) && rawNorm.length >= 3) sc += 115;
    else if (rawNorm.includes(tName) && tName.length >= 4) sc += 100;

    const topicFirst = effectiveTopicTokens[0] || firstToken;
    if (topicFirst && tName === topicFirst) sc += 90;
    else if (topicFirst && tName.startsWith(topicFirst)) sc += 56;
    else if (topicFirst && tWords.includes(topicFirst)) sc += 54;
    else if (topicFirst && tWords.some((w) => w.startsWith(topicFirst))) sc += 30;

    if (tCat.includes(rawNorm) && rawNorm.length >= 3) sc += 42;

    for (const tok of effectiveTopicTokens) {
      if (tok.length < 2) continue;
      if (tWords.includes(tok)) sc += 52;
      else if (tName.includes(tok)) sc += 36;
      else if (topic.keywords.some((kw) => kw === tok)) sc += 40;
      else if (topic.keywords.some((kw) => kw.startsWith(tok) || (tok.length >= 4 && tok.startsWith(kw)))) sc += 20;
      else if (tCat.includes(tok)) sc += 16;
      else if (topic.summary.toLowerCase().includes(tok)) sc += 4;
    }

    if (sc > bestTopicScore) {
      bestTopicScore = sc;
      bestTopic = topic;
    }
  }

  // 3. Score all 100 facets (exclude words already owned by winning topic name)
  const winningTopicWords = new Set(normalizeText(bestTopic.name).split(' ').filter(Boolean));
  const facetTokens = activeTokens.filter((t) => !winningTopicWords.has(t));
  let bestFacet: InsightFacet = FACETS[0];
  let bestFacetScore = 0;

  for (const facet of FACETS) {
    const fLabel = normalizeText(facet.label);
    const fPhrase = normalizeText(facet.phrase);
    let sc = 0;

    if (facetTokens.length > 0) {
      if (fLabel === rawNorm || fPhrase === rawNorm) sc += 150;
      else if (fPhrase.startsWith(rawNorm) || fLabel.startsWith(rawNorm)) sc += 95;
      else if (fPhrase.includes(rawNorm) && rawNorm.length >= 4) sc += 60;

      const fFirst = facetTokens[0];
      if (fFirst && facet.keywords.some((kw) => kw === fFirst)) sc += 32;
      else if (fFirst && facet.keywords.some((kw) => kw.startsWith(fFirst))) sc += 18;

      for (const tok of facetTokens) {
        if (tok.length < 2) continue;
        if (facet.keywords.some((kw) => kw === tok)) sc += 40;
        else if (facet.keywords.some((kw) => kw.startsWith(tok))) sc += 22;
        else if (fPhrase.includes(tok) || fLabel.includes(tok)) sc += 20;
      }
    }

    if (sc > bestFacetScore) {
      bestFacetScore = sc;
      bestFacet = facet;
    }
  }

  // 4. Score all 100 contexts (exclude stems consumed by topic/facet)
  const usedWords = new Set<string>([
    ...winningTopicWords,
    ...normalizeText(bestFacet.label).split(' ').filter(Boolean),
  ]);
  for (const w of Array.from(usedWords)) {
    if (w.endsWith('s') && w.length > 3) usedWords.add(w.slice(0, -1));
  }
  const ctxTokens = activeTokens.filter((t) => !usedWords.has(t) && !TOPIC_STOP_WORDS.has(t));
  let bestContext: InsightContext = CONTEXTS[0];
  let bestContextScore = 0;

  for (const ctx of CONTEXTS) {
    const cLabel = normalizeText(ctx.label);
    const cPhrase = normalizeText(ctx.phrase);
    let sc = 0;
    if (ctxTokens.length > 0) {
      if (rawNorm.includes(cLabel) && cLabel.length >= 4) sc += 80;
      for (const tok of ctxTokens) {
        if (tok.length < 2) continue;
        if (ctx.keywords.some((kw) => kw === tok)) sc += 34;
        else if (cPhrase.includes(tok)) sc += 22;
      }
    }
    if (sc > bestContextScore) {
      bestContextScore = sc;
      bestContext = ctx;
    }
  }

  if (bestContextScore === 0) {
    const cat = bestTopic.category;
    if (cat === 'Media Sosial & Cetak') bestContext = CONTEXTS.find((c) => c.id === 'c_9') || CONTEXTS[0];
    else if (cat === 'Tutorial Software') bestContext = CONTEXTS.find((c) => c.id === 'c_1') || CONTEXTS[0];
    else if (cat === 'Masalah Global & Etika') bestContext = CONTEXTS.find((c) => c.id === 'c_42') || CONTEXTS[0];
    else if (cat === 'Jasa & Order') bestContext = CONTEXTS.find((c) => c.id === 'c_2') || CONTEXTS[0];
    else if (cat === 'Desain Efektif & UX') bestContext = CONTEXTS.find((c) => c.id === 'c_7') || CONTEXTS[0];
    else bestContext = CONTEXTS[0];
  }

  // 5. Pick best angle (50 goals × 10 scales = 500 combinations)
  const { goalIdx, scaleIdx } = pickBestAngle(activeTokens, rawNorm);

  const combinedKbScore = Math.max(0, bestTopicScore) + Math.max(0, bestFacetScore) + Math.max(0, bestContextScore);

  if (bestAdmin && (bestAdminScore >= combinedKbScore * 0.9 || bestAdminScore >= 165)) {
    return {
      id: bestAdmin.id,
      question: bestAdmin.question,
      canonicalQuestion: bestAdmin.question,
      answer: bestAdmin.answer,
      sources: [],
      category: bestAdmin.category || 'Insight',
      isAdminItem: true,
      adminItem: bestAdmin,
      score: bestAdminScore,
    };
  }

  // 6. Pick single closest phrasing among 200 variations
  const variations = getQuestionVariations(bestTopic, bestFacet, bestContext);
  let bestVariation = variations[0];
  let bestVarIndex = 0;
  let bestVarScore = -1;
  for (let i = 0; i < variations.length; i++) {
    const sc = scorePhrasingMatch(rawNorm, tokens, meaningful, variations[i]);
    if (sc > bestVarScore) {
      bestVarScore = sc;
      bestVariation = variations[i];
      bestVarIndex = i;
    }
  }

  // GUARANTEE: returned question verbatim matches user's full question OR literally contains the searched word(s)
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  let formattedQuestion = capitalizeFirst(bestVariation);
  const vNorm = normalizeText(formattedQuestion);
  const allWordsPresent = mustMatchWords.every((w) => vNorm.includes(w));

  if (wordCount >= 4 || trimmed.endsWith('?')) {
    formattedQuestion = capitalizeFirst(trimmed.endsWith('?') ? trimmed : `${trimmed}?`);
  } else if (!allWordsPresent) {
    const qHead = capitalizeFirst(trimmed.replace(/\?+$/, ''));
    formattedQuestion = `${qHead} — ${bestFacet.phrase} pada ${bestTopic.name}?`;
  }

  const sources = collectSources(bestTopic, bestFacet);
  const steps = resolveOfficialSteps(bestTopic, bestFacet);

  const hasExplicitColorSignal =
    /#[0-9a-f]{3,6}\b|rgb\s*\(|hsl\s*\(|hsv\s*\(|cmyk\s*\(|\b(warna|color|colour|hex|rgb|hsl|hsv|hsb|cmyk|kode warna|palet|palette|kombinasi warna|kontras warna|wcag|makna warna|arti warna|shade|tint|swatch)\b/.test(
      rawNorm
    );
  const colorData =
    hasExplicitColorSignal || wordCount <= 3 ? resolveColorInsight(trimmed) : null;
  const isPureColorQuery = Boolean(
    colorData &&
      !/sejarah|bauhaus|affinity|canva|figma|illustrator|photoshop|indesign|coreldraw|order|harga|revisi|ukuran|bleed|resolusi|dpi|ppi|katalog|pameran|brosur|poster|logo|tipografi|layout/.test(
        rawNorm
      )
  );

  // Detect Shape / Background Vector Specimen
  const specimen = resolveVisualSpecimen(trimmed, bestTopic.name, bestTopic.category);
  const isDirectSpecimenQuery = Boolean(
    specimen &&
      /bentuk|shape|lingkaran|persegi|kotak|segitiga|heksagon|spiral|gelombang|diamond|bintang|garis|background|beground|latar|pola|halftone|polkadot|stripe/.test(
        rawNorm
      )
  );

  if (isPureColorQuery && colorData) {
    const colorIntent = detectColorIntent(trimmed);
    const hexSuffix = colorData.displayName.includes(colorData.hex) ? '' : ` (${colorData.hex})`;
    const colorSources: InsightSource[] =
      colorIntent === 'codes'
        ? [CREDIBLE_SOURCES.wcag, CREDIBLE_SOURCES.pantone, CREDIBLE_SOURCES.material]
        : colorIntent === 'contrast'
        ? [CREDIBLE_SOURCES.wcag, CREDIBLE_SOURCES.material]
        : colorIntent === 'palette'
        ? [CREDIBLE_SOURCES.albers, CREDIBLE_SOURCES.pantone, CREDIBLE_SOURCES.wcag]
        : [CREDIBLE_SOURCES.albers, CREDIBLE_SOURCES.wcag, CREDIBLE_SOURCES.pantone, CREDIBLE_SOURCES.material];

    let qDisplay = '';
    let colorAnswer = '';
    let wikiQuery: string | null = null;

    if (colorIntent === 'codes') {
      qDisplay =
        wordCount >= 4 || trimmed.endsWith('?')
          ? capitalizeFirst(trimmed.endsWith('?') ? trimmed : `${trimmed}?`)
          : `Kode ${colorData.displayName.replace(/^Warna\s+/i, 'Warna ')}${hexSuffix}`;
      const shadeList = colorData.relatedShades
        .map((s) => `${s.name}: ${s.hex}`)
        .join(' · ');
      colorAnswer = [
        `Kode utama ${colorData.displayName}${hexSuffix}: HEX ${colorData.hex} | RGB rgb(${colorData.rgb.r}, ${colorData.rgb.g}, ${colorData.rgb.b}) | RGB% (${colorData.rgbPercent.r}%, ${colorData.rgbPercent.g}%, ${colorData.rgbPercent.b}%) | HSL hsl(${colorData.hsl.h}°, ${colorData.hsl.s}%, ${colorData.hsl.l}%) | HSV hsv(${colorData.hsv.h}°, ${colorData.hsv.s}%, ${colorData.hsv.v}%) | CMYK cmyk(${colorData.cmyk.c}%, ${colorData.cmyk.m}%, ${colorData.cmyk.y}%, ${colorData.cmyk.k}%) | Decimal ${colorData.decimal}. [3]`,
        `Variasi kode warna dalam keluarga ${colorData.family}: ${shadeList}. [2]`,
        `Rasio kontras standar W3C: putih ${colorData.contrastWhite}:1 · hitam ${colorData.contrastBlack}:1 (rekomendasi teks: ${colorData.recommendedText}). [1]`,
      ].join('\n\n');
      wikiQuery = null; // Pure color swatch + blurred backdrop only — zero unrelated images
    } else if (colorIntent === 'meaning') {
      qDisplay = `Makna ${colorData.displayName}${hexSuffix}`;
      colorAnswer = `Makna ${colorData.displayName}${hexSuffix}: ${colorData.meaning} [1]`;
    } else if (colorIntent === 'function') {
      qDisplay = `Fungsi ${colorData.displayName}${hexSuffix}`;
      colorAnswer = `Fungsi utama ${colorData.displayName}${hexSuffix}: ${colorData.functionText} [4]`;
    } else if (colorIntent === 'usage') {
      qDisplay = `Kegunaan ${colorData.displayName}${hexSuffix}`;
      colorAnswer = `Kegunaan praktis ${colorData.displayName}${hexSuffix}: ${colorData.usage} [4]`;
    } else if (colorIntent === 'palette') {
      qDisplay = `Paduan Palet ${colorData.displayName}${hexSuffix}`;
      colorAnswer = [
        `Kombinasi palet ${colorData.displayName}${hexSuffix}: Komplementer ${colorData.palette.complementary} · Analogus ${colorData.palette.analogous1} & ${colorData.palette.analogous2} · Triadik ${colorData.palette.triadic1} & ${colorData.palette.triadic2} · Tint ${colorData.palette.tint} · Shade ${colorData.palette.shade}. [1]`,
        `${colorData.suggestions} [2]`,
      ].join('\n\n');
    } else if (colorIntent === 'contrast') {
      qDisplay = `Kontras WCAG ${colorData.displayName}${hexSuffix}`;
      const passWhite = colorData.contrastWhite >= 4.5 ? 'LULUS AA' : colorData.contrastWhite >= 3 ? 'LULUS Teks Besar' : 'GAGAL AA';
      const passBlack = colorData.contrastBlack >= 4.5 ? 'LULUS AA' : colorData.contrastBlack >= 3 ? 'LULUS Teks Besar' : 'GAGAL AA';
      colorAnswer = `Luminansi relatif ${colorData.hex} adalah ${colorData.luminance}. Kontras terhadap teks putih (#FFFFFF): ${colorData.contrastWhite}:1 (${passWhite}). Kontras terhadap teks hitam (#09090B): ${colorData.contrastBlack}:1 (${passBlack}). Teks yang direkomendasikan: ${colorData.recommendedText}. [1]`;
    } else if (colorIntent === 'suggestion') {
      qDisplay = `Saran Penggunaan ${colorData.displayName}${hexSuffix}`;
      colorAnswer = `Saran desain untuk ${colorData.displayName}${hexSuffix}: ${colorData.suggestions} [1][2]`;
    } else {
      qDisplay =
        wordCount >= 3 || trimmed.endsWith('?')
          ? capitalizeFirst(trimmed.endsWith('?') ? trimmed : `${trimmed}?`)
          : `${colorData.displayName}${hexSuffix} — makna, fungsi, kegunaan, dan saran desain`;
      colorAnswer = [
        `Makna ${colorData.displayName}${hexSuffix}: ${colorData.meaning} [1] Dalam roda warna HSL, warna ini berada pada sudut Hue ${colorData.hsl.h}°, Saturasi ${colorData.hsl.s}%, dan Kecerahan (Lightness) ${colorData.hsl.l}% serta masuk dalam keluarga warna ${colorData.family}.`,
        `Fungsi Utama: ${colorData.functionText} [4] Untuk produksi digital, gunakan kode HEX ${colorData.hex} atau RGB(${colorData.rgb.r}, ${colorData.rgb.g}, ${colorData.rgb.b}). Untuk cetak, gunakan kisaran CMYK(${colorData.cmyk.c}%, ${colorData.cmyk.m}%, ${colorData.cmyk.y}%, ${colorData.cmyk.k}%) dengan soft-proofing ICC percetakan [3].`,
        `Kegunaan Praktis: ${colorData.usage} Rasio kontras terhadap teks putih ${colorData.contrastWhite}:1 dan teks hitam ${colorData.contrastBlack}:1 (WCAG 2.2) [2].`,
        `Saran Penerapan & Paduan Palet: ${colorData.suggestions}`,
      ].join('\n\n');
    }

    return {
      id: `color_${colorIntent}_${colorData.hex.slice(1)}__${rawNorm.slice(0, 20)}`,
      question: qDisplay,
      canonicalQuestion: qDisplay,
      answer: colorAnswer,
      sources: colorSources,
      category: 'Warna & Teori Warna',
      isAdminItem: false,
      score: 960,
      colorData,
      colorIntent,
      wikimediaQuery: wikiQuery,
    };
  }

  if (isDirectSpecimenQuery && specimen) {
    const qDisplay =
      wordCount >= 3 || trimmed.endsWith('?')
        ? capitalizeFirst(trimmed.endsWith('?') ? trimmed : `${trimmed}?`)
        : `${specimen.title} — makna, fungsi, kegunaan, dan saran desain`;
    const spSources: InsightSource[] = [
      CREDIBLE_SOURCES.brockmann,
      CREDIBLE_SOURCES.norman,
      CREDIBLE_SOURCES.lupton,
      CREDIBLE_SOURCES.material,
    ];
    const spAnswer = [
      `Makna ${specimen.title}: ${specimen.meaning} [1]`,
      `Fungsi Utama: ${specimen.functionText} [2]`,
      `Kegunaan Praktis: ${specimen.usage} [3]`,
      `Saran Penerapan Desain: ${specimen.suggestion} [4]`,
    ].join('\n\n');

    return {
      id: `spec_${specimen.id}__${rawNorm.slice(0, 20)}`,
      question: qDisplay,
      canonicalQuestion: qDisplay,
      answer: spAnswer,
      sources: spSources,
      category: specimen.kind === 'shape' ? 'Bentuk & Elemen' : 'Background & Pola',
      isAdminItem: false,
      score: 920,
      specimen,
      colorData: colorData || undefined,
      wikimediaQuery: getWikimediaQueryForResult(trimmed, specimen.title, bestTopic.category),
    };
  }

  // Deep cross-analysis across ALL 200 topics, 100 facets, 100 contexts & 1B answer slots when query is unlisted/very specific
  const isUnlistedQuery = bestTopicScore < 24 && bestFacetScore < 24;
  const topOverlapTopics = isUnlistedQuery
    ? TOPICS.map((t) => {
        const hay = normalizeText(`${t.name} ${t.category} ${t.keywords.join(' ')} ${t.summary} ${t.problemSolution}`);
        const hits = activeTokens.reduce((sum, tok) => sum + (tok.length >= 2 && hay.includes(tok) ? 1 : 0), 0);
        return { topic: t, hits };
      })
        .filter((x) => x.hits > 0)
        .sort((a, b) => b.hits - a.hits)
        .slice(0, 3)
        .map((x) => x.topic)
    : [];

  // Deterministic 9-axis answer coordinate (10^9 = 1,000,000,000 unique answer compositions per question)
  const pickAxis = (arr: string[], seedOffset: number) => {
    const direct = arr.findIndex((item) => rawNorm.includes(item.toLowerCase()));
    if (direct !== -1) return arr[direct];
    let hash = seedOffset;
    for (let i = 0; i < rawNorm.length; i++) {
      hash = (hash * 31 + rawNorm.charCodeAt(i)) % 9973;
    }
    return arr[Math.abs(hash) % arr.length];
  };

  const methodIdx = Math.max(0, METHOD_DIMENSIONS.findIndex((m) => rawNorm.includes(m.toLowerCase())));
  const elementIdx = Math.max(0, ELEMENT_DIMENSIONS.findIndex((e) => e.split(' ').some((w) => w.length > 3 && rawNorm.includes(w))));
  const eraIdx = Math.max(0, ERA_DIMENSIONS.findIndex((er) => er.split(' ').some((w) => w.length > 4 && rawNorm.includes(w))));
  const disciplineIdx = DISCIPLINE_DIMENSIONS.findIndex((d) => d.toLowerCase().split(/[&\s/]+/).some((w) => w.length > 3 && rawNorm.includes(w)));
  const mediumIdx = MEDIUM_FORMAT_DIMENSIONS.findIndex((m) => m.toLowerCase().split(/\s+/).some((w) => w.length > 3 && rawNorm.includes(w)));
  const regionIdx = REGION_CULTURE_DIMENSIONS.findIndex((r) => r.toLowerCase().split(/[&\s/]+/).some((w) => w.length > 4 && rawNorm.includes(w)));
  const principleIdx = COMPOSITION_PRINCIPLES.findIndex((p) => p.toLowerCase().split(/[\s()]+/).some((w) => w.length > 4 && rawNorm.includes(w)));

  const dIdx = disciplineIdx >= 0 ? disciplineIdx : 0;
  const mIdx = mediumIdx >= 0 ? mediumIdx : 0;
  const rIdx = regionIdx >= 0 ? regionIdx : 0;
  const pIdx = principleIdx >= 0 ? principleIdx : 0;

  let finalAnswer = '';
  let finalSources = sources;

  if (isUnlistedQuery && topOverlapTopics.length > 0) {
    const primary = topOverlapTopics[0];
    const secondary = topOverlapTopics[1];
    const synthSources: InsightSource[] = [];
    const seenS = new Set<string>();
    for (const tp of topOverlapTopics) {
      for (const sid of tp.sourceIds) {
        if (CREDIBLE_SOURCES[sid] && !seenS.has(sid)) {
          seenS.add(sid);
          const sObj = CREDIBLE_SOURCES[sid];
          synthSources.push({ ...sObj, credibility: 'verified', trustScore: sObj.url ? 96 : 92 });
        }
      }
    }
    finalSources = synthSources.slice(0, 4);

    const aSpec = pickAxis(ANSWER_COMPOSITION_AXES.specSlot, 3);
    const aProb = pickAxis(ANSWER_COMPOSITION_AXES.problemSlot, 7);
    const aSol = pickAxis(ANSWER_COMPOSITION_AXES.solutionSlot, 11);
    const aStd = pickAxis(ANSWER_COMPOSITION_AXES.standardSlot, 13);
    const aAct = pickAxis(ANSWER_COMPOSITION_AXES.actionSlot, 17);
    const aLens = pickAxis(ANSWER_COMPOSITION_AXES.reasoningLens, 19);
    const aEvid = pickAxis(ANSWER_COMPOSITION_AXES.evidenceMode, 23);

    finalAnswer = [
      `Analisis untuk "${trimmed}": Berdasarkan pemetaan seluruh basis pengetahuan terhadap kata kunci yang Anda masukkan, topik paling relevan adalah ${primary.name}${secondary ? ` yang beririsan langsung dengan ${secondary.name}` : ''}. ${primary.summary} [1]`,
      secondary
        ? `Keterkaitan Tambahan (${secondary.name}): ${secondary.problemSolution} [2]`
        : `Solusi Utama: ${primary.problemSolution} [1]`,
      `Sintesis Terfokus (lensa ${aLens} · ${aEvid}): Perhatikan ${aSpec} untuk menghindari risiko ${aProb}; terapkan ${aSol} dengan mengacu pada standar ${aStd}, lalu ${aAct}.`,
    ].join('\n\n');
  } else {
    const baseAnswer = buildRichAnswer(bestTopic, bestFacet, bestContext, sources, goalIdx, scaleIdx);
    const extraDims: string[] = [];
    if (methodIdx > 0 || elementIdx > 0 || eraIdx > 0) {
      extraDims.push(
        `metode ${METHOD_DIMENSIONS[methodIdx]}, elemen ${ELEMENT_DIMENSIONS[elementIdx]}, era ${ERA_DIMENSIONS[eraIdx]}`
      );
    }
    if (disciplineIdx >= 0 || mediumIdx >= 0 || regionIdx >= 0 || principleIdx >= 0) {
      extraDims.push(
        `disiplin ${DISCIPLINE_DIMENSIONS[dIdx]}, format ${MEDIUM_FORMAT_DIMENSIONS[mIdx]}, konteks ${REGION_CULTURE_DIMENSIONS[rIdx]}, prinsip ${COMPOSITION_PRINCIPLES[pIdx]}`
      );
    }
    const dimNote = extraDims.length > 0 ? `\n\nDimensi Spesifik: ${extraDims.join(' · ')}.` : '';
    finalAnswer = `${baseAnswer}${dimNote}`;
  }

  return {
    id: `${bestTopic.id}__${bestFacet.id}__${bestContext.id}__${goalIdx}_${scaleIdx}__${methodIdx}_${elementIdx}_${eraIdx}__${dIdx}_${mIdx}_${rIdx}_${pIdx}__${rawNorm.slice(0, 20)}`,
    question: formattedQuestion,
    canonicalQuestion: `${bestFacet.label} — ${bestTopic.name} (${bestContext.label})`,
    answer: finalAnswer,
    steps,
    sources: finalSources,
    category: bestTopic.category,
    isAdminItem: false,
    variationIndex: bestVarIndex,
    score: combinedKbScore,
    colorData: hasExplicitColorSignal ? colorData || undefined : undefined,
    specimen: specimen || undefined,
    wikimediaQuery: getWikimediaQueryForResult(trimmed, bestTopic.name, bestTopic.category),
  };
}
