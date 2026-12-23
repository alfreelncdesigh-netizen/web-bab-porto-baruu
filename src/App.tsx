import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Header from './components/Header';
import Hero from './components/Hero';
import About from './components/About';
import CvDetail from './components/CvDetail';
import Portfolio from './components/Portfolio';
import Store from './components/Store';
import Contact from './components/Contact';
import Footer from './components/Footer';
import RightEdgeScrollGlow from './components/RightEdgeScrollGlow';
import Blog from './components/Blog';
import SectionInsight from './components/SectionInsight';
import Stats from './components/Stats';
import Experience from './components/Experience';
import AdminDashboard from './components/AdminDashboard';
import PromoPosterWidget from './components/PromoPosterWidget';
import PantonePage from './components/PantonePage';
import PinterestPage from './components/PinterestPage';
import CosmosPage from './components/CosmosPage';
import GoogleFontsPage from './components/GoogleFontsPage';
import CreativeHubPage from './components/CreativeHubPage';
import PrivacyPolicyPage from './components/PrivacyPolicyPage';
import SetupOtpPage from './components/SetupOtpPage';
import SetupPasswordHashPage from './components/SetupPasswordHashPage';
const SecretLockVault = lazy(() => import('./components/SecretLockVault'));
import { GlobalScreenshotWatermark } from './components/ArtworkWatermark';
import CookieBanner from './components/CookieBanner';
declare global { interface Window { hasRecordedView?: boolean; } }
import { ThemeProvider } from './contexts/ThemeContext';
import { LanguageProvider, useLanguage } from './contexts/LanguageContext';
import { ArrowLeft, AlertTriangle, RefreshCw, X } from 'lucide-react';
import { 
  getStoredSettings, subscribeSettingsRealtime, subscribeProjectsRealtime,
  subscribeContentBlobErrors, fetchSettingsFromBlob
} from './lib/contentStorage';
import { resolveImageUrl } from './lib/imageResolver';
import { preloadPortfolioImagesFast, markImageLoaded } from './lib/imageLoadCache';
import { cacheAllWebsiteContent } from './lib/cacheManager';
import { getOptimalImageConcurrency } from './lib/devicePerformance';
import heroAlbiImg from './assets/images/hero-albi.png';
import { OfflineIndicator } from './components/OfflineIndicator';
import IntroVideoSplash from './components/IntroVideoSplash';
import { getStoredCookieConsent } from './lib/cookies';
import { installContentProtection, setAdminModeAttribute } from './lib/contentProtection';
import { initScrollReveal, scanScrollRevealElements } from './lib/scrollReveal';

const DynamicLabel = ({ text }: { text: string }) => {
  const { translateDynamic } = useLanguage();
  return <>{translateDynamic(text)}</>;
};

const BackHomeButton = ({ onClick }: { onClick: () => void }) => {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#64748b] dark:text-zinc-400 hover:text-black dark:hover:text-white transition-all duration-200 group cursor-pointer active:-translate-x-[3px] hover:-translate-x-[3px] bg-transparent p-0 border-0 outline-none select-none"
      aria-label={t('common.back_home')}
    >
      <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
      <span>{t('common.back_home')}</span>
    </button>
  );
};

const skeletonGradient = "animate-shimmer";
const skeletonCard = "bg-white/80 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800/60";

