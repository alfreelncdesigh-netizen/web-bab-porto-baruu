import { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  LayoutGrid,
  Maximize2,
  Image as ImageIcon,
  Palette,
  Layers,
  Type,
} from 'lucide-react';
import PinterestPanel from './creative-hub/PinterestPanel';
import PantonePanel from './creative-hub/PantonePanel';
import CosmosPanel from './creative-hub/CosmosPanel';
import GoogleFontsPanel from './creative-hub/GoogleFontsPanel';
import type { CreativeHubWorkspaceState, HubPlatformId } from './creative-hub/hubTypes';

interface CreativeHubPageProps {
  onBackHome?: () => void;
}

type DesktopWorkspaceMode = 'four' | 'single';

const PLATFORMS: Array<{
  id: HubPlatformId;
  label: string;
  shortLabel: string;
}> = [
  { id: 'pinterest', label: 'Pinterest Inspiration', shortLabel: 'Pinterest' },
  { id: 'pantone', label: 'Pantone Color Explorer', shortLabel: 'Pantone' },
  { id: 'cosmos', label: 'Cosmos Design Finder', shortLabel: 'Cosmos' },
  { id: 'fonts', label: 'Google Fonts Explorer', shortLabel: 'Fonts' },
];

const INITIAL_WORKSPACE_STATE: CreativeHubWorkspaceState = {
  pinterest: {
    query: 'Poster Minimalist',
    pins: [],
    bookmark: undefined,
    hasMore: false,
    officialUrl: 'https://www.pinterest.com/search/pins/?q=Poster%20Minimalist',
    loadedOnce: false,
  },
  pantone: {
    query: '',
    family: 'All',
    system: 'All',
    matchHex: '',
    coty: [],
    swatches: [],
    loadedOnce: false,
  },
  cosmos: {
    query: '',
    hexFilter: '',
    colorFamily: 'All',
    character: 'All',
    items: [],
    officialUrl: 'https://www.cosmos.so/explore',
    loadedOnce: false,
  },
  fonts: {
    query: '',
    category: 'All',
    sort: 'popularity',
    previewText: 'Albianfreelnc Studio — Visual Clarity 2026',
    previewSize: 28,
    previewWeight: 500,
    compareFamilies: [],
    fonts: [],
    officialUrl: 'https://fonts.google.com/',
    loadedOnce: false,
  },
};

function PlatformIcon({
  id,
  className = 'w-3.5 h-3.5',
}: {
  id: HubPlatformId;
  className?: string;
}) {
  if (id === 'pinterest') return <ImageIcon className={className} />;
  if (id === 'pantone') return <Palette className={className} />;
  if (id === 'cosmos') return <Layers className={className} />;
  return <Type className={className} />;
}

