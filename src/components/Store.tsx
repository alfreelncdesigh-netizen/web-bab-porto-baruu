import { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Phone,
  LayoutTemplate,
  Send,
  CheckCircle2,
  UploadCloud,
  Info,
  X,
  ChevronDown,
  CreditCard,
  ShieldCheck,
  ExternalLink,
  Tag,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Check,
  RotateCcw,
} from 'lucide-react';
import { FastInput, FastTextarea } from './FastInput';
import { ServiceSelectModal, servicesList } from './ServiceSelectModal';
import { getStoredSettings, subscribeSettingsRealtime } from '../lib/contentStorage';
import { resolveImageUrl, handleImageError } from '../lib/imageResolver';
import { PromoPosterItem } from '../types/site';
import {
  BriLogo,
  BrimoLogo,
  DanaLogo,
  GopayLogo,
  OvoLogo,
  ShopeePayLogo,
  LinkAjaLogo,
} from './PaymentLogos';
import { deleteCookie } from '../lib/cookies';
import { compressAndUpload } from '../lib/storageUploader';
import { useLanguage } from '../contexts/LanguageContext';
import { useHideHeaderWhileOpen } from '../lib/overlayVisibility';
import OrderWhatsAppModal from './OrderWhatsAppModal';
import {
  ADMIN_WHATSAPP_NUMBER,
  generateOrderCode,
  isValidOrderCode,
  normalizeWhatsAppNumber,
} from '../lib/orderWhatsApp';

interface StoreProps {
  isOrderView?: boolean;
}

const ORDER_DRAFT_SESSION_KEY = 'order_draft_session_v1';
const ORDER_STEP_SESSION_KEY = 'order_step_session_v1';
const ORDER_IDENTITY_SESSION_KEY = 'order_identity_session_v1';

interface StoredOrderIdentity {
  id: string;
  orderCode: string;
}

function readDurable(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeDurable(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignore quota errors
  }
}

function removeDurable(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function readOrderIdentityFromSession(): StoredOrderIdentity | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = readDurable(ORDER_IDENTITY_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      parsed.id.trim().length > 0 &&
      isValidOrderCode(parsed.orderCode)
    ) {
      return { id: parsed.id.trim(), orderCode: String(parsed.orderCode).trim() };
    }
  } catch {
    // Ignore storage read error
  }
  return null;
}

function saveOrderIdentityToSession(identity: StoredOrderIdentity | null) {
  if (typeof window === 'undefined') return;
  try {
    if (identity && identity.id && isValidOrderCode(identity.orderCode)) {
      writeDurable(ORDER_IDENTITY_SESSION_KEY, JSON.stringify(identity));
    } else {
      removeDurable(ORDER_IDENTITY_SESSION_KEY);
    }
  } catch {
    // Ignore storage quota error
  }
}

interface OrderStepDef {
  id: 1 | 2 | 3 | 4;
  shortLabel: string;
  title: string;
  subtitle: string;
}

const ORDER_STEPS: OrderStepDef[] = [
  {
    id: 1,
    shortLabel: 'Pemesan',
    title: 'Data Pemesan',
    subtitle: 'Identitas dan kontak untuk konfirmasi pesanan.',
  },
  {
    id: 2,
    shortLabel: 'Pesanan',
    title: 'Detail Pesanan',
    subtitle: 'Pilih layanan, target deadline, dan spesifikasi desain.',
  },
  {
    id: 3,
    shortLabel: 'Materi',
    title: 'Catatan & Materi',
    subtitle: 'Briefing, link aset, gambar referensi, dan catatan tambahan.',
  },
  {
    id: 4,
    shortLabel: 'Kirim',
    title: 'Konfirmasi & Estimasi',
    subtitle: 'Periksa ringkasan pesanan sebelum kirim lewat WhatsApp.',
  },
];

interface OrderFormData {
  nama: string;
  whatsapp: string;
  email: string;
  sosmed: string;
  jenisLayanan: string;
  layananLainnya: string;
  tujuan: string;
  gaya: string;
  format: string;
  jumlah: string;
  deadline: string;
  budget: string;
  materi: string;
  materiPendukung: string;
  referensiUrl: string;
  catatan: string;
}

const EMPTY_FORM: OrderFormData = {
  nama: '',
  whatsapp: '',
  email: '',
  sosmed: '',
  jenisLayanan: '',
  layananLainnya: '',
  tujuan: '',
  gaya: '',
  format: '',
  jumlah: '',
  deadline: '',
  budget: '',
  materi: '',
  materiPendukung: '',
  referensiUrl: '',
  catatan: '',
};

type FormFieldKey = keyof OrderFormData;
type ValidationErrors = Partial<Record<FormFieldKey, string>>;

function readDraftFromSession(): { data: OrderFormData; hasDraft: boolean } {
  if (typeof window === 'undefined') {
    return { data: { ...EMPTY_FORM }, hasDraft: false };
  }
  try {
    const raw = readDurable(ORDER_DRAFT_SESSION_KEY);
    if (!raw) return { data: { ...EMPTY_FORM }, hasDraft: false };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const merged: OrderFormData = { ...EMPTY_FORM, ...parsed };
      const hasAnyValue = Object.values(merged).some(
        (v) => typeof v === 'string' && v.trim().length > 0
      );
      return { data: merged, hasDraft: hasAnyValue };
    }
  } catch {
    // Ignore storage read error
  }
  return { data: { ...EMPTY_FORM }, hasDraft: false };
}

function getMinDate(daysToAdd: number): string {
  const today = new Date();
  today.setDate(today.getDate() + daysToAdd);
  return today.toISOString().split('T')[0];
}

function readStepFromSession(): 1 | 2 | 3 | 4 {
  if (typeof window === 'undefined') return 1;
  try {
    const raw = Number(readDurable(ORDER_STEP_SESSION_KEY));
    if (raw === 1 || raw === 2 || raw === 3 || raw === 4) return raw;
  } catch {
    // Ignore storage read error
  }
  return 1;
}

function getStepFields(step: 1 | 2 | 3 | 4): FormFieldKey[] {
  if (step === 1) return ['nama', 'whatsapp', 'email', 'sosmed'];
  if (step === 2)
    return [
      'jenisLayanan',
      'layananLainnya',
      'deadline',
      'jumlah',
      'format',
      'gaya',
      'tujuan',
      'budget',
    ];
  if (step === 3) return ['materi', 'materiPendukung', 'referensiUrl', 'catatan'];
  return [];
}

function getStepErrors(step: 1 | 2 | 3 | 4, allErrors: ValidationErrors): ValidationErrors {
  const fields = getStepFields(step);
  const subset: ValidationErrors = {};
  for (const key of fields) {
    if (allErrors[key]) subset[key] = allErrors[key];
  }
  return subset;
}

