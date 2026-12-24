import { useState, useEffect, useRef } from 'react';
import ArchiveMoveModal from './ArchiveMoveModal';
import ConfirmModal from './ConfirmModal';
import { motion } from 'motion/react';
import {
  Project,
  categories,
  sanitizeExternalProjectUrl,
  isUndanganDigitalCategory,
  getProjectExternalUrl,
} from '../types/project';
import { Edit, Trash, EyeOff, Eye, Plus, X, Check, Upload, Loader2, Link as LinkIcon, ExternalLink, Archive, AlertCircle, Handshake, Download, GripVertical, ChevronLeft, ChevronRight, ArrowUp, ArrowDown, LayoutGrid, Star, RotateCcw, Images } from 'lucide-react';
import { 
  getStoredProjects, 
  saveStoredProjects, 
  cleanProjects, 
  sortProjectsByRecency, 
  getStoredSettings, 
  saveStoredSettings,
  fetchProjectsFromBlob,
  saveProjectToBlob,
  patchProjectInBlob,
  deleteProjectFromBlob,
  reorderProjectsInBlob,
  subscribeSettingsRealtime
} from '../lib/contentStorage';
import { SiteSettings } from '../types/site';
import { resolveImageUrl, handleImageError } from '../lib/imageResolver';
import { compressAndUpload, ensurePersistedAssetUrl, validatePortfolioImageFile, uploadPortfolioImageToVercelBlob } from '../lib/storageUploader';
import { recordCollaboratorActivity } from '../lib/collaboratorLogger';
import { useAdminSaveState } from '../hooks/useAdminSaveState';
import { downloadMediaInAdmin, downloadGalleryInAdmin } from '../lib/contentProtection';
import { Sparkles, ScanSearch } from 'lucide-react';
import {
  type AdminAiApplySuggestionDetail,
  type AdminAiReplaceImageDetail,
  type WorkMetadataRecommendationResult,
  processAndAutoBlurImageBeforeUpload,
  publishAdminAiContext,
  publishAdminAiError,
  publishAdminAiReport,
  publishAdminExistingWorks,
  recommendWorkMetadata,
} from '../lib/aiAssistantClient';
import { loadFileFromExistingImageUrl } from '../lib/sensitiveBlur';
import { scanAndAutoBlurExistingProject } from '../lib/existingWorkScanner';

function getGalleryImageList(proj?: Project | null): string[] {
  if (!proj) return [];
  const raw = [
    proj.image,
    ...(Array.isArray(proj.images) ? proj.images : [])
  ].filter((img): img is string => typeof img === 'string' && img.trim().length > 0 && !img.trim().startsWith('blob:'));
  return Array.from(new Set(raw.map((u) => u.trim())));
}

