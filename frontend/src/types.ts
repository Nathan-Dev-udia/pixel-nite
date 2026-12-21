export interface Game {
  id: string;
  title: string;
  executablePath: string;
  workingDir: string;
  args: string;
  coverDataUrl: string;
  emulateXInput: boolean;
  playTimeSeconds: number;
  lastPlayedAt: string;
  createdAt: string;
}

export interface GameInput {
  title: string;
  executablePath: string;
  workingDir: string;
  args: string;
  coverDataUrl: string;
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
  error?: string;
}
