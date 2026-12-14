import {
  blurSensitiveRegionsOnFile,
  loadFileFromExistingImageUrl,
  prepareImageForAiAnalysis,
} from './sensitiveBlur';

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

export interface WorkMetadataRecommendationResult {
  target: 'title' | 'description' | 'both';
  scope: 'single' | 'carousel';
  bestTitle?: string;
  titleReason?: string;
  recommendedDescription?: string;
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

export interface AdminAiScanReport {
  id: string;
  timestamp: number;
  section: AssistantContextSection;
  projectId?: string;
  sourceImageUrl?: string;
  fileName: string;
  uploadedUrl?: string;
  previewDataUrl: string;
  originalFile?: File;
  blurredFile?: File;
  blurredCount: number;
  activeRegionIds: string[];
  analysis: DesignImageAnalysisResult;
  autoAppliedTitle?: string;
}

export interface AdminAiApplySuggestionDetail {
  section: AssistantContextSection;
  field: 'title' | 'description' | 'header';
  value: string;
  projectId?: string;
}

export interface AdminAiReplaceImageDetail {
  section: AssistantContextSection;
  reportId: string;
  projectId?: string;
  oldUrl: string;
  newFile: File;
  activeRegionIds: string[];
  previewDataUrl: string;
}

export interface ExistingWorkSummary {
  id: string;
  title: string;
  category: string;
  image: string;
  images: string[];
  updatedAt?: number;
  draft?: boolean;
}

const ADMIN_TOKEN = 'alfreelnc_admin_auth_verified';

let latestScanReport: AdminAiScanReport | null = null;
let latestExistingWorks: ExistingWorkSummary[] = [];
let latestContextState: {
  section: AssistantContextSection;
  draft: AdminChatDraftContext & { projectId?: string; image?: string; images?: string[] };
} = {
  section: 'portfolio',
  draft: {},
};

export function getLatestAdminAiReport(): AdminAiScanReport | null {
  return latestScanReport;
}

export function getAdminExistingWorks(): ExistingWorkSummary[] {
  return latestExistingWorks;
}

export function publishAdminExistingWorks(works: ExistingWorkSummary[]): void {
  latestExistingWorks = Array.isArray(works) ? works : [];
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('admin_ai_works_updated', { detail: latestExistingWorks }));
  }
}

export function getLatestAdminAiContext(): {
  section: AssistantContextSection;
  draft: AdminChatDraftContext & { projectId?: string; image?: string; images?: string[] };
} {
  return latestContextState;
}

export function publishAdminAiReport(report: AdminAiScanReport): void {
  latestScanReport = report;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('admin_ai_scan_report', { detail: report }));
  }
}

export function publishAdminAiError(
  section: AssistantContextSection,
  message: string,
  fileName?: string
): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('admin_ai_scan_error', {
        detail: { section, message, fileName, timestamp: Date.now() },
      })
    );
  }
}

export function publishAdminAiContext(
  section: AssistantContextSection,
  draft: AdminChatDraftContext & { projectId?: string; image?: string; images?: string[] }
): void {
  latestContextState = { section, draft };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('admin_ai_context_updated', { detail: { section, draft } })
    );
  }
}

export function requestApplyAdminSuggestion(detail: AdminAiApplySuggestionDetail): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('admin_ai_apply_suggestion', { detail }));
  }
}

export function requestReplaceBlurredImage(detail: AdminAiReplaceImageDetail): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('admin_ai_replace_image', { detail }));
  }
}

export function requestAddChatFileToPortfolio(file: File, detectedTitle?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('admin_ai_add_file_to_portfolio', {
        detail: { file, detectedTitle: detectedTitle || '' },
      })
    );
  }
}