function validateOrderForm(data: OrderFormData): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!data.nama.trim()) {
    errors.nama = 'Nama lengkap wajib diisi.';
  }

  const digits = data.whatsapp.replace(/\D/g, '');
  if (!data.whatsapp.trim()) {
    errors.whatsapp = 'Nomor WhatsApp wajib diisi.';
  } else if (digits.length < 9 || digits.length > 15) {
    errors.whatsapp = 'Masukkan nomor WhatsApp yang valid (9–15 digit).';
  }

  if (data.email.trim()) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(data.email.trim())) {
      errors.email = 'Format email tidak valid.';
    }
  }

  if (!data.jenisLayanan.trim()) {
    errors.jenisLayanan = 'Pilih jenis layanan terlebih dahulu.';
  }

  if (data.jenisLayanan === 'Lainnya' && !data.layananLainnya.trim()) {
    errors.layananLainnya = 'Sebutkan layanan yang dibutuhkan.';
  }

  if (data.jumlah.trim()) {
    const qty = Number(data.jumlah);
    if (!Number.isFinite(qty) || qty < 1) {
      errors.jumlah = 'Jumlah minimal 1.';
    }
  }

  if (!data.deadline.trim()) {
    errors.deadline = 'Pilih tanggal deadline pengerjaan.';
  } else if (data.deadline < getMinDate(1)) {
    errors.deadline = 'Deadline minimal 1 hari dari hari ini.';
  }

  return errors;
}

