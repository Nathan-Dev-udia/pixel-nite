export interface Achievement {
  name: string;
  iconUrl: string;
  unlocked: boolean;
}

export interface SearchResult {
  appId: number;
  name: string;
  tinyImage: string;
}

export interface Game {
  id: string;
  title: string;
  executablePath: string;
  workingDir: string;
  args: string;
  coverDataUrl: string;
  heroDataUrl?: string;
  emulateXInput: boolean;
  playTimeSeconds: number;
  lastPlayedAt: string;
  createdAt: string;
  steamAppId?: number;
  synopsis?: string;
  developer?: string;
  releaseDate?: string;
  genres?: string[];
  coverUrl?: string;
  heroUrl?: string;
  achievementsTotal?: number;
  achievementsUnlocked?: number;
  achievements?: Achievement[];
}

export interface GameInput {
  title: string;
  executablePath: string;
  workingDir: string;
  args: string;
  coverDataUrl: string;
  heroDataUrl?: string;
  emulateXInput: boolean;
}

export interface BridgeStatus {
  vigemInstalled: boolean;
  hidHideInstalled: boolean;
  sidecarAvailable: boolean;
  sidecarPath: string;
  activeGameId: string;
  mode: 'idle' | 'emulating' | 'unavailable' | string;
  message: string;
}

export interface ControllerTelemetry {
  name: string;
  kind: 'ds4' | 'xinput' | string;
  batteryPercent: number;
  batteryLabel: string;
  isCharging: boolean;
  isWired: boolean;
}

export interface GameStateEvent {
  gameId: string;
  running: boolean;
  startedAtUnixMs?: number;
  error?: string;
}

export type IntroVideoFit = 'ambient' | 'cover' | 'contain';
export type UITheme = 'pixelnite' | 'ps5' | 'ps4' | 'xbox';
export type InputMode = 'keyboard' | 'ds4' | 'xbox';

export interface NavEventPayload {
  action: string;
  source?: string;
}

export interface AppSettings {
  introVideoPath: string;
  introVideoFit: IntroVideoFit;
  playIntroOnFullscreen: boolean;
  theme: UITheme;
}