export async function analyzeAdminImage(params: {
  file: File;
  context: AssistantContextSection;
  currentTitle?: string;
  includeTitleSuggestion?: boolean;
}): Promise<{
  analysis: DesignImageAnalysisResult;
  previewDataUrl: string;
}> {
  const prepared = await prepareImageForAiAnalysis(params.file, 1280);

  const response = await fetch('/api/ai-assistant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': ADMIN_TOKEN,
    },
    body: JSON.stringify({
      action: 'analyze',
      imageBase64: prepared.dataUrl,
      mimeType: prepared.mimeType,
      context: params.context,
      currentTitle: params.currentTitle || '',
      fileName: params.file.name || '',
      includeTitleSuggestion: Boolean(params.includeTitleSuggestion),
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok || !payload?.result) {
    throw new Error(
      payload?.error || `Analisis AI gagal (HTTP ${response.status}).`
    );
  }

  return {
    analysis: payload.result as DesignImageAnalysisResult,
    previewDataUrl: prepared.dataUrl,
  };
}

export async function recommendWorkMetadata(params: {
  target: 'title' | 'description' | 'both';
  scope: 'single' | 'carousel';
  imageUrls?: string[];
  files?: File[];
  currentTitle?: string;
  category?: string;
  role?: string;
  currentDescription?: string;
  onStage?: (status: string) => void;
}): Promise<WorkMetadataRecommendationResult> {
  const urls = (Array.isArray(params.imageUrls) ? params.imageUrls : [])
    .map((u) => String(u || '').trim())
    .filter((u) => u.length > 0 && !u.startsWith('blob:'))
    .slice(0, 6);

  const directFiles = Array.isArray(params.files) ? params.files.slice(0, 6) : [];
  const totalCount = urls.length + directFiles.length;
  const maxDim = totalCount > 2 ? 720 : 960;

  const preparedImages: Array<{ imageBase64: string; mimeType: string }> = [];

  for (let i = 0; i < urls.length; i++) {
    params.onStage?.(
      urls.length > 1
        ? `Menyiapkan gambar ${i + 1}/${urls.length} untuk analisis AI...`
        : 'Menyiapkan gambar karya untuk analisis AI...'
    );
    try {
      const file = await loadFileFromExistingImageUrl(urls[i]);
      const prep = await prepareImageForAiAnalysis(file, maxDim);
      preparedImages.push({ imageBase64: prep.dataUrl, mimeType: prep.mimeType });
    } catch {
      // Lewati gambar yang gagal diambil jika masih ada gambar lain
    }
  }

  for (let i = 0; i < directFiles.length; i++) {
    try {
      const prep = await prepareImageForAiAnalysis(directFiles[i], maxDim);
      preparedImages.push({ imageBase64: prep.dataUrl, mimeType: prep.mimeType });
    } catch {
      // Lewati file gagal baca
    }
  }

  params.onStage?.(
    params.target === 'title'
      ? 'AI merumuskan 1 judul paling cocok...'
      : params.target === 'description'
      ? 'AI menyusun rekomendasi deskripsi karya...'
      : 'AI menyusun rekomendasi judul & deskripsi...'
  );

  const response = await fetch('/api/ai-assistant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': ADMIN_TOKEN,
    },
    body: JSON.stringify({
      action: 'recommend-meta',
      target: params.target,
      scope: params.scope,
      images: preparedImages,
      currentTitle: params.currentTitle || '',
      category: params.category || '',
      role: params.role || '',
      currentDescription: params.currentDescription || '',
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok || !payload?.result) {
    throw new Error(payload?.error || `Rekomendasi AI gagal (HTTP ${response.status}).`);
  }

  return payload.result as WorkMetadataRecommendationResult;
}

/**
 * Pipeline terpadu untuk memindai gambar, mem-blur data sensitif (NIK, KK, dll) secara otomatis
 * sebelum diunggah ke Vercel Blob, serta mengembalikan hasil analisis typo & judul otomatis.
 */
export async function processAndAutoBlurImageBeforeUpload(params: {
  file: File;
  context: AssistantContextSection;
  currentTitle?: string;
  onStage?: (status: string) => void;
}): Promise<{
  fileToUpload: File;
  originalFile: File;
  analysis: DesignImageAnalysisResult | null;
  analysisError: string | null;
  previewDataUrl: string;
  blurredCount: number;
}> {
  const { file, context, currentTitle, onStage } = params;

  onStage?.(`AI memeriksa typo, judul & data sensitif pada "${file.name}"...`);

  try {
    const { analysis, previewDataUrl } = await analyzeAdminImage({
      file,
      context,
      currentTitle,
    });

    if (analysis.sensitiveRegions.length > 0) {
      onStage?.(
        `Mem-blur otomatis ${analysis.sensitiveRegions.length} data sensitif (${analysis.sensitiveRegions
          .map((r) => r.category)
          .slice(0, 3)
          .join(', ')})...`
      );
      const blurred = await blurSensitiveRegionsOnFile(file, analysis.sensitiveRegions);
      return {
        fileToUpload: blurred.file,
        originalFile: file,
        analysis,
        analysisError: null,
        previewDataUrl: blurred.previewDataUrl || previewDataUrl,
        blurredCount: blurred.appliedCount,
      };
    }

    return {
      fileToUpload: file,
      originalFile: file,
      analysis,
      analysisError: null,
      previewDataUrl,
      blurredCount: 0,
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Analisis AI tidak tersedia saat ini.';
    const fallbackPrep = await prepareImageForAiAnalysis(file, 480).catch(() => null);
    return {
      fileToUpload: file,
      originalFile: file,
      analysis: null,
      analysisError: errMsg,
      previewDataUrl: fallbackPrep?.dataUrl || '',
      blurredCount: 0,
    };
  }
}

export async function sendAdminChatbotMessage(params: {
  messages: AdminChatTurn[];
  activeSection: AssistantContextSection;
  draftContext?: AdminChatDraftContext;
  lastAnalysis?: DesignImageAnalysisResult | null;
  imageFile?: File | null;
  imageDataUrl?: string | null;
}): Promise<AdminChatResponsePayload> {
  let imageBase64 = params.imageDataUrl || undefined;
  let mimeType: string | undefined;

  if (params.imageFile) {
    const prep = await prepareImageForAiAnalysis(params.imageFile, 1280);
    imageBase64 = prep.dataUrl;
    mimeType = prep.mimeType;
  }

  const response = await fetch('/api/ai-assistant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': ADMIN_TOKEN,
    },
    body: JSON.stringify({
      action: 'chat',
      messages: params.messages,
      activeSection: params.activeSection,
      draftContext: params.draftContext,
      lastAnalysis: params.lastAnalysis,
      imageBase64,
      mimeType,
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok) {
    throw new Error(
      payload?.error || `Chatbot AI gagal merespons (HTTP ${response.status}).`
    );
  }

  return {
    reply: String(payload.reply || ''),
    suggestedTitle: payload.suggestedTitle ? String(payload.suggestedTitle) : undefined,
    suggestedDescription: payload.suggestedDescription
      ? String(payload.suggestedDescription)
      : undefined,
  };
}
