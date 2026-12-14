import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Loader2, Check, Upload, FileText, X, Plus, Trash2, Image as ImageIcon, ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import { defaultSettings, defaultCvSections } from '../types/site';
import { getStoredSettings, saveStoredSettings, fetchSettingsFromBlob } from '../lib/contentStorage';
import { compressImageToWebP } from '../lib/imageCompressor';
import { uploadImageToStorage, ensurePersistedAssetUrl } from '../lib/storageUploader';
import ConfirmModal from './ConfirmModal';
import { FastInput, FastTextarea } from './FastInput';
import { useAdminSaveState } from '../hooks/useAdminSaveState';
import {
  type AdminAiApplySuggestionDetail,
  type AdminAiReplaceImageDetail,
  processAndAutoBlurImageBeforeUpload,
  publishAdminAiContext,
  publishAdminAiError,
  publishAdminAiReport,
} from '../lib/aiAssistantClient';

export default function CvAdmin() {
  const [settings, setSettings] = useState<any>(() => {
    const stored = getStoredSettings();
    const rawSections = stored.cvSections && stored.cvSections.length > 0 ? stored.cvSections : defaultCvSections;
    const normalizedSections = rawSections.map((s: any) => ({
      ...s,
      images: Array.isArray(s.images) ? s.images : (s.image ? [s.image] : [])
    }));
    return { ...stored, cvSections: normalizedSections };
  });

  const [loading, setLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgressText, setSaveProgressText] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [isImageUploading, setIsImageUploading] = useState(false);
  const [uploadingSectionIndex, setUploadingSectionIndex] = useState<number | null>(null);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');
  const [targetSectionIndex, setTargetSectionIndex] = useState<number>(0);
  const [sectionIdxToClear, setSectionIdxToClear] = useState<number | null>(null);
  const [toast, setToast] = useState<{msg: string, type: 'success' | 'error'} | null>(null);
  const { isSaved, markSaved } = useAdminSaveState(settings);

  useEffect(() => {
    let isMounted = true;
    const loadFromCloud = async () => {
      setLoading(true);
      try {
        const fetched = await fetchSettingsFromBlob();
        if (!isMounted) return;
        const rawSections = fetched.cvSections && fetched.cvSections.length > 0 ? fetched.cvSections : defaultCvSections;
        const normalizedSections = rawSections.map((s: any) => ({
          title: s.title || '',
          content: s.content || '',
          images: Array.isArray(s.images)
            ? s.images.filter((img: any) => typeof img === 'string' && img.trim().length > 0 && !img.startsWith('blob:'))
            : (s.image && !s.image.startsWith('blob:') ? [s.image.trim()] : [])
        }));
        setSettings({
          ...defaultSettings,
          ...fetched,
          cvRole: fetched.cvRole || 'Desainer Grafis',
          cvPdfFile: fetched.cvPdfFile || '',
          cvSections: normalizedSections
        });
      } catch (err: any) {
        if (isMounted) {
          showToast(err?.message || 'Gagal memuat data CV dari Vercel Blob.', 'error');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadFromCloud();
    return () => { isMounted = false; };
  }, []);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    const sec = settings.cvSections?.[targetSectionIndex];
    publishAdminAiContext('cv', {
      title: sec?.title || settings.fullName || '',
      role: settings.cvRole || '',
      description: sec?.content || '',
    });
  }, [targetSectionIndex, settings.fullName, settings.cvRole, settings.cvSections]);

  useEffect(() => {
    const handleApplySuggestion = (e: Event) => {
      const detail = (e as CustomEvent).detail as AdminAiApplySuggestionDetail;
      if (!detail || detail.section !== 'cv') return;
      setSettings((prev: any) => {
        const secs = Array.isArray(prev.cvSections) ? [...prev.cvSections] : [];
        if (!secs[targetSectionIndex]) return prev;
        if (detail.field === 'description') {
          secs[targetSectionIndex] = { ...secs[targetSectionIndex], content: detail.value };
          showToast('Konten blok CV diperbarui oleh Asisten AI.');
          return { ...prev, cvSections: secs };
        }
        if (detail.field === 'title') {
          secs[targetSectionIndex] = { ...secs[targetSectionIndex], title: detail.value };
          showToast('Judul blok CV diperbarui oleh Asisten AI.');
          return { ...prev, cvSections: secs };
        }
        return prev;
      });
    };

    const handleReplaceImage = async (e: Event) => {
      const detail = (e as CustomEvent).detail as AdminAiReplaceImageDetail;
      if (!detail || detail.section !== 'cv') return;
      try {
        setIsImageUploading(true);
        setUploadStatusText('Memperbarui area blur gambar CV & mengunggah ulang...');
        const { blob, file: webpFile } = await compressImageToWebP(detail.newFile, 800, 0.78);
        const filename = `cv_reblur_${Date.now()}.webp`;
        const uploadedUrl = await uploadImageToStorage(blob || webpFile, filename, undefined, 'cv');
        const persistedUrl = await ensurePersistedAssetUrl(uploadedUrl, 'cv');
        if (!persistedUrl || persistedUrl.startsWith('blob:')) {
          throw new Error('Gagal mengunggah ulang gambar CV.');
        }

        let updatedSettingsSnapshot: any = null;
        setSettings((prev: any) => {
          const nextSections = (prev.cvSections || []).map((sec: any) => {
            const imgs = Array.isArray(sec.images) ? sec.images : [];
            if (!imgs.includes(detail.oldUrl)) return sec;
            return {
              ...sec,
              images: imgs.map((u: string) => (u === detail.oldUrl ? persistedUrl : u)),
            };
          });
          const nextPdf = prev.cvPdfFile === detail.oldUrl ? persistedUrl : prev.cvPdfFile;
          updatedSettingsSnapshot = {
            ...prev,
            cvPdfFile: nextPdf,
            cvSections: nextSections,
            savedAt: Date.now(),
          };
          return updatedSettingsSnapshot;
        });

        if (updatedSettingsSnapshot) {
          await saveStoredSettings(updatedSettingsSnapshot);
          markSaved(updatedSettingsSnapshot);
        }
        showToast('Gambar CV diperbarui sesuai pengaturan blur terbaru.');
      } catch (err: any) {
        showToast(err?.message || 'Gagal memperbarui blur gambar CV.', 'error');
      } finally {
        setIsImageUploading(false);
        setUploadStatusText('');
      }
    };

    window.addEventListener('admin_ai_apply_suggestion', handleApplySuggestion);
    window.addEventListener('admin_ai_replace_image', handleReplaceImage);
    return () => {
      window.removeEventListener('admin_ai_apply_suggestion', handleApplySuggestion);
      window.removeEventListener('admin_ai_replace_image', handleReplaceImage);
    };
  }, [targetSectionIndex]);

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== 'application/pdf' && file.type !== 'image/png') {
      showToast("Hanya file PDF & PNG yang diperbolehkan", "error");
      return;
    }

    const isPng = file.type === 'image/png';
    setUploading(true);
    try {
      let fileToUpload = file;
      let processedInfo: Awaited<ReturnType<typeof processAndAutoBlurImageBeforeUpload>> | null = null;
      if (isPng) {
        processedInfo = await processAndAutoBlurImageBeforeUpload({
          file,
          context: 'cv',
          currentTitle: settings.fullName || 'Dokumen CV',
        });
        fileToUpload = processedInfo.fileToUpload;
      }

      const cleanUrl = await uploadImageToStorage(fileToUpload, file.name, undefined, 'cv');
      const persistedUrl = await ensurePersistedAssetUrl(cleanUrl, 'cv');
      if (!persistedUrl || persistedUrl.startsWith('blob:')) {
        throw new Error("Gagal memperoleh URL publik file CV dari Vercel Blob.");
      }
      const nextSettings = { ...settings, cvPdfFile: persistedUrl, savedAt: Date.now() };
      await saveStoredSettings(nextSettings);
      setSettings(nextSettings);
      markSaved(nextSettings);

      if (isPng && processedInfo) {
        if (processedInfo.analysis) {
          publishAdminAiReport({
            id: `cv_doc_${Date.now()}`,
            timestamp: Date.now(),
            section: 'cv',
            fileName: file.name,
            uploadedUrl: persistedUrl,
            previewDataUrl: processedInfo.previewDataUrl,
            originalFile: processedInfo.originalFile,
            blurredCount: processedInfo.blurredCount,
            activeRegionIds: processedInfo.analysis.sensitiveRegions.map((r) => r.id),
            analysis: processedInfo.analysis,
          });
        } else if (processedInfo.analysisError) {
          publishAdminAiError('cv', processedInfo.analysisError, file.name);
        }
      }

      showToast(
        isPng && processedInfo && processedInfo.blurredCount > 0
          ? `File CV (PNG) diunggah dengan ${processedInfo.blurredCount} data sensitif otomatis di-blur!`
          : isPng
          ? "File CV (PNG) berhasil diunggah & disimpan ke Vercel Blob!"
          : "File CV (PDF) berhasil diunggah & disimpan ke Vercel Blob!"
      );
    } catch (err: any) {
      showToast(err?.message || "Gagal mengunggah atau menyimpan file CV.", "error");
    } finally {
      e.target.value = '';
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveProgressText('Menyiapkan data...');

    try {
      const currentSections = Array.isArray(settings.cvSections)
        ? [...settings.cvSections]
        : [...defaultCvSections];

      let totalBase64 = 0;
      currentSections.forEach((sec) => {
        const imgs = Array.isArray(sec.images) ? sec.images : (sec.image ? [sec.image] : []);
        imgs.forEach((img: any) => {
          if (typeof img === 'string' && img.startsWith('data:image/')) {
            totalBase64++;
          }
        });
      });

      let updatedSections = currentSections;

      if (totalBase64 > 0) {
        let converted = 0;
        setSaveProgressText(`Memproses & Mengunggah Gambar ke Vercel Blob (0/${totalBase64})...`);

        updatedSections = await Promise.all(
          currentSections.map(async (sec, secIdx) => {
            const imgs = Array.isArray(sec.images) ? sec.images : (sec.image ? [sec.image] : []);

            const convertedImages = await Promise.all(
              imgs.map(async (img: any, imgIdx: number) => {
                if (typeof img === 'string' && img.startsWith('data:image/')) {
                  const { blob, file: webpFile } = await compressImageToWebP(img, 800, 0.78);
                  const filename = `cv_sec${secIdx}_${imgIdx}_${Date.now()}.webp`;
                  const uploadedUrl = await uploadImageToStorage(blob || webpFile, filename, undefined, 'cv');
                  const persistedUrl = await ensurePersistedAssetUrl(uploadedUrl, 'cv');
                  if (!persistedUrl || persistedUrl.startsWith('blob:')) {
                    throw new Error('Gagal mengunggah gambar CV ke Vercel Blob.');
                  }
                  converted++;
                  setSaveProgressText(`Memproses & Mengunggah Gambar ke Vercel Blob (${converted}/${totalBase64})...`);
                  return persistedUrl;
                }
                return (typeof img === 'string' && !img.startsWith('blob:')) ? await ensurePersistedAssetUrl(img, 'cv') : '';
              })
            );

            return {
              ...sec,
              images: convertedImages.filter((u: any) => typeof u === 'string' && u.trim().length > 0 && !u.startsWith('blob:'))
            };
          })
        );
      }

      setSaveProgressText('Menyimpan ke Vercel Blob...');

      const persistedPdf = settings.cvPdfFile ? await ensurePersistedAssetUrl(settings.cvPdfFile, 'cv') : '';
      const settingsToSave = {
        ...settings,
        cvPdfFile: persistedPdf || settings.cvPdfFile || '',
        cvSections: updatedSections,
        savedAt: Date.now()
      };

      await saveStoredSettings(settingsToSave);
      setSettings(settingsToSave);
      markSaved(settingsToSave);
      showToast('Data CV & Foto berhasil disimpan ke Vercel Blob!', 'success');
    } catch (err: any) {
      console.error("Gagal menyimpan CV:", err);
      showToast(err?.message || 'Gagal menyimpan perubahan CV ke Vercel Blob.', 'error');
    } finally {
      setIsSaving(false);
      setSaveProgressText('');
    }
  };

  const addSection = () => {
    setSettings((prev: any) => {
      const updated = [...(prev.cvSections || []), { title: '', content: '', images: [] }];
      return { ...prev, cvSections: updated };
    });
    setTargetSectionIndex((settings.cvSections?.length || 0));
  };

  const updateSection = (index: number, field: 'title' | 'content', value: string) => {
    const newSections = [...(settings.cvSections || [])];
    newSections[index][field] = value;
    setSettings((prev: any) => ({ ...prev, cvSections: newSections }));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, index: number) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const value = target.value;
      if (start !== end) {
        const selectedText = value.substring(start, end);
        const beforeText = value.substring(0, start);
        const afterText = value.substring(end);
        const newText = `${beforeText}<b>${selectedText}</b>${afterText}`;
        updateSection(index, 'content', newText);
        setTimeout(() => {
          target.focus();
          target.setSelectionRange(start + 3, end + 3);
        }, 10);
      }
    }
  };

  const removeSection = (index: number) => {
    const newSections = [...(settings.cvSections || [])];
    newSections.splice(index, 1);
    setSettings((prev: any) => ({ ...prev, cvSections: newSections }));
    if (targetSectionIndex >= newSections.length && newSections.length > 0) {
      setTargetSectionIndex(newSections.length - 1);
    }
  };

  // MULTIPLE IMAGE UPLOAD HANDLER (PARALEL / ASYNCHRONOUS VIA Promise.all)
  const handleMultiImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, specificIndex?: number) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const destIndex = specificIndex !== undefined ? specificIndex : targetSectionIndex;
    if (!settings.cvSections || !settings.cvSections[destIndex]) {
      showToast("Pilih blok/card tujuan yang valid terlebih dahulu", "error");
      e.target.value = '';
      return;
    }

    setUploadingSectionIndex(destIndex);
    setIsImageUploading(true);
    setUploadStatusText(`Mengompresi & mengunggah ${files.length} foto secara paralel...`);

    try {
      const fileList = Array.from(files);
      let completedCount = 0;

      // 1 & 2. SCAN TYPO + AUTO-BLUR DATA SENSITIF + KOMPRESI WEBP + UPLOAD
      const uploadPromises = fileList.map(async (file, idx) => {
        const processed = await processAndAutoBlurImageBeforeUpload({
          file,
          context: 'cv',
          currentTitle: settings.cvSections?.[destIndex]?.title || '',
          onStage: (s) => setUploadStatusText(s),
        });

        const { blob, file: webpFile } = await compressImageToWebP(processed.fileToUpload, 800, 0.78);

        const filename = `cv_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}.webp`;
        const uploadedUrl = await uploadImageToStorage(blob || webpFile, filename, undefined, 'cv');
        const persistedUrl = await ensurePersistedAssetUrl(uploadedUrl, 'cv');

        completedCount++;
        setUploadStatusText(`Menyimpan Foto ke Aset Website (${completedCount}/${fileList.length})...`);
        setSaveProgressText(`Menyimpan Foto ke Aset Website (${completedCount}/${fileList.length})...`);

        return { persistedUrl, fileName: file.name, processed };
      });

      const uploadedResults = await Promise.all(uploadPromises);
      const validResults = uploadedResults.filter(
        (item) => typeof item.persistedUrl === 'string' && item.persistedUrl.trim().length > 0 && !item.persistedUrl.startsWith('blob:')
      );
      const validUrls = validResults.map((r) => r.persistedUrl);

      if (validUrls.length > 0) {
        setUploadStatusText("Menyimpan ke Vercel Blob...");

        const newSections = Array.isArray(settings.cvSections)
          ? settings.cvSections.map((sec: any) => ({
              ...sec,
              images: Array.isArray(sec.images) ? [...sec.images] : (sec.image ? [sec.image] : [])
            }))
          : [...defaultCvSections];

        if (!newSections[destIndex]) {
          newSections[destIndex] = { title: '', content: '', images: [] };
        }

        const existingImages = (newSections[destIndex].images || []).filter(
          (img: any) => typeof img === 'string' && img.trim().length > 0
        );

        newSections[destIndex].images = [...existingImages, ...validUrls];

        const updatedSettings = {
          ...settings,
          cvSections: newSections,
          savedAt: Date.now()
        };

        await saveStoredSettings(updatedSettings);
        setSettings(updatedSettings);
        markSaved(updatedSettings);

        let totalBlurred = 0;
        let totalTypos = 0;
        validResults.forEach((item, idx) => {
          const proc = item.processed;
          if (proc.analysis) {
            totalBlurred += proc.blurredCount;
            totalTypos += proc.analysis.typos.length;
            publishAdminAiReport({
              id: `cv_${Date.now()}_${idx}`,
              timestamp: Date.now() + idx,
              section: 'cv',
              fileName: item.fileName,
              uploadedUrl: item.persistedUrl,
              previewDataUrl: proc.previewDataUrl,
              originalFile: proc.originalFile,
              blurredCount: proc.blurredCount,
              activeRegionIds: proc.analysis.sensitiveRegions.map((r) => r.id),
              analysis: proc.analysis,
            });
          } else if (proc.analysisError) {
            publishAdminAiError('cv', proc.analysisError, item.fileName);
          }
        });

        const notes: string[] = [];
        if (totalBlurred > 0) notes.push(`${totalBlurred} data sensitif di-blur otomatis`);
        if (totalTypos > 0) notes.push(`${totalTypos} typo terdeteksi`);

        showToast(
          notes.length > 0
            ? `${validUrls.length} foto CV diunggah (${notes.join(', ')}).`
            : `${validUrls.length} foto berhasil diunggah & disimpan ke Vercel Blob!`,
          "success"
        );
      } else {
        throw new Error("Gagal memperoleh URL foto dari Vercel Blob.");
      }
    } catch (err: any) {
      console.error("Gagal memproses upload gambar secara paralel:", err);
      showToast(err?.message || "Gagal mengunggah atau menyimpan foto CV.", "error");
    } finally {
      setIsImageUploading(false);
      setUploadingSectionIndex(null);
      setUploadStatusText('');
      setSaveProgressText('');
      e.target.value = '';
    }
  };

  // REORDER IMAGE HANDLER
  const handleReorderImage = async (sectionIdx: number, imgIdx: number, direction: 'left' | 'right') => {
    const newSections = [...(settings.cvSections || [])];
    const images = Array.isArray(newSections[sectionIdx]?.images) 
      ? [...newSections[sectionIdx].images] 
      : [];
    
    const targetIdx = direction === 'left' ? imgIdx - 1 : imgIdx + 1;
    if (targetIdx < 0 || targetIdx >= images.length) return;

    const temp = images[imgIdx];
    images[imgIdx] = images[targetIdx];
    images[targetIdx] = temp;

    newSections[sectionIdx] = { ...newSections[sectionIdx], images };
    const updatedSettings = { ...settings, cvSections: newSections, savedAt: Date.now() };
    try {
      await saveStoredSettings(updatedSettings);
      setSettings(updatedSettings);
      markSaved(updatedSettings);
      showToast(`Urutan foto diperbarui & disimpan ke Vercel Blob`);
    } catch (err: any) {
      showToast(err?.message || "Gagal menyimpan urutan foto ke Vercel Blob.", "error");
    }
  };

  // REMOVE SPECIFIC IMAGE
  const handleRemoveImage = async (sectionIdx: number, imgIdx: number) => {
    const newSections = [...(settings.cvSections || [])];
    const images = Array.isArray(newSections[sectionIdx]?.images) 
      ? [...newSections[sectionIdx].images] 
      : [];
    
    images.splice(imgIdx, 1);
    newSections[sectionIdx] = { ...newSections[sectionIdx], images };
    const updatedSettings = { ...settings, cvSections: newSections, savedAt: Date.now() };
    try {
      await saveStoredSettings(updatedSettings);
      setSettings(updatedSettings);
      markSaved(updatedSettings);
      showToast("Foto dihapus & disimpan ke Vercel Blob");
    } catch (err: any) {
      showToast(err?.message || "Gagal menghapus foto dari Vercel Blob.", "error");
    }
  };

  // CLEAR ALL IMAGES FROM SECTION
  const handleClearAllImages = (sectionIdx: number) => {
    setSectionIdxToClear(sectionIdx);
  };

  const handleConfirmClearImages = async () => {
    if (sectionIdxToClear === null) return;
    const sectionIdx = sectionIdxToClear;
    setSectionIdxToClear(null);

    const newSections = [...(settings.cvSections || [])];
    newSections[sectionIdx] = { ...newSections[sectionIdx], images: [] };
    const updatedSettings = { ...settings, cvSections: newSections, savedAt: Date.now() };
    try {
      await saveStoredSettings(updatedSettings);
      setSettings(updatedSettings);
      markSaved(updatedSettings);
      showToast("Semua foto di blok ini telah dihapus & disimpan ke Vercel Blob");
    } catch (err: any) {
      showToast(err?.message || "Gagal menghapus semua foto di Vercel Blob.", "error");
    }
  };

  const currentSection = settings.cvSections?.[targetSectionIndex] || null;
  const currentImages: string[] = currentSection?.images || [];

  if (loading) {
    return <div className="p-8 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-zinc-400" /></div>;
  }

  return (
    <div className="bg-white dark:bg-[#111111] border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 md:p-8 relative overflow-hidden">
      {toast && (
        <motion.div 
          initial={{ opacity: 0, y: -24, scale: 0.95 }} 
          animate={{ opacity: 1, y: 0, scale: 1 }} 
          exit={{ opacity: 0, y: -20, scale: 0.95 }} 
          className={`fixed top-20 sm:top-24 left-1/2 -translate-x-1/2 px-6 py-3 rounded-full text-xs font-bold flex items-center gap-2.5 z-[999] shadow-2xl backdrop-blur-md border ${
            toast.type === 'success' 
              ? 'bg-zinc-900/95 text-white dark:bg-white/95 dark:text-black border-zinc-700/50 dark:border-zinc-300' 
              : 'bg-red-500/95 text-white border-red-400'
          }`}
        >
          {toast.type === 'success' ? (
            <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600 stroke-[3]" />
          ) : (
            <div className="w-4 h-4 rounded-full border-2 border-white flex items-center justify-center text-[10px] font-black">!</div>
          )}
          <span>{toast.msg}</span>
        </motion.div>
      )}
      
      <div className="mb-6">
        <h3 className="text-xl font-bold text-black dark:text-white mb-1.5">CV & Detail</h3>
        <p className="text-zinc-600 dark:text-zinc-400 text-xs md:text-sm">
          Kelola informasi profil, file PDF CV, serta manajemen foto kolase pada setiap blok/card target di halaman CV & Detail.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6 w-full max-w-none">

        {/* Profil Singkat */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-bold text-black dark:text-white mb-2 uppercase tracking-wider">Nama Lengkap</label>
            <FastTextarea 
              rows={1}
              minHeight={46}
              value={settings.fullName || ''} 
              onChange={(e) => setSettings((prev: any) => ({ ...prev, fullName: e.target.value }))} 
              placeholder="Nama Lengkap Anda"
              className="w-full bg-zinc-100 dark:bg-zinc-900 border border-transparent focus:border-black dark:focus:border-white rounded-xl px-4 py-3 text-[16px] md:text-sm text-black dark:text-white focus:ring-2 focus:ring-black/10 dark:focus:ring-white/10 transition-all outline-none leading-relaxed block" 
              required 
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-black dark:text-white mb-2 uppercase tracking-wider">Catatan Kecil (Profesi)</label>
            <FastTextarea 
              rows={1}
              minHeight={46}
              value={settings.cvRole || ''} 
              onChange={(e) => setSettings((prev: any) => ({ ...prev, cvRole: e.target.value }))} 
              placeholder="Cth: UI/UX Designer & Graphic Illustrator"
              className="w-full bg-zinc-100 dark:bg-zinc-900 border border-transparent focus:border-black dark:focus:border-white rounded-xl px-4 py-3 text-[16px] md:text-sm text-black dark:text-white focus:ring-2 focus:ring-black/10 dark:focus:ring-white/10 transition-all outline-none leading-relaxed block" 
              required 
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-black dark:text-white mb-2 uppercase tracking-wider">Email</label>
            <FastInput 
              type="email" 
              value={settings.contactEmail || ''} 
              onChange={(e) => setSettings((prev: any) => ({ ...prev, contactEmail: e.target.value }))} 
              placeholder="email@domain.com"
              className="w-full bg-zinc-100 dark:bg-zinc-900 border border-transparent focus:border-black dark:focus:border-white rounded-xl px-4 py-3 text-[16px] md:text-sm text-black dark:text-white focus:ring-2 focus:ring-black/10 dark:focus:ring-white/10 transition-all outline-none min-h-[46px] block" 
              required 
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-black dark:text-white mb-2 uppercase tracking-wider">Nomor HP / WhatsApp</label>
            <FastInput 
              type="text" 
              value={settings.contactPhone || ''} 
              onChange={(e) => setSettings((prev: any) => ({ ...prev, contactPhone: e.target.value }))} 
              placeholder="+62 8..."
              className="w-full bg-zinc-100 dark:bg-zinc-900 border border-transparent focus:border-black dark:focus:border-white rounded-xl px-4 py-3 text-[16px] md:text-sm text-black dark:text-white focus:ring-2 focus:ring-black/10 dark:focus:ring-white/10 transition-all outline-none min-h-[46px] block" 
              required 
            />
          </div>
          <div className="md:col-span-2 lg:col-span-4">
            <label className="block text-xs font-bold text-black dark:text-white mb-2 uppercase tracking-wider">Link Web Portofolio</label>
            <FastInput 
              type="url" 
              value={settings.portfolioLink || ''} 
              onChange={(e) => setSettings((prev: any) => ({ ...prev, portfolioLink: e.target.value }))} 
              className="w-full bg-zinc-100 dark:bg-zinc-900 border border-transparent focus:border-black dark:focus:border-white rounded-xl px-4 py-3 text-[16px] md:text-sm text-black dark:text-white focus:ring-2 focus:ring-black/10 dark:focus:ring-white/10 transition-all outline-none min-h-[46px] block" 
              placeholder="https://" 
            />
          </div>
        </div>

        {/* Upload File Dokumen CV */}
        <div>
          <label className="block text-xs font-bold text-black dark:text-white mb-2 uppercase tracking-wider">File CV (PDF / PNG)</label>
          {settings.cvPdfFile ? (
            <div className="relative p-4 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <FileText className="w-8 h-8 text-red-500" />
                <div>
                  <p className="text-sm font-bold text-black dark:text-white">File CV (Tersimpan)</p>
                  <a href={settings.cvPdfFile} target="_blank" rel="noreferrer" className="text-xs text-blue-500 hover:underline">Lihat File</a>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setSettings((prev: any) => ({ ...prev, cvPdfFile: '' }))} 
                className="bg-red-500/10 text-red-500 p-2 rounded-full hover:bg-red-500 hover:text-white transition-colors"
                title="Hapus file CV"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="relative p-7 w-full border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl flex flex-col items-center justify-center bg-zinc-50 dark:bg-zinc-900/50 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">
              {uploading ? (
                <div className="flex flex-col items-center justify-center space-y-2">
                  <Loader2 className="w-8 h-8 text-black dark:text-white animate-spin" />
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 animate-pulse">Mengunggah file CV...</span>
                </div>
              ) : (
                <>
                  <FileText className="w-8 h-8 text-zinc-400 mb-2" />
                  <span className="text-xs font-medium text-black dark:text-white/90">Klik untuk unggah (PDF / PNG)</span>
                  <input type="file" accept=".pdf,application/pdf,.png,image/png" onChange={handlePdfUpload} className="absolute inset-0 opacity-0 cursor-pointer" disabled={uploading} />
                </>
              )}
            </div>
          )}
        </div>

        {/* =================================================================== */}
        {/* FITUR UTAMA: MANAJEMEN FOTO KOLASE PER BLOK/CARD DENGAN DROPDOWN */}
        {/* =================================================================== */}
        <div className="bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 md:p-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center shrink-0 shadow-sm">
                <ImageIcon className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm md:text-base font-bold text-black dark:text-white tracking-tight">
                  Manajemen Gambar & Kolase Blok CV
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Unggah multiple gambar, atur urutan, dan hapus foto pada blok/card target.
                </p>
              </div>
            </div>

            {currentImages.length > 0 && (
              <button
                type="button"
                onClick={() => handleClearAllImages(targetSectionIndex)}
                className="text-xs font-semibold text-red-500 hover:text-red-600 dark:hover:text-red-400 flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Semua Foto di Blok Ini</span>
              </button>
            )}
          </div>

          {/* 1. DROPDOWN SELECTOR BLOK TARGET */}
          <div>
            <label className="block text-xs font-bold text-black dark:text-white mb-2 uppercase tracking-wider flex items-center justify-between">
              <span>Pilih Blok / Card Target:</span>
              <span className="text-[11px] font-normal text-zinc-500">
                Total {settings.cvSections?.length || 0} Blok Tersedia
              </span>
            </label>

            <div className="relative">
              <select
                value={targetSectionIndex}
                onChange={(e) => setTargetSectionIndex(Number(e.target.value))}
                className="w-full bg-white dark:bg-zinc-800/90 border border-zinc-300 dark:border-zinc-700 rounded-2xl px-4 py-3.5 text-xs sm:text-sm font-bold text-black dark:text-white focus:ring-2 focus:ring-black dark:focus:ring-white outline-none cursor-pointer shadow-sm transition-all"
              >
                {settings.cvSections && settings.cvSections.map((sec: any, idx: number) => {
                  const count = sec.images?.length || 0;
                  return (
                    <option key={idx} value={idx}>
                      Blok #{idx + 1}: {sec.title || `(Tanpa Judul)`} — [{count} Foto]
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Banner info ringkas tentang blok yang sedang dipilih */}
            {currentSection && (
              <div className="mt-2.5 flex items-center justify-between px-3.5 py-2 bg-zinc-100/80 dark:bg-zinc-800/50 rounded-xl text-xs text-zinc-600 dark:text-zinc-400">
                <div className="flex items-center gap-2 truncate">
                  <Layers className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span className="font-semibold text-black dark:text-white truncate">
                    {currentSection.title || `Blok #${targetSectionIndex + 1}`}
                  </span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-zinc-700 text-black dark:text-white shrink-0 border border-zinc-200 dark:border-zinc-600">
                  {currentImages.length} Foto Terpasang
                </span>
              </div>
            )}
          </div>

          {/* 2. AREA UPLOAD GAMBAR (MULTIPLE IMAGE UPLOAD) */}
          <div>
            <label className="block text-xs font-bold text-black dark:text-white mb-2 uppercase tracking-wider">
              Unggah Foto Baru (Multiple Image):
            </label>

            <div className="relative border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-black dark:hover:border-white rounded-2xl p-6 md:p-8 flex flex-col items-center justify-center bg-white dark:bg-zinc-900/50 transition-all cursor-pointer group">
              {isImageUploading ? (
                <div className="flex flex-col items-center gap-3 py-2">
                  <Loader2 className="w-8 h-8 animate-spin text-black dark:text-white" />
                  <span className="text-xs font-bold text-black dark:text-white">
                    {uploadStatusText || 'Sedang mengunggah foto...'}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    Memproses dan mengoptimasi gambar untuk kolase CV
                  </span>
                </div>
              ) : (
                <>
                  <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 group-hover:scale-110 flex items-center justify-center mb-3 transition-transform shadow-sm">
                    <Upload className="w-6 h-6" />
                  </div>
                  <span className="text-xs sm:text-sm font-bold text-black dark:text-white text-center">
                    Klik atau Tarik File Gambar ke Sini
                  </span>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 text-center max-w-sm">
                    Bisa memilih <strong>beberapa gambar sekaligus</strong> (PNG, JPG, WebP). Gambar akan disusun menjadi <em>Irregular Photo Collage</em> di blok ini.
                  </p>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => handleMultiImageUpload(e, targetSectionIndex)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    disabled={isImageUploading}
                  />
                </>
              )}
            </div>
          </div>

          {/* 3. DAFTAR FOTO DI BLOK INI (DAPAT DIATUR URUTAN & DIHAPUS) */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-bold text-black dark:text-white uppercase tracking-wider">
                Daftar Foto Kolase ({currentImages.length} Foto)
              </label>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Gunakan panah untuk mengubah urutan foto di kolase
              </span>
            </div>

            {currentImages.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl bg-white/50 dark:bg-zinc-900/30">
                <ImageIcon className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto mb-2" />
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Belum ada foto yang diunggah di blok <strong>"{currentSection?.title || `Blok #${targetSectionIndex + 1}`}"</strong>.
                </p>
                <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                  Gunakan area upload di atas untuk menambahkan foto pertama.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                {currentImages.map((imgUrl, imgIdx) => (
                  <div 
                    key={imgIdx}
                    className="relative group bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-2 flex flex-col shadow-sm hover:shadow-md transition-all"
                  >
                    {/* Thumbnail */}
                    <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-700/60 flex items-center justify-center mb-2">
                      <img 
                        src={imgUrl} 
                        alt={`Foto #${imgIdx + 1}`}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      
                      {/* Urutan Badge */}
                      <span className="absolute top-1.5 left-1.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded-md bg-black/80 text-white backdrop-blur-xs">
                        #{imgIdx + 1} {imgIdx === 0 ? '(Depan)' : ''}
                      </span>

                      {/* Tombol Hapus Cepat */}
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(targetSectionIndex, imgIdx)}
                        className="absolute top-1.5 right-1.5 p-1 rounded-md bg-red-600 text-white shadow-sm hover:bg-red-700 transition-colors opacity-90 group-hover:opacity-100"
                        title="Hapus foto ini"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Tombol Geser Urutan (Reorder) */}
                    <div className="flex items-center justify-between gap-1 pt-1 border-t border-zinc-100 dark:border-zinc-700/60">
                      <button
                        type="button"
                        disabled={imgIdx === 0}
                        onClick={() => handleReorderImage(targetSectionIndex, imgIdx, 'left')}
                        className="flex-1 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-700 dark:hover:bg-zinc-600 disabled:opacity-30 disabled:cursor-not-allowed text-black dark:text-white flex items-center justify-center transition-colors"
                        title="Geser ke kiri / urutan sebelumnya"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>

                      <span className="text-[10px] font-bold text-zinc-500 px-1">
                        {imgIdx + 1}/{currentImages.length}
                      </span>

                      <button
                        type="button"
                        disabled={imgIdx === currentImages.length - 1}
                        onClick={() => handleReorderImage(targetSectionIndex, imgIdx, 'right')}
                        className="flex-1 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-700 dark:hover:bg-zinc-600 disabled:opacity-30 disabled:cursor-not-allowed text-black dark:text-white flex items-center justify-center transition-colors"
                        title="Geser ke kanan / urutan selanjutnya"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* =================================================================== */}
        {/* EDIT SUBTEMA & PARAGRAF DENGAN PREVIEW FOTO TIAP KARTU */}
        {/* =================================================================== */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <label className="block text-xs font-bold text-black dark:text-white uppercase tracking-wider">
                Daftar Subtema & Paragraf CV
              </label>
              <p className="text-[11px] text-zinc-500">
                Kelola teks dan konten untuk setiap blok/card. Tekan Ctrl+B pada teks yang diblok untuk menebalkan kata.
              </p>
            </div>
            <button 
              type="button" 
              onClick={addSection} 
              className="flex items-center gap-2 text-xs font-bold bg-black text-white dark:bg-white dark:text-black px-4 py-2 rounded-full hover:scale-105 transition-all shadow-sm shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Subtema
            </button>
          </div>
          
          <div className="space-y-4">
            {settings.cvSections && settings.cvSections.map((section: any, index: number) => {
              const secImages: string[] = Array.isArray(section.images) 
                ? section.images 
                : (section.image ? [section.image] : []);

              return (
                <div 
                  key={index} 
                  className={`p-5 bg-zinc-50 dark:bg-zinc-900 border rounded-2xl relative transition-all ${
                    targetSectionIndex === index 
                      ? 'border-black dark:border-white ring-1 ring-black/10 dark:ring-white/10' 
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                      Blok #{index + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <button 
                        type="button" 
                        onClick={() => setTargetSectionIndex(index)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors ${
                          targetSectionIndex === index 
                            ? 'bg-black text-white dark:bg-white dark:text-black' 
                            : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300'
                        }`}
                      >
                        {targetSectionIndex === index ? '✓ Sedang Diedit' : 'Pilih untuk Kelola Foto'}
                      </button>
                      <button 
                        type="button" 
                        onClick={() => removeSection(index)} 
                        className="text-zinc-400 hover:text-red-500 p-1 transition-colors"
                        title="Hapus subtema ini"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <FastTextarea 
                    rows={1}
                    minHeight={44}
                    value={section.title || ''} 
                    onChange={(e) => updateSection(index, 'title', e.target.value)} 
                    placeholder="Judul Subtema (Cth: Professional Summary / Pengalaman Kerja)" 
                    className="w-full bg-white dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-[16px] md:text-sm font-bold text-black dark:text-white mb-3 focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white leading-relaxed block" 
                    required 
                  />

                  <FastTextarea 
                    rows={3}
                    minHeight={110}
                    value={section.content || ''} 
                    onChange={(e) => updateSection(index, 'content', e.target.value)} 
                    onKeyDown={(e) => handleKeyDown(e, index)}  
                    placeholder="Isi paragraf..." 
                    className="w-full bg-white dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 rounded-xl p-3.5 text-[16px] md:text-xs text-black dark:text-white/90 focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white leading-relaxed block" 
                    required  
                  />
                  
                  {/* Preview Kolase Foto pada Kartu Ini */}
                  <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800 mt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-zinc-400" />
                      <span className="text-xs font-bold text-black dark:text-white">
                        Kolase Foto ({secImages.length}):
                      </span>
                      {secImages.length > 0 ? (
                        <div className="flex items-center -space-x-2 overflow-hidden ml-1">
                          {secImages.slice(0, 4).map((url, i) => (
                            <img 
                              key={i} 
                              src={url} 
                              alt="thumb" 
                              className="w-7 h-7 rounded-lg object-cover border-2 border-white dark:border-zinc-800" 
                            />
                          ))}
                          {secImages.length > 4 && (
                            <span className="w-7 h-7 rounded-lg bg-zinc-200 dark:bg-zinc-700 text-[10px] font-bold text-zinc-600 dark:text-zinc-300 flex items-center justify-center border-2 border-white dark:border-zinc-800">
                              +{secImages.length - 4}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-zinc-400">Belum ada foto</span>
                      )}
                    </div>

                    <label 
                      className={`text-[11px] font-bold px-3 py-1.5 rounded-xl transition-all inline-flex items-center gap-1.5 self-start sm:self-auto ${
                        isImageUploading && uploadingSectionIndex === index
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 cursor-wait shadow-sm'
                          : isImageUploading
                          ? 'bg-zinc-100 dark:bg-zinc-800/40 text-zinc-400 dark:text-zinc-600 cursor-not-allowed opacity-60'
                          : 'bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-black dark:text-white cursor-pointer active:scale-95'
                      }`}
                    >
                      {isImageUploading && uploadingSectionIndex === index ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin text-amber-600 dark:text-amber-400" />
                          <span>{uploadStatusText || 'Loading / Uploading...'}</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3 h-3" />
                          <span>+ Tambah Foto ke Blok Ini</span>
                        </>
                      )}
                      <input
                        type="file"
                        multiple
                        accept="image/*,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => handleMultiImageUpload(e, index)}
                        className="hidden"
                        disabled={isImageUploading}
                      />
                    </label>
                  </div>
                </div>
              );
            })}

            {(!settings.cvSections || settings.cvSections.length === 0) && (
              <p className="text-xs text-black dark:text-white/90 text-center py-4">Belum ada subtema yang ditambahkan.</p>
            )}
          </div>
        </div>

        {/* Tombol Simpan */}
        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end">
          <button 
            type="submit" 
            disabled={isSaving || uploading || isImageUploading || isSaved} 
            className="w-full sm:w-auto bg-black text-white dark:bg-white dark:text-black px-8 py-4 rounded-xl text-sm font-bold hover:opacity-85 transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 shadow-lg shadow-black/10 dark:shadow-white/5 cursor-pointer disabled:cursor-not-allowed"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white dark:text-black" />
                <span>{saveProgressText || 'Menyimpan Perubahan...'}</span>
              </>
            ) : isImageUploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white dark:text-black" />
                <span>{uploadStatusText || 'Mengunggah Foto...'}</span>
              </>
            ) : isSaved ? (
              <>
                <Check className="w-4 h-4 text-white dark:text-black" />
                <span>Tersimpan</span>
              </>
            ) : (
              'Simpan Perubahan'
            )}
          </button>
        </div>

      </form>

      {/* Floating non-blocking background progress indicator (Layar tidak diblokir) */}
      {(isSaving || isImageUploading) && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          className="fixed bottom-6 right-6 z-40 bg-zinc-900/95 text-white dark:bg-white/95 dark:text-zinc-900 backdrop-blur-md px-5 py-3 rounded-2xl shadow-2xl border border-zinc-700/60 dark:border-zinc-200/60 flex items-center gap-3.5 text-xs font-semibold pointer-events-none transition-all"
        >
          <div className="relative flex items-center justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-amber-400 dark:text-amber-600 shrink-0" />
          </div>
          <div className="flex flex-col">
            <span className="font-bold tracking-tight">
              {saveProgressText || uploadStatusText || 'Memproses di latar belakang...'}
            </span>
            <span className="text-[10px] text-zinc-400 dark:text-zinc-500 font-normal">
              Layar tidak diblokir — data sedang diproses & dioptimasi secara otomatis
            </span>
          </div>
        </motion.div>
      )}

      <ConfirmModal
        isOpen={sectionIdxToClear !== null}
        title="Hapus Semua Foto Blok Ini?"
        message="Apakah Anda yakin ingin menghapus semua foto dari blok ini? Perubahan akan disimpan secara otomatis."
        confirmText="Hapus Semua"
        cancelText="Batal"
        variant="danger"
        onConfirm={handleConfirmClearImages}
        onClose={() => setSectionIdxToClear(null)}
      />
    </div>
  );
}
