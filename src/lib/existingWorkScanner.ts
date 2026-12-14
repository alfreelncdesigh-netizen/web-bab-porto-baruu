import type { Project } from '../types/project';
import { getStoredProjects, saveProjectToBlob } from './contentStorage';
import { uploadPortfolioImageToVercelBlob } from './storageUploader';
import { loadFileFromExistingImageUrl } from './sensitiveBlur';
import {
  type AdminAiScanReport,
  processAndAutoBlurImageBeforeUpload,
  publishAdminAiError,
  publishAdminAiReport,
} from './aiAssistantClient';

export interface ScanExistingProjectResult {
  projectId: string;
  scannedCount: number;
  totalBlurred: number;
  totalTypos: number;
  detectedTitle: string;
  updatedImage: string;
  updatedImages: string[];
  didUpdateUrls: boolean;
}

function getUniqueGalleryUrls(project: Project): string[] {
  const raw = [
    project.image,
    ...(Array.isArray(project.images) ? project.images : []),
  ].filter(
    (u): u is string =>
      typeof u === 'string' && u.trim().length > 0 && !u.trim().startsWith('blob:')
  );
  return Array.from(new Set(raw.map((u) => u.trim())));
}

export async function scanAndAutoBlurExistingProject(params: {
  project: Project;
  targetImageUrl?: string;
  autoSaveIfPersisted?: boolean;
  onStage?: (statusText: string) => void;
}): Promise<ScanExistingProjectResult> {
  const { project, targetImageUrl, autoSaveIfPersisted = true, onStage } = params;
  const projectId = String(project.id);
  const allUrls = getUniqueGalleryUrls(project);
  if (allUrls.length === 0 && !targetImageUrl) {
    throw new Error(`Karya "${project.title || 'Tanpa Judul'}" belum memiliki gambar untuk dianalisis.`);
  }

  // Hanya memindai 1 gambar yang dipilih saja (atau gambar pertama jika tidak ditentukan)
  const selectedUrl = targetImageUrl ? targetImageUrl.trim() : allUrls[0];
  const urlsToScan = selectedUrl ? [selectedUrl] : [];

  if (urlsToScan.length === 0) {
    throw new Error(`Gambar yang dipilih pada karya "${project.title || 'Tanpa Judul'}" tidak valid.`);
  }

  const replacements = new Map<string, string>();
  let totalBlurred = 0;
  let totalTypos = 0;
  let firstDetectedTitle = '';

  for (let i = 0; i < urlsToScan.length; i++) {
    const imgUrl = urlsToScan[i];
    const prefix = '';

    try {
      onStage?.(`${prefix}Mengambil gambar "${project.title || 'Karya'}" untuk dipindai...`);
      const file = await loadFileFromExistingImageUrl(imgUrl);

      const processed = await processAndAutoBlurImageBeforeUpload({
        file,
        context: 'portfolio',
        currentTitle: project.title,
        onStage: (s) => onStage?.(`${prefix}${s}`),
      });

      if (processed.analysisError) {
        publishAdminAiError('portfolio', processed.analysisError, file.name);
        continue;
      }

      if (!processed.analysis) continue;

      if (!firstDetectedTitle && processed.analysis.detectedTitle) {
        firstDetectedTitle = processed.analysis.detectedTitle;
      }

      totalBlurred += processed.blurredCount;
      totalTypos += processed.analysis.typos.length;

      let finalUrlForImage = imgUrl;

      // Jika terdeteksi data sensitif dan ter-blur di canvas, langsung unggah versi aman ke Vercel Blob!
      if (processed.blurredCount > 0) {
        onStage?.(`${prefix}Mengunggah versi ter-blur aman ke Vercel Blob...`);
        const uploaded = await uploadPortfolioImageToVercelBlob(
          processed.fileToUpload,
          (stage) => onStage?.(`${prefix}${stage}`)
        );
        finalUrlForImage = uploaded.url;
        replacements.set(imgUrl, uploaded.url);
      }

      const report: AdminAiScanReport = {
        id: `existing_${projectId}_${Date.now()}_${i}`,
        timestamp: Date.now() + i,
        section: 'portfolio',
        projectId,
        sourceImageUrl: imgUrl,
        fileName: `${project.title || 'Karya'} — Slide #${allUrls.indexOf(imgUrl) + 1 || i + 1}`,
        uploadedUrl: finalUrlForImage,
        previewDataUrl: processed.previewDataUrl,
        originalFile: processed.originalFile,
        blurredFile: processed.blurredCount > 0 ? processed.fileToUpload : undefined,
        blurredCount: processed.blurredCount,
        activeRegionIds: processed.analysis.sensitiveRegions.map((r) => r.id),
        analysis: processed.analysis,
      };
      publishAdminAiReport(report);
    } catch (err: any) {
      publishAdminAiError(
        'portfolio',
        err?.message || `Gagal menganalisis gambar pada karya "${project.title || ''}".`,
        project.title
      );
    }
  }

  const didUpdateUrls = replacements.size > 0;
  const updatedImages = allUrls.map((u) => replacements.get(u) || u);
  const updatedImage =
    (project.image && replacements.get(project.image)) || updatedImages[0] || project.image || '';

  if (didUpdateUrls) {
    // Jika karya sudah tersimpan di Cloud/Blob, langsung simpan pembaruan gambar ter-blur
    const storedList = getStoredProjects();
    const isPersisted = storedList.some((p) => String(p.id) === projectId);

    if (autoSaveIfPersisted && isPersisted) {
      onStage?.(`Menyimpan pembaruan gambar ter-blur untuk "${project.title || 'Karya'}"...`);
      const nextProject: Project = {
        ...project,
        image: updatedImage,
        images: updatedImages,
        updatedAt: Date.now(),
      };
      await saveProjectToBlob(nextProject, { baseUpdatedAt: project.updatedAt });
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('admin_ai_project_images_updated', {
          detail: {
            projectId,
            image: updatedImage,
            images: updatedImages,
          },
        })
      );
    }
  }

  return {
    projectId,
    scannedCount: urlsToScan.length,
    totalBlurred,
    totalTypos,
    detectedTitle: firstDetectedTitle,
    updatedImage,
    updatedImages,
    didUpdateUrls,
  };
}

export async function replacePersistedProjectImageWithFile(params: {
  projectId: string;
  oldUrl: string;
  newFile: File;
}): Promise<string> {
  const uploaded = await uploadPortfolioImageToVercelBlob(params.newFile);
  const storedList = getStoredProjects();
  const target = storedList.find((p) => String(p.id) === String(params.projectId));

  if (target) {
    const gallery = getUniqueGalleryUrls(target);
    const nextImages = gallery.map((u) => (u === params.oldUrl ? uploaded.url : u));
    if (!nextImages.includes(uploaded.url)) nextImages.unshift(uploaded.url);
    const nextPrimary = target.image === params.oldUrl ? uploaded.url : nextImages[0] || uploaded.url;

    await saveProjectToBlob(
      {
        ...target,
        image: nextPrimary,
        images: nextImages,
        updatedAt: Date.now(),
      },
      { baseUpdatedAt: target.updatedAt }
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('admin_ai_project_images_updated', {
          detail: {
            projectId: String(params.projectId),
            image: nextPrimary,
            images: nextImages,
          },
        })
      );
    }
  }

  return uploaded.url;
}
