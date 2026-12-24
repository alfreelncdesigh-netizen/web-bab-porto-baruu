import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Check, Link2, Mail, MoreHorizontal } from 'lucide-react';
import { Project } from '../types/project';
import { resolveImageUrl } from '../lib/imageResolver';

interface ShareProjectModalProps {
  project: Project | null;
  isOpen: boolean;
  onClose: () => void;
  onLinkCopied?: (message?: string) => void;
}

interface ShareOption {
  id: 'whatsapp' | 'telegram' | 'facebook' | 'x' | 'line' | 'email' | 'copy' | 'native';
  name: string;
  bgClass: string;
  icon: React.ReactNode;
}

export function getCanonicalKaryaUrl(projectId: string | number): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://alfreelncdesign.vercel.app';
  return `${origin}/karya/${encodeURIComponent(String(projectId))}`;
}

export default function ShareProjectModal({
  project,
  isOpen,
  onClose,
  onLinkCopied,
}: ShareProjectModalProps) {
  const [copied, setCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setCanNativeShare(
      typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    );
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
      setToastMessage(null);
    }
  }, [isOpen, project?.id]);

  if (!project) return null;

  const shareUrl = getCanonicalKaryaUrl(project.id);
  const shareText = `Lihat karya "${project.title}" oleh Alfreelnc Design`;
  const thumbRaw = project.thumbnailUrl || project.image || '';
  const projectImageUrl = thumbRaw ? resolveImageUrl(thumbRaw) : '';

  const showLocalToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const copyToClipboard = async (customFeedback?: string) => {
    const feedback = customFeedback || 'Link karya berhasil disalin!';
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textArea = document.createElement('textarea');
      textArea.value = shareUrl;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(textArea);
    }
    setCopied(true);
    showLocalToast(feedback);
    onLinkCopied?.(feedback);
    setTimeout(() => setCopied(false), 2400);
  };

  const openExternal = (targetUrl: string) => {
    try {
      const opened = window.open(targetUrl, '_blank', 'noopener,noreferrer');
      if (!opened) {
        window.location.href = targetUrl;
      }
    } catch {
      window.location.href = targetUrl;
    }
  };

  const handleOptionClick = async (id: ShareOption['id']) => {
    switch (id) {
      case 'whatsapp':
        openExternal(
          `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`
        );
        return;
      case 'telegram':
        openExternal(
          `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`
        );
        return;
      case 'facebook':
        openExternal(
          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`
        );
        return;
      case 'x':
        openExternal(
          `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`
        );
        return;
      case 'line':
        openExternal(
          `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl)}`
        );
        return;
      case 'email':
        window.location.href = `mailto:?subject=${encodeURIComponent(
          shareText
        )}&body=${encodeURIComponent(`${shareText}:\n\n${shareUrl}`)}`;
        return;
      case 'copy':
        await copyToClipboard('Link karya disalin! Siap ditempel di Instagram atau aplikasi lain.');
        return;
      case 'native':
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          try {
            await navigator.share({
              title: `${project.title} – Alfreelnc Design`,
              text: shareText,
              url: shareUrl,
            });
            return;
          } catch (err: any) {
            if (err?.name === 'AbortError') return;
          }
        }
        await copyToClipboard(
          'Instagram belum mendukung link bagikan langsung. Link disalin ke clipboard.'
        );
        return;
    }
  };

  const options: ShareOption[] = [
    {
      id: 'whatsapp',
      name: 'WhatsApp',
      bgClass: 'bg-[#25D366] text-white',
      icon: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6" aria-hidden="true">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.26 8.26 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.23 8.23zm4.52-6.17c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.15.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.77-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.02 2.57c.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.2-.58.2-1.07.14-1.18-.06-.1-.23-.16-.48-.29z" />
        </svg>
      ),
    },
    {
      id: 'telegram',
      name: 'Telegram',
      bgClass: 'bg-[#229ED9] text-white',
      icon: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6" aria-hidden="true">
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
        </svg>
      ),
    },
    {
      id: 'facebook',
      name: 'Facebook',
      bgClass: 'bg-[#1877F2] text-white',
      icon: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6" aria-hidden="true">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      ),
    },
    {
      id: 'x',
      name: 'X (Twitter)',
      bgClass: 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950',
      icon: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
    },
    {
      id: 'line',
      name: 'LINE',
      bgClass: 'bg-[#06C755] text-white',
      icon: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6" aria-hidden="true">
          <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
        </svg>
      ),
    },
    {
      id: 'email',
      name: 'Email',
      bgClass: 'bg-zinc-700 text-white',
      icon: <Mail className="w-5 h-5" />,
    },
    {
      id: 'copy',
      name: copied ? 'Tersalin' : 'Salin Link',
      bgClass: copied
        ? 'bg-emerald-500 text-white'
        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-white',
      icon: copied ? <Check className="w-5 h-5 stroke-[2.5]" /> : <Link2 className="w-5 h-5" />,
    },
  ];

  if (canNativeShare) {
    options.push({
      id: 'native',
      name: 'Lainnya',
      bgClass: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white border border-zinc-300/70 dark:border-zinc-700',
      icon: <MoreHorizontal className="w-5 h-5" />,
    });
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[999999] flex items-end justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Bagikan karya"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer"
            onClick={onClose}
          />

          {/* Bottom Sheet */}
          <motion.div
            initial={{ y: '100%', opacity: 0.8 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.8 }}
            transition={{ type: 'spring', damping: 32, stiffness: 360 }}
            className="relative w-full max-w-md bg-white dark:bg-[#121214] rounded-t-3xl sm:rounded-3xl shadow-2xl border-t sm:border border-zinc-200 dark:border-zinc-800 px-5 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-zinc-900 dark:text-white z-10"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag Handle */}
            <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700 mx-auto mb-4" aria-hidden="true" />

            {/* Header */}
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800/80">
              <div className="flex items-center gap-3 min-w-0">
                {projectImageUrl ? (
                  <img
                    src={projectImageUrl}
                    alt={project.title}
                    className="w-11 h-11 rounded-xl object-cover shrink-0 border border-black/10 dark:border-white/10"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">Bagikan Karya</h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {project.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Platform Grid */}
            <div className="grid grid-cols-4 gap-y-4 gap-x-2 pt-5 pb-3">
              {options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleOptionClick(opt.id)}
                  className="flex flex-col items-center justify-start gap-2 py-1 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900 active:scale-95 transition-all cursor-pointer focus:outline-none"
                >
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform ${opt.bgClass}`}
                  >
                    {opt.icon}
                  </div>
                  <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 leading-tight text-center">
                    {opt.name}
                  </span>
                </button>
              ))}
            </div>

            {/* Instagram helper note */}
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 text-center mt-1 mb-3">
              {canNativeShare
                ? 'Untuk Instagram & aplikasi lain, pilih "Lainnya" atau salin link.'
                : 'Untuk Instagram, tekan "Salin Link" lalu tempel di Story atau DM.'}
            </p>

            {/* Canonical Link Readout */}
            <div className="flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Link karya"
                className="flex-1 min-w-0 bg-transparent text-xs text-zinc-700 dark:text-zinc-300 font-mono truncate outline-none select-all"
              />
              <button
                type="button"
                onClick={() => copyToClipboard()}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                  copied
                    ? 'bg-emerald-500 text-white'
                    : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950'
                }`}
              >
                {copied ? 'Tersalin' : 'Salin'}
              </button>
            </div>

            {/* Toast feedback */}
            <AnimatePresence>
              {toastMessage && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className="mt-3 px-3.5 py-2.5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium flex items-center justify-center gap-2"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600 shrink-0" />
                  <span className="truncate">{toastMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
