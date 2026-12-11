import type { PinterestApiStatus, PinterestPinItem } from '../../../api/_lib/pinterestService';
import type { PantoneColorEntry, PantoneCotyEntry } from '../../../api/_lib/pantoneService';
import type {
  CosmosColorFamily,
  CosmosPosterReference,
  CosmosVisualCharacter,
} from '../../../api/_lib/cosmosService';
import type { GoogleFontEntry } from '../../../api/_lib/googleFontsService';

export type HubPlatformId = 'pinterest' | 'cosmos' | 'pantone' | 'fonts';

export interface PinterestPanelState {
  query: string;
  pins: PinterestPinItem[];
  bookmark?: string;
  hasMore: boolean;
  officialUrl: string;
  apiStatus: PinterestApiStatus;
  oauthConfigured: boolean;
  appIdConfigured: boolean;
  oauthUrl?: string;
  statusMessage?: string;
  categories: Array<{ label: string; query: string; officialUrl: string }>;
  loadedOnce: boolean;
}

export interface PantonePanelState {
  query: string;
  family: string;
  system: string;
  matchHex: string;
  coty: PantoneCotyEntry[];
  swatches: PantoneColorEntry[];
  licensedApiActive: boolean;
  disclaimer?: string;
  loadedOnce: boolean;
}

export interface CosmosPanelState {
  query: string;
  hexFilter: string;
  colorFamily: CosmosColorFamily;
  character: CosmosVisualCharacter;
  items: CosmosPosterReference[];
  total: number;
  hasMore: boolean;
  officialUrl: string;
  apiStatus: 'official_api' | 'unconfirmed_api';
  statusMessage?: string;
  loadedOnce: boolean;
}

export interface GoogleFontsPanelState {
  query: string;
  category: string;
  sort: string;
  weightFilter: string;
  styleFilter: string;
  previewText: string;
  previewSize: number;
  previewWeight: number;
  previewItalic: boolean;
  compareFamilies: string[];
  fonts: GoogleFontEntry[];
  total: number;
  hasMore: boolean;
  catalogMode: 'developer_api' | 'live_metadata' | 'fallback_subset';
  officialUrl: string;
  loadedOnce: boolean;
}

export interface CreativeHubWorkspaceState {
  pinterest: PinterestPanelState;
  cosmos: CosmosPanelState;
  pantone: PantonePanelState;
  fonts: GoogleFontsPanelState;
}
