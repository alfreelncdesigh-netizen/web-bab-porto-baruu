import { motion, AnimatePresence } from 'framer-motion';
import { Mail, ArrowUpRight, MessageSquare, Send, CheckCircle2, X, Clock, ChevronDown, ChevronUp, Check } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { SiteSettings } from '../types/site';
import { getStoredSettings, subscribeSettingsRealtime } from '../lib/contentStorage';
import { FastInput, FastTextarea } from './FastInput';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocaleForLanguage } from '../lib/dynamicTranslator';
import { 
  sectionStaggerContainer, 
  sectionHeaderItem, 
  sectionContentItem, 
  childGridContainer, 
  childGridCardItem 
} from '../lib/animationVariants';

const DUMMY_COMMENT_NAMES = new Set(['Rahmat Hidayat', 'Siti Nurhaliza', 'Dimas Pratama', 'Putri Ayu Lestari']);
const DUMMY_COMMENT_IDS = new Set(['msg_1730000101', 'msg_1730000102', 'msg_1730000103', 'msg_1730000104']);

export default function Contact() {
 const { t, language, translateDynamic, translateAsync } = useLanguage();
 const [formData, setFormData] = useState({ name: '', email: '', message: '' });
 const [isSubmitting, setIsSubmitting] = useState(false);
 const [isSuccess, setIsSuccess] = useState(false);
 const [messages, setMessages] = useState<any[]>([]);
 const [loadingMessages, setLoadingMessages] = useState(true);
 const [showAllComments, setShowAllComments] = useState(false);
 const [settings, setSettings] = useState<SiteSettings>(() => getStoredSettings());
 const [toast, setToast] = useState<{ show: boolean; type: 'success' | 'error'; title: string; text: string } | null>(null);
 const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

 const triggerToast = (type: 'success' | 'error', title: string, text: string) => {
   if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
   setToast({ show: true, type, title, text });
   toastTimerRef.current = setTimeout(() => {
     setToast(null);
   }, 5000);
 };

 const formatCommentDate = (dateAdded: any): string => {
   if (!dateAdded) return translateDynamic('Baru saja');
   try {
     let dateObj: Date;
     if (typeof dateAdded?.toDate === 'function') {
       dateObj = dateAdded.toDate();
     } else if (typeof dateAdded?.toMillis === 'function') {
       dateObj = new Date(dateAdded.toMillis());
     } else if (dateAdded instanceof Date) {
       dateObj = dateAdded;
     } else if (typeof dateAdded === 'string' || typeof dateAdded === 'number') {
       dateObj = new Date(dateAdded);
     } else {
       return translateDynamic('Baru saja');
     }

     if (isNaN(dateObj.getTime())) return translateDynamic('Baru saja');

     return new Intl.DateTimeFormat(getLocaleForLanguage(language), {
       day: 'numeric',
       month: 'short',
       year: 'numeric',
       hour: '2-digit',
       minute: '2-digit'
     }).format(dateObj);
   } catch {
     return translateDynamic('Baru saja');
   }
 };

 useEffect(() => {
  const handleSettingsUpdate = (e: any) => {
    if (e.detail) {
      setSettings(e.detail);
      if (Array.isArray(e.detail.deletedMessageIds)) {
        const delSet = new Set(e.detail.deletedMessageIds);
        setMessages(prev => prev.filter(m => !delSet.has(m.id)));
      }
    }
  };
  window.addEventListener('app_settings_updated', handleSettingsUpdate);

  const handleMessageDeleted = (e: any) => {
    const delId = e.detail?.id;
    if (delId) {
      setMessages(prev => prev.filter(m => m.id !== delId));
    }
  };
  window.addEventListener('message_deleted', handleMessageDeleted);

  const loadMessagesFromApi = async () => {
    try {
      const res = await fetch('/api/messages', { method: 'GET', cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        const currentStored = getStoredSettings();
        const deletedSet = new Set(currentStored.deletedMessageIds || []);
        const rawList = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
        const msgData = rawList.filter((item: any) => {
          if (!item) return false;
          if (
            item.isDeleted === true ||
            item.status === 'deleted' ||
            deletedSet.has(String(item.id || '')) ||
            DUMMY_COMMENT_IDS.has(String(item.id || '')) ||
            DUMMY_COMMENT_NAMES.has(String(item.name || '').trim())
          ) {
            return false;
          }
          return true;
        });
        msgData.sort((a: any, b: any) => {
          const timeA = a.dateAdded?.toMillis ? a.dateAdded.toMillis() : new Date(a.dateAdded || 0).getTime();
          const timeB = b.dateAdded?.toMillis ? b.dateAdded.toMillis() : new Date(b.dateAdded || 0).getTime();
          return timeB - timeA;
        });
        setMessages(msgData);
      }
    } catch {
      // Abaikan jika gagal sementara
    } finally {
      setLoadingMessages(false);
    }
  };

  void loadMessagesFromApi();

  const handleMessagesUpdated = () => {
    void loadMessagesFromApi();
  };
  window.addEventListener('messages_updated', handleMessagesUpdated);

  // 2. Berlangganan pengaturan kontak dari Vercel Blob (shared singleton)
  const unsubscribe = subscribeSettingsRealtime((nextSettings) => {
    setSettings(nextSettings);
    if (Array.isArray(nextSettings.deletedMessageIds) && nextSettings.deletedMessageIds.length > 0) {
      const delSet = new Set(nextSettings.deletedMessageIds);
      setMessages(prev => prev.filter(m => !delSet.has(m.id)));
    }
  });

  const commentsTimeout = setTimeout(() => {
    setLoadingMessages(false);
  }, 2000);

  return () => {
    clearTimeout(commentsTimeout);
    unsubscribe();
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    window.removeEventListener('app_settings_updated', handleSettingsUpdate);
    window.removeEventListener('message_deleted', handleMessageDeleted);
    window.removeEventListener('messages_updated', handleMessagesUpdated);
  };
 }, []);

 const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  if (isSubmitting) return;
  setIsSubmitting(true);
  const currentName = formData.name.trim();

  const newCommentObj = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: currentName || 'Pengunjung Anonim',
    email: formData.email.trim(),
    message: formData.message.trim(),
    dateAdded: new Date().toISOString()
  };

  try {
    const res = await fetch('/api/messages', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newCommentObj),
    });
    const result = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(result?.error || `Gagal menyimpan pesan (HTTP ${res.status})`);
    }
    const savedItem = result?.item || newCommentObj;
    setMessages(prev => [savedItem, ...prev.filter(m => String(m.id) !== String(savedItem.id))]);
    setIsSuccess(true);
    setFormData({ name: '', email: '', message: '' });
    window.dispatchEvent(new CustomEvent('messages_updated'));
    const [okTitle, okBody] = await Promise.all([
      translateAsync('Pesan Berhasil Terkirim!'),
      translateAsync(`Terima kasih${currentName ? `, ${currentName}` : ''}. Komentar Anda telah tersimpan dan tampil di website.`)
    ]);
    triggerToast('success', okTitle, okBody);
    setTimeout(() => setIsSuccess(false), 5000);
  } catch (error: any) {
    const [errTitle, errBody] = await Promise.all([
      translateAsync('Gagal Mengirim Pesan'),
      translateAsync(error?.message || 'Silakan coba lagi.')
    ]);
    triggerToast('error', errTitle, errBody);
  } finally {
    setIsSubmitting(false);
  }
 };

 const waLink = "https://wa.me/6282394549268";
 const instagramLink = "https://www.instagram.com/albianfreelnc_design?bqrl=aTBxOHRwZDNka3pv";
 const threadsLink = "https://www.threads.com/@albii_vr";
 const emailLink = "mailto:alfreelnc.desigh@gmail.com";

 const contactChannels = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    title: 'Ngobrol Langsung di WhatsApp',
    href: waLink,
    external: true,
    iconSrc: '/assets/aistudio/image_4bb6ce73.png',
    iconAlt: 'Logo WhatsApp',
    cta: 'Chat di WhatsApp',
    gradientClass: 'contact-gradient-wa',
    delayClass: 'contact-orbit-delay-1',
    glowClass:
      'shadow-[0_4px_20px_-4px_rgba(37,211,102,0.17)] hover:shadow-[0_8px_28px_-2px_rgba(37,211,102,0.24)] dark:shadow-[0_4px_22px_-4px_rgba(37,211,102,0.14)] dark:hover:shadow-[0_8px_30px_-2px_rgba(74,222,128,0.21)]',
    auraBgClass: 'bg-emerald-400/10 dark:bg-emerald-500/10',
    iconBoxClass: 'border-emerald-200/60 dark:border-emerald-500/20 shadow-[0_0_14px_-4px_rgba(37,211,102,0.18)]',
    innerTintClass: 'contact-inner-wa',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    title: 'Kunjungi Instagram Resmi',
    href: instagramLink,
    external: true,
    iconSrc: '/assets/aistudio/instagram-32px_403fbab4.webp',
    iconAlt: 'Logo Instagram',
    cta: 'Buka Instagram',
    gradientClass: 'contact-gradient-ig',
    delayClass: 'contact-orbit-delay-2',
    glowClass:
      'shadow-[0_4px_20px_-4px_rgba(221,42,123,0.16)] hover:shadow-[0_8px_28px_-2px_rgba(221,42,123,0.23)] dark:shadow-[0_4px_22px_-4px_rgba(221,42,123,0.14)] dark:hover:shadow-[0_8px_30px_-2px_rgba(221,42,123,0.21)]',
    auraBgClass: 'bg-pink-500/10 dark:bg-fuchsia-500/10',
    iconBoxClass: 'border-pink-200/60 dark:border-pink-500/20 shadow-[0_0_14px_-4px_rgba(221,42,123,0.18)]',
    innerTintClass: 'contact-inner-ig',
  },
  {
    id: 'threads',
    label: 'Threads',
    title: 'Kunjungi Threads Resmi',
    href: threadsLink,
    external: true,
    iconAlt: 'Logo Threads',
    cta: 'Buka Threads',
    gradientClass: 'contact-gradient-threads',
    delayClass: 'contact-orbit-delay-4',
    glowClass:
      'shadow-[0_4px_20px_-4px_rgba(24,24,27,0.14)] hover:shadow-[0_8px_28px_-2px_rgba(24,24,27,0.22)] dark:shadow-[0_4px_22px_-4px_rgba(255,255,255,0.10)] dark:hover:shadow-[0_8px_30px_-2px_rgba(255,255,255,0.18)]',
    auraBgClass: 'bg-zinc-500/10 dark:bg-zinc-400/10',
    iconBoxClass: 'border-zinc-300/70 dark:border-zinc-700/70 shadow-[0_0_14px_-4px_rgba(24,24,27,0.14)]',
    innerTintClass: 'contact-inner-threads',
  },
  {
    id: 'email',
    label: 'Email',
    title: 'Hubungi Lewat Email',
    href: emailLink,
    external: false,
    iconSrc: '/assets/aistudio/gmail-2026-32px_934236e5.webp',
    iconAlt: 'Logo Email',
    cta: 'Kirim Email',
    gradientClass: 'contact-gradient-mail',
    delayClass: 'contact-orbit-delay-3',
    glowClass:
      'shadow-[0_4px_20px_-4px_rgba(234,67,53,0.14)] hover:shadow-[0_8px_28px_-2px_rgba(66,133,244,0.21)] dark:shadow-[0_4px_22px_-4px_rgba(66,133,244,0.13)] dark:hover:shadow-[0_8px_30px_-2px_rgba(234,67,53,0.20)]',
    auraBgClass: 'bg-blue-500/8 dark:bg-sky-500/8',
    iconBoxClass: 'border-blue-200/60 dark:border-blue-500/20 shadow-[0_0_14px_-4px_rgba(66,133,244,0.16)]',
    innerTintClass: 'contact-inner-mail',
  },
 ];

 return (
  <motion.section 
   id="contact" 
   initial="hidden"
   animate="visible"
   whileInView="visible"
   viewport={{ once: true, amount: 0 }}
   variants={sectionStaggerContainer}
   className="pt-2 sm:pt-3 pb-16 md:pb-20 mb-6 md:mb-10 bg-transparent scroll-mt-24 md:scroll-mt-32"
  >
   <div className="w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-10 lg:px-14 xl:px-18">
    
    {/* Section Header */}
    <motion.div 
     variants={sectionHeaderItem}
     className="text-left md:text-center mb-6 md:mb-8"
    >
     <h2 className="text-2xl sm:text-4xl md:text-5xl font-semibold tracking-tight text-black dark:text-white leading-[1.15]">
      {t('contact.title')}
     </h2>
    </motion.div>

    {/* 1. Contact Channels (WhatsApp, Instagram, Threads, Email) — Animated Icon-Matched Gradient Borders & Glow */}
    <motion.div 
     variants={childGridContainer}
     className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5 mb-6"
    >
     {contactChannels.map((channel) => (
      <motion.div
       key={channel.id}
       variants={childGridCardItem}
       className="relative group/shape h-full"
      >
       {/* Subtle ambient colored glow halo matched to icon (50% softer) */}
       <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-[2px] rounded-2xl sm:rounded-3xl blur-md opacity-45 group-hover/shape:opacity-70 transition-opacity duration-200 ${channel.auraBgClass}`}
       />

       {/* Outer rounded frame clipping the rotating gradient rim */}
       <div
        className={`relative h-full rounded-2xl sm:rounded-3xl p-[1.5px] bg-zinc-200/50 dark:bg-zinc-800/55 overflow-hidden transition-[transform,box-shadow] duration-200 group-hover/shape:-translate-y-0.5 active:scale-[0.99] ${channel.glowClass}`}
       >
        {/* Rotating GPU-composited icon-colored gradient ring (50% more transparent) */}
        <span
         aria-hidden="true"
         className={`pointer-events-none absolute left-1/2 top-1/2 contact-orbit-spinner ${channel.gradientClass} ${channel.delayClass}`}
        />

        <a
         href={channel.href}
         target={channel.external ? '_blank' : undefined}
         rel={channel.external ? 'noopener noreferrer' : undefined}
         className="relative z-10 h-full w-full rounded-[calc(1rem-1.5px)] sm:rounded-[calc(1.5rem-1.5px)] px-3 py-3 sm:px-5 sm:py-4 flex flex-col justify-between gap-2.5 sm:gap-3 text-left bg-white dark:bg-[#121214] overflow-hidden"
        >
         <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-[35%] ${channel.innerTintClass}`}
         />
         <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
          <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-white dark:bg-[#0A0A0C] border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover/shape:scale-105 ${channel.iconBoxClass}`}>
           {channel.id === 'threads' ? (
            <svg
             viewBox="0 0 192 192"
             aria-label={channel.iconAlt}
             role="img"
             className="w-5 h-5 sm:w-6 sm:h-6 text-zinc-950 dark:text-white select-none"
            >
             <path
              fill="currentColor"
              d="M141.537 88.9883C140.71 88.5919 139.87 88.2104 139.019 87.8451C137.537 60.5382 122.616 44.905 97.5619 44.745C97.4484 44.7443 97.3355 44.7443 97.222 44.7443C82.2364 44.7443 69.7731 51.1409 62.102 62.7807L75.881 72.2328C81.6116 63.5383 90.6052 61.6848 97.2286 61.6848C97.3051 61.6848 97.3819 61.6848 97.4576 61.6855C105.707 61.7381 111.932 64.1366 115.961 68.814C118.893 72.2193 120.854 76.925 121.825 82.8638C114.511 81.6207 106.601 81.2385 98.145 81.7233C74.3247 83.0954 59.0111 96.9879 60.0396 116.292C60.5615 126.084 65.4397 134.508 73.775 140.011C80.8224 144.663 89.899 146.938 99.3323 146.423C111.79 145.74 121.563 140.987 128.381 132.296C133.559 125.696 136.834 117.143 138.28 106.366C144.217 109.949 148.617 114.664 151.047 120.332C155.179 129.967 155.42 145.8 142.501 158.708C131.182 170.016 117.576 174.908 97.0135 175.059C74.2042 174.89 56.9538 167.575 45.7381 153.317C35.2355 139.966 29.8077 120.682 29.6052 96C29.8077 71.3178 35.2355 52.0336 45.7381 38.6827C56.9538 24.4249 74.2039 17.11 97.0132 16.9405C119.988 17.1113 137.539 24.4614 149.184 38.788C154.894 45.8136 159.199 54.6488 162.037 64.9503L178.184 60.6422C174.744 47.9622 169.331 37.0357 161.965 27.974C147.036 9.60668 125.202 0.195148 97.0695 0H96.9569C68.8816 0.19447 47.2921 9.6418 32.7883 28.0793C19.8819 44.4864 13.2244 67.3157 13.0007 95.9325L13 96L13.0007 96.0675C13.2244 124.684 19.8819 147.514 32.7883 163.921C47.2921 182.358 68.8816 191.806 96.9569 192H97.0695C122.03 191.827 139.624 185.292 154.118 170.811C173.081 151.866 172.51 128.119 166.26 113.541C161.776 103.087 153.227 94.5962 141.537 88.9883ZM98.4405 129.507C88.0005 130.095 77.1544 125.409 76.6196 115.372C76.2232 107.93 81.9158 99.626 99.0812 98.6368C101.047 98.5234 102.976 98.468 104.871 98.468C111.106 98.468 116.939 99.0737 122.242 100.233C120.264 124.935 108.662 128.946 98.4405 129.507Z"
             />
            </svg>
           ) : (
            <img
             src={channel.iconSrc}
             alt={channel.iconAlt}
             className="w-5.5 h-5.5 sm:w-6.5 sm:h-6.5 object-contain rounded-md select-none"
             loading="lazy"
             decoding="async"
            />
           )}
          </div>
          <div className="min-w-0 flex-1 w-full">
           <h3 className="text-[12.5px] sm:text-base font-bold text-zinc-950 dark:text-white tracking-tight leading-snug">
            {translateDynamic(channel.title)}
           </h3>
          </div>
         </div>

         <div className="relative z-10 pt-2 sm:pt-3 flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          <span className="truncate">{translateDynamic(channel.cta)}</span>
          <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-zinc-500 group-hover/shape:text-black dark:group-hover/shape:text-white group-hover/shape:translate-x-0.5 group-hover/shape:-translate-y-0.5 transition-transform duration-200" />
         </div>
        </a>
       </div>
      </motion.div>
     ))}
    </motion.div>

    {/* 2. Kolom Pesan Tertulis & Komentar Pengunjung (Digabung dalam Satu Ruang Terpadu) */}
    <motion.div 
     variants={sectionContentItem}
     className="bg-zinc-50/90 dark:bg-[#121214] border border-zinc-200/80 dark:border-zinc-800/80 rounded-2xl sm:rounded-3xl p-5 sm:p-8 md:p-10 text-left"
    >
     <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
      {/* Kiri: Formulir Pesan / Komentar */}
      <div className="lg:col-span-6">
       <div className="text-left mb-5">
        <h3 className="text-base sm:text-xl font-bold text-zinc-950 dark:text-white tracking-tight leading-snug">
         {translateDynamic('Tinggalkan Pesan & Komentar')}
        </h3>
        <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1.5 leading-[1.6]">
         {translateDynamic('Sampaikan pertanyaan, kebutuhan proyek, atau komentar Anda melalui formulir di bawah.')}
        </p>
       </div>

       <form onSubmit={handleSubmit} className="space-y-4 text-left">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
         <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5">
           {t('contact.name')}
          </label>
          <FastInput 
           type="text" 
           name="name" 
           required 
           value={formData.name} 
           onChange={(e) => setFormData(prev => ({...prev, name: e.target.value}))} 
           className="w-full min-h-[44px] bg-white dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm focus:border-black dark:focus:border-white outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600" 
           placeholder={translateDynamic('Nama atau nama brand kamu')} 
          />
         </div>
         
         <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5">
           {t('contact.email')}
          </label>
          <FastInput 
           type="email" 
           name="email" 
           required 
           value={formData.email} 
           onChange={(e) => setFormData(prev => ({...prev, email: e.target.value}))} 
           className="w-full min-h-[44px] bg-white dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm focus:border-black dark:focus:border-white outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600" 
           placeholder="nama@email.com" 
          />
         </div>
        </div>
        
        <div>
         <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5">
          {t('contact.message')}
         </label>
         <FastTextarea 
          name="message" 
          required 
          rows={4} 
          value={formData.message} 
          onChange={(e) => setFormData(prev => ({...prev, message: e.target.value}))} 
          className="w-full bg-white dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm focus:border-black dark:focus:border-white outline-none transition-colors text-black dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 resize-none" 
          placeholder={translateDynamic('Jelaskan kebutuhan proyek, pesan, atau komentar Anda...')} 
         />
        </div>
        
        <button 
         type="submit" 
         disabled={isSubmitting || isSuccess} 
         className={`w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-7 py-3 text-xs sm:text-sm font-semibold rounded-xl border transition-all active:scale-[0.98] duration-200 cursor-pointer ${
          isSuccess 
           ? 'bg-emerald-600 text-white border-emerald-600 cursor-default' 
           : 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-black dark:border-white hover:opacity-90 disabled:opacity-70 disabled:cursor-not-allowed'
         }`}
        >
         {isSubmitting ? (
          translateDynamic('Mengirim...')
         ) : isSuccess ? (
          <><Check size={16} /> {t('contact.success')}</>
         ) : (
          <><Send size={15} /> {t('contact.send')}</>
         )}
        </button>
       </form>
      </div>

      {/* Kanan: Daftar Semua Komentar & Pesan Pengunjung */}
      <div className="lg:col-span-6 flex flex-col">
       <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-base sm:text-xl font-bold text-zinc-950 dark:text-white tracking-tight flex items-center gap-2.5">
         <MessageSquare className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
         <span>{translateDynamic('Semua Komentar & Pesan')}</span>
         <span className="text-sm text-zinc-400 dark:text-zinc-500 font-mono tabular-nums font-normal">
          ({messages.length})
         </span>
        </h3>
       </div>

       {loadingMessages ? (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-zinc-400 rounded-2xl bg-white/60 dark:bg-[#0A0A0C]/60">
         <div className="w-6 h-6 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin" />
         <p className="text-xs">{translateDynamic('Memuat daftar komentar...')}</p>
        </div>
       ) : messages.length === 0 ? (
        <div className="py-12 px-4 text-center flex flex-col items-center justify-center rounded-2xl bg-white/60 dark:bg-[#0A0A0C]/60">
         <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 mb-3">
          <MessageSquare className="w-6 h-6" />
         </div>
         <p className="text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-300">
          {translateDynamic('Belum ada komentar yang masuk')}
         </p>
         <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm">
          {translateDynamic('Jadilah yang pertama menuliskan pesan atau komentar melalui formulir di samping.')}
         </p>
        </div>
       ) : (
        <div className="space-y-3">
         <div className="space-y-2.5 lg:max-h-[380px] lg:overflow-y-auto pr-0.5 sm:pr-1.5 custom-scrollbar">
          {(showAllComments ? messages : messages.slice(0, 3)).map((msg, index) => {
           const initial = (msg.name && msg.name.trim().length > 0) ? msg.name.trim().charAt(0).toUpperCase() : 'U';
           return (
            <div 
             key={msg.id ? `comment-${msg.id}-${index}` : `comment-idx-${index}`}
             className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#0A0A0C] border border-zinc-200/80 dark:border-zinc-800/80 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
            >
             <div className="flex items-start gap-3">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-zinc-950 text-white dark:bg-zinc-100 dark:text-black flex items-center justify-center font-bold text-xs shrink-0 select-none mt-0.5">
               {initial}
              </div>
              <div className="min-w-0 flex-1">
               <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs sm:text-sm font-bold text-zinc-950 dark:text-white truncate">
                 {msg.name ? msg.name : translateDynamic('Pengunjung Anonim')}
                </h4>
                <div className="inline-flex items-center gap-1 text-zinc-400 dark:text-zinc-500 text-[11px] font-medium shrink-0 tabular-nums">
                 <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
                 <span>{formatCommentDate(msg.dateAdded)}</span>
                </div>
               </div>
               <p className="text-xs sm:text-[13.5px] text-zinc-700 dark:text-zinc-300 leading-[1.55] mt-1 whitespace-pre-wrap break-words">
                {translateDynamic(msg.message || '')}
               </p>
              </div>
             </div>
            </div>
           );
          })}
         </div>

         {messages.length > 3 && (
          <div className="pt-1 flex justify-center lg:justify-start">
           <button
            type="button"
            onClick={() => setShowAllComments(prev => !prev)}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 hover:border-zinc-950 dark:hover:border-white text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition-all active:scale-95 cursor-pointer"
           >
            {showAllComments ? (
             <>
              <ChevronUp className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
              <span>{translateDynamic('Tampilkan Lebih Sedikit (3 Terbaru)')}</span>
             </>
            ) : (
             <>
              <ChevronDown className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
              <span>{translateDynamic(`Lihat Komentar Lainnya (+${messages.length - 3} komentar)`)}</span>
             </>
            )}
           </button>
          </div>
         )}
        </div>
       )}
      </div>
     </div>
    </motion.div>

   </div>

   {/* Floating Toast Notification */}
   <AnimatePresence>
    {toast?.show && (
     <motion.div
      initial={{ opacity: 0, y: -24, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -20, scale: 0.95 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="fixed top-20 sm:top-24 left-1/2 -translate-x-1/2 z-[220] max-w-md w-[calc(100%-2rem)] sm:w-auto flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-zinc-950/95 dark:bg-white/95 text-white dark:text-zinc-950 backdrop-blur-xl shadow-2xl border border-zinc-800/80 dark:border-zinc-200/80 select-none"
      role="alert"
      aria-live="polite"
     >
      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
       toast.type === 'success' 
        ? 'bg-emerald-500/20 text-emerald-400 dark:text-emerald-600' 
        : 'bg-red-500/20 text-red-400 dark:text-red-600'
      }`}>
       {toast.type === 'success' ? (
        <CheckCircle2 className="w-5 h-5" />
       ) : (
        <Mail className="w-4 h-4" />
       )}
      </div>
      <div className="flex-1 pr-1 text-left min-w-0">
       <h4 className="text-xs sm:text-sm font-bold leading-tight">
        {toast.title}
       </h4>
       <p className="text-[11px] sm:text-xs text-zinc-400 dark:text-zinc-600 mt-0.5 leading-snug">
        {toast.text}
       </p>
      </div>
      <button
       type="button"
       onClick={() => setToast(null)}
       className="p-1 rounded-lg text-zinc-400 hover:text-white dark:hover:text-black transition-colors cursor-pointer shrink-0"
       aria-label="Tutup notifikasi"
      >
       <X className="w-4 h-4" />
      </button>
     </motion.div>
    )}
   </AnimatePresence>
  </motion.section>
 );
}
