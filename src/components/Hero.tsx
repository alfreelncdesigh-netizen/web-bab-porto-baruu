import { useState, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { SiteSettings } from '../types/site';
import { getStoredSettings, subscribeSettingsRealtime } from '../lib/contentStorage';
import HeroBannerCarousel from './HeroBannerCarousel';
import { resolveImageUrl, handleImageError } from '../lib/imageResolver';
import heroAlbiImg from '../assets/images/hero-albi.png';
import { useLanguage } from '../contexts/LanguageContext';
import { useBannerAccent } from '../lib/bannerAccent';

export default function Hero() {
  const [settings, setSettings] = useState<SiteSettings>(() => getStoredSettings());
  const [bannerLoaded, setBannerLoaded] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [desktopBannerHeight, setDesktopBannerHeight] = useState<number | null>(null);

  const sectionRef = useRef<HTMLElement | null>(null);
  const desktopCtaRef = useRef<HTMLDivElement | null>(null);
  const mobileBannerImgRef = useRef<HTMLImageElement | null>(null);
  const desktopBannerImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail) setSettings(e.detail);
    };
    window.addEventListener('app_settings_updated', handleUpdate);

    const currentLocal = getStoredSettings();
    if (currentLocal) setSettings(currentLocal);

    const unsubscribe = subscribeSettingsRealtime((nextSettings) => {
      setSettings(nextSettings);
    });

    return () => {
      unsubscribe();
      window.removeEventListener('app_settings_updated', handleUpdate);
    };
  }, []);

  const rawHeroBanner = (settings.heroBackgroundBanner || '').trim();
  const heroBannerUrl = rawHeroBanner ? resolveImageUrl(rawHeroBanner) : '';
  const hasHeroBanner = Boolean(heroBannerUrl) && !bannerFailed;
  const isBannerReady = hasHeroBanner && bannerLoaded;
  const bannerAccent = useBannerAccent(hasHeroBanner ? heroBannerUrl : '');

  const primaryCtaStyle: CSSProperties | undefined = bannerAccent
    ? ({
        '--banner-accent-bg': bannerAccent.primaryBg,
        '--banner-accent-hover-bg': bannerAccent.primaryHoverBg,
        '--banner-accent-fg': bannerAccent.primaryFg,
        '--banner-accent-shadow': bannerAccent.primaryShadow,
      } as CSSProperties)
    : undefined;

  const secondaryCtaStyle: CSSProperties | undefined = bannerAccent
    ? ({
        '--banner-sec-bg-light': bannerAccent.secondaryBgLight,
        '--banner-sec-hover-bg-light': bannerAccent.secondaryHoverBgLight,
        '--banner-sec-text-light': bannerAccent.secondaryTextLight,
        '--banner-sec-bg-dark': bannerAccent.secondaryBgDark,
        '--banner-sec-hover-bg-dark': bannerAccent.secondaryHoverBgDark,
        '--banner-sec-text-dark': bannerAccent.secondaryTextDark,
        '--banner-sec-border': bannerAccent.secondaryBorder,
      } as CSSProperties)
    : undefined;

  useEffect(() => {
    setBannerFailed(false);
    if (!heroBannerUrl) {
      setBannerLoaded(false);
      return;
    }
    const mobileImg = mobileBannerImgRef.current;
    const desktopImg = desktopBannerImgRef.current;
    if (
      (mobileImg && mobileImg.complete && mobileImg.naturalWidth > 0) ||
      (desktopImg && desktopImg.complete && desktopImg.naturalWidth > 0)
    ) {
      setBannerLoaded(true);
    } else {
      setBannerLoaded(false);
    }
  }, [heroBannerUrl]);

  // Ukur tinggi tepat sampai bawah tombol "Lihat Karya" & "Kontak" + padding bawah (28–40px) di desktop
  useLayoutEffect(() => {
    if (!hasHeroBanner) {
      setDesktopBannerHeight(null);
      return;
    }

    const measureDesktopBand = () => {
      if (typeof window === 'undefined' || window.innerWidth < 768) {
        setDesktopBannerHeight(null);
        return;
      }
      const sectionEl = sectionRef.current;
      const ctaEl = desktopCtaRef.current;
      if (!sectionEl || !ctaEl) return;
      const sectionRect = sectionEl.getBoundingClientRect();
      const ctaRect = ctaEl.getBoundingClientRect();
      if (ctaRect.height <= 0) return;
      const padBottom = window.innerWidth >= 1024 ? 40 : 32;
      const computedHeight = Math.round(ctaRect.bottom - sectionRect.top + padBottom);
      setDesktopBannerHeight((prev) => (prev === computedHeight ? prev : computedHeight));
    };

    measureDesktopBand();
    const rafId = requestAnimationFrame(measureDesktopBand);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureDesktopBand) : null;
    if (ro && sectionRef.current) ro.observe(sectionRef.current);
    if (ro && desktopCtaRef.current) ro.observe(desktopCtaRef.current);
    window.addEventListener('resize', measureDesktopBand);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', measureDesktopBand);
    };
  }, [hasHeroBanner, settings.heroTitle1, settings.heroTitle2]);

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  // Penanganan fallback gambar hero: mengutamakan aset lokal permanen hero-albi.png
  const handleHeroImgError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    const target = e.currentTarget;
    console.error('[Hero] Gagal memuat gambar hero:', target.currentSrc || target.src);
    if (target.src !== heroAlbiImg) {
      target.src = heroAlbiImg;
      return;
    }
    handleImageError(e);
  };

  const rawHero = settings.heroImage || '';
  const isOldCoverOrDummy = !rawHero || rawHero.includes('cover_web_') || rawHero.includes('editing_tools_3d');
  const currentHeroImg = isOldCoverOrDummy ? heroAlbiImg : resolveImageUrl(rawHero);

  // Helper to ensure clean, correct typography (correcting misspelled phrases)
  const sanitizeTypography = (text?: string, fallback: string = '') => {
    const raw = (text && text.trim().length > 0) ? text : fallback;
    return raw
      .replace(/portofolio desigh/gi, 'Portfolio Design')
      .replace(/portofolio design/gi, 'Portfolio Design')
      .replace(/portfolio desigh/gi, 'Portfolio Design')
      .replace(/my portofolio design/gi, 'PORTFOLIO DESIGN')
      .replace(/my portofolio desigh/gi, 'My Portfolio Design')
      .replace(/desigh/gi, 'Design');
  };

  const { t, language } = useLanguage();

  const isDefaultTitle1 = !settings.heroTitle1 || settings.heroTitle1 === 'WELCOME' || settings.heroTitle1 === 'SELAMAT DATANG';
  const title1Text = (!isDefaultTitle1 && language === 'id')
    ? settings.heroTitle1
    : t('hero.title1');

  const isDefaultTitle2 = !settings.heroTitle2 || settings.heroTitle2 === 'My Portfolio Design' || settings.heroTitle2 === 'KARYA & DESAIN SAYA';
  const title2Text = (!isDefaultTitle2 && language === 'id')
    ? sanitizeTypography(settings.heroTitle2, t('hero.title2'))
    : t('hero.title2');

  const renderBannerLayer = (
    variant: 'mobile' | 'desktop',
    imgRef: React.RefObject<HTMLImageElement | null>
  ) => (
    <div
      className={
        variant === 'desktop'
          ? 'hero-bg-banner hero-bg-banner--desktop hidden md:block'
          : 'hero-bg-banner'
      }
      style={
        variant === 'desktop' && desktopBannerHeight
          ? { height: `${desktopBannerHeight}px` }
          : undefined
      }
      aria-hidden="true"
    >
      <img
        ref={imgRef}
        src={heroBannerUrl}
        alt=""
        width={957}
        height={500}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        data-loaded={bannerLoaded ? 'true' : 'false'}
        className="hero-bg-banner-img"
        onLoad={() => setBannerLoaded(true)}
        onError={() => {
          setBannerLoaded(false);
          setBannerFailed(true);
        }}
      />
      {/* Overlay gelap tipis (28%) agar teks putih di atas banner tetap jelas */}
      <div
        data-loaded={bannerLoaded ? 'true' : 'false'}
        className="hero-bg-banner-scrim"
      />
      {/* Gradasi bawah: mulai memudar sekitar 50% dan menyatu penuh ke latar tema di 100% */}
      <div className="hero-bg-banner-fade" />
    </div>
  );

  return (
    <section
      ref={sectionRef}
      id="home"
      className="relative w-full overflow-x-clip overflow-y-hidden bg-transparent"
    >
      {/* ========================================================
          1. TAMPILAN MOBILE (< 768px): VERTICAL STACKING LAYOUT
          ======================================================== */}
      <div className="block md:hidden w-full bg-transparent pb-2 transition-colors">
        {/* Wadah .hero-top: membungkus area header, judul, dan tombol saja */}
        <div
          className={
            hasHeroBanner
              ? 'hero-top'
              : 'w-full'
          }
        >
          {hasHeroBanner && renderBannerLayer('mobile', mobileBannerImgRef)}

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className={`relative z-10 w-full px-6 sm:px-8 flex flex-col items-start text-left bg-transparent ${
              hasHeroBanner ? 'pt-24 sm:pt-28 pb-9 sm:pb-10' : 'pt-22 sm:pt-24'
            }`}
          >
            {/* Headline Mobile */}
            <h1
              className={`font-bold text-[38px] sm:text-[46px] tracking-[-0.03em] leading-[1.06] mt-1 mb-1 select-none w-full transition-colors duration-300 ${
                isBannerReady
                  ? 'text-white hero-banner-text-shadow'
                  : 'text-zinc-950 dark:text-white'
              }`}
            >
              <span
                className={`block font-extrabold transition-colors duration-300 ${
                  isBannerReady ? 'text-white' : 'text-zinc-950 dark:text-white'
                }`}
              >
                {title1Text}
              </span>
              <span
                className={`block font-bold mt-1 transition-colors duration-300 ${
                  isBannerReady ? 'text-zinc-100' : 'text-zinc-800 dark:text-zinc-200'
                }`}
              >
                {title2Text}
              </span>
            </h1>

            {/* Group Tombol CTA Mobile: Minimalis Sejajar */}
            <div className="flex flex-wrap items-center gap-2.5 mt-5 w-full select-none">
              <button
                type="button"
                onClick={() => scrollTo('portfolio')}
                style={primaryCtaStyle}
                className={`group/cta min-h-[44px] px-5 inline-flex items-center justify-center gap-2 rounded-xl text-xs font-semibold cursor-pointer active:scale-[0.98] transition-all shrink-0 shadow-sm ${
                  bannerAccent
                    ? 'hero-cta-primary--accent'
                    : 'bg-zinc-950 text-white hover:bg-black dark:bg-white dark:text-black dark:hover:bg-zinc-200'
                }`}
              >
                <span>{t('hero.view_works')}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover/cta:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={() => scrollTo('contact')}
                style={secondaryCtaStyle}
                className={`min-h-[44px] px-5 inline-flex items-center justify-center rounded-xl text-xs font-semibold cursor-pointer active:scale-[0.98] transition-all shrink-0 ${
                  bannerAccent
                    ? 'hero-cta-secondary--accent shadow-sm'
                    : isBannerReady
                    ? 'bg-white/92 hover:bg-white text-zinc-900 border border-zinc-200/80 backdrop-blur-md shadow-sm dark:bg-zinc-900/90 dark:hover:bg-zinc-800 dark:text-zinc-100 dark:border-white/20'
                    : 'bg-zinc-100/80 hover:bg-zinc-200/80 text-zinc-900 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-800'
                }`}
              >
                {t('hero.contact_btn')}
              </button>
            </div>
          </motion.div>
        </div>

        {/* Foto Desainer Mobile — DI LUAR .hero-top, latar 100% polos sesuai tema */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className={`w-full px-4 sm:px-6 flex items-center justify-center relative bg-transparent border-0 shadow-none outline-none ${
            hasHeroBanner ? 'mt-2' : 'mt-4'
          }`}
        >
          <div className="relative w-full max-w-[360px] sm:max-w-[400px] aspect-[4/5] flex items-center justify-center bg-transparent border-0 shadow-none outline-none">
            <img
              src={currentHeroImg}
              alt="Muhammad Albiansyah - Graphic Designer & UI/UX Specialist Portfolio"
              className="w-full h-full object-contain object-bottom select-none bg-transparent border-0 shadow-none outline-none"
              fetchPriority="high"
              loading="eager"
              decoding="async"
              onError={handleHeroImgError}
            />
          </div>
        </motion.div>
      </div>

      {/* ========================================================
          2. TAMPILAN DESKTOP (>= 768px)
          ======================================================== */}
      {/* Elemen banner desktop terpisah: tinggi berhenti tepat di sekitar bawah baris tombol */}
      {hasHeroBanner && renderBannerLayer('desktop', desktopBannerImgRef)}

      <div
        className={`hidden md:flex relative z-10 flex-col justify-center w-full max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-8 lg:px-12 xl:px-16 2xl:px-20 pb-6 md:pb-8 min-h-[calc(86vh-64px)] ${
          hasHeroBanner ? 'pt-28 lg:pt-32' : 'pt-24 lg:pt-28'
        }`}
      >
        <div
          className={`grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 xl:gap-16 w-full ${
            hasHeroBanner ? 'items-start' : 'items-center'
          }`}
        >
          {/* Kolom Kiri: Teks & Tombol CTA */}
          <motion.div
            className={`md:col-span-7 flex flex-col justify-center items-start text-left z-10 w-full min-w-0 pr-2 lg:pr-6 ${
              hasHeroBanner ? 'md:pt-4 lg:pt-6' : ''
            }`}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Judul Utama Desktop */}
            <h1
              className={`font-extrabold tracking-[-0.03em] select-none w-full transition-colors duration-300 ${
                isBannerReady
                  ? 'text-white hero-banner-text-shadow'
                  : 'text-zinc-950 dark:text-white'
              }`}
            >
              <span
                className={`block text-[clamp(56px,5.4vw,84px)] 2xl:text-[92px] leading-[1.03] font-extrabold tracking-[-0.035em] whitespace-nowrap transition-colors duration-300 ${
                  isBannerReady ? 'text-white' : 'text-zinc-950 dark:text-white'
                }`}
              >
                {title1Text}
              </span>
              <span
                className={`block text-[clamp(44px,4.2vw,68px)] 2xl:text-[74px] leading-[1.08] font-bold tracking-[-0.025em] mt-2.5 transition-colors duration-300 ${
                  isBannerReady ? 'text-zinc-100' : 'text-zinc-800 dark:text-zinc-200'
                }`}
              >
                {title2Text}
              </span>
            </h1>

            {/* Group Tombol CTA Desktop (diukur sebagai batas bawah banner) */}
            <div ref={desktopCtaRef} className="flex flex-row items-center gap-3 w-fit font-semibold mt-7">
              <button
                type="button"
                onClick={() => scrollTo('portfolio')}
                style={primaryCtaStyle}
                className={`group/cta min-h-[44px] h-[44px] px-6 md:px-7 inline-flex items-center justify-center gap-2 rounded-xl text-xs md:text-sm font-semibold active:scale-[0.98] duration-200 transition-all shrink-0 cursor-pointer shadow-sm ${
                  bannerAccent
                    ? 'hero-cta-primary--accent'
                    : 'bg-zinc-950 text-white hover:bg-black dark:bg-white dark:text-black dark:hover:bg-zinc-200'
                }`}
              >
                <span>{t('hero.view_works')}</span>
                <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover/cta:translate-x-1" />
              </button>

              <button
                type="button"
                onClick={() => scrollTo('contact')}
                style={secondaryCtaStyle}
                className={`min-h-[44px] h-[44px] px-6 md:px-7 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs md:text-sm font-semibold active:scale-[0.98] duration-200 transition-all shrink-0 cursor-pointer ${
                  bannerAccent
                    ? 'hero-cta-secondary--accent shadow-sm'
                    : isBannerReady
                    ? 'bg-white/92 text-zinc-900 hover:bg-white border border-zinc-200/80 backdrop-blur-md shadow-sm dark:bg-zinc-900/90 dark:text-white dark:border-white/20 dark:hover:bg-zinc-800'
                    : 'bg-zinc-100/80 text-zinc-900 hover:bg-zinc-200/80 border border-zinc-200/80 dark:bg-zinc-900 dark:text-white dark:border-zinc-800 dark:hover:bg-zinc-800'
                }`}
              >
                {t('hero.contact_btn')}
              </button>
            </div>
          </motion.div>

          {/* Kolom Kanan: Foto Profil (lapisan di atas, tidak terpotong & tidak tertimpa) */}
          <motion.div
            className="md:col-span-5 w-full flex items-center justify-center relative z-20 bg-transparent border-0 shadow-none outline-none"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="relative w-full max-w-[520px] lg:max-w-[600px] xl:max-w-[660px] aspect-[4/5] max-h-[640px] lg:max-h-[700px] xl:max-h-[760px] flex items-center justify-center bg-transparent border-0 shadow-none outline-none">
              <img
                src={currentHeroImg}
                alt="Muhammad Albiansyah - Graphic Designer & UI/UX Specialist Portfolio"
                className="w-full h-full object-contain object-bottom select-none bg-transparent border-0 shadow-none outline-none transition-transform duration-300 hover:scale-[1.01]"
                fetchPriority="high"
                loading="eager"
                decoding="async"
                onError={handleHeroImgError}
              />
            </div>
          </motion.div>
        </div>
      </div>

      {/* Banner Promosi Carousel */}
      <div className="w-full max-w-[1600px] 2xl:max-w-[1760px] mx-auto px-4 sm:px-6 md:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-2 md:pt-4 pb-4 md:pb-6 relative z-10">
        <HeroBannerCarousel banners={settings.heroBanners} />
      </div>
    </section>
  );
}


