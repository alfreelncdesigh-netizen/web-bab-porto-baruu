import { GoogleGenAI, Type } from '@google/genai';

export type AssistantContextSection = 'portfolio' | 'cv' | 'experience' | 'general';

export type SensitiveCategory =
  | 'NIK'
  | 'KK'
  | 'KTP'
  | 'SIM'
  | 'NPWP'
  | 'TELEPON'
  | 'EMAIL'
  | 'ALAMAT'
  | 'REKENING'
  | 'QR_PRIBADI'
  | 'IDENTITAS_LAIN';

export interface SensitiveRegion {
  id: string;
  label: string;
  category: SensitiveCategory;
  /** Normalized bounding box [ymin, xmin, ymax, xmax] in 0..1000 scale */
  box_2d: [number, number, number, number];
  maskedSnippet?: string;
  confidence: 'high' | 'medium';
}

export interface TypoIssue {
  original: string;
  correction: string;
  reason: string;
  severity: 'high' | 'medium';
  locationHint?: string;
}

export interface DesignImageAnalysisResult {
  context: AssistantContextSection;
  detectedTitle: string;
  alternativeTitles: string[];
  suggestedCategory: string;
  extractedTextSummary: string;
  hasTypos: boolean;
  typos: TypoIssue[];
  hasSensitiveData: boolean;
  sensitiveRegions: SensitiveRegion[];
  summary: string;
}

export interface AdminChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AdminChatDraftContext {
  title?: string;
  category?: string;
  role?: string;
  description?: string;
  header?: string;
  subtheme?: string;
}

export interface AdminChatResponsePayload {
  reply: string;
  suggestedTitle?: string;
  suggestedDescription?: string;
}

export class AiServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'AI_SERVICE_ERROR') {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const GEMINI_MODEL = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new AiServiceError(
      'GEMINI_API_KEY belum dikonfigurasi pada environment server. Tambahkan GEMINI_API_KEY agar chatbot AI dapat menganalisis gambar, mengecek typo, mem-blur data sensitif, dan mendeteksi judul otomatis.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function stripDataUrlPrefix(base64OrDataUrl: string, fallbackMime = 'image/webp'): {
  data: string;
  mimeType: string;
} {
  const trimmed = (base64OrDataUrl || '').trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return {
      mimeType: match[1].trim() || fallbackMime,
      data: match[2].trim(),
    };
  }
  return {
    mimeType: fallbackMime,
    data: trimmed,
  };
}

function clampBox2d(raw: unknown): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length < 4) return null;
  const nums = raw.slice(0, 4).map((v) => Number(v));
  if (nums.some((n) => !Number.isFinite(n))) return null;

  let [ymin, xmin, ymax, xmax] = nums;
  ymin = Math.max(0, Math.min(1000, Math.round(ymin)));
  xmin = Math.max(0, Math.min(1000, Math.round(xmin)));
  ymax = Math.max(0, Math.min(1000, Math.round(ymax)));
  xmax = Math.max(0, Math.min(1000, Math.round(xmax)));

  if (ymax <= ymin || xmax <= xmin) return null;
  // Tolak kotak kosong atau hampir seluruh gambar (>92% area) agar tidak memblur seluruh karya
  const width = xmax - xmin;
  const height = ymax - ymin;
  if (width < 4 || height < 4) return null;
  if (width * height > 920000) return null;

  return [ymin, xmin, ymax, xmax];
}

function normalizeSensitiveCategory(raw: unknown): SensitiveCategory {
  const val = String(raw || '').toUpperCase().trim();
  const allowed: SensitiveCategory[] = [
    'NIK',
    'KK',
    'KTP',
    'SIM',
    'NPWP',
    'TELEPON',
    'EMAIL',
    'ALAMAT',
    'REKENING',
    'QR_PRIBADI',
    'IDENTITAS_LAIN',
  ];
  return (allowed.find((c) => c === val) as SensitiveCategory) || 'IDENTITAS_LAIN';
}

