// Evidence-Based Health & Sleep Knowledge Module + Interactive Calculators
// Zero AI, zero fake URLs — references WHO, CDC, NIH/NHLBI, AASM, Kemenkes RI, and AAO.

import type { InsightSearchResult, InsightSource } from './insightKnowledgeBase';

export const HEALTH_SOURCES: Record<string, InsightSource> = {
  who_activity: {
    id: 'who_activity',
    title: 'WHO Guidelines on Physical Activity and Sedentary Behaviour',
    publisher: 'World Health Organization (WHO)',
    url: 'https://www.who.int/publications/i/item/9789240015128',
    credibility: 'verified',
    trustScore: 100,
  },
  who_diet: {
    id: 'who_diet',
    title: 'Healthy Diet — Key Facts & Sugar/Salt Limits',
    publisher: 'World Health Organization (WHO)',
    url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet',
    credibility: 'verified',
    trustScore: 100,
  },
  cdc_sleep: {
    id: 'cdc_sleep',
    title: 'About Sleep — How Much Sleep Do You Need?',
    publisher: 'Centers for Disease Control and Prevention (CDC)',
    url: 'https://www.cdc.gov/sleep/about/index.html',
    credibility: 'verified',
    trustScore: 100,
  },
  nih_sleep: {
    id: 'nih_sleep',
    title: 'How Sleep Works — Stages, Circadian Rhythm & Deprivation',
    publisher: 'National Heart, Lung, and Blood Institute (NIH)',
    url: 'https://www.nhlbi.nih.gov/health/sleep',
    credibility: 'verified',
    trustScore: 100,
  },
  aasm: {
    id: 'aasm',
    title: 'Healthy Sleep Duration Consensus Statement',
    publisher: 'American Academy of Sleep Medicine (AASM)',
    url: 'https://aasm.org/clinical-resources/practice-standards/practice-guidelines/',
    credibility: 'verified',
    trustScore: 99,
  },
  kemenkes: {
    id: 'kemenkes',
    title: 'Ayo Sehat — Panduan Gizi, Isi Piringku & Pola Hidup Sehat',
    publisher: 'Kementerian Kesehatan Republik Indonesia',
    url: 'https://ayosehat.kemkes.go.id/',
    credibility: 'verified',
    trustScore: 98,
  },
  aao_eye: {
    id: 'aao_eye',
    title: 'Computers, Digital Devices and Eye Strain (20-20-20 Rule)',
    publisher: 'American Academy of Ophthalmology (AAO)',
    url: 'https://www.aao.org/eye-health/tips-prevention/computer-usage',
    credibility: 'verified',
    trustScore: 98,
  },
  who_mental: {
    id: 'who_mental',
    title: 'Mental Health: Strengthening Our Response',
    publisher: 'World Health Organization (WHO)',
    url: 'https://www.who.int/news-room/fact-sheets/detail/mental-health-strengthening-our-response',
    credibility: 'verified',
    trustScore: 100,
  },
  aha_bp: {
    id: 'aha_bp',
    title: 'Understanding Blood Pressure Readings',
    publisher: 'American Heart Association (AHA)',
    url: 'https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings',
    credibility: 'verified',
    trustScore: 98,
  },
};

const MEDICAL_NOTE =
  'Catatan: Informasi ini bersifat edukasi kesehatan umum dan tidak menggantikan diagnosis atau konsultasi langsung dengan dokter/tenaga medis.';

interface HealthTopic {
  id: string;
  question: string;
  keywords: string[];
  answer: string[];
  steps?: string[];
  sourceIds: string[];
  category: string;
}

