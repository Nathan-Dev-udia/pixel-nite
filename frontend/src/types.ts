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

export type CompletionStatus =
  | ''
  | 'backlog'
  | 'playing'
  | 'completed'
  | 'beaten_100'
  | 'on_hold'
  | 'dropped';

export interface LaunchOption {
  id: string;
  name: string;
  executablePath?: string;
  args?: string;
  workingDir?: string;
}

export interface BatchUpdateInput {
  gameIds: string[];
  setCompletionStatus?: string;
  addTags?: string[];
  removeTags?: string[];
  setEmulateXInput?: boolean;
  setPlatform?: string;
  deleteGames?: boolean;
}

export interface EmulatorPreset {
  id: string;
  name: string;
  platform: string;
  argsTemplate: string;
  extensions: string[];
  exeHints: string[];
}

export interface EmulatorProfile {
  id: string;
  name: string;
  platform: string;
  executablePath: string;
  argsTemplate: string;
  romsFolder: string;
  extensions: string[];
  emulateXInput: boolean;
}

export interface RomCandidate {
  title: string;
  romPath: string;
  fileName: string;
  sizeBytes: number;
  alreadyAdded: boolean;
}

export interface PluginInfo {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  enabled: boolean;
  dir: string;
  hooks?: {
    onBeforeLaunch?: string;
    onAfterExit?: string;
  };
}

export interface GlobalScripts {
  preLaunchScript: string;
  postExitScript: string;
}

export interface ScriptLogEntry {
  timestamp: string;
  event: string;
  source: string;
  gameTitle: string;
  success: boolean;
  durationMs: number;
  output: string;
  error?: string;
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
  source?: string;
  synopsis?: string;
  developer?: string;
  releaseDate?: string;
  genres?: string[];
  coverUrl?: string;
  squareCoverUrl?: string;
  portraitCoverUrl?: string;
  heroUrl?: string;
  achievementsTotal?: number;
  achievementsUnlocked?: number;
  achievements?: Achievement[];
  completionStatus?: CompletionStatus | string;
  tags?: string[];
  platform?: string;
  emulatorId?: string;
  romPath?: string;
  launchOptions?: LaunchOption[];
  preLaunchScript?: string;
  postExitScript?: string;
  removed?: boolean;
  removedAt?: string;
}