// Comprehensive Skeleton Loading Screen
// Optimized Skeleton Loading Screen (Synchronized with real UI layout & typography)
const AppSkeleton = () => (
  <motion.div
    initial={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    className="fixed inset-0 z-[99999] bg-[#F0EEEE] dark:bg-[#0A0A0A] overflow-y-auto overflow-x-hidden flex flex-col pointer-events-auto [scrollbar-width:none]"
  >
    {/* Header Skeleton Bar */}
    <div className="w-full pt-1.5 sm:pt-2 md:pt-2.5 px-3 sm:px-5 md:px-8 flex justify-center shrink-0 max-w-[1540px] xl:max-w-[1720px] 2xl:max-w-[1840px] mx-auto">
      <div className={`w-full h-[44px] md:h-[48px] rounded-full px-3.5 sm:px-4 md:px-5 flex items-center justify-between ${skeletonCard} shadow-sm backdrop-blur-md`}>
        {/* Brand / Logo */}
        <div className="flex items-center gap-2.5">
          <div className={`h-6 w-6 rounded-lg ${skeletonGradient}`} />
          <div className={`h-4.5 w-28 md:w-36 rounded-md ${skeletonGradient}`} />
        </div>

        {/* Nav Links (Desktop) */}
        <div className="hidden md:flex gap-5 lg:gap-6 items-center">
          {['Tentang Saya', 'Beranda', 'Karya', 'Pengalaman', 'Order', 'Statistik'].map((_, i) => (
            <div key={i} className={`h-3 w-12 lg:w-14 rounded-full ${skeletonGradient}`} />
          ))}
          <div className={`h-7 w-7 rounded-full ${skeletonGradient}`} />
          <div className={`h-7 w-16 rounded-full ${skeletonGradient}`} />
        </div>

        {/* Mobile menu trigger */}
        <div className="flex md:hidden items-center gap-1.5">
          <div className={`h-7 w-7 rounded-full ${skeletonGradient}`} />
          <div className={`h-7 w-7 rounded-xl ${skeletonGradient}`} />
        </div>
      </div>
    </div>

    {/* Hero Section Skeleton */}
    <div className="w-full max-w-[1800px] 2xl:max-w-[1920px] mx-auto px-6 sm:px-8 md:px-10 lg:px-12 xl:px-16 2xl:px-20 pt-8 sm:pt-12 md:pt-18 pb-6 md:pb-10">
      {/* Mobile Skeleton Layout: Top to bottom stacking (Text -> CTA -> Photo) */}
      <div className="flex md:hidden flex-col items-center w-full">
        {/* Sub-heading */}
        <div className={`h-4 w-36 rounded-full mb-3 self-start ${skeletonGradient}`} />
        {/* Title Line 1 & Line 2 */}
        <div className={`h-10 sm:h-12 w-[92%] rounded-xl mb-2.5 self-start ${skeletonGradient}`} />
        <div className={`h-10 sm:h-12 w-[75%] rounded-xl mb-5 self-start ${skeletonGradient}`} />
        {/* CTA Buttons */}
        <div className="flex flex-row items-center gap-3 w-fit self-start mb-6">
          <div className={`h-[42px] w-32 rounded-full ${skeletonGradient}`} />
          <div className={`h-[42px] w-32 rounded-full ${skeletonGradient}`} />
        </div>
        {/* Male Designer Photo */}
        <div className={`w-full max-w-[340px] aspect-[4/5] rounded-3xl ${skeletonGradient} shadow-md`} />
      </div>

      {/* Desktop Skeleton Layout: 2 Columns (Text left, Visual right) */}
      <div className="hidden md:grid md:grid-cols-[1.18fr_0.92fr] lg:grid-cols-[1.24fr_0.96fr] xl:grid-cols-[1.28fr_1fr] gap-8 md:gap-10 lg:gap-14 xl:gap-18 items-center min-h-[60vh] lg:min-h-[66vh]">
        {/* Left Column: Headings & Buttons */}
        <div className="flex flex-col items-start w-full pr-4 lg:pr-6">
          {/* Badge Sub-title */}
          <div className={`h-4.5 w-44 rounded-md mb-4 ${skeletonGradient}`} />
          {/* Headline Line 1 (Kesamping, 48-56px equivalent) */}
          <div className={`h-12 lg:h-14 w-full max-w-[520px] rounded-2xl mb-2.5 ${skeletonGradient}`} />
          {/* Headline Line 2 (Kesamping, 48-56px equivalent) */}
          <div className={`h-12 lg:h-14 w-[85%] max-w-[460px] rounded-2xl mb-7 ${skeletonGradient}`} />
          {/* CTA Buttons */}
          <div className="flex flex-row items-center gap-3.5 w-fit">
            <div className={`h-[46px] w-36 rounded-full ${skeletonGradient}`} />
            <div className={`h-[46px] w-36 rounded-full ${skeletonGradient}`} />
          </div>
        </div>

        {/* Right Column: Hero Visual Showcase */}
        <div className="w-full flex items-center justify-center">
          <div className={`w-full max-w-[460px] lg:max-w-[500px] xl:max-w-[540px] aspect-[4/5] max-h-[560px] lg:max-h-[600px] xl:max-h-[640px] rounded-3xl ${skeletonGradient} shadow-xl`} />
        </div>
      </div>

      {/* Hero Banner Carousel row (Desktop only) */}
      <div className="mt-8 md:mt-12 w-full hidden md:block">
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className={`aspect-[3/1] rounded-2xl ${skeletonGradient}`} />
          ))}
        </div>
      </div>
    </div>

    {/* Showcase / Portfolio Section Skeleton */}
    <div className="w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-12 lg:px-16 xl:px-20 py-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
        <div>
          <div className={`h-8 sm:h-10 w-52 sm:w-64 rounded-xl mb-2 ${skeletonGradient}`} />
          <div className={`h-3.5 w-72 rounded-full ${skeletonGradient}`} />
        </div>
        {/* Search input pill */}
        <div className="flex items-center gap-3">
          <div className={`h-10 w-56 sm:w-72 rounded-full ${skeletonGradient}`} />
        </div>
      </div>

      {/* Category filter pills */}
      <div className="flex gap-2.5 mb-8 overflow-hidden">
        {[1, 2, 3, 4, 5].map(i => (
          <div key={i} className={`h-8 w-24 rounded-full ${skeletonGradient} shrink-0`} />
        ))}
      </div>

      {/* Masonry Grid of Content Cards matching real silhouette */}
      <div className="columns-1 sm:columns-2 lg:columns-2 xl:columns-3 gap-6 space-y-6">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div 
            key={i} 
            className={`w-full break-inside-avoid rounded-2xl overflow-hidden ${skeletonGradient} ${
              i % 3 === 0 ? 'aspect-[3/4] min-h-[440px]' : i % 3 === 1 ? 'aspect-[4/5] min-h-[380px]' : 'aspect-[1/1] min-h-[340px]'
            } relative p-5 flex flex-col justify-end`}
          >
            <div className="w-24 h-5 rounded-full bg-white/30 dark:bg-zinc-700/50 mb-2" />
            <div className="w-3/4 h-6 rounded-lg bg-white/40 dark:bg-zinc-700/60" />
          </div>
        ))}
      </div>
    </div>
  </motion.div>
);

