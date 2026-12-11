import type { PinterestPinItem } from '../../../api/_lib/pinterestService';
import type { PantoneColorEntry, PantoneCotyEntry } from '../../../api/_lib/pantoneService';
import type {
  CosmosColorFamily,
  CosmosPosterReference,
  CosmosVisualCharacter,
} from '../../../api/_lib/cosmosService';
import type { GoogleFontEntry } from '../../../api/_lib/googleFontsService';

export type HubPlatformId = 'pinterest' | 'pantone' | 'cosmos' | 'fonts';

export interface PinterestPanelState {
  query: string;
  pins: PinterestPinItem[];
  bookmark?: string;
  hasMore: boolean;
  officialUrl: string;
  loadedOnce: boolean;
}

export interface PantonePanelState {
  query: string;
  family: string;
  system: string;
  matchHex: string;
  coty: PantoneCotyEntry[];
  swatches: PantoneColorEntry[];
  loadedOnce: boolean;
}

export interface CosmosPanelState {
  query: string;
  hexFilter: string;
  colorFamily: CosmosColorFamily;
  character: CosmosVisualCharacter;
  items: CosmosPosterReference[];
  officialUrl: string;
  loadedOnce: boolean;
}

export interface GoogleFontsPanelState {
  query: string;
  category: string;
  sort: string;
  previewText: string;
  previewSize: number;
  previewWeight: number;
  compareFamilies: string[];
  fonts: GoogleFontEntry[];
  officialUrl: string;
  loadedOnce: boolean;
}

export interface CreativeHubWorkspaceState {
  pinterest: PinterestPanelState;
  pantone: PantonePanelState;
  cosmos: CosmosPanelState;
  fonts: GoogleFontsPanelState;
}