export default function Store({ isOrderView = false }: StoreProps) {
  const { t } = useLanguage();
  const getCleanPhone = (phoneStr?: string) => normalizeWhatsAppNumber(phoneStr || ADMIN_WHATSAPP_NUMBER);

  const deduplicatePosters = (list: PromoPosterItem[]): PromoPosterItem[] => {
    const seen = new Set<string>();
    return (list || []).map((p, idx) => {
      let id = (p.id || `poster-${idx + 1}`).toString().trim();
      if (seen.has(id)) {
        id = `${id}-${idx + 1}`;
      }
      seen.add(id);
      return { ...p, id };
    });
  };

  const [promoPosters, setPromoPosters] = useState<PromoPosterItem[]>(() => {
    const s = getStoredSettings();
    const raw = s.promoPosters && s.promoPosters.length > 0 ? s.promoPosters : [];
    return deduplicatePosters(raw);
  });

  const [whatsappNumber, setWhatsappNumber] = useState(() => {
    return getCleanPhone(getStoredSettings().contactPhone);
  });

  useEffect(() => {
    const handleSettingsUpdate = (e: any) => {
      if (e.detail?.promoPosters) {
        setPromoPosters(deduplicatePosters(e.detail.promoPosters));
      }
      if (e.detail?.contactPhone) {
        setWhatsappNumber(getCleanPhone(e.detail.contactPhone));
      }
    };
    window.addEventListener('app_settings_updated', handleSettingsUpdate);

    const unsubscribe = subscribeSettingsRealtime((nextSettings) => {
      if (nextSettings?.promoPosters) {
        setPromoPosters(deduplicatePosters(nextSettings.promoPosters));
      }
      if (nextSettings?.contactPhone) {
        setWhatsappNumber(getCleanPhone(nextSettings.contactPhone));
      }
    });

    return () => {
      window.removeEventListener('app_settings_updated', handleSettingsUpdate);
      unsubscribe();
    };
  }, []);

  const initialDraft = useMemo(() => readDraftFromSession(), []);
  const [formData, setFormData] = useState<OrderFormData>(initialDraft.data);
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(() =>
    initialDraft.hasDraft ? readStepFromSession() : 1
  );
  const step4EnteredAtRef = useRef<number>(0);
  const [isDraftLoaded, setIsDraftLoaded] = useState<boolean>(initialDraft.hasDraft);
  const [touched, setTouched] = useState<Partial<Record<FormFieldKey, boolean>>>({});
  const [hasSubmittedOnce, setHasSubmittedOnce] = useState(false);

  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const initialOrderIdentity = useMemo(() => readOrderIdentityFromSession(), []);
  const activeOrderIdRef = useRef<string>(initialOrderIdentity?.id || '');
  const shouldResetIdentityOnCloseRef = useRef(false);
  const [activeOrderCode, setActiveOrderCode] = useState<string>(
    initialOrderIdentity?.orderCode || ''
  );
  const [orderSyncNotice, setOrderSyncNotice] = useState<string | null>(null);
  const [showWaConfirmModal, setShowWaConfirmModal] = useState(false);
  const orderSyncedInModalRef = useRef(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [showCancelPopup, setShowCancelPopup] = useState(false);
  const [showNavPopup, setShowNavPopup] = useState(false);
  const [pendingNavView, setPendingNavView] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useHideHeaderWhileOpen(
    showWaConfirmModal || showPaymentModal || showServiceModal || showCancelPopup || showNavPopup,
    'store-modal'
  );

  // Clean up any legacy draft cookie on mount
  useEffect(() => {
    deleteCookie('order_draft');
  }, []);

  // Auto-save form draft to sessionStorage whenever form values change
  const hasAnyContent = useMemo(
    () =>
      Object.values(formData).some(
        (v) => typeof v === 'string' && v.trim().length > 0
      ),
    [formData]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hasAnyContent) {
      writeDurable(ORDER_DRAFT_SESSION_KEY, JSON.stringify(formData));
      writeDurable(ORDER_STEP_SESSION_KEY, String(currentStep));
    } else {
      removeDurable(ORDER_DRAFT_SESSION_KEY);
      removeDurable(ORDER_STEP_SESSION_KEY);
    }
  }, [formData, currentStep, hasAnyContent]);

  const errors = useMemo(() => validateOrderForm(formData), [formData]);

  const showFieldError = (field: FormFieldKey): string | undefined => {
    if (hasSubmittedOnce || touched[field]) {
      return errors[field];
    }
    return undefined;
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  useEffect(() => {
    const handleNavRequest = (e: any) => {
      if (formData.jenisLayanan) {
        e.preventDefault();
        setPendingNavView(e.detail.view);
        setShowNavPopup(true);
      }
    };
    window.addEventListener('requestChangeView', handleNavRequest);
    return () => window.removeEventListener('requestChangeView', handleNavRequest);
  }, [formData.jenisLayanan]);

  useEffect(() => {
    if (showCancelPopup || showNavPopup || showPaymentModal || showServiceModal) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [showCancelPopup, showNavPopup, showPaymentModal, showServiceModal]);

  const clearForm = () => {
    setFormData({ ...EMPTY_FORM });
    setCurrentStep(1);
    setTouched({});
    setHasSubmittedOnce(false);
    setIsDraftLoaded(false);
    activeOrderIdRef.current = '';
    shouldResetIdentityOnCloseRef.current = false;
    setActiveOrderCode('');
    setOrderSyncNotice(null);
    removeDurable(ORDER_DRAFT_SESSION_KEY);
    removeDurable(ORDER_STEP_SESSION_KEY);
    removeDurable(ORDER_IDENTITY_SESSION_KEY);
    deleteCookie('order_draft');
  };

  const confirmCancelOrder = () => {
    clearForm();
    setShowCancelPopup(false);
    showToast('Isian formulir telah dikosongkan.');
  };

  const navDiscard = () => {
    clearForm();
    setShowNavPopup(false);
    if (pendingNavView) {
      window.dispatchEvent(
        new CustomEvent('forceChangeView', { detail: { view: pendingNavView } })
      );
    }
  };

  const navKeepDraft = () => {
    writeDurable(ORDER_DRAFT_SESSION_KEY, JSON.stringify(formData));
    writeDurable(ORDER_STEP_SESSION_KEY, String(currentStep));
    setIsDraftLoaded(true);
    setShowNavPopup(false);
    if (pendingNavView) {
      window.dispatchEvent(
        new CustomEvent('forceChangeView', { detail: { view: pendingNavView } })
      );
    }
  };

  const navStay = () => {
    setShowNavPopup(false);
    setPendingNavView(null);
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const field = e.target.name as FormFieldKey;
    const val = e.target.value;
    setFormData((prev) => ({ ...prev, [field]: val }));
  };

  const handleBlur = (
    e: React.FocusEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const field = e.target.name as FormFieldKey;
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  const toAbsoluteReferenceUrl = (rawUrl?: string): string => {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (typeof window !== 'undefined' && trimmed.startsWith('/')) {
      return `${window.location.origin}${trimmed}`;
    }
    return trimmed;
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const url = await compressAndUpload(file, 'orders');
      const finalUrl = toAbsoluteReferenceUrl(url);
      if (finalUrl) {
        setFormData((prev) => ({ ...prev, referensiUrl: finalUrl }));
        showToast('Gambar referensi berhasil diunggah.');
      } else {
        throw new Error('URL upload kosong');
      }
    } catch (error) {
      console.warn('Upload error:', error);
      showToast('Gagal mengunggah file. Anda dapat mengirimnya langsung via WhatsApp.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const getPriceBreakdown = () => {
    let total = 0;
    const breakdown: Array<{ label: string; price: number }> = [];

    const layanan = formData.jenisLayanan?.toLowerCase() || '';
    if (layanan === 'poster') {
      const jumlahPoster = Math.max(1, parseInt(formData.jumlah, 10) || 1);
      const posterPrice =
        jumlahPoster <= 5 ? jumlahPoster * 20000 : 5 * 20000 + (jumlahPoster - 5) * 10000;
      total += posterPrice;
      const label =
        jumlahPoster > 1
          ? `Layanan (Poster - ${jumlahPoster} Desain${jumlahPoster > 5 ? ' [Hemat >5 pcs]' : ''})`
          : 'Layanan (Poster)';
      breakdown.push({ label, price: posterPrice });
    } else if (layanan === 'feed & story instagram') {
      total += 20000;
      breakdown.push({ label: 'Layanan (Feed & Story)', price: 20000 });
    } else if (layanan === 'sertifikat') {
      total += 35000;
      breakdown.push({ label: 'Layanan (Sertifikat)', price: 35000 });
    } else if (layanan === 'undangan') {
      total += 15000;
      breakdown.push({ label: 'Layanan (Undangan)', price: 15000 });
    } else if (layanan === 'banner') {
      total += 30000;
      breakdown.push({ label: 'Layanan (Banner)', price: 30000 });
    } else if (layanan === 'powerpoint') {
      total += 5000;
      breakdown.push({ label: 'Layanan (PowerPoint)', price: 5000 });
    } else if (layanan !== '') {
      total += 5000;
      breakdown.push({
        label: `Layanan (${
          formData.jenisLayanan === 'Lainnya'
            ? formData.layananLainnya || 'Lainnya'
            : formData.jenisLayanan
        })`,
        price: 5000,
      });
    }

    const tujuanLen = (formData.tujuan || '').length;
    if (tujuanLen > 0) {
      if (tujuanLen < 100) {
        total += 5000;
        breakdown.push({ label: 'Tujuan (Singkat)', price: 5000 });
      } else {
        total += 10000;
        breakdown.push({ label: 'Tujuan (Detail)', price: 10000 });
      }
    }

    const gayaStr = formData.gaya || '';
    const gayaCount = gayaStr
      ? gayaStr.split(',').filter((s: string) => s.trim().length > 0).length
      : 0;
    if (gayaCount > 0) {
      total += gayaCount * 2000;
      breakdown.push({ label: `Gaya Desain (${gayaCount})`, price: gayaCount * 2000 });
    }

    const jumlahVal = parseInt(formData.jumlah, 10) || 0;
    if (layanan === 'feed & story instagram' && jumlahVal > 0) {
      total += jumlahVal * 3000;
      breakdown.push({ label: `Jumlah (${jumlahVal})`, price: jumlahVal * 3000 });
    } else if (layanan === 'powerpoint' && jumlahVal > 0) {
      total += jumlahVal * 5000;
      breakdown.push({ label: `Jumlah Slide (${jumlahVal})`, price: jumlahVal * 5000 });
    }

    if (formData.deadline) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const deadlineDate = new Date(formData.deadline);
      deadlineDate.setHours(0, 0, 0, 0);

      const diffDays = Math.ceil(
        (deadlineDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
      );

      if (diffDays <= 1) {
        total += 30000;
        breakdown.push({ label: 'Deadline (1 Hari)', price: 30000 });
      } else if (diffDays === 2) {
        total += 20000;
        breakdown.push({ label: 'Deadline (2 Hari)', price: 20000 });
      } else if (diffDays === 3) {
        total += 10000;
        breakdown.push({ label: 'Deadline (3 Hari)', price: 10000 });
      } else if (diffDays === 4) {
        total += 5000;
        breakdown.push({ label: 'Deadline (4 Hari)', price: 5000 });
      }
    }

    return { total, breakdown };
  };

  const formatIDR = (val: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(val);

  const formatDeadlineIndonesia = (deadlineStr?: string): string => {
    const raw = String(deadlineStr || '').trim();
    if (!raw) return '-';
    try {
      const dateObj = new Date(`${raw}T00:00:00`);
      if (Number.isNaN(dateObj.getTime())) return raw;
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(dateObj);
    } catch {
      return raw;
    }
  };

  const getEstimatedWorkDuration = (deadlineStr?: string): string => {
    const raw = String(deadlineStr || '').trim();
    if (!raw) return 'Menyesuaikan konfirmasi';
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const deadlineDate = new Date(`${raw}T00:00:00`);
      deadlineDate.setHours(0, 0, 0, 0);
      if (Number.isNaN(deadlineDate.getTime())) return 'Menyesuaikan konfirmasi';
      const diffDays = Math.ceil(
        (deadlineDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (diffDays <= 1) return '1 Hari (Prioritas Kilat)';
      return `${diffDays} Hari Kerja`;
    } catch {
      return 'Menyesuaikan konfirmasi';
    }
  };

  const scrollToFirstError = (errs: ValidationErrors) => {
    const fieldOrder: FormFieldKey[] = [
      'nama',
      'whatsapp',
      'email',
      'jenisLayanan',
      'layananLainnya',
      'jumlah',
      'deadline',
    ];
    const firstKey = fieldOrder.find((k) => Boolean(errs[k]));
    if (!firstKey) return;
    const target = document.getElementById(`order-field-${firstKey}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (typeof (target as HTMLInputElement).focus === 'function') {
        setTimeout(() => (target as HTMLInputElement).focus({ preventScroll: true }), 250);
      }
    }
  };

  const scrollToFormTop = () => {
    const storeEl = document.getElementById('order-stepper-top') || document.getElementById('store');
    if (storeEl) {
      storeEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const goToStep = (targetStep: 1 | 2 | 3 | 4) => {
    if (targetStep === currentStep) return;
    // Allow moving backwards freely
    if (targetStep < currentStep) {
      setCurrentStep(targetStep);
      scrollToFormTop();
      return;
    }
    // Validate every step before the target step when advancing forward
    for (let s = 1 as number; s < targetStep; s++) {
      const stepNum = s as 1 | 2 | 3 | 4;
      const stepErrs = getStepErrors(stepNum, errors);
      if (Object.keys(stepErrs).length > 0) {
        const nextTouched: Partial<Record<FormFieldKey, boolean>> = {};
        for (const key of getStepFields(stepNum)) {
          nextTouched[key] = true;
        }
        setTouched((prev) => ({ ...prev, ...nextTouched }));
        setCurrentStep(stepNum);
        showToast('Lengkapi kolom wajib terlebih dahulu sebelum melanjutkan.');
        setTimeout(() => scrollToFirstError(stepErrs), 80);
        return;
      }
    }
    if (targetStep === 4) {
      step4EnteredAtRef.current = Date.now();
    }
    setCurrentStep(targetStep);
    scrollToFormTop();
  };

  const handleNextStep = () => {
    const stepErrs = getStepErrors(currentStep, errors);
    if (Object.keys(stepErrs).length > 0) {
      const nextTouched: Partial<Record<FormFieldKey, boolean>> = {};
      for (const key of getStepFields(currentStep)) {
        nextTouched[key] = true;
      }
      setTouched((prev) => ({ ...prev, ...nextTouched }));
      showToast('Periksa kembali kolom wajib pada langkah ini.');
      scrollToFirstError(stepErrs);
      return;
    }
    if (currentStep < 4) {
      const next = (currentStep + 1) as 1 | 2 | 3 | 4;
      if (next === 4) {
        step4EnteredAtRef.current = Date.now();
      }
      setCurrentStep(next);
      scrollToFormTop();
    }
  };

  const handlePrevStep = () => {
    if (currentStep > 1) {
      setCurrentStep((currentStep - 1) as 1 | 2 | 3 | 4);
      scrollToFormTop();
    }
  };

  const ensureOrderIdentity = (): StoredOrderIdentity => {
    const existingId = activeOrderIdRef.current;
    if (existingId && isValidOrderCode(activeOrderCode)) {
      return { id: existingId, orderCode: activeOrderCode };
    }
    const stored = readOrderIdentityFromSession();
    if (stored) {
      activeOrderIdRef.current = stored.id;
      setActiveOrderCode(stored.orderCode);
      return stored;
    }
    const nextIdentity: StoredOrderIdentity = {
      id: `order_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      orderCode: generateOrderCode(),
    };
    activeOrderIdRef.current = nextIdentity.id;
    setActiveOrderCode(nextIdentity.orderCode);
    saveOrderIdentityToSession(nextIdentity);
    return nextIdentity;
  };

  const buildOrderPayload = (identity: StoredOrderIdentity) => {
    const layanan =
      formData.jenisLayanan === 'Lainnya'
        ? formData.layananLainnya || 'Lainnya'
        : formData.jenisLayanan;
    const selectedService = servicesList.find((s) => s.name === formData.jenisLayanan);
    const kategoriDesain =
      selectedService?.category ||
      (formData.jenisLayanan === 'Lainnya' ? 'Kustom Khusus' : '-');
    const referensiLink = formData.referensiUrl
      ? toAbsoluteReferenceUrl(formData.referensiUrl)
      : '';

    const { total, breakdown } = getPriceBreakdown();
    const estimasiWaktuPengerjaan = getEstimatedWorkDuration(formData.deadline);

    return {
      id: identity.id,
      orderCode: identity.orderCode,
      nama: formData.nama.trim(),
      whatsapp: formData.whatsapp.trim(),
      email: formData.email.trim() || '',
      sosmed: formData.sosmed.trim() || '',
      layanan,
      kategori: kategoriDesain,
      tujuan: formData.tujuan.trim() || '',
      gaya: formData.gaya.trim() || '',
      format: formData.format.trim() || '',
      jumlah: formData.jumlah.trim() || '1',
      deadline: formData.deadline || '',
      estimasiWaktu: estimasiWaktuPengerjaan,
      budget: formData.budget.trim() || '',
      referensiUrl: referensiLink,
      materi: formData.materi.trim() || '',
      materiPendukung: formData.materiPendukung.trim() || '',
      catatan: formData.catatan.trim() || '',
      breakdown,
      totalEstimasi: total,
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
  };

  const syncOrderToBackend = async (identity: StoredOrderIdentity, clearNoticeOnSuccess = true) => {
    const orderRecord = buildOrderPayload(identity);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        cache: 'no-store',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderRecord),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      const canonicalCode = String(data?.orderCode || data?.order?.orderCode || '').trim();
      if (isValidOrderCode(canonicalCode) && canonicalCode !== identity.orderCode) {
        const updatedIdentity: StoredOrderIdentity = {
          id: identity.id,
          orderCode: canonicalCode,
        };
        activeOrderIdRef.current = updatedIdentity.id;
        setActiveOrderCode(canonicalCode);
        saveOrderIdentityToSession(updatedIdentity);
      }
      if (clearNoticeOnSuccess) {
        setOrderSyncNotice(null);
      }
      return true;
    } catch (err) {
      console.warn('Notice: Order record background sync:', err);
      setOrderSyncNotice(
        'Data pesanan sedang disinkronkan ulang ke sistem admin. Anda tetap dapat menyimpan gambar dan melanjutkan ke WhatsApp.'
      );
      return false;
    }
  };

  const handleSendToWhatsApp = () => {
    // Guard against accidental click bleed-through immediately after transitioning from Step 3 to Step 4
    if (currentStep !== 4) return;
    if (Date.now() - step4EnteredAtRef.current < 450) return;

    setHasSubmittedOnce(true);

    const currentErrors = validateOrderForm(formData);
    if (Object.keys(currentErrors).length > 0) {
      const firstBadStep: 1 | 2 | 3 =
        Object.keys(getStepErrors(1, currentErrors)).length > 0
          ? 1
          : Object.keys(getStepErrors(2, currentErrors)).length > 0
          ? 2
          : 3;
      setCurrentStep(firstBadStep);
      showToast('Periksa kembali kolom yang ditandai sebelum mengirim.');
      setTimeout(() => scrollToFirstError(currentErrors), 100);
      return;
    }

    if (isUploading) {
      showToast('Tunggu sebentar, gambar referensi sedang diunggah...');
      return;
    }
    if (isSubmitting) return;

    const identity = ensureOrderIdentity();
    orderSyncedInModalRef.current = false;
    shouldResetIdentityOnCloseRef.current = false;
    setOrderSyncNotice(null);
    setShowWaConfirmModal(true);

    // Segera simpan/upsert seluruh informasi pesanan + kode 6 digit ke backend saat pop-up dibuka
    void syncOrderToBackend(identity);
  };

  const handleProceedWhatsAppFromModal = () => {
    if (orderSyncedInModalRef.current) return;
    orderSyncedInModalRef.current = true;
    shouldResetIdentityOnCloseRef.current = true;
    setIsSubmitting(true);

    try {
      const identity = ensureOrderIdentity();
      // Idempotent upsert dengan id & kode pemesanan yang sama (tanpa duplikasi)
      void syncOrderToBackend(identity);

      // Bersihkan seluruh informasi pemesanan di menu Order saat klien menekan Selesai masuk ke WhatsApp
      clearForm();
      setShowWaConfirmModal(false);
    } finally {
      setTimeout(() => setIsSubmitting(false), 400);
    }
  };

  const handleCloseWaModal = () => {
    setShowWaConfirmModal(false);
    if (shouldResetIdentityOnCloseRef.current) {
      shouldResetIdentityOnCloseRef.current = false;
      activeOrderIdRef.current = '';
      setActiveOrderCode('');
      setOrderSyncNotice(null);
      saveOrderIdentityToSession(null);
    }
  };

  const selectedServiceObj = servicesList.find((s) => s.name === formData.jenisLayanan);
  const SelectedServiceIcon = selectedServiceObj ? selectedServiceObj.icon : LayoutTemplate;
  const priceSummary = getPriceBreakdown();
  const isExpressDeadline = formData.deadline === getMinDate(1);

  const fieldBaseClass =
    'w-full min-h-[48px] px-4 py-3 rounded-xl bg-white dark:bg-zinc-900/90 border text-zinc-950 dark:text-zinc-50 text-[15px] font-medium placeholder:text-zinc-400 dark:placeholder:text-zinc-500 outline-none transition-colors focus:ring-2 focus:ring-zinc-900/15 dark:focus:ring-white/20';

  const getFieldBorderClass = (field: FormFieldKey) =>
    showFieldError(field)
      ? 'border-red-500 dark:border-red-500/80 focus:border-red-500'
      : 'border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white';

  const renderFieldError = (field: FormFieldKey) => {
    const err = showFieldError(field);
    if (!err) return null;
    return (
      <p
        role="alert"
        className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
      >
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{err}</span>
      </p>
    );
  };

  return (
    <section
      id="store"
      className={`pt-6 md:pt-10 ${
        isOrderView ? 'pb-16 min-h-screen' : 'pb-10 md:pb-12'
      } bg-transparent relative scroll-mt-24 md:scroll-mt-32`}
    >
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-[99999] px-5 py-3 rounded-2xl bg-zinc-900/95 text-white dark:bg-white/95 dark:text-black shadow-2xl backdrop-blur-md text-xs font-semibold max-w-[90vw] text-center pointer-events-none"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="w-full max-w-2xl mx-auto px-6 sm:px-8">
        {/* Clean Minimalist Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-left sm:text-center mb-8 md:mb-10"
        >
          <div className="flex flex-wrap items-center sm:justify-center gap-2.5 mb-2">
            <span className="text-[11px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 tracking-[0.18em] uppercase">
              {t('nav.order')}
            </span>
            {(isDraftLoaded || hasAnyContent) && (
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                · Draft tersimpan otomatis
              </span>
            )}
          </div>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-zinc-950 dark:text-white tracking-tight leading-[1.15]">
            {t('store.title')}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-2 leading-relaxed">
            Isi singkat di bawah ini, lalu kirim langsung dalam format struk ke WhatsApp.
          </p>

          <div className="mt-4 flex flex-wrap items-center sm:justify-center gap-3">
            <a
              href={`https://api.whatsapp.com/send?phone=${getCleanPhone(whatsappNumber)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/15 transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Konsultasi cepat via WhatsApp</span>
            </a>
            {hasAnyContent && (
              <button
                type="button"
                onClick={() => setShowCancelPopup(true)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-medium text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset form</span>
              </button>
            )}
          </div>
        </motion.div>

        {/* Minimalist Step Progress Indicator */}
        <div id="order-stepper-top" className="mb-8 scroll-mt-24">
          <div className="relative flex items-center justify-between">
            {/* Base Track */}
            <div className="absolute left-4 right-4 top-4 h-[2px] bg-zinc-200 dark:bg-zinc-800 rounded-full" />
            {/* Active Progress Track */}
            <div
              className="absolute left-4 top-4 h-[2px] bg-zinc-950 dark:bg-white rounded-full transition-all duration-300 ease-out"
              style={{
                width: `calc((100% - 2rem) * ${(currentStep - 1) / (ORDER_STEPS.length - 1)})`,
              }}
            />

            {ORDER_STEPS.map((step) => {
              const isCompleted = currentStep > step.id;
              const isActive = currentStep === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => goToStep(step.id)}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`Langkah ${step.id}: ${step.title}`}
                  className="relative z-10 flex flex-col items-center gap-2 group cursor-pointer"
                >
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold tabular-nums transition-all duration-200 ${
                      isCompleted
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : isActive
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 ring-4 ring-zinc-950/10 dark:ring-white/15'
                        : 'bg-white dark:bg-[#0A0A0A] text-zinc-400 dark:text-zinc-500 border border-zinc-300 dark:border-zinc-700 group-hover:border-zinc-500'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : step.id}
                  </span>
                  <span
                    className={`text-[11px] font-semibold tracking-tight transition-colors ${
                      isActive
                        ? 'text-zinc-950 dark:text-white'
                        : isCompleted
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    {step.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-5 pt-4 border-t border-zinc-200/80 dark:border-zinc-800/80 flex items-baseline justify-between gap-3">
            <div>
              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                {ORDER_STEPS[currentStep - 1].title}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {ORDER_STEPS[currentStep - 1].subtitle}
              </p>
            </div>
            <span className="text-[11px] font-mono font-semibold tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
              {currentStep}/{ORDER_STEPS.length}
            </span>
          </div>
        </div>

        {/* Multi-Step Minimalist Order Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (currentStep < 4) {
              handleNextStep();
            }
          }}
          noValidate
          className="pb-6"
        >
          <AnimatePresence mode="wait">
            {/* STEP 1: DATA PEMESAN */}
            {currentStep === 1 && (
              <motion.fieldset
                key="order-step-1"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
              >
                <legend className="sr-only">Data Pemesan</legend>

                <div>
                  <label
                    htmlFor="order-field-nama"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Nama lengkap <span className="text-red-500">*</span>
                  </label>
                  <FastInput
                    id="order-field-nama"
                    type="text"
                    name="nama"
                    autoComplete="name"
                    value={formData.nama}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="Contoh: Budi Santoso"
                    aria-invalid={Boolean(showFieldError('nama'))}
                    className={`${fieldBaseClass} ${getFieldBorderClass('nama')}`}
                  />
                  {renderFieldError('nama')}
                </div>

                <div>
                  <label
                    htmlFor="order-field-whatsapp"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Nomor WhatsApp <span className="text-red-500">*</span>
                  </label>
                  <FastInput
                    id="order-field-whatsapp"
                    type="tel"
                    inputMode="tel"
                    name="whatsapp"
                    autoComplete="tel"
                    value={formData.whatsapp}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="081234567890"
                    aria-invalid={Boolean(showFieldError('whatsapp'))}
                    className={`${fieldBaseClass} ${getFieldBorderClass('whatsapp')}`}
                  />
                  {renderFieldError('whatsapp')}
                </div>

                <div>
                  <label
                    htmlFor="order-field-email"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Email{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastInput
                    id="order-field-email"
                    type="email"
                    inputMode="email"
                    name="email"
                    autoComplete="email"
                    value={formData.email}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="nama@email.com"
                    aria-invalid={Boolean(showFieldError('email'))}
                    className={`${fieldBaseClass} ${getFieldBorderClass('email')}`}
                  />
                  {renderFieldError('email')}
                </div>

                <div>
                  <label
                    htmlFor="order-field-sosmed"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Brand / Instansi / Instagram{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastInput
                    id="order-field-sosmed"
                    type="text"
                    name="sosmed"
                    value={formData.sosmed}
                    onChange={handleChange}
                    placeholder="@namabrand atau nama usaha"
                    className={`${fieldBaseClass} border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white`}
                  />
                </div>
              </motion.fieldset>
            )}

            {/* STEP 2: DETAIL PESANAN */}
            {currentStep === 2 && (
              <motion.fieldset
                key="order-step-2"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
              >
                <legend className="sr-only">Detail Pesanan</legend>

                <div>
                  <label
                    htmlFor="order-field-jenisLayanan"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Jenis layanan <span className="text-red-500">*</span>
                  </label>
                  <button
                    id="order-field-jenisLayanan"
                    type="button"
                    onClick={() => {
                      setTouched((prev) => ({ ...prev, jenisLayanan: true }));
                      setShowServiceModal(true);
                    }}
                    aria-invalid={Boolean(showFieldError('jenisLayanan'))}
                    className={`w-full min-h-[48px] px-4 py-3 rounded-xl bg-white dark:bg-zinc-900/90 border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${getFieldBorderClass(
                      'jenisLayanan'
                    )}`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <SelectedServiceIcon className="w-4 h-4 text-zinc-500 shrink-0" />
                      <span
                        className={`text-[15px] font-medium truncate ${
                          formData.jenisLayanan
                            ? 'text-zinc-950 dark:text-zinc-50'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {formData.jenisLayanan || 'Pilih jenis layanan desain'}
                      </span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                  </button>
                  {renderFieldError('jenisLayanan')}
                </div>

                {formData.jenisLayanan === 'Lainnya' && (
                  <div>
                    <label
                      htmlFor="order-field-layananLainnya"
                      className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                    >
                      Sebutkan layanan <span className="text-red-500">*</span>
                    </label>
                    <FastInput
                      id="order-field-layananLainnya"
                      type="text"
                      name="layananLainnya"
                      value={formData.layananLainnya}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      placeholder="Contoh: Menu kafe, cover buku, ID card"
                      aria-invalid={Boolean(showFieldError('layananLainnya'))}
                      className={`${fieldBaseClass} ${getFieldBorderClass('layananLainnya')}`}
                    />
                    {renderFieldError('layananLainnya')}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="order-field-deadline"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Deadline pengerjaan <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="order-field-deadline"
                    type="date"
                    name="deadline"
                    min={getMinDate(1)}
                    value={formData.deadline}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    aria-invalid={Boolean(showFieldError('deadline'))}
                    className={`${fieldBaseClass} ${getFieldBorderClass('deadline')}`}
                  />
                  {renderFieldError('deadline')}
                  {isExpressDeadline && !showFieldError('deadline') && (
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                      <Info className="w-3.5 h-3.5 shrink-0" />
                      <span>Pengerjaan kilat 1 hari mungkin dikenakan biaya prioritas.</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="order-field-jumlah"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Jumlah desain / slide{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastInput
                    id="order-field-jumlah"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    name="jumlah"
                    value={formData.jumlah}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="1"
                    aria-invalid={Boolean(showFieldError('jumlah'))}
                    className={`${fieldBaseClass} ${getFieldBorderClass('jumlah')}`}
                  />
                  {renderFieldError('jumlah')}
                </div>

                <div>
                  <label
                    htmlFor="order-field-format"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Ukuran / format{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastInput
                    id="order-field-format"
                    type="text"
                    name="format"
                    value={formData.format}
                    onChange={handleChange}
                    placeholder="Contoh: A4, 1080×1350 px, Story 9:16"
                    className={`${fieldBaseClass} border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="order-field-gaya"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Gaya visual{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastInput
                    id="order-field-gaya"
                    type="text"
                    name="gaya"
                    value={formData.gaya}
                    onChange={handleChange}
                    placeholder="Contoh: Minimalis, elegan, modern, bold"
                    className={`${fieldBaseClass} border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="order-field-tujuan"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Tujuan penggunaan{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastInput
                    id="order-field-tujuan"
                    type="text"
                    name="tujuan"
                    value={formData.tujuan}
                    onChange={handleChange}
                    placeholder="Contoh: Promosi Instagram, cetak banner acara"
                    className={`${fieldBaseClass} border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="order-field-budget"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Perkiraan budget{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastInput
                    id="order-field-budget"
                    type="text"
                    name="budget"
                    value={formData.budget}
                    onChange={handleChange}
                    placeholder="Contoh: Rp 50.000 – Rp 150.000"
                    className={`${fieldBaseClass} border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white`}
                  />
                </div>
              </motion.fieldset>
            )}

            {/* STEP 3: CATATAN & MATERI */}
            {currentStep === 3 && (
              <motion.fieldset
                key="order-step-3"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
              >
                <legend className="sr-only">Catatan & Materi</legend>

                <div>
                  <label
                    htmlFor="order-field-materi"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Briefing / teks di dalam desain{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastTextarea
                    id="order-field-materi"
                    name="materi"
                    rows={4}
                    value={formData.materi}
                    onChange={handleChange}
                    placeholder="Tuliskan judul, isi teks, tanggal acara, atau konsep yang diinginkan..."
                    className={`${fieldBaseClass} min-h-[120px] resize-y border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="order-field-materiPendukung"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Link aset / logo / Drive{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastInput
                    id="order-field-materiPendukung"
                    type="url"
                    inputMode="url"
                    name="materiPendukung"
                    value={formData.materiPendukung}
                    onChange={handleChange}
                    placeholder="https://drive.google.com/..."
                    className={`${fieldBaseClass} border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white`}
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5">
                    Gambar referensi{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <div className="relative min-h-[112px] rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-zinc-900 dark:hover:border-white bg-zinc-50/70 dark:bg-zinc-900/40 px-4 py-5 flex items-center justify-center text-center transition-colors cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      aria-label="Upload gambar referensi"
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    />
                    {isUploading ? (
                      <div className="flex items-center gap-2.5 text-sm font-medium text-zinc-700 dark:text-zinc-200">
                        <UploadCloud className="w-5 h-5 animate-bounce" />
                        <span>Mengunggah gambar...</span>
                      </div>
                    ) : formData.referensiUrl ? (
                      <div className="flex items-center gap-3.5 text-left w-full">
                        <img
                          src={resolveImageUrl(formData.referensiUrl)}
                          alt="Referensi"
                          onError={handleImageError}
                          className="w-14 h-14 rounded-xl object-cover shrink-0 border border-emerald-500/70"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Referensi siap dikirim</span>
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                            Ketuk untuk mengganti gambar
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-zinc-500 dark:text-zinc-400">
                        <UploadCloud className="w-5 h-5 text-zinc-700 dark:text-zinc-300" />
                        <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                          Pilih gambar contoh gaya visual
                        </span>
                        <span className="text-xs">PNG, JPG, WebP (maks. 5MB)</span>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="order-field-catatan"
                    className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
                  >
                    Catatan tambahan{' '}
                    <span className="text-xs font-normal text-zinc-400">(opsional)</span>
                  </label>
                  <FastTextarea
                    id="order-field-catatan"
                    name="catatan"
                    rows={3}
                    value={formData.catatan}
                    onChange={handleChange}
                    placeholder="Request warna khusus, nuansa, atau info penting lainnya..."
                    className={`${fieldBaseClass} min-h-[96px] resize-y border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-white`}
                  />
                </div>
              </motion.fieldset>
            )}

            {/* STEP 4: KONFIRMASI & ESTIMASI */}
            {currentStep === 4 && (
              <motion.div
                key="order-step-4"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-6"
              >
                {/* Summary Groups */}
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800">
                  <div className="py-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                        Data Pemesan
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(1)}
                        className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        Ubah
                      </button>
                    </div>
                    <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                      {formData.nama || '-'}
                    </p>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                      {formData.whatsapp || '-'}
                      {formData.email.trim() ? ` · ${formData.email.trim()}` : ''}
                    </p>
                    {formData.sosmed.trim() && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {formData.sosmed.trim()}
                      </p>
                    )}
                  </div>

                  <div className="py-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                        Detail Pesanan
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(2)}
                        className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        Ubah
                      </button>
                    </div>
                    <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                      {formData.jenisLayanan === 'Lainnya'
                        ? formData.layananLainnya || 'Lainnya'
                        : formData.jenisLayanan || '-'}
                      {formData.jumlah.trim() ? ` (${formData.jumlah.trim()} pcs)` : ''}
                    </p>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                      Deadline: {formatDeadlineIndonesia(formData.deadline)} ·{' '}
                      {getEstimatedWorkDuration(formData.deadline)}
                    </p>
                    {(formData.format.trim() || formData.gaya.trim() || formData.budget.trim()) && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {[
                          formData.format.trim() && `Format: ${formData.format.trim()}`,
                          formData.gaya.trim() && `Gaya: ${formData.gaya.trim()}`,
                          formData.budget.trim() && `Budget: ${formData.budget.trim()}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="py-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                        Catatan & Materi
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(3)}
                        className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        Ubah
                      </button>
                    </div>
                    {formData.materi.trim() ? (
                      <p className="text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line line-clamp-4">
                        {formData.materi.trim()}
                      </p>
                    ) : (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Briefing detail dapat dilanjutkan langsung di WhatsApp.
                      </p>
                    )}
                    {formData.referensiUrl && (
                      <div className="flex items-center gap-2.5 pt-1">
                        <img
                          src={resolveImageUrl(formData.referensiUrl)}
                          alt="Referensi"
                          onError={handleImageError}
                          className="w-10 h-10 rounded-lg object-cover border border-emerald-500/60"
                        />
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          Gambar referensi terlampir
                        </span>
                      </div>
                    )}
                    {formData.catatan.trim() && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 pt-0.5">
                        Catatan: {formData.catatan.trim()}
                      </p>
                    )}
                  </div>
                </div>

                {/* Estimasi Biaya */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                      Estimasi Biaya
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPaymentModal(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Metode pembayaran</span>
                    </button>
                  </div>

                  {priceSummary.breakdown.length > 0 ? (
                    <div className="space-y-1.5">
                      {priceSummary.breakdown.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-sm text-zinc-600 dark:text-zinc-400"
                        >
                          <span>{item.label}</span>
                          <span className="tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                            {formatIDR(item.price)}
                          </span>
                        </div>
                      ))}
                      <div className="pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800/70 flex items-baseline justify-between">
                        <span className="text-sm font-bold text-zinc-950 dark:text-white">
                          Total estimasi
                        </span>
                        <span className="text-xl font-black tabular-nums text-zinc-950 dark:text-white">
                          {formatIDR(priceSummary.total)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Harga akhir akan dikonfirmasi kembali setelah briefing ditinjau di WhatsApp.
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Navigation Action Bar: always positioned cleanly below the last field of each section */}
          <div className="mt-8 pt-2">
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3">
              {currentStep > 1 && (
                <button
                  key="order-btn-prev"
                  type="button"
                  onClick={handlePrevStep}
                  disabled={isUploading || isSubmitting}
                  className="min-h-[52px] px-5 rounded-2xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.99] text-sm font-semibold flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Sebelumnya</span>
                </button>
              )}

              {currentStep < 4 ? (
                <button
                  key="order-btn-next"
                  type="button"
                  onClick={handleNextStep}
                  disabled={isUploading}
                  className="flex-1 min-h-[52px] px-6 rounded-2xl bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 active:scale-[0.99] text-white dark:text-zinc-950 text-[15px] font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer"
                >
                  <span>{isUploading ? 'Mengunggah gambar...' : 'Selanjutnya'}</span>
                  {!isUploading && <ArrowRight className="w-4 h-4 shrink-0" />}
                </button>
              ) : (
                <button
                  key="order-btn-send-wa"
                  type="button"
                  onClick={handleSendToWhatsApp}
                  disabled={isUploading || isSubmitting}
                  className="flex-1 min-h-[52px] px-6 rounded-2xl bg-[#25D366] hover:bg-[#20bd5a] active:scale-[0.99] text-white text-[15px] font-bold flex items-center justify-center gap-2.5 shadow-lg shadow-[#25D366]/20 transition-all disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>
                    {isUploading
                      ? 'Mengunggah gambar...'
                      : isSubmitting
                      ? 'Menyiapkan...'
                      : 'Kirim via WhatsApp'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* PAKET SPESIAL PILIHAN */}
      {(() => {
        const validActivePosters = promoPosters.filter(
          (p) =>
            p &&
            p.active !== false &&
            p.image &&
            typeof p.image === 'string' &&
            p.image.trim().length > 0
        );

        if (validActivePosters.length === 0) return null;

        return (
          <div
            id="promo-posters-section"
            className="w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-10 lg:px-14 mt-12 md:mt-16 pt-8 border-t border-zinc-200/70 dark:border-zinc-800/70"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-6 md:mb-8 gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 text-[11px] font-mono font-bold uppercase tracking-[0.16em] mb-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  <span>Promo & Penawaran Spesial</span>
                </div>
                <h3 className="text-xl md:text-2xl lg:text-3xl font-extrabold text-black dark:text-white tracking-tight">
                  Paket Spesial Pilihan
                </h3>
                <p className="text-xs md:text-sm text-zinc-500 dark:text-zinc-400 mt-1.5 max-w-xl leading-relaxed">
                  Pilih penawaran terbaik di bawah ini untuk proyek desain grafis, branding, atau kebutuhan visual Anda.
                </p>
              </div>
              <div className="text-xs font-medium text-zinc-400 dark:text-zinc-500 shrink-0">
                <span>{validActivePosters.length} Paket Pilihan</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6 lg:gap-8">
              {validActivePosters.map((poster, index) => {
                const isStoreLink =
                  poster.link === '#store' || poster.link === 'store' || !poster.link;
                const posterImgUrl = resolveImageUrl(poster.image);
                return (
                  <div
                    key={poster.id ? `${poster.id}-${index}` : `promo-poster-${index}`}
                    className="group bg-white dark:bg-[#111111] border border-zinc-200 dark:border-zinc-800/90 rounded-2xl p-3.5 md:p-4 flex flex-col justify-between transition-colors hover:border-zinc-300 dark:hover:border-zinc-700"
                  >
                    <div>
                      <div className="w-full aspect-[4/5] rounded-xl overflow-hidden relative bg-zinc-100 dark:bg-zinc-900">
                        <img
                          src={posterImgUrl}
                          alt={poster.title || `Poster Promosi #${index + 1}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                          loading="lazy"
                          onError={handleImageError}
                        />
                        <div className="absolute top-2.5 left-2.5 bg-black/80 dark:bg-white/95 text-white dark:text-black px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wider uppercase flex items-center gap-1">
                          <Tag className="w-3 h-3" />
                          <span>PROMO #{index + 1}</span>
                        </div>
                      </div>
                      <h4 className="text-sm font-bold text-black dark:text-white mt-3 mb-1 line-clamp-2 leading-snug">
                        {poster.title || `Penawaran Promo #${index + 1}`}
                      </h4>
                    </div>

                    <div className="pt-2 mt-1">
                      {isStoreLink ? (
                        <button
                          type="button"
                          onClick={() => {
                            const storeElement = document.getElementById('store');
                            if (storeElement) {
                              storeElement.scrollIntoView({ behavior: 'smooth' });
                            }
                          }}
                          className="w-full min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold bg-zinc-900 text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span>{poster.ctaText || 'Pesan Desain Ini'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <a
                          href={poster.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold bg-zinc-900 text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5 text-center"
                        >
                          <span>{poster.ctaText || 'Ambil Diskon'}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Payment Info Modal */}
      <AnimatePresence>
        {showPaymentModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowPaymentModal(false)}
            className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto"
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#111111] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] w-full max-w-lg border border-zinc-200 dark:border-zinc-800 shadow-2xl relative max-h-[88vh] flex flex-col"
            >
              <div className="flex items-start justify-between mb-4 pb-2">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs font-semibold mb-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Terverifikasi & Aman</span>
                  </div>
                  <h3 className="text-lg font-bold text-black dark:text-white">
                    Metode Pembayaran Resmi
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Transfer Bank dan E-Wallet utama Indonesia.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  aria-label="Tutup"
                  className="p-2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto pr-1 space-y-5 text-left pb-2">
                <div>
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2.5">
                    Transfer Bank Resmi
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                      <div className="w-[40px] shrink-0 flex items-center justify-start">
                        <BriLogo className="h-3.5 w-auto object-contain" />
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                          Bank BRI
                        </span>
                        <span className="block text-[10px] text-zinc-500">ATM / Antar Bank</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                      <div className="w-[40px] shrink-0 flex items-center justify-start">
                        <BrimoLogo className="h-3.5 w-auto object-contain" />
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                          BRImo
                        </span>
                        <span className="block text-[10px] text-zinc-500">Mobile Banking</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2.5">
                    Dompet Digital (E-Wallet)
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                      <div className="w-[40px] shrink-0 flex items-center justify-start">
                        <DanaLogo className="h-3.5 w-auto object-contain" />
                      </div>
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">DANA</span>
                    </div>
                    <div className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                      <div className="w-[40px] shrink-0 flex items-center justify-start">
                        <GopayLogo className="h-3.5 w-auto object-contain" />
                      </div>
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">GoPay</span>
                    </div>
                    <div className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                      <div className="w-[40px] shrink-0 flex items-center justify-start">
                        <OvoLogo className="h-3.5 w-auto object-contain" />
                      </div>
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">OVO</span>
                    </div>
                    <div className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                      <div className="w-[40px] shrink-0 flex items-center justify-start">
                        <ShopeePayLogo className="h-3.5 w-auto object-contain" />
                      </div>
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">
                        ShopeePay
                      </span>
                    </div>
                    <div className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 col-span-2">
                      <div className="w-[40px] shrink-0 flex items-center justify-start">
                        <LinkAjaLogo className="h-3.5 w-auto object-contain" />
                      </div>
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">
                        LinkAja!
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="min-h-[44px] px-5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Service Selection Modal */}
      <ServiceSelectModal
        isOpen={showServiceModal}
        onClose={() => setShowServiceModal(false)}
        selectedService={formData.jenisLayanan}
        onSelectService={(service) => {
          setFormData((prev) => ({
            ...prev,
            jenisLayanan: service,
            layananLainnya: service === 'Lainnya' ? prev.layananLainnya : '',
          }));
          setTouched((prev) => ({ ...prev, jenisLayanan: true }));
        }}
      />

      {/* WhatsApp Summary Confirmation & PNG Export Modal */}
      <OrderWhatsAppModal
        isOpen={showWaConfirmModal}
        onClose={handleCloseWaModal}
        onProceedWhatsApp={handleProceedWhatsAppFromModal}
        adminPhone={whatsappNumber}
        orderCode={activeOrderCode}
        syncNotice={orderSyncNotice}
        nama={formData.nama}
        whatsapp={formData.whatsapp}
        email={formData.email}
        sosmed={formData.sosmed}
        layanan={
          formData.jenisLayanan === 'Lainnya'
            ? formData.layananLainnya || 'Lainnya'
            : formData.jenisLayanan || '-'
        }
        jumlah={formData.jumlah}
        deadlineFormatted={formatDeadlineIndonesia(formData.deadline)}
        estimasiWaktu={getEstimatedWorkDuration(formData.deadline)}
        format={formData.format}
        gaya={formData.gaya}
        budget={formData.budget}
        materi={formData.materi}
        materiPendukung={formData.materiPendukung}
        referensiUrl={formData.referensiUrl ? toAbsoluteReferenceUrl(formData.referensiUrl) : ''}
        catatan={formData.catatan}
        breakdown={priceSummary.breakdown}
        totalEstimasi={priceSummary.total}
        formatIDR={formatIDR}
      />

      {/* Cancel / Reset Order Popup */}
      <AnimatePresence>
        {showCancelPopup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-black/40 backdrop-blur-sm"
            onClick={() => setShowCancelPopup(false)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-[#111111] rounded-3xl p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800"
            >
              <h3 className="text-lg font-bold text-black dark:text-white mb-2">
                Hapus isian formulir?
              </h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-6">
                Draft yang sudah diisi akan dikosongkan dari sesi ini.
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowCancelPopup(false)}
                  className="flex-1 min-h-[48px] px-4 rounded-xl font-semibold bg-zinc-100 dark:bg-zinc-800 text-black dark:text-white text-sm cursor-pointer"
                >
                  Kembali
                </button>
                <button
                  type="button"
                  onClick={confirmCancelOrder}
                  className="flex-1 min-h-[48px] px-4 rounded-xl font-semibold bg-red-600 text-white hover:bg-red-700 text-sm cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Navigation Intercept Popup */}
      <AnimatePresence>
        {showNavPopup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-black/40 backdrop-blur-sm"
            onClick={navStay}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-[#111111] rounded-3xl p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col gap-3"
            >
              <div className="mb-2">
                <h3 className="text-lg font-bold text-black dark:text-white mb-1.5">
                  Simpan draft pesanan?
                </h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Isian Anda disimpan sementara di sesi browser ini agar tidak hilang.
                </p>
              </div>
              <button
                type="button"
                onClick={navKeepDraft}
                className="w-full min-h-[48px] rounded-xl font-semibold bg-zinc-900 dark:bg-white text-white dark:text-black text-sm cursor-pointer"
              >
                Simpan & Lanjutkan
              </button>
              <button
                type="button"
                onClick={navDiscard}
                className="w-full min-h-[48px] rounded-xl font-semibold bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400 text-sm cursor-pointer"
              >
                Hapus Draft
              </button>
              <button
                type="button"
                onClick={navStay}
                className="w-full min-h-[48px] rounded-xl font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-sm cursor-pointer"
              >
                Tetap di Halaman
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