const TopProgressBar = ({ trigger }: { trigger: any }) => {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(true);
    setProgress(15);
    
    const t1 = setTimeout(() => setProgress(60), 100);
    const t2 = setTimeout(() => setProgress(100), 300);
    
    const t4 = setTimeout(() => {
      setVisible(false);
      setTimeout(() => setProgress(0), 300);
    }, 500);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t4);
    };
  }, [trigger]);

  return (
    <div 
      className="fixed top-0 left-0 h-[3px] bg-blue-600 dark:bg-white z-[100000] transition-all ease-out shadow-[0_0_10px_rgba(37,99,235,0.5)] dark:shadow-[0_0_10px_rgba(255,255,255,0.5)]"
      style={{ 
        width: `${progress}%`,
        opacity: visible ? 1 : 0,
        transitionDuration: visible ? '300ms' : '300ms',
      }}
    />
  );
};

const BackToTop = () => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const toggleVisibility = () => {
      const next = window.scrollY > window.innerHeight;
      setIsVisible(prev => (prev === next ? prev : next));
    };
    window.addEventListener('scroll', toggleVisibility, { passive: true });
    return () => window.removeEventListener('scroll', toggleVisibility);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.button
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.2 }}
          onClick={scrollToTop}
          className="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-[85] w-11 h-11 flex items-center justify-center rounded-xl bg-zinc-950/90 text-white dark:bg-white/95 dark:text-black border border-zinc-800/50 dark:border-zinc-200/60 backdrop-blur-md shadow-lg hover:scale-105 active:scale-95 transition-all cursor-pointer"
          aria-label="Back to top"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><path d="m18 15-6-6-6 6"/></svg>
        </motion.button>
      )}
    </AnimatePresence>
  );
};

// Komponen jarak antar section (tanpa garis pembatas)
const SectionDivider = () => (
  <div className="w-full h-6 sm:h-8 md:h-12 select-none pointer-events-none" aria-hidden="true" />
);

const isPrivacyPolicyLocation = (): boolean => {
  if (typeof window === 'undefined') return false;
  const cleanPath = window.location.pathname.replace(/\/+$/, '');
  const cleanHash = window.location.hash.replace('#', '').trim();
  return cleanPath === '/privacy-policy' || cleanHash === 'privacy-policy';
};

const isSetupOtpLocation = (): boolean => {
  if (typeof window === 'undefined') return false;
  const cleanPath = window.location.pathname.replace(/\/+$/, '');
  const cleanHash = window.location.hash.replace('#', '').trim();
  return cleanPath === '/setup-otp' || cleanHash === 'setup-otp';
};

const isVideoLocation = (): boolean => {
  if (typeof window === 'undefined') return false;
  const cleanPath = window.location.pathname.replace(/\/+$/, '');
  const cleanHash = window.location.hash.replace('#', '').trim();
  return cleanPath === '/video' || cleanPath === '/videos' || cleanHash === 'video' || cleanHash === 'videos';
};

const isSetupPasswordHashLocation = (): boolean => {
  if (typeof window === 'undefined') return false;
  const cleanPath = window.location.pathname.replace(/\/+$/, '');
  const cleanHash = window.location.hash.replace('#', '').trim();
  return cleanPath === '/setup-password-hash' || cleanHash === 'setup-password-hash';
};

const isSecretLockLocation = (): boolean => {
  if (typeof window === 'undefined') return false;
  return (window as any).__SECRET_LOCK_VIEW__ === true;
};

