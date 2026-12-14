import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bot,
  Send,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Check,
  Loader2,
  Type as TypeIcon,
  ImagePlus,
  RefreshCw,
  Trash2,
  ScanSearch,
  Download,
  PlusCircle,
  X,
} from 'lucide-react';
import type { Project } from '../types/project';
import {
  type AdminAiScanReport,
  type AdminChatDraftContext,
  type AdminChatTurn,
  type AssistantContextSection,
  type ExistingWorkSummary,
  getAdminExistingWorks,
  getLatestAdminAiContext,
  getLatestAdminAiReport,
  processAndAutoBlurImageBeforeUpload,
  publishAdminExistingWorks,
  publishAdminAiReport,
  recommendWorkMetadata,
  requestAddChatFileToPortfolio,
  requestApplyAdminSuggestion,
  requestReplaceBlurredImage,
  sendAdminChatbotMessage,
} from '../lib/aiAssistantClient';
import { fetchProjectsFromBlob, getStoredProjects } from '../lib/contentStorage';
import {
  replacePersistedProjectImageWithFile,
  scanAndAutoBlurExistingProject,
} from '../lib/existingWorkScanner';
import { blurSensitiveRegionsOnFile } from '../lib/sensitiveBlur';

interface ChatFeedMessage {
  id: string;
  role: 'user' | 'assistant' | 'system-report';
  content: string;
  timestamp: number;
  report?: AdminAiScanReport;
  suggestedTitle?: string;
  suggestedDescription?: string;
  attachedPreviewUrl?: string;
  isError?: boolean;
}

interface AdminChatbotProps {
  activeSection: AssistantContextSection;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onUnreadChange?: (count: number) => void;
}

const SECTION_LABELS: Record<AssistantContextSection, string> = {
  portfolio: 'Menu Karya',
  cv: 'Menu CV',
  experience: 'Menu Pengalaman',
  general: 'Mode Admin',
};