export interface GameInput {
  title: string;
  executablePath: string;
  workingDir: string;
  args: string;
  coverDataUrl: string;
  heroDataUrl?: string;
  emulateXInput: boolean;
  completionStatus?: CompletionStatus | string;
  tags?: string[];
  platform?: string;
  emulatorId?: string;
  romPath?: string;
  launchOptions?: LaunchOption[];
  preLaunchScript?: string;
  postExitScript?: string;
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
export type UITheme = 'pixelnite' | 'ps5' | 'ps4' | 'xbox' | 'steamdeck' | 'switch';
export type InputMode = 'keyboard' | 'ds4' | 'xbox';

export interface NavEventPayload {
  action: string;
  source?: string;
}

export interface HomeEventPayload {
  kind: 'tap' | 'hold';
  source?: string;
  wasInGame?: boolean;
  hasReturnableGame?: boolean;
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

export interface SteamSettings {
  steamId: string;
  personaName: string;
  avatarUrl: string;
  apiKey: string;
  lastSyncAt: string;
}

export interface SteamProfile {
  steamId: string;
  personaName: string;
  avatarUrl: string;
  profileUrl: string;
  privacyState: string;
}

export interface SteamLocalAccount {
  steamId: string;
  accountName: string;
  personaName: string;
  mostRecent: boolean;
}

export type SteamSyncMode = 'installed' | 'all' | 'update-only';

export interface SteamSyncOptions {
  mode: SteamSyncMode;
  syncAchievements: boolean;
  apiKey: string;
}

export interface SteamSyncProgress {
  stage: string;
  current: number;
  total: number;
  message: string;
}

export interface SteamSyncSummary {
  added: number;
  updated: number;
  achievementsSynced: number;
  totalSteamGames: number;
  installedCount: number;
  message: string;
}

export type StoreID = 'epic' | 'gog' | 'xbox' | 'ubisoft' | 'ea';

export interface StoreInfo {
  id: StoreID;
  name: string;
  installed: boolean;
  detectedCount: number;
  description: string;
}

export interface StoreGame {
  store: StoreID | string;
  storeAppId: string;
  title: string;
  launchUri: string;
  executablePath: string;
  workingDir: string;
  installDir: string;
  alreadyAdded: boolean;
}

export interface StoreImportResult {
  store: string;
  added: number;
  updated: number;
  metadataFetched: number;
  message: string;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  downloadUrl: string;
  packageUrl?: string;
  releaseNotes: string;
  publishedAt: string;
}

export interface UpdateProgress {
  stage: 'downloading' | 'extracting' | 'applying' | 'restarting';
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
  message: string;
}

export interface StoreOffer {
  storeId: string;
  storeName: string;
  priceBrl: number;
  originalPriceBrl: number;
  discountPercent: number;
  isPromo: boolean;
  priceLabel: string;
  originalLabel: string;
  isEstimatedBrl: boolean;
  url: string;
  currency: 'BRL' | 'USD';
}

export interface GameDealGroup {
  id: string;
  title: string;
  coverUrl: string;
  portraitCoverUrl?: string;
  fallbackCoverUrl?: string;
  heroUrl?: string;
  steamAppId: number;
  bestPriceBrl: number;
  bestPriceLabel: string;
  bestStoreName: string;
  maxDiscountPercent: number;
  hasDiscount: boolean;
  offers: StoreOffer[];
}

export interface WishlistItem {
  id: string;
  title: string;
  coverUrl: string;
  heroUrl: string;
  steamAppId: number;
  addedAt: string;
  priceBrl: number;
  originalPriceBrl: number;
  discountPercent: number;
  isPromo: boolean;
  priceLabel: string;
  originalLabel: string;
  storeName: string;
  offerUrl: string;
  lastCheckedAt: string;
  acknowledgedDiscount: number;
  acknowledgedPriceBrl: number;
}

export interface WishlistInput {
  id: string;
  title: string;
  coverUrl: string;
  heroUrl: string;
  steamAppId: number;
  priceBrl: number;
  originalPriceBrl: number;
  discountPercent: number;
  isPromo: boolean;
  priceLabel: string;
  originalLabel: string;
  storeName: string;
  offerUrl: string;
}

export interface WishlistToggleResult {
  added: boolean;
  item: WishlistItem;
  items: WishlistItem[];
}

export interface PromoNotification {
  id: string;
  wishlistId: string;
  title: string;
  coverUrl: string;
  storeName: string;
  priceLabel: string;
  originalLabel: string;
  discountPercent: number;
  offerUrl: string;
  steamAppId: number;
  createdAt: string;
}

export interface PromoCheckResult {
  items: WishlistItem[];
  notifications: PromoNotification[];
  newNotifications: PromoNotification[];
}

export interface MediaScreenshot {
  id: number;
  thumbUrl: string;
  fullUrl: string;
}

export interface MediaTrailer {
  id: number;
  name: string;
  thumbUrl: string;
  hlsUrl: string;
  mp4Url: string;
  webmUrl: string;
}

export interface GameMediaInfo {
  steamAppId: number;
  title: string;
  shortDescription: string;
  releaseDate: string;
  developers: string[];
  publishers: string[];
  genres: string[];
  headerImage: string;
  heroImage: string;
  screenshots: MediaScreenshot[];
  trailers: MediaTrailer[];
}

export interface SteamReviewSummary {
  label: string;
  percentPositive: number;
  reviewCount: number;
  score: number;
  ptbrLabel: string;
  ptbrPercentPositive: number;
  ptbrReviewCount: number;
}

export interface SteamUserReview {
  author: string;
  recommended: boolean;
  hoursLabel: string;
  datePosted: string;
  helpfulText: string;
  content: string;
}

export interface GameReviewsInfo {
  steamAppId: number;
  summary: SteamReviewSummary;
  reviews: SteamUserReview[];
}

export interface TrophyUnlockedEvent {
  gameId: string;
  gameTitle: string;
  apiName: string;
  name: string;
  description?: string;
  iconUrl?: string;
  tier: 'platinum' | 'gold' | 'silver' | 'bronze' | string;
  unlockedCount: number;
  totalCount: number;
}

export interface AppSettings {
  introVideoPath: string;
  introVideoByTheme: Partial<Record<UITheme, string>>;
  introVideoFit: IntroVideoFit;
  introVideoVolume: number;
  playIntroOnFullscreen: boolean;
  startFullscreen: boolean;
  uiSoundsEnabled: boolean;
  trophyNotificationsEnabled: boolean;
  theme: UITheme;
  scanFolders: string[];
  controller: ControllerSettings;
  steam?: SteamSettings;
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

export interface MediaAppInfo {
  id: string;
  name: string;
  subtitle: string;
  category: 'streaming' | 'music' | 'custom' | string;
  accentColor: string;
  installed: boolean;
  installSource: 'msstore' | 'edge_app' | 'browser' | 'exe' | 'none' | string;
  installDetail: string;
  canLaunch: boolean;
  supportsGamepad: boolean;
  aumid: string;
  webUrl: string;
  storeUrl: string;
  windowTitleHint: string;
}

export interface MediaSessionState {
  active: boolean;
  appId: string;
  appName: string;
  launchMode: 'msstore' | 'edge_fullscreen' | 'browser' | string;
  controllerMode: boolean;
  windowAlive: boolean;
}

export interface MediaLaunchResult {
  appId: string;
  appName: string;
  launchMode: string;
  message: string;
}