export default function PortfolioAdmin() {
  const [projects, setProjects] = useState<Project[]>(() => getStoredProjects());
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [archiveItemId, setArchiveItemId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingDraftIds, setTogglingDraftIds] = useState<Record<string, boolean>>({});
  const [draggedImageIdx, setDraggedImageIdx] = useState<number | null>(null);
  const [dragOverImageIdx, setDragOverImageIdx] = useState<number | null>(null);
  const [newGalleryUrl, setNewGalleryUrl] = useState('');
  const [fetchingLinkMeta, setFetchingLinkMeta] = useState(false);

  // Mode Tata Letak & Urutan Karya Admin
  const [isLayoutMode, setIsLayoutMode] = useState(false);
  const [layoutDraftProjects, setLayoutDraftProjects] = useState<Project[]>([]);
  const [hasOrderChanges, setHasOrderChanges] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [dragOverProjectId, setDragOverProjectId] = useState<string | null>(null);
  const [defaultPortfolioLayout, setDefaultPortfolioLayout] = useState<'grid-3' | 'grid-2'>(
    () => getStoredSettings().defaultPortfolioLayout || 'grid-3'
  );
  const [savingGridSetting, setSavingGridSetting] = useState(false);
  const [scanningProjectId, setScanningProjectId] = useState<string | null>(null);
  const [scanningImageUrl, setScanningImageUrl] = useState<string | null>(null);
  const [selectedSlideUrl, setSelectedSlideUrl] = useState<string | null>(null);
  const [scanPickerProject, setScanPickerProject] = useState<Project | null>(null);

  // Rekomendasi Judul & Deskripsi On-Demand (hanya muncul saat kolom diklik)
  const [isTitleInputActive, setIsTitleInputActive] = useState(false);
  const [isTitleMenuExpanded, setIsTitleMenuExpanded] = useState(false);
  const [loadingTitleRec, setLoadingTitleRec] = useState(false);
  const [titleRecResult, setTitleRecResult] = useState<WorkMetadataRecommendationResult | null>(null);
  const [titleRecError, setTitleRecError] = useState<string | null>(null);

  const [isDescInputActive, setIsDescInputActive] = useState(false);
  const [isDescMenuExpanded, setIsDescMenuExpanded] = useState(false);
  const [loadingDescRec, setLoadingDescRec] = useState(false);
  const [descRecResult, setDescRecResult] = useState<WorkMetadataRecommendationResult | null>(null);
  const [descRecError, setDescRecError] = useState<string | null>(null);

  const titleFieldRef = useRef<HTMLDivElement | null>(null);
  const descFieldRef = useRef<HTMLDivElement | null>(null);
  const savingRef = useRef(false);
  const editingBaseUpdatedAtRef = useRef<number | undefined>(undefined);
  const { isSaved, markSaved, resetSaveState } = useAdminSaveState(editingProject);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    let isMounted = true;
    const handleUpdate = (e: any) => {
      if (e.detail && isMounted) setProjects(e.detail);
    };
    window.addEventListener('user_projects_updated', handleUpdate);

    fetchProjectsFromBlob({ includeArchived: false })
      .then((sorted) => {
        if (isMounted) setProjects(sorted);
      })
      .catch((error: any) => {
        if (isMounted) {
          showToast(error?.message || 'Gagal memuat daftar karya dari Vercel Blob.', 'error');
        }
      });

    const unsubSettings = subscribeSettingsRealtime((settings) => {
      if (isMounted && (settings.defaultPortfolioLayout === 'grid-2' || settings.defaultPortfolioLayout === 'grid-3')) {
        setDefaultPortfolioLayout(settings.defaultPortfolioLayout);
      }
    });

    return () => {
      isMounted = false;
      window.removeEventListener('user_projects_updated', handleUpdate);
      unsubSettings();
    };
  }, []);

  useEffect(() => {
    if (!hasOrderChanges) {
      setLayoutDraftProjects(projects);
    }
  }, [projects, hasOrderChanges]);

  useEffect(() => {
    publishAdminExistingWorks(
      projects.map((p) => ({
        id: String(p.id),
        title: p.title || 'Tanpa Judul',
        category: p.category || 'UI/UX',
        image: p.image || '',
        images: getGalleryImageList(p),
        updatedAt: p.updatedAt,
        draft: p.draft,
      }))
    );
  }, [projects]);

  useEffect(() => {
    setSelectedSlideUrl(null);
    setIsTitleInputActive(false);
    setIsTitleMenuExpanded(false);
    setTitleRecResult(null);
    setTitleRecError(null);
    setIsDescInputActive(false);
    setIsDescMenuExpanded(false);
    setDescRecResult(null);
    setDescRecError(null);
  }, [editingProject?.id]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (titleFieldRef.current && !titleFieldRef.current.contains(target)) {
        setIsTitleInputActive(false);
        setIsTitleMenuExpanded(false);
      }
      if (descFieldRef.current && !descFieldRef.current.contains(target)) {
        setIsDescInputActive(false);
        setIsDescMenuExpanded(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    publishAdminAiContext('portfolio', {
      projectId: editingProject ? String(editingProject.id) : undefined,
      title: editingProject?.title || '',
      category: editingProject?.category || '',
      role: editingProject?.role || '',
      description: editingProject?.description || '',
      image: editingProject?.image || '',
      images: editingProject ? getGalleryImageList(editingProject) : [],
    });
  }, [
    editingProject?.id,
    editingProject?.title,
    editingProject?.category,
    editingProject?.role,
    editingProject?.description,
    editingProject?.image,
    editingProject?.images,
  ]);

  useEffect(() => {
    const handleApplySuggestion = async (e: Event) => {
      const detail = (e as CustomEvent).detail as AdminAiApplySuggestionDetail;
      if (!detail || detail.section !== 'portfolio') return;

      let updatedOpen = false;
      setEditingProject((prev) => {
        if (!prev) return prev;
        if (detail.projectId && String(prev.id) !== String(detail.projectId)) return prev;
        updatedOpen = true;
        if (detail.field === 'title') {
          showToast(`Judul karya diperbarui: "${detail.value}"`);
          return { ...prev, title: detail.value };
        }
        if (detail.field === 'description') {
          showToast('Deskripsi karya diperbarui oleh Asisten AI.');
          return { ...prev, description: detail.value };
        }
        return prev;
      });

      if (!updatedOpen && detail.projectId && detail.field === 'title') {
        const match = getStoredProjects().find((p) => String(p.id) === String(detail.projectId));
        if (match) {
          try {
            const res = await saveProjectToBlob(
              { ...match, title: detail.value, updatedAt: Date.now() },
              { baseUpdatedAt: match.updatedAt }
            );
            setProjects(res.items);
            showToast(`Judul karya "${detail.value}" disimpan ke web.`);
          } catch {}
        }
      }
    };

    const handleReplaceImage = async (e: Event) => {
      const detail = (e as CustomEvent).detail as AdminAiReplaceImageDetail;
      if (!detail || detail.section !== 'portfolio') return;
      try {
        setUploading(true);
        setUploadStatusText('Memperbarui area blur gambar & mengunggah ulang...');
        const res = await uploadPortfolioImageToVercelBlob(detail.newFile);
        setEditingProject((prev) => {
          if (!prev) return prev;
          const current = getGalleryImageList(prev);
          const replaced = current.map((u) => (u === detail.oldUrl ? res.url : u));
          if (!replaced.includes(res.url)) replaced.unshift(res.url);
          return {
            ...prev,
            image: prev.image === detail.oldUrl ? res.url : replaced[0] || res.url,
            images: replaced,
          };
        });
        showToast('Gambar karya diperbarui sesuai pengaturan blur terbaru.');
      } catch (err: any) {
        showToast(err?.message || 'Gagal memperbarui gambar blur.', 'error');
      } finally {
        setUploading(false);
        setUploadStatusText('');
      }
    };

    const handleProjectImagesUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        projectId: string;
        image: string;
        images: string[];
      };
      if (!detail?.projectId) return;
      setEditingProject((prev) => {
        if (!prev || String(prev.id) !== String(detail.projectId)) return prev;
        return {
          ...prev,
          image: detail.image,
          images: detail.images,
        };
      });
    };

    const handleAddFileFromChatbot = async (e: Event) => {
      const detail = (e as CustomEvent).detail as { file: File; detectedTitle?: string };
      if (!detail?.file) return;
      try {
        setUploading(true);
        setUploadStatusText('Mengunggah gambar ter-blur dari Chatbot...');
        const res = await uploadPortfolioImageToVercelBlob(detail.file);
        setEditingProject((prev) => {
          if (!prev) {
            const siteSettings = getStoredSettings();
            return {
              id: Date.now().toString(),
              title: detail.detectedTitle || '',
              category: 'UI/UX',
              image: res.url,
              images: [res.url],
              imageWidth: res.width,
              imageHeight: res.height,
              description: '',
              date: '',
              role: '',
              aspectRatio: '',
              draft: false,
              isCollaboration: false,
              collaborationPartner: siteSettings.collaboration?.partnerName || '',
              collaborationLogo: siteSettings.collaboration?.partnerLogo || '',
              collaborationText: siteSettings.collaboration?.collaborationText ?? '',
            };
          }
          const current = getGalleryImageList(prev);
          const merged = current.includes(res.url) ? current : [...current, res.url];
          return {
            ...prev,
            title: prev.title?.trim() ? prev.title : detail.detectedTitle || prev.title,
            image: merged[0] || res.url,
            images: merged,
          };
        });
        showToast('Gambar dari Chatbot berhasil ditambahkan ke form Karya!');
      } catch (err: any) {
        showToast(err?.message || 'Gagal menambahkan gambar dari Chatbot.', 'error');
      } finally {
        setUploading(false);
        setUploadStatusText('');
      }
    };

    window.addEventListener('admin_ai_apply_suggestion', handleApplySuggestion);
    window.addEventListener('admin_ai_replace_image', handleReplaceImage);
    window.addEventListener('admin_ai_project_images_updated', handleProjectImagesUpdated);
    window.addEventListener('admin_ai_add_file_to_portfolio', handleAddFileFromChatbot);
    return () => {
      window.removeEventListener('admin_ai_apply_suggestion', handleApplySuggestion);
      window.removeEventListener('admin_ai_replace_image', handleReplaceImage);
      window.removeEventListener('admin_ai_project_images_updated', handleProjectImagesUpdated);
      window.removeEventListener('admin_ai_add_file_to_portfolio', handleAddFileFromChatbot);
    };
  }, []);

  const refreshProjectsList = async () => {
    try {
      const sorted = await fetchProjectsFromBlob({ includeArchived: false });
      setProjects(sorted);
    } catch (err: any) {
      showToast(err?.message || 'Gagal memuat ulang daftar karya dari Vercel Blob.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject || savingRef.current || saving) return;
    if (uploading) {
      showToast("Tunggu hingga proses upload gambar selesai.", "error");
      return;
    }
    if (uploadError) {
      showToast(`Upload gambar gagal: ${uploadError}. Silakan coba upload ulang terlebih dahulu.`, "error");
      return;
    }
    if (!editingProject.title.trim()) {
      showToast("Judul karya wajib diisi!", "error");
      return;
    }

    const rawImages = editingProject.images && editingProject.images.length > 0
      ? editingProject.images
      : (editingProject.image ? [editingProject.image] : []);

    const rawMain = (editingProject.image || '').trim();
    if (
      rawMain.startsWith('blob:') ||
      rawImages.some((u) => typeof u === 'string' && u.trim().startsWith('blob:'))
    ) {
      showToast("Gambar masih berupa blob sementara. Silakan unggah ulang gambar.", "error");
      return;
    }

    savingRef.current = true;
    setSaving(true);

    try {
      const persistedMain = rawMain.startsWith('data:image/')
        ? await ensurePersistedAssetUrl(rawMain, 'portfolio')
        : rawMain;

      const persistedImages: string[] = [];
      for (const img of rawImages) {
        if (typeof img !== 'string') continue;
        const trimmed = img.trim();
        if (!trimmed || trimmed.startsWith('blob:')) continue;
        if (trimmed.startsWith('data:image/')) {
          const persisted = await ensurePersistedAssetUrl(trimmed, 'portfolio');
          if (persisted && !persisted.startsWith('blob:')) persistedImages.push(persisted);
        } else {
          persistedImages.push(trimmed);
        }
      }

      const cleanLink = sanitizeExternalProjectUrl(editingProject.liveUrl || editingProject.link);
      const cleanMainImage = persistedMain || persistedImages[0] || '';
      if (!cleanMainImage && !cleanLink) {
        showToast("Pilih gambar karya atau masukkan link undangan / tautan terlebih dahulu.", "error");
        return;
      }
      const finalImages = cleanMainImage
        ? (persistedImages.length > 0
            ? [cleanMainImage, ...persistedImages.filter((u) => u !== cleanMainImage)]
            : [cleanMainImage])
        : [];

      const docId = editingProject.id.toString();
      const nowMs = Date.now();

      const persistedCollabLogo = editingProject.collaborationLogo
        ? await ensurePersistedAssetUrl(editingProject.collaborationLogo, 'collaboration')
        : '';

      // Pertahankan URL gambar yang sudah terupload pada state form bahkan jika simpan metadata gagal
      setEditingProject((prev) =>
        prev
          ? {
              ...prev,
              image: cleanMainImage,
              images: finalImages,
              collaborationLogo: persistedCollabLogo,
            }
          : prev
      );

      const savedProj: Project = {
        id: docId,
        title: editingProject.title.trim(),
        category: editingProject.category.trim() || 'UI/UX',
        image: cleanMainImage,
        images: finalImages,
        ...(editingProject.imageWidth && editingProject.imageHeight
          ? { imageWidth: editingProject.imageWidth, imageHeight: editingProject.imageHeight }
          : {}),
        description: (editingProject.description || '').trim(),
        date: (editingProject.date || '').trim() || new Date().toISOString().split('T')[0],
        role: (editingProject.role || '').trim(),
        link: cleanLink,
        liveUrl: cleanLink,
        aspectRatio: editingProject.aspectRatio || '',
        draft: Boolean(editingProject.draft),
        isCollaboration: Boolean(editingProject.isCollaboration),
        collaborationPartner: (editingProject.collaborationPartner || '').trim(),
        collaborationLogo: persistedCollabLogo,
        collaborationText: (editingProject.collaborationText || '').trim(),
        ...(typeof editingProject.orderIndex === 'number' && Number.isFinite(editingProject.orderIndex)
          ? { orderIndex: editingProject.orderIndex }
          : {}),
        createdAt: editingProject.createdAt || nowMs,
        updatedAt: nowMs,
        isArchived: false,
        archiveFolderId: null,
      };

      const isNewProject = !projects.some((p) => p.id.toString() === docId);

      const savedResult = await saveProjectToBlob(savedProj, {
        baseUpdatedAt: editingBaseUpdatedAtRef.current,
      });
      setProjects(savedResult.items);

      // Jika kolaborasi aktif pada karya ini, langsung sinkronkan ke pengaturan Vercel Blob
      if (savedProj.isCollaboration) {
        const siteSettings = getStoredSettings();
        const partnerLogo = savedProj.collaborationLogo || siteSettings.collaboration?.partnerLogo || '';
        const partnerName = savedProj.collaborationPartner || siteSettings.collaboration?.partnerName || '';
        const collabText =
          savedProj.collaborationText !== undefined && savedProj.collaborationText !== ''
            ? savedProj.collaborationText
            : (siteSettings.collaboration?.collaborationText ?? '');

        const updatedSettings: SiteSettings = {
          ...siteSettings,
          collaboration: {
            ...siteSettings.collaboration,
            enabled: true,
            partnerName,
            partnerLogo,
            collaborationText: collabText,
            autoTagNewItems: Boolean(siteSettings.collaboration?.autoTagNewItems)
          },
          savedAt: Date.now()
        };
        await saveStoredSettings(updatedSettings);
      }

      // Lacak aktivitas kolaborator secara realtime jika sesi yang aktif adalah kolaborator
      try {
        const u = JSON.parse(sessionStorage.getItem('admin_auth_user') || '{}');
        if (u.role === 'collaborator') {
          recordCollaboratorActivity(
            isNewProject ? 'Menambahkan Karya Baru' : 'Memperbarui Karya',
            `Kolaborator ${isNewProject ? 'membuat' : 'memperbarui'} karya "${savedProj.title}" (Kategori: ${savedProj.category}).`,
            '/admin#portfolio'
          );
        }
      } catch {}

      const persistedProj = savedResult.item || savedProj;
      markSaved(persistedProj);
      setUploadError(null);

      if (isNewProject) {
        editingBaseUpdatedAtRef.current = undefined;
        setEditingProject(null);
        showToast("Karya baru berhasil diunggah & tampil di website!");
      } else {
        editingBaseUpdatedAtRef.current =
          typeof persistedProj.updatedAt === 'number' && persistedProj.updatedAt > 0
            ? persistedProj.updatedAt
            : savedProj.updatedAt;
        setEditingProject(persistedProj);
        showToast("Karya berhasil disimpan ke Vercel Blob & langsung tampil di web!");
      }
    } catch (err: any) {
      showToast(err?.message || "Gagal menyimpan karya ke Vercel Blob.", "error");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = (project: Project) => {
    setProjectToDelete(project);
  };

  const handleConfirmDelete = async () => {
    if (!projectToDelete) return;
    setIsDeleting(true);
    const docId = projectToDelete.id.toString();

    try {
      const updated = await deleteProjectFromBlob(docId);
      setProjects(updated);
      showToast(`"${projectToDelete.title || 'Karya'}" berhasil dihapus permanen dari Vercel Blob.`);

      // Lacak aktivitas penghapusan oleh kolaborator
      try {
        const u = JSON.parse(sessionStorage.getItem('admin_auth_user') || '{}');
        if (u.role === 'collaborator') {
          recordCollaboratorActivity(
            'Menghapus Karya',
            `Kolaborator menghapus karya "${projectToDelete.title || 'Tanpa Judul'}".`,
            '/admin#portfolio'
          );
        }
      } catch {}

      setProjectToDelete(null);
    } catch (err: any) {
      showToast(err?.message || `Gagal menghapus karya "${projectToDelete.title || ''}" dari Vercel Blob.`, "error");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleDraft = async (project: Project) => {
    const idStr = project.id.toString();
    if (togglingDraftIds[idStr]) return;
    setTogglingDraftIds((prev) => ({ ...prev, [idStr]: true }));
    const newDraftStatus = !project.draft;
    try {
      const updated = await patchProjectInBlob({
        id: idStr,
        updates: { draft: newDraftStatus },
      });
      setProjects(updated);
      showToast(newDraftStatus ? "Karya disembunyikan (Draft)." : "Karya ditampilkan (Publik).");
    } catch (err: any) {
      showToast(err?.message || "Gagal memperbarui status karya di Vercel Blob.", "error");
    } finally {
      setTogglingDraftIds((prev) => {
        const next = { ...prev };
        delete next[idStr];
        return next;
      });
    }
  };

  const createNew = () => {
    const siteSettings = getStoredSettings();
    const authSession = typeof window !== 'undefined' ? sessionStorage.getItem('admin_auth_user') : null;
    let isCollabUser = false;
    let collabPartner = '';
    let collabLogo = '';
    if (authSession) {
      try {
        const p = JSON.parse(authSession);
        if (p.role === 'collaborator') {
          isCollabUser = true;
          collabPartner = p.partnerName || '';
          collabLogo = p.partnerLogo || '';
        }
      } catch {}
    }

    resetSaveState();
    editingBaseUpdatedAtRef.current = undefined;
    setUploadError(null);

    // Saat menambahkan karya baru, toggle kolaborator selalu OFF secara default
    setEditingProject({
      id: Date.now().toString(),
      title: '',
      category: 'UI/UX',
      image: '',
      description: '',
      date: '',
      role: '',
      link: '',
      liveUrl: '',
      aspectRatio: '',
      draft: false,
      isCollaboration: false,
      collaborationPartner: collabPartner || siteSettings.collaboration?.partnerName || '',
      collaborationLogo: collabLogo || siteSettings.collaboration?.partnerLogo || '',
      collaborationText: siteSettings.collaboration?.collaborationText ?? ''
    });
  };

  const handleFetchLinkThumbnail = async (rawUrl?: string) => {
    if (!editingProject || fetchingLinkMeta) return;
    const candidate = sanitizeExternalProjectUrl(
      rawUrl !== undefined ? rawUrl : (editingProject.liveUrl || editingProject.link)
    );
    if (!candidate) {
      showToast('Masukkan link yang valid (diawali https:// atau http://).', 'error');
      return;
    }

    setFetchingLinkMeta(true);
    try {
      const resp = await fetch(`/api/social-preview?url=${encodeURIComponent(candidate)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data) {
        showToast('Gagal mengambil pratinjau dari link tersebut. Anda tetap bisa mengunggah thumbnail manual.', 'error');
        return;
      }

      const firstImage = Array.isArray(data.images) && data.images.length > 0
        ? (String(data.images[0]?.proxyUrl || data.images[0]?.url || '').trim())
        : '';
      const fetchedTitle = typeof data.title === 'string' ? data.title.trim() : '';
      const fetchedDesc = typeof data.caption === 'string' ? data.caption.trim() : '';

      setUploadError(null);
      setEditingProject((prev) => {
        if (!prev) return prev;
        const restImages = getGalleryImageList(prev).filter((u) => u !== firstImage);
        return {
          ...prev,
          link: candidate,
          liveUrl: candidate,
          ...(firstImage
            ? {
                image: firstImage,
                images: [firstImage, ...restImages],
                imageWidth: undefined,
                imageHeight: undefined,
              }
            : {}),
          ...(!prev.title.trim() && fetchedTitle ? { title: fetchedTitle } : {}),
          ...(!prev.description.trim() && fetchedDesc ? { description: fetchedDesc } : {}),
        };
      });

      if (firstImage) {
        showToast('Thumbnail dari link berhasil diambil!');
      } else {
        showToast(
          data.warning || 'Link tidak memiliki gambar pratinjau (og:image). Unggah thumbnail manual bila perlu.',
          'error'
        );
      }
    } catch {
      showToast('Tidak dapat terhubung ke server untuk mengambil thumbnail.', 'error');
    } finally {
      setFetchingLinkMeta(false);
    }
  };

  /**
   * 1. Validasi JPG, JPEG, PNG, WebP dan ukuran maksimal 5 MB sebelum diproses
   * 2. Konversi WebP max 1600px dengan kualitas adaptif (0.82 turun bertahap hingga < 300 KB)
   * 3. Upload ke Vercel Blob (portfolio/[timestamp]-[nama-file-asli].webp)
   * 4. Jangan simpan ke Firestore atau ubah karya lama jika upload gagal
   */
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !editingProject) return;

    const fileList = Array.from(files);
    setUploadError(null);

    // Validasi seluruh file sebelum diproses atau dikompres
    for (const file of fileList) {
      try {
        validatePortfolioImageFile(file);
      } catch (valErr: any) {
        const msg = valErr?.message || 'File tidak valid.';
        setUploadError(msg);
        showToast(msg, 'error');
        e.target.value = '';
        return;
      }
    }

    setUploading(true);

    try {
      const uploadedResults: Array<{
        url: string;
        width: number;
        height: number;
        fileName: string;
        processed: Awaited<ReturnType<typeof processAndAutoBlurImageBeforeUpload>>;
      }> = [];

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const prefixLabel = fileList.length > 1 ? `(${i + 1}/${fileList.length}) ` : '';
        const processed = await processAndAutoBlurImageBeforeUpload({
          file,
          context: 'portfolio',
          currentTitle: editingProject.title,
          onStage: (stage) => setUploadStatusText(`${prefixLabel}${stage}`),
        });

        const res = await uploadPortfolioImageToVercelBlob(processed.fileToUpload, (stage) => {
          setUploadStatusText(`${prefixLabel}${stage}`);
        });
        uploadedResults.push({
          url: res.url,
          width: res.width,
          height: res.height,
          fileName: file.name,
          processed,
        });
      }

      if (uploadedResults.length === 0) {
        throw new Error('Tidak ada URL gambar yang dikembalikan oleh server.');
      }

      const uploadedUrls = uploadedResults.map((r) => r.url);
      const primary = uploadedResults[0];

      setEditingProject((prev) => {
        if (!prev) return null;
        const prevGallery = getGalleryImageList(prev);
        const newUnique = uploadedUrls.filter((u) => !prevGallery.includes(u));
        const mergedImages = prevGallery.length > 0
          ? [...prevGallery, ...newUnique]
          : uploadedUrls;
        const keepExistingPrimary = prevGallery.length > 0;

        return {
          ...prev,
          image: mergedImages[0] || primary.url,
          images: mergedImages,
          imageWidth: keepExistingPrimary ? prev.imageWidth : primary.width,
          imageHeight: keepExistingPrimary ? prev.imageHeight : primary.height,
        };
      });

      // Terbitkan laporan AI (typo & auto-blur data sensitif saja, tanpa rekomendasi judul) ke Chatbot
      let totalBlurred = 0;
      let totalTypos = 0;
      uploadedResults.forEach((item, idx) => {
        const proc = item.processed;
        if (proc.analysis) {
          totalBlurred += proc.blurredCount;
          totalTypos += proc.analysis.typos.length;
          publishAdminAiReport({
            id: `port_${Date.now()}_${idx}`,
            timestamp: Date.now() + idx,
            section: 'portfolio',
            projectId: String(editingProject.id),
            fileName: item.fileName,
            uploadedUrl: item.url,
            previewDataUrl: proc.previewDataUrl,
            originalFile: proc.originalFile,
            blurredCount: proc.blurredCount,
            activeRegionIds: proc.analysis.sensitiveRegions.map((r) => r.id),
            analysis: proc.analysis,
          });
        } else if (proc.analysisError) {
          publishAdminAiError('portfolio', proc.analysisError, item.fileName);
        }
      });

      const toastNotes: string[] = [];
      if (totalBlurred > 0) toastNotes.push(`${totalBlurred} data sensitif di-blur otomatis`);
      if (totalTypos > 0) toastNotes.push(`${totalTypos} typo terdeteksi`);

      showToast(
        toastNotes.length > 0
          ? `Gambar diunggah (${toastNotes.join(', ')}).`
          : fileList.length === 1
          ? "Gambar WebP berhasil ditambahkan ke galeri! Geser urutan di bawah jika perlu, lalu klik Simpan."
          : `${uploadedResults.length} gambar WebP berhasil ditambahkan! Geser urutan Ke-1 s/d Terakhir di bawah lalu klik Simpan.`
      );
    } catch (err: any) {
      const realErrorMsg = err?.message || String(err) || 'Gagal mengunggah gambar karya.';
      console.error("Portfolio image upload error:", err);
      setUploadError(realErrorMsg);
      showToast(realErrorMsg, "error");
    } finally {
      setUploading(false);
      setUploadStatusText('');
      e.target.value = '';
    }
  };

  // --- Kontrol Urutan Multi-Gambar Karya (Ke-1, Ke-2, ..., Terakhir) ---
  const reorderProjectImages = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setEditingProject((prev) => {
      if (!prev) return null;
      const list = [...getGalleryImageList(prev)];
      if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      const coverChanged = fromIdx === 0 || toIdx === 0;
      return {
        ...prev,
        image: list[0] || '',
        images: list,
        ...(coverChanged ? { imageWidth: undefined, imageHeight: undefined } : {}),
      };
    });
  };

  const moveProjectImage = (idx: number, direction: 'left' | 'right') => {
    const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
    reorderProjectImages(idx, targetIdx);
  };

  const setPrimaryProjectImage = (idx: number) => {
    reorderProjectImages(idx, 0);
    showToast("Gambar dipindahkan menjadi Gambar Ke-1 (Tampil Utama).");
  };

  const removeProjectImageAt = (idx: number) => {
    setEditingProject((prev) => {
      if (!prev) return null;
      const list = [...getGalleryImageList(prev)];
      if (idx < 0 || idx >= list.length) return prev;
      list.splice(idx, 1);
      return {
        ...prev,
        image: list[0] || '',
        images: list,
        ...(idx === 0 ? { imageWidth: undefined, imageHeight: undefined } : {}),
      };
    });
  };

  const handleScanProjectWithAi = async (project: Project, targetImageUrl?: string) => {
    const pid = String(project.id);
    if (scanningProjectId || uploading) return;

    const gallery = getGalleryImageList(project);
    if (gallery.length === 0 && !targetImageUrl) {
      showToast('Karya ini belum memiliki gambar untuk dipindai.', 'error');
      return;
    }

    // Jika memiliki > 1 gambar dan user belum memilih gambar spesifik, tampilkan pemilih 1 gambar
    if (!targetImageUrl && gallery.length > 1) {
      setScanPickerProject(project);
      return;
    }

    const chosenImageUrl = targetImageUrl || gallery[0];
    setScanPickerProject(null);
    setScanningProjectId(pid);
    setScanningImageUrl(chosenImageUrl);
    if (editingProject && String(editingProject.id) === pid) {
      setUploadStatusText('AI sedang memindai 1 gambar terpilih (typo & data sensitif)...');
    }

    try {
      const res = await scanAndAutoBlurExistingProject({
        project,
        targetImageUrl: chosenImageUrl,
        autoSaveIfPersisted: true,
        onStage: (s) => setUploadStatusText(s),
      });

      const notes: string[] = [];
      if (res.totalBlurred > 0) notes.push(`${res.totalBlurred} data sensitif di-blur & diperbarui`);
      if (res.totalTypos > 0) notes.push(`${res.totalTypos} typo ditemukan`);
      showToast(
        notes.length > 0
          ? `Pemindaian 1 gambar selesai (${notes.join(', ')}).`
          : `Pemindaian 1 gambar selesai: gambar terpilih aman & rapi.`
      );
    } catch (err: any) {
      showToast(err?.message || 'Gagal memindai gambar dengan Asisten AI.', 'error');
    } finally {
      setScanningProjectId(null);
      setScanningImageUrl(null);
      setUploadStatusText('');
    }
  };

  const handleRecommendMetadata = async (
    target: 'title' | 'description',
    scope: 'single' | 'carousel',
    singleImageUrl?: string
  ) => {
    if (!editingProject) return;
    const gallery = getGalleryImageList(editingProject);
    const chosenUrls =
      scope === 'carousel' && gallery.length > 1
        ? gallery
        : singleImageUrl
        ? [singleImageUrl]
        : gallery.length > 0
        ? [gallery[0]]
        : [];

    if (target === 'title') {
      setLoadingTitleRec(true);
      setTitleRecError(null);
    } else {
      setLoadingDescRec(true);
      setDescRecError(null);
    }

    try {
      const result = await recommendWorkMetadata({
        target,
        scope,
        imageUrls: chosenUrls,
        currentTitle: editingProject.title,
        category: editingProject.category,
        role: editingProject.role,
        currentDescription: editingProject.description,
      });

      if (target === 'title') {
        setTitleRecResult(result);
        setIsTitleMenuExpanded(true);
      } else {
        setDescRecResult(result);
        setIsDescMenuExpanded(true);
      }
    } catch (err: any) {
      const msg = err?.message || 'Gagal meminta rekomendasi AI.';
      if (target === 'title') setTitleRecError(msg);
      else setDescRecError(msg);
    } finally {
      if (target === 'title') setLoadingTitleRec(false);
      else setLoadingDescRec(false);
    }
  };

  const handleAddGalleryUrl = async () => {
    const trimmed = newGalleryUrl.trim();
    if (!trimmed || !editingProject) return;
    if (trimmed.startsWith('blob:')) {
      showToast("URL blob sementara tidak valid.", "error");
      return;
    }
    setUploadError(null);
    setNewGalleryUrl('');

    let finalUrl = trimmed;
    try {
      setUploading(true);
      setUploadStatusText('AI memeriksa URL gambar (typo & data sensitif)...');
      const fetchedFile = await loadFileFromExistingImageUrl(trimmed);
      const processed = await processAndAutoBlurImageBeforeUpload({
        file: fetchedFile,
        context: 'portfolio',
        currentTitle: editingProject.title,
        onStage: (s) => setUploadStatusText(s),
      });
      if (processed.blurredCount > 0) {
        setUploadStatusText('Mengunggah gambar yang sudah di-blur otomatis ke Vercel Blob...');
        const uploaded = await uploadPortfolioImageToVercelBlob(processed.fileToUpload);
        finalUrl = uploaded.url;
      }
      if (processed.analysis) {
        publishAdminAiReport({
          id: `url_${Date.now()}`,
          timestamp: Date.now(),
          section: 'portfolio',
          projectId: String(editingProject.id),
          fileName: fetchedFile.name,
          uploadedUrl: finalUrl,
          previewDataUrl: processed.previewDataUrl,
          originalFile: processed.originalFile,
          blurredFile: processed.blurredCount > 0 ? processed.fileToUpload : undefined,
          blurredCount: processed.blurredCount,
          activeRegionIds: processed.analysis.sensitiveRegions.map((r) => r.id),
          analysis: processed.analysis,
        });
      }
    } catch {
      // Tetap lanjut menambahkan URL jika CORS eksternal tidak bisa diproxy
    } finally {
      setUploading(false);
      setUploadStatusText('');
    }

    setEditingProject((prev) => {
      if (!prev) return null;
      const list = getGalleryImageList(prev);
      if (list.includes(finalUrl)) {
        showToast("Gambar tersebut sudah ada di galeri karya ini.");
        return prev;
      }
      const next = [...list, finalUrl];
      return {
        ...prev,
        image: next[0] || finalUrl,
        images: next,
      };
    });
  };

  // --- Kontrol Tata Letak & Urutan Karya di Portofolio ---
  const handleSelectDefaultGrid = async (mode: 'grid-3' | 'grid-2') => {
    if (savingGridSetting || defaultPortfolioLayout === mode) return;
    setDefaultPortfolioLayout(mode);
    setSavingGridSetting(true);
    try {
      const currentSettings = getStoredSettings();
      const updated: SiteSettings = {
        ...currentSettings,
        defaultPortfolioLayout: mode,
        savedAt: Date.now(),
      };
      await saveStoredSettings(updated);
      try {
        localStorage.setItem('portfolio_layout_mode', mode);
        localStorage.removeItem('portfolio_layout_user_override');
      } catch {}
      window.dispatchEvent(new CustomEvent('portfolio_default_layout_updated', { detail: mode }));
      showToast(
        mode === 'grid-2'
          ? "Tata letak default web diatur ke 2 Kolom (Rasio Asli)."
          : "Tata letak default web diatur ke 3 Kolom."
      );
    } catch (err: any) {
      showToast(err?.message || "Gagal menyimpan tata letak kisi default.", "error");
    } finally {
      setSavingGridSetting(false);
    }
  };

  const reorderDraftProjects = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setLayoutDraftProjects((prev) => {
      const next = [...prev];
      if (fromIdx < 0 || fromIdx >= next.length || toIdx < 0 || toIdx >= next.length) return prev;
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setHasOrderChanges(true);
  };

  const moveDraftProjectById = (idStr: string, targetIdx: number) => {
    const currentIdx = layoutDraftProjects.findIndex((p) => String(p.id) === idStr);
    if (currentIdx === -1) return;
    reorderDraftProjects(currentIdx, targetIdx);
  };

  const handleSavePortfolioOrder = async () => {
    if (savingLayout) return;
    setSavingLayout(true);
    try {
      const orderedIds = layoutDraftProjects.map((p) => String(p.id));
      const updated = await reorderProjectsInBlob(orderedIds);
      setProjects(updated);
      setLayoutDraftProjects(updated);
      setHasOrderChanges(false);
      showToast("Urutan tata letak karya berhasil disimpan ke Cloud & langsung aktif di web!");
    } catch (err: any) {
      showToast(err?.message || "Gagal menyimpan urutan karya.", "error");
    } finally {
      setSavingLayout(false);
    }
  };

  const handleResetPortfolioOrder = async () => {
    if (savingLayout) return;
    setSavingLayout(true);
    try {
      const updated = await reorderProjectsInBlob(null);
      setProjects(updated);
      setLayoutDraftProjects(updated);
      setHasOrderChanges(false);
      showToast("Urutan karya dikembalikan ke urutan terbaru.");
    } catch (err: any) {
      showToast(err?.message || "Gagal mereset urutan karya.", "error");
    } finally {
      setSavingLayout(false);
    }
  };

  return (
    <div className="relative">
      {toast && (
        <div
          className={`fixed top-20 sm:top-24 left-1/2 -translate-x-1/2 z-[999] px-6 py-3 rounded-full text-xs font-bold flex items-center gap-2.5 shadow-2xl backdrop-blur-md border animate-fadeIn ${
            toast.type === 'error'
              ? 'bg-red-500/95 text-white border-red-400'
              : 'bg-zinc-900/95 text-white dark:bg-white/95 dark:text-black border-zinc-700/50 dark:border-zinc-300'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} className="text-emerald-400 dark:text-emerald-600 stroke-[3]" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {!editingProject && (
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 mb-4 md:mb-6">
          <div className="flex items-center gap-2.5">
            <h3 className="text-base md:text-lg font-semibold text-black dark:text-white">Daftar Karya (Cloud)</h3>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200/70 dark:border-zinc-700/70">
              {projects.length} Karya
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (!isLayoutMode) {
                  setLayoutDraftProjects(projects);
                  setHasOrderChanges(false);
                  setIsLayoutMode(true);
                } else {
                  setHasOrderChanges(false);
                  setLayoutDraftProjects(projects);
                  setIsLayoutMode(false);
                }
              }}
              className={`px-4 py-3 text-[10px] font-semibold flex items-center gap-2 transition-all rounded-2xl active:scale-95 cursor-pointer border ${
                isLayoutMode
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-black dark:text-white border-zinc-200 dark:border-zinc-800 hover:border-black dark:hover:border-white'
              }`}
            >
              <LayoutGrid size={15} />
              <span>{isLayoutMode ? 'Tutup Atur Tata Letak' : 'Atur Tata Letak'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsLayoutMode(false);
                createNew();
              }}
              className="bg-black text-white dark:bg-white dark:text-black px-6 py-3 text-[10px] font-semibold flex items-center gap-2 hover:opacity-80 transition-opacity rounded-2xl active:scale-95 cursor-pointer"
            >
              <Plus size={16} /> Tambah Karya Baru
            </button>
          </div>
        </div>
      )}

      {editingProject ? (
        <motion.form
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          onSubmit={handleSave}
          noValidate
          className="bg-zinc-50 dark:bg-[#050505] border border-zinc-200 dark:border-zinc-800 p-4 md:p-6 mb-6 rounded-2xl space-y-4 md:space-y-6 shadow-sm"
        >
          <div className="flex justify-between items-center border-b border-zinc-200 dark:border-zinc-800 pb-4">
            <h3 className="text-lg font-semibold text-black dark:text-white">
              Edit Karya
            </h3>
            <button
              type="button"
              onClick={() => {
                resetSaveState();
                editingBaseUpdatedAtRef.current = undefined;
                setEditingProject(null);
              }}
              className="text-black hover:text-black dark:text-zinc-400 dark:hover:text-zinc-500 transition-colors bg-white dark:bg-zinc-900 p-2 rounded-2xl cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8">
            <div className="space-y-6">
              <div ref={titleFieldRef} className="relative">
                <label className="text-[10px] font-bold text-black dark:text-zinc-400 mb-2 block">
                  Judul Karya
                </label>
                <input
                  type="text"
                  required
                  value={editingProject.title}
                  onFocus={() => setIsTitleInputActive(true)}
                  onClick={() => setIsTitleInputActive(true)}
                  onChange={e => setEditingProject({ ...editingProject, title: e.target.value })}
                  className="w-full bg-transparent border-b border-zinc-300 dark:border-zinc-800/50 py-3 text-sm focus:border-black dark:focus:border-sky-400 outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600"
                  placeholder="CONTOH: POSTER PAMERAN"
                />

                {/* Opsi Rekomendasi Judul hanya muncul saat kolom judul diklik */}
                {isTitleInputActive && (() => {
                  const galleryImgs = getGalleryImageList(editingProject);
                  const activeSlideUrl =
                    selectedSlideUrl && galleryImgs.includes(selectedSlideUrl)
                      ? selectedSlideUrl
                      : galleryImgs[0];
                  const activeSlideIdx = activeSlideUrl ? galleryImgs.indexOf(activeSlideUrl) : 0;

                  return (
                    <div className="mt-2.5 p-3 rounded-xl bg-white dark:bg-[#111115] border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={loadingTitleRec}
                          onClick={() => {
                            if (galleryImgs.length <= 1) {
                              setIsTitleMenuExpanded(true);
                              void handleRecommendMetadata('title', 'single', activeSlideUrl);
                            } else {
                              setIsTitleMenuExpanded((v) => !v);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-black text-[11px] font-semibold hover:opacity-85 transition-opacity cursor-pointer disabled:opacity-50"
                        >
                          {loadingTitleRec ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Sparkles size={12} />
                          )}
                          <span>Rekomendasi Judul AI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsTitleInputActive(false);
                            setIsTitleMenuExpanded(false);
                          }}
                          className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                          aria-label="Tutup opsi rekomendasi judul"
                        >
                          <X size={13} />
                        </button>
                      </div>

                      {isTitleMenuExpanded && galleryImgs.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-100 dark:border-zinc-800/80">
                          <button
                            type="button"
                            disabled={loadingTitleRec}
                            onClick={() => handleRecommendMetadata('title', 'single', activeSlideUrl)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-[10px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Dari 1 Gambar (Slide #{activeSlideIdx + 1})
                          </button>
                          <button
                            type="button"
                            disabled={loadingTitleRec}
                            onClick={() => handleRecommendMetadata('title', 'carousel')}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Dari Semua Gambar Carousel ({galleryImgs.length})
                          </button>
                        </div>
                      )}

                      {loadingTitleRec && (
                        <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <Loader2 size={12} className="animate-spin shrink-0" />
                          <span>Menganalisis karya &amp; menetapkan 1 judul paling cocok...</span>
                        </div>
                      )}

                      {titleRecError && (
                        <p className="text-[11px] text-red-600 dark:text-red-400">{titleRecError}</p>
                      )}

                      {!loadingTitleRec && titleRecResult?.bestTitle && (
                        <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                              Judul Paling Cocok ({titleRecResult.scope === 'carousel' ? 'Semua Carousel' : '1 Gambar'})
                            </span>
                          </div>
                          <p className="text-xs font-bold text-black dark:text-white">
                            {titleRecResult.bestTitle}
                          </p>
                          {titleRecResult.titleReason && (
                            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                              {titleRecResult.titleReason}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProject((prev) =>
                                prev ? { ...prev, title: titleRecResult.bestTitle! } : prev
                              );
                              setIsTitleMenuExpanded(false);
                              setIsTitleInputActive(false);
                              showToast(`Judul "${titleRecResult.bestTitle}" diterapkan.`);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-black text-white dark:bg-white dark:text-black text-[10px] font-semibold hover:opacity-85 cursor-pointer"
                          >
                            <Check size={11} />
                            <span>Terapkan Judul</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] font-bold text-black dark:text-zinc-400 mb-2 block">Kategori</label>
                  <input
                    type="text"
                    list="category-options"
                    value={editingProject.category}
                    onChange={e => setEditingProject({ ...editingProject, category: e.target.value })}
                    className="w-full bg-transparent border-b border-zinc-300 dark:border-zinc-800/50 py-3 text-sm focus:border-black dark:focus:border-sky-400 outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600"
                    placeholder="Pilih atau Ketik Kategori Baru"
                    required
                  />
                  <datalist id="category-options">
                    {Array.from(
                      new Set([
                        ...categories.filter((c) => c !== 'Semua'),
                        ...projects.map((p) => p.category),
                      ])
                    )
                      .filter(Boolean)
                      .map((c) => (
                        <option key={c as string} value={c as string} />
                      ))}
                  </datalist>
                </div>

                {editingProject.category === 'Postingan Instagram' && (
                  <div>
                    <label className="text-[10px] font-bold text-black dark:text-zinc-400 mb-2 block">Rasio Gambar (Instagram)</label>
                    <select
                      value={editingProject.aspectRatio || '1:1'}
                      onChange={e => setEditingProject({ ...editingProject, aspectRatio: e.target.value })}
                      className="w-full bg-transparent border-b border-zinc-300 dark:border-zinc-800/50 py-3 text-sm focus:border-black dark:focus:border-sky-400 outline-none transition-colors text-black dark:text-white"
                    >
                      <option value="1:1" className="bg-white dark:bg-[#0A0A0A] text-black dark:text-white">1:1 (Square)</option>
                      <option value="4:5" className="bg-white dark:bg-[#0A0A0A] text-black dark:text-white">4:5 (Portrait)</option>
                      <option value="16:9" className="bg-white dark:bg-[#0A0A0A] text-black dark:text-white">16:9 (Landscape)</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-bold text-black dark:text-zinc-400 mb-2 block">Tanggal</label>
                  <input
                    type="text"
                    value={editingProject.date || ''}
                    onChange={e => setEditingProject({ ...editingProject, date: e.target.value })}
                    className="w-full bg-transparent border-b border-zinc-300 dark:border-zinc-800/50 py-3 text-sm focus:border-black dark:focus:border-sky-400 outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600"
                    placeholder="2024"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-black dark:text-zinc-400 mb-2 block">Peran Anda</label>
                <input
                  type="text"
                  value={editingProject.role || ''}
                  onChange={e => setEditingProject({ ...editingProject, role: e.target.value })}
                  className="w-full bg-transparent border-b border-zinc-300 dark:border-zinc-800/50 py-3 text-sm focus:border-black dark:focus:border-sky-400 outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600"
                  placeholder="CONTOH: VISUAL DESIGNER"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="text-[10px] font-bold text-black dark:text-zinc-400 flex items-center gap-1.5">
                    <LinkIcon size={12} />
                    <span>
                      {isUndanganDigitalCategory(editingProject.category)
                        ? 'Link Undangan Digital'
                        : 'Link Karya / Tautan Eksternal (Opsional)'}
                    </span>
                  </label>
                  {getProjectExternalUrl(editingProject) && (
                    <a
                      href={getProjectExternalUrl(editingProject)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-black dark:hover:text-white transition-colors"
                    >
                      <ExternalLink size={11} />
                      <span>Tes Buka</span>
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={editingProject.liveUrl || editingProject.link || ''}
                    onChange={(e) => {
                      const nextUrl = e.target.value;
                      setEditingProject({
                        ...editingProject,
                        link: nextUrl,
                        liveUrl: nextUrl,
                      });
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text')?.trim();
                      if (pasted && !editingProject.image) {
                        const safe = sanitizeExternalProjectUrl(pasted);
                        if (safe) {
                          window.setTimeout(() => {
                            void handleFetchLinkThumbnail(safe);
                          }, 80);
                        }
                      }
                    }}
                    className="flex-1 min-w-0 bg-transparent border-b border-zinc-300 dark:border-zinc-800/50 py-3 text-sm focus:border-black dark:focus:border-sky-400 outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600"
                    placeholder={
                      isUndanganDigitalCategory(editingProject.category)
                        ? 'https://nama-undangan.domain.com/...'
                        : 'https://... (isi jika karya berupa link / web)'
                    }
                  />
                  <button
                    type="button"
                    onClick={() => void handleFetchLinkThumbnail()}
                    disabled={fetchingLinkMeta || !(editingProject.liveUrl || editingProject.link || '').trim()}
                    className="shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-black text-white dark:bg-white dark:text-black text-[11px] font-semibold hover:opacity-85 disabled:opacity-40 transition-all cursor-pointer"
                  >
                    {fetchingLinkMeta ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <LinkIcon size={13} />
                    )}
                    <span>{fetchingLinkMeta ? 'Mengambil...' : 'Ambil Thumbnail'}</span>
                  </button>
                </div>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                  {isUndanganDigitalCategory(editingProject.category)
                    ? 'Thumbnail akan diambil otomatis dari link undangan dan ditampilkan terpisah di section Undangan Digital dengan tombol "Lihat Undangan".'
                    : 'Karya yang memiliki link akan dipisahkan ke section khusus tautan di menu Karya.'}
                </p>
              </div>

            </div>

            <div className="h-full flex flex-col">
              <div className="flex justify-between items-center mb-2">
                <label className="text-[10px] font-bold text-black dark:text-zinc-400 block">
                  Gambar Karya (Otomatis WebP &lt; 300 KB)
                </label>
                {editingProject.image && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const allUrls = [editingProject.image, ...(editingProject.images || [])];
                          const count = await downloadGalleryInAdmin(editingProject.title || 'karya', allUrls);
                          showToast(count > 1 ? `${count} gambar karya berhasil diunduh.` : 'Gambar karya berhasil diunduh.');
                        } catch (err: any) {
                          showToast(err?.message || 'Gagal mengunduh gambar karya.', 'error');
                        }
                      }}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 text-[10px] font-semibold hover:underline cursor-pointer"
                    >
                      <Download size={12} />
                      <span>{(editingProject.images?.length || 0) > 1 ? `Unduh Semua (${editingProject.images!.length})` : 'Unduh Gambar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadError(null);
                        setEditingProject({
                          ...editingProject,
                          image: '',
                          images: [],
                          imageWidth: undefined,
                          imageHeight: undefined
                        });
                      }}
                      className="text-red-500 text-[10px] hover:underline cursor-pointer"
                    >
                      Hapus Gambar
                    </button>
                  </div>
                )}
              </div>
              <div
                className={`relative ${
                  editingProject.image && !uploading
                    ? 'w-fit max-w-full mx-auto'
                    : 'w-full flex-1 min-h-[200px]'
                } bg-zinc-100 dark:bg-zinc-900 border-2 border-dashed border-zinc-300 dark:border-zinc-800/50 hover:border-black dark:hover:border-sky-400 transition-colors rounded-2xl overflow-hidden flex flex-col items-center justify-center group cursor-pointer`}
              >
                <input
                  type="file"
                  multiple
                  accept="image/jpeg, image/png, image/webp, .jpg, .jpeg, .png, .webp"
                  onChange={handleImageUpload}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  disabled={uploading}
                />

                {uploading ? (
                  <div className="flex flex-col items-center text-black dark:text-white p-4 text-center">
                    <Loader2 size={32} className="animate-spin mb-3 text-orange-500" />
                    <span className="text-[10px] font-semibold">
                      {uploadStatusText || "Mengompres & Mengunggah Gambar..."}
                    </span>
                  </div>
                ) : editingProject.image ? (
                  <>
                    <img
                      src={resolveImageUrl(editingProject.image)}
                      alt="Preview"
                      width={editingProject.imageWidth || undefined}
                      height={editingProject.imageHeight || undefined}
                      onLoad={(e) => {
                        const nw = e.currentTarget.naturalWidth;
                        const nh = e.currentTarget.naturalHeight;
                        if (nw > 0 && nh > 0) {
                          setEditingProject((prev) =>
                            prev && (prev.imageWidth !== nw || prev.imageHeight !== nh)
                              ? { ...prev, imageWidth: nw, imageHeight: nh }
                              : prev
                          );
                        }
                      }}
                      className="w-auto max-w-full h-auto max-h-[420px] block"
                      onError={handleImageError}
                    />
                    <div className="absolute inset-0 bg-black/60 dark:bg-zinc-950/70 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col items-center justify-center z-0">
                      <Upload size={24} className="text-white mb-2 transform -translate-y-2 group-hover:translate-y-0 transition-transform" />
                      <span className="text-white text-[10px] font-semibold">Ganti Gambar</span>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center text-black dark:text-zinc-500 group-hover:text-black dark:group-hover:text-zinc-500 transition-colors text-center px-4">
                    <Upload size={28} className="mb-3 transform group-hover:-translate-y-1 transition-transform" />
                    <span className="text-[10px] font-semibold mb-1">Pilih Gambar dari Perangkat</span>
                    <span className="text-[9px] font-medium opacity-60">Mendukung JPG, JPEG, PNG, WEBP (Maks. 5 MB)</span>
                  </div>
                )}
              </div>
              {uploadError && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-[11px] font-medium flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p>{uploadError}</p>
                    <p className="text-[10px] opacity-80 mt-0.5">Klik area upload di atas untuk memilih dan mencoba upload ulang.</p>
                  </div>
                </div>
              )}
              <div className="mt-3">
                <label className="text-[9px] font-medium text-zinc-500 block mb-1">
                  URL Gambar Ke-1 (Utama):
                </label>
                <input
                  type="text"
                  placeholder="https://... atau /uploads/..."
                  value={editingProject.image && !editingProject.image.startsWith('data:') ? editingProject.image : ''}
                  onChange={e => {
                    const nextVal = e.target.value;
                    setUploadError(null);
                    setEditingProject((prev) => {
                      if (!prev) return null;
                      const rest = getGalleryImageList(prev).slice(1);
                      const nextImages = nextVal.trim() ? [nextVal, ...rest.filter((u) => u !== nextVal)] : rest;
                      return {
                        ...prev,
                        image: nextVal,
                        images: nextImages,
                        imageWidth: undefined,
                        imageHeight: undefined,
                      };
                    });
                  }}
                  className="w-full bg-transparent border-b border-zinc-300 dark:border-zinc-800/50 py-1.5 text-[10px] md:text-xs focus:border-black dark:focus:border-sky-400 outline-none transition-colors text-black dark:text-white placeholder-zinc-400"
                />
              </div>

              {(() => {
                const galleryImages = getGalleryImageList(editingProject);
                return (
                  <div className="mt-4 pt-3.5 border-t border-zinc-200/70 dark:border-zinc-800/70 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-black dark:text-white flex items-center gap-1.5">
                          <Images size={13} />
                          <span>Urutan Slide Gambar ({galleryImages.length})</span>
                        </span>
                        <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block mt-0.5">
                          {galleryImages.length > 1
                            ? 'Seret kartu atau gunakan tombol < / > untuk mengatur Gambar 1 (tampil utama) hingga terakhir.'
                            : 'Unggah atau tambahkan beberapa gambar untuk membuat galeri slide yang bisa digeser.'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {galleryImages.length > 0 && (() => {
                          const targetSlideUrl =
                            selectedSlideUrl && galleryImages.includes(selectedSlideUrl)
                              ? selectedSlideUrl
                              : galleryImages[0];
                          const targetSlideIdx = galleryImages.indexOf(targetSlideUrl);
                          return (
                            <button
                              type="button"
                              disabled={Boolean(scanningProjectId) || uploading}
                              onClick={() => handleScanProjectWithAi(editingProject, targetSlideUrl)}
                              className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-semibold transition-colors disabled:opacity-50"
                              title={`Analisis typo & blur otomatis data sensitif hanya pada Slide #${targetSlideIdx + 1}`}
                            >
                              {scanningProjectId === String(editingProject.id) &&
                              scanningImageUrl === targetSlideUrl ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <ScanSearch size={12} />
                              )}
                              <span>
                                {galleryImages.length > 1
                                  ? `Pindai Slide #${targetSlideIdx + 1}`
                                  : 'Pindai & Blur AI'}
                              </span>
                            </button>
                          );
                        })()}
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black text-white dark:bg-white dark:text-black text-[10px] font-semibold hover:opacity-85 transition-opacity shrink-0">
                          <Plus size={12} />
                          <span>Tambah Gambar</span>
                          <input
                            type="file"
                            multiple
                            accept="image/jpeg, image/png, image/webp, .jpg, .jpeg, .png, .webp"
                            onChange={handleImageUpload}
                            disabled={uploading}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {galleryImages.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {galleryImages.map((imgUrl, idx) => {
                          const isPrimary = idx === 0;
                          const isLast = idx === galleryImages.length - 1 && galleryImages.length > 1;
                          const isDragged = draggedImageIdx === idx;
                          const isDropTarget = dragOverImageIdx === idx && draggedImageIdx !== null && draggedImageIdx !== idx;
                          const isSelectedForScan =
                            (selectedSlideUrl && galleryImages.includes(selectedSlideUrl)
                              ? selectedSlideUrl
                              : galleryImages[0]) === imgUrl;

                          return (
                            <motion.div
                              key={imgUrl}
                              layout
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              draggable={!uploading}
                              onClick={() => setSelectedSlideUrl(imgUrl)}
                              onDragStart={() => setDraggedImageIdx(idx)}
                              onDragOver={(e) => {
                                e.preventDefault();
                                if (dragOverImageIdx !== idx) setDragOverImageIdx(idx);
                              }}
                              onDragLeave={() => {
                                if (dragOverImageIdx === idx) setDragOverImageIdx(null);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (draggedImageIdx !== null && draggedImageIdx !== idx) {
                                  reorderProjectImages(draggedImageIdx, idx);
                                }
                                setDraggedImageIdx(null);
                                setDragOverImageIdx(null);
                              }}
                              onDragEnd={() => {
                                setDraggedImageIdx(null);
                                setDragOverImageIdx(null);
                              }}
                              className={`relative rounded-xl border p-1.5 bg-white dark:bg-[#0D0D0F] transition-all select-none cursor-pointer ${
                                isDropTarget
                                  ? 'border-indigo-500 ring-2 ring-indigo-500/40 scale-[1.02]'
                                  : isSelectedForScan && galleryImages.length > 1
                                    ? 'border-indigo-500 dark:border-indigo-400 ring-1 ring-indigo-500/30'
                                    : isPrimary
                                      ? 'border-emerald-500/70 dark:border-emerald-500/60 shadow-xs'
                                      : 'border-zinc-200 dark:border-zinc-800'
                              } ${isDragged ? 'opacity-45 scale-95' : 'opacity-100'}`}
                            >
                              {/* Header Slot Urutan */}
                              <div className="flex items-center justify-between gap-1 mb-1.5 px-0.5">
                                <span
                                  className={`inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-md ${
                                    isPrimary
                                      ? 'bg-emerald-600 text-white'
                                      : isLast
                                        ? 'bg-zinc-800 text-white dark:bg-zinc-700'
                                        : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                                  }`}
                                >
                                  <GripVertical size={10} className="cursor-grab opacity-80" />
                                  <span>
                                    {isPrimary
                                      ? 'Ke-1 • Utama'
                                      : isLast
                                        ? `Ke-${idx + 1} • Terakhir`
                                        : `Ke-${idx + 1}`}
                                  </span>
                                </span>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeProjectImageAt(idx);
                                  }}
                                  title={`Hapus Gambar Ke-${idx + 1}`}
                                  className="p-1 rounded-md text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                                >
                                  <Trash size={11} />
                                </button>
                              </div>

                              {/* Thumbnail */}
                              <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-900 cursor-grab active:cursor-grabbing">
                                <img
                                  src={resolveImageUrl(imgUrl)}
                                  alt={`Gambar Ke-${idx + 1}`}
                                  className="w-full h-full object-cover pointer-events-none"
                                  onError={handleImageError}
                                />
                                <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={Boolean(scanningProjectId) || uploading}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedSlideUrl(imgUrl);
                                      void handleScanProjectWithAi(editingProject, imgUrl);
                                    }}
                                    title={`Pindai Hanya Gambar Ke-${idx + 1} (Typo & Auto-Blur)`}
                                    className="p-1 rounded-md bg-indigo-600/90 text-white hover:bg-indigo-700 transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    {scanningImageUrl === imgUrl ? (
                                      <Loader2 size={11} className="animate-spin" />
                                    ) : (
                                      <ScanSearch size={11} />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await downloadMediaInAdmin(imgUrl, `${editingProject.title || 'karya'}-${idx + 1}`);
                                        showToast(`Gambar Ke-${idx + 1} berhasil diunduh.`);
                                      } catch (err: any) {
                                        showToast(err?.message || 'Gagal mengunduh gambar.', 'error');
                                      }
                                    }}
                                    title={`Unduh Gambar Ke-${idx + 1}`}
                                    className="p-1 rounded-md bg-black/70 text-white hover:bg-black transition-colors cursor-pointer"
                                  >
                                    <Download size={11} />
                                  </button>
                                </div>
                              </div>

                              {/* Kontrol Geser Kiri / Kanan / Jadikan Ke-1 */}
                              <div className="flex items-center justify-between gap-1 mt-1.5">
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveProjectImage(idx, 'left')}
                                    title="Geser ke kiri (lebih awal)"
                                    className="p-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                                  >
                                    <ChevronLeft size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === galleryImages.length - 1}
                                    onClick={() => moveProjectImage(idx, 'right')}
                                    title="Geser ke kanan (lebih akhir)"
                                    className="p-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                                  >
                                    <ChevronRight size={12} />
                                  </button>
                                </div>

                                {!isPrimary ? (
                                  <button
                                    type="button"
                                    onClick={() => setPrimaryProjectImage(idx)}
                                    title="Jadikan Gambar Pertama (Tampil Utama)"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[9px] font-bold transition-colors cursor-pointer"
                                  >
                                    <Star size={10} />
                                    <span>Ke-1</span>
                                  </button>
                                ) : (
                                  <span className="text-[9px] font-semibold text-emerald-600 dark:text-emerald-400 px-1">
                                    Tampil Awal
                                  </span>
                                )}
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}

                    {/* Tambah URL Gambar Tambahan ke Urutan Terakhir */}
                    <div className="flex items-center gap-2 pt-1">
                      <div className="relative flex-1">
                        <LinkIcon size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                        <input
                          type="text"
                          value={newGalleryUrl}
                          onChange={(e) => setNewGalleryUrl(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddGalleryUrl();
                            }
                          }}
                          placeholder="Tambah URL gambar berikutnya (https://...)"
                          className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl pl-7 pr-3 py-1.5 text-[10px] md:text-xs text-black dark:text-white placeholder-zinc-400 focus:outline-none focus:border-black dark:focus:border-sky-400"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddGalleryUrl}
                        disabled={!newGalleryUrl.trim()}
                        className="px-3 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black text-[10px] font-semibold transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        + Tambah
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          <div ref={descFieldRef} className="relative">
            <label className="text-[10px] font-bold text-black dark:text-zinc-400 mb-2 block">
              Deskripsi Karya
            </label>
            <textarea
              placeholder="CERITAKAN TENTANG PROYEK INI, LATAR BELAKANG, ATAU PROSES DESAINNYA..."
              rows={5}
              value={editingProject.description}
              onFocus={() => setIsDescInputActive(true)}
              onClick={() => setIsDescInputActive(true)}
              onChange={e => setEditingProject({ ...editingProject, description: e.target.value })}
              className="w-full bg-transparent border-b border-zinc-300 dark:border-zinc-800/50 py-3 text-sm focus:border-black dark:focus:border-sky-400 outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 resize-y leading-relaxed font-medium"
            />

            {/* Opsi Rekomendasi Deskripsi AI saat kolom deskripsi diklik */}
            {isDescInputActive && (() => {
              const galleryImgs = getGalleryImageList(editingProject);
              const activeSlideUrl =
                selectedSlideUrl && galleryImgs.includes(selectedSlideUrl)
                  ? selectedSlideUrl
                  : galleryImgs[0];
              const activeSlideIdx = activeSlideUrl ? galleryImgs.indexOf(activeSlideUrl) : 0;

              return (
                <div className="mt-2.5 p-3 rounded-xl bg-white dark:bg-[#111115] border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={loadingDescRec}
                      onClick={() => {
                        if (galleryImgs.length <= 1) {
                          setIsDescMenuExpanded(true);
                          void handleRecommendMetadata('description', 'single', activeSlideUrl);
                        } else {
                          setIsDescMenuExpanded((v) => !v);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-black text-[11px] font-semibold hover:opacity-85 transition-opacity cursor-pointer disabled:opacity-50"
                    >
                      {loadingDescRec ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Sparkles size={12} />
                      )}
                      <span>Rekomendasi Deskripsi AI</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsDescInputActive(false);
                        setIsDescMenuExpanded(false);
                      }}
                      className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                      aria-label="Tutup opsi rekomendasi deskripsi"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  {isDescMenuExpanded && galleryImgs.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-100 dark:border-zinc-800/80">
                      <button
                        type="button"
                        disabled={loadingDescRec}
                        onClick={() => handleRecommendMetadata('description', 'single', activeSlideUrl)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-[10px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Dari 1 Gambar (Slide #{activeSlideIdx + 1})
                      </button>
                      <button
                        type="button"
                        disabled={loadingDescRec}
                        onClick={() => handleRecommendMetadata('description', 'carousel')}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Dari Semua Gambar Carousel ({galleryImgs.length})
                      </button>
                    </div>
                  )}

                  {loadingDescRec && (
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <Loader2 size={12} className="animate-spin shrink-0" />
                      <span>Menyusun rekomendasi deskripsi karya...</span>
                    </div>
                  )}

                  {descRecError && (
                    <p className="text-[11px] text-red-600 dark:text-red-400">{descRecError}</p>
                  )}

                  {!loadingDescRec && descRecResult?.recommendedDescription && (
                    <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 space-y-2">
                      <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 block">
                        Rekomendasi Deskripsi ({descRecResult.scope === 'carousel' ? 'Semua Carousel' : '1 Gambar'})
                      </span>
                      <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                        {descRecResult.recommendedDescription}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProject((prev) =>
                              prev
                                ? { ...prev, description: descRecResult.recommendedDescription! }
                                : prev
                            );
                            setIsDescMenuExpanded(false);
                            setIsDescInputActive(false);
                            showToast('Deskripsi karya diterapkan.');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-black text-white dark:bg-white dark:text-black text-[10px] font-semibold hover:opacity-85 cursor-pointer"
                        >
                          <Check size={11} />
                          <span>Terapkan Deskripsi</span>
                        </button>
                        <button
                          type="button"
                          disabled={loadingDescRec}
                          onClick={() =>
                            handleRecommendMetadata(
                              'description',
                              descRecResult.scope,
                              activeSlideUrl
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-[10px] font-semibold hover:bg-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
                        >
                          Buat Ulang
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* FITUR KOLABORASI KARYA */}
          <div className="p-4 sm:p-5 rounded-2xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200/80 dark:border-zinc-800/80 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                  <Handshake size={18} />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-black dark:text-white">
                    Tandai Sebagai Karya Kolaborasi
                  </h4>
                  <p className="text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400">
                    Menampilkan teks kolaborasi & logo mitra di bagian bawah deskripsi saat karya ini diklik.
                  </p>
                </div>
              </div>

              {/* Toggle Kolaborasi Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={editingProject.isCollaboration}
                onClick={() => {
                  const nextState = !editingProject.isCollaboration;
                  const siteSettings = getStoredSettings();
                  setEditingProject({
                    ...editingProject,
                    isCollaboration: nextState,
                    collaborationPartner: editingProject.collaborationPartner || (nextState ? siteSettings.collaboration?.partnerName || '' : ''),
                    collaborationLogo: editingProject.collaborationLogo || (nextState ? siteSettings.collaboration?.partnerLogo || '' : ''),
                    collaborationText: editingProject.collaborationText ?? (nextState ? siteSettings.collaboration?.collaborationText ?? '' : '')
                  });
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  editingProject.isCollaboration ? 'bg-indigo-600' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    editingProject.isCollaboration ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {editingProject.isCollaboration && (
              <div className="pt-3 border-t border-zinc-200/70 dark:border-zinc-800/70 grid grid-cols-1 sm:grid-cols-2 gap-3.5 animate-fadeIn">
                <div>
                  <label className="text-[10px] font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Nama Mitra Kolaborasi
                  </label>
                  <input
                    type="text"
                    value={editingProject.collaborationPartner || ''}
                    onChange={e => setEditingProject({ ...editingProject, collaborationPartner: e.target.value })}
                    placeholder="Contoh: Brand Partner, Studio Kreatif"
                    className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Teks / Label Kolaborasi
                  </label>
                  <input
                    type="text"
                    value={editingProject.collaborationText ?? ''}
                    onChange={e => setEditingProject({ ...editingProject, collaborationText: e.target.value })}
                    placeholder="Opsional (kosongkan jika tanpa label)"
                    className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Logo Mitra Kolaborasi (URL / Unggah Gambar)
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {editingProject.collaborationLogo && (
                      <img
                        src={resolveImageUrl(editingProject.collaborationLogo)}
                        alt="Logo Kolaborasi"
                        className="h-9 w-auto max-w-[80px] object-contain rounded-lg border border-zinc-200 dark:border-zinc-700 p-1 bg-white dark:bg-zinc-900 shrink-0"
                        onError={handleImageError}
                      />
                    )}
                    <input
                      type="text"
                      value={editingProject.collaborationLogo || ''}
                      onChange={e => setEditingProject({ ...editingProject, collaborationLogo: e.target.value })}
                      placeholder="Masukkan URL logo atau unggah file..."
                      className="flex-1 min-w-[180px] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                    />
                    <label className="cursor-pointer px-3 py-2 text-[10px] font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shrink-0 flex items-center gap-1.5 transition-colors active:scale-95 shadow-xs">
                      <Upload size={12} />
                      <span>Upload Logo</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            setUploadStatusText("Mengunggah logo mitra...");
                            const url = await compressAndUpload(file, 'collaboration', 600, 0.85);
                            setEditingProject(prev => prev ? { ...prev, collaborationLogo: url } : null);
                            showToast("Logo kolaborasi berhasil diunggah!");
                          } catch (err: any) {
                            showToast("Gagal mengunggah logo mitra", "error");
                          } finally {
                            e.target.value = '';
                          }
                        }}
                      />
                    </label>
                    {getStoredSettings().collaboration?.partnerLogo && editingProject.collaborationLogo !== getStoredSettings().collaboration?.partnerLogo && (
                      <button
                        type="button"
                        onClick={() => {
                          const logo = getStoredSettings().collaboration?.partnerLogo || '';
                          const partner = getStoredSettings().collaboration?.partnerName || '';
                          setEditingProject({
                            ...editingProject,
                            collaborationLogo: logo,
                            collaborationPartner: editingProject.collaborationPartner || partner
                          });
                        }}
                        className="px-3 py-2 text-[10px] font-semibold rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-black dark:text-white shrink-0 transition-colors cursor-pointer"
                      >
                        Gunakan Logo Global
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Tombol Simpan & Status Indikator Terintegrasi */}
          <div className="flex justify-end items-center gap-3 pt-4">
            <button
              type="button"
              onClick={() => {
                resetSaveState();
                editingBaseUpdatedAtRef.current = undefined;
                setEditingProject(null);
              }}
              className="bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 px-6 py-4 text-[10px] font-semibold hover:opacity-80 transition-opacity rounded-2xl active:scale-95 cursor-pointer"
            >
              {isSaved ? 'Tutup' : 'Batal'}
            </button>
            <button
              type="submit"
              disabled={uploading || saving || isSaved}
              className="bg-black text-white dark:bg-white dark:text-black px-8 py-4 text-[10px] font-semibold hover:opacity-80 transition-opacity rounded-2xl active:scale-95 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{uploadStatusText || "Mengunggah Gambar..."}</span>
                </>
              ) : saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Menyimpan Data...</span>
                </>
              ) : isSaved ? (
                <>
                  <Check size={16} />
                  <span>Tersimpan</span>
                </>
              ) : (
                <>
                  <Check size={16} />
                  <span>Simpan ke Cloud Database</span>
                </>
              )}
            </button>
          </div>
        </motion.form>
      ) : isLayoutMode ? (
        <div className="space-y-5 animate-fadeIn">
          {/* Panel Pengaturan Tata Letak Kisi Website */}
          <div className="bg-zinc-50 dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-black dark:text-white">
                  Tata Letak Kisi Halaman Portofolio
                </h4>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Pilih tampilan kisi default saat pengunjung pertama kali membuka portofolio Anda.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 shrink-0">
                <button
                  type="button"
                  disabled={savingGridSetting}
                  onClick={() => handleSelectDefaultGrid('grid-3')}
                  className={`px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    defaultPortfolioLayout === 'grid-3'
                      ? 'bg-black text-white dark:bg-white dark:text-black border-transparent shadow-sm'
                      : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                  }`}
                >
                  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                    <rect x="2" y="3" width="4.5" height="14" rx="1.2" />
                    <rect x="7.75" y="3" width="4.5" height="14" rx="1.2" />
                    <rect x="13.5" y="3" width="4.5" height="14" rx="1.2" />
                  </svg>
                  <div>
                    <div className="text-[11px] font-bold leading-tight">3 Kolom</div>
                    <div className="text-[9px] opacity-75">Standar Masonry</div>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={savingGridSetting}
                  onClick={() => handleSelectDefaultGrid('grid-2')}
                  className={`px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    defaultPortfolioLayout === 'grid-2'
                      ? 'bg-black text-white dark:bg-white dark:text-black border-transparent shadow-sm'
                      : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                  }`}
                >
                  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                    <rect x="2.5" y="3" width="6.8" height="14" rx="1.5" />
                    <rect x="10.7" y="3" width="6.8" height="14" rx="1.5" />
                  </svg>
                  <div>
                    <div className="text-[11px] font-bold leading-tight">2 Kolom</div>
                    <div className="text-[9px] opacity-75">Kiri & Kanan Besar</div>
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Panel Susunan & Urutan Karya */}
          <div className="bg-zinc-50 dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-black dark:text-white">
                  Urutan Tampilan Karya ({layoutDraftProjects.length} Karya)
                </h4>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Seret kartu karya atau gunakan panah / pemilih posisi untuk mengatur karya #1 hingga terakhir. Karya dengan banyak gambar juga dapat diedit urutannya langsung dari sini.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingLayout}
                  onClick={handleResetPortfolioOrder}
                  className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-black dark:hover:text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw size={13} />
                  <span>Reset Terbaru</span>
                </button>
                <button
                  type="button"
                  disabled={savingLayout || !hasOrderChanges}
                  onClick={handleSavePortfolioOrder}
                  className={`px-4 py-2.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    hasOrderChanges
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-md'
                      : 'bg-black text-white dark:bg-white dark:text-black'
                  }`}
                >
                  {savingLayout ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{savingLayout ? 'Menyimpan...' : hasOrderChanges ? 'Simpan Urutan Karya*' : 'Urutan Tersimpan'}</span>
                </button>
              </div>
            </div>

            {layoutDraftProjects.length === 0 ? (
              <div className="p-8 text-center text-zinc-500 font-semibold text-xs">
                Belum ada karya untuk disusun.
              </div>
            ) : (
              <div
                className={`grid gap-3.5 ${
                  defaultPortfolioLayout === 'grid-2'
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {layoutDraftProjects.map((project, idx) => {
                  const pId = String(project.id);
                  const galleryCount = getGalleryImageList(project).length;
                  const isDragged = draggedProjectId === pId;
                  const isDropTarget = dragOverProjectId === pId && draggedProjectId !== null && draggedProjectId !== pId;

                  return (
                    <motion.div
                      key={pId}
                      layout
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      draggable
                      onDragStart={() => setDraggedProjectId(pId)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverProjectId !== pId) setDragOverProjectId(pId);
                      }}
                      onDragLeave={() => {
                        if (dragOverProjectId === pId) setDragOverProjectId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggedProjectId && draggedProjectId !== pId) {
                          const fromIdx = layoutDraftProjects.findIndex((p) => String(p.id) === draggedProjectId);
                          const toIdx = layoutDraftProjects.findIndex((p) => String(p.id) === pId);
                          if (fromIdx !== -1 && toIdx !== -1) {
                            reorderDraftProjects(fromIdx, toIdx);
                          }
                        }
                        setDraggedProjectId(null);
                        setDragOverProjectId(null);
                      }}
                      onDragEnd={() => {
                        setDraggedProjectId(null);
                        setDragOverProjectId(null);
                      }}
                      className={`bg-white dark:bg-[#111114] border rounded-2xl p-3 space-y-2.5 transition-all select-none ${
                        isDropTarget
                          ? 'border-indigo-500 ring-2 ring-indigo-500/40 scale-[1.01]'
                          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                      } ${isDragged ? 'opacity-45 scale-95' : 'opacity-100'}`}
                    >
                      {/* Top Header: Posisi # & Badges */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black text-white dark:bg-white dark:text-black text-[10px] font-bold cursor-grab active:cursor-grabbing">
                            <GripVertical size={11} />
                            <span>#{idx + 1}</span>
                          </span>
                          {project.draft ? (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 text-[9px] font-bold uppercase">
                              Draft
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 text-[9px] font-bold uppercase">
                              Publik
                            </span>
                          )}
                          {galleryCount > 1 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 text-[9px] font-bold">
                              <Images size={10} />
                              <span>{galleryCount} Foto</span>
                            </span>
                          )}
                        </div>

                        <select
                          aria-label={`Posisi karya ${project.title}`}
                          value={idx}
                          onChange={(e) => moveDraftProjectById(pId, Number(e.target.value))}
                          className="bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 text-[10px] font-semibold text-black dark:text-white cursor-pointer"
                        >
                          {layoutDraftProjects.map((_, posIdx) => (
                            <option key={posIdx} value={posIdx}>
                              Posisi #{posIdx + 1}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Preview Gambar */}
                      <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-900 cursor-grab active:cursor-grabbing">
                        <img
                          src={resolveImageUrl(project.image)}
                          alt={project.title}
                          loading="lazy"
                          className="w-full h-full object-cover pointer-events-none"
                          onError={handleImageError}
                        />
                      </div>

                      {/* Judul & Kategori */}
                      <div className="min-w-0">
                        <h5 className="text-xs font-bold text-black dark:text-white truncate" title={project.title}>
                          {project.title}
                        </h5>
                        <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block truncate">
                          {project.category}
                        </span>
                      </div>

                      {/* Tombol Aksi Geser & Atur Slide */}
                      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-zinc-100 dark:border-zinc-800/80">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => reorderDraftProjects(idx, idx - 1)}
                            title="Geser Lebih Awal"
                            className="p-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === layoutDraftProjects.length - 1}
                            onClick={() => reorderDraftProjects(idx, idx + 1)}
                            title="Geser Lebih Akhir"
                            className="p-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                          >
                            <ArrowDown size={12} />
                          </button>
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => reorderDraftProjects(idx, 0)}
                              title="Jadikan Karya Pertama (#1)"
                              className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[10px] font-bold transition-colors cursor-pointer"
                            >
                              Ke #1
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            resetSaveState();
                            editingBaseUpdatedAtRef.current =
                              typeof project.updatedAt === 'number' && project.updatedAt > 0
                                ? project.updatedAt
                                : undefined;
                            setUploadError(null);
                            setEditingProject(project);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black text-[10px] font-semibold text-black dark:text-white transition-colors inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit size={11} />
                          <span>{galleryCount > 1 ? 'Atur Slide' : 'Edit'}</span>
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Mobile Card View (md:hidden) */}
          <div className="md:hidden space-y-3">
            {projects.map((project, index) => (
              <div 
                key={project.id}
                className="bg-white dark:bg-[#101010] border border-zinc-200/80 dark:border-zinc-800 p-3.5 rounded-2xl shadow-xs space-y-3"
              >
                <div className="flex items-start gap-3">
                  {/* Thumbnail */}
                  <div className="max-w-[88px] sm:max-w-[96px] bg-zinc-100 dark:bg-zinc-800 rounded-xl overflow-hidden shrink-0 border border-zinc-200/60 dark:border-zinc-700/60 inline-flex items-center justify-center">
                    <img
                      src={resolveImageUrl(project.image)}
                      alt={project.title}
                      width={project.imageWidth || undefined}
                      height={project.imageHeight || undefined}
                      loading="lazy"
                      decoding="async"
                      className="w-auto max-w-[88px] sm:max-w-[96px] h-auto max-h-24 block"
                      onError={handleImageError}
                    />
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-black text-white dark:bg-white dark:text-black">
                        #{index + 1}
                      </span>
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                        {project.category}
                      </span>
                      {getGalleryImageList(project).length > 1 && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 inline-flex items-center gap-1">
                          <Images size={10} /> {getGalleryImageList(project).length} Foto
                        </span>
                      )}
                      {project.draft ? (
                        <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
                          Draft
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                          Publik
                        </span>
                      )}
                      {project.isCollaboration && (
                        <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400 flex items-center gap-1">
                          <Handshake size={10} /> Mitra
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-black dark:text-white leading-snug line-clamp-2">
                      {project.title}
                    </h4>
                    {project.date && (
                      <span className="text-[10px] text-zinc-400 font-mono block mt-0.5">{project.date}</span>
                    )}
                  </div>
                </div>

                {/* Mobile Action Buttons Bar */}
                <div className="pt-2.5 border-t border-zinc-100 dark:border-zinc-800/60 grid grid-cols-6 gap-1">
                  <button
                    type="button"
                    disabled={Boolean(scanningProjectId)}
                    onClick={() => handleScanProjectWithAi(project)}
                    className="flex items-center justify-center gap-1 py-2.5 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white rounded-xl text-xs font-semibold transition-all active:scale-95 disabled:opacity-50"
                    title="Analisis Typo & Auto-Blur AI"
                  >
                    {scanningProjectId === String(project.id) ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <ScanSearch size={13} />
                    )}
                    <span className="text-[10px]">AI</span>
                  </button>
                  <button
                    onClick={() => {
                      resetSaveState();
                      editingBaseUpdatedAtRef.current =
                        typeof project.updatedAt === 'number' && project.updatedAt > 0
                          ? project.updatedAt
                          : undefined;
                      setUploadError(null);
                      setEditingProject(project);
                    }}
                    className="flex items-center justify-center gap-1 py-2.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black rounded-xl text-xs font-semibold text-black dark:text-white transition-all active:scale-95"
                    title="Edit Karya"
                  >
                    <Edit size={13} />
                    <span className="text-[10px]">Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const count = await downloadGalleryInAdmin(project.title || 'karya', [project.image, ...(project.images || [])]);
                        showToast(count > 1 ? `${count} gambar "${project.title}" berhasil diunduh.` : `Gambar "${project.title}" berhasil diunduh.`);
                      } catch (err: any) {
                        showToast(err?.message || 'Gagal mengunduh karya.', 'error');
                      }
                    }}
                    className="flex items-center justify-center gap-1 py-2.5 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white rounded-xl text-xs font-semibold transition-all active:scale-95"
                    title="Unduh Karya (Admin)"
                  >
                    <Download size={13} />
                    <span className="text-[10px]">Unduh</span>
                  </button>
                  <button
                    onClick={() => setArchiveItemId(project.id.toString())}
                    className="flex items-center justify-center gap-1 py-2.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-blue-600 hover:text-white rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-300 transition-all active:scale-95"
                    title="Arsipkan"
                  >
                    <Archive size={13} />
                    <span className="text-[10px]">Arsip</span>
                  </button>
                  <button
                    disabled={Boolean(togglingDraftIds[project.id.toString()])}
                    onClick={() => handleToggleDraft(project)}
                    className={`flex items-center justify-center gap-1 py-2.5 rounded-xl text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 ${
                      project.draft
                        ? 'bg-zinc-800 text-white dark:bg-zinc-700'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                    title={project.draft ? 'Publikasikan' : 'Jadikan Draft'}
                  >
                    {project.draft ? <EyeOff size={13} /> : <Eye size={13} />}
                    <span className="text-[10px]">{project.draft ? 'Publik' : 'Draft'}</span>
                  </button>
                  <button
                    onClick={() => handleDelete(project)}
                    className="flex items-center justify-center gap-1 py-2.5 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white rounded-xl text-xs font-semibold transition-all active:scale-95"
                    title="Hapus"
                  >
                    <Trash size={13} />
                    <span className="text-[10px]">Hapus</span>
                  </button>
                </div>
              </div>
            ))}
            {projects.length === 0 && (
              <div className="p-8 text-center text-zinc-500 font-bold bg-zinc-50 dark:bg-zinc-900/40 rounded-2xl border border-zinc-200/60 dark:border-zinc-800/60 text-xs">
                Belum ada karya di Cloud.
              </div>
            )}
          </div>

          {/* Desktop Table View (hidden on mobile) */}
          <div className="hidden md:block bg-white dark:bg-[#050505] border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-x-auto shadow-sm">
            <table className="w-full min-w-[700px] text-left text-xs text-black dark:text-white">
              <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="p-4 md:p-5 font-semibold">Pratinjau</th>
                  <th className="p-4 md:p-5 font-semibold">Judul</th>
                  <th className="p-4 md:p-5 font-semibold">Kategori</th>
                  <th className="p-4 md:p-5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project, index) => (
                  <tr
                    key={project.id}
                    className="border-b border-zinc-100 dark:border-zinc-800 last:border-0 hover:bg-zinc-50 dark:hover:bg-[#111111]/50 transition-colors group"
                  >
                    <td className="p-4 md:p-5">
                      <div className="inline-flex items-center justify-center max-w-[88px] bg-zinc-200 dark:bg-zinc-800 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700">
                        <img
                          src={resolveImageUrl(project.image)}
                          alt={project.title}
                          width={project.imageWidth || undefined}
                          height={project.imageHeight || undefined}
                          loading="lazy"
                          decoding="async"
                          className="w-auto max-w-[88px] h-auto max-h-24 block"
                          onError={handleImageError}
                        />
                      </div>
                    </td>
                    <td className="p-4 md:p-5 font-bold truncate max-w-[280px]" title={project.title}>
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 shrink-0">
                          #{index + 1}
                        </span>
                        <span className="truncate">{project.title}</span>
                        {getGalleryImageList(project).length > 1 && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 font-semibold shrink-0 inline-flex items-center gap-1">
                            <Images size={10} /> {getGalleryImageList(project).length}
                          </span>
                        )}
                        {project.isCollaboration && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 font-semibold uppercase shrink-0">
                            Mitra
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4 md:p-5 text-zinc-600 dark:text-zinc-400">{project.category}</td>
                    <td className="p-4 md:p-5 flex justify-end gap-2 items-center">
                      <button
                        type="button"
                        disabled={Boolean(scanningProjectId)}
                        onClick={() => handleScanProjectWithAi(project)}
                        className="w-9 h-9 flex items-center justify-center bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600 hover:text-white rounded-xl transition-all active:scale-95 cursor-pointer shadow-2xs disabled:opacity-50"
                        title="Analisis Typo & Auto-Blur Data Sensitif (AI)"
                      >
                        {scanningProjectId === String(project.id) ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <ScanSearch size={14} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const count = await downloadGalleryInAdmin(project.title || 'karya', [project.image, ...(project.images || [])]);
                            showToast(count > 1 ? `${count} gambar "${project.title}" berhasil diunduh.` : `Gambar "${project.title}" berhasil diunduh.`);
                          } catch (err: any) {
                            showToast(err?.message || 'Gagal mengunduh karya.', 'error');
                          }
                        }}
                        className="w-9 h-9 flex items-center justify-center bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white rounded-xl transition-all active:scale-95 cursor-pointer shadow-2xs"
                        title="Unduh Gambar Karya (Admin)"
                      >
                        <Download size={14} />
                      </button>
                      <button
                        onClick={() => {
                          resetSaveState();
                          editingBaseUpdatedAtRef.current =
                            typeof project.updatedAt === 'number' && project.updatedAt > 0
                              ? project.updatedAt
                              : undefined;
                          setUploadError(null);
                          setEditingProject(project);
                        }}
                        className="w-9 h-9 flex items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-black dark:text-zinc-300 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black rounded-xl transition-all active:scale-95 cursor-pointer shadow-2xs"
                        title="Edit"
                      >
                        <Edit size={14} />
                      </button>
                      <button
                        onClick={() => setArchiveItemId(project.id.toString())}
                        className="w-9 h-9 flex items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-black dark:text-zinc-300 hover:bg-blue-600 hover:text-white rounded-xl transition-all active:scale-95 cursor-pointer shadow-2xs"
                        title="Arsipkan"
                      >
                        <Archive size={14} />
                      </button>
                      <button
                        disabled={Boolean(togglingDraftIds[project.id.toString()])}
                        onClick={() => handleToggleDraft(project)}
                        className={`w-9 h-9 flex items-center justify-center rounded-xl transition-all active:scale-95 cursor-pointer shadow-2xs disabled:opacity-50 ${
                          project.draft
                            ? 'bg-zinc-800 text-white dark:bg-zinc-700'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-black dark:text-zinc-300 hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black'
                        }`}
                        title={project.draft ? 'Publikasikan' : 'Jadikan Draft'}
                      >
                        {project.draft ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button
                        onClick={() => handleDelete(project)}
                        className="w-9 h-9 flex items-center justify-center bg-red-50 dark:bg-red-900/20 text-red-500 dark:text-red-400 hover:bg-red-500 hover:text-white rounded-xl transition-all active:scale-95 cursor-pointer shadow-2xs"
                        title="Hapus"
                      >
                        <Trash size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {projects.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-12 text-center text-zinc-500 font-bold">
                      Belum ada karya di Cloud.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ArchiveMoveModal
        isOpen={!!archiveItemId}
        onClose={() => setArchiveItemId(null)}
        onSuccess={() => {
          const updated = projects.filter(p => p.id.toString() !== archiveItemId);
          setProjects(updated);
          saveStoredProjects(updated);
          showToast("Karya berhasil dipindahkan ke arsip!");
        }}
        itemType="projects"
        itemId={archiveItemId || ''}
      />

      <ConfirmModal
        isOpen={!!projectToDelete}
        title="Hapus Karya Desain?"
        message={`Apakah Anda yakin ingin menghapus karya "${projectToDelete?.title || ''}" secara permanen? Tindakan ini akan menghapus karya dari galeri publik dan database cloud.`}
        confirmText="Hapus Permanen"
        cancelText="Batal"
        variant="danger"
        isProcessing={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => !isDeleting && setProjectToDelete(null)}
      />

      {/* Modal Pemilih 1 Gambar untuk Dipindai AI (saat karya memiliki banyak slide) */}
      {scanPickerProject && (
        <div
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setScanPickerProject(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-black dark:text-white">
                  Pilih 1 Gambar untuk Dipindai AI
                </h4>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Karya &ldquo;{scanPickerProject.title || 'Tanpa Judul'}&rdquo; memiliki beberapa slide. Hanya gambar yang Anda pilih yang akan dipindai typo &amp; blur otomatis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScanPickerProject(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-black dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                aria-label="Tutup pemilih gambar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
              {getGalleryImageList(scanPickerProject).map((imgUrl, idx) => (
                <button
                  key={imgUrl}
                  type="button"
                  onClick={() => void handleScanProjectWithAi(scanPickerProject, imgUrl)}
                  className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 hover:border-indigo-500 focus:outline-none cursor-pointer bg-zinc-100 dark:bg-zinc-900"
                >
                  <img
                    src={resolveImageUrl(imgUrl)}
                    alt={`Slide #${idx + 1}`}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-150"
                    onError={handleImageError}
                  />
                  <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-semibold">
                    Slide #{idx + 1}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