export default function AdminChatbot({
  activeSection,
  isOpen,
  onOpenChange,
  onUnreadChange,
}: AdminChatbotProps) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isScanningWork, setIsScanningWork] = useState(false);
  const [scanStatusLabel, setScanStatusLabel] = useState('');
  const [reblurringReportId, setReblurringReportId] = useState<string | null>(null);
  const [appliedBadges, setAppliedBadges] = useState<Record<string, boolean>>({});

  const [draftContext, setDraftContext] = useState<
    AdminChatDraftContext & { projectId?: string; image?: string; images?: string[] }
  >(() => getLatestAdminAiContext().draft);

  const [existingWorks, setExistingWorks] = useState<ExistingWorkSummary[]>(() => {
    const cached = getAdminExistingWorks();
    if (cached.length > 0) return cached;
    return getStoredProjects().map((p) => ({
      id: String(p.id),
      title: p.title || 'Tanpa Judul',
      category: p.category || 'UI/UX',
      image: p.image || '',
      images: Array.isArray(p.images) ? p.images : p.image ? [p.image] : [],
      updatedAt: p.updatedAt,
      draft: p.draft,
    }));
  });
  const [selectedWorkId, setSelectedWorkId] = useState<string>('');
  const [selectedImageUrl, setSelectedImageUrl] = useState<string>('');
  const [showWorkScannerPanel, setShowWorkScannerPanel] = useState(true);

  const [latestReport, setLatestReport] = useState<AdminAiScanReport | null>(
    () => getLatestAdminAiReport()
  );
  const [regionSelectionMap, setRegionSelectionMap] = useState<Record<string, string[]>>({});
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedPreview, setAttachedPreview] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatFeedMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Halo! Pilih 1 gambar karya untuk dicek typo dan di-blur otomatis data sensitifnya, lampirkan gambar baru, atau minta rekomendasi judul & deskripsi karya secara langsung.',
      timestamp: Date.now(),
    },
  ]);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileAttachInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    onUnreadChange?.(unreadCount);
  }, [unreadCount, onUnreadChange]);

  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  useEffect(() => {
    if (existingWorks.length === 0) {
      fetchProjectsFromBlob({ includeArchived: false })
        .then((list) => {
          const summaries: ExistingWorkSummary[] = list.map((p) => ({
            id: String(p.id),
            title: p.title || 'Tanpa Judul',
            category: p.category || 'UI/UX',
            image: p.image || '',
            images: Array.isArray(p.images) ? p.images : p.image ? [p.image] : [],
            updatedAt: p.updatedAt,
            draft: p.draft,
          }));
          if (summaries.length > 0) {
            setExistingWorks(summaries);
            publishAdminExistingWorks(summaries);
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  // Sinkronkan pilihan karya dengan karya yang sedang dibuka/diedit
  useEffect(() => {
    if (draftContext.projectId && existingWorks.some((w) => w.id === draftContext.projectId)) {
      setSelectedWorkId(draftContext.projectId);
    } else if (!selectedWorkId && existingWorks.length > 0) {
      setSelectedWorkId(existingWorks[0].id);
    }
  }, [draftContext.projectId, existingWorks, selectedWorkId]);

  const selectedExistingWork = useMemo(
    () => existingWorks.find((w) => w.id === selectedWorkId) || existingWorks[0],
    [existingWorks, selectedWorkId]
  );

  const selectedWorkImages = useMemo(() => {
    if (
      draftContext.projectId &&
      selectedExistingWork &&
      draftContext.projectId === selectedExistingWork.id
    ) {
      const imgs = [
        draftContext.image,
        ...(Array.isArray(draftContext.images) ? draftContext.images : []),
      ].filter((u): u is string => Boolean(u && u.trim() && !u.trim().startsWith('blob:')));
      if (imgs.length > 0) return Array.from(new Set(imgs));
    }
    if (!selectedExistingWork) return [];
    const imgs = [
      selectedExistingWork.image,
      ...(Array.isArray(selectedExistingWork.images) ? selectedExistingWork.images : []),
    ].filter((u): u is string => Boolean(u && u.trim() && !u.trim().startsWith('blob:')));
    return Array.from(new Set(imgs));
  }, [draftContext.projectId, draftContext.image, draftContext.images, selectedExistingWork]);

  useEffect(() => {
    if (selectedWorkImages.length === 0) {
      setSelectedImageUrl('');
    } else if (!selectedImageUrl || !selectedWorkImages.includes(selectedImageUrl)) {
      setSelectedImageUrl(selectedWorkImages[0]);
    }
  }, [selectedWorkImages, selectedImageUrl]);

  useEffect(() => {
    const handleContextUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        section: AssistantContextSection;
        draft: AdminChatDraftContext & { projectId?: string; image?: string; images?: string[] };
      };
      if (detail?.draft) {
        setDraftContext(detail.draft);
      }
    };

    const handleWorksUpdated = (e: Event) => {
      const list = (e as CustomEvent).detail as ExistingWorkSummary[];
      if (Array.isArray(list)) {
        setExistingWorks(list);
      }
    };

    const handleScanReport = (e: Event) => {
      const report = (e as CustomEvent).detail as AdminAiScanReport;
      if (!report) return;

      setLatestReport(report);
      setRegionSelectionMap((prev) => ({
        ...prev,
        [report.id]: [...report.activeRegionIds],
      }));

      const reportMessage: ChatFeedMessage = {
        id: `rep_${report.id}`,
        role: 'system-report',
        content: report.analysis.summary || 'Pemindaian 1 gambar selesai.',
        timestamp: report.timestamp || Date.now(),
        report,
      };

      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== reportMessage.id);
        return [...filtered, reportMessage];
      });

      const hasImportantFindings =
        report.blurredCount > 0 || report.analysis.hasTypos;

      if (hasImportantFindings) {
        onOpenChange(true);
        setUnreadCount(0);
      } else if (!isOpen) {
        setUnreadCount((c) => c + 1);
      }
    };

    const handleScanError = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        section: AssistantContextSection;
        message: string;
        fileName?: string;
        timestamp: number;
      };
      if (!detail?.message) return;

      setMessages((prev) => [
        ...prev,
        {
          id: `err_${detail.timestamp}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: `${detail.fileName ? `[${detail.fileName}] ` : ''}${detail.message}`,
          timestamp: detail.timestamp,
          isError: true,
        },
      ]);
      if (!isOpen) setUnreadCount((c) => c + 1);
    };

    window.addEventListener('admin_ai_context_updated', handleContextUpdated);
    window.addEventListener('admin_ai_works_updated', handleWorksUpdated);
    window.addEventListener('admin_ai_scan_report', handleScanReport);
    window.addEventListener('admin_ai_scan_error', handleScanError);

    return () => {
      window.removeEventListener('admin_ai_context_updated', handleContextUpdated);
      window.removeEventListener('admin_ai_works_updated', handleWorksUpdated);
      window.removeEventListener('admin_ai_scan_report', handleScanReport);
      window.removeEventListener('admin_ai_scan_error', handleScanError);
    };
  }, [isOpen, onOpenChange]);

  const handleAttachFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAttachedFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplySuggestion = (
    badgeKey: string,
    field: 'title' | 'description' | 'header',
    value: string,
    targetSection?: AssistantContextSection,
    projectId?: string
  ) => {
    if (!value.trim()) return;
    requestApplyAdminSuggestion({
      section: targetSection || activeSection,
      field,
      value: value.trim(),
      projectId,
    });
    setAppliedBadges((prev) => ({ ...prev, [badgeKey]: true }));
  };

  const handleDownloadBlurredFile = (file: File, fallbackName: string) => {
    const blobUrl = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = blobUrl;
    const base = (file.name || fallbackName || 'gambar-terblur').replace(/\.[^/.]+$/, '');
    const ext = file.type === 'image/png' ? '.png' : file.type === 'image/jpeg' ? '.jpg' : '.webp';
    link.download = `${base}-blur-aman${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
  };

  const handleToggleRegion = (reportId: string, regionId: string) => {
    setRegionSelectionMap((prev) => {
      const current = prev[reportId] || [];
      const exists = current.includes(regionId);
      const next = exists ? current.filter((id) => id !== regionId) : [...current, regionId];
      return { ...prev, [reportId]: next };
    });
  };

  const handleReapplyBlur = async (report: AdminAiScanReport) => {
    if (!report.originalFile || reblurringReportId) return;
    const selectedIds = regionSelectionMap[report.id] || [];
    const selectedRegions = report.analysis.sensitiveRegions.filter((r) =>
      selectedIds.includes(r.id)
    );

    setReblurringReportId(report.id);
    try {
      const result = await blurSensitiveRegionsOnFile(report.originalFile, selectedRegions);

      if (report.uploadedUrl) {
        if (
          report.section === 'portfolio' &&
          report.projectId &&
          draftContext.projectId !== report.projectId
        ) {
          const newUrl = await replacePersistedProjectImageWithFile({
            projectId: report.projectId,
            oldUrl: report.uploadedUrl,
            newFile: result.file,
          });
          const updatedReport: AdminAiScanReport = {
            ...report,
            uploadedUrl: newUrl,
            blurredFile: result.appliedCount > 0 ? result.file : undefined,
            blurredCount: result.appliedCount,
            activeRegionIds: selectedIds,
            previewDataUrl: result.previewDataUrl || report.previewDataUrl,
          };
          publishAdminAiReport(updatedReport);
          return;
        }

        requestReplaceBlurredImage({
          section: report.section,
          reportId: report.id,
          projectId: report.projectId,
          oldUrl: report.uploadedUrl,
          newFile: result.file,
          activeRegionIds: selectedIds,
          previewDataUrl: result.previewDataUrl,
        });
      }

      const updatedReport: AdminAiScanReport = {
        ...report,
        blurredFile: result.file,
        blurredCount: result.appliedCount,
        activeRegionIds: selectedIds,
        previewDataUrl: result.previewDataUrl || report.previewDataUrl,
      };
      publishAdminAiReport(updatedReport);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `reblur_err_${Date.now()}`,
          role: 'assistant',
          content: err?.message || 'Gagal memperbarui area blur gambar.',
          timestamp: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setReblurringReportId(null);
    }
  };

  const toProjectObj = (w: ExistingWorkSummary): Project => ({
    id: w.id,
    title: w.title,
    category: w.category,
    image: w.image,
    images: w.images,
    description: '',
    date: '',
    role: '',
    updatedAt: w.updatedAt,
    draft: w.draft,
  });

  const handleScanSingleSelectedImage = async () => {
    if (isScanningWork || isSending) return;

    let targetProject: Project | null = null;
    if (draftContext.projectId) {
      const storedMatch = getStoredProjects().find(
        (p) => String(p.id) === String(draftContext.projectId)
      );
      const draftImgs = Array.isArray(draftContext.images) ? draftContext.images : [];
      const primary = draftContext.image || draftImgs[0] || storedMatch?.image || '';
      const mergedImgs =
        draftImgs.length > 0
          ? draftImgs
          : storedMatch?.images || (primary ? [primary] : []);
      targetProject = {
        ...(storedMatch || {
          id: draftContext.projectId,
          title: draftContext.title || '',
          category: draftContext.category || 'UI/UX',
          description: draftContext.description || '',
          date: '',
          role: '',
          image: primary,
        }),
        title: draftContext.title || storedMatch?.title || '',
        category: draftContext.category || storedMatch?.category || 'UI/UX',
        image: primary,
        images: mergedImgs,
      };
    } else if (selectedExistingWork) {
      const storedMatch = getStoredProjects().find(
        (p) => String(p.id) === String(selectedExistingWork.id)
      );
      targetProject = storedMatch || toProjectObj(selectedExistingWork);
    }

    if (!targetProject) return;

    const targetImg = selectedImageUrl || selectedWorkImages[0] || targetProject.image;
    if (!targetImg) {
      setMessages((prev) => [
        ...prev,
        {
          id: `scan_noimg_${Date.now()}`,
          role: 'assistant',
          content: 'Karya ini belum memiliki gambar untuk dipindai.',
          timestamp: Date.now(),
          isError: true,
        },
      ]);
      return;
    }

    const slideIndex = Math.max(0, selectedWorkImages.indexOf(targetImg)) + 1;
    onOpenChange(true);
    setIsScanningWork(true);
    setScanStatusLabel(`Memindai gambar #${slideIndex}...`);

    try {
      const res = await scanAndAutoBlurExistingProject({
        project: targetProject,
        targetImageUrl: targetImg,
        autoSaveIfPersisted: true,
        onStage: (s) => setScanStatusLabel(s),
      });

      const summaryParts: string[] = [
        `Pemindaian gambar #${slideIndex} pada "${targetProject.title || 'Karya'}" selesai.`,
      ];
      if (res.totalBlurred > 0) {
        summaryParts.push(
          `${res.totalBlurred} data sensitif otomatis di-blur dan disimpan ke web.`
        );
      } else {
        summaryParts.push('Tidak ditemukan data sensitif.');
      }
      if (res.totalTypos > 0) {
        summaryParts.push(`Ditemukan ${res.totalTypos} kemungkinan typo.`);
      } else {
        summaryParts.push('Teks pada gambar terlihat bebas typo.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `scan_done_${Date.now()}`,
          role: 'assistant',
          content: summaryParts.join(' '),
          timestamp: Date.now(),
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `scan_err_${Date.now()}`,
          role: 'assistant',
          content: err?.message || 'Gagal memindai gambar yang dipilih.',
          timestamp: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setIsScanningWork(false);
      setScanStatusLabel('');
    }
  };

  const handleRecommendInChat = async (target: 'title' | 'description') => {
    if (isSending || isScanningWork) return;

    const activeImgs = selectedWorkImages.length > 0 ? selectedWorkImages : [];
    const scope: 'single' | 'carousel' = activeImgs.length > 1 ? 'carousel' : 'single';
    const userPrompt =
      target === 'title'
        ? activeImgs.length > 1
          ? `Rekomendasikan 1 judul paling cocok berdasarkan ${activeImgs.length} gambar carousel karya ini.`
          : 'Rekomendasikan 1 judul paling cocok untuk karya ini.'
        : activeImgs.length > 1
        ? `Buatkan rekomendasi deskripsi karya berdasarkan ${activeImgs.length} gambar carousel ini.`
        : 'Buatkan rekomendasi deskripsi karya untuk karya ini.';

    setMessages((prev) => [
      ...prev,
      {
        id: `u_rec_${Date.now()}`,
        role: 'user',
        content: userPrompt,
        timestamp: Date.now(),
      },
    ]);

    setIsSending(true);
    setScanStatusLabel(
      target === 'title'
        ? 'Menganalisis untuk 1 judul paling cocok...'
        : 'Menyusun rekomendasi deskripsi karya...'
    );

    try {
      const result = await recommendWorkMetadata({
        target,
        scope,
        imageUrls: activeImgs,
        currentTitle: draftContext.title || selectedExistingWork?.title || '',
        category: draftContext.category || selectedExistingWork?.category || '',
        role: draftContext.role || '',
        currentDescription: draftContext.description || '',
        onStage: (s) => setScanStatusLabel(s),
      });

      const replyContent =
        target === 'title'
          ? `Judul paling cocok (${result.scope === 'carousel' ? 'analisis seluruh carousel' : 'analisis gambar'}):\n"${result.bestTitle || '-'}"${result.titleReason ? `\n\n${result.titleReason}` : ''}`
          : `Rekomendasi deskripsi karya (${result.scope === 'carousel' ? 'analisis seluruh carousel' : 'analisis gambar'}):\n\n${result.recommendedDescription || '-'}`;

      setMessages((prev) => [
        ...prev,
        {
          id: `ai_rec_${Date.now()}`,
          role: 'assistant',
          content: replyContent,
          timestamp: Date.now(),
          suggestedTitle: target === 'title' ? result.bestTitle : undefined,
          suggestedDescription: target === 'description' ? result.recommendedDescription : undefined,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `rec_err_${Date.now()}`,
          role: 'assistant',
          content: err?.message || 'Gagal menyusun rekomendasi AI.',
          timestamp: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
      setScanStatusLabel('');
    }
  };

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? inputValue).trim();
    if ((!text && !attachedFile) || isSending || isScanningWork) return;

    const currentFile = attachedFile;
    const currentPreview = attachedPreview;
    if (!customPrompt) setInputValue('');
    setAttachedFile(null);
    setAttachedPreview(null);

    const userMsg: ChatFeedMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text || 'Periksa typo dan blur otomatis data sensitif pada gambar ini.',
      timestamp: Date.now(),
      attachedPreviewUrl: currentPreview || undefined,
    };

    const nextFeed = [...messages, userMsg];
    setMessages(nextFeed);

    // 1. Jika gambar baru (belum diunggah) dilampirkan di chat -> pindai typo & blur otomatis (tanpa rekomendasi judul otomatis)
    if (currentFile) {
      setIsSending(true);
      try {
        const targetCtx = activeSection === 'general' ? 'portfolio' : activeSection;
        const processed = await processAndAutoBlurImageBeforeUpload({
          file: currentFile,
          context: targetCtx,
          currentTitle: draftContext.title || draftContext.header || '',
          onStage: (s) => setScanStatusLabel(s),
        });

        if (processed.analysisError || !processed.analysis) {
          throw new Error(processed.analysisError || 'Gagal menganalisis gambar.');
        }

        const report: AdminAiScanReport = {
          id: `chat_scan_${Date.now()}`,
          timestamp: Date.now(),
          section: targetCtx,
          fileName: currentFile.name,
          previewDataUrl: processed.previewDataUrl,
          originalFile: processed.originalFile,
          blurredFile: processed.fileToUpload,
          blurredCount: processed.blurredCount,
          activeRegionIds: processed.analysis.sensitiveRegions.map((r) => r.id),
          analysis: processed.analysis,
        };
        setLatestReport(report);
        setRegionSelectionMap((prev) => ({
          ...prev,
          [report.id]: [...report.activeRegionIds],
        }));

        setMessages((prev) => [
          ...prev,
          {
            id: `rep_${report.id}`,
            role: 'system-report',
            content: processed.analysis!.summary || 'Pemindaian & auto-blur selesai.',
            timestamp: Date.now(),
            report,
          },
        ]);

        if (text && !/^(tolong\s*)?(scan|analisis|cek|blur|periksa)(\s+gambar)?(\s+ini)?$/i.test(text)) {
          const res = await sendAdminChatbotMessage({
            messages: [{ role: 'user', content: text }],
            activeSection,
            draftContext,
            lastAnalysis: processed.analysis,
            imageFile: currentFile,
          });
          setMessages((prev) => [
            ...prev,
            {
              id: `ai_${Date.now()}`,
              role: 'assistant',
              content: res.reply,
              timestamp: Date.now(),
              suggestedTitle: res.suggestedTitle,
              suggestedDescription: res.suggestedDescription,
            },
          ]);
        }
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            role: 'assistant',
            content: err?.message || 'Gagal menganalisis gambar.',
            timestamp: Date.now(),
            isError: true,
          },
        ]);
      } finally {
        setIsSending(false);
        setScanStatusLabel('');
      }
      return;
    }

    // 2. Percakapan chat biasa dengan Gemini
    setIsSending(true);
    try {
      const conversationTurns: AdminChatTurn[] = nextFeed
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-10)
        .map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        }));

      const res = await sendAdminChatbotMessage({
        messages: conversationTurns,
        activeSection,
        draftContext,
        lastAnalysis: latestReport?.analysis || null,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          timestamp: Date.now(),
          suggestedTitle: res.suggestedTitle,
          suggestedDescription: res.suggestedDescription,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: err?.message || 'Gagal menghubungi Asisten AI.',
          timestamp: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <motion.aside
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Panel Asisten AI"
      className="order-first lg:order-last w-full lg:w-[370px] xl:w-[400px] shrink-0 lg:sticky lg:top-24 h-[480px] lg:h-[calc(100vh-7.5rem)] bg-white dark:bg-[#0B0B0E] border border-zinc-200 dark:border-zinc-800 rounded-2xl flex flex-col overflow-hidden"
    >
      {/* Header Panel Minimalis */}
      <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 flex items-center justify-center shrink-0">
            <Bot size={16} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-black dark:text-white truncate leading-tight">
              Asisten AI
            </h4>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              {SECTION_LABELS[activeSection]} · Auto-Blur &amp; Typo
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {existingWorks.length > 0 && (
            <button
              type="button"
              onClick={() => setShowWorkScannerPanel((v) => !v)}
              title="Pemindai 1 Gambar Karya"
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                showWorkScannerPanel
                  ? 'bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white'
                  : 'text-zinc-500 hover:text-black dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <ScanSearch size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMessages((prev) => prev.slice(0, 1))}
            title="Bersihkan riwayat chat"
            className="p-2 rounded-lg text-zinc-500 hover:text-black dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Trash2 size={14} />
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            title="Tutup panel Asisten AI"
            className="p-2 rounded-lg text-zinc-500 hover:text-black dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Pemilih 1 Gambar Karya untuk Dipindai */}
      {showWorkScannerPanel && existingWorks.length > 0 && (
        <div className="px-3.5 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/60 dark:bg-[#101015] space-y-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Pilih karya"
              value={selectedExistingWork?.id || ''}
              onChange={(e) => setSelectedWorkId(e.target.value)}
              disabled={isScanningWork || isSending}
              className="flex-1 min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-black dark:text-white focus:outline-none truncate"
            >
              {existingWorks.map((w, idx) => (
                <option key={w.id} value={w.id}>
                  #{idx + 1} {w.title || 'Tanpa Judul'}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={isScanningWork || isSending || selectedWorkImages.length === 0}
              onClick={() => void handleScanSingleSelectedImage()}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-black hover:opacity-85 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45 cursor-pointer transition-opacity whitespace-nowrap"
              title="Pindai hanya 1 gambar yang dipilih"
            >
              {isScanningWork ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <ScanSearch size={12} />
              )}
              <span>Pindai</span>
            </button>
          </div>

          {selectedWorkImages.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0">
                Gambar:
              </span>
              <select
                aria-label="Pilih 1 gambar dari carousel"
                value={selectedImageUrl}
                onChange={(e) => setSelectedImageUrl(e.target.value)}
                disabled={isScanningWork || isSending}
                className="flex-1 min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2 py-1 text-[11px] text-zinc-800 dark:text-zinc-200 focus:outline-none"
              >
                {selectedWorkImages.map((imgUrl, idx) => (
                  <option key={imgUrl} value={imgUrl}>
                    Slide #{idx + 1}{idx === 0 ? ' (Utama)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isScanningWork && scanStatusLabel && (
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
              <Loader2 size={11} className="animate-spin shrink-0" />
              <span className="truncate">{scanStatusLabel}</span>
            </div>
          )}
        </div>
      )}

      {/* Feed Percakapan */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5 bg-white dark:bg-[#0B0B0E]">
        {messages.map((msg) => {
          if (msg.role === 'system-report' && msg.report) {
            const rep = msg.report;
            const { analysis } = rep;
            const selectedIds = regionSelectionMap[rep.id] ?? rep.activeRegionIds;
            const selectionChanged =
              selectedIds.length !== rep.activeRegionIds.length ||
              selectedIds.some((id) => !rep.activeRegionIds.includes(id));
            const downloadableFile = rep.blurredFile || rep.originalFile;

            return (
              <div
                key={msg.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#111115] divide-y divide-zinc-200/80 dark:divide-zinc-800/80 text-xs overflow-hidden"
              >
                {/* Info Gambar & Ringkasan */}
                <div className="p-3 flex items-start gap-2.5">
                  {rep.previewDataUrl && (
                    <img
                      src={rep.previewDataUrl}
                      alt={rep.fileName}
                      className="w-12 h-12 rounded-lg object-cover border border-zinc-200 dark:border-zinc-800 shrink-0 bg-zinc-100"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <span>{rep.uploadedUrl ? 'Gambar Web' : 'Gambar Baru'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{SECTION_LABELS[rep.section]}</span>
                    </div>
                    <p className="font-semibold text-black dark:text-white truncate text-[11px] mt-0.5">
                      {rep.fileName}
                    </p>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-1 leading-relaxed">
                      {analysis.summary}
                    </p>
                  </div>
                </div>

                {/* Aksi Gambar Baru (Belum Diunggah) */}
                {!rep.uploadedUrl && downloadableFile && (
                  <div className="px-3 py-2 flex flex-wrap gap-1.5 bg-white/60 dark:bg-black/20">
                    <button
                      type="button"
                      onClick={() => handleDownloadBlurredFile(downloadableFile, rep.fileName)}
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-black dark:text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Download size={11} />
                      <span>{rep.blurredCount > 0 ? 'Unduh Ter-Blur' : 'Unduh Gambar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        requestAddChatFileToPortfolio(downloadableFile);
                        setAppliedBadges((p) => ({ ...p, [`added_${rep.id}`]: true }));
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-black hover:opacity-85 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-opacity"
                    >
                      {appliedBadges[`added_${rep.id}`] ? (
                        <>
                          <Check size={11} /> Dikirim ke Karya
                        </>
                      ) : (
                        <>
                          <PlusCircle size={11} /> Tambah ke Karya
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* Status Data Sensitif & Auto-Blur */}
                <div className="p-3 space-y-2">
                  {analysis.sensitiveRegions.length > 0 ? (
                    <>
                      <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold text-[11px]">
                        <ShieldCheck size={13} className="shrink-0" />
                        <span>
                          {rep.blurredCount > 0
                            ? `${rep.blurredCount} data sensitif otomatis di-blur`
                            : `${analysis.sensitiveRegions.length} data sensitif terdeteksi`}
                        </span>
                      </div>

                      <div className="space-y-1">
                        {analysis.sensitiveRegions.map((reg) => {
                          const checked = selectedIds.includes(reg.id);
                          const canToggle = Boolean(rep.originalFile);
                          return (
                            <label
                              key={reg.id}
                              className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white dark:bg-zinc-900/80 border border-zinc-200/70 dark:border-zinc-800 text-[11px] ${
                                canToggle ? 'cursor-pointer' : ''
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {canToggle && (
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleRegion(rep.id, reg.id)}
                                    className="rounded border-zinc-300 text-black focus:ring-0"
                                  />
                                )}
                                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                  {reg.label}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono tabular-nums text-zinc-500 shrink-0">
                                {reg.maskedSnippet || reg.category}
                              </span>
                            </label>
                          );
                        })}
                      </div>

                      {rep.originalFile && selectionChanged && (
                        <button
                          type="button"
                          onClick={() => handleReapplyBlur(rep)}
                          disabled={reblurringReportId === rep.id}
                          className="w-full py-1.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          {reblurringReportId === rep.id ? (
                            <>
                              <Loader2 size={12} className="animate-spin" />
                              <span>Memperbarui Blur...</span>
                            </>
                          ) : (
                            <>
                              <RefreshCw size={12} />
                              <span>
                                {selectedIds.length === 0
                                  ? 'Pulihkan Tanpa Blur'
                                  : `Terapkan Blur (${selectedIds.length})`}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 text-[11px]">
                      <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
                      <span>Tidak ada data sensitif terdeteksi.</span>
                    </div>
                  )}
                </div>

                {/* Status Typo */}
                <div className="p-3 space-y-2">
                  {analysis.hasTypos && analysis.typos.length > 0 ? (
                    <>
                      <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-semibold text-[11px]">
                        <AlertTriangle size={13} className="shrink-0" />
                        <span>{analysis.typos.length} kemungkinan typo ditemukan</span>
                      </div>
                      <div className="space-y-1.5">
                        {analysis.typos.map((typo, i) => (
                          <div
                            key={`${typo.original}-${i}`}
                            className="p-2 rounded-lg bg-white dark:bg-zinc-900/80 border border-zinc-200/70 dark:border-zinc-800 space-y-0.5"
                          >
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="line-through text-red-600 dark:text-red-400 font-medium">
                                {typo.original}
                              </span>
                              <span className="text-zinc-400">→</span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                {typo.correction}
                              </span>
                              {typo.locationHint && (
                                <span className="text-[10px] text-zinc-500 ml-auto">
                                  {typo.locationHint}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                              {typo.reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 text-[11px]">
                      <TypeIcon size={13} className="text-emerald-600 shrink-0" />
                      <span>Teks pada gambar terlihat rapi tanpa typo.</span>
                    </div>
                  )}
                </div>
              </div>
            );
          }

          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  msg.isError
                    ? 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50'
                    : isUser
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'bg-zinc-50 dark:bg-zinc-900/80 text-zinc-900 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-800'
                }`}
              >
                {msg.attachedPreviewUrl && (
                  <img
                    src={msg.attachedPreviewUrl}
                    alt="Lampiran"
                    className="w-full max-h-36 object-cover rounded-lg mb-2"
                  />
                )}
                {msg.content}

                {(msg.suggestedTitle || msg.suggestedDescription) && (
                  <div className="mt-2.5 pt-2 border-t border-zinc-200/70 dark:border-zinc-800 flex flex-wrap gap-1.5">
                    {msg.suggestedTitle && (
                      <button
                        type="button"
                        onClick={() =>
                          handleApplySuggestion(
                            `msg_title_${msg.id}`,
                            activeSection === 'experience' ? 'header' : 'title',
                            msg.suggestedTitle!
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-black text-[10px] font-semibold hover:opacity-85 cursor-pointer inline-flex items-center gap-1"
                      >
                        {appliedBadges[`msg_title_${msg.id}`] ? (
                          <>
                            <Check size={11} /> Judul Diterapkan
                          </>
                        ) : (
                          <>
                            <Sparkles size={11} /> Terapkan Judul
                          </>
                        )}
                      </button>
                    )}
                    {msg.suggestedDescription && (
                      <button
                        type="button"
                        onClick={() =>
                          handleApplySuggestion(
                            `msg_desc_${msg.id}`,
                            'description',
                            msg.suggestedDescription!
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white text-[10px] font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer inline-flex items-center gap-1"
                      >
                        {appliedBadges[`msg_desc_${msg.id}`] ? (
                          <>
                            <Check size={11} /> Deskripsi Diterapkan
                          </>
                        ) : (
                          <>
                            <Check size={11} /> Terapkan ke Deskripsi
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-start">
            <div className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-2">
              <Loader2 size={12} className="animate-spin" />
              <span>{scanStatusLabel || 'Menyusun respons...'}</span>
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Opsi Cepat Aksi */}
      <div className="px-3.5 py-2 border-t border-zinc-200/70 dark:border-zinc-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {activeSection === 'portfolio' ? (
          <>
            <button
              type="button"
              disabled={isSending || isScanningWork}
              onClick={() => void handleRecommendInChat('title')}
              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            >
              Rekomendasi 1 judul
            </button>
            <button
              type="button"
              disabled={isSending || isScanningWork}
              onClick={() => void handleRecommendInChat('description')}
              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            >
              Rekomendasi deskripsi
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={isSending || isScanningWork}
            onClick={() =>
              void handleSend(
                activeSection === 'cv'
                  ? 'Periksa typo dan keamanan data sensitif pada konten CV ini.'
                  : 'Periksa typo dan rapikan deskripsi pengalaman ini.'
              )
            }
            className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            Periksa typo &amp; teks
          </button>
        )}
      </div>

      {/* Preview Lampiran */}
      {attachedPreview && (
        <div className="px-3.5 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={attachedPreview}
              alt="Preview lampiran"
              className="w-8 h-8 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
            />
            <span className="text-[11px] text-zinc-700 dark:text-zinc-300 truncate">
              {attachedFile?.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAttachedFile(null);
              setAttachedPreview(null);
            }}
            className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="p-3 border-t border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0B0B0E] flex items-center gap-2 shrink-0"
      >
        <input
          ref={fileAttachInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={handleAttachFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileAttachInputRef.current?.click()}
          disabled={isSending || isScanningWork}
          title="Lampirkan gambar untuk cek typo & auto-blur"
          className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
        >
          <ImagePlus size={15} />
        </button>

        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder="Tanya AI, cek typo, atau minta deskripsi..."
          disabled={isSending || isScanningWork}
          className="flex-1 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:border-zinc-400 dark:focus:border-zinc-600 rounded-lg px-3 py-2 text-xs text-black dark:text-white placeholder:text-zinc-400 focus:outline-none"
        />

        <button
          type="submit"
          disabled={isSending || isScanningWork || (!inputValue.trim() && !attachedFile)}
          className="p-2 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-black hover:opacity-85 disabled:opacity-35 transition-opacity shrink-0 cursor-pointer"
          aria-label="Kirim pesan"
        >
          <Send size={14} />
        </button>
      </form>
    </motion.aside>
  );
}
