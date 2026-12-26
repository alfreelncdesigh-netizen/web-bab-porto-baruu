import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { Menu, X, Sun, Moon, Search, Compass, ChevronRight, ChevronDown, ArrowRight, Globe, Check, Lock, LayoutGrid, Palette, Image as ImageIcon, Layers, Type } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { motion, AnimatePresence } from 'motion/react';
import BrandLogo from './BrandLogo';
import { SiteSettings } from '../types/site';
import { getStoredSettings, subscribeSettingsRealtime } from '../lib/contentStorage';
import { resolveImageUrl, handleImageError } from '../lib/imageResolver';
import { PWAInstallButton } from './PWAInstallButton';
import { GoogleGIcon } from './SectionInsight';
import { getStoredQuickFilterItems } from '../lib/quickFilterStorage';
import { QuickFilterItem } from '../types/quickFilter';
import { useAnyOverlayOpen } from '../lib/overlayVisibility';
import { useBannerAccent } from '../lib/bannerAccent';

interface HeaderProps {
 setView: (view: string) => void;
 currentView: string;
}

export const SHOW_CREATIVE_HUB_MENU = false;

export default function Header({ setView, currentView }: HeaderProps) {
 const [settings, setSettings] = useState<SiteSettings>(() => getStoredSettings());
 const [isScrolled, setIsScrolled] = useState(false);
 const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
 const [isLanguageDropdownOpen, setIsLanguageDropdownOpen] = useState(false);
 const [isSearchSlideOpen, setIsSearchSlideOpen] = useState(false);
 const [isHubDropdownOpen, setIsHubDropdownOpen] = useState(false);
 const [insightItems, setInsightItems] = useState<QuickFilterItem[]>(() => getStoredQuickFilterItems());
 const [isAdminAuth, setIsAdminAuth] = useState<boolean>(() => {
   if (typeof window === 'undefined') return false;
   try {
     return Boolean(sessionStorage.getItem('admin_auth_user'));
   } catch {
     return false;
   }
 });
 const { language, setLanguage, t, languages, currentLangInfo, translateDynamic } = useLanguage();

 useEffect(() => {
   const handleSettingsUpdate = (e: any) => {
     if (e.detail) setSettings(e.detail);
   };
   const handleInsightsUpdate = (e: any) => {
     if (e.detail && Array.isArray(e.detail)) setInsightItems(e.detail);
   };
   const handleAdminAuthChanged = (e: any) => {
     if (e?.detail && typeof e.detail.isAuth === 'boolean') {
       setIsAdminAuth(e.detail.isAuth);
     } else {
       try {
         setIsAdminAuth(Boolean(sessionStorage.getItem('admin_auth_user')));
       } catch {
         setIsAdminAuth(false);
       }
     }
   };
   const unsubSettings = subscribeSettingsRealtime((nextSettings) => {
     if (nextSettings) setSettings(nextSettings);
   });
   window.addEventListener('app_settings_updated', handleSettingsUpdate);
   window.addEventListener('quick_filter_updated', handleInsightsUpdate);
   window.addEventListener('admin_auth_changed', handleAdminAuthChanged);
   return () => {
     unsubSettings();
     window.removeEventListener('app_settings_updated', handleSettingsUpdate);
     window.removeEventListener('quick_filter_updated', handleInsightsUpdate);
     window.removeEventListener('admin_auth_changed', handleAdminAuthChanged);
   };
 }, []);

  const isAdminLockedMode = currentView === 'admin' && isAdminAuth;
  const hideHeaderForOverlay = useAnyOverlayOpen();
  const rawHeroBanner = (settings.heroBackgroundBanner || '').trim();
  const heroBannerUrl = currentView === 'home' && rawHeroBanner ? resolveImageUrl(rawHeroBanner) : '';
  const hasHeroBanner = Boolean(heroBannerUrl);
  const bannerAccent = useBannerAccent(heroBannerUrl);
  const headerAccentStyle: CSSProperties | undefined = bannerAccent
    ? ({
        '--banner-header-border': bannerAccent.headerBorder,
        '--banner-header-border-scrolled': bannerAccent.headerBorderScrolled,
        '--banner-header-glow': bannerAccent.headerGlow,
      } as CSSProperties)
    : undefined;

  useEffect(() => {
    try {
      setIsAdminAuth(Boolean(sessionStorage.getItem('admin_auth_user')));
    } catch {}
    if ((currentView === 'admin' && isAdminAuth) || hideHeaderForOverlay) {
      setIsMobileMenuOpen(false);
      setIsLanguageDropdownOpen(false);
      setIsSearchSlideOpen(false);
    }
  }, [currentView, isAdminAuth, hideHeaderForOverlay]);

 const [activeSection, setActiveSection] = useState('home');
 const { theme, toggleTheme } = useTheme();

 // Refs for detecting click outside
 const mobileMenuRef = useRef<HTMLDivElement>(null);
 const mobileToggleRef = useRef<HTMLButtonElement>(null);
 const desktopLangDropdownRef = useRef<HTMLDivElement>(null);
 const desktopLangToggleRef = useRef<HTMLButtonElement>(null);
 const mobileLangDropdownRef = useRef<HTMLDivElement>(null);
 const mobileLangToggleRef = useRef<HTMLButtonElement>(null);
 const searchSlideRef = useRef<HTMLDivElement>(null);
 const desktopSearchTriggerRef = useRef<HTMLButtonElement>(null);
 const mobileSearchTriggerRef = useRef<HTMLButtonElement>(null);
 const hubDropdownRef = useRef<HTMLDivElement>(null);
 const hubTriggerRef = useRef<HTMLButtonElement>(null);

 // Handle click outside or tap on blank screen to auto-close dropdowns
 useEffect(() => {
  if (!isMobileMenuOpen && !isLanguageDropdownOpen && !isSearchSlideOpen && !isHubDropdownOpen) return;

  const handlePointerDown = (e: MouseEvent | TouchEvent) => {
    const target = e.target as Node | null;
    if (!target) return;

    // Check if clicked outside mobile menu
    if (isMobileMenuOpen) {
      const insideMenu = mobileMenuRef.current?.contains(target);
      const insideToggle = mobileToggleRef.current?.contains(target);
      if (!insideMenu && !insideToggle) {
        setIsMobileMenuOpen(false);
      }
    }

    // Check if clicked outside language dropdown (desktop or mobile)
    if (isLanguageDropdownOpen) {
      const insideDesktopMenu = desktopLangDropdownRef.current?.contains(target);
      const insideDesktopToggle = desktopLangToggleRef.current?.contains(target);
      const insideMobileMenu = mobileLangDropdownRef.current?.contains(target);
      const insideMobileToggle = mobileLangToggleRef.current?.contains(target);

      if (!insideDesktopMenu && !insideDesktopToggle && !insideMobileMenu && !insideMobileToggle) {
        setIsLanguageDropdownOpen(false);
      }
    }

    // Check if clicked outside search slide panel
    if (isSearchSlideOpen) {
      const insideSlide = searchSlideRef.current?.contains(target);
      const insideDesktopSearch = desktopSearchTriggerRef.current?.contains(target);
      const insideMobileSearch = mobileSearchTriggerRef.current?.contains(target);

      if (!insideSlide && !insideDesktopSearch && !insideMobileSearch) {
        setIsSearchSlideOpen(false);
      }
    }

    // Check if clicked outside Creative Hub dropdown
    if (isHubDropdownOpen) {
      const insideHub = hubDropdownRef.current?.contains(target);
      const insideHubBtn = hubTriggerRef.current?.contains(target);
      if (!insideHub && !insideHubBtn) {
        setIsHubDropdownOpen(false);
      }
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      setIsMobileMenuOpen(false);
      setIsLanguageDropdownOpen(false);
      setIsSearchSlideOpen(false);
      setIsHubDropdownOpen(false);
    }
  };

  document.addEventListener('mousedown', handlePointerDown);
  document.addEventListener('touchstart', handlePointerDown);
  window.addEventListener('keydown', handleKeyDown);

  return () => {
    document.removeEventListener('mousedown', handlePointerDown);
    document.removeEventListener('touchstart', handlePointerDown);
    window.removeEventListener('keydown', handleKeyDown);
  };
 }, [isMobileMenuOpen, isLanguageDropdownOpen, isSearchSlideOpen, isHubDropdownOpen]);

 // Keyboard shortcut (Cmd/Ctrl + K or '/') to toggle Quick Insight Search cleanly
 useEffect(() => {
  if (isAdminLockedMode) return;
  const handleGlobalShortcut = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
    const isEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement | null)?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setIsMobileMenuOpen(false);
      setIsLanguageDropdownOpen(false);
      setIsSearchSlideOpen(prev => !prev);
    } else if (!isEditable && e.key === '/') {
      e.preventDefault();
      setIsMobileMenuOpen(false);
      setIsLanguageDropdownOpen(false);
      setIsSearchSlideOpen(true);
    }
  };
  window.addEventListener('keydown', handleGlobalShortcut);
  return () => window.removeEventListener('keydown', handleGlobalShortcut);
 }, [isAdminLockedMode]);

 useEffect(() => {
  let rafId = 0;
  const updateOnScroll = () => {
    rafId = 0;
    const scrollY = window.scrollY;
    setIsScrolled((prev) => {
      const next = scrollY > 20;
      return prev === next ? prev : next;
    });

    if (scrollY > 50) {
      if (isMobileMenuOpen) setIsMobileMenuOpen(false);
      if (isLanguageDropdownOpen) setIsLanguageDropdownOpen(false);
      if (isSearchSlideOpen) setIsSearchSlideOpen(false);
    }

    if (currentView === 'home') {
      const sections = navLinks.filter(l => l.view === 'home').map(l => l.id);
      let current = 'home';
      for (const section of sections) {
        const element = document.getElementById(section);
        if (element) {
          const rect = element.getBoundingClientRect();
          if (rect.top <= 150) {
            current = section;
          }
        }
      }
      setActiveSection((prev) => (prev === current ? prev : current));
    }
  };

  const handleScroll = () => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(updateOnScroll);
  };

  window.addEventListener('scroll', handleScroll, { passive: true });
  return () => {
    window.removeEventListener('scroll', handleScroll);
    if (rafId) window.cancelAnimationFrame(rafId);
  };
 }, [currentView, isMobileMenuOpen, isLanguageDropdownOpen, isSearchSlideOpen, language]);

 const navLinks = [
  { name: t('nav.about'), id: 'about', view: 'about' },
  { name: t('nav.home'), id: 'home', view: 'home' },
  { name: t('nav.portfolio'), id: 'portfolio', view: 'portfolio' },
  { name: 'Video', id: 'video', view: 'video' },
  { name: t('nav.experience'), id: 'experience', view: 'experience' },
  { name: t('nav.order'), id: 'store', view: 'store' },
  { name: t('nav.stats'), id: 'stats', view: 'stats' },
 ];

 const creativeHubItems = [
  { name: t('nav.creative_hub'), view: 'creative-hub', desc: '4-Panel Workspace', icon: LayoutGrid },
  { name: t('nav.pinterest'), view: 'pinterest', desc: 'Visual & Layout', icon: ImageIcon },
  { name: t('nav.pantone'), view: 'pantone', desc: 'Color Trends & Swatch', icon: Palette },
  { name: t('nav.cosmos'), view: 'cosmos', desc: 'Poster by Color', icon: Layers },
  { name: t('nav.fonts'), view: 'fonts', desc: 'Font & Download', icon: Type },
 ];

 const handleNavClick = (e: React.MouseEvent<HTMLButtonElement>, link: any) => {
  e.preventDefault();
  setIsMobileMenuOpen(false);
  setIsLanguageDropdownOpen(false);
  setIsSearchSlideOpen(false);
  setView(link.view);
 };

 const handleSelectPresetQuestion = (itemOrCat: QuickFilterItem | string) => {
  setIsSearchSlideOpen(false);
  setIsMobileMenuOpen(false);
  setIsLanguageDropdownOpen(false);

  const isObject = typeof itemOrCat === 'object';
  const questionId = isObject ? itemOrCat.id : undefined;
  const category = isObject ? itemOrCat.category : itemOrCat;

  // Simpan state pilihan agar langsung aktif saat halaman insight khusus dibuka
  if (typeof window !== 'undefined') {
    (window as any).__selectedInsight = { questionId, category };
  }

  // Beralih ke halaman/menu insight khusus
  setView('insight');

  const emitInsight = () => {
    window.dispatchEvent(
      new CustomEvent('select_insight', {
        detail: {
          questionId,
          category,
        },
      })
    );
  };

  emitInsight();
  setTimeout(emitInsight, 80);
  setTimeout(emitInsight, 250);

  setTimeout(() => {
    if (questionId) {
      const targetEl = document.getElementById(`insight-card-${questionId}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, 160);
 };

  if (isAdminLockedMode) {
   return (
    <header className="fixed top-0 left-0 right-0 z-50 pt-[max(0.625rem,env(safe-area-inset-top))] sm:pt-[max(0.875rem,env(safe-area-inset-top))] md:pt-[max(1rem,env(safe-area-inset-top))] px-3 sm:px-5 md:px-8 pointer-events-none flex justify-center max-w-[1540px] xl:max-w-[1720px] 2xl:max-w-[1840px] mx-auto">
     <motion.div
      initial={{ y: -100, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 200, damping: 20 }}
      className="pointer-events-auto relative w-full rounded-full"
     >
      <div
       className={`relative z-10 flex items-center justify-start w-full rounded-full px-5 py-2.5 sm:px-6 sm:py-3 md:px-7 md:py-3.5 border border-zinc-200/75 dark:border-zinc-800/80 transition-all duration-300 ${
        isScrolled
         ? 'bg-white/95 dark:bg-[#111111]/95 backdrop-blur-xl shadow-xs'
         : 'bg-white/90 dark:bg-[#0A0A0A]/90 backdrop-blur-md'
       }`}
      >
       <div
        className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-black dark:text-white shadow-2xs select-none"
        title="Mode Admin Aktif — Klik Keluar dari Admin untuk kembali ke website"
        aria-label="Mode Admin Aktif"
       >
        <Lock className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
       </div>
      </div>
     </motion.div>
    </header>
   );
  }

  if (hideHeaderForOverlay) {
   return null;
  }

  return (
  <>
   {/* Transparent Backdrop to detect taps on empty screen / anywhere else */}
   <AnimatePresence>
    {(isMobileMenuOpen || isLanguageDropdownOpen || isSearchSlideOpen) && (
      <motion.div
        key="dropdown-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="fixed inset-0 z-40 bg-black/15 dark:bg-black/35 backdrop-blur-[1px] md:bg-transparent md:backdrop-blur-none pointer-events-auto"
        onClick={() => {
          setIsMobileMenuOpen(false);
          setIsLanguageDropdownOpen(false);
          setIsSearchSlideOpen(false);
        }}
        onTouchStart={() => {
          setIsMobileMenuOpen(false);
          setIsLanguageDropdownOpen(false);
          setIsSearchSlideOpen(false);
        }}
      />
    )}
   </AnimatePresence>

   <header className="fixed top-0 left-0 right-0 z-50 pt-[max(0.625rem,env(safe-area-inset-top))] sm:pt-[max(0.875rem,env(safe-area-inset-top))] md:pt-[max(1rem,env(safe-area-inset-top))] px-3 sm:px-5 md:px-8 pointer-events-none flex justify-center max-w-[1600px] 2xl:max-w-[1760px] mx-auto">
    <motion.div 
     initial={{ y: -100, opacity: 0 }}
     animate={{ y: 0, opacity: 1 }}
     transition={{ type: 'spring', stiffness: 220, damping: 24 }}
     className="pointer-events-auto relative w-full rounded-2xl sm:rounded-full"
    >
     <div
      style={headerAccentStyle}
      className={`relative z-10 flex items-center justify-between w-full rounded-2xl sm:rounded-full px-4 py-2 sm:px-6 sm:py-2.5 md:px-7 md:py-3 border transition-all duration-300 ${
       isScrolled 
        ? `bg-white/95 dark:bg-[#111113]/95 backdrop-blur-xl ${
           bannerAccent ? 'header-shell--accent-scrolled' : 'shadow-xs border-zinc-200/70 dark:border-zinc-800/80'
          }` 
        : hasHeroBanner
        ? `bg-white/68 dark:bg-[#0A0A0C]/58 backdrop-blur-2xl ${
           bannerAccent ? 'header-shell--accent' : 'shadow-xs border-white/45 dark:border-white/[0.12]'
          }`
        : 'bg-white/78 dark:bg-[#0A0A0C]/72 backdrop-blur-2xl border-zinc-200/60 dark:border-white/[0.08]'
      }`}
     >
     {/* Logo ALFREELNC & Logo Kolaborasi (jika aktif) */}
     <div className="relative z-10 flex items-center gap-2 sm:gap-2.5 md:gap-3 shrink-0">
      <button 
       type="button"
       onClick={() => { setView('home'); }} 
       className="group relative flex items-center justify-center hover:opacity-85 active:scale-95 transition-all select-none focus:outline-none shrink-0 cursor-pointer"
       aria-label="ALFREELNC Beranda"
      >
       <BrandLogo className="h-8 sm:h-9 md:h-10 lg:h-11" />
      </button>

      {(() => {
       if (!settings.collaboration?.enabled) return null;
       const logoItems: Array<{ src: string; alt: string }> = [];
       const seenSrc = new Set<string>();
       const pushLogo = (raw?: string, name?: string) => {
        if (!raw || !raw.trim()) return;
        const resolved = resolveImageUrl(raw.trim());
        if (!resolved || seenSrc.has(resolved)) return;
        seenSrc.add(resolved);
        logoItems.push({ src: resolved, alt: name?.trim() || 'Logo Mitra Kolaborasi' });
       };

       pushLogo(settings.collaboration.partnerLogo, settings.collaboration.partnerName);
       if (Array.isArray(settings.collaboration.collaboratorAccounts)) {
        for (const acc of settings.collaboration.collaboratorAccounts) {
         if (acc && acc.active !== false && acc.partnerLogo) {
          pushLogo(acc.partnerLogo, acc.partnerName || acc.username);
         }
        }
       }

       if (logoItems.length === 0) return null;
       return (
        <div className="flex items-center gap-2 sm:gap-2.5 animate-fadeIn shrink-0 ml-1 overflow-x-auto max-w-[42vw] sm:max-w-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
         {logoItems.map((logo, idx) => (
          <div
           key={`${logo.src}-${idx}`}
           className="flex items-center gap-2 shrink-0"
           title={`Kolaborasi dengan ${logo.alt}`}
          >
           {idx > 0 && (
            <span className="h-5 w-px bg-zinc-300/80 dark:bg-zinc-700/80 shrink-0" aria-hidden="true" />
           )}
           <img
            src={logo.src}
            alt={logo.alt}
            className="h-6 sm:h-7 md:h-8 lg:h-9 w-auto max-w-[78px] sm:max-w-[105px] md:max-w-[130px] object-contain select-none"
            loading="eager"
            decoding="async"
            onError={handleImageError}
           />
          </div>
         ))}
        </div>
       );
      })()}
     </div>


     {/* Desktop Nav */}
     <nav className="relative z-20 hidden md:flex gap-2 lg:gap-3 xl:gap-4 text-[12.5px] lg:text-[13.5px] items-center">
      {/* Tombol Cari Insight */}
      <button
        ref={desktopSearchTriggerRef}
        type="button"
        onClick={() => {
          setIsLanguageDropdownOpen(false);
          setIsSearchSlideOpen(!isSearchSlideOpen);
        }}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer shrink-0 whitespace-nowrap ${
          isSearchSlideOpen
            ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-black dark:border-white'
            : 'bg-zinc-100/80 hover:bg-zinc-200/80 dark:bg-zinc-900/80 dark:hover:bg-zinc-800 border-zinc-200/70 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200'
        }`}
        aria-label="Cari Insight & Q&A"
        title="Buka Pencarian Cepat Insight"
      >
        <GoogleGIcon className="w-3.5 h-3.5 shrink-0" />
        <span className={`text-xs font-medium ${isSearchSlideOpen ? 'text-white dark:text-black' : 'text-zinc-700 dark:text-zinc-200'}`}>Cari Insight</span>
      </button>

      {navLinks.map((link) => {
       const isActive = currentView === link.view || (currentView === 'home' && activeSection === link.id);
       return (
        <button 
         key={link.name} 
         type="button"
         onClick={(e) => handleNavClick(e, link)} 
         className={`inline-flex items-center gap-1 transition-colors relative py-1.5 cursor-pointer whitespace-nowrap shrink-0 ${isActive ? 'text-zinc-950 dark:text-white font-semibold' : 'text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white font-medium'}`}
        >
         <span>{link.name}</span>
        </button>
       )
      })}

      {/* Creative Hub Workspace + Cosmos / Fonts / Pantone / Pinterest Dropdown (hidden temporarily) */}
      {SHOW_CREATIVE_HUB_MENU && (
      <div className="relative shrink-0">
        <div className="inline-flex items-center">
          <button
            type="button"
            onClick={() => {
              setIsHubDropdownOpen(false);
              setView('creative-hub');
            }}
            className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-l-lg border border-r-0 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              ['creative-hub', 'cosmos', 'fonts', 'pantone', 'pinterest'].includes(currentView)
                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                : 'bg-zinc-100/80 dark:bg-zinc-900/80 border-zinc-200/80 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:text-[#1E3A8A] dark:hover:text-blue-400'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span>{t('nav.creative_hub')}</span>
          </button>
          <button
            ref={hubTriggerRef}
            type="button"
            onClick={() => {
              setIsLanguageDropdownOpen(false);
              setIsSearchSlideOpen(false);
              setIsHubDropdownOpen((v) => !v);
            }}
            className={`px-1.5 py-1.5 rounded-r-lg border text-xs transition-colors cursor-pointer ${
              ['creative-hub', 'cosmos', 'fonts', 'pantone', 'pinterest'].includes(currentView)
                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] hover:bg-blue-800'
                : 'bg-zinc-100/80 dark:bg-zinc-900/80 border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
            aria-label="Menu Creative Hub & Tools"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isHubDropdownOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <AnimatePresence>
          {isHubDropdownOpen && (
            <motion.div
              ref={hubDropdownRef}
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.14 }}
              className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-1.5 shadow-xl z-50 pointer-events-auto"
            >
              {creativeHubItems.map((item) => {
                const Icon = item.icon;
                const active = currentView === item.view;
                return (
                  <button
                    key={item.view}
                    type="button"
                    onClick={() => {
                      setIsHubDropdownOpen(false);
                      setView(item.view);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E3A8A] text-white'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.name}</div>
                      <div className={`text-[10px] truncate ${active ? 'text-blue-100' : 'text-zinc-400'}`}>
                        {item.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      )}
      
      {/* Desktop Language Switcher */}
      <div className="relative shrink-0">
        <button
          ref={desktopLangToggleRef}
          type="button"
          onClick={() => {
            setIsSearchSlideOpen(false);
            setIsLanguageDropdownOpen(!isLanguageDropdownOpen);
          }}
          className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer border whitespace-nowrap ${
            isLanguageDropdownOpen
              ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-black dark:border-white'
              : 'border-zinc-200/80 dark:border-zinc-800 bg-zinc-100/70 hover:bg-zinc-200/70 dark:bg-zinc-900/70 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
          }`}
          aria-label={t('nav.lang_toggle')}
          title={`${t('nav.lang_toggle')}: ${currentLangInfo.nativeName}`}
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[11px] uppercase tracking-wider font-mono">{language}</span>
        </button>

        <AnimatePresence>
          {isLanguageDropdownOpen && (
            <motion.div
              ref={desktopLangDropdownRef}
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 mt-2 w-56 bg-white/98 dark:bg-[#111111]/98 backdrop-blur-2xl border border-zinc-200/80 dark:border-zinc-800/80 rounded-2xl p-2 shadow-2xl z-50 pointer-events-auto"
            >
              <div className="px-2.5 py-1.5 mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  {t('nav.lang_toggle')} (10)
                </span>
                <span className="text-[11px]">{currentLangInfo.flag}</span>
              </div>
              <div className="max-h-[300px] overflow-y-auto no-scrollbar space-y-0.5">
                {languages.map((item) => {
                  const isSelected = item.code === language;
                  return (
                    <button
                      key={item.code}
                      onClick={() => {
                        setLanguage(item.code);
                        setIsLanguageDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-bold'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm">{item.flag}</span>
                        <span className="truncate">{item.nativeName}</span>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Desktop Direct 1-Click Theme Toggle: Light / Dark Mode */}
      <button 
        onClick={() => {
          setIsLanguageDropdownOpen(false);
          toggleTheme();
        }} 
        className="text-black hover:opacity-70 dark:text-white dark:hover:opacity-70 transition-colors p-2.5 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 focus:outline-none flex items-center justify-center cursor-pointer active:scale-95"
        aria-label={t('nav.theme_toggle')} 
        title={`${t('nav.theme_toggle')}: ${theme === 'light' ? t('nav.theme_light') : t('nav.theme_dark')}`}
      >
        {theme === 'light' ? (
          <Moon className="w-5 h-5 text-zinc-700" />
        ) : (
          <Sun className="w-5 h-5 text-amber-400" />
        )}
      </button>

      <PWAInstallButton />

      <button 
       type="button"
       onClick={() => {
        setIsMobileMenuOpen(false);
        setIsLanguageDropdownOpen(false);
        setView('contact'); 
       }} 
       className="bg-zinc-950 text-white dark:bg-white dark:text-black px-5 py-2 rounded-xl text-xs lg:text-[13.5px] font-semibold hover:opacity-90 transition-opacity active:scale-95 duration-200 cursor-pointer whitespace-nowrap shrink-0"
      >
       {t('nav.contact')}
      </button>
     </nav>

     {/* Mobile Toggle Icons */}
     <div className="relative z-20 md:hidden flex items-center gap-1">
      <button 
        ref={mobileSearchTriggerRef}
        type="button"
        onClick={() => {
          setIsMobileMenuOpen(false);
          setIsLanguageDropdownOpen(false);
          setIsSearchSlideOpen(!isSearchSlideOpen);
        }} 
        className={`w-10 h-10 rounded-xl transition-colors flex items-center justify-center focus:outline-none cursor-pointer ${
          isSearchSlideOpen 
            ? 'bg-zinc-950 text-white dark:bg-white dark:text-black' 
            : 'text-black dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
        }`}
        aria-label="Cari Insight"
        title="Buka Pencarian Cepat Insight"
      >
        <GoogleGIcon className="w-4.5 h-4.5" />
      </button>

      {/* Mobile Language Selector Dropdown */}
      <div className="relative">
        <button
          ref={mobileLangToggleRef}
          type="button"
          onClick={() => {
            setIsMobileMenuOpen(false);
            setIsSearchSlideOpen(false);
            setIsLanguageDropdownOpen(!isLanguageDropdownOpen);
          }}
          className={`w-10 h-10 rounded-xl transition-colors flex items-center justify-center focus:outline-none cursor-pointer ${
            isLanguageDropdownOpen
              ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
              : 'text-black dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
          aria-label={t('nav.lang_toggle')}
          title={`${t('nav.lang_toggle')}: ${currentLangInfo.nativeName}`}
        >
          <Globe className="w-4.5 h-4.5" />
        </button>

        <AnimatePresence>
          {isLanguageDropdownOpen && (
            <motion.div
              ref={mobileLangDropdownRef}
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 mt-2 w-52 bg-white/98 dark:bg-[#111111]/98 backdrop-blur-2xl border border-zinc-200/80 dark:border-zinc-800/80 rounded-2xl p-2 shadow-2xl z-50 pointer-events-auto"
            >
              <div className="px-2.5 py-1.5 mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  {t('nav.lang_toggle')} (10)
                </span>
                <span className="text-[11px]">{currentLangInfo.flag}</span>
              </div>
              <div className="max-h-[260px] overflow-y-auto no-scrollbar space-y-0.5">
                {languages.map((item) => {
                  const isSelected = item.code === language;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => {
                        setLanguage(item.code);
                        setIsLanguageDropdownOpen(false);
                      }}
                      className={`w-full min-h-[38px] flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-white font-bold'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm">{item.flag}</span>
                        <span className="truncate">{item.nativeName}</span>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-zinc-950 dark:text-white shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile Direct 1-Click Theme Toggle */}
      <button 
        type="button"
        onClick={() => {
          setIsLanguageDropdownOpen(false);
          toggleTheme();
        }} 
        className="w-11 h-11 text-black dark:text-white rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors flex items-center justify-center focus:outline-none cursor-pointer active:scale-95"
        aria-label={t('nav.theme_toggle')}
        title={`${t('nav.theme_toggle')}: ${theme === 'light' ? t('nav.theme_light') : t('nav.theme_dark')}`}
      >
        {theme === 'light' ? (
          <Moon className="w-4.5 h-4.5 text-zinc-700" />
        ) : (
          <Sun className="w-4.5 h-4.5 text-amber-400" />
        )}
      </button>

      {/* Mobile Hamburger Menu Toggle */}
      <button 
       ref={mobileToggleRef}
       type="button"
       className="w-11 h-11 text-black dark:text-white rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus:outline-none flex items-center justify-center cursor-pointer" 
       onClick={() => {
         setIsLanguageDropdownOpen(false);
         setIsMobileMenuOpen(!isMobileMenuOpen);
       }}
       aria-label={isMobileMenuOpen ? "Tutup Menu" : "Buka Menu"}
      >
       {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>
     </div>
     </div>
    </motion.div>

    {/* Mobile Menu Dropdown */}
    <AnimatePresence>
     {isMobileMenuOpen && (
      <motion.div 
       ref={mobileMenuRef}
       initial={{ opacity: 0, y: -12, scale: 0.96 }}
       animate={{ opacity: 1, y: 0, scale: 1 }}
       exit={{ opacity: 0, y: -12, scale: 0.96 }}
       transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
       className="md:hidden pointer-events-auto absolute top-[62px] sm:top-[70px] right-3 w-[calc(100vw-1.5rem)] max-w-[340px] sm:max-w-[370px] bg-white/98 dark:bg-[#121214]/98 backdrop-blur-2xl border border-zinc-200/80 dark:border-zinc-800/80 rounded-2xl p-4 sm:p-5 flex flex-col gap-1 shadow-2xl z-50 select-none"
      >
       {navLinks.map((link) => {
        const isActive = currentView === link.view;
        return (
         <button 
          key={link.name} 
          type="button"
          onClick={(e) => handleNavClick(e, link)} 
          className={`min-h-[44px] flex items-center justify-between text-left text-sm tracking-tight py-2.5 px-3.5 rounded-xl transition-all cursor-pointer ${
            isActive 
              ? 'bg-zinc-100 dark:bg-zinc-800/90 text-zinc-950 dark:text-white font-semibold' 
              : 'text-zinc-600 dark:text-zinc-300 font-medium hover:text-black dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
          }`}
         >
          <span className="inline-flex items-center gap-2">
           <span>{link.name}</span>
          </span>
          {isActive && <ChevronRight className="w-4 h-4 text-zinc-950 dark:text-white shrink-0" />}
         </button>
        )
       })}

       {SHOW_CREATIVE_HUB_MENU && (
       <div className="mt-2 pt-2 space-y-0.5">
         <div className="px-3.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-400">
           Creative Workspace
         </div>
         {creativeHubItems.map((item) => {
           const Icon = item.icon;
           const isActive = currentView === item.view;
           return (
             <button
               key={item.view}
               type="button"
               onClick={() => {
                 setIsMobileMenuOpen(false);
                 setView(item.view);
               }}
               className={`w-full min-h-[40px] flex items-center justify-between text-left text-sm py-2 px-3.5 rounded-xl transition-all cursor-pointer ${
                 isActive
                   ? 'bg-[#1E3A8A] text-white font-semibold'
                   : 'text-zinc-600 dark:text-zinc-300 font-medium hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
               }`}
             >
               <span className="inline-flex items-center gap-2">
                 <Icon className="w-4 h-4 shrink-0" />
                 <span>{item.name}</span>
               </span>
               {isActive && <ChevronRight className="w-4 h-4 shrink-0" />}
             </button>
           );
         })}
       </div>
       )}

       <div className="pt-2.5 mt-1.5 space-y-2">
         <button 
          type="button"
          onClick={() => {
           setIsMobileMenuOpen(false);
           setView('contact'); 
          }}
          className="w-full min-h-[44px] bg-zinc-950 text-white hover:bg-black dark:bg-white dark:text-black dark:hover:bg-zinc-200 py-3 rounded-xl text-sm font-semibold transition-all active:scale-95 cursor-pointer"
         >
          {t('nav.contact')}
         </button>
         <PWAInstallButton className="w-full justify-center py-2.5" />
       </div>
      </motion.div>
     )}
    </AnimatePresence>

    {/* Slide-Down Quick Filter Search Panel */}
    <AnimatePresence>
     {isSearchSlideOpen && (
      <motion.div 
       ref={searchSlideRef}
       initial={{ opacity: 0, y: -16, scale: 0.98 }}
       animate={{ opacity: 1, y: 0, scale: 1 }}
       exit={{ opacity: 0, y: -16, scale: 0.98 }}
       transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
       className="pointer-events-auto absolute top-[62px] sm:top-[70px] md:top-[76px] left-3 sm:left-5 md:left-auto md:right-4 lg:right-8 right-3 sm:right-5 md:w-[680px] lg:w-[740px] bg-white/98 dark:bg-[#121215]/98 backdrop-blur-2xl border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 shadow-2xl z-50 select-none overflow-hidden"
      >
       {/* Panel Header */}
       <div className="flex items-center justify-between pb-2 mb-3">
        <div className="flex items-center gap-2.5">
         <GoogleGIcon className="w-5 h-5 shrink-0" />
         <div>
          <h3 className="text-xs sm:text-sm font-extrabold text-black dark:text-white tracking-tight">
           {translateDynamic('Pencarian Cepat Insight & Pertanyaan Desain')}
          </h3>
         </div>
        </div>
        <button
         onClick={() => setIsSearchSlideOpen(false)}
         className="p-1.5 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
         aria-label="Tutup Panel"
        >
         <X size={16} />
        </button>
       </div>

       {/* Preset Topic Buttons */}
       <div className="mb-4">
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
         {['Tren Warna', 'Tren Desain', 'Tips Branding', 'Jasa & Order'].map((cat) => (
          <button
           key={cat}
           onClick={() => handleSelectPresetQuestion(cat)}
           className="px-3 py-1.5 rounded-full text-xs font-medium bg-zinc-100 hover:bg-zinc-200/80 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 border border-zinc-200/60 dark:border-zinc-700/60 transition-colors cursor-pointer flex items-center gap-1.5 active:scale-95"
          >
           <Compass size={12} className="text-zinc-500 dark:text-zinc-400" />
           <span>{translateDynamic(cat)}</span>
          </button>
         ))}
        </div>
       </div>

       {/* List of Curated Questions */}
       <div>
        <div className="max-h-[240px] sm:max-h-[280px] overflow-y-auto space-y-1.5 pr-1 no-scrollbar">
         {insightItems.slice(0, 8).map((qItem) => (
          <button
           key={qItem.id}
           onClick={() => handleSelectPresetQuestion(qItem)}
           className="w-full text-left p-3 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-850/80 border border-transparent hover:border-zinc-200 dark:hover:border-zinc-800 transition-all cursor-pointer group flex items-start justify-between gap-3 active:scale-99"
          >
           <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
             <span className="px-2 py-0.5 rounded-md text-[9.5px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
              {translateDynamic(qItem.category)}
             </span>
            </div>
            <p className="text-xs sm:text-[13px] font-semibold text-zinc-800 dark:text-zinc-200 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-1">
             {translateDynamic(qItem.question)}
            </p>
           </div>
           <ChevronRight size={15} className="text-zinc-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
          </button>
         ))}
        </div>
       </div>

       {/* Footer link to Section Insight */}
       <div className="mt-3.5 pt-2 flex items-center justify-between text-[11px] text-zinc-500">
        <span>{translateDynamic('Akses Menu Insight Khusus')}</span>
        <button
         onClick={() => handleSelectPresetQuestion('Semua')}
         className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer flex items-center gap-1"
        >
         <span>{translateDynamic('Buka Semua Topik Insight')}</span>
         <ArrowRight size={12} />
        </button>
       </div>
      </motion.div>
     )}
    </AnimatePresence>
   </header>
  </>
 );
}
