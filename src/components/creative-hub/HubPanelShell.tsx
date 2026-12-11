import type { ReactNode } from 'react';
import {
  RefreshCw,
  ExternalLink,
  Maximize2,
  AlertCircle,
  Loader2,
} from 'lucide-react';

export interface HubPanelShellProps {
  id: 'pinterest' | 'pantone' | 'cosmos' | 'fonts';
  title: string;
  icon: ReactNode;
  externalUrl: string;
  loading?: boolean;
  error?: string | null;
  isSingleView?: boolean;
  toolbar?: ReactNode;
  onRefresh: () => void;
  onMaximizeToggle: () => void;
  children: ReactNode;
}

export default function HubPanelShell({
  title,
  icon,
  externalUrl,
  loading = false,
  error = null,
  isSingleView = false,
  toolbar,
  onRefresh,
  onMaximizeToggle,
  children,
}: HubPanelShellProps) {
  return (
    <section className="flex flex-col w-full h-full min-h-0 bg-white dark:bg-[#0A0A0C] overflow-hidden">
      {isSingleView ? (
        /* Single View: Unified, borderless-feeling single-row app toolbar */
        <header className="w-full px-4 sm:px-6 py-2.5 bg-white dark:bg-[#0A0A0C] border-b border-zinc-200/70 dark:border-zinc-800/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="flex items-center gap-2 shrink-0 pr-1">
              <span className="text-[#1E3A8A] dark:text-blue-400">{icon}</span>
              <h2 className="text-xs sm:text-sm font-semibold tracking-tight text-zinc-950 dark:text-white">
                {title}
              </h2>
              {loading && (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin text-[#1E3A8A] dark:text-blue-400"
                  aria-label="Memuat konten"
                />
              )}
            </div>

            {toolbar && (
              <>
                <span className="hidden md:inline-block h-4 w-px bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                <div className="flex flex-wrap items-center gap-2 min-w-0">{toolbar}</div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 ml-auto">
            <button
              type="button"
              onClick={onRefresh}
              className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
              title={`Segarkan ${title}`}
              aria-label={`Segarkan ${title}`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 hover:text-[#1E3A8A] dark:hover:text-blue-400 transition-colors"
              title={`Buka ${title} di tab baru`}
            >
              <span className="hidden sm:inline">Source</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </header>
      ) : (
        /* Four-Panel Mode: Compact quadrant header + compact inline filter row */
        <>
          <header className="flex items-center justify-between gap-2 px-3.5 h-9 bg-zinc-50/60 dark:bg-[#0E0E11] border-b border-zinc-200/80 dark:border-zinc-800/80 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[#1E3A8A] dark:text-blue-400 shrink-0">{icon}</span>
              <h2 className="text-xs font-semibold tracking-tight text-zinc-950 dark:text-white truncate">
                {title}
              </h2>
              {loading && (
                <Loader2
                  className="w-3 h-3 animate-spin text-[#1E3A8A] dark:text-blue-400 shrink-0"
                  aria-label="Memuat konten"
                />
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onRefresh}
                className="p-1.5 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
                title={`Segarkan ${title}`}
                aria-label={`Segarkan ${title}`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>

              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-[#1E3A8A] dark:hover:text-blue-400 transition-colors"
                title={`Buka ${title} di tab baru`}
                aria-label={`Buka ${title} di tab baru`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <button
                type="button"
                onClick={onMaximizeToggle}
                className="hidden lg:inline-flex p-1.5 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-[#1E3A8A] dark:hover:text-blue-400 transition-colors cursor-pointer"
                title={`Maximize ${title}`}
                aria-label={`Maximize ${title}`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </header>

          {toolbar && (
            <div className="px-3.5 py-2 border-b border-zinc-200/60 dark:border-zinc-800/60 bg-white dark:bg-[#0A0A0C] shrink-0">
              {toolbar}
            </div>
          )}
        </>
      )}

      {/* Independent Scrollable Workspace Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4">
        {error ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center p-6">
            <AlertCircle className="w-6 h-6 text-zinc-400 dark:text-zinc-500 mb-2" />
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Konten panel tidak dapat dimuat langsung
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm">
              {error}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Coba Lagi</span>
              </button>
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
              >
                <span>Open External Website</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