export interface WorkMetadataRecommendationResult {
  target: 'title' | 'description' | 'both';
  scope: 'single' | 'carousel';
  bestTitle?: string;
  titleReason?: string;
  recommendedDescription?: string;
}

export async function analyzeDesignImage(params: {
  imageBase64: string;
  mimeType?: string;
  context?: AssistantContextSection;
  currentTitle?: string;
  fileName?: string;
  includeTitleSuggestion?: boolean;
}): Promise<DesignImageAnalysisResult> {
  const { data, mimeType } = stripDataUrlPrefix(params.imageBase64, params.mimeType || 'image/webp');
  if (!data || data.length < 32) {
    throw new AiServiceError('Data gambar tidak valid atau kosong.', 400, 'INVALID_IMAGE');
  }

  const context: AssistantContextSection =
    params.context === 'cv' || params.context === 'experience' || params.context === 'portfolio'
      ? params.context
      : 'portfolio';

  const includeTitle = Boolean(params.includeTitleSuggestion);

  const contextDescMap: Record<AssistantContextSection, string> = {
    portfolio: 'Menu Karya / Portofolio Desain Grafis & UI/UX',
    cv: 'Menu CV / Curriculum Vitae & Dokumen Profil',
    experience: 'Menu Pengalaman Kerja / Sertifikat / Dokumentasi Proyek',
    general: 'Workspace Admin Portofolio',
  };

  const ai = createGeminiClient();

  const systemInstruction = `Kamu adalah Asisten AI Senior Editor & Privasi Dokumen untuk website portofolio desainer grafis Albianfreelnc.
Tugasmu saat memindai gambar terpilih pada "${contextDescMap[context]}":

1. PEMERIKSAAN TYPO & TEKS (Bahasa Indonesia & Bahasa Inggris):
   - Baca seluruh teks yang terlihat pada gambar (judul, subjudul, body text, badge, tombol, keterangan sertifikat, teks CV, dll).
   - Temukan kesalahan ejaan / salah ketik (typo), huruf tertukar, spasi salah, atau penulisan kata baku yang keliru (baik dalam Bahasa Indonesia sesuai KBBI maupun Bahasa Inggris).
   - Jangan membuat-buat kesalahan jika teks sudah benar atau merupakan nama brand yang disengaja.
   - Berikan daftar typo yang ditemukan beserta perbaikan tepatnya dan alasan singkat dalam Bahasa Indonesia.

2. DETEKSI DATA SENSITIF UNTUK AUTO-BLUR (KOORDINAT KOTAK PEMBATAS):
   - Deteksi secara teliti seluruh data pribadi/sensitif yang tampil di gambar agar sistem dapat langsung mem-blur-nya sebelum gambar disimpan:
     * NIK (16 digit atau berlabel NIK / No. KTP)
     * Nomor KK / Kartu Keluarga (16 digit atau berlabel No. KK)
     * Nomor KTP / SIM / Paspor / NPWP / BPJS / NIP / NIM pribadi yang tertera pada dokumen/sertifikat/kartu identitas
     * Nomor rekening bank, nomor kartu ATM/kredit, CVV
     * Nomor HP / WhatsApp pribadi, alamat email pribadi, alamat rumah lengkap pribadi (terutama pada CV, KTP, KK, sertifikat, atau dokumen pribadi)
     * Tempat & tanggal lahir pribadi pada dokumen identitas, tanda tangan pribadi, atau QR/barcode identitas pribadi
   - Untuk setiap item sensitif yang ditemukan, kembalikan \`box_2d\` sebagai array 4 angka integer \`[ymin, xmin, ymax, xmax]\` dalam skala ternormalisasi \`0\` sampai \`1000\` (0 = kiri/atas, 1000 = kanan/bawah) yang membungkus teks/angka sensitif tersebut secara tepat (jangan terlalu besar menutupi seluruh halaman, bungkus tepat bagian angka/teks sensitifnya).
   - Pada \`maskedSnippet\`, samarkan sebagian karakter (contoh: "3275••••••••0004") agar tetap aman.

${
  includeTitle
    ? `3. EKSTRAKSI JUDUL KARYA:
   - Identifikasi judul utama karya/proyek/sertifikat/poster yang tertulis secara jelas di dalam gambar dan kembalikan di \`detectedTitle\`.`
    : `3. JANGAN MENYARANKAN JUDUL:
   - Pada mode pemindaian gambar ini, JANGAN membuat rekomendasi judul. Kembalikan \`detectedTitle\` sebagai string kosong "" dan \`alternativeTitles\` sebagai array kosong [].`
}