const HEALTH_TOPICS: HealthTopic[] = [
  {
    id: 'hs_sleep_duration',
    question: 'Berapa waktu tidur ideal berdasarkan usia?',
    category: 'Kesehatan & Tidur',
    keywords: ['waktu tidur', 'jam tidur', 'durasi tidur', 'tidur ideal', 'tidur cukup', 'berapa jam tidur', 'kebutuhan tidur', 'sleep duration', 'how much sleep', 'tidur dewasa', 'tidur remaja', 'tidur bayi', 'tidur anak', 'tidur lansia'],
    answer: [
      'Menurut konsensus American Academy of Sleep Medicine (AASM) dan CDC, kebutuhan tidur harian berbeda sesuai tahap usia: bayi baru lahir (0–3 bulan) 14–17 jam, bayi (4–12 bulan) 12–16 jam termasuk tidur siang, balita (1–2 tahun) 11–14 jam, prasekolah (3–5 tahun) 10–13 jam, anak sekolah (6–12 tahun) 9–12 jam, remaja (13–18 tahun) 8–10 jam, dewasa (18–64 tahun) minimal 7–9 jam, dan lansia (65+ tahun) 7–8 jam per malam. [1][2]',
      'Kualitas tidur sama pentingnya dengan durasi. Tidur yang sehat ditandai dengan mudah tertidur dalam 15–20 menit, jarang terbangun lama di tengah malam, dan bangun dalam kondisi segar tanpa rasa kantuk berat di siang hari. [3]',
      MEDICAL_NOTE,
    ],
    steps: [
      'Tetapkan jam tidur dan jam bangun yang konsisten setiap hari, termasuk akhir pekan.',
      'Targetkan 7–9 jam penuh untuk orang dewasa dan sesuaikan jika aktivitas fisik tinggi.',
      'Catat pola kantuk siang hari selama 1 minggu untuk mengevaluasi kecukupan tidur.',
    ],
    sourceIds: ['cdc_sleep', 'aasm', 'nih_sleep'],
  },
  {
    id: 'hs_sleep_stages',
    question: 'Bagaimana tahapan dan siklus tidur manusia (NREM & REM)?',
    category: 'Kesehatan & Tidur',
    keywords: ['siklus tidur', 'tahapan tidur', 'rem', 'nrem', 'deep sleep', 'tidur dalam', '90 menit', 'sleep cycle', 'mimpi'],
    answer: [
      'Satu siklus tidur normal berlangsung sekitar 90–110 menit dan terulang 4–6 kali setiap malam. Setiap siklus terdiri atas tidur non-REM (N1 transisi ringan, N2 tidur ringan tempat detak jantung melambat, N3 tidur dalam/deep sleep untuk pemulihan fisik dan imunitas) serta tidur REM (Rapid Eye Movement) yang berperan besar dalam konsolidasi memori, regulasi emosi, dan mimpi. [1]',
      'Pada paruh awal malam, proporsi tidur dalam (N3) lebih dominan untuk memperbaiki jaringan tubuh. Menjelang pagi, durasi tidur REM memanjang sehingga bangun saat siklus selesai terasa lebih ringan dibandingkan terbangun di tengah tahap N3. [1][2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['nih_sleep', 'cdc_sleep'],
  },
  {
    id: 'hs_insomnia',
    question: 'Mengapa susah tidur (insomnia) dan bagaimana cara cepat tidur?',
    category: 'Kesehatan & Tidur',
    keywords: ['insomnia', 'susah tidur', 'sulit tidur', 'cara cepat tidur', 'tidak bisa tidur', 'higiene tidur', 'sleep hygiene', 'cara tidur nyenyak', 'susah merem', 'overthinking malam'],
    answer: [
      'Insomnia umumnya dipicu oleh kombinasi jadwal tidur tidak teratur, stres atau pikiran aktif menjelang malam, paparan layar terang, konsumsi kafein sore hari, tidur siang terlalu lama, atau lingkungan kamar yang bising dan panas. [1][2]',
      'Terapkan higiene tidur secara konsisten selama minimal 2 minggu. Jika sudah berbaring sekitar 20 menit tetapi belum mengantuk, bangun sebentar dari tempat tidur dan lakukan aktivitas tenang dengan cahaya redup hingga rasa kantuk kembali muncul agar otak tetap mengasosiasikan kasur dengan tidur. [1]',
      MEDICAL_NOTE,
    ],
    steps: [
      'Redupkan lampu kamar dan hentikan paparan layar HP/laptop 60 menit sebelum tidur.',
      'Hindari kafein minimal 6–8 jam sebelum jadwal tidur dan hindari makan berat 2–3 jam sebelumnya.',
      'Gunakan teknik pernapasan lambat (mis. tarik napas 4 detik, tahan 4–7 detik, hembuskan perlahan 6–8 detik).',
      'Jaga suhu kamar sejuk (sekitar 18–20°C atau nyaman), gelap, dan tenang.',
      'Konsultasikan ke dokter jika insomnia terjadi ≥3 malam/minggu selama lebih dari 3 bulan.',
    ],
    sourceIds: ['nih_sleep', 'cdc_sleep', 'aasm'],
  },
  {
    id: 'hs_sleep_deprivation',
    question: 'Apa dampak kurang tidur dan bahaya sering begadang?',
    category: 'Kesehatan & Tidur',
    keywords: ['kurang tidur', 'begadang', 'bahaya begadang', 'dampak kurang tidur', 'efek kurang tidur', 'efek begadang', 'sleep deprivation', 'akibat begadang', 'sering begadang'],
    answer: [
      'Kurang tidur jangka pendek menurunkan fokus, memori kerja, waktu reaksi, kestabilan emosi, serta meningkatkan risiko kecelakaan saat berkendara atau bekerja. [1][2]',
      'Secara jangka panjang, kebiasaan tidur kurang dari 6–7 jam per malam pada orang dewasa dikaitkan dengan melemahnya sistem kekebalan tubuh, gangguan hormon lapar (ghrelin naik, leptin turun), peningkatan berat badan, hipertensi, diabetes tipe 2, penyakit jantung, dan gangguan suasana hati. [1][2][3]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['nih_sleep', 'cdc_sleep', 'kemenkes'],
  },
  {
    id: 'hs_power_nap',
    question: 'Berapa lama tidur siang ideal (power nap) dan kapan waktu terbaiknya?',
    category: 'Kesehatan & Tidur',
    keywords: ['tidur siang', 'power nap', 'durasi tidur siang', 'tidur siang ideal', 'nap', 'tidur sebentar'],
    answer: [
      'Tidur siang singkat (power nap) selama 10–20 menit adalah durasi paling efektif untuk memulihkan kewaspadaan, fokus, dan suasana hati tanpa memasuki fase tidur dalam (N3) yang menimbulkan rasa pusing atau linglung saat bangun (sleep inertia). [1][2]',
      'Waktu terbaik untuk tidur siang adalah awal hingga pertengahan siang (sekitar pukul 12.30–15.00). Hindari tidur siang terlalu sore atau lebih dari 30 menit karena dapat menggeser jadwal tidur malam Anda. [1]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['cdc_sleep', 'nih_sleep'],
  },
  {
    id: 'hs_sleep_debt',
    question: 'Apa itu utang tidur (sleep debt) dan bisakah diganti di akhir pekan?',
    category: 'Kesehatan & Tidur',
    keywords: ['utang tidur', 'sleep debt', 'ganti tidur', 'balas dendam tidur', 'tidur akhir pekan', 'weekend catch up'],
    answer: [
      'Utang tidur terjadi saat durasi tidur aktual secara terus-menerus lebih rendah dari kebutuhan biologis harian. Tidur sangat lama di akhir pekan memang mengurangi rasa kantuk sesaat, tetapi tidak sepenuhnya memulihkan performa kognitif, metabolisme, dan kestabilan jam biologis (social jet lag). [1][2]',
      'Cara paling aman melunasi utang tidur adalah menambah 30–60 menit waktu tidur lebih awal setiap malam secara bertahap selama beberapa hari hingga minggu sambil menjaga jam bangun tetap stabil. [1]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['nih_sleep', 'cdc_sleep'],
  },
  {
    id: 'hs_blue_light',
    question: 'Bagaimana pengaruh cahaya biru (HP/laptop) sebelum tidur terhadap melatonin?',
    category: 'Kesehatan & Tidur',
    keywords: ['cahaya biru', 'blue light', 'hp sebelum tidur', 'main hp malam', 'melatonin', 'layar sebelum tidur'],
    answer: [
      'Cahaya biru bergelombang pendek dari layar ponsel, tablet, dan monitor memberi sinyal siang hari ke otak sehingga menekan pelepasan hormon melatonin yang memicu rasa kantuk dan menggeser jam biologis (ritme sirkadian) menjadi lebih larut. [1]',
      'Selain faktor cahaya, konten media sosial, berita, atau pekerjaan yang memicu emosi turut meningkatkan kewaspadaan otak. Menurunkan kecerahan saja membantu sedikit, namun menghentikan interaksi layar 45–60 menit sebelum tidur jauh lebih efektif. [1][2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['nih_sleep', 'cdc_sleep'],
  },
  {
    id: 'hs_caffeine',
    question: 'Kapan waktu terakhir aman minum kopi atau kafein sebelum tidur?',
    category: 'Kesehatan & Tidur',
    keywords: ['kafein', 'kopi sebelum tidur', 'waktu minum kopi', 'efek kopi', 'teh malam', 'susah tidur kopi', 'jam terakhir kopi'],
    answer: [
      'Kafein bekerja dengan memblokir reseptor adenosin (zat pemicu kantuk alami di otak). Waktu paruh kafein rata-rata 5–6 jam, sehingga setengah dosis kopi yang diminum pukul 16.00 masih aktif di tubuh sekitar pukul 21.00–22.00. [1]',
      'Sebagian besar orang dewasa disarankan menghentikan kopi, teh berkafein, cokelat hitam berlebih, dan minuman berenergi minimal 6–8 jam sebelum jam tidur agar kualitas tidur dalam (N3) tidak terganggu. [1][2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['cdc_sleep', 'nih_sleep'],
  },
  {
    id: 'hs_circadian',
    question: 'Bagaimana cara memperbaiki jam biologis (ritme sirkadian) yang berantakan?',
    category: 'Kesehatan & Tidur',
    keywords: ['jam biologis', 'ritme sirkadian', 'circadian rhythm', 'jadwal tidur berantakan', 'jet lag', 'kerja shift', 'memperbaiki jam tidur'],
    answer: [
      'Ritme sirkadian adalah jam internal 24 jam yang mengatur waktu kantuk, suhu tubuh, dan hormon. Sinyal terkuat untuk mereset jam ini adalah paparan cahaya matahari alami pagi hari, konsistensi jam bangun, dan jadwal makan yang teratur. [1]',
      'Untuk menggeser jadwal tidur yang terlalu larut, majukan jam tidur dan jam bangun secara bertahap 15–30 menit setiap 2–3 hari—bukan sekaligus 3–4 jam dalam satu malam. [1][2]',
      MEDICAL_NOTE,
    ],
    steps: [
      'Dapatkan cahaya matahari alami 15–30 menit dalam 1 jam pertama setelah bangun.',
      'Jaga jam bangun tetap sama meski malam sebelumnya tidur agak larut.',
      'Redupkan lampu ruangan 1–2 jam sebelum target tidur baru.',
      'Hindari olahraga intensitas sangat tinggi tepat sebelum tidur.',
    ],
    sourceIds: ['nih_sleep', 'cdc_sleep'],
  },
  {
    id: 'hs_sleep_apnea',
    question: 'Apa tanda sleep apnea dan kapan mendengkur perlu diperiksa dokter?',
    category: 'Kesehatan & Tidur',
    keywords: ['sleep apnea', 'mendengkur', 'ngorok', 'napas berhenti tidur', 'bangun sesak', 'lelah walau tidur cukup'],
    answer: [
      'Obstructive Sleep Apnea (OSA) adalah gangguan saat saluran napas atas menyempit atau tertutup berulang kali ketika tidur sehingga aliran oksigen menurun dan tubuh sering terbangun singkat tanpa disadari. [1]',
      'Gejala utamanya meliputi dengkuran keras dan tidak teratur, jeda napas yang terlihat pasangan, terbangun tersedak atau terengah, mulut kering/sakit kepala pagi hari, serta kantuk berat di siang hari meski sudah tidur 7–8 jam. Kondisi ini perlu diperiksa dokter untuk mencegah risiko hipertensi dan gangguan jantung. [1][2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['nih_sleep', 'aha_bp'],
  },
  {
    id: 'hs_bedroom_env',
    question: 'Seperti apa lingkungan dan suhu kamar tidur yang paling ideal?',
    category: 'Kesehatan & Tidur',
    keywords: ['suhu kamar', 'kamar tidur ideal', 'lingkungan tidur', 'posisi tidur', 'lampu tidur', 'kasur', 'bantal'],
    answer: [
      'Suhu tubuh inti secara alami turun sedikit saat tertidur. Oleh karena itu, kamar yang sejuk (sekitar 18–20°C atau nyaman dengan ventilasi baik), gelap, dan hening membantu otak masuk ke tahap tidur dalam lebih cepat. [1][2]',
      'Gunakan tirai penghalang cahaya atau penutup mata jika tidur siang/shift malam, pastikan bantal menopang lekuk alami leher (posisi telentang atau miring umumnya paling stabil bagi tulang belakang), dan jauhi kebisingan mendadak. [1]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['cdc_sleep', 'nih_sleep'],
  },
  {
    id: 'hs_water',
    question: 'Berapa kebutuhan air minum harian dan tanda dehidrasi?',
    category: 'Kesehatan & Tidur',
    keywords: ['air minum', 'minum air', 'kebutuhan air', 'dehidrasi', 'berapa liter air', 'hidrasi', 'kurang minum', 'warna urin'],
    answer: [
      'Sebagai panduan umum untuk orang dewasa sehat di iklim normal, kebutuhan cairan harian berkisar sekitar 2–2,5 liter atau rata-rata 30–35 ml per kg berat badan (mencakup air putih, kuah makanan, dan buah). Kebutuhan meningkat saat cuaca panas, demam, atau olahraga berat. [1]',
      'Indikator hidrasi paling praktis adalah warna urin kuning pucat jernih. Tanda dehidrasi meliputi haus berlebih, mulut kering, urin kuning pekat, pusing ringan, dan mudah lelah. Penderita gangguan ginjal atau gagal jantung wajib mengikuti batas cairan dari dokter. [1]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['kemenkes', 'who_diet'],
  },
  {
    id: 'hs_diet',
    question: 'Bagaimana pola makan sehat dan gizi seimbang (Isi Piringku & batas WHO)?',
    category: 'Kesehatan & Tidur',
    keywords: ['pola makan', 'gizi seimbang', 'isi piringku', 'nutrisi', 'makanan sehat', 'batas gula', 'batas garam', 'diet sehat'],
    answer: [
      'Panduan Isi Piringku dari Kemenkes RI membagi satu piring makan utama menjadi: setengah piring berisi sayur dan buah, sepertiga lainnya makanan pokok (karbohidrat kompleks), dan sisanya lauk berprotein (ikan, telur, ayam tanpa kulit, tahu, tempe, kacang-kacangan). [1]',
      'WHO merekomendasikan pembatasan gula bebas di bawah 10% total energi harian (ideal <5% atau ±25 gram/hari untuk manfaat optimal), garam kurang dari 5 gram/hari (±1 sendok teh), lemak total <30% energi, serta konsumsi minimal 400 gram sayur dan buah per hari. [2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['kemenkes', 'who_diet'],
  },
  {
    id: 'hs_exercise',
    question: 'Berapa lama olahraga dan aktivitas fisik mingguan yang direkomendasikan WHO?',
    category: 'Kesehatan & Tidur',
    keywords: ['olahraga', 'aktivitas fisik', 'rekomendasi olahraga', 'who olahraga', 'berapa lama olahraga', 'jalan kaki', 'latihan kekuatan'],
    answer: [
      'Untuk orang dewasa usia 18–64 tahun, WHO menganjurkan minimal 150–300 menit aktivitas aerobik intensitas sedang per minggu (seperti jalan cepat, bersepeda santai, berenang) atau 75–150 menit intensitas berat. [1]',
      'Tambahkan latihan penguatan otot utama minimal 2 hari per minggu serta kurangi durasi duduk terus-menerus dengan berdiri dan bergerak ringan setiap 30–60 menit. [1][2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['who_activity', 'kemenkes'],
  },
  {
    id: 'hs_eye_strain',
    question: 'Bagaimana menjaga kesehatan mata bagi pekerja layar (aturan 20-20-20)?',
    category: 'Kesehatan & Tidur',
    keywords: ['kesehatan mata', 'mata lelah', 'aturan 20-20-20', '20-20-20', 'layar komputer', 'mata kering', 'desainer mata'],
    answer: [
      'American Academy of Ophthalmology (AAO) merekomendasikan aturan 20-20-20 untuk mengurangi kelelahan mata digital: setiap 20 menit menatap layar, alihkan pandangan ke objek sejauh minimal 20 kaki (±6 meter) selama 20 detik. [1]',
      'Jaga jarak monitor sekitar sepanjang lengan (±50–70 cm) sedikit di bawah garis pandang mata, biasakan berkedip sadar agar permukaan mata tetap lembap, dan sesuaikan kecerahan layar agar seimbang dengan cahaya ruangan. [1]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['aao_eye'],
  },
  {
    id: 'hs_ergonomics',
    question: 'Bagaimana posisi duduk ergonomis agar tidak sakit punggung dan leher?',
    category: 'Kesehatan & Tidur',
    keywords: ['ergonomi', 'posisi duduk', 'sakit punggung', 'nyeri leher', 'duduk lama', 'kursi kerja', 'postur'],
    answer: [
      'Postur kerja yang nyaman menjaga telinga, bahu, dan pinggul dalam satu garis vertikal: telapak kaki menapak rata di lantai, lutut membentuk sudut sekitar 90°, punggung bawah ditopang sandaran, siku dekat tubuh sekitar 90° saat mengetik, dan bagian atas layar sejajar tinggi mata. [1]',
      'Postur paling sempurna sekalipun tetap memicu kekakuan bila statis berjam-jam. Berdirilah, putar bahu, dan lakukan peregangan ringan selama 2–3 menit setiap 45–60 menit bekerja. [1]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['kemenkes', 'who_activity'],
  },
  {
    id: 'hs_mental_stress',
    question: 'Bagaimana cara mengelola stres, cemas berlebih, dan menjaga kesehatan mental?',
    category: 'Kesehatan & Tidur',
    keywords: ['stres', 'stress', 'cemas', 'anxiety', 'kesehatan mental', 'burnout', 'lelah mental', 'cara tenang'],
    answer: [
      'Kesehatan mental sama pentingnya dengan kesehatan fisik. Gejala stres berkepanjangan meliputi sulit tidur, mudah tersinggung, kelelahan kronis, sulit fokus, ketegangan otot, dan penurunan minat terhadap aktivitas sehari-hari. [1]',
      'Langkah dasar berbasis bukti mencakup menjaga jam tidur 7–9 jam, rutin bergerak fisik, teknik pernapasan lambat, membatasi beban informasi berlebih, serta menjaga koneksi sosial yang suportif. Apabila keluhan mengganggu aktivitas harian selama berminggu-minggu, jangan ragu berkonsultasi dengan psikolog atau psikiater. [1][2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['who_mental', 'nih_sleep'],
  },
  {
    id: 'hs_immunity',
    question: 'Bagaimana cara alami menjaga daya tahan tubuh (imunitas)?',
    category: 'Kesehatan & Tidur',
    keywords: ['daya tahan tubuh', 'imunitas', 'sistem imun', 'mudah sakit', 'vitamin daya tahan', 'antibodi', 'cara tidak gampang sakit'],
    answer: [
      'Sistem imun tidak dibangun dari satu jenis suplemen instan, melainkan kombinasi konsisten: tidur cukup 7–9 jam setiap malam (saat tidur dalam, tubuh memproduksi sitokin pelindung), makan beragam sayur/buah dan protein, aktivitas fisik rutin, pengelolaan stres, tidak merokok, serta menjaga kebersihan tangan. [1][2][3]',
      'Vaksinasi sesuai usia dan kebutuhan serta pemeriksaan kesehatan rutin juga menjadi perlindungan terukur berbasis bukti ilmiah. [1][2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['kemenkes', 'nih_sleep', 'who_diet'],
  },
  {
    id: 'hs_blood_pressure',
    question: 'Berapa tekanan darah normal dan cara menjaganya tetap sehat?',
    category: 'Kesehatan & Tidur',
    keywords: ['tekanan darah', 'tensi normal', 'darah tinggi', 'hipertensi', 'darah rendah', 'hipotensi'],
    answer: [
      'Menurut American Heart Association (AHA), tekanan darah normal berada di bawah 120/80 mmHg. Nilai 120–129/<80 mmHg masuk kategori meningkat (elevated), 130–139/80–89 mmHg hipertensi tahap 1, dan ≥140/≥90 mmHg hipertensi tahap 2. [1]',
      'Untuk menjaga tekanan darah stabil: batasi asupan natrium/garam, perbanyak sayur-buah sumber kalium, pertahankan berat badan ideal, tidur cukup, olahraga aerobik rutin, kelola stres, dan batasi rokok/alkohol. Segera periksakan ke fasilitas kesehatan bila pembacaan sangat tinggi (≥180/120 mmHg) terutama jika disertai nyeri dada, sesak, atau lemah separuh tubuh. [1][2]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['aha_bp', 'who_diet'],
  },
  {
    id: 'hs_first_aid_common',
    question: 'Apa perawatan awal demam, flu ringan, sakit kepala tegang & kapan wajib ke dokter?',
    category: 'Kesehatan & Tidur',
    keywords: ['demam', 'flu', 'batuk', 'pilek', 'sakit kepala', 'pusing', 'masuk angin', 'kapan ke dokter', 'pertolongan pertama'],
    answer: [
      'Pada demam ringan atau flu tanpa tanda bahaya, fokus utama adalah istirahat penuh, mencukupi cairan hangat/air putih, menjaga nutrisi mudah cerna, kompres hangat jika tidak nyaman, serta mengikuti dosis aman obat penurun panas bebas sesuai petunjuk kemasan atau arahan apoteker/dokter. [1]',
      'Wajib segera ke dokter atau IGD jika muncul tanda bahaya: demam tinggi >39°C atau bertahan >3 hari, sesak napas, nyeri dada, sakit kepala hebat mendadak, leher kaku, kejang, muntah terus-menerus, kebingungan, atau tanda dehidrasi berat. [1]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['kemenkes', 'who_mental'],
  },
  {
    id: 'hs_weight_bmi',
    question: 'Bagaimana cara mengetahui berat badan ideal (BMI / IMT) yang sehat?',
    category: 'Kesehatan & Tidur',
    keywords: ['berat badan ideal', 'bmi', 'imt', 'indeks massa tubuh', 'kelebihan berat badan', 'kurus', 'obesitas'],
    answer: [
      'Indeks Massa Tubuh (IMT/BMI) dihitung dengan rumus: Berat Badan (kg) ÷ [Tinggi Badan (m)]². Menurut klasifikasi WHO umum: <18,5 kurus, 18,5–24,9 normal, 25–29,9 kelebihan berat badan, dan ≥30 obesitas. Kemenkes RI menggunakan rentang normal dewasa Indonesia 18,5–25,0. [1]',
      'Anda dapat langsung mengetik contoh "bmi 65 kg 170 cm" di kolom pencarian ini untuk menghitung IMT dan kisaran berat badan sehat Anda secara otomatis. Perlu diingat, IMT tidak membedakan massa otot dan lemak sehingga atlet berotot bisa memiliki IMT tinggi meski sehat. [1]',
      MEDICAL_NOTE,
    ],
    sourceIds: ['kemenkes', 'who_diet'],
  },
];

function formatClock(totalMinutes: number): string {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function trySolveHealthOrSleep(rawQuery: string): InsightSearchResult | null {
  const q = rawQuery.trim();
  const lower = q.toLowerCase();
  if (!q) return null;

  // 1. Sleep Cycle Calculator: "tidur jam 22 bangun jam berapa" or "bangun jam 5 tidur jam berapa"
  const wakeFromSleep = lower.match(/(?:tidur\s+(?:jam|pukul)\s*)(\d{1,2})(?:[:.](\d{2}))?.*bangun/i);
  const sleepFromWake = lower.match(/(?:bangun\s+(?:jam|pukul)\s*)(\d{1,2})(?:[:.](\d{2}))?.*tidur/i);
  if (wakeFromSleep) {
    const h = Number(wakeFromSleep[1]);
    const min = wakeFromSleep[2] ? Number(wakeFromSleep[2]) : 0;
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      const start = h * 60 + min + 15; // avg 15 min sleep onset latency
      const c4 = formatClock(start + 4 * 90);
      const c5 = formatClock(start + 5 * 90);
      const c6 = formatClock(start + 6 * 90);
      return {
        id: `sleep_calc_wake_${h}_${min}`,
        question: `Jika tidur pukul ${formatClock(h * 60 + min)}, idealnya bangun jam berapa?`,
        canonicalQuestion: 'Kalkulator Siklus Tidur 90 Menit',
        answer: [
          `Dengan asumsi waktu rata-rata untuk mulai terlelap ±15 menit dan siklus tidur ±90 menit, waktu bangun terbaik Anda adalah:\n• ${c6} (6 siklus penuh ≈ 9 jam tidur)\n• ${c5} (5 siklus penuh ≈ 7,5 jam tidur — ideal untuk kebanyakan dewasa)\n• ${c4} (4 siklus penuh ≈ 6 jam tidur — minimum sesekali) [1][2]`,
          'Bangun di akhir siklus tidur membantu mengurangi rasa pusing atau berat saat alarm berbunyi dibandingkan terbangun di tengah tahap tidur dalam (N3). [2]',
          MEDICAL_NOTE,
        ].join('\n\n'),
        sources: [HEALTH_SOURCES.cdc_sleep, HEALTH_SOURCES.nih_sleep],
        category: 'Kesehatan & Tidur',
        isAdminItem: false,
        score: 1000,
      };
    }
  }
  if (sleepFromWake) {
    const h = Number(sleepFromWake[1]);
    const min = sleepFromWake[2] ? Number(sleepFromWake[2]) : 0;
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      const wake = h * 60 + min;
      const t6 = formatClock(wake - 6 * 90 - 15);
      const t5 = formatClock(wake - 5 * 90 - 15);
      const t4 = formatClock(wake - 4 * 90 - 15);
      return {
        id: `sleep_calc_bed_${h}_${min}`,
        question: `Jika harus bangun pukul ${formatClock(wake)}, idealnya tidur jam berapa?`,
        canonicalQuestion: 'Kalkulator Jam Tidur Ideal',
        answer: [
          `Untuk bangun segar pukul ${formatClock(wake)} (sudah termasuk estimasi ±15 menit untuk terlelap dan siklus 90 menit), target waktu berbaring terbaik adalah:\n• ${t6} (6 siklus penuh ≈ 9 jam tidur)\n• ${t5} (5 siklus penuh ≈ 7,5 jam tidur — rekomendasi utama dewasa)\n• ${t4} (4 siklus penuh ≈ 6 jam tidur — opsi darurat) [1][2]`,
          'Redupkan layar dan lampu kamar 45–60 menit sebelum target waktu tidur tersebut agar produksi melatonin berjalan alami. [2]',
          MEDICAL_NOTE,
        ].join('\n\n'),
        sources: [HEALTH_SOURCES.cdc_sleep, HEALTH_SOURCES.nih_sleep],
        category: 'Kesehatan & Tidur',
        isAdminItem: false,
        score: 1000,
      };
    }
  }

  // 2. BMI / IMT Calculator: "bmi 65 kg 170 cm" / "imt berat 70 tinggi 175"
  if (/\b(bmi|imt|indeks massa tubuh)\b/i.test(lower)) {
    const kgMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*kg/i);
    const cmMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*cm/i);
    const mMatch = lower.match(/(\d+[.,]\d+)\s*m\b/i);
    if (kgMatch && (cmMatch || mMatch)) {
      const weight = Number(kgMatch[1].replace(',', '.'));
      const heightM = cmMatch
        ? Number(cmMatch[1].replace(',', '.')) / 100
        : Number(mMatch![1].replace(',', '.'));
      if (weight > 15 && weight < 350 && heightM > 0.8 && heightM < 2.5) {
        const bmi = weight / (heightM * heightM);
        const cat =
          bmi < 18.5
            ? 'Berat badan kurang (Kurus)'
            : bmi < 25
            ? 'Normal / Ideal'
            : bmi < 30
            ? 'Kelebihan berat badan (Overweight)'
            : 'Obesitas';
        const minW = (18.5 * heightM * heightM).toFixed(1).replace('.', ',');
        const maxW = (24.9 * heightM * heightM).toFixed(1).replace('.', ',');
        return {
          id: `bmi_${weight}_${Math.round(heightM * 100)}`,
          question: `Hasil IMT/BMI untuk ${weight} kg dan tinggi ${Math.round(heightM * 100)} cm`,
          canonicalQuestion: 'Kalkulator Indeks Massa Tubuh (IMT/BMI)',
          answer: [
            `Nilai IMT/BMI Anda: ${bmi.toFixed(1).replace('.', ',')} kg/m² — kategori: ${cat}. [1]`,
            `Rentang berat badan ideal untuk tinggi ${Math.round(heightM * 100)} cm (IMT 18,5–24,9): sekitar ${minW} kg hingga ${maxW} kg. [1]`,
            MEDICAL_NOTE,
          ].join('\n\n'),
          sources: [HEALTH_SOURCES.kemenkes, HEALTH_SOURCES.who_diet],
          category: 'Kesehatan & Tidur',
          isAdminItem: false,
          score: 1000,
        };
      }
    }
  }

  // 3. Daily Water Intake Calculator: "kebutuhan air 65 kg"
  if (/\b(air minum|kebutuhan air|minum air|liter air|hidrasi)\b/i.test(lower)) {
    const kgMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*kg/i);
    if (kgMatch) {
      const weight = Number(kgMatch[1].replace(',', '.'));
      if (weight > 10 && weight < 250) {
        const low = ((weight * 30) / 1000).toFixed(2).replace('.', ',');
        const high = ((weight * 35) / 1000).toFixed(2).replace('.', ',');
        const glasses = Math.round(((weight * 32.5) / 250));
        return {
          id: `water_${weight}`,
          question: `Kebutuhan air minum harian untuk berat badan ${weight} kg`,
          canonicalQuestion: 'Estimasi Kebutuhan Cairan Harian',
          answer: [
            `Estimasi kebutuhan cairan harian untuk berat badan ${weight} kg berkisar ${low} – ${high} liter/hari (setara ±${glasses} gelas ukuran 250 ml), sudah termasuk cairan dari makanan berkuah dan buah. [1]`,
            'Sesuaikan lebih banyak saat cuaca panas, demam, atau berolahraga berat. Penderita penyakit ginjal/jantung wajib berkonsultasi dengan dokter mengenai batas cairan aman. [1]',
            MEDICAL_NOTE,
          ].join('\n\n'),
          sources: [HEALTH_SOURCES.kemenkes, HEALTH_SOURCES.who_diet],
          category: 'Kesehatan & Tidur',
          isAdminItem: false,
          score: 1000,
        };
      }
    }
  }

  // 4. Score curated WHO/CDC/NIH/AASM/Kemenkes topics
  let best: { topic: HealthTopic; score: number } | null = null;
  for (const topic of HEALTH_TOPICS) {
    let score = 0;
    for (const kw of topic.keywords) {
      if (lower.includes(kw)) {
        score += kw.includes(' ') ? 30 + kw.length : 18;
      }
    }
    const qWords = lower.split(/\s+/).filter((w) => w.length >= 4);
    const titleLower = topic.question.toLowerCase();
    for (const w of qWords) {
      if (titleLower.includes(w)) score += 6;
    }
    if (score >= 18 && (!best || score > best.score)) {
      best = { topic, score };
    }
  }

  if (best) {
    const t = best.topic;
    return {
      id: t.id,
      question: q.split(/\s+/).length >= 4 || q.endsWith('?') ? q.charAt(0).toUpperCase() + q.slice(1) : t.question,
      canonicalQuestion: t.question,
      answer: t.answer.join('\n\n'),
      steps: t.steps,
      sources: t.sourceIds.map((sid) => HEALTH_SOURCES[sid]).filter(Boolean),
      category: t.category,
      isAdminItem: false,
      score: 950,
      wikimediaQuery: null,
    };
  }

  return null;
}

export function isHealthOrSleepQuery(rawQuery: string): boolean {
  const lower = rawQuery.trim().toLowerCase();
  if (!lower) return false;
  return /\b(kesehatan|sehat|medis|dokter|penyakit|gejala|obat|vitamin|imunitas|imun|tidur|insomnia|begadang|ngantuk|kantuk|melatonin|sirkadian|sleep|nap|power nap|sleep apnea|mendengkur|ngorok|utang tidur|sleep debt|bmi|imt|indeks massa tubuh|berat badan ideal|dehidrasi|kebutuhan air|minum air|kalori|gizi|isi piringku|olahraga|aktivitas fisik|tekanan darah|hipertensi|tensi|demam|flu|batuk|pilek|sakit kepala|pusing|mata lelah|20-20-20|ergonomi|sakit punggung|nyeri leher|stres|stress|cemas|anxiety|burnout|mental)\b/i.test(
    lower
  );
}

export function getHealthSleepSuggestions(rawQuery: string, limit = 5): string[] {
  const lower = rawQuery.trim().toLowerCase();
  if (!lower) return [];
  const scored = HEALTH_TOPICS.map((t) => {
    let score = 0;
    for (const kw of t.keywords) {
      if (kw.includes(lower) || lower.includes(kw)) score += 20;
    }
    if (t.question.toLowerCase().includes(lower)) score += 25;
    for (const tok of lower.split(/\s+/).filter((w) => w.length >= 3)) {
      if (t.question.toLowerCase().includes(tok)) score += 6;
      if (t.keywords.some((kw) => kw.includes(tok))) score += 5;
    }
    return { q: t.question, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.q);

  return scored;
}
