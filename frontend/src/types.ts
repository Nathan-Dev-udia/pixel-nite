export interface Achievement {
  apiName?: string;
  name: string;
  description?: string;
  iconUrl: string;
  hidden?: boolean;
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

export type LightbarMode = 'static' | 'battery' | 'off';

export interface ControllerSettings {
  lightbarMode: LightbarMode;
  lightbarColor: string;
  leftStickDeadzone: number;
  rightStickDeadzone: number;
  triggerDeadzone: number;
  invertLeftY: boolean;
  invertRightY: boolean;
  swapFaceButtons: boolean;
}

export interface AppSettings {
  introVideoPath: string;
  introVideoByTheme: Partial<Record<UITheme, string>>;
  introVideoFit: IntroVideoFit;
  playIntroOnFullscreen: boolean;
  theme: UITheme;
  scanFolders: string[];
  controller: ControllerSettings;
}

export interface ScanCandidate {
  title: string;
  executablePath: string;
  workingDir: string;
  folderName: string;
  relativePath: string;
  fileName: string;
  sizeBytes: number;
  likelyGame: boolean;
  recommended: boolean;
  filteredReason?: string;
  alreadyAdded: boolean;
}

export interface ScanResult {
  rootDir: string;
  candidates: ScanCandidate[];
  totalScanned: number;
  filteredCount: number;
  alreadyInLib: number;
}

export interface Capture {
  id: string;
  gameId: string;
  gameTitle: string;
  fileName: string;
  width: number;
  height: number;
  createdAt: string;
}