function useIsDesktopLg(): boolean {
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(min-width: 1024px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopLg(e.matches);
    setIsDesktopLg(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktopLg;
}

export default function CreativeHubPage({ onBackHome }: CreativeHubPageProps) {
  const isDesktopLg = useIsDesktopLg();
  const [desktopMode, setDesktopMode] = useState<DesktopWorkspaceMode>('four');
  const [activePlatform, setActivePlatform] = useState<HubPlatformId>('pinterest');
  const [panelState, setPanelState] = useState<CreativeHubWorkspaceState>(INITIAL_WORKSPACE_STATE);

  const updatePinterestState = useCallback(
    (next: CreativeHubWorkspaceState['pinterest']) =>
      setPanelState((prev) => ({ ...prev, pinterest: next })),
    []
  );
  const updatePantoneState = useCallback(
    (next: CreativeHubWorkspaceState['pantone']) =>
      setPanelState((prev) => ({ ...prev, pantone: next })),
    []
  );
  const updateCosmosState = useCallback(
    (next: CreativeHubWorkspaceState['cosmos']) =>
      setPanelState((prev) => ({ ...prev, cosmos: next })),
    []
  );
  const updateFontsState = useCallback(
    (next: CreativeHubWorkspaceState['fonts']) =>
      setPanelState((prev) => ({ ...prev, fonts: next })),
    []
  );

  const handleOpenSingle = (id: HubPlatformId) => {
    setActivePlatform(id);
    setDesktopMode('single');
  };

  const renderPanel = (id: HubPlatformId, singleView: boolean) => {
    if (id === 'pinterest') {
      return (
        <PinterestPanel
          state={panelState.pinterest}
          onStateChange={updatePinterestState}
          isSingleView={singleView}
          onMaximizeToggle={() => handleOpenSingle('pinterest')}
        />
      );
    }
    if (id === 'pantone') {
      return (
        <PantonePanel
          state={panelState.pantone}
          onStateChange={updatePantoneState}
          isSingleView={singleView}
          onMaximizeToggle={() => handleOpenSingle('pantone')}
        />
      );
    }
    if (id === 'cosmos') {
      return (
        <CosmosPanel
          state={panelState.cosmos}
          onStateChange={updateCosmosState}
          isSingleView={singleView}
          onMaximizeToggle={() => handleOpenSingle('cosmos')}
        />
      );
    }
    return (
      <GoogleFontsPanel
        state={panelState.fonts}
        onStateChange={updateFontsState}
        isSingleView={singleView}
        onMaximizeToggle={() => handleOpenSingle('fonts')}
      />
    );
  };

  const showFourPanelGrid = isDesktopLg && desktopMode === 'four';

  return (
    <div className="w-full min-h-[calc(100dvh-70px)] sm:min-h-[calc(100dvh-78px)] md:min-h-[calc(100dvh-84px)] flex flex-col bg-white dark:bg-[#0A0A0C] overflow-x-hidden">
      {/* Minimal Edge-to-Edge Studio Header Bar */}
      <div className="w-full border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0A0A0C] px-4 sm:px-6 h-11 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackHome && (
            <>
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                aria-label="Kembali ke Beranda"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Beranda</span>
              </button>
              <span className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800 shrink-0" />
            </>
          )}
          <h1 className="text-xs sm:text-sm font-bold tracking-tight text-zinc-950 dark:text-white truncate">
            CREATIVE HUB
          </h1>
        </div>

        {/* Desktop (lg+): Inline Platform Tabs (when Single View) + Segmented Mode Switch */}
        {isDesktopLg ? (
          <div className="flex items-center gap-3 shrink-0">
            {desktopMode === 'single' && (
              <nav
                aria-label="Pilih platform Creative Hub"
                className="flex items-center gap-1"
              >
                {PLATFORMS.map((p) => {
                  const active = activePlatform === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setActivePlatform(p.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-white'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      <PlatformIcon
                        id={p.id}
                        className={`w-3.5 h-3.5 ${
                          active ? 'text-[#1E3A8A] dark:text-blue-400' : ''
                        }`}
                      />
                      <span>{p.shortLabel}</span>
                    </button>
                  );
                })}
              </nav>
            )}

            <div className="flex items-center gap-0.5 rounded-md p-0.5 bg-zinc-100/80 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => setDesktopMode('four')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  desktopMode === 'four'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Four-Panel View</span>
              </button>
              <button
                type="button"
                onClick={() => setDesktopMode('single')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  desktopMode === 'single'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Single View</span>
              </button>
            </div>
          </div>
        ) : (
          /* Tablet (sm to < lg): Inline Platform Switcher */
          <nav
            aria-label="Pilih platform Creative Hub"
            className="hidden sm:flex items-center gap-1 shrink-0"
          >
            {PLATFORMS.map((p) => {
              const active = activePlatform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePlatform(p.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1E3A8A] text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <PlatformIcon id={p.id} className="w-3.5 h-3.5" />
                  <span>{p.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Mobile (< sm): Clean 4-Tab Bar */}
      {!isDesktopLg && (
        <nav
          aria-label="Navigasi platform mobile"
          className="sm:hidden grid grid-cols-4 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-[#0E0E11] shrink-0"
        >
          {PLATFORMS.map((p) => {
            const active = activePlatform === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePlatform(p.id)}
                className={`flex items-center justify-center gap-1.5 h-10 px-1 text-[11px] font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1E3A8A] text-[#1E3A8A] dark:border-blue-400 dark:text-blue-400 bg-white dark:bg-[#0A0A0C]'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <PlatformIcon id={p.id} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{p.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Edge-to-Edge Workspace Area */}
      {showFourPanelGrid ? (
        <div className="w-full grid grid-cols-2 grid-rows-2 h-[calc(100dvh-128px)] min-h-[580px]">
          <div className="min-h-0 border-r border-b border-zinc-200/80 dark:border-zinc-800/80">
            {renderPanel('pinterest', false)}
          </div>
          <div className="min-h-0 border-b border-zinc-200/80 dark:border-zinc-800/80">
            {renderPanel('pantone', false)}
          </div>
          <div className="min-h-0 border-r border-zinc-200/80 dark:border-zinc-800/80">
            {renderPanel('cosmos', false)}
          </div>
          <div className="min-h-0">
            {renderPanel('fonts', false)}
          </div>
        </div>
      ) : (
        <div className="w-full h-[calc(100dvh-154px)] sm:h-[calc(100dvh-122px)] md:h-[calc(100dvh-128px)] min-h-[500px]">
          {renderPanel(activePlatform, true)}
        </div>
      )}
    </div>
  );
}