export default function App() {
  const [view, setView] = useState<'home' | 'about' | 'portfolio' | 'video' | 'secret-lock' | 'store' | 'contact' | 'blog' | 'insight' | 'admin' | 'cv' | 'stats' | 'experience' | 'pantone' | 'pinterest' | 'cosmos' | 'fonts' | 'creative-hub' | 'privacy-policy' | 'setup-otp' | 'setup-password-hash'>(() =>
    isSecretLockLocation() ? 'secret-lock' : isSetupPasswordHashLocation() ? 'setup-password-hash' : isSetupOtpLocation() ? 'setup-otp' : isPrivacyPolicyLocation() ? 'privacy-policy' : isVideoLocation() ? 'video' : 'home'
  );
  const [isAppLoading, setIsAppLoading] = useState<boolean>(() => !isSecretLockLocation() && !isSetupPasswordHashLocation() && !isPrivacyPolicyLocation() && !isSetupOtpLocation() && !isVideoLocation());
  const [showIntro, setShowIntro] = useState<boolean>(() => !isSecretLockLocation() && !isSetupPasswordHashLocation() && !isPrivacyPolicyLocation() && !isSetupOtpLocation() && !isVideoLocation());
  const [introThreeSecondsElapsed, setIntroThreeSecondsElapsed] = useState<boolean>(() => isSecretLockLocation() || isSetupPasswordHashLocation() || isPrivacyPolicyLocation() || isSetupOtpLocation() || isVideoLocation());
  const [awaitingCookieConsent, setAwaitingCookieConsent] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !getStoredCookieConsent();
  });
  const [isSecondHalfLoaded, setIsSecondHalfLoaded] = useState(false);
  const [settingsBlobError, setSettingsBlobError] = useState<string | null>(null);
  const [dismissedSettingsError, setDismissedSettingsError] = useState(false);

  useEffect(() => {
    return subscribeContentBlobErrors((errs) => {
      setSettingsBlobError(errs.settings);
      if (!errs.settings) setDismissedSettingsError(false);
    });
  }, []);

  const handleIntroComplete = useCallback(() => {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      document.body.style.touchAction = '';
      document.body.style.filter = '';
      document.body.style.pointerEvents = '';
    }
    setIsAppLoading(false);
    setShowIntro(false);
    const rawHash = typeof window !== 'undefined' ? window.location.hash.replace('#', '').trim() : '';
    if (!isPrivacyPolicyLocation() && (!rawHash || rawHash === 'home')) {
      setView('home');
      window.scrollTo(0, 0);
    }
  }, []);
  const [isAdminAuth, setIsAdminAuth] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return Boolean(sessionStorage.getItem('admin_auth_user'));
    } catch {
      return false;
    }
  });
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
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
    window.addEventListener('admin_auth_changed', handleAdminAuthChanged);
    return () => window.removeEventListener('admin_auth_changed', handleAdminAuthChanged);
  }, []);

  const isLockedInAdmin = view === 'admin' && isAdminAuth;
  const isLockedInAdminRef = useRef(isLockedInAdmin);
  useEffect(() => {
    isLockedInAdminRef.current = isLockedInAdmin;
    setAdminModeAttribute(isLockedInAdmin);
  }, [isLockedInAdmin]);

  useEffect(() => {
    setAdminModeAttribute(isLockedInAdminRef.current);
    return installContentProtection();
  }, []);

  useEffect(() => {
    if (view === 'admin' || showIntro) return;
    const cleanup = initScrollReveal();
    const timer = setTimeout(() => {
      scanScrollRevealElements();
    }, 120);
    return () => {
      clearTimeout(timer);
      cleanup();
    };
  }, [view, showIntro, isSecondHalfLoaded]);

  const handleSetView = (newView: any) => {
    // Saat sedang berada di dalam Mode Admin (terautentikasi), tetap kunci di halaman admin sampai klik "Keluar dari Admin"
    if (isLockedInAdminRef.current && newView !== 'admin') {
      return;
    }
    // Sisa konten otomatis dimuat penuh saat beralih menu
    setIsSecondHalfLoaded(true);
    const event = new CustomEvent('requestChangeView', { 
      detail: { view: newView },
      cancelable: true 
    });
    const allowed = window.dispatchEvent(event);
    if (allowed) {
      if (typeof window !== 'undefined' && window.history?.pushState) {
        const currentCleanPath = window.location.pathname.replace(/\/+$/, '');
        if (newView === 'privacy-policy' && currentCleanPath !== '/privacy-policy') {
          window.history.pushState({ view: 'privacy-policy' }, '', '/privacy-policy');
        } else if (newView === 'setup-otp' && currentCleanPath !== '/setup-otp') {
          window.history.pushState({ view: 'setup-otp' }, '', '/setup-otp');
        } else if (newView === 'video' && currentCleanPath !== '/video') {
          window.history.pushState({ view: 'video' }, '', '/video');
        } else if (
          newView !== 'privacy-policy' &&
          newView !== 'setup-otp' &&
          newView !== 'video' &&
          (currentCleanPath === '/privacy-policy' || currentCleanPath === '/setup-otp' || currentCleanPath === '/video' || currentCleanPath === '/videos')
        ) {
          window.history.pushState({ view: newView }, '', '/');
        }
      }
      setView(newView);
      window.scrollTo(0, 0);
    }
  };

  // Deep-linking hash, /privacy-policy & /setup-otp pathname support
  useEffect(() => {
    const syncRoute = (e?: Event) => {
      if (isSecretLockLocation() && e?.type !== 'popstate') {
        setIsSecondHalfLoaded(true);
        setShowIntro(false);
        setIsAppLoading(false);
        setView('secret-lock');
        return;
      }
      if (isSetupPasswordHashLocation()) {
        setIsSecondHalfLoaded(true);
        setShowIntro(false);
        setIsAppLoading(false);
        setView('setup-password-hash');
        return;
      }
      if (isSetupOtpLocation()) {
        setIsSecondHalfLoaded(true);
        setShowIntro(false);
        setIsAppLoading(false);
        setView('setup-otp');
        return;
      }
      if (isPrivacyPolicyLocation()) {
        setIsSecondHalfLoaded(true);
        setShowIntro(false);
        setIsAppLoading(false);
        setView('privacy-policy');
        return;
      }

      if (isVideoLocation()) {
        setIsSecondHalfLoaded(true);
        setShowIntro(false);
        setIsAppLoading(false);
        setView('video');
        return;
      }

      const rawHash = window.location.hash.replace('#', '').trim();
      const validViews = ['about', 'portfolio', 'video', 'store', 'contact', 'blog', 'insight', 'admin', 'cv', 'stats', 'experience', 'pantone', 'pinterest', 'cosmos', 'fonts', 'creative-hub', 'privacy-policy', 'setup-otp'];
      if (validViews.includes(rawHash)) {
        setIsSecondHalfLoaded(true);
        setView(rawHash as any);
      } else if (e?.type === 'popstate') {
        const popState = (e as PopStateEvent).state;
        setView((popState?.view && validViews.includes(popState.view) ? popState.view : 'home') as any);
      }
    };

    syncRoute();
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  // Dynamic social sharing images & metadata synchronizer
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const hasActiveProject =
        searchParams.has('project') ||
        searchParams.has('p') ||
        searchParams.has('id') ||
        window.location.pathname.startsWith('/project/');
      if (hasActiveProject) {
        return;
      }
    }

    const heroImage = 'https://alfreelncdesign.vercel.app/og-image.jpg';

    const metaMap: Record<string, { title: string; description: string; image: string; hash: string }> = {
      home: {
        title: 'Alfreelnc Design Portofolio – Jasa Desain Grafis & Poster Kreatif',
        description: 'Alfreelnc Design Portofolio karya Albian (Muhammad Albiansyah) – Jasa desain grafis profesional, portofolio design graphic, jasa buat poster, jasa mengedit poster, jasa tugas, agensi desain grafis, agensi joki tugas, dan freelance desain grafis.',
        image: heroImage,
        hash: '',
      },
      portfolio: {
        title: 'Galeri Portofolio Desain Grafis & Desain Kreatif – Alfreelnc Design',
        description: 'Eksplorasi portofolio design graphic, jasa buat poster, desain identitas brand, mockup 3D, dan proyek freelance desain grafis oleh Albian.',
        image: heroImage,
        hash: '#portfolio',
      },
      video: {
        title: 'Video & Karya Visual – Alfreelnc Design',
        description: 'Koleksi video kreatif, motion, dan dokumentasi karya visual Alfreelnc Design.',
        image: heroImage,
        hash: '#video',
      },
      about: {
        title: 'Tentang Desainer & Filosofi Desain – Muhammad Albiansyah (Albian)',
        description: 'Profil profesional Albian (Alfreelnc Design), filosofi desain fungsional, dan pendekatan kreatif agensi freelance desain grafis.',
        image: heroImage,
        hash: '#about',
      },
      experience: {
        title: 'Riwayat Pengalaman & Karier Desain – Muhammad Albiansyah',
        description: 'Pengalaman kerja profesional, pencapaian proyek desain visual, dan keahlian di berbagai software desain grafis.',
        image: heroImage,
        hash: '#experience',
      },
      cv: {
        title: 'Curriculum Vitae (CV) Lengkap – Muhammad Albiansyah',
        description: 'Resume profesional desainer grafis dan UI/UX dengan rekam jejak proyek dan kemampuan teknis.',
        image: heroImage,
        hash: '#cv',
      },
      store: {
        title: 'Toko Template & Jasa Desain Grafis – Alfreelnc Design',
        description: 'Pesan jasa desain grafis profesional, jasa buat & edit poster, jasa tugas desain, dan template grafis siap pakai berkualitas tinggi.',
        image: heroImage,
        hash: '#store',
      },
      blog: {
        title: 'Blog & Wawasan Desain – Portofolio Desain Minimalis',
        description: 'Artikel, tips desain grafis, inspirasi tipografi modern, dan wawasan proses kreatif.',
        image: heroImage,
        hash: '#blog',
      },
      insight: {
        title: 'Insight & Tanya Jawab Desain – Alfreelnc Design',
        description: 'Wawasan terkurasi seputar tren warna, tren desain, tips branding, dan panduan order karya.',
        image: heroImage,
        hash: '#insight',
      },
      contact: {
        title: 'Hubungi & Konsultasi Proyek Desain – Muhammad Albiansyah',
        description: 'Mulai kolaborasi proyek desain Anda. Hubungi langsung melalui WhatsApp atau formulir pesan.',
        image: heroImage,
        hash: '#contact',
      },
      stats: {
        title: 'Statistik & Ringkasan Portofolio – Portofolio Desain Minimalis',
        description: 'Data statistik kunjungan dan ringkasan aktivitas portofolio desain minimalis.',
        image: heroImage,
        hash: '#stats',
      },
      pantone: {
        title: 'Pantone Color Studio – Color of the Year & Find Pantone Colours',
        description: 'Eksplorasi Pantone Color of the Year dan pencari warna Pantone PMS/TCX lengkap dengan HEX, RGB, CMYK, dan harmoni warna resmi.',
        image: heroImage,
        hash: '#pantone',
      },
      pinterest: {
        title: 'Pinterest Visual Explore – Pencarian Referensi Desain',
        description: 'Cari dan telusuri inspirasi poster, tipografi, branding, dan desain visual langsung dari Pinterest di dalam situs.',
        image: heroImage,
        hash: '#pinterest',
      },
      cosmos: {
        title: 'Cosmos Color Explorer – Referensi Poster Berdasarkan Warna',
        description: 'Cari dan telusuri referensi poster, editorial, dan karakter desain grafis berdasarkan palet warna dan kode HEX.',
        image: heroImage,
        hash: '#cosmos',
      },
      fonts: {
        title: 'Google Fonts Studio – Cari, Preview & Unduh Font',
        description: 'Jelajahi katalog Google Fonts, uji tipografi secara langsung, salin CSS embed, dan unduh berkas font (.zip / .ttf).',
        image: heroImage,
        hash: '#fonts',
      },
      'creative-hub': {
        title: 'CREATIVE HUB – 4-Panel Design Reference Workspace',
        description: 'Workspace kreatif 4-panel yang mengintegrasikan Pinterest, Pantone, Cosmos, dan Google Fonts secara interaktif.',
        image: heroImage,
        hash: '#creative-hub',
      },
      'privacy-policy': {
        title: 'Privacy Policy – Albianfreelnc Creative Hub',
        description: 'Privacy Policy for Albianfreelnc Creative Hub detailing information collection, third-party integrations, data protection, and contact details.',
        image: heroImage,
        hash: '',
      },
      admin: {
        title: 'Admin Dashboard – Portofolio Desain Minimalis',
        description: 'Panel pengelolaan konten portofolio, proyek, blog, dan pengaturan website.',
        image: heroImage,
        hash: '#admin',
      },
    };

    const currentMeta = metaMap[view] || metaMap.home;
    if (typeof (window as any).__updateSocialMeta === 'function') {
      (window as any).__updateSocialMeta({
        title: currentMeta.title,
        description: currentMeta.description,
        image: currentMeta.image,
        url: window.location.origin + window.location.pathname + (currentMeta.hash ? currentMeta.hash : ''),
      });
    }
  }, [view]);

  useEffect(() => {
    const handleViewChange = (e: any) => {
      if (e.detail && e.detail.view) {
        setIsSecondHalfLoaded(true);
        handleSetView(e.detail.view);
      }
    };
    window.addEventListener('changeView', handleViewChange);
    
    const handleForceViewChange = (e: any) => {
      if (e.detail && e.detail.view) {
        setIsSecondHalfLoaded(true);
        setView(e.detail.view);
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener('forceChangeView', handleForceViewChange);
    return () => {
      window.removeEventListener('changeView', handleViewChange);
      window.removeEventListener('forceChangeView', handleForceViewChange);
    };
  }, []);

  // Otomatis muat sisa 50% konten saat pengguna mulai scroll website
  useEffect(() => {
    if (isSecondHalfLoaded) return;

    const handleScrollOrGesture = () => {
      if (window.scrollY > 30) {
        setIsSecondHalfLoaded(true);
      }
    };

    window.addEventListener('scroll', handleScrollOrGesture, { passive: true });
    window.addEventListener('wheel', handleScrollOrGesture, { passive: true });
    window.addEventListener('touchmove', handleScrollOrGesture, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScrollOrGesture);
      window.removeEventListener('wheel', handleScrollOrGesture);
      window.removeEventListener('touchmove', handleScrollOrGesture);
    };
  }, [isSecondHalfLoaded]);

  // Sentinel IntersectionObserver: otomatis memuat saat mendekati batas 50% konten
  useEffect(() => {
    if (isSecondHalfLoaded || !sentinelRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsSecondHalfLoaded(true);
        }
      },
      { rootMargin: '320px' }
    );

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [isSecondHalfLoaded]);

  useEffect(() => {
    const recordView = async () => {
      const sessionRecorded = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('session_view_recorded');
      if (sessionRecorded) return;

      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('session_view_recorded', 'true');
      }

      try {
        const res = await fetch('/api/stats', {
          method: 'POST',
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('app_stats_updated', { detail: data }));
          }
        }
      } catch (e: any) {
        console.warn("Notice: Stats view recording handled safely:", e?.message || e);
      }
    };

    if (!window.hasRecordedView) {
      window.hasRecordedView = true;
      recordView();
    }

    const prefetchData = async () => {
      try {
        const preloadImage = (url?: string): Promise<void> => {
          if (!url || typeof url !== 'string' || !url.trim()) return Promise.resolve();
          const resolved = resolveImageUrl(url);
          return new Promise<void>((resolve) => {
            const img = new Image();
            img.src = resolved;
            if (img.complete && img.naturalWidth > 0) {
              markImageLoaded(resolved, img.naturalWidth, img.naturalHeight);
              resolve();
              return;
            }
            img.onload = () => {
              markImageLoaded(resolved, img.naturalWidth, img.naturalHeight);
              resolve();
            };
            img.onerror = () => resolve();
            setTimeout(resolve, 2500);
          });
        };

        const settingsPromise = new Promise<void>((resolve) => {
          let settled = false;
          const unsub = subscribeSettingsRealtime(async (finalSettings) => {
            if (settled) return;
            settled = true;
            unsub();
            const extraImgs: Promise<void>[] = [];
            if (finalSettings?.heroImage) extraImgs.push(preloadImage(finalSettings.heroImage));
            if (finalSettings?.aboutImage) extraImgs.push(preloadImage(finalSettings.aboutImage));
            if (finalSettings?.heroBanners) {
              finalSettings.heroBanners.forEach(b => { if (b?.image) extraImgs.push(preloadImage(b.image)); });
            }
            await Promise.all(extraImgs);
            resolve();
          });
        });

        const projectsPromise = new Promise<void>((resolve) => {
          let settled = false;
          const unsub = subscribeProjectsRealtime(async (sorted) => {
            if (settled) return;
            settled = true;
            unsub();
            preloadPortfolioImagesFast(
              sorted.filter(p => !p.draft).map(p => p.image),
              getOptimalImageConcurrency(5)
            );
            await Promise.all(sorted.slice(0, 2).map(p => p.image ? preloadImage(p.image) : Promise.resolve()));
            resolve();
          });
        });

        const timeoutPromise = new Promise<void>((resolve) => setTimeout(resolve, 2500));
        await Promise.race([
          Promise.all([settingsPromise, projectsPromise]),
          timeoutPromise
        ]);
      } catch (e) {
        console.warn("Prefetch error", e);
      }
    };

    const domReady = new Promise<void>((resolve) => {
      if (document.readyState === 'complete') {
        resolve();
      } else {
        window.addEventListener('load', () => resolve(), { once: true });
        setTimeout(resolve, 2000);
      }
    });

    const minDelay = new Promise<void>((resolve) => setTimeout(resolve, 350));

    const scheduleIdleCache = (pruneOrphans: boolean) => {
      const runCache = () => {
        cacheAllWebsiteContent({
          includeAllMenus: true,
          extraUrls: [heroAlbiImg],
          ...(pruneOrphans ? { pruneOrphans: true } : {}),
        }).catch(() => {});
      };
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (window as any).requestIdleCallback(runCache, { timeout: 2500 });
      } else {
        setTimeout(runCache, 1200);
      }
    };

    Promise.all([prefetchData(), domReady, minDelay])
      .then(() => {
        setIsAppLoading(false);
        scheduleIdleCache(true);
      })
      .catch(() => {
        setIsAppLoading(false);
        scheduleIdleCache(false);
      });

    const maxFallback = setTimeout(() => {
      setIsAppLoading(false);
    }, 2500);

    return () => clearTimeout(maxFallback);
  }, []);

  return (
    <ThemeProvider>
      <LanguageProvider>
        <TopProgressBar trigger={view} />

      {/* Intro Logo Video Splash on Initial Website Open (unmounts completely after fade-out) */}
      {showIntro && (
        <IntroVideoSplash
          onThreeSecondsElapsed={() => setIntroThreeSecondsElapsed(true)}
          holdForCookieConsent={awaitingCookieConsent}
          onComplete={handleIntroComplete}
        />
      )}

      {/* Cookie Banner: Muncul saat animasi logo memasuki detik ke-3 jika belum ada persetujuan, atau saat dibuka manual dari Footer */}
      <CookieBanner
        isSplashActive={showIntro}
        splashReady={introThreeSecondsElapsed}
        onConsentComplete={() => setAwaitingCookieConsent(false)}
      />

      {/* Global High-Fidelity Skeleton Screen (only if intro already dismissed while still loading) */}
      <AnimatePresence>
        {isAppLoading && !showIntro && <AppSkeleton />}
      </AnimatePresence>

      {/* Application Container (Always crisp, zero scale/blur transforms) */}
      <div 
        className={`relative min-h-screen bg-[var(--bg-main)] dark:bg-[#0A0A0A] text-black dark:text-white font-sans selection:bg-black selection:text-white dark:selection:bg-white dark:selection:text-[#0A0A0A] transition-opacity duration-200 ease-out ${
          !showIntro && isAppLoading
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 pointer-events-auto'
        }`}
      >
        <RightEdgeScrollGlow />
        <GlobalScreenshotWatermark />
        {view !== 'setup-otp' && view !== 'setup-password-hash' && view !== 'video' && view !== 'secret-lock' && <Header currentView={view} setView={handleSetView} />}
        {view !== 'video' && view !== 'secret-lock' && view !== 'setup-password-hash' && <BackToTop />}
        {!isLockedInAdmin && view !== 'setup-otp' && view !== 'setup-password-hash' && view !== 'video' && view !== 'secret-lock' && (
          <PromoPosterWidget currentView={view} onNavigateToStore={() => handleSetView('store')} />
        )}
        
        <main
          className={`relative ${
            view === 'setup-otp' || view === 'setup-password-hash' || view === 'video' || view === 'secret-lock'
              ? ''
              : view === 'creative-hub'
              ? 'pt-[70px] sm:pt-[78px] md:pt-[84px]'
              : view !== 'home'
              ? 'pt-20 sm:pt-24 md:pt-28'
              : ''
          }`}
        >
          {view !== 'home' && view !== 'admin' && view !== 'creative-hub' && view !== 'setup-otp' && view !== 'setup-password-hash' && view !== 'video' && view !== 'secret-lock' && (
            <div className="w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-10 lg:px-14 xl:px-18 pt-1 sm:pt-2 pb-2">
              <BackHomeButton onClick={() => handleSetView('home')} />
            </div>
          )}

          {settingsBlobError && !dismissedSettingsError && (
            <div className="w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-10 lg:px-14 xl:px-18 pt-2">
              <div className="p-3 sm:p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-300 text-xs sm:text-sm flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="truncate sm:whitespace-normal"><DynamicLabel text={settingsBlobError} /></span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => fetchSettingsFromBlob().catch(() => {})}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> <DynamicLabel text="Coba Lagi" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedSettingsError(true)}
                    className="p-1 rounded-full hover:bg-red-500/15 transition-colors cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          <AnimatePresence mode="wait">
            {view === 'home' && (
              <motion.div
                key="home"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15, ease: [0.25, 1, 0.5, 1] }}
              >
                <div>
                  {/* ========================================================
                      TAHAP 1: 50% KONTEN PERTAMA DI TAMPILKAN
                      - Hero
                      - About
                      - Portfolio (dengan batasan awal 50% item karya)
                      ======================================================== */}
                  <Hero />
                  <SectionDivider />
                  <About />
                  <SectionDivider />
                  <Portfolio 
                    isSecondHalfLoaded={isSecondHalfLoaded} 
                    onExpandRemaining={() => setIsSecondHalfLoaded(true)} 
                  />

                  {/* Pembatas & Indikator Sentinel 50% Konten (Sebelum scroll / beralih menu) */}
                  {!isSecondHalfLoaded && (
                    <div ref={sentinelRef} className="w-full py-6 sm:py-8 px-4 flex flex-col items-center justify-center text-center">
                      <button
                        type="button"
                        onClick={() => setIsSecondHalfLoaded(true)}
                        className="group inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer hover:border-black dark:hover:border-white transition-all active:scale-95"
                      >
                        <span><DynamicLabel text="Muat Statistik, Pengalaman & Kontak" /></span>
                        <ArrowLeft className="w-3.5 h-3.5 -rotate-90 group-hover:translate-y-0.5 transition-transform" />
                      </button>
                    </div>
                  )}

                  {/* ========================================================
                      TAHAP 2: SISA 50% KONTEN DIMUAT OTOMATIS SAAT SCROLL / BERALIH MENU
                      - Blog
                      - Stats
                      - Experience
                      - Contact
                      ======================================================== */}
                  <AnimatePresence>
                    {isSecondHalfLoaded && (
                      <motion.div
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        className="w-full"
                      >
                        <SectionDivider />
                        <Stats />
                        <SectionDivider />
                        <Experience />
                        <SectionDivider />
                        <Contact />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}

            {view === 'about' && (
              <motion.div key="about" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}>
                <div className="min-h-screen"><About /></div>
              </motion.div>
            )}

            {view === 'portfolio' && (
              <motion.div key="portfolio" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}>
                <div className="min-h-screen"><Portfolio isSecondHalfLoaded={true} /></div>
              </motion.div>
            )}

            {view === 'secret-lock' && (
              <motion.div key="secret-lock" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}>
                <Suspense
                  fallback={
                    <div className="fixed inset-0 z-[200000] bg-black flex items-center justify-center">
                      <div className="w-7 h-7 rounded-full border-2 border-zinc-700 border-t-white animate-spin" />
                    </div>
                  }
                >
                  <SecretLockVault
                    onExit={() => {
                      if (typeof window !== 'undefined') {
                        (window as any).__SECRET_LOCK_VIEW__ = false;
                        window.history.replaceState({ view: 'home' }, '', '/');
                      }
                      setView('home');
                      window.scrollTo(0, 0);
                    }}
                  />
                </Suspense>
              </motion.div>
            )}

            {view === 'video' && (
              <motion.div key="video" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}>
                <Suspense
                  fallback={
                    <div className="fixed inset-0 z-[200000] bg-black flex items-center justify-center">
                      <div className="w-7 h-7 rounded-full border-2 border-zinc-700 border-t-white animate-spin" />
                    </div>
                  }
                >
                  <SecretLockVault publicMode onExit={() => handleSetView('home')} />
                </Suspense>
              </motion.div>
            )}

            {view === 'store' && (
              <motion.div key="store" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}>
                <div className="min-h-screen"><Store isOrderView={true} /></div>
              </motion.div>
            )}

            {view === 'contact' && (
              <motion.div key="contact" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}>
                <div className="min-h-screen"><Contact /></div>
              </motion.div>
            )}

            {(view === 'insight' || view === 'blog') && (
              <motion.div
                key="insight"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <div className="min-h-screen">
                  <SectionInsight isSecondHalfLoaded={true} isDedicatedPage={true} />
                </div>
              </motion.div>
            )}

            {view === 'stats' && (
              <motion.div
                key="stats"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <div className="min-h-screen"><Stats isFullView={true} /></div>
              </motion.div>
            )}

            {view === 'experience' && (
              <motion.div
                key="experience"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <div className="min-h-screen"><Experience /></div>
              </motion.div>
            )}

            {view === 'cv' && (
              <motion.div
                key="cv"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <CvDetail />
              </motion.div>
            )}

            {view === 'pantone' && (
              <motion.div
                key="pantone"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <div className="min-h-screen"><PantonePage /></div>
              </motion.div>
            )}

            {view === 'pinterest' && (
              <motion.div
                key="pinterest"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <div className="min-h-screen"><PinterestPage /></div>
              </motion.div>
            )}

            {view === 'cosmos' && (
              <motion.div
                key="cosmos"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <div className="min-h-screen"><CosmosPage /></div>
              </motion.div>
            )}

            {view === 'fonts' && (
              <motion.div
                key="fonts"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <div className="min-h-screen"><GoogleFontsPage /></div>
              </motion.div>
            )}

            {view === 'creative-hub' && (
              <motion.div
                key="creative-hub"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <CreativeHubPage onBackHome={() => handleSetView('home')} />
              </motion.div>
            )}

            {view === 'privacy-policy' && (
              <motion.div
                key="privacy-policy"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <PrivacyPolicyPage />
              </motion.div>
            )}

            {view === 'setup-otp' && (
              <motion.div
                key="setup-otp"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <SetupOtpPage onBackHome={() => handleSetView('home')} />
              </motion.div>
            )}

            {view === 'setup-password-hash' && (
              <motion.div
                key="setup-password-hash"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <SetupPasswordHashPage onBackHome={() => handleSetView('home')} />
              </motion.div>
            )}

            {view === 'admin' && (
              <motion.div
                key="admin"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: [0.25, 1, 0.5, 1] }}
              >
                <AdminDashboard />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
        
        {!isLockedInAdmin && view !== 'video' && view !== 'secret-lock' && view !== 'setup-password-hash' && <Footer />}
        <OfflineIndicator />
      </div>
      </LanguageProvider>
    </ThemeProvider>
  );
}
