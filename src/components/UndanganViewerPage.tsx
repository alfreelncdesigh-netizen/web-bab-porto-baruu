import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, AlertCircle, Loader2, RefreshCw, Share2 } from 'lucide-react';
import ShareProjectModal from './ShareProjectModal';
import {
  Project,
  getInvitationUrl,
  getProjectHostname,
} from '../types/project';
import {
  getStoredProjects,
  subscribeProjectsRealtime,
  fetchProjectsFromBlob,
} from '../lib/contentStorage';

export interface UndanganViewerPageProps {
  invitationId: string;
  onBack: () => void;
  backLabel?: string;
}

type ViewerStatus = 'checking' | 'loading' | 'loaded' | 'blocked' | 'invalid';

export default function UndanganViewerPage({
  invitationId,
  onBack,
  backLabel = 'Karya',
}: UndanganViewerPageProps) {
  const [projects, setProjects] = useState<Project[]>(() => getStoredProjects());
  const [hydrating, setHydrating] = useState(() => getStoredProjects().length === 0);
  const [status, setStatus] = useState<ViewerStatus>('checking');
  const [blockReason, setBlockReason] = useState<string>('');
  const [iframeKey, setIframeKey] = useState(0);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const loadTimeoutRef = useRef<number | null>(null);
  const resolvedOnceRef = useRef(false);

  useEffect(() => {
    const unsub = subscribeProjectsRealtime((list) => {
      setProjects(list);
      setHydrating(false);
    });
    if (getStoredProjects().length === 0) {
      fetchProjectsFromBlob()
        .catch(() => {})
        .finally(() => setHydrating(false));
    }
    return unsub;
  }, []);

  const project = useMemo(
    () => projects.find((p) => String(p.id) === String(invitationId)) || null,
    [projects, invitationId]
  );

  const safeUrl = useMemo(() => getInvitationUrl(project), [project]);
  const hostname = useMemo(() => getProjectHostname(safeUrl), [safeUrl]);

  useEffect(() => {
    if (loadTimeoutRef.current) {
      window.clearTimeout(loadTimeoutRef.current);
      loadTimeoutRef.current = null;
    }
    resolvedOnceRef.current = false;

    if (!project) {
      if (!hydrating) {
        setStatus('invalid');
        setBlockReason('Data undangan digital tidak ditemukan atau telah dihapus.');
      }
      return;
    }

    if (!safeUrl) {
      setStatus('invalid');
      setBlockReason('Tautan undangan tidak valid atau bukan HTTPS yang aman.');
      return;
    }

    let cancelled = false;
    setStatus('checking');
    setBlockReason('');

    const runCheck = async () => {
      try {
        const res = await fetch(`/api/check-embed?url=${encodeURIComponent(safeUrl)}`, {
          method: 'GET',
          cache: 'no-store',
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;

        if (!res.ok) {
          setStatus('invalid');
          setBlockReason(data?.error || 'Tautan undangan tidak valid untuk ditampilkan.');
          return;
        }

        if (data && data.embeddable === false) {
          setStatus('blocked');
          setBlockReason(
            data.reason || 'Situs undangan membatasi penampilan di dalam website.'
          );
          return;
        }
      } catch {
        // Proceed to try iframe directly with 6-second timeout guard
      }

      if (cancelled) return;
      setStatus('loading');
      loadTimeoutRef.current = window.setTimeout(() => {
        if (!cancelled && !resolvedOnceRef.current) {
          setStatus('blocked');
          setBlockReason(
            'Waktu muat habis atau situs memblokir tampilan di dalam website.'
          );
        }
      }, 6000);
    };

    void runCheck();

    return () => {
      cancelled = true;
      if (loadTimeoutRef.current) {
        window.clearTimeout(loadTimeoutRef.current);
        loadTimeoutRef.current = null;
      }
    };
  }, [project?.id, safeUrl, hydrating, iframeKey]);

  const handleIframeLoad = () => {
    resolvedOnceRef.current = true;
    if (loadTimeoutRef.current) {
      window.clearTimeout(loadTimeoutRef.current);
      loadTimeoutRef.current = null;
    }
    setStatus('loaded');
  };

  const handleIframeError = () => {
    resolvedOnceRef.current = true;
    if (loadTimeoutRef.current) {
      window.clearTimeout(loadTimeoutRef.current);
      loadTimeoutRef.current = null;
    }
    setStatus('blocked');
    setBlockReason('Situs undangan gagal dimuat di dalam website.');
  };

  const handleRetry = () => {
    setIframeKey((k) => k + 1);
  };

  return (
    <div className="flex flex-col w-full h-[calc(100dvh-70px)] sm:h-[calc(100dvh-78px)] md:h-[calc(100dvh-84px)] bg-[var(--bg-main)] dark:bg-[#0A0A0A] overflow-hidden">
      {/* Slim minimalist control bar above iframe */}
      <div className="shrink-0 min-h-[48px] px-4 sm:px-6 border-b border-zinc-200/70 dark:border-zinc-800/70 bg-[var(--bg-main)] dark:bg-[#0A0A0A] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 min-h-[44px] pr-2 text-xs sm:text-[13px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors shrink-0 cursor-pointer active:-translate-x-0.5 bg-transparent border-0 p-0"
            aria-label={`Kembali ke ${backLabel}`}
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>{backLabel}</span>
          </button>

          <span className="h-4 w-px bg-zinc-200 dark:bg-zinc-800 shrink-0" aria-hidden="true" />

          <h1 className="text-xs sm:text-sm font-semibold tracking-tight text-zinc-950 dark:text-white truncate">
            {project?.title || 'Undangan Digital'}
          </h1>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {project && (
            <button
              type="button"
              onClick={() => setIsShareOpen(true)}
              aria-label={`Bagikan ${project.title}`}
              title="Bagikan"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-full text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Bagikan</span>
            </button>
          )}
          {safeUrl && status !== 'invalid' && (
            <>
              {hostname && (
                <span className="hidden md:inline text-[11px] text-zinc-500 dark:text-zinc-400 mr-1 truncate max-w-[160px]">
                  {hostname}
                </span>
              )}
              <button
                type="button"
                onClick={handleRetry}
                aria-label="Muat ulang undangan"
                title="Muat ulang undangan"
                className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Viewer Area */}
      <div className="relative flex-1 w-full min-h-0 bg-zinc-100 dark:bg-[#09090B]">
        {hydrating ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-zinc-500 dark:text-zinc-400 px-6 text-center">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-xs sm:text-sm font-medium">Memuat data undangan...</p>
          </div>
        ) : status === 'invalid' ? (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 p-6 text-center">
              <div className="w-11 h-11 mx-auto mb-3.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                Undangan tidak dapat dibuka
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                {blockReason || 'Tautan undangan tidak valid.'}
              </p>
              <button
                type="button"
                onClick={onBack}
                className="mt-5 min-h-[44px] px-5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali ke {backLabel}</span>
              </button>
            </div>
          </div>
        ) : status === 'blocked' ? (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 p-6 sm:p-7 text-center">
              <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center">
                <ExternalLink className="w-5 h-5" />
              </div>
              <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
                Undangan ini tidak bisa ditampilkan di dalam website
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-2 leading-relaxed">
                {blockReason ||
                  'Penyedia undangan menerapkan kebijakan keamanan yang mencegah halaman dimuat di dalam bingkai.'}
              </p>
              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                {safeUrl && (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                  >
                    <span>Buka di tab baru</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={onBack}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke {backLabel}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {(status === 'checking' || status === 'loading') && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-zinc-100/95 dark:bg-[#09090B]/95 backdrop-blur-xs text-zinc-600 dark:text-zinc-300 pointer-events-none">
                <div className="w-10 h-10 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shadow-xs">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
                <p className="text-xs sm:text-sm font-medium">
                  {status === 'checking'
                    ? 'Memeriksa tautan undangan...'
                    : 'Memuat undangan digital...'}
                </p>
              </div>
            )}

            {safeUrl && (status === 'loading' || status === 'loaded') && (
              <iframe
                key={`${safeUrl}-${iframeKey}`}
                src={safeUrl}
                title={project?.title || 'Undangan Digital'}
                loading="lazy"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                referrerPolicy="no-referrer-when-downgrade"
                allow="autoplay; fullscreen; clipboard-write"
                onLoad={handleIframeLoad}
                onError={handleIframeError}
                className="w-full h-full border-0 bg-white block"
              />
            )}
          </>
        )}
      </div>

      <ShareProjectModal
        project={project}
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
      />
    </div>
  );
}
