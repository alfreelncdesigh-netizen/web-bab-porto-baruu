import { useLanguage } from '../contexts/LanguageContext';
import { ArrowUp } from 'lucide-react';
import BrandLogo from './BrandLogo';

const SHOW_CREATIVE_HUB_LINK = false;

export default function Footer() {
  const { t } = useLanguage();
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
    <footer className="bg-zinc-50 dark:bg-[#0c0c0d] py-8 md:py-12 border-t border-zinc-200/80 dark:border-zinc-800/80 relative z-10 overflow-hidden transition-colors">
      {/* Thin blue-purple-green gradient light at bottom edge, fading smoothly upward to top footer border */}
      <span className="footer-bottom-fade-glow" aria-hidden="true" />
      <span className="footer-bottom-horizon-glow" aria-hidden="true" />
      <span className="footer-bottom-edge-line" aria-hidden="true" />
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

            <div className="text-xs text-zinc-600 dark:text-zinc-400 font-normal leading-[1.75] max-w-sm space-y-1.5">
              <span className="block font-semibold text-zinc-800 dark:text-zinc-200">
                Undang-Undang Perlindungan Hak Cipta
              </span>
              <p className="text-zinc-500 dark:text-zinc-400 text-left leading-[1.75]">
                Seluruh konten, desain, dan materi pada situs ini dilindungi oleh UU No. 28 Tahun 2014 tentang Hak Cipta. Dilarang menjiplak, memperbanyak, atau mendistribusikan karya tanpa izin tertulis dari ALFREELNC.
              </p>
            </div>
          </div>

          {/* Column 2: Quick Links (3 cols on Desktop) */}
          <div className="col-span-1 md:col-span-3 flex flex-col gap-3">
            <h4 className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-950 dark:text-white">
              Pintasan Web
            </h4>
            <nav className="grid grid-cols-2 gap-x-4 gap-y-2 pt-0.5">
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'home' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                Beranda
              </button>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'portfolio' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                Karya
              </button>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'store' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                Order
              </button>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'experience' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                Pengalaman
              </button>
              <button 
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'insight' } }));
                }} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                Tanya Jawab
              </button>
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'cv' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                CV &amp; Detail
              </button>
              {SHOW_CREATIVE_HUB_LINK && (
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'creative-hub' } }))} 
                className="text-xs sm:text-[13px] text-[#1E3A8A] dark:text-blue-400 font-semibold hover:underline transition-colors text-left py-1 cursor-pointer"
              >
                Creative Hub
              </button>
              )}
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
              <button 
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'stats' } }))} 
                className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 font-medium hover:text-black dark:hover:text-white transition-colors text-left py-1 cursor-pointer"
              >
                Statistik
              </button>
            </nav>
          </div>

          {/* Column 3: Social Media & Contacts (4 cols on Desktop) */}
          <div className="col-span-1 md:col-span-4 flex flex-col gap-3">
            <h4 className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-950 dark:text-white">
              Kontak &amp; Media Sosial
            </h4>
            
            <div className="flex items-center gap-2.5 pt-0.5">
              <a 
                href="https://wa.me/6282394549268"
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 hover:-translate-y-0.5 shadow-2xs flex items-center justify-center transition-all active:scale-95"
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
                className="w-10 h-10 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 hover:-translate-y-0.5 shadow-2xs flex items-center justify-center transition-all active:scale-95"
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
                href="mailto:alfreelnc.desigh@gmail.com"
                className="w-10 h-10 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 hover:-translate-y-0.5 shadow-2xs flex items-center justify-center transition-all active:scale-95"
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

        {/* Bottom Section: Clean Hairline Divider & Neat Alignment */}
        <div className="pt-5 border-t border-zinc-200/80 dark:border-zinc-800/80 flex flex-col sm:flex-row justify-between items-center gap-3">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('changeView', { detail: { view: 'admin' } }))}
            className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-black dark:hover:text-white transition-colors font-mono font-medium tracking-wider uppercase text-center sm:text-left cursor-pointer focus:outline-none"
            title="Masuk ke Mode Admin"
            aria-label="Masuk ke Mode Admin"
          >
            © {currentYear} ALFREELNC. {t('common.rights')}
          </button>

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
              Privacy Policy
            </a>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('openCookieSettings'))}
              className="text-xs text-zinc-600 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 cursor-pointer"
            >
              Preferensi Cookie
            </button>
            <button
              type="button"
              onClick={(e) => scrollToSection(e, 'top')}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-600 hover:text-black dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer"
              title="Ke Paling Atas"
            >
              <span>Atas</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        
      </div>
    </footer>
  );
}
