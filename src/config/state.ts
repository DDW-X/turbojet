import type { BorescopePortKey } from './constants';

export type ViewMode = 'cutaway' | 'shroud' | 'panels' | 'bare' | 'xray';
export type QualityTier = 'ULTRA' | 'HIGH' | 'PERF';
export type StudioTheme = 'obsidian' | 'imax' | 'pearl';
export type PlotTab = 'ts' | 'map' | 'envelope' | 'thrust' | 'fft';
export type AcousticRoomMode = 'open_stand' | 'studio_hall';

export interface EngineAppState {
  viewMode: ViewMode;
  stage: string;
  qualityTier: QualityTier;
  studioTheme: StudioTheme;
  plotTab: PlotTab;
  acousticRoom: AcousticRoomMode;
  explodeTarget: number;
  explodeCurrent: number;
  dofEnabled: boolean;
  dofFocusDist: number;
  dofAperture: number;
  flirEnabled: boolean;
  borescopeActive: boolean;
  borescopePort: BorescopePortKey;
  vectorsEnabled: boolean;
  inspectorEnabled: boolean;
  exportActive: boolean;
  exportCancelled: boolean;
}

export const appState: EngineAppState = {
  viewMode: 'cutaway',
  stage: 'all',
  qualityTier: 'ULTRA',
  studioTheme: 'obsidian',
  plotTab: 'ts',
  acousticRoom: 'open_stand',
  explodeTarget: 0.0,
  explodeCurrent: 0.0,
  dofEnabled: false,
  dofFocusDist: 5.8,
  dofAperture: 2.8,
  flirEnabled: false,
  borescopeActive: false,
  borescopePort: 'hpc',
  vectorsEnabled: false,
  inspectorEnabled: true,
  exportActive: false,
  exportCancelled: false,
};
