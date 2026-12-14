import { useState } from 'react';
import { ShieldCheck, FileText, Copyright, ArrowUpRight, Mail, Globe } from 'lucide-react';

type PillarId = 'privacy-policy' | 'terms-conditions' | 'copyright-usage';

const PILLARS: {
  id: PillarId;
  code: string;
  title: string;
  subtitle: string;
  countLabel: string;
  accentClass: string;
  badgeClass: string;
  icon: typeof ShieldCheck;
}[] = [
  {
    id: 'privacy-policy',
    code: '01',
    title: 'Privacy Policy',
    subtitle: 'Kebijakan Privasi & Pelindungan Data (UU PDP)',
    countLabel: '20 Pasal',
    accentClass: 'border-l-zinc-900 dark:border-l-white',
    badgeClass: 'bg-zinc-900 text-white dark:bg-white/10 dark:text-white',
    icon: ShieldCheck,
  },
  {
    id: 'terms-conditions',
    code: '02',
    title: 'Terms & Conditions',
    subtitle: 'Syarat & Ketentuan Pemesanan, Layanan, dan Pembayaran',
    countLabel: '8 Pasal',
    accentClass: 'border-l-zinc-900 dark:border-l-white',
    badgeClass: 'bg-zinc-900 text-white dark:bg-white/10 dark:text-white',
    icon: FileText,
  },
  {
    id: 'copyright-usage',
    code: '03',
    title: 'Copyright & Usage Policy',
    subtitle: 'Hak Cipta & Kebijakan Penggunaan Karya (UU No. 28/2014)',
    countLabel: '7 Pasal',
    accentClass: 'border-l-zinc-900 dark:border-l-white',
    badgeClass: 'bg-zinc-900 text-white dark:bg-white/10 dark:text-white',
    icon: Copyright,
  },
];

const PRIVACY_TOC = [
  { id: 'pp-1', label: '1. Pendahuluan' },
  { id: 'pp-2', label: '2. Informasi yang Kami Kumpulkan' },
  { id: 'pp-3', label: '3. Dasar Hukum Pemrosesan Data' },
  { id: 'pp-4', label: '4. Tujuan Penggunaan Informasi' },
  { id: 'pp-5', label: '5. Penggunaan Alamat Email' },
  { id: 'pp-6', label: '6. Pemesanan, WhatsApp & DANA' },
  { id: 'pp-7', label: '7. File, Gambar & Materi Referensi' },
  { id: 'pp-8', label: '8. Kolaborasi Mitra & Konten Bersama' },
  { id: 'pp-9', label: '9. Komentar & Pesan Pengunjung' },
  { id: 'pp-10', label: '10. Cookies & Penyimpanan Lokal' },
  { id: 'pp-11', label: '11. Layanan Pihak Ketiga & Infrastruktur' },
  { id: 'pp-12', label: '12. Penyimpanan & Keamanan Data' },
  { id: 'pp-13', label: '13. Jangka Waktu Penyimpanan Data' },
  { id: 'pp-14', label: '14. Hak Subjek Data (UU PDP)' },
  { id: 'pp-15', label: '15. Pembagian & Pengungkapan Data' },
  { id: 'pp-16', label: '16. Transfer Data Lintas Batas' },
  { id: 'pp-17', label: '17. Privasi Anak di Bawah Umur' },
  { id: 'pp-18', label: '18. Tautan Eksternal & Media Sosial' },
  { id: 'pp-19', label: '19. Perubahan Kebijakan & Kontak' },
  { id: 'pp-20', label: '20. Penutup' },
];

const TERMS_TOC = [
  { id: 'tc-1', label: '1. Ruang Lingkup Layanan' },
  { id: 'tc-2', label: '2. Pemesanan & Briefing WhatsApp' },
  { id: 'tc-3', label: '3. Harga & Pembayaran DANA Bisnis' },
  { id: 'tc-4', label: '4. Pengerjaan, Revisi & Pengiriman File' },
  { id: 'tc-5', label: '5. Informasi Template Digital' },
  { id: 'tc-6', label: '6. Etika Komentar & Pesan' },
  { id: 'tc-7', label: '7. Akun Admin & Kolaborator Mitra' },
  { id: 'tc-8', label: '8. Batasan Tanggung Jawab' },
];

const COPYRIGHT_TOC = [
  { id: 'cu-1', label: '1. Perlindungan Hak Cipta' },
  { id: 'cu-2', label: '2. Larangan Penjiplakan & Distribusi' },
  { id: 'cu-3', label: '3. Hak Pakai Hasil Pesanan Klien' },
  { id: 'cu-4', label: '4. Hak Tampil Portofolio ALFREELNC' },
  { id: 'cu-5', label: '5. Keabsahan Materi Referensi Klien' },
  { id: 'cu-6', label: '6. Aset Kolaborasi & Watermark' },
  { id: 'cu-7', label: '7. Izin Penggunaan & Pelaporan' },
];

