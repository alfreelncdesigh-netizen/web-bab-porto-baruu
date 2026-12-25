import { useLanguage } from '../contexts/LanguageContext';
import { ArrowUp } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { SHOW_CREATIVE_HUB_MENU } from './Header';
import { APP_VERSION_TAG } from '../lib/appVersion';

export default function Footer() {
  const { t, translateDynamic } = useLanguage();
  const currentYear = new Date().getFullYear();

  const scrollToSection = (e: React.MouseEvent, sectionId: string) => {
    e.preventDefault();
    if (sectionId === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <footer className="bg-zinc-50/70 dark:bg-[#0c0c0d] border-t border-zinc-200/70 dark:border-zinc-800/70 py-10 md:py-12 relative z-10 overflow-hidden transition-colors">
      {/* Decorative blue-purple-green gradient glow (restored) */}
      <div aria-hidden="true" className="footer-bottom-fade-glow" />
      <div aria-hidden="true" className="footer-bottom-horizon-glow" />
      <div className="w-full max-w-[1440px] mx-auto px-6 sm:px-8 md:px-10 lg:px-14 xl:px-18 relative z-10">
        
        {/* Top Section: Balanced 12-Column Grid on Desktop */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-8 mb-8 md:mb-10">
          
          {/* Column 1: Brand, Tagline & Copyright Law (5 cols on Desktop) */}
          <div className="col-span-1 md:col-span-5 flex flex-col gap-3.5">
            <button 
              type="button"
              onClick={(e) => scrollToSection(e, 'top')} 
              className="group relative flex items-center justify-start hover:opacity-85 active:scale-95 transition-all select-none w-fit focus:outline-none cursor-pointer" 
              aria-label="Kembali ke Atas"
            >
              <BrandLogo className="h-9 sm:h-10" />
            </button>

            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed max-w-xs">
              {translateDynamic('Seluruh karya dan materi dilindungi UU Hak Cipta (UU No. 28/2014).')}
            </p>
          </div>

          {/* Column 2: Quick Links (3 cols on Desktop) */}
          <div className="col-span-1 md:col-span-3 flex flex-col gap-3">
            <h4 className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-950 dark:text-white">
              {translateDynamic('Pintasan Web')}
            </h4>
            <nav className="grid grid-cols-2 gap-x-4 gap-y-2 pt-0.5">
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'home' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                {t('nav.home')}
              </button>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'portfolio' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                {t('nav.portfolio')}
              </button>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'store' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                {t('nav.store')}
              </button>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'experience' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                {t('nav.experience')}
              </button>
              <button 
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'insight' } }));
                }} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                {t('nav.insight')}
              </button>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'cv' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                {t('nav.cv')}
              </button>
              {SHOW_CREATIVE_HUB_MENU && (
                <>
                  <button 
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'creative-hub' } }))} 
                    className="text-xs sm:text-[13px] text-[#1E3A8A] dark:text-blue-400 font-semibold hover:underline transition-colors text-left py-1 cursor-pointer"
                  >
                    Creative Hub
                  </button>
                  <button 
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'pantone' } }))} 
                    className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
                  >
                    Pantone
                  </button>
                  <button 
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'pinterest' } }))} 
                    className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
                  >
                    Pinterest
                  </button>
                  <button 
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'cosmos' } }))} 
                    className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
                  >
                    Cosmos
                  </button>
                  <button 
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'fonts' } }))} 
                    className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
                  >
                    Google Fonts
                  </button>
                </>
              )}
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'stats' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                {t('nav.stats')}
              </button>
            </nav>
          </div>

          {/* Column 3: Social Media & Contacts (4 cols on Desktop) */}
          <div className="col-span-1 md:col-span-4 flex flex-col gap-3">
            <h4 className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-950 dark:text-white">
              {translateDynamic('Kontak & Media Sosial')}
            </h4>
            
            <div className="flex items-center gap-2.5 pt-0.5">
              <a 
                href="https://wa.me/6282394549268"
                target="_blank"
                rel="noopener noreferrer"
                className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 flex items-center justify-center transition-colors active:scale-95"
                title="WhatsApp (0823-9454-9268)"
                aria-label="WhatsApp"
              >
                <img
                  src="/assets/aistudio/image_4bb6ce73.png"
                  alt="WhatsApp"
                  className="w-6 h-6 object-contain rounded-md select-none"
                  loading="lazy"
                  decoding="async"
                />
              </a>

              <a 
                href="https://www.instagram.com/albianfreelnc_design?bqrl=aTBxOHRwZDNka3pv"
                target="_blank"
                rel="noopener noreferrer"
                className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 flex items-center justify-center transition-colors active:scale-95"
                title="Instagram"
                aria-label="Instagram"
              >
                <img
                  src="/assets/aistudio/instagram-32px_403fbab4.webp"
                  alt="Instagram"
                  className="w-6 h-6 object-contain rounded-md select-none"
                  loading="lazy"
                  decoding="async"
                />
              </a>

              <a 
                href="https://www.threads.com/@albii_vr"
                target="_blank"
                rel="noopener noreferrer"
                className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 flex items-center justify-center transition-colors active:scale-95 text-zinc-950 dark:text-white"
                title="Threads (@albii_vr)"
                aria-label="Threads"
              >
                <svg
                  viewBox="0 0 192 192"
                  aria-hidden="true"
                  className="w-5.5 h-5.5 select-none"
                >
                  <path
                    fill="currentColor"
                    d="M141.537 88.9883C140.71 88.5919 139.87 88.2104 139.019 87.8451C137.537 60.5382 122.616 44.905 97.5619 44.745C97.4484 44.7443 97.3355 44.7443 97.222 44.7443C82.2364 44.7443 69.7731 51.1409 62.102 62.7807L75.881 72.2328C81.6116 63.5383 90.6052 61.6848 97.2286 61.6848C97.3051 61.6848 97.3819 61.6848 97.4576 61.6855C105.707 61.7381 111.932 64.1366 115.961 68.814C118.893 72.2193 120.854 76.925 121.825 82.8638C114.511 81.6207 106.601 81.2385 98.145 81.7233C74.3247 83.0954 59.0111 96.9879 60.0396 116.292C60.5615 126.084 65.4397 134.508 73.775 140.011C80.8224 144.663 89.899 146.938 99.3323 146.423C111.79 145.74 121.563 140.987 128.381 132.296C133.559 125.696 136.834 117.143 138.28 106.366C144.217 109.949 148.617 114.664 151.047 120.332C155.179 129.967 155.42 145.8 142.501 158.708C131.182 170.016 117.576 174.908 97.0135 175.059C74.2042 174.89 56.9538 167.575 45.7381 153.317C35.2355 139.966 29.8077 120.682 29.6052 96C29.8077 71.3178 35.2355 52.0336 45.7381 38.6827C56.9538 24.4249 74.2039 17.11 97.0132 16.9405C119.988 17.1113 137.539 24.4614 149.184 38.788C154.894 45.8136 159.199 54.6488 162.037 64.9503L178.184 60.6422C174.744 47.9622 169.331 37.0357 161.965 27.974C147.036 9.60668 125.202 0.195148 97.0695 0H96.9569C68.8816 0.19447 47.2921 9.6418 32.7883 28.0793C19.8819 44.4864 13.2244 67.3157 13.0007 95.9325L13 96L13.0007 96.0675C13.2244 124.684 19.8819 147.514 32.7883 163.921C47.2921 182.358 68.8816 191.806 96.9569 192H97.0695C122.03 191.827 139.624 185.292 154.118 170.811C173.081 151.866 172.51 128.119 166.26 113.541C161.776 103.087 153.227 94.5962 141.537 88.9883ZM98.4405 129.507C88.0005 130.095 77.1544 125.409 76.6196 115.372C76.2232 107.93 81.9158 99.626 99.0812 98.6368C101.047 98.5234 102.976 98.468 104.871 98.468C111.106 98.468 116.939 99.0737 122.242 100.233C120.264 124.935 108.662 128.946 98.4405 129.507Z"
                  />
                </svg>
              </a>

              <a 
                href="mailto:alfreelnc.desigh@gmail.com"
                className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 flex items-center justify-center transition-colors active:scale-95"
                title="Email"
                aria-label="Email"
              >
                <img
                  src="/assets/aistudio/gmail-2026-32px_934236e5.webp"
                  alt="Email"
                  className="w-6 h-6 object-contain select-none"
                  loading="lazy"
                  decoding="async"
                />
              </a>
            </div>
          </div>
          
        </div>

        {/* Bottom Section: Clean Spacing & Neat Alignment */}
        <div className="pt-6 flex flex-col sm:flex-row justify-between items-center gap-3">
          <div className="flex items-center justify-center sm:justify-start gap-2.5">
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.removeItem('admin_auth_user');
                  sessionStorage.removeItem('admin_auth_token');
                } catch {}
                window.dispatchEvent(new CustomEvent('admin_auth_changed', { detail: { isAuth: false } }));
                window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'admin' } }));
              }}
              className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-black dark:hover:text-white transition-colors font-mono font-medium tracking-wider uppercase text-center sm:text-left cursor-pointer focus:outline-none"
              title="Masuk ke Mode Admin"
              aria-label="Masuk ke Mode Admin"
            >
              © {currentYear} ALFREELNC. {t('common.rights')}
            </button>
            <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 select-none">
              {APP_VERSION_TAG}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-5">
            <a
              href="/privacy-policy"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'privacy-policy' } }));
              }}
              className="text-xs text-zinc-600 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 cursor-pointer"
            >
              {translateDynamic('Privacy Policy')}
            </a>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('openCookieSettings'))}
              className="text-xs text-zinc-600 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 cursor-pointer"
            >
              {translateDynamic('Preferensi Cookie')}
            </button>
            <button
              type="button"
              onClick={(e) => scrollToSection(e, 'top')}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-600 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer"
              title={translateDynamic('Atas')}
            >
              <span>{translateDynamic('Atas')}</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        
      </div>
    </footer>
  );
}