4. RINGKASAN BAHASA INDONESIA:
   - Tulis \`summary\` singkat, ramah, dan informatif (2-3 kalimat) dalam Bahasa Indonesia khusus mengenai hasil pemeriksaan typo dan apakah ditemukan data sensitif yang otomatis di-blur pada gambar ini.`;

  const userPromptParts: any[] = [
    {
      inlineData: {
        data,
        mimeType,
      },
    },
    {
      text: [
        `Pindai gambar tunggal terpilih ini untuk konteks: ${contextDescMap[context]}.`,
        params.fileName ? `Nama file: ${params.fileName}.` : '',
        'Fokus pada pemeriksaan typo, ringkasan teks terbaca, dan deteksi koordinat data sensitif.',
        'Kembalikan hasil terstruktur sesuai schema JSON.',
      ]
        .filter(Boolean)
        .join(' '),
    },
  ];

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: userPromptParts,
      config: {
        systemInstruction,
        temperature: 0.15,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedTitle: {
              type: Type.STRING,
              description: 'Judul utama jika diminta, selain itu string kosong "".',
            },
            alternativeTitles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Array kosong kecuali diminta.',
            },
            suggestedCategory: {
              type: Type.STRING,
              description: 'Kategori karya yang relevan.',
            },
            extractedTextSummary: {
              type: Type.STRING,
              description: 'Ringkasan teks penting yang terbaca di gambar.',
            },
            hasTypos: {
              type: Type.BOOLEAN,
              description: 'True jika ditemukan kesalahan ketik / typo pada teks gambar.',
            },
            typos: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  original: { type: Type.STRING },
                  correction: { type: Type.STRING },
                  reason: { type: Type.STRING },
                  severity: { type: Type.STRING, description: 'high atau medium' },
                  locationHint: { type: Type.STRING },
                },
                required: ['original', 'correction', 'reason', 'severity'],
              },
            },
            hasSensitiveData: {
              type: Type.BOOLEAN,
              description: 'True jika ditemukan NIK, Nomor KK, KTP, atau data sensitif lain pada gambar.',
            },
            sensitiveRegions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    description: 'Salah satu dari: NIK, KK, KTP, SIM, NPWP, TELEPON, EMAIL, ALAMAT, REKENING, QR_PRIBADI, IDENTITAS_LAIN',
                  },
                  box_2d: {
                    type: Type.ARRAY,
                    items: { type: Type.NUMBER },
                    description: 'Koordinat [ymin, xmin, ymax, xmax] dalam skala 0..1000',
                  },
                  maskedSnippet: { type: Type.STRING },
                  confidence: { type: Type.STRING, description: 'high atau medium' },
                },
                required: ['label', 'category', 'box_2d', 'confidence'],
              },
            },
            summary: {
              type: Type.STRING,
              description: 'Ringkasan singkat temuan dalam Bahasa Indonesia.',
            },
          },
          required: [
            'detectedTitle',
            'alternativeTitles',
            'suggestedCategory',
            'extractedTextSummary',
            'hasTypos',
            'typos',
            'hasSensitiveData',
            'sensitiveRegions',
            'summary',
          ],
        },
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      throw new AiServiceError('Model AI tidak mengembalikan hasil analisis.', 502, 'EMPTY_AI_RESPONSE');
    }

    const parsed = JSON.parse(rawText);

    const normalizedRegions: SensitiveRegion[] = [];
    if (Array.isArray(parsed.sensitiveRegions)) {
      parsed.sensitiveRegions.forEach((item: any, idx: number) => {
        const box = clampBox2d(item?.box_2d);
        if (!box) return;
        normalizedRegions.push({
          id: `sr_${Date.now()}_${idx}`,
          label: String(item?.label || 'Data Sensitif').trim(),
          category: normalizeSensitiveCategory(item?.category),
          box_2d: box,
          maskedSnippet: item?.maskedSnippet ? String(item.maskedSnippet).trim() : undefined,
          confidence: item?.confidence === 'medium' ? 'medium' : 'high',
        });
      });
    }

    const normalizedTypos: TypoIssue[] = Array.isArray(parsed.typos)
      ? parsed.typos
          .filter((t: any) => t && (t.original || t.correction))
          .map((t: any) => ({
            original: String(t.original || '').trim(),
            correction: String(t.correction || '').trim(),
            reason: String(t.reason || 'Perlu perbaikan ejaan.').trim(),
            severity: t.severity === 'medium' ? 'medium' : 'high',
            locationHint: t.locationHint ? String(t.locationHint).trim() : undefined,
          }))
      : [];

    const detectedTitle = includeTitle ? String(parsed.detectedTitle || '').trim() : '';
    const alternativeTitles =
      includeTitle && Array.isArray(parsed.alternativeTitles)
        ? parsed.alternativeTitles.map((t: any) => String(t || '').trim()).filter(Boolean).slice(0, 4)
        : [];

    return {
      context,
      detectedTitle,
      alternativeTitles,
      suggestedCategory: String(parsed.suggestedCategory || '').trim(),
      extractedTextSummary: String(parsed.extractedTextSummary || '').trim(),
      hasTypos: normalizedTypos.length > 0,
      typos: normalizedTypos,
      hasSensitiveData: normalizedRegions.length > 0,
      sensitiveRegions: normalizedRegions,
      summary: String(parsed.summary || '').trim(),
    };
  } catch (err: any) {
    if (err instanceof AiServiceError) throw err;
    const msg = err?.message || 'Gagal menganalisis gambar menggunakan Gemini AI.';
    const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 502;
    throw new AiServiceError(msg, status, 'GEMINI_ANALYZE_FAILED');
  }
}