export default function PrivacyPolicyPage() {
  const [activePillar, setActivePillar] = useState<PillarId>('privacy-policy');

  const scrollToId = (id: string, pillar?: PillarId) => {
    if (pillar) {
      setActivePillar(pillar);
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <section
      aria-labelledby="privacy-policy-heading"
      className="min-h-screen py-6 sm:py-8 md:py-10 bg-transparent"
    >
      <div className="w-full px-4 sm:px-6 md:px-10 lg:px-14 xl:px-16 2xl:px-20">
        {/* Document Header */}
        <header className="mb-6 sm:mb-8 pb-5 border-b border-zinc-200/80 dark:border-zinc-800/80 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-zinc-900 dark:text-white">
              ALFREELNC · DOKUMEN KEBIJAKAN &amp; KETENTUAN RESMI
            </p>
            <h1
              id="privacy-policy-heading"
              className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-zinc-950 dark:text-white leading-tight"
            >
              KEBIJAKAN PRIVASI (PRIVACY POLICY)
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              Mencakup 3 bagian utama: Privacy Policy, Terms &amp; Conditions, serta Copyright &amp; Usage Policy.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap lg:justify-end gap-x-5 gap-y-1.5 text-xs text-zinc-600 dark:text-zinc-400 font-mono">
            <span>
              <strong className="text-zinc-900 dark:text-zinc-200">Website:</strong>{' '}
              <a
                href="https://alfreelncdesign.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-950 dark:text-white underline underline-offset-4 decoration-zinc-400 dark:decoration-zinc-500 hover:opacity-80"
              >
                https://alfreelncdesign.vercel.app/
              </a>
            </span>
            <span>
              <strong className="text-zinc-900 dark:text-zinc-200">Pengelola:</strong> ALFREELNC (Individu / Freelancer)
            </span>
            <span>
              <strong className="text-zinc-900 dark:text-zinc-200">Tanggal Berlaku:</strong> 14 Desember 2026
            </span>
            <span>
              <strong className="text-zinc-900 dark:text-zinc-200">Versi:</strong> 1.0
            </span>
          </div>
        </header>

        {/* Highlighted 3 Distinct Legal Sections Bar */}
        <div
          aria-label="Tiga Bagian Kebijakan Utama"
          className="mb-8 grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4"
        >
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            const isActive = activePillar === pillar.id;
            return (
              <button
                key={pillar.id}
                type="button"
                onClick={() => scrollToId(pillar.id, pillar.id)}
                className={`group text-left p-4 sm:p-5 border-l-4 ${pillar.accentClass} transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-zinc-100/90 dark:bg-zinc-900/90'
                    : 'bg-zinc-50/70 dark:bg-zinc-900/40 hover:bg-zinc-100/80 dark:hover:bg-zinc-900/75'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider ${pillar.badgeClass}`}>
                    <Icon className="w-3.5 h-3.5" />
                    Bagian {pillar.code}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                    {pillar.countLabel}
                  </span>
                </div>
                <p className="text-base sm:text-lg font-bold text-zinc-950 dark:text-white tracking-tight group-hover:underline underline-offset-4">
                  {pillar.title}
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-snug">
                  {pillar.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        {/* Mobile Quick Navigation (Flat Horizontal Scroll per Section) */}
        <nav
          aria-label="Navigasi Cepat Pasal"
          className="lg:hidden mb-7 flex flex-nowrap overflow-x-auto gap-1.5 pb-1.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          {[
            ...PRIVACY_TOC.map((i) => ({ ...i, pillar: 'privacy-policy' as PillarId })),
            ...TERMS_TOC.map((i) => ({ ...i, pillar: 'terms-conditions' as PillarId })),
            ...COPYRIGHT_TOC.map((i) => ({ ...i, pillar: 'copyright-usage' as PillarId })),
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToId(item.id, item.pillar)}
              className="shrink-0 px-2.5 py-1.5 text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white whitespace-nowrap cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Wide Editorial Layout: Compact Sticky TOC on Desktop + Full-Width Vertical Content */}
        <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-8 xl:gap-12 items-start">
          {/* Desktop Sticky Sidebar TOC */}
          <aside className="hidden lg:block sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pr-2 space-y-5">
            <div>
              <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-zinc-900 dark:text-white mb-1.5 px-2">
                01 · Privacy Policy
              </p>
              <nav aria-label="Daftar Isi Privacy Policy" className="flex flex-col space-y-0.5">
                {PRIVACY_TOC.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToId(item.id, 'privacy-policy')}
                    className="w-full text-left px-2 py-1 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-900/80 transition-colors cursor-pointer truncate"
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>

            <div>
              <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-zinc-900 dark:text-white mb-1.5 px-2">
                02 · Terms &amp; Conditions
              </p>
              <nav aria-label="Daftar Isi Terms and Conditions" className="flex flex-col space-y-0.5">
                {TERMS_TOC.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToId(item.id, 'terms-conditions')}
                    className="w-full text-left px-2 py-1 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-900/80 transition-colors cursor-pointer truncate"
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>

            <div>
              <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-zinc-900 dark:text-white mb-1.5 px-2">
                03 · Copyright &amp; Usage
              </p>
              <nav aria-label="Daftar Isi Copyright and Usage Policy" className="flex flex-col space-y-0.5">
                {COPYRIGHT_TOC.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToId(item.id, 'copyright-usage')}
                    className="w-full text-left px-2 py-1 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/80 dark:hover:bg-zinc-900/80 transition-colors cursor-pointer truncate"
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>
          </aside>

          {/* Main Full-Width Flat Editorial Content */}
          <div className="w-full space-y-14 text-sm sm:text-[15px] text-zinc-700 dark:text-zinc-300 [&_p]:leading-[1.6] [&_li]:leading-[1.55]">
            {/* ==============================================================
                SECTION 01: PRIVACY POLICY (20 SECTIONS, FLAT & VERTICAL)
               ============================================================== */}
            <section id="privacy-policy" aria-labelledby="section-privacy-title" className="scroll-mt-24 space-y-8">
              <div className="border-l-4 border-l-zinc-900 dark:border-l-white pl-4 sm:pl-5 py-1">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-mono font-bold uppercase tracking-widest bg-zinc-900 text-white dark:bg-white/10 dark:text-white">
                    Bagian 01 · Privacy Policy
                  </span>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    UU No. 27 Tahun 2022 (UU PDP)
                  </span>
                </div>
                <h2
                  id="section-privacy-title"
                  className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white"
                >
                  KEBIJAKAN PRIVASI (PRIVACY POLICY)
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                  Penjelasan lengkap mengenai pengumpulan, pemrosesan, penyimpanan, keamanan, dan pelindungan data pribadi pada website ALFREELNC.
                </p>
              </div>

              <div className="space-y-8">
                {/* 1. PENDAHULUAN */}
                <article id="pp-1" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    1. PENDAHULUAN
                  </h3>
                  <p>Selamat datang di ALFREELNC.</p>
                  <p>
                    ALFREELNC merupakan website portofolio dan layanan desain grafis yang dikelola secara independen oleh seorang freelancer. Website ini berfungsi sebagai media untuk menampilkan karya desain, memperkenalkan layanan desain grafis, menyediakan informasi template digital, menampilkan pengalaman dan hasil kolaborasi bersama mitra, serta memfasilitasi komunikasi dan pemesanan jasa desain.
                  </p>
                  <p>
                    Kami menghargai privasi setiap pengunjung, pelanggan, dan mitra yang menggunakan website ini.
                  </p>
                  <p>
                    Kebijakan Privasi ini menjelaskan bagaimana informasi dikumpulkan, digunakan, disimpan, dikelola, dan dilindungi ketika Anda mengakses website atau menggunakan layanan ALFREELNC.
                  </p>
                  <p>
                    Kebijakan ini disusun dengan memperhatikan ketentuan peraturan perundang-undangan yang berlaku di Indonesia, khususnya Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP).
                  </p>
                  <p>
                    Dengan menggunakan website ini, Anda dianggap telah membaca dan memahami Kebijakan Privasi ini. Untuk aktivitas pemrosesan yang memerlukan persetujuan, ALFREELNC akan meminta persetujuan sesuai dengan dasar dan ketentuan yang berlaku.
                  </p>
                </article>

                {/* 2. INFORMASI YANG KAMI KUMPULKAN */}
                <article id="pp-2" className="scroll-mt-24 space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                      2. INFORMASI YANG KAMI KUMPULKAN
                    </h3>
                    <p>
                      ALFREELNC mengumpulkan informasi yang diperlukan untuk menjalankan fungsi website, mengelola layanan, serta mendukung komunikasi dengan pelanggan dan mitra.
                    </p>
                  </div>

                  {/* A. Alamat Email */}
                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-2">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      A. Alamat Email
                    </h4>
                    <p>
                      Alamat email merupakan salah satu informasi utama pelanggan yang digunakan dalam layanan ALFREELNC.
                    </p>
                    <p>Email dapat digunakan untuk:</p>
                    <ul className="list-disc pl-5 flex flex-col space-y-1">
                      <li>Melakukan verifikasi identitas atau status pelanggan.</li>
                      <li>Mempermudah komunikasi antara pelanggan dan pengelola.</li>
                      <li>Mengirimkan file desain, hasil pekerjaan, atau materi digital.</li>
                      <li>Menyampaikan informasi terkait pesanan dan layanan.</li>
                      <li>Membantu memastikan file dikirimkan kepada penerima yang tepat.</li>
                    </ul>
                    <p>Pelanggan diharapkan memberikan alamat email yang benar dan masih aktif.</p>
                  </div>

                  {/* B. Informasi Pemesanan dan Briefing */}
                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-2">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      B. Informasi Pemesanan dan Briefing
                    </h4>
                    <p>
                      Untuk mempermudah proses pemesanan jasa desain, website menyediakan format pemesanan dan briefing yang dapat mencakup:
                    </p>
                    <ul className="list-disc pl-5 flex flex-col space-y-1">
                      <li>Nama pelanggan.</li>
                      <li>Nomor telepon atau WhatsApp aktif.</li>
                      <li>Alamat email pelanggan.</li>
                      <li>Nama brand, bisnis, atau proyek.</li>
                      <li>Jenis layanan desain atau produk yang dipilih.</li>
                      <li>Konsep, gaya visual, dan arahan desain yang diinginkan.</li>
                      <li>Tujuan pembuatan desain dan media penggunaannya.</li>
                      <li>Ukuran, rasio, serta format file yang dibutuhkan.</li>
                      <li>Jumlah desain atau item yang dipesan.</li>
                      <li>Penjelasan atau materi briefing proyek.</li>
                      <li>Referensi gambar atau file pendukung yang dilampirkan.</li>
                      <li>Tenggat waktu pengerjaan dan catatan tambahan pelanggan.</li>
                    </ul>
                  </div>

                  {/* C. Informasi Pembayaran dan Konfirmasi Transaksi */}
                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-2">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      C. Informasi Pembayaran dan Konfirmasi Transaksi
                    </h4>
                    <p>
                      Website ALFREELNC tidak menyediakan sistem pemrosesan pembayaran otomatis (payment gateway) di dalam website. Pembayaran jasa desain dilakukan secara langsung melalui metode yang disepakati, termasuk DANA Bisnis atau saluran pembayaran lain yang diinformasikan resmi oleh admin.
                    </p>
                    <p>Informasi yang dapat dikumpulkan dalam proses ini mencakup:</p>
                    <ul className="list-disc pl-5 flex flex-col space-y-1">
                      <li>Konfirmasi pembayaran atau tangkapan layar bukti transfer yang dikirim secara sukarela melalui WhatsApp.</li>
                      <li>Nama pengirim atau referensi transaksi untuk keperluan pencocokan pesanan.</li>
                      <li>Status kesepakatan biaya dan tahapan pembayaran proyek.</li>
                    </ul>
                  </div>

                  {/* D. File, Gambar, dan Materi Referensi */}
                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-2">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      D. File, Gambar, dan Materi Referensi
                    </h4>
                    <p>
                      Pelanggan dapat mengunggah atau mengirimkan gambar referensi, logo, teks materi, atau aset pendukung lain melalui formulir pemesanan maupun komunikasi WhatsApp.
                    </p>
                  </div>

                  {/* E. Komentar dan Pesan Pengunjung */}
                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-2">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      E. Komentar dan Pesan Pengunjung
                    </h4>
                    <p>
                      Ketika pengunjung mengirimkan pesan atau komentar melalui halaman Kontak, website dapat mencatat:
                    </p>
                    <ul className="list-disc pl-5 flex flex-col space-y-1">
                      <li>Nama pengirim.</li>
                      <li>Alamat email atau informasi kontak apabila disertakan.</li>
                      <li>Isi pesan, pertanyaan, masukan, atau komentar publik.</li>
                      <li>Waktu pengiriman pesan.</li>
                    </ul>
                  </div>

                  {/* F. Data Akun Admin dan Mitra Kolaborasi */}
                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-2">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      F. Data Akun Admin dan Mitra Kolaborasi
                    </h4>
                    <p>
                      Untuk pengelolaan portofolio, artikel blog, pengalaman, dan proyek kolaborasi mitra, sistem dapat menyimpan informasi akun pengelola dan kolaborator yang berwenang, termasuk identitas akses, nama mitra, logo kolaborasi, serta catatan aktivitas pengelolaan konten.
                    </p>
                  </div>

                  {/* G. Informasi Teknis dan Penggunaan Website */}
                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-2">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      G. Informasi Teknis dan Penggunaan Website
                    </h4>
                    <p>
                      Saat website diakses, infrastruktur hosting dan browser dapat mencatat informasi teknis tertentu guna menjaga performa dan keamanan, antara lain:
                    </p>
                    <ul className="list-disc pl-5 flex flex-col space-y-1">
                      <li>Alamat IP dan informasi jaringan dasar.</li>
                      <li>Jenis perangkat, sistem operasi, dan peramban (browser).</li>
                      <li>Waktu akses dan halaman yang dikunjungi.</li>
                      <li>Preferensi tampilan dan penyimpanan lokal (cookies / cache) pada perangkat Anda.</li>
                    </ul>
                  </div>
                </article>

                {/* 3. DASAR HUKUM PEMROSESAN DATA */}
                <article id="pp-3" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    3. DASAR HUKUM PEMROSESAN DATA
                  </h3>
                  <p>
                    Sesuai dengan ketentuan Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP), pemrosesan data pribadi oleh ALFREELNC didasarkan pada salah satu atau beberapa dasar hukum berikut:
                  </p>
                  <ol className="list-decimal pl-5 flex flex-col space-y-1">
                    <li>Persetujuan eksplisit dari pengunjung atau pelanggan untuk tujuan pemrosesan tertentu.</li>
                    <li>Pelaksanaan perjanjian atau pemenuhan permintaan pemesanan jasa desain sebelum dan selama proyek berlangsung.</li>
                    <li>Pemenuhan kewajiban hukum yang berlaku sesuai peraturan perundang-undangan di Indonesia.</li>
                    <li>Kepentingan sah pengelola dalam menjaga keamanan website, mencegah penyalahgunaan, serta memastikan layanan berjalan stabil dan andal.</li>
                  </ol>
                </article>

                {/* 4. TUJUAN PENGGUNAAN INFORMASI */}
                <article id="pp-4" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    4. TUJUAN PENGGUNAAN INFORMASI
                  </h3>
                  <p>Informasi yang dikumpulkan digunakan secara terbatas dan relevan untuk:</p>
                  <ol className="list-decimal pl-5 flex flex-col space-y-1">
                    <li>Memverifikasi identitas pelanggan dan menindaklanjuti permintaan pemesanan jasa desain.</li>
                    <li>Memahami kebutuhan konsep, briefing, serta materi visual proyek.</li>
                    <li>Melakukan komunikasi, konsultasi, konfirmasi estimasi biaya, dan revisi melalui WhatsApp atau email.</li>
                    <li>Mengirimkan file desain final, tautan materi digital, dan dokumen pendukung proyek.</li>
                    <li>Mengelola komentar, masukan, dan pertanyaan yang masuk melalui halaman Kontak.</li>
                    <li>Mengelola publikasi karya portofolio, pengalaman, serta konten kolaborasi bersama mitra.</li>
                    <li>Menjaga kestabilan teknis, kecepatan muat, dan keamanan sistem website.</li>
                    <li>Memenuhi ketentuan hukum dan menanggapi permintaan resmi terkait hak privasi.</li>
                  </ol>
                </article>

                {/* 5. PENGGUNAAN ALAMAT EMAIL */}
                <article id="pp-5" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    5. PENGGUNAAN ALAMAT EMAIL
                  </h3>
                  <p>
                    ALFREELNC memperlakukan alamat email pelanggan sebagai jalur komunikasi resmi dan pengiriman hasil pekerjaan. Pengelola tidak menggunakan alamat email pengunjung untuk mengirimkan spam atau memperjualbelikan daftar kontak kepada pihak mana pun.
                  </p>
                  <p>Alamat email hanya digunakan untuk:</p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Korespondensi terkait pesanan, revisi, dan konfirmasi proyek.</li>
                    <li>Pengiriman file hasil desain beresolusi penuh atau materi digital.</li>
                    <li>Verifikasi kepemilikan permintaan saat pelanggan mengajukan pertanyaan atau permintaan penghapusan data.</li>
                  </ul>
                </article>

                {/* 6. PEMESANAN, WHATSAPP, DAN PEMBAYARAN DANA BISNIS */}
                <article id="pp-6" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    6. PROSES PEMESANAN, WHATSAPP, DAN PEMBAYARAN DANA BISNIS
                  </h3>
                  <p>
                    Website menyediakan formulir pemesanan dan briefing yang membantu pelanggan merangkum detail kebutuhan desain sebelum diteruskan ke WhatsApp resmi admin ALFREELNC.
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Setelah Anda menekan tombol lanjut ke WhatsApp, rincian pesanan diteruskan ke aplikasi WhatsApp untuk konsultasi dan kesepakatan akhir.</li>
                    <li>Penentuan harga final, jadwal pengerjaan, dan metode pembayaran via DANA Bisnis dilakukan melalui komunikasi langsung dengan admin.</li>
                    <li>ALFREELNC tidak menyimpan kredensial akun DANA, PIN, OTP, atau data perbankan sensitif milik pelanggan di server website.</li>
                    <li>Penggunaan layanan WhatsApp maupun DANA tunduk pada kebijakan privasi serta ketentuan penggunaan masing-masing penyedia layanan tersebut.</li>
                  </ul>
                </article>

                {/* 7. FILE, GAMBAR, DAN MATERI REFERENSI */}
                <article id="pp-7" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    7. PENGGUNAAN FILE, GAMBAR, DAN MATERI REFERENSI
                  </h3>
                  <p>
                    Setiap file gambar atau referensi yang dikirimkan pelanggan melalui formulir pemesanan atau WhatsApp hanya dimanfaatkan untuk mendukung pengerjaan proyek terkait.
                  </p>
                  <ol className="list-decimal pl-5 flex flex-col space-y-1">
                    <li>File referensi yang diunggah pada website disimpan melalui layanan penyimpanan media agar dapat ditinjau saat proses desain berlangsung.</li>
                    <li>Pelanggan diimbau tidak melampirkan dokumen rahasia atau identitas pribadi sensitif (seperti KTP, kata sandi, atau data finansial rahasia) yang tidak relevan dengan kebutuhan desain.</li>
                    <li>ALFREELNC berupaya menjaga agar materi proyek klien yang belum dipublikasikan tidak dibagikan kepada pihak luar yang tidak berkepentingan.</li>
                  </ol>
                </article>

                {/* 8. KOLABORASI MITRA DAN KONTEN BERSAMA */}
                <article id="pp-8" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    8. KOLABORASI MITRA DAN KONTEN BERSAMA
                  </h3>
                  <p>
                    ALFREELNC menyediakan ruang kolaborasi untuk menampilkan proyek, pengalaman, dan karya bersama mitra kreatif atau organisasi.
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Nama mitra, logo mitra, dan keterangan karya kolaborasi hanya ditampilkan berdasarkan kerja sama yang telah disepakati.</li>
                    <li>Akun kolaborator memiliki akses terbatas yang diawasi oleh pengelola utama untuk menjaga integritas dan keamanan data website.</li>
                    <li>Log aktivitas pengelolaan konten dicatat guna kepentingan audit keamanan dan akuntabilitas operasional.</li>
                  </ul>
                </article>

                {/* 9. KOMENTAR DAN PESAN PENGUNJUNG */}
                <article id="pp-9" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    9. KOMENTAR DAN PESAN PENGUNJUNG
                  </h3>
                  <p>
                    Website memfasilitasi interaksi pengunjung melalui formulir pesan dan komentar pada bagian Kontak.
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Komentar atau pesan yang dikirimkan dapat ditinjau oleh admin untuk menjaga kenyamanan, ketertiban, serta mencegah spam atau konten berbahaya.</li>
                    <li>Pengunjung disarankan tidak mencantumkan nomor pribadi atau informasi sensitif di dalam kolom komentar publik.</li>
                    <li>Pengelola berhak menyunting atau menghapus komentar yang mengandung ujaran kebencian, tautan berbahaya, pelanggaran privasi pihak lain, atau spam.</li>
                  </ul>
                </article>

                {/* 10. COOKIES DAN PENYIMPANAN LOKAL */}
                <article id="pp-10" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    10. PENGGUNAAN COOKIES DAN PENYIMPANAN LOKAL
                  </h3>
                  <p>
                    Website ALFREELNC menggunakan cookies serta penyimpanan lokal browser (localStorage / cache) untuk memastikan pengalaman akses yang cepat dan stabil.
                  </p>
                  <p>Penggunaannya mencakup:</p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Menyimpan pilihan preferensi cookie pengunjung (semua fitur atau esensial gambar portofolio saja).</li>
                    <li>Mengingat pengaturan tampilan seperti mode terang/gelap dan bahasa.</li>
                    <li>Melakukan caching aset visual portofolio agar halaman terbuka lebih ringan pada kunjungan berikutnya.</li>
                    <li>Mendukung pengelolaan sesi keamanan pada akses admin atau kolaborator.</li>
                  </ul>
                  <p>
                    Anda dapat mengatur ulang pilihan cookie kapan saja melalui tombol <strong>Preferensi Cookie</strong> pada bagian footer website atau melalui pengaturan browser perangkat Anda.
                  </p>
                </article>

                {/* 11. LAYANAN PIHAK KETIGA DAN INFRASTRUKTUR */}
                <article id="pp-11" className="scroll-mt-24 space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                      11. LAYANAN PIHAK KETIGA DAN INFRASTRUKTUR
                    </h3>
                    <p>
                      Dalam mengoperasikan website secara optimal, ALFREELNC memanfaatkan beberapa layanan pihak ketiga yang andal:
                    </p>
                  </div>

                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-1.5">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      A. Vercel (Hosting &amp; Deployment)
                    </h4>
                    <p>
                      Website ALFREELNC dijalankan pada infrastruktur Vercel yang dapat memproses metadata teknis permintaan web untuk keperluan keandalan, distribusi konten, dan perlindungan jaringan. Kebijakan privasi Vercel dapat ditinjau di:{' '}
                      <a
                        href="https://vercel.com/legal/privacy-notice"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-zinc-950 dark:text-white underline underline-offset-4 decoration-zinc-400 dark:decoration-zinc-500 hover:opacity-80 break-all"
                      >
                        https://vercel.com/legal/privacy-notice
                      </a>
                    </p>
                  </div>

                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-1.5">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      B. Vercel Blob &amp; Penyimpanan Media
                    </h4>
                    <p>
                      Aset gambar portofolio, logo mitra, poster, dan file referensi unggahan disimpan menggunakan penyimpanan objek cloud termasuk Vercel Blob. Informasi keamanan Vercel Blob dapat dibaca melalui:{' '}
                      <a
                        href="https://vercel.com/docs/vercel-blob/security"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-zinc-950 dark:text-white underline underline-offset-4 decoration-zinc-400 dark:decoration-zinc-500 hover:opacity-80 break-all"
                      >
                        https://vercel.com/docs/vercel-blob/security
                      </a>
                    </p>
                  </div>

                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-1.5">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      C. Basis Data &amp; Autentikasi (Firebase)
                    </h4>
                    <p>
                      Data dinamis seperti komentar pengunjung, catatan pesanan, konfigurasi kolaborasi, dan autentikasi pengelola disimpan menggunakan layanan cloud database dan autentikasi yang dilindungi aturan akses.
                    </p>
                  </div>

                  <div className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-4 space-y-1.5">
                    <h4 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white">
                      D. WhatsApp &amp; Saluran Pembayaran DANA Bisnis
                    </h4>
                    <p>
                      Komunikasi pemesanan dan konfirmasi transaksi dilakukan melalui aplikasi WhatsApp dan metode DANA Bisnis di luar sistem internal website, sehingga tunduk pada standar keamanan serta kebijakan privasi masing-masing platform.
                    </p>
                  </div>
                </article>

                {/* 12. PENYIMPANAN DAN KEAMANAN DATA */}
                <article id="pp-12" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    12. PENYIMPANAN DAN KEAMANAN DATA
                  </h3>
                  <p>
                    ALFREELNC menerapkan langkah-langkah teknis dan organisasional yang wajar untuk melindungi informasi pribadi dari akses tidak sah, pengubahan, pengungkapan, atau penghancuran, meliputi:
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Penggunaan koneksi terenkripsi HTTPS pada seluruh lalu lintas website.</li>
                    <li>Pembatasan hak akses dashboard administrasi hanya kepada pengelola dan kolaborator resmi.</li>
                    <li>Pemisahan akses operasional mitra agar tidak mengakses data sensitif yang tidak berkaitan.</li>
                    <li>Pemantauan serta pembaruan sistem secara berkala.</li>
                  </ul>
                  <p>
                    Meskipun kami berupaya menjaga keamanan secara maksimal, tidak ada transmisi data melalui internet yang sepenuhnya bebas dari risiko. Apabila terjadi insiden keamanan data, ALFREELNC akan mengambil langkah mitigasi dan pemberitahuan sesuai ketentuan UU PDP.
                  </p>
                </article>

                {/* 13. JANGKA WAKTU PENYIMPANAN DATA */}
                <article id="pp-13" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    13. JANGKA WAKTU PENYIMPANAN DATA
                  </h3>
                  <p>
                    Data pribadi dan catatan pesanan disimpan hanya selama diperlukan untuk memenuhi tujuan pemrosesan layanan, komunikasi purnajual, administrasi arsip proyek, serta pemenuhan kewajiban hukum.
                  </p>
                  <p>
                    Apabila suatu informasi tidak lagi relevan atau pelanggan mengajukan permintaan penghapusan yang sah, data tersebut akan dihapus atau dianonimkan secara aman sesuai kemampuan teknis sistem.
                  </p>
                </article>

                {/* 14. HAK SUBJEK DATA BERDASARKAN UU PDP */}
                <article id="pp-14" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    14. HAK PENGUNJUNG DAN PELANGGAN (HAK SUBJEK DATA)
                  </h3>
                  <p>
                    Berdasarkan UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi, Anda sebagai subjek data berhak untuk:
                  </p>
                  <ol className="list-decimal pl-5 flex flex-col space-y-1">
                    <li>Memperoleh kejelasan mengenai identitas pengelola, dasar hukum, serta tujuan pengumpulan data pribadi Anda.</li>
                    <li>Mengakses dan memperoleh salinan data pribadi yang tersimpan pada sistem ALFREELNC.</li>
                    <li>Meminta pembaruan, perbaikan, atau pelengkapan atas data pribadi yang tidak akurat.</li>
                    <li>Menarik kembali persetujuan pemrosesan data pribadi yang sebelumnya telah diberikan.</li>
                    <li>Meminta penghentian pemrosesan, pembatasan, atau penghapusan data pribadi sesuai ketentuan hukum yang berlaku.</li>
                    <li>Mengajukan keberatan atau pengaduan apabila terdapat dugaan ketidaksesuaian dalam pengelolaan data pribadi.</li>
                  </ol>
                  <p>
                    Permintaan penggunaan hak tersebut dapat diajukan melalui email resmi{' '}
                    <a
                      href="mailto:alfreelnc.desigh@gmail.com"
                      className="text-zinc-950 dark:text-white underline underline-offset-4 decoration-zinc-400 dark:decoration-zinc-500 hover:opacity-80"
                    >
                      alfreelnc.desigh@gmail.com
                    </a>{' '}
                    dan akan ditindaklanjuti setelah dilakukan verifikasi identitas pengaju.
                  </p>
                </article>

                {/* 15. PEMBAGIAN DAN PENGUNGKAPAN DATA */}
                <article id="pp-15" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    15. PEMBAGIAN DAN PENGUNGKAPAN INFORMASI
                  </h3>
                  <p>
                    ALFREELNC tidak menjual, menyewakan, atau memperdagangkan data pribadi pengunjung dan pelanggan kepada pihak ketiga untuk kepentingan pemasaran komersial.
                  </p>
                  <p>Pengungkapan informasi secara terbatas hanya dapat dilakukan apabila:</p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Diperlukan secara teknis oleh penyedia infrastruktur website (seperti hosting dan penyimpanan media) untuk menjalankan layanan.</li>
                    <li>Diminta secara sah berdasarkan perintah pengadilan atau kewajiban peraturan perundang-undangan.</li>
                    <li>Diperlukan untuk mencegah atau menangani gangguan keamanan, penipuan, atau pelanggaran hak.</li>
                    <li>Telah mendapatkan persetujuan langsung dari pemilik data.</li>
                  </ul>
                </article>

                {/* 16. TRANSFER DATA LINTAS BATAS */}
                <article id="pp-16" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    16. TRANSFER DATA LINTAS BATAS
                  </h3>
                  <p>
                    Karena website ALFREELNC beroperasi di atas infrastruktur cloud modern (seperti Vercel, Vercel Blob, dan layanan cloud basis data terkait), sebagian data teknis atau file yang diunggah dapat diproses pada pusat data yang berada di luar wilayah Indonesia.
                  </p>
                  <p>
                    ALFREELNC memilih penyedia layanan infrastruktur global bereputasi baik yang menerapkan standar keamanan serta komitmen pelindungan data yang memadai.
                  </p>
                </article>

                {/* 17. PRIVASI ANAK DI BAWAH UMUR */}
                <article id="pp-17" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    17. PRIVASI ANAK DI BAWAH UMUR
                  </h3>
                  <p>
                    Layanan website ALFREELNC ditujukan bagi masyarakat umum serta calon klien profesional dan tidak secara sengaja mengumpulkan data pribadi dari anak di bawah umur tanpa persetujuan orang tua atau wali yang sah sesuai peraturan yang berlaku.
                  </p>
                  <p>
                    Apabila orang tua atau wali mengetahui adanya data anak yang terkirim tanpa izin, silakan hubungi pengelola agar data tersebut dapat segera ditinjau dan dihapus.
                  </p>
                </article>

                {/* 18. TAUTAN EKSTERNAL DAN MEDIA SOSIAL */}
                <article id="pp-18" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    18. TAUTAN EKSTERNAL DAN MEDIA SOSIAL
                  </h3>
                  <p>
                    Website ini memuat tautan menuju platform eksternal seperti WhatsApp, Instagram, Threads, serta situs sumber referensi desain (seperti Pantone, Pinterest, Cosmos, atau Google Fonts).
                  </p>
                  <p>
                    ALFREELNC tidak mengendalikan kebijakan privasi atau praktik pengelolaan data milik situs pihak ketiga tersebut. Pengunjung disarankan membaca kebijakan privasi setiap layanan eksternal yang dikunjungi.
                  </p>
                </article>

                {/* 19. PERUBAHAN KEBIJAKAN DAN KONTAK RESMI */}
                <article id="pp-19" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    19. PERUBAHAN KEBIJAKAN PRIVASI DAN KONTAK RESMI
                  </h3>
                  <p>
                    ALFREELNC dapat memperbarui Kebijakan Privasi ini sewaktu-waktu seiring pengembangan fitur website, layanan desain, maupun penyesuaian regulasi. Perubahan berlaku efektif sejak tanggal pembaruan yang tercantum pada bagian atas dokumen.
                  </p>
                  <p>
                    Untuk pertanyaan, permintaan akses data, koreksi, atau penghapusan data pribadi, hubungi pengelola melalui:
                  </p>
                  <ul className="list-none pl-0 flex flex-col space-y-1.5 pt-1">
                    <li>
                      <strong className="text-zinc-950 dark:text-white">Pengelola:</strong> ALFREELNC (Individu / Freelancer)
                    </li>
                    <li>
                      <strong className="text-zinc-950 dark:text-white">Email:</strong>{' '}
                      <a
                        href="mailto:alfreelnc.desigh@gmail.com"
                        className="inline-flex items-center gap-1 text-zinc-950 dark:text-white underline underline-offset-4 decoration-zinc-400 dark:decoration-zinc-500 hover:opacity-80 break-all"
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        alfreelnc.desigh@gmail.com
                      </a>
                    </li>
                    <li>
                      <strong className="text-zinc-950 dark:text-white">Website:</strong>{' '}
                      <a
                        href="https://alfreelncdesign.vercel.app/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-zinc-950 dark:text-white underline underline-offset-4 decoration-zinc-400 dark:decoration-zinc-500 hover:opacity-80 break-all"
                      >
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                        https://alfreelncdesign.vercel.app/
                        <ArrowUpRight className="w-3 h-3 shrink-0" />
                      </a>
                    </li>
                  </ul>
                </article>

                {/* 20. PENUTUP */}
                <article id="pp-20" className="scroll-mt-24 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    20. PENUTUP
                  </h3>
                  <p>
                    Dengan adanya Kebijakan Privasi ini, ALFREELNC berkomitmen untuk menghargai privasi setiap pengunjung, pelanggan, dan mitra, menjaga kerahasiaan informasi yang dipercayakan, serta mengelola data pribadi secara transparan dan bertanggung jawab.
                  </p>
                  <div className="pt-2">
                    <p className="font-bold text-zinc-950 dark:text-white tracking-wide">ALFREELNC</p>
                    <p className="italic text-zinc-500 dark:text-zinc-400 text-xs sm:text-sm">
                      Creative Design. Thoughtful Work.
                    </p>
                  </div>
                </article>
              </div>
            </section>

            {/* ==============================================================
                SECTION 02: TERMS & CONDITIONS (SYARAT & KETENTUAN LAYANAN)
               ============================================================== */}
            <section id="terms-conditions" aria-labelledby="section-terms-title" className="scroll-mt-24 pt-6 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-8">
              <div className="border-l-4 border-l-zinc-900 dark:border-l-white pl-4 sm:pl-5 py-1">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-mono font-bold uppercase tracking-widest bg-zinc-900 text-white dark:bg-white/10 dark:text-white">
                    Bagian 02 · Terms &amp; Conditions
                  </span>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    Ketentuan Layanan Desain
                  </span>
                </div>
                <h2
                  id="section-terms-title"
                  className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white"
                >
                  TERMS &amp; CONDITIONS (SYARAT &amp; KETENTUAN LAYANAN)
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                  Aturan penggunaan website, tata cara pemesanan jasa desain, kesepakatan pembayaran, proses revisi, serta etika interaksi di platform ALFREELNC.
                </p>
              </div>

              <div className="space-y-8">
                <article id="tc-1" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    1. RUANG LINGKUP LAYANAN DAN PENGGUNAAN WEBSITE
                  </h3>
                  <p>
                    Website ALFREELNC menyajikan portofolio karya desain grafis, daftar layanan kreatif, informasi template digital, artikel, pengalaman proyek, serta formulir pemesanan dan komunikasi. Dengan mengakses situs ini, pengguna setuju untuk menggunakan seluruh fitur secara wajar, sah, dan tidak mengganggu operasional maupun keamanan sistem.
                  </p>
                </article>

                <article id="tc-2" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    2. PROSES PEMESANAN DAN BRIEFING VIA WHATSAPP
                  </h3>
                  <p>
                    Pengajuan pesanan jasa desain melalui halaman Order berfungsi sebagai pencatatan briefing awal sebelum dilanjutkan ke konsultasi langsung melalui WhatsApp resmi admin ALFREELNC.
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Pesanan dianggap aktif apabila konsep, rincian kebutuhan, estimasi waktu, dan biaya telah disepakati bersama antara pelanggan dan admin.</li>
                    <li>Pelanggan wajib memberikan informasi briefing, ukuran desain, teks konten, dan referensi yang jelas agar hasil sesuai ekspektasi.</li>
                    <li>Perubahan besar pada konsep di tengah proses pengerjaan di luar briefing awal dapat memengaruhi jadwal penyelesaian dan penyesuaian biaya.</li>
                  </ul>
                </article>

                <article id="tc-3" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    3. ESTIMASI HARGA DAN PEMBAYARAN VIA DANA BISNIS
                  </h3>
                  <p>
                    Tarif yang ditampilkan pada katalog layanan atau paket desain bersifat referensi awal dan dapat disesuaikan berdasarkan tingkat kerumitan, jumlah item, atau tenggat waktu mendesak.
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Website tidak memproses pembayaran otomatis; transaksi dilakukan langsung melalui DANA Bisnis atau metode pembayaran resmi yang diinformasikan admin saat konsultasi WhatsApp.</li>
                    <li>Pengerjaan proyek dimulai setelah kesepakatan biaya dan ketentuan uang muka atau pelunasan awal dikonfirmasi oleh admin.</li>
                    <li>Pengiriman file final beresolusi penuh dilakukan setelah kewajiban pembayaran selesai sesuai kesepakatan.</li>
                  </ul>
                </article>

                <article id="tc-4" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    4. PENGERJAAN, REVISI, DAN PENGIRIMAN FILE VIA EMAIL
                  </h3>
                  <p>
                    ALFREELNC mengutamakan ketelitian visual dan komunikasi transparan di setiap tahap pengerjaan proyek:
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Pratinjau (preview) desain dapat dikirimkan untuk ditinjau sebelum tahap finalisasi.</li>
                    <li>Batas jumlah revisi minor dan ruang lingkup perbaikan mengikuti kesepakatan paket atau diskusi proyek bersama admin.</li>
                    <li>File akhir berkualitas tinggi (PNG, JPG, PDF, atau format lain yang disepakati) dikirimkan ke alamat email pelanggan yang valid atau media pengiriman yang disepakati.</li>
                  </ul>
                </article>

                <article id="tc-5" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    5. INFORMASI TEMPLATE DIGITAL DAN KATALOG
                  </h3>
                  <p>
                    Informasi mengenai template digital, inspirasi warna, dan referensi tipografi yang tersedia di website disediakan sebagai panduan layanan dan edukasi kreatif. Ketersediaan, format, serta lisensi penggunaan template mengikuti penjelasan resmi dari pengelola.
                  </p>
                </article>

                <article id="tc-6" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    6. ETIKA KOMENTAR DAN PESAN PENGUNJUNG
                  </h3>
                  <p>
                    Pengunjung yang menyampaikan pesan atau komentar melalui halaman Kontak dilarang mengirimkan konten yang mengandung:
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Kata-kata kasar, fitnah, diskriminasi, atau ujaran kebencian.</li>
                    <li>Promosi spam, penipuan, phishing, atau tautan berbahaya.</li>
                    <li>Informasi pribadi milik orang lain tanpa persetujuan.</li>
                  </ul>
                  <p>
                    Pengelola berhak melakukan moderasi atau penghapusan komentar yang melanggar ketentuan etika di atas tanpa pemberitahuan sebelumnya.
                  </p>
                </article>

                <article id="tc-7" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    7. AKSES AKUN ADMIN DAN KOLABORATOR MITRA
                  </h3>
                  <p>
                    Area pengelolaan sistem hanya diperuntukkan bagi pengelola utama ALFREELNC dan akun mitra kolaborator yang telah diberi otorisasi. Segala bentuk percobaan akses tidak sah, rekayasa balik, atau gangguan terhadap layanan akan ditindak sesuai ketentuan keamanan dan hukum yang berlaku.
                  </p>
                </article>

                <article id="tc-8" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    8. BATASAN TANGGUNG JAWAB DAN PERUBAHAN KETENTUAN
                  </h3>
                  <p>
                    ALFREELNC berupaya menjaga ketersediaan website setiap saat, namun tidak bertanggung jawab atas gangguan sementara akibat pemeliharaan server, kendala jaringan internet pengguna, atau gangguan layanan pihak ketiga di luar kendali pengelola. Syarat &amp; Ketentuan ini dapat diperbarui sewaktu-waktu dan berlaku sejak dipublikasikan pada halaman ini.
                  </p>
                </article>
              </div>
            </section>

            {/* ==============================================================
                SECTION 03: COPYRIGHT & USAGE POLICY (HAK CIPTA & PENGGUNAAN)
               ============================================================== */}
            <section id="copyright-usage" aria-labelledby="section-copyright-title" className="scroll-mt-24 pt-6 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-8">
              <div className="border-l-4 border-l-zinc-900 dark:border-l-white pl-4 sm:pl-5 py-1">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-mono font-bold uppercase tracking-widest bg-zinc-900 text-white dark:bg-white/10 dark:text-white">
                    Bagian 03 · Copyright &amp; Usage Policy
                  </span>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    UU No. 28 Tahun 2014 tentang Hak Cipta
                  </span>
                </div>
                <h2
                  id="section-copyright-title"
                  className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white"
                >
                  COPYRIGHT &amp; USAGE POLICY (HAK CIPTA &amp; KEBIJAKAN PENGGUNAAN)
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                  Ketentuan pelindungan hak kekayaan intelektual atas seluruh karya desain, aset visual, materi klien, dan hak penggunaan di lingkungan ALFREELNC.
                </p>
              </div>

              <div className="space-y-8">
                <article id="cu-1" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    1. PERLINDUNGAN HAK CIPTA (UU NO. 28 TAHUN 2014)
                  </h3>
                  <p>
                    Seluruh konten, desain grafis, poster, identitas visual, ilustrasi, tata letak, teks, logo, dan materi presentasi yang ditampilkan pada situs ALFREELNC dilindungi oleh <strong>Undang-Undang Nomor 28 Tahun 2014 tentang Hak Cipta</strong> serta ketentuan hukum hak kekayaan intelektual yang berlaku.
                  </p>
                </article>

                <article id="cu-2" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    2. LARANGAN PENJIPLAKAN, PENGGANDAAN, DAN DISTRIBUSI TANPA IZIN
                  </h3>
                  <p>Tanpa persetujuan tertulis terlebih dahulu dari ALFREELNC, pengunjung dan pihak mana pun dilarang keras untuk:</p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Menjiplak, meniru, atau mengklaim karya portofolio ALFREELNC sebagai karya milik sendiri.</li>
                    <li>Mengunduh, memperbanyak, memodifikasi, atau mendistribusikan ulang materi visual di situs ini untuk kepentingan komersial maupun non-komersial tanpa izin.</li>
                    <li>Menghapus, memotong, atau memanipulasi watermark, kredit pencipta, maupun atribut hak cipta pada gambar karya.</li>
                  </ul>
                </article>

                <article id="cu-3" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    3. HAK PENGGUNAAN FILE HASIL PESANAN KLIEN
                  </h3>
                  <p>
                    Untuk proyek jasa desain yang dipesan dan diselesaikan secara lunas oleh pelanggan:
                  </p>
                  <ul className="list-disc pl-5 flex flex-col space-y-1">
                    <li>Pelanggan memperoleh hak penggunaan atas desain final untuk kebutuhan brand, promosi, cetak, atau publikasi digital sesuai cakupan yang disepakati saat pemesanan.</li>
                    <li>Draf konsep awal yang tidak dipilih atau belum dilunasi tetap menjadi hak cipta penuh ALFREELNC dan tidak boleh digunakan oleh pelanggan tanpa kesepakatan terpisah.</li>
                    <li>Penyerahan file sumber mentah (source file) hanya berlaku apabila tercantum dalam kesepakatan pemesanan awal.</li>
                  </ul>
                </article>

                <article id="cu-4" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    4. HAK TAMPIL PORTOFOLIO ALFREELNC
                  </h3>
                  <p>
                    Kecuali terdapat perjanjian kerahasiaan tertulis (NDA) sebelum pengerjaan dimulai, ALFREELNC berhak menampilkan karya yang telah selesai sebagai bagian dari portofolio di website resmi, media sosial (seperti Instagram dan Threads), maupun materi presentasi layanan dengan tetap menghormati identitas brand klien.
                  </p>
                </article>

                <article id="cu-5" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    5. KEABSAHAN HAK CIPTA MATERI REFERENSI KLIEN
                  </h3>
                  <p>
                    Pelanggan menjamin dan bertanggung jawab penuh bahwa seluruh logo, foto, font khusus, teks, atau materi referensi yang diserahkan kepada ALFREELNC untuk diolah ke dalam desain tidak melanggar hak cipta, merek dagang, atau hak hukum pihak ketiga mana pun.
                  </p>
                </article>

                <article id="cu-6" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    6. ASET KOLABORASI MITRA DAN PERLINDUNGAN VISUAL
                  </h3>
                  <p>
                    Karya yang dipublikasikan melalui program kolaborasi mitra tetap mencantumkan atribusi kolaborator terkait sesuai kesepakatan. Website ALFREELNC juga menerapkan lapisan proteksi visual dan watermark pada pratinjau karya guna mencegah penyalahgunaan tangkapan layar atau pengambilan aset secara tidak sah.
                  </p>
                </article>

                <article id="cu-7" className="scroll-mt-24 space-y-2">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    7. PERMINTAAN IZIN DAN PELAPORAN PELANGGARAN HAK CIPTA
                  </h3>
                  <p>
                    Apabila Anda ingin mengajukan izin penggunaan ulang karya, kerja sama lisensi, atau melaporkan dugaan pelanggaran hak cipta terkait materi pada website ini, silakan kirimkan pemberitahuan tertulis ke{' '}
                    <a
                      href="mailto:alfreelnc.desigh@gmail.com"
                      className="text-zinc-950 dark:text-white underline underline-offset-4 decoration-zinc-400 dark:decoration-zinc-500 hover:opacity-80 break-all"
                    >
                      alfreelnc.desigh@gmail.com
                    </a>{' '}
                    disertai bukti kepemilikan dan rincian konten yang dimaksud.
                  </p>
                </article>
              </div>
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}