export async function recommendWorkMetadata(params: {
  target: 'title' | 'description' | 'both';
  scope: 'single' | 'carousel';
  images: Array<{ imageBase64: string; mimeType?: string }>;
  currentTitle?: string;
  category?: string;
  role?: string;
  currentDescription?: string;
}): Promise<WorkMetadataRecommendationResult> {
  const target: 'title' | 'description' | 'both' =
    params.target === 'title' || params.target === 'description' ? params.target : 'both';
  const scope: 'single' | 'carousel' = params.scope === 'carousel' ? 'carousel' : 'single';

  const validImageParts = (Array.isArray(params.images) ? params.images : [])
    .slice(0, 8)
    .map((img) => stripDataUrlPrefix(img?.imageBase64 || '', img?.mimeType || 'image/webp'))
    .filter((p) => p.data && p.data.length >= 32)
    .map((p) => ({
      inlineData: {
        data: p.data,
        mimeType: p.mimeType,
      },
    }));

  if (
    validImageParts.length === 0 &&
    !String(params.currentTitle || '').trim() &&
    !String(params.currentDescription || '').trim()
  ) {
    throw new AiServiceError(
      'Tambahkan minimal 1 gambar karya atau isi informasi awal agar AI dapat memberikan rekomendasi.',
      400,
      'NO_CONTEXT_FOR_RECOMMENDATION'
    );
  }

  const ai = createGeminiClient();

  const scopeLabel =
    validImageParts.length > 1 && scope === 'carousel'
      ? `keseluruhan ${validImageParts.length} gambar dalam carousel karya ini`
      : validImageParts.length === 1
      ? 'satu gambar karya terpilih ini'
      : 'konteks karya yang ada';

  const systemInstruction = `Kamu adalah Direktur Kreatif & Kurator Portofolio untuk studio desain Albianfreelnc.
Tugasmu menganalisis ${scopeLabel} dan menghasilkan rekomendasi metadata karya yang akurat, tajam, dan siap pakai:

${
  target === 'title' || target === 'both'
    ? `- REKOMENDASI JUDUL (\`bestTitle\` & \`titleReason\`):
  * Evaluasi seluruh visual, tipografi, nama brand/produk, tema, serta pesan utama dari ${scopeLabel}.
  * Tetapkan HANYA 1 (SATU) judul paling cocok, ringkas (2–6 kata), elegan, dan profesional di \`bestTitle\`. Jangan berikan daftar pilihan di dalam teks judul.
  * Berikan alasan singkat (1 kalimat Bahasa Indonesia) di \`titleReason\` tentang mengapa judul tersebut paling tepat mewakili karya${validImageParts.length > 1 && scope === 'carousel' ? ' di seluruh slide carousel' : ''}.`
    : ''
}
${
  target === 'description' || target === 'both'
    ? `- REKOMENDASI DESKRIPSI (\`recommendedDescription\`):
  * Susun 1 paragraf deskripsi portofolio yang menarik, informatif, dan profesional dalam Bahasa Indonesia (2–4 kalimat, ~35–75 kata).
  * Jelaskan konsep visual, tujuan komunikasi/desain, elemen utama yang terlihat pada ${scopeLabel}, serta kesan estetika secara natural tanpa bullet point atau klaim berlebihan.
  * Pastikan ejaan baku (sesuai PUEBI/KBBI) dan bebas typo.`
    : ''
}`;

  const promptLines = [
    `Permintaan: buat rekomendasi ${target === 'title' ? '1 judul paling cocok' : target === 'description' ? 'deskripsi karya' : 'judul dan deskripsi karya'} berdasarkan ${scopeLabel}.`,
    params.currentTitle ? `Judul saat ini: "${params.currentTitle}".` : '',
    params.category ? `Kategori karya: "${params.category}".` : '',
    params.role ? `Peran desainer: "${params.role}".` : '',
    params.currentDescription ? `Catatan/deskripsi awal: "${params.currentDescription.slice(0, 500)}".` : '',
  ]
    .filter(Boolean)
    .join(' ');

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [...validImageParts, { text: promptLines }],
      config: {
        systemInstruction,
        temperature: 0.35,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bestTitle: {
              type: Type.STRING,
              description: 'Satu judul karya paling cocok (2-6 kata). Kosongkan jika target hanya description.',
            },
            titleReason: {
              type: Type.STRING,
              description: 'Satu kalimat alasan mengapa judul ini paling cocok.',
            },
            recommendedDescription: {
              type: Type.STRING,
              description: 'Deskripsi karya profesional 2-4 kalimat Bahasa Indonesia. Kosongkan jika target hanya title.',
            },
          },
          required: ['bestTitle', 'titleReason', 'recommendedDescription'],
        },
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      throw new AiServiceError('AI tidak mengembalikan rekomendasi karya.', 502, 'EMPTY_AI_RESPONSE');
    }

    const parsed = JSON.parse(rawText);
    return {
      target,
      scope,
      bestTitle:
        target === 'title' || target === 'both'
          ? String(parsed.bestTitle || '').trim() || undefined
          : undefined,
      titleReason:
        target === 'title' || target === 'both'
          ? String(parsed.titleReason || '').trim() || undefined
          : undefined,
      recommendedDescription:
        target === 'description' || target === 'both'
          ? String(parsed.recommendedDescription || '').trim() || undefined
          : undefined,
    };
  } catch (err: any) {
    if (err instanceof AiServiceError) throw err;
    const msg = err?.message || 'Gagal menghasilkan rekomendasi karya dengan Gemini AI.';
    const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 502;
    throw new AiServiceError(msg, status, 'GEMINI_RECOMMEND_FAILED');
  }
}

export async function chatWithAdminAssistant(params: {
  messages: AdminChatTurn[];
  activeSection?: AssistantContextSection;
  draftContext?: AdminChatDraftContext;
  lastAnalysis?: DesignImageAnalysisResult | null;
  imageBase64?: string;
  mimeType?: string;
}): Promise<AdminChatResponsePayload> {
  const ai = createGeminiClient();
  const section = params.activeSection || 'portfolio';
  const messages = Array.isArray(params.messages) ? params.messages.slice(-12) : [];

  if (messages.length === 0 && !params.imageBase64) {
    throw new AiServiceError('Pesan chat tidak boleh kosong.', 400, 'EMPTY_CHAT_MESSAGE');
  }

  const contextLines: string[] = [
    `Menu Admin aktif: ${section.toUpperCase()}`,
  ];
  if (params.draftContext) {
    const d = params.draftContext;
    if (d.title) contextLines.push(`Judul saat ini: "${d.title}"`);
    if (d.header) contextLines.push(`Header Pengalaman saat ini: "${d.header}"`);
    if (d.category) contextLines.push(`Kategori: "${d.category}"`);
    if (d.role) contextLines.push(`Peran: "${d.role}"`);
    if (d.subtheme) contextLines.push(`Subtema: "${d.subtheme}"`);
    if (d.description) contextLines.push(`Deskripsi saat ini: "${d.description.slice(0, 600)}"`);
  }
  if (params.lastAnalysis) {
    const la = params.lastAnalysis;
    contextLines.push(
      `Hasil scan gambar terakhir: detectedTitle="${la.detectedTitle || '-'}", typos=${la.typos.length}, sensitiveRegions=${la.sensitiveRegions.length}`
    );
    if (la.extractedTextSummary) {
      contextLines.push(`Teks terbaca pada gambar terakhir: "${la.extractedTextSummary.slice(0, 700)}"`);
    }
    if (la.typos.length > 0) {
      contextLines.push(
        `Daftar typo terdeteksi: ${la.typos.map((t) => `"${t.original}" -> "${t.correction}" (${t.reason})`).join('; ')}`
      );
    }
    if (la.sensitiveRegions.length > 0) {
      contextLines.push(
        `Data sensitif yang sudah di-blur otomatis: ${la.sensitiveRegions.map((s) => `${s.label} [${s.category}]`).join(', ')}`
      );
    }
  }

  const systemInstruction = `Kamu adalah Asisten AI Kreatif & Pemeriksa Konten untuk Administrator website portofolio Albianfreelnc.
Tugasmu membantu admin saat mengelola menu Karya, CV, dan Pengalaman:
- Mengoreksi typo / kesalahan penulisan pada gambar karya, deskripsi proyek, CV, maupun pengalaman.
- Menjelaskan data sensitif (seperti NIK, Nomor KK, KTP, NPWP, nomor telepon, email, alamat, rekening) yang terdeteksi dan di-blur otomatis.
- Membantu merumuskan atau menyarankan judul karya otomatis berdasarkan teks pada gambar atau konteks proyek.
- Menjawab pertanyaan admin secara ringkas, jelas, praktis, dan profesional dalam Bahasa Indonesia.

Jika kamu menyarankan perubahan judul spesifik yang siap diterapkan ke form, isi field \`suggestedTitle\`.
Jika kamu menulis ulang atau mengoreksi deskripsi/paragraf yang siap diterapkan ke form, isi field \`suggestedDescription\`.
Jika tidak ada perubahan judul/deskripsi spesifik yang perlu diterapkan tombolnya, biarkan kosong \`""\`.

Konteks aktif saat ini:
${contextLines.join('\n')}`;

  const contents: any[] = messages.map((m, idx) => {
    const isLastUser = idx === messages.length - 1 && m.role === 'user';
    const parts: any[] = [{ text: m.content }];
    if (isLastUser && params.imageBase64) {
      const { data, mimeType } = stripDataUrlPrefix(params.imageBase64, params.mimeType || 'image/webp');
      if (data) {
        parts.unshift({ inlineData: { data, mimeType } });
      }
    }
    return {
      role: m.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });

  if (contents.length === 0 && params.imageBase64) {
    const { data, mimeType } = stripDataUrlPrefix(params.imageBase64, params.mimeType || 'image/webp');
    contents.push({
      role: 'user',
      parts: [
        { inlineData: { data, mimeType } },
        { text: 'Tolong periksa gambar ini (typo, data sensitif, dan saran judul).' },
      ],
    });
  }

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        temperature: 0.4,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Jawaban chatbot dalam Bahasa Indonesia yang jelas dan rapi.',
            },
            suggestedTitle: {
              type: Type.STRING,
              description: 'Opsional: judul karya/header yang siap diterapkan jika admin meminta saran judul.',
            },
            suggestedDescription: {
              type: Type.STRING,
              description: 'Opsional: deskripsi yang sudah dikoreksi/dirapikan jika admin meminta perbaikan teks.',
            },
          },
          required: ['reply'],
        },
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      throw new AiServiceError('Chatbot tidak menerima respons dari Gemini AI.', 502, 'EMPTY_CHAT_RESPONSE');
    }

    const parsed = JSON.parse(rawText);
    return {
      reply: String(parsed.reply || '').trim() || 'Maaf, tidak ada respons yang dapat ditampilkan.',
      suggestedTitle: parsed.suggestedTitle ? String(parsed.suggestedTitle).trim() : undefined,
      suggestedDescription: parsed.suggestedDescription ? String(parsed.suggestedDescription).trim() : undefined,
    };
  } catch (err: any) {
    if (err instanceof AiServiceError) throw err;
    const msg = err?.message || 'Gagal berkomunikasi dengan Chatbot Gemini AI.';
    const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 502;
    throw new AiServiceError(msg, status, 'GEMINI_CHAT_FAILED');
  }
}

function isDisallowedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '[::1]'
  ) {
    return true;
  }
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

export async function fetchImageAsBase64ForAdmin(imageUrl: string): Promise<{
  dataUrl: string;
  mimeType: string;
  fileName: string;
}> {
  const trimmed = String(imageUrl || '').trim();
  if (!trimmed) {
    throw new AiServiceError('URL gambar wajib diisi.', 400, 'INVALID_IMAGE_URL');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AiServiceError('Format URL gambar tidak valid.', 400, 'INVALID_IMAGE_URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AiServiceError('Protokol URL gambar harus HTTP atau HTTPS.', 400, 'INVALID_IMAGE_URL');
  }

  if (isDisallowedHost(parsed.hostname)) {
    throw new AiServiceError('Host gambar tidak diizinkan.', 403, 'DISALLOWED_IMAGE_HOST');
  }

  try {
    const res = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(12000),
      headers: {
        Accept: 'image/*,*/*;q=0.8',
      },
    });
    if (!res.ok) {
      throw new AiServiceError(
        `Gagal mengambil gambar dari server asal (HTTP ${res.status}).`,
        502,
        'FETCH_IMAGE_FAILED'
      );
    }

    const contentType = (res.headers.get('content-type') || 'image/webp').split(';')[0].trim().toLowerCase();
    if (!contentType.startsWith('image/')) {
      throw new AiServiceError(
        `Tipe konten bukan gambar yang valid (${contentType}).`,
        400,
        'NOT_AN_IMAGE'
      );
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 10 * 1024 * 1024) {
      throw new AiServiceError('Ukuran gambar kosong atau melebihi batas 10 MB.', 400, 'IMAGE_SIZE_INVALID');
    }

    const baseName = parsed.pathname.split('/').pop()?.split('?')[0] || `artwork_${Date.now()}.webp`;
    const dataUrl = `data:${contentType};base64,${buf.toString('base64')}`;

    return {
      dataUrl,
      mimeType: contentType,
      fileName: baseName,
    };
  } catch (err: any) {
    if (err instanceof AiServiceError) throw err;
    throw new AiServiceError(
      err?.message || 'Gagal mengunduh gambar dari URL.',
      502,
      'FETCH_IMAGE_FAILED'
    );
  }
}
