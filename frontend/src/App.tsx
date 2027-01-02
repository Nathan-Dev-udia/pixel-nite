import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import appIcon from './assets/images/app-icon.png';
import { playUiSound, UiSoundKind, unlockUiAudio } from './utils/uiSounds';
import { getGridColumnCount, scrollElementIntoView } from './utils/scrollFocus';
import {
  AddGame,
  ApplyMetadataByAppID,
  ApplyUpdate,
  AutoFetchMetadata,
  BatchUpdateGames,
  CancelSteamLogin,
  CaptureScreen,
  CheckForUpdates,
  CheckWishlistPromos,
  ClearNotifications,
  ClearScriptLogs,
  CloseActiveGame,
  CloseActiveMedia,
  CompareStoreGameOffers,
  ConnectSteamAccount,
  CopyCaptureToClipboard,
  DeleteCapture,
  DeleteEmulator,
  DeleteGame,
  DeletePlugin,
  DetectLocalSteamAccounts,
  DisconnectSteamAccount,
  DownloadUpdate,
  FetchAllMetadata,
  FocusActiveGame,
  FocusActiveMedia,
  GetActiveMediaSession,
  GetAppVersion,
  GetArchivedGames,
  GetBridgeStatus,
  GetCaptures,
  GetControllers,
  GetEmulatorPresets,
  GetEmulators,
  GetFeaturedStoreDeals,
  GetGames,
  GetGlobalScripts,
  GetMediaApps,
  GetPlugins,
  GetPromoNotifications,
  GetRunningGameIDs,
  GetRunningSessions,
  GetScriptLogs,
  GetSettings,
  GetStoreDealsByCategory,
  GetStoreGameMedia,
  GetStoreGameReviews,
  GetStoresOverview,
  GetWishlist,
  HasReturnableGame,
  ImportCapture,
  ImportEmulatorRoms,
  ImportScannedGames,
  ImportStoreGames,
  InstallPluginTemplate,
  InstallViGEmBus,
  IsFullscreen,
  LaunchGame,
  LaunchGameWithOption,
  LaunchMediaApp,
  OpenCapturesFolder,
  OpenMediaStorePage,
  OpenPluginsFolder,
  OpenStoreOffer,
  OpenUpdateURL,
  PickCoverImage,
  PickDirectory,
  PickExecutable,
  PickIntroVideo,
  PreviewControllerConfig,
  PreviewMetadataByAppID,
  QuitApp,
  RefreshBridgeStatus,
  RemoveFromWishlist,
  SaveEmulator,
  SaveGlobalScripts,
  ScanConfiguredFolders,
  ScanEmulatorRoms,
  ScanFolder,
  ScanStoreGames,
  SearchMetadata,
  SearchStoreDeals,
  SetPluginEnabled,
  ShutdownPC,
  StartSteamLogin,
  StopGame,
  SyncSteamLibrary,
  TestPluginHook,
  TestTrophyNotification,
  ToggleFullscreen,
  ToggleWishlist,
  UninstallGame,
  UpdateGame,
  UpdateSettings,
} from '../wailsjs/go/main/App';
import { EventsOff, EventsOn } from '../wailsjs/runtime/runtime';
import { library as libraryModels, settings as settingsModels } from '../wailsjs/go/models';
import { ButtonPrompt, PromptItem } from './components/ButtonPrompt';
import { ControllerModal, DEFAULT_CONTROLLER_SETTINGS } from './components/ControllerModal';
import { EmulatorsModal } from './components/EmulatorsModal';
import { GameModal } from './components/GameModal';
import { formatIntroFitLabel, HomeMenu } from './components/HomeMenu';
import { IntroPlayer } from './components/IntroPlayer';
import { LaunchOptionModal } from './components/LaunchOptionModal';
import { PluginsModal } from './components/PluginsModal';
import { Ps5LibraryParticles } from './components/Ps5LibraryParticles';
import { QuickMenu } from './components/QuickMenu';
import { ScanModal } from './components/ScanModal';
import { NintendoSwitchLayout } from './components/NintendoSwitchLayout';
import { SteamDeckLayout } from './components/SteamDeckLayout';
import { XboxLayout } from './components/XboxLayout';
import { SteamModal } from './components/SteamModal';
import { StoreSyncModal } from './components/StoreSyncModal';
import { PixelniteStoreEmblem } from './components/StoreBrandIcon';
import { StoreDealsView } from './components/StoreDealsView';
import { MediaHubView } from './components/MediaHubView';

const OndaPixelMediaView = lazy(() => import('./components/ondapixel/OndaPixelMediaView'));
import { UpdateModal } from './components/UpdateModal';
import { WishlistLibraryGrid } from './components/WishlistLibraryGrid';
import { SquareTileImage } from './components/SquareTileImage';
import { getHeroArtwork, getLandscapeCover, getLandscapeCoverFallbacks, getSquareCover } from './utils/gameArtwork';
import { CapturesView } from './components/CapturesView';
import { sortGamesForTrophies, TrophiesView } from './components/TrophiesView';
import { computeTrophyTiers, TrophyTierIcon } from './components/TrophyTierIcon';
import { GamepadDirection, useGamepad } from './hooks/useGamepad';
import { getThemeDefinition } from './themes/themes';
import ondaPixelLogo from './assets/images/onda-pixel-logo.png';
import {
  AppSettings,
  BridgeStatus,
  Capture,
  ControllerSettings,
  ControllerTelemetry,
  Game,
  GameDealGroup,
  GameInput,
  GameMediaInfo,
  GameReviewsInfo,
  GameStateEvent,
  HomeEventPayload,
  InputMode,
  IntroVideoFit,
  LightbarMode,
  MediaAppInfo,
  MediaLaunchResult,
  MediaSessionState,
  NavEventPayload,
  PromoCheckResult,
  PromoNotification,
  ScanResult,
  SearchResult,
  SteamLocalAccount,
  SteamProfile,
  SteamSettings,
  SteamSyncOptions,
  SteamSyncProgress,
  SteamSyncSummary,
  StoreGame,
  StoreID,
  StoreImportResult,
  StoreInfo,
  TrophyUnlockedEvent,
  UITheme,
  UpdateInfo,
  UpdateProgress,
  WishlistItem,
  WishlistToggleResult,
} from './types';
import './App.css';

const DEFAULT_STEAM_SETTINGS: SteamSettings = {
  steamId: '',
  personaName: '',
  avatarUrl: '',
  apiKey: '',
  lastSyncAt: '',
};

const DEFAULT_SETTINGS: AppSettings = {
  introVideoPath: '',
  introVideoByTheme: {},
  introVideoFit: 'ambient',
  introVideoVolume: 100,
  playIntroOnFullscreen: true,
  startFullscreen: false,
  uiSoundsEnabled: true,
  trophyNotificationsEnabled: true,
  theme: 'pixelnite',
  scanFolders: [],
  controller: DEFAULT_CONTROLLER_SETTINGS,
  steam: DEFAULT_STEAM_SETTINGS,
};

const FIT_ORDER: IntroVideoFit[] = ['ambient', 'cover', 'contain'];
const LIBRARY_TABS: Array<'all' | 'recent' | 'trophies' | 'wishlist'> = [
  'all',
  'recent',
  'trophies',
  'wishlist',
];
const DEFAULT_SIDEBAR_ORDER: Array<'all' | 'recent' | 'trophies' | 'captures' | 'wishlist'> = [
  'all',
  'recent',
  'trophies',
  'captures',
  'wishlist',
];

type GameStoreFilterKey = 'all' | 'steam' | 'epic' | 'gog' | 'xbox' | 'ubisoft' | 'ea' | 'manual';

const STORE_FILTER_LABELS: Record<Exclude<GameStoreFilterKey, 'all'>, string> = {
  steam: 'Steam',
  epic: 'Epic Games',
  gog: 'GOG',
  xbox: 'Xbox',
  ubisoft: 'Ubisoft',
  ea: 'EA',
  manual: 'Manual / Local',
};

function getGameStoreKey(g: Game): Exclude<GameStoreFilterKey, 'all'> {
  const src = (g.source || '').trim().toLowerCase();
  const exe = (g.executablePath || '').trim().toLowerCase();
  if (src === 'steam' || (g.steamAppId && g.steamAppId > 0) || exe.startsWith('steam://')) return 'steam';
  if (src === 'epic' || exe.includes('com.epicgames.launcher')) return 'epic';
  if (src === 'gog' || exe.startsWith('goggalaxy://')) return 'gog';
  if (src === 'xbox' || exe.startsWith('shell:appsfolder')) return 'xbox';
  if (src === 'ubisoft' || exe.startsWith('uplay://')) return 'ubisoft';
  if (src === 'ea' || exe.startsWith('origin2://')) return 'ea';
  return 'manual';
}
const PS5_VIEWS: Array<'home' | 'library' | 'trophies' | 'profile'> = [
  'home',
  'library',
  'trophies',
  'profile',
];
const PS4_VIEWS: Array<'home' | 'library' | 'trophies' | 'captures'> = [
  'home',
  'library',
  'trophies',
  'captures',
];

function formatLastPlayed(iso?: string, isRunning?: boolean): string {
  if (isRunning) return 'Jogando agora';
  if (!iso) return 'Nunca';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Nunca';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86400000);
  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getGameCardImage(game: Game): string {
  return getLandscapeCover(game);
}

function getGameCardFallbacks(game: Game, currentSrc: string): string[] {
  return getLandscapeCoverFallbacks(game, currentSrc);
}

function formatPlayTime(seconds: number): string {
  if (!seconds || seconds < 60) return 'Menos de 1 min';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h}h ${m}m`;
}

function formatDurationClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

function shortenControllerName(id: string): string {
  const cleaned = id.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  return cleaned.length > 34 ? `${cleaned.slice(0, 34)}…` : cleaned || 'Controle conectado';
}

function getGameCover(game: Game): string {
  return game.coverDataUrl || game.coverUrl || '';
}

function formatClockHHMM(date: Date): string {
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [games, setGames] = useState<Game[]>([]);
  const [archivedGames, setArchivedGames] = useState<Game[]>([]);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [launchingGame, setLaunchingGame] = useState<Game | null>(null);
  const [runningIds, setRunningIds] = useState<Set<string>>(new Set());
  const [startedAtMap, setStartedAtMap] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [clockText, setClockText] = useState<string>(() => formatClockHHMM(new Date()));
  const [bridge, setBridge] = useState<BridgeStatus | null>(null);
  const [telemetry, setTelemetry] = useState<ControllerTelemetry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isWindowFocused, setIsWindowFocused] = useState(true);
  const [introPlaying, setIntroPlaying] = useState(false);
  const introPlayingRef = useRef(false);
  introPlayingRef.current = introPlaying;
  const [introNonce, setIntroNonce] = useState(0);
  const [search, setSearch] = useState('');
  const [libraryTab, setLibraryTab] = useState<'all' | 'recent' | 'trophies' | 'wishlist'>('all');
  const [sidebarFilter, setSidebarFilter] = useState<
    'all' | 'recent' | 'running' | 'trophies' | 'captures' | 'wishlist'
  >('all');
  const [libraryStoreFilter, setLibraryStoreFilter] = useState<GameStoreFilterKey>('all');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'title' | 'playtime' | 'added'>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [cardSize, setCardSize] = useState<number>(250);
  const [ps5View, setPs5View] = useState<'home' | 'library' | 'trophies' | 'profile'>('home');
  const [ps5ProfileTab, setPs5ProfileTab] = useState<'overview' | 'games' | 'shared'>('overview');
  const [ps5ProfileMenuOpen, setPs5ProfileMenuOpen] = useState(false);
  const [ps5ProfileMenuIndex, setPs5ProfileMenuIndex] = useState(0);
  const [ps5TopFocus, setPs5TopFocus] = useState(false);
  const [ps5TopIndex, setPs5TopIndex] = useState(1);
  const [ps5HomeFocus, setPs5HomeFocus] = useState<'ribbon' | 'play' | 'more'>('ribbon');
  const [updateBannerFocus, setUpdateBannerFocus] = useState<'cta' | 'close' | null>(null);
  const [hasFallbackCtrl, setHasFallbackCtrl] = useState(false);
  const [ps5MoreMenuOpen, setPs5MoreMenuOpen] = useState(false);
  const [ps5MoreMenuIndex, setPs5MoreMenuIndex] = useState(0);
  const [ps5MoreConfirmDelete, setPs5MoreConfirmDelete] = useState(false);
  const [ps5MoreConfirmUninstall, setPs5MoreConfirmUninstall] = useState(false);
  const [ps5SearchOpen, setPs5SearchOpen] = useState(false);
  const [ps5LibraryTab, setPs5LibraryTab] = useState<'collection' | 'recent' | 'wishlist'>('collection');
  const [ps5LibrarySort, setPs5LibrarySort] = useState<'recent' | 'title' | 'playtime'>('recent');
  const [ps4View, setPs4View] = useState<'home' | 'library' | 'trophies' | 'captures'>('home');
  const [storeOpen, setStoreOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [ondaPixelOpen, setOndaPixelOpen] = useState(false);
  const [activeMedia, setActiveMedia] = useState<MediaSessionState | null>(null);
  const [ps4Area, setPs4Area] = useState<'content' | 'function'>('content');
  const [ps4FuncIndex, setPs4FuncIndex] = useState(5);
  const [ps4OptionsOpen, setPs4OptionsOpen] = useState(false);
  const [ps4OptionsIndex, setPs4OptionsIndex] = useState(0);
  const [ps4ConfirmDelete, setPs4ConfirmDelete] = useState(false);
  const [ps4ConfirmUninstall, setPs4ConfirmUninstall] = useState(false);
  const [optionsTargetGame, setOptionsTargetGame] = useState<Game | null>(null);
  const [ps4LibraryFilter, setPs4LibraryFilter] = useState<'all' | 'recent' | 'wishlist'>('all');
  const [ps4LibrarySort, setPs4LibrarySort] = useState<'title' | 'recent' | 'playtime'>('title');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [trophySelectedIndex, setTrophySelectedIndex] = useState(0);
  const [trophyDetailGameId, setTrophyDetailGameId] = useState<string | null>(null);
  const [trophyDetailCardIndex, setTrophyDetailCardIndex] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [steamModalOpen, setSteamModalOpen] = useState(false);
  const [steamSyncProgress, setSteamSyncProgress] = useState<SteamSyncProgress | null>(null);
  const [storeModalId, setStoreModalId] = useState<StoreID | null>(null);
  const [storesOverview, setStoresOverview] = useState<StoreInfo[]>([]);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [downloadedUpdatePath, setDownloadedUpdatePath] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [promoNotifications, setPromoNotifications] = useState<PromoNotification[]>([]);
  const [checkingWishlistPromos, setCheckingWishlistPromos] = useState(false);
  const [storeInitialDetail, setStoreInitialDetail] = useState<GameDealGroup | null>(null);
  const [wishlistToast, setWishlistToast] = useState<{
    title: string;
    message: string;
    coverUrl?: string;
    kind: 'added' | 'removed' | 'promo';
    onClick?: () => void;
  } | null>(null);
  const [trophyToast, setTrophyToast] = useState<TrophyUnlockedEvent | null>(null);
  const [controllerNotice, setControllerNotice] = useState<{
    name: string;
    sub: string;
    fading: boolean;
    charging?: boolean;
  } | null>(null);
  const prevControllersKeyRef = useRef<Set<string>>(new Set());
  const prevChargingKeysRef = useRef<Set<string>>(new Set());
  const [cursorAutoHidden, setCursorAutoHidden] = useState(true);
  const controllerNoticeFadeRef = useRef<number | null>(null);
  const controllerNoticeClearRef = useRef<number | null>(null);
  const trophyToastQueueRef = useRef<TrophyUnlockedEvent[]>([]);
  const trophyToastTimerRef = useRef<number | null>(null);
  const wishlistToastTimerRef = useRef<number | null>(null);
  const wishlistCountRef = useRef(0);
  const [dismissedUpdateBannerVersion, setDismissedUpdateBannerVersion] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem('pixelnite_dismissed_update_banner');
    } catch {
      return null;
    }
  });
  const [controllerModalOpen, setControllerModalOpen] = useState(false);
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [canReturnToGame, setCanReturnToGame] = useState(false);
  const [menuTransition, setMenuTransition] = useState<'to-menu' | 'to-game' | null>(null);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [emulatorsModalOpen, setEmulatorsModalOpen] = useState(false);
  const [pluginsModalOpen, setPluginsModalOpen] = useState(false);
  const [launchPickerGame, setLaunchPickerGame] = useState<Game | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [batchMode, setBatchMode] = useState(false);
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set());
  const [batchStatusDraft, setBatchStatusDraft] = useState<string>('');
  const [batchTagDraft, setBatchTagDraft] = useState<string>('');
  const [installingVigem, setInstallingVigem] = useState(false);
  const [fetchingMetaId, setFetchingMetaId] = useState<string>('');
  const [fetchingAll, setFetchingAll] = useState(false);
  const [inputMode, setInputMode] = useState<InputMode>('keyboard');
  const [toast, setToast] = useState<string>('');

  const lastHomeToggleRef = useRef(0);
  const togglingFullscreenRef = useRef(false);
  const startupIntroTriggeredRef = useRef(false);
  const storesLoadedRef = useRef(false);
  const navHandlerRef = useRef<(action: string) => void>(() => {});
  const homeHandlerRef = useRef<(payload: HomeEventPayload | string) => void>(() => {});
  const controllerModalNavRef = useRef<((action: string) => void) | null>(null);
  const homeMenuNavRef = useRef<((action: string) => void) | null>(null);
  const quickMenuNavRef = useRef<((action: string) => void) | null>(null);
  const updateModalNavRef = useRef<((action: string) => void) | null>(null);
  const storeDealsNavRef = useRef<((action: string) => void) | null>(null);
  const mediaHubNavRef = useRef<((action: string) => void) | null>(null);
  const ondaPixelNavRef = useRef<((action: string) => void) | null>(null);
  const ondaPlayerActiveRef = useRef(false);
  const gameModalNavRef = useRef<((action: string) => void) | null>(null);
  const steamDeckNavRef = useRef<((action: string) => void) | null>(null);
  const steamDeckSidebarRef = useRef<(() => void) | null>(null);
  const switchNavRef = useRef<((action: string) => void) | null>(null);
  const xboxNavRef = useRef<((action: string) => void) | null>(null);
  const ps5SearchInputRef = useRef<HTMLInputElement | null>(null);
  const runningCountRef = useRef(0);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const nxGridRef = useRef<HTMLDivElement | null>(null);
  const ps5LibGridRef = useRef<HTMLDivElement | null>(null);
  const ps4LibGridRef = useRef<HTMLDivElement | null>(null);
  const launchSplashTimerRef = useRef<number | null>(null);
  const launchBlurTimerRef = useRef<number | null>(null);
  const launchingGameIdRef = useRef<string | null>(null);
  const menuTransitionTimerRef = useRef<number | null>(null);
  const wasUnfocusedRef = useRef(false);
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null);
  const playSfxRef = useRef<(kind: UiSoundKind) => void>(() => {});
  const sidecarAvailable = Boolean(bridge?.sidecarAvailable);

  const triggerToMenuTransition = useCallback(() => {
    if (menuTransitionTimerRef.current !== null) {
      window.clearTimeout(menuTransitionTimerRef.current);
      menuTransitionTimerRef.current = null;
    }
    playSfxRef.current('home');
    setMenuTransition('to-menu');
    menuTransitionTimerRef.current = window.setTimeout(() => {
      setMenuTransition(null);
      menuTransitionTimerRef.current = null;
    }, 380);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 3500);
  }, []);

  const toggleHomeMenu = useCallback(() => {
    if (introPlaying) {
      setIntroPlaying(false);
      return;
    }
    const now = Date.now();
    if (now - lastHomeToggleRef.current < 350) return;
    lastHomeToggleRef.current = now;
    setPs5TopFocus(false);
    setPs5ProfileMenuOpen(false);
    setHomeMenuOpen((prev) => !prev);
  }, [introPlaying]);

  const startIntroVideo = useCallback(() => {
    setHomeMenuOpen(false);
    setIntroNonce((n) => n + 1);
    setIntroPlaying(true);
  }, []);

  const loadInitialData = useCallback(async () => {
    const [list, archivedList, running, sessions, bridgeStatus, ctrls, fs, loadedSettings, capList, ver, wl, pNotifs] =
      await Promise.all([
        GetGames(),
        GetArchivedGames().catch(() => []),
        GetRunningGameIDs(),
        GetRunningSessions(),
        GetBridgeStatus(),
        GetControllers(),
        IsFullscreen(),
        GetSettings(),
        GetCaptures(),
        GetAppVersion().catch(() => '1.0.0'),
        GetWishlist().catch(() => []),
        GetPromoNotifications().catch(() => []),
      ]);
    setGames((list as Game[]) || []);
    setArchivedGames((archivedList as Game[]) || []);
    setCaptures((capList as Capture[]) || []);
    setAppVersion(ver || '1.0.0');
    setWishlist((wl as WishlistItem[]) || []);
    setPromoNotifications((pNotifs as PromoNotification[]) || []);
    setRunningIds(new Set(running || []));
    setStartedAtMap((sessions as Record<string, number>) || {});
    setBridge(bridgeStatus as BridgeStatus);
    setTelemetry((ctrls as ControllerTelemetry[]) || []);
    const startedInFullscreen = Boolean(fs) || Boolean(loadedSettings?.startFullscreen);
    setIsFullscreen(startedInFullscreen);
    if (loadedSettings) {
      const resolvedTheme = (loadedSettings.theme as UITheme) || 'pixelnite';
      const byTheme = (loadedSettings.introVideoByTheme as Partial<Record<UITheme, string>>) || {};
      const playOnFs = loadedSettings.playIntroOnFullscreen ?? true;
      setSettings({
        introVideoPath: '',
        introVideoByTheme: byTheme,
        introVideoFit: (loadedSettings.introVideoFit as IntroVideoFit) || 'ambient',
        introVideoVolume:
          typeof loadedSettings.introVideoVolume === 'number'
            ? loadedSettings.introVideoVolume
            : 100,
        playIntroOnFullscreen: playOnFs,
        startFullscreen: Boolean(loadedSettings.startFullscreen),
        uiSoundsEnabled: loadedSettings.uiSoundsEnabled ?? true,
        trophyNotificationsEnabled: loadedSettings.trophyNotificationsEnabled ?? true,
        theme: resolvedTheme,
        scanFolders: Array.isArray(loadedSettings.scanFolders) ? loadedSettings.scanFolders : [],
        controller: {
          ...DEFAULT_CONTROLLER_SETTINGS,
          ...(loadedSettings.controller || {}),
          lightbarMode:
            (loadedSettings.controller?.lightbarMode as LightbarMode) ||
            DEFAULT_CONTROLLER_SETTINGS.lightbarMode,
        },
        steam: {
          ...DEFAULT_STEAM_SETTINGS,
          ...(loadedSettings.steam || {}),
        },
      });
      if (!startupIntroTriggeredRef.current && startedInFullscreen && byTheme[resolvedTheme] && playOnFs) {
        startupIntroTriggeredRef.current = true;
        startIntroVideo();
      }
    }
  }, [startIntroVideo]);

  useEffect(() => {
    if (homeMenuOpen && !storesLoadedRef.current) {
      storesLoadedRef.current = true;
      GetStoresOverview()
        .then((s) => setStoresOverview((s as StoreInfo[]) || []))
        .catch(() => {});
    }
  }, [homeMenuOpen]);

  useEffect(() => {
    loadInitialData();

    EventsOn('game:state', (evt: GameStateEvent) => {
      setRunningIds((prev) => {
        const next = new Set(prev);
        if (evt.running) next.add(evt.gameId);
        else next.delete(evt.gameId);
        return next;
      });
      setStartedAtMap((prev) => {
        const next = { ...prev };
        if (evt.running) {
          next[evt.gameId] = evt.startedAtUnixMs || Date.now();
        } else {
          delete next[evt.gameId];
        }
        return next;
      });
      if (!evt.running) {
        if (launchingGameIdRef.current === evt.gameId) {
          if (launchSplashTimerRef.current !== null) {
            window.clearTimeout(launchSplashTimerRef.current);
            launchSplashTimerRef.current = null;
          }
          if (launchBlurTimerRef.current !== null) {
            window.clearTimeout(launchBlurTimerRef.current);
            launchBlurTimerRef.current = null;
          }
          launchingGameIdRef.current = null;
          setLaunchingGame(null);
        }
        GetGames().then((list) => setGames((list as Game[]) || []));
        GetArchivedGames()
          .then((list) => setArchivedGames((list as Game[]) || []))
          .catch(() => {});
      }
      if (evt.error) {
        showToast(`Processo encerrado com erro: ${evt.error}`);
      }
    });

    EventsOn('bridge:status', (st: BridgeStatus) => {
      setBridge(st);
    });

    EventsOn('controller:telemetry', (list: ControllerTelemetry[]) => {
      setTelemetry(list || []);
    });

    EventsOn('controller:home', (payload: HomeEventPayload | string) => {
      homeHandlerRef.current(payload);
    });

    EventsOn('capture:created', (cap: Capture) => {
      if (!cap?.id) return;
      setCaptures((prev) => [cap, ...prev.filter((c) => c.id !== cap.id)]);
      showToast(`Captura salva: ${cap.gameTitle}`);
    });

    EventsOn('updater:progress', (p: UpdateProgress) => {
      if (p) setUpdateProgress(p);
    });

    EventsOn('library:updated', () => {
      GetGames().then((list) => setGames((list as Game[]) || []));
      GetArchivedGames()
        .then((list) => setArchivedGames((list as Game[]) || []))
        .catch(() => {});
    });

    const showNextTrophy = () => {
      if (trophyToastTimerRef.current !== null) return;
      const next = trophyToastQueueRef.current.shift();
      if (!next) {
        setTrophyToast(null);
        return;
      }
      playSfxRef.current('trophy');
      setTrophyToast(next);
      trophyToastTimerRef.current = window.setTimeout(() => {
        trophyToastTimerRef.current = null;
        showNextTrophy();
      }, 4800);
    };

    EventsOn('trophy:unlocked', (evt: TrophyUnlockedEvent) => {
      if (!evt?.name) return;
      trophyToastQueueRef.current.push(evt);
      showNextTrophy();
    });

    EventsOn('media:state', (st: MediaSessionState) => {
      setActiveMedia(st || null);
      if (st?.active) {
        setCanReturnToGame(true);
      }
    });

    GetActiveMediaSession()
      .then((st) => setActiveMedia((st as MediaSessionState) || null))
      .catch(() => {});

    EventsOn('controller:nav', (payload: NavEventPayload | string) => {
      const actionRaw = typeof payload === 'string' ? payload : payload.action;
      if (typeof payload === 'string') {
        setInputMode('xbox');
      } else {
        setInputMode(payload.source === 'ds4' ? 'ds4' : 'xbox');
      }
      const norm = (actionRaw || '').replace('-', '_');
      if (introPlayingRef.current) {
        if (norm === 'confirm' || norm === 'back' || norm === 'home') {
          navHandlerRef.current(actionRaw);
        }
        return;
      }
      if (!ondaPlayerActiveRef.current) {
        if (norm === 'up' || norm === 'down' || norm === 'left' || norm === 'right') {
          playSfxRef.current('nav');
        } else if (norm === 'confirm') {
          playSfxRef.current('confirm');
        } else if (norm === 'back') {
          playSfxRef.current('back');
        } else if (norm === 'prev_tab' || norm === 'next_tab' || norm === 'options') {
          playSfxRef.current('tab');
        }
      }
      // Do not play navigation SFX for continuous right-stick scroll_up / scroll_down events.
      navHandlerRef.current(actionRaw);
    });

    EventsOn('steam:auth', (profile: SteamProfile) => {
      if (!profile?.steamId) return;
      setSettings((prev) => ({
        ...prev,
        steam: {
          ...DEFAULT_STEAM_SETTINGS,
          ...(prev.steam || {}),
          steamId: profile.steamId,
          personaName: profile.personaName || profile.steamId,
          avatarUrl: profile.avatarUrl || '',
        },
      }));
      showToast(`Steam conectada: ${profile.personaName || profile.steamId}`);
    });

    EventsOn('steam:sync-progress', (p: SteamSyncProgress) => {
      setSteamSyncProgress(p || null);
    });

    return () => {
      EventsOff('game:state');
      EventsOff('bridge:status');
      EventsOff('controller:telemetry');
      EventsOff('controller:home');
      EventsOff('capture:created');
      EventsOff('controller:nav');
      EventsOff('steam:auth');
      EventsOff('steam:sync-progress');
      EventsOff('updater:progress');
      EventsOff('library:updated');
      EventsOff('trophy:unlocked');
      EventsOff('media:state');
      if (trophyToastTimerRef.current !== null) {
        window.clearTimeout(trophyToastTimerRef.current);
        trophyToastTimerRef.current = null;
      }
      if (launchSplashTimerRef.current !== null) {
        window.clearTimeout(launchSplashTimerRef.current);
      }
      if (launchBlurTimerRef.current !== null) {
        window.clearTimeout(launchBlurTimerRef.current);
      }
      if (menuTransitionTimerRef.current !== null) {
        window.clearTimeout(menuTransitionTimerRef.current);
      }
    };
  }, [loadInitialData, showToast, toggleHomeMenu]);

  // Track window focus to enter low-power Game Mode when a game is running in the foreground,
  // dismiss the launch splash once the game actually takes focus, and play a smooth transition
  // when returning to Pixelnite from a minimized/background game.
  useEffect(() => {
    const onFocus = () => {
      setIsWindowFocused(true);
      if (launchBlurTimerRef.current !== null) {
        window.clearTimeout(launchBlurTimerRef.current);
        launchBlurTimerRef.current = null;
      }
      const cameFromUnfocused = wasUnfocusedRef.current;
      wasUnfocusedRef.current = false;
      HasReturnableGame()
        .then((hasRet) => {
          const canReturn = Boolean(hasRet);
          setCanReturnToGame(canReturn);
          if (cameFromUnfocused && (runningCountRef.current > 0 || canReturn)) {
            triggerToMenuTransition();
          }
        })
        .catch(() => {
          if (cameFromUnfocused && runningCountRef.current > 0) {
            triggerToMenuTransition();
          }
        });
    };
    const onBlur = () => {
      wasUnfocusedRef.current = true;
      setIsWindowFocused(false);
      // Game window just took focus — dismiss boot splash cleanly right after it covers the screen.
      if (launchingGameIdRef.current) {
        if (launchBlurTimerRef.current !== null) {
          window.clearTimeout(launchBlurTimerRef.current);
        }
        launchBlurTimerRef.current = window.setTimeout(() => {
          if (launchSplashTimerRef.current !== null) {
            window.clearTimeout(launchSplashTimerRef.current);
            launchSplashTimerRef.current = null;
          }
          launchBlurTimerRef.current = null;
          launchingGameIdRef.current = null;
          setLaunchingGame(null);
        }, 450);
      }
    };
    const onVis = () => {
      const focused = !document.hidden && document.hasFocus();
      setIsWindowFocused(focused);
      if (!focused) {
        wasUnfocusedRef.current = true;
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [triggerToMenuTransition]);

  // Tick every second while any game is running AND Pixelnite is focused (zero background re-renders in-game)
  useEffect(() => {
    runningCountRef.current = runningIds.size;
    if (runningIds.size === 0 || !isWindowFocused) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [runningIds.size, isWindowFocused]);

  const isLowPowerGameMode = (runningIds.size > 0 || Boolean(activeMedia?.active)) && !isWindowFocused;

  const playSfx = useCallback(
    (kind: UiSoundKind) => {
      if (isLowPowerGameMode) return;
      playUiSound(kind, settings.theme, settings.uiSoundsEnabled ?? true);
    },
    [isLowPowerGameMode, settings.theme, settings.uiSoundsEnabled]
  );

  useEffect(() => {
    playSfxRef.current = playSfx;
  }, [playSfx]);

  useEffect(() => {
    unlockUiAudio();
    const handleUnlock = () => unlockUiAudio();
    window.addEventListener('pointerdown', handleUnlock, { once: true, passive: true });
    window.addEventListener('keydown', handleUnlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Keep PS5 fullscreen clock fresh
  useEffect(() => {
    const updateClock = () => setClockText(formatClockHHMM(new Date()));
    updateClock();
    const id = window.setInterval(updateClock, 30000);
    return () => window.clearInterval(id);
  }, []);

  // Windowed mode always opens the full-featured Desktop layout; Fullscreen uses the simplified console theme.
  const effectiveTheme: UITheme = isFullscreen ? settings.theme : 'pixelnite';
  const activeTheme = getThemeDefinition(effectiveTheme);
  const isDefaultLayout = activeTheme.layout === 'default';
  const isConsoleRibbon = activeTheme.layout === 'ps5' || activeTheme.layout === 'ps4';
  const isPs5Layout = activeTheme.layout === 'ps5';
  const isPs4Layout = activeTheme.layout === 'ps4';
  const isSteamDeckLayout = activeTheme.layout === 'steamdeck';
  const isSwitchLayout = activeTheme.layout === 'switch';
  const isXboxLayout = activeTheme.layout === 'xbox';
  const isPs5Library = isPs5Layout && ps5View === 'library';
  const isPs4Library = isPs4Layout && ps4View === 'library';
  const isPs4Captures = isPs4Layout && ps4View === 'captures';
  const isTrophiesView =
    (isDefaultLayout && sidebarFilter === 'trophies') ||
    (isPs5Layout && ps5View === 'trophies') ||
    (isPs4Layout && ps4View === 'trophies') ||
    (activeTheme.layout === 'grid' && libraryTab === 'trophies');

  const isCapturesView = isDefaultLayout && sidebarFilter === 'captures';
  const isStoreView = storeOpen;
  const isMediaView = mediaOpen;
  const isWishlistView =
    (isDefaultLayout && sidebarFilter === 'wishlist') ||
    (isPs5Layout && ps5View === 'library' && ps5LibraryTab === 'wishlist') ||
    (isPs4Layout && ps4View === 'library' && ps4LibraryFilter === 'wishlist') ||
    (activeTheme.layout === 'grid' && libraryTab === 'wishlist');
  const unreadNotifCount = (updateInfo?.hasUpdate ? 1 : 0) + promoNotifications.length;
  const hasNotifications = unreadNotifCount > 0;

  const isUpdateBannerVisible = Boolean(
    updateInfo?.hasUpdate &&
      !updateModalOpen &&
      !introPlaying &&
      dismissedUpdateBannerVersion !== updateInfo.latestVersion
  );

  useEffect(() => {
    if (!isUpdateBannerVisible && updateBannerFocus !== null) {
      setUpdateBannerFocus(null);
    }
  }, [isUpdateBannerVisible, updateBannerFocus]);

  const totalPlayTimeSeconds = useMemo(
    () =>
      games.reduce((sum, g) => sum + (g.playTimeSeconds || 0), 0) +
      archivedGames.reduce((sum, g) => sum + (g.playTimeSeconds || 0), 0),
    [games, archivedGames]
  );

  const availableLibraryStores = useMemo(() => {
    const counts = new Map<Exclude<GameStoreFilterKey, 'all'>, number>();
    for (const g of games) {
      const key = getGameStoreKey(g);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const order: Array<Exclude<GameStoreFilterKey, 'all'>> = [
      'steam',
      'epic',
      'gog',
      'xbox',
      'ubisoft',
      'ea',
      'manual',
    ];
    return order
      .filter((id) => (counts.get(id) || 0) > 0)
      .map((id) => ({ id, label: STORE_FILTER_LABELS[id], count: counts.get(id) || 0 }));
  }, [games]);

  const ps5LibraryGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = q ? games.filter((g) => g.title.toLowerCase().includes(q)) : [...games];
    if (ps5LibraryTab === 'recent') {
      list = list.filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id));
    }
    if (libraryStoreFilter !== 'all') {
      list = list.filter((g) => getGameStoreKey(g) === libraryStoreFilter);
    }
    return list.sort((a, b) => {
      const aRun = runningIds.has(a.id) ? 1 : 0;
      const bRun = runningIds.has(b.id) ? 1 : 0;
      if (aRun !== bRun) return bRun - aRun;
      if (ps5LibrarySort === 'title') return a.title.localeCompare(b.title, 'pt-BR');
      if (ps5LibrarySort === 'playtime') return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
      return (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '');
    });
  }, [games, search, ps5LibraryTab, ps5LibrarySort, libraryStoreFilter, runningIds]);

  const ps5ProfileGames = useMemo(() => {
    return [...games].sort((a, b) => {
      const cmp = (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '');
      if (cmp !== 0) return cmp;
      return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
    });
  }, [games]);

  useEffect(() => {
    setPs5MoreMenuOpen(false);
    setPs5MoreMenuIndex(0);
    setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
    setPs5ProfileMenuOpen(false);
    setPs5HomeFocus('ribbon');
  }, [ps5View, selectedIndex, effectiveTheme]);

  useEffect(() => {
    if (!ps5MoreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest('.ps5-more-wrap')) {
        setPs5MoreMenuOpen(false);
        setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [ps5MoreMenuOpen]);

  useEffect(() => {
    if (ps5TopFocus) {
      setPs5HomeFocus('ribbon');
      setPs5MoreMenuOpen(false);
      setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
    }
  }, [ps5TopFocus]);

  useEffect(() => {
    if (!isPs5Layout || !isFullscreen) {
      setPs5TopFocus(false);
      setPs5ProfileMenuOpen(false);
      setPs5HomeFocus('ribbon');
    }
  }, [isPs5Layout, isFullscreen]);

  const ps4LibraryGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = q ? games.filter((g) => g.title.toLowerCase().includes(q)) : [...games];
    if (ps4LibraryFilter === 'recent') {
      list = list.filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id));
    }
    if (libraryStoreFilter !== 'all') {
      list = list.filter((g) => getGameStoreKey(g) === libraryStoreFilter);
    }
    return list.sort((a, b) => {
      const aRun = runningIds.has(a.id) ? 1 : 0;
      const bRun = runningIds.has(b.id) ? 1 : 0;
      if (aRun !== bRun) return bRun - aRun;
      if (ps4LibrarySort === 'title') return a.title.localeCompare(b.title, 'pt-BR');
      if (ps4LibrarySort === 'playtime') return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
      return (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '');
    });
  }, [games, search, ps4LibraryFilter, ps4LibrarySort, libraryStoreFilter, runningIds]);

  useEffect(() => {
    if (activeTheme.layout !== 'ps5') {
      setPs5View('home');
      setPs5SearchOpen(false);
    }
    if (activeTheme.layout !== 'ps4') {
      setPs4View('home');
      setPs4Area('content');
      setPs4OptionsOpen(false);
      setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
    } else if (ps4View === 'home') {
      setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
    }
  }, [activeTheme.layout]);

  useEffect(() => {
    if (ps5SearchOpen) {
      ps5SearchInputRef.current?.focus();
    }
  }, [ps5SearchOpen]);

  const trophyTotals = useMemo(() => {
    let unlocked = 0;
    let total = 0;
    let gamesWithTrophies = 0;
    for (const g of [...games, ...archivedGames]) {
      const gTotal = g.achievementsTotal || 0;
      const gUnlocked = g.achievementsUnlocked || 0;
      if (gTotal > 0) {
        gamesWithTrophies++;
        total += gTotal;
        unlocked += Math.min(gUnlocked, gTotal);
      }
    }
    return { unlocked, total, gamesWithTrophies };
  }, [games, archivedGames]);

  const ps4TrophyTierTotals = useMemo(() => {
    let platinum = 0;
    let gold = 0;
    let silver = 0;
    let bronze = 0;
    let unlocked = 0;
    let total = 0;
    for (const g of [...games, ...archivedGames]) {
      const gTotal = g.achievementsTotal || 0;
      const gUnlocked = g.achievementsUnlocked || 0;
      if (gTotal > 0) {
        total += gTotal;
        unlocked += Math.min(gUnlocked, gTotal);
        const tiers = computeTrophyTiers(gUnlocked, gTotal);
        platinum += tiers.platinum;
        gold += tiers.gold;
        silver += tiers.silver;
        bronze += tiers.bronze;
      }
    }
    const percent = total > 0 ? Math.round((unlocked / total) * 100) : 0;
    return { platinum, gold, silver, bronze, unlocked, total, percent };
  }, [games, archivedGames]);

  const trophyGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    const combined = [
      ...games,
      ...archivedGames.filter(
        (g) => (g.achievementsTotal || 0) > 0 || (g.achievementsUnlocked || 0) > 0
      ),
    ];
    const base = q
      ? combined.filter(
          (g) =>
            g.title.toLowerCase().includes(q) ||
            (g.genres && g.genres.some((genre) => genre.toLowerCase().includes(q))) ||
            (g.developer && g.developer.toLowerCase().includes(q))
        )
      : combined;
    return sortGamesForTrophies(base);
  }, [games, archivedGames, search]);

  const libraryCounts = useMemo(() => {
    let recent = 0;
    let running = 0;
    for (const g of games) {
      const isRun = runningIds.has(g.id);
      if (isRun) running++;
      if (g.lastPlayedAt || isRun) recent++;
    }
    return { all: games.length, recent, running };
  }, [games, runningIds]);

  const recentSidebarGames = useMemo(() => {
    const played = [...games]
      .filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id))
      .sort((a, b) => {
        const aRun = runningIds.has(a.id) ? 1 : 0;
        const bRun = runningIds.has(b.id) ? 1 : 0;
        if (aRun !== bRun) return bRun - aRun;
        return (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '');
      });
    if (played.length > 0) return played.slice(0, 5);
    return games.slice(0, 4);
  }, [games, runningIds]);

  const topGenres = useMemo(() => {
    const freq = new Map<string, number>();
    for (const g of games) {
      if (!g.genres) continue;
      for (const raw of g.genres) {
        const genre = raw.trim();
        if (!genre) continue;
        freq.set(genre, (freq.get(genre) || 0) + 1);
      }
    }
    return [...freq.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
      .slice(0, 4)
      .map(([name]) => name);
  }, [games]);

  const allTags = useMemo(() => {
    const freq = new Map<string, number>();
    for (const g of games) {
      if (!g.tags) continue;
      for (const raw of g.tags) {
        const t = raw.trim();
        if (!t) continue;
        freq.set(t, (freq.get(t) || 0) + 1);
      }
    }
    return [...freq.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
      .slice(0, 8)
      .map(([name]) => name);
  }, [games]);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    let base = q
      ? games.filter(
          (g) =>
            g.title.toLowerCase().includes(q) ||
            (g.genres && g.genres.some((genre) => genre.toLowerCase().includes(q))) ||
            (g.tags && g.tags.some((t) => t.toLowerCase().includes(q))) ||
            (g.platform && g.platform.toLowerCase().includes(q)) ||
            (g.developer && g.developer.toLowerCase().includes(q))
        )
      : games;

    if (isDefaultLayout) {
      if (sidebarFilter === 'recent') {
        base = base.filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id));
      } else if (sidebarFilter === 'running') {
        base = base.filter((g) => runningIds.has(g.id));
      }

      if (libraryStoreFilter !== 'all') {
        base = base.filter((g) => getGameStoreKey(g) === libraryStoreFilter);
      }

      if (statusFilter !== 'all') {
        base = base.filter((g) => (g.completionStatus || '') === statusFilter);
      }

      if (tagFilter !== 'all') {
        base = base.filter(
          (g) => g.tags && g.tags.some((t) => t.trim().toLowerCase() === tagFilter.toLowerCase())
        );
      }

      if (genreFilter !== 'all') {
        base = base.filter(
          (g) => g.genres && g.genres.some((genre) => genre.trim() === genreFilter)
        );
      }

      return [...base].sort((a, b) => {
        const aRun = runningIds.has(a.id) ? 1 : 0;
        const bRun = runningIds.has(b.id) ? 1 : 0;
        if (aRun !== bRun) return bRun - aRun;
        if (sortBy === 'title') return a.title.localeCompare(b.title, 'pt-BR');
        if (sortBy === 'playtime') return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
        if (sortBy === 'added') return (b.createdAt || '').localeCompare(a.createdAt || '');
        // 'recent'
        const cmp = (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '');
        if (cmp !== 0) return cmp;
        return a.title.localeCompare(b.title, 'pt-BR');
      });
    }

    if (!isConsoleRibbon && libraryStoreFilter !== 'all') {
      base = base.filter((g) => getGameStoreKey(g) === libraryStoreFilter);
    }
    if (!isConsoleRibbon && libraryTab === 'recent') {
      return [...base]
        .filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id))
        .sort((a, b) => {
          const aRun = runningIds.has(a.id) ? 1 : 0;
          const bRun = runningIds.has(b.id) ? 1 : 0;
          if (aRun !== bRun) return bRun - aRun;
          return (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '');
        });
    }
    return base;
  }, [
    games,
    search,
    isDefaultLayout,
    sidebarFilter,
    genreFilter,
    statusFilter,
    tagFilter,
    sortBy,
    isConsoleRibbon,
    libraryTab,
    libraryStoreFilter,
    runningIds,
  ]);

  const isLibraryTileSelected =
    isPs5Layout && ps5View === 'home' && selectedIndex === filteredGames.length;
  const isPs5StoreTileSelected =
    isPs5Layout && ps5View === 'home' && selectedIndex === filteredGames.length + 1;
  const isPs4CapturesTileSelected =
    isPs4Layout && ps4View === 'home' && selectedIndex === 0;
  const isPs4LibraryTileSelected =
    isPs4Layout && ps4View === 'home' && selectedIndex === filteredGames.length + 1;
  const isPs4StoreTileSelected =
    isPs4Layout && ps4View === 'home' && selectedIndex === filteredGames.length + 2;

  useEffect(() => {
    setSelectedIndex(0);
  }, [libraryTab, sidebarFilter, genreFilter, sortBy, ps5LibraryTab, ps5LibrarySort, libraryStoreFilter]);

  useEffect(() => {
    setTrophySelectedIndex(0);
    setTrophyDetailGameId(null);
    setTrophyDetailCardIndex(0);
  }, [isTrophiesView, search]);

  const trophyDetailGame = useMemo(
    () =>
      trophyDetailGameId
        ? trophyGames.find((g) => g.id === trophyDetailGameId) || null
        : null,
    [trophyDetailGameId, trophyGames]
  );

  useEffect(() => {
    const maxTrophyIdx = Math.max(0, trophyGames.length - 1);
    if (trophySelectedIndex > maxTrophyIdx) {
      setTrophySelectedIndex(maxTrophyIdx);
    }
  }, [trophyGames.length, trophySelectedIndex]);

  useEffect(() => {
    const maxIndex =
      isPs4Layout && ps4View === 'home'
        ? filteredGames.length + 2
        : isPs4Library
        ? Math.max(0, ps4LibraryGames.length - 1)
        : isPs5Library
        ? Math.max(0, ps5LibraryGames.length - 1)
        : isPs5Layout && ps5View === 'home'
        ? filteredGames.length + 1
        : Math.max(0, filteredGames.length - 1);
    if (selectedIndex > maxIndex) {
      setSelectedIndex(maxIndex);
    }
  }, [
    filteredGames.length,
    ps4LibraryGames.length,
    ps5LibraryGames.length,
    selectedIndex,
    isPs4Layout,
    isPs4Library,
    isPs5Layout,
    isPs5Library,
    ps4View,
    ps5View,
  ]);

  useEffect(() => {
    if (isTrophiesView || isPs4Captures) return;
    const el = cardRefs.current[selectedIndex];
    if (!el) return;
    const isVerticalGrid =
      isDefaultLayout || isPs5Library || isPs4Library || activeTheme.layout === 'grid';
    if (isVerticalGrid) {
      const cols = getGridColumnCount(el.parentElement, 5);
      scrollElementIntoView(el, { isFirstRow: selectedIndex < cols, inline: 'nearest' });
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [
    selectedIndex,
    ps5View,
    ps4View,
    isTrophiesView,
    isPs4Captures,
    isDefaultLayout,
    isPs5Library,
    isPs4Library,
    activeTheme.layout,
  ]);

  const selectedGame =
    isWishlistView || (isPs5Layout && ps5View === 'profile')
      ? null
      : isPs4Layout
    ? ps4View === 'home'
      ? selectedIndex >= 1 && selectedIndex <= filteredGames.length
        ? filteredGames[selectedIndex - 1]
        : null
      : ps4View === 'library'
      ? ps4LibraryGames[selectedIndex] || null
      : null
    : isPs5Library
    ? ps5LibraryGames[selectedIndex] || null
    : isPs5Layout && ps5View === 'home'
    ? selectedIndex < filteredGames.length
      ? filteredGames[selectedIndex] || null
      : null
    : filteredGames[selectedIndex] || null;
  const activeGame = useMemo(
    () => games.find((g) => runningIds.has(g.id)) || null,
    [games, runningIds]
  );

  const persistSettings = useCallback(async (next: AppSettings) => {
    const payload = settingsModels.Settings.createFrom({
      ...next,
      introVideoPath: '',
    });
    const saved = (await UpdateSettings(payload)) as AppSettings;
    setSettings({
      introVideoPath: '',
      introVideoByTheme: (saved.introVideoByTheme as Partial<Record<UITheme, string>>) || {},
      introVideoFit: (saved.introVideoFit as IntroVideoFit) || 'ambient',
      introVideoVolume:
        typeof saved.introVideoVolume === 'number' ? saved.introVideoVolume : 100,
      playIntroOnFullscreen: saved.playIntroOnFullscreen ?? true,
      startFullscreen: Boolean(saved.startFullscreen),
      uiSoundsEnabled: saved.uiSoundsEnabled ?? true,
      trophyNotificationsEnabled: saved.trophyNotificationsEnabled ?? true,
      theme: (saved.theme as UITheme) || 'pixelnite',
      scanFolders: Array.isArray(saved.scanFolders) ? saved.scanFolders : [],
      controller: {
        ...DEFAULT_CONTROLLER_SETTINGS,
        ...(saved.controller || {}),
      },
      steam: {
        ...DEFAULT_STEAM_SETTINGS,
        ...(saved.steam || {}),
      },
    });
    return saved;
  }, []);

  const activeIntroVideoPath = settings.introVideoByTheme?.[settings.theme] || '';

  const handleSelectTheme = useCallback(
    async (nextTheme: UITheme) => {
      if (nextTheme === settings.theme) return;
      try {
        await persistSettings({
          ...settings,
          theme: nextTheme,
        });
        showToast(`Visual: ${getThemeDefinition(nextTheme).label}`);
      } catch (err) {
        showToast(String(err));
      }
    },
    [persistSettings, settings, showToast]
  );

  const handleToggleStartFullscreen = useCallback(async () => {
    try {
      const nextVal = !settings.startFullscreen;
      await persistSettings({
        ...settings,
        startFullscreen: nextVal,
      });
      showToast(
        nextVal
          ? 'Sempre abrir em tela cheia ativado!'
          : 'Sempre abrir em tela cheia desativado.'
      );
    } catch (err) {
      showToast(String(err));
    }
  }, [persistSettings, settings, showToast]);

  const handleToggleUiSounds = useCallback(async () => {
    try {
      const nextVal = !(settings.uiSoundsEnabled ?? true);
      await persistSettings({
        ...settings,
        uiSoundsEnabled: nextVal,
      });
      if (nextVal) {
        playUiSound('confirm', settings.theme, true);
      }
      showToast(
        nextVal ? 'Sons da interface ativados!' : 'Sons da interface desativados.'
      );
    } catch (err) {
      showToast(String(err));
    }
  }, [persistSettings, settings, showToast]);

  const handleToggleTrophyNotifications = useCallback(async () => {
    try {
      const nextVal = !(settings.trophyNotificationsEnabled ?? true);
      await persistSettings({
        ...settings,
        trophyNotificationsEnabled: nextVal,
      });
      showToast(
        nextVal
          ? 'Notificações de conquistas ativadas!'
          : 'Notificações de conquistas desativadas.'
      );
    } catch (err) {
      showToast(String(err));
    }
  }, [persistSettings, settings, showToast]);

  const handleToggleFullscreen = useCallback(async () => {
    if (togglingFullscreenRef.current) return;
    togglingFullscreenRef.current = true;
    try {
      const fs = await ToggleFullscreen();
      setIsFullscreen(Boolean(fs));
      if (fs && activeIntroVideoPath && settings.playIntroOnFullscreen) {
        startIntroVideo();
      } else {
        showToast(fs ? 'Modo tela cheia ativado' : 'Modo janela ativado');
      }
    } catch (err) {
      showToast(String(err));
    } finally {
      window.setTimeout(() => {
        togglingFullscreenRef.current = false;
      }, 220);
    }
  }, [activeIntroVideoPath, settings.playIntroOnFullscreen, showToast, startIntroVideo]);

  const handlePickIntroVideo = useCallback(async () => {
    try {
      const path = await PickIntroVideo();
      if (!path) return;
      await persistSettings({
        ...settings,
        introVideoPath: '',
        introVideoByTheme: {
          ...settings.introVideoByTheme,
          [settings.theme]: path,
        },
        playIntroOnFullscreen: true,
      });
      showToast(`Vídeo de abertura salvo para ${getThemeDefinition(settings.theme).label}!`);
    } catch (err) {
      showToast(String(err));
    }
  }, [persistSettings, settings, showToast]);

  const handleCycleIntroFit = useCallback(async () => {
    try {
      const currentIdx = FIT_ORDER.indexOf(settings.introVideoFit);
      const nextFit = FIT_ORDER[(currentIdx + 1) % FIT_ORDER.length];
      await persistSettings({
        ...settings,
        introVideoFit: nextFit,
      });
      showToast(`Modo Ultrawide: ${formatIntroFitLabel(nextFit)}`);
    } catch (err) {
      showToast(String(err));
    }
  }, [persistSettings, settings, showToast]);

  const handleChangeIntroVolume = useCallback(
    async (rawVol: number) => {
      const clamped = Math.min(100, Math.max(0, Math.round(rawVol)));
      try {
        await persistSettings({
          ...settings,
          introVideoVolume: clamped,
        });
        showToast(
          clamped === 0
            ? 'Volume do vídeo de abertura: Mudo (0%)'
            : `Volume do vídeo de abertura: ${clamped}%`
        );
      } catch (err) {
        showToast(String(err));
      }
    },
    [persistSettings, settings, showToast]
  );

  const handlePreviewIntro = useCallback(() => {
    if (!activeIntroVideoPath) {
      showToast(`Escolha um vídeo de abertura para ${getThemeDefinition(settings.theme).label} primeiro.`);
      return;
    }
    startIntroVideo();
  }, [activeIntroVideoPath, settings.theme, showToast, startIntroVideo]);

  const handleClearIntroVideo = useCallback(async () => {
    try {
      const nextVideos = { ...settings.introVideoByTheme };
      delete nextVideos[settings.theme];
      await persistSettings({
        ...settings,
        introVideoPath: '',
        introVideoByTheme: nextVideos,
      });
      showToast(`Vídeo de abertura removido para ${getThemeDefinition(settings.theme).label}.`);
    } catch (err) {
      showToast(String(err));
    }
  }, [persistSettings, settings, showToast]);

  const handleRefreshBridge = useCallback(async () => {
    const st = (await RefreshBridgeStatus()) as BridgeStatus;
    setBridge(st);
    showToast(st.message);
  }, [showToast]);

  const handleInstallVigem = useCallback(async () => {
    if (installingVigem) return;
    setInstallingVigem(true);
    showToast('Baixando e abrindo instalador do ViGEmBus...');
    try {
      await InstallViGEmBus();
      const st = (await RefreshBridgeStatus()) as BridgeStatus;
      setBridge(st);
      showToast(st.vigemInstalled ? 'ViGEmBus pronto!' : st.message);
    } catch (err) {
      showToast(String(err));
    } finally {
      setInstallingVigem(false);
    }
  }, [installingVigem, showToast]);

  const handleAutoFetchMetadata = useCallback(
    async (game: Game) => {
      if (fetchingMetaId) return;
      setFetchingMetaId(game.id);
      showToast(`Buscando capa, sinopse e troféus PT-BR para ${game.title}...`);
      try {
        const updated = (await AutoFetchMetadata(game.id)) as Game;
        setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
        showToast(`Informações atualizadas: ${updated.title}`);
      } catch (err) {
        showToast(`Não foi possível baixar info: ${String(err)}`);
      } finally {
        setFetchingMetaId('');
      }
    },
    [fetchingMetaId, showToast]
  );

  const handleFetchAllMetadata = useCallback(async () => {
    if (fetchingAll) return;
    setFetchingAll(true);
    showToast('Baixando informações em PT-BR para a biblioteca...');
    try {
      const updatedList = (await FetchAllMetadata()) as Game[];
      setGames(updatedList || []);
      showToast('Biblioteca atualizada com informações em PT-BR!');
    } catch (err) {
      showToast(String(err));
    } finally {
      setFetchingAll(false);
    }
  }, [fetchingAll, showToast]);

  const handleResumeGame = useCallback(async () => {
    setQuickMenuOpen(false);
    setHomeMenuOpen(false);
    playSfxRef.current('resume');
    if (menuTransitionTimerRef.current !== null) {
      window.clearTimeout(menuTransitionTimerRef.current);
      menuTransitionTimerRef.current = null;
    }
    setMenuTransition('to-game');
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 170);
    });
    try {
      const ok = await FocusActiveGame();
      if (!ok) {
        setMenuTransition(null);
        setCanReturnToGame(false);
        showToast('Nenhuma janela de jogo encontrada para retornar.');
        return;
      }
      menuTransitionTimerRef.current = window.setTimeout(() => {
        setMenuTransition(null);
        menuTransitionTimerRef.current = null;
      }, 220);
    } catch {
      setMenuTransition(null);
      showToast('Não foi possível retornar ao jogo.');
    }
  }, [showToast]);

  const handleStopGame = useCallback(
    async (game: Game) => {
      try {
        await StopGame(game.id);
        setCanReturnToGame(false);
        showToast(`Encerrando ${game.title}...`);
      } catch (err) {
        showToast(String(err));
      }
    },
    [showToast]
  );

  const handleCloseActiveGame = useCallback(async () => {
    try {
      await CloseActiveGame();
      setCanReturnToGame(false);
      showToast('Encerrando jogo em execução...');
    } catch (err) {
      showToast(String(err));
    }
  }, [showToast]);

  const executeLaunch = useCallback(
    async (game: Game, optionId = '') => {
      try {
        setLaunchPickerGame(null);
        setPs5MoreMenuOpen(false);
        playSfxRef.current('launch');
        launchingGameIdRef.current = game.id;
        setLaunchingGame(game);
        if (launchSplashTimerRef.current !== null) {
          window.clearTimeout(launchSplashTimerRef.current);
        }
        if (launchBlurTimerRef.current !== null) {
          window.clearTimeout(launchBlurTimerRef.current);
          launchBlurTimerRef.current = null;
        }
        launchSplashTimerRef.current = window.setTimeout(() => {
          launchingGameIdRef.current = null;
          setLaunchingGame(null);
          launchSplashTimerRef.current = null;
        }, 25000);
        if (optionId) {
          await LaunchGameWithOption(game.id, optionId);
        } else {
          await LaunchGame(game.id);
        }
        showToast(
          game.emulateXInput
            ? `Abrindo ${game.title} (emulação XInput ativa se disponível)`
            : `Abrindo ${game.title}`
        );
      } catch (err) {
        if (launchSplashTimerRef.current !== null) {
          window.clearTimeout(launchSplashTimerRef.current);
          launchSplashTimerRef.current = null;
        }
        if (launchBlurTimerRef.current !== null) {
          window.clearTimeout(launchBlurTimerRef.current);
          launchBlurTimerRef.current = null;
        }
        launchingGameIdRef.current = null;
        setLaunchingGame(null);
        showToast(String(err));
      }
    },
    [showToast]
  );

  const handleLaunchOrStop = useCallback(
    async (game: Game) => {
      if (runningIds.has(game.id)) {
        await handleResumeGame();
        return;
      }
      if (game.launchOptions && game.launchOptions.length > 0) {
        setLaunchPickerGame(game);
        return;
      }
      await executeLaunch(game, '');
    },
    [executeLaunch, handleResumeGame, runningIds]
  );

  const dismissLaunchSplash = useCallback(() => {
    if (launchSplashTimerRef.current !== null) {
      window.clearTimeout(launchSplashTimerRef.current);
      launchSplashTimerRef.current = null;
    }
    if (launchBlurTimerRef.current !== null) {
      window.clearTimeout(launchBlurTimerRef.current);
      launchBlurTimerRef.current = null;
    }
    launchingGameIdRef.current = null;
    setLaunchingGame(null);
  }, []);

  const handleCaptureScreen = useCallback(async () => {
    if (capturing) return;
    setHomeMenuOpen(false);
    setCapturing(true);
    try {
      const targetGameId = activeGame?.id || selectedGame?.id || '';
      const cap = (await CaptureScreen(targetGameId)) as Capture;
      if (cap?.id) {
        setCaptures((prev) => [cap, ...prev.filter((c) => c.id !== cap.id)]);
        showToast(`Captura salva: ${cap.gameTitle}`);
      }
    } catch (err) {
      showToast(`Erro ao capturar tela: ${String(err)}`);
    } finally {
      setCapturing(false);
    }
  }, [activeGame, capturing, selectedGame, showToast]);

  const handleImportCapture = useCallback(async () => {
    try {
      const targetGameId = activeGame?.id || selectedGame?.id || '';
      const cap = (await ImportCapture(targetGameId)) as Capture;
      if (cap?.id) {
        setCaptures((prev) => [cap, ...prev.filter((c) => c.id !== cap.id)]);
        showToast(`Imagem importada: ${cap.gameTitle}`);
      }
    } catch (err) {
      showToast(`Erro ao importar imagem: ${String(err)}`);
    }
  }, [activeGame, selectedGame, showToast]);

  const handleCopyCapture = useCallback(
    async (id: string) => {
      try {
        await CopyCaptureToClipboard(id);
        showToast('Imagem copiada para a área de transferência!');
      } catch (err) {
        showToast(`Erro ao copiar imagem: ${String(err)}`);
        throw err;
      }
    },
    [showToast]
  );

  const handleDeleteCapture = useCallback(
    async (id: string) => {
      try {
        await DeleteCapture(id);
        setCaptures((prev) => prev.filter((c) => c.id !== id));
        showToast('Captura removida.');
      } catch (err) {
        showToast(`Erro ao remover captura: ${String(err)}`);
      }
    },
    [showToast]
  );

  const handleOpenCapturesFolder = useCallback(async () => {
    try {
      await OpenCapturesFolder();
    } catch (err) {
      showToast(`Erro ao abrir pasta: ${String(err)}`);
    }
  }, [showToast]);

  const handleOpenScanner = useCallback(() => {
    setHomeMenuOpen(false);
    setScanModalOpen(true);
  }, []);

  const handleOpenSteamSync = useCallback(() => {
    setHomeMenuOpen(false);
    setSteamModalOpen(true);
  }, []);

  const handleOpenStoreSync = useCallback((storeId: StoreID) => {
    setHomeMenuOpen(false);
    setStoreModalId(storeId);
  }, []);

  const handleImportStoreGames = useCallback(
    async (storeId: StoreID, chosen: StoreGame[], fetchMetadata: boolean) => {
      const res = (await ImportStoreGames(storeId, chosen, fetchMetadata)) as StoreImportResult;
      const [list, archivedList, overview] = await Promise.all([
        GetGames(),
        GetArchivedGames().catch(() => []),
        GetStoresOverview(),
      ]);
      setGames((list as Game[]) || []);
      setArchivedGames((archivedList as Game[]) || []);
      setStoresOverview((overview as StoreInfo[]) || []);
      showToast(res.message);
      return res;
    },
    [showToast]
  );

  const runUpdateCheck = useCallback(
    async (opts?: { silent?: boolean; openModalOnUpdate?: boolean }) => {
      if (checkingUpdates) return null;
      setCheckingUpdates(true);
      setUpdateError(null);
      try {
        const info = (await CheckForUpdates()) as UpdateInfo;
        setUpdateInfo(info);
        if (info.hasUpdate) {
          if (opts?.openModalOnUpdate) {
            setHomeMenuOpen(false);
            setUpdateModalOpen(true);
          }
        } else if (!opts?.silent) {
          showToast(`Pixelnite está atualizado (v${info.currentVersion.replace(/^v/i, '')}).`);
        }
        return info;
      } catch (err) {
        const msg = `Erro ao verificar atualizações: ${String(err)}`;
        setUpdateError(msg);
        if (!opts?.silent) {
          showToast(msg);
        }
        return null;
      } finally {
        setCheckingUpdates(false);
      }
    },
    [checkingUpdates, showToast]
  );

  const handleCheckUpdates = useCallback(async () => {
    if (updateInfo?.hasUpdate) {
      setHomeMenuOpen(false);
      setUpdateModalOpen(true);
      return;
    }
    await runUpdateCheck({ silent: false, openModalOnUpdate: true });
  }, [runUpdateCheck, updateInfo?.hasUpdate]);

  const handleManualRecheckUpdates = useCallback(async () => {
    await runUpdateCheck({ silent: false, openModalOnUpdate: false });
  }, [runUpdateCheck]);

  const handleDownloadUpdate = useCallback(async () => {
    if ((!updateInfo?.packageUrl && !updateInfo?.downloadUrl) || downloadingUpdate) return;
    setDownloadingUpdate(true);
    setUpdateError(null);
    setDownloadedUpdatePath(null);
    setUpdateProgress({
      stage: 'downloading',
      percent: 2,
      bytesDownloaded: 0,
      totalBytes: 0,
      message: 'Iniciando atualização do sistema...',
    });
    try {
      if (updateInfo?.packageUrl) {
        await ApplyUpdate(updateInfo.packageUrl);
        setUpdateProgress({
          stage: 'restarting',
          percent: 100,
          bytesDownloaded: 0,
          totalBytes: 0,
          message: 'Reiniciando o Pixelnite...',
        });
        return;
      }
      showToast(`Baixando Pixelnite ${updateInfo.latestVersion}...`);
      const path = await DownloadUpdate(updateInfo.downloadUrl);
      setDownloadedUpdatePath(path);
      setDownloadingUpdate(false);
      setUpdateProgress(null);
      showToast(`Atualização baixada: ${path}`);
    } catch (err) {
      const msg = `Erro ao atualizar: ${String(err)}`;
      setUpdateError(msg);
      setDownloadingUpdate(false);
      setUpdateProgress(null);
      showToast(msg);
    }
  }, [downloadingUpdate, showToast, updateInfo]);

  const handleOpenUpdateReleaseUrl = useCallback(() => {
    const url =
      updateInfo?.releaseUrl || 'https://github.com/Nathan-Dev-udia/pixel-nite/releases';
    OpenUpdateURL(url);
  }, [updateInfo?.releaseUrl]);

  const handleOpenStoreOffer = useCallback(
    (url: string, meta?: { storeId?: string; steamAppId?: number; title?: string }) => {
      OpenStoreOffer(meta?.storeId || '', url, meta?.steamAppId || 0, meta?.title || '').catch(
        () => OpenUpdateURL(url)
      );
    },
    []
  );

  const handleOpenUpdateModal = useCallback(() => {
    setPs5TopFocus(false);
    setPs5ProfileMenuOpen(false);
    setPs5MoreMenuOpen(false);
    setPs4OptionsOpen(false);
    setHomeMenuOpen(false);
    setQuickMenuOpen(false);
    setUpdateModalOpen(true);
  }, []);

  const handleDismissUpdateBanner = useCallback(() => {
    const ver = updateInfo?.latestVersion;
    if (!ver) return;
    setDismissedUpdateBannerVersion(ver);
    try {
      window.localStorage.setItem('pixelnite_dismissed_update_banner', ver);
    } catch {
      // ignore storage failure
    }
  }, [updateInfo?.latestVersion]);

  const showWishlistToast = useCallback(
    (payload: {
      title: string;
      message: string;
      coverUrl?: string;
      kind: 'added' | 'removed' | 'promo';
      onClick?: () => void;
    }) => {
      if (wishlistToastTimerRef.current) {
        window.clearTimeout(wishlistToastTimerRef.current);
      }
      if (payload.kind !== 'removed') {
        playSfxRef.current('notify');
      }
      setWishlistToast(payload);
      wishlistToastTimerRef.current = window.setTimeout(() => {
        setWishlistToast(null);
      }, 4200);
    },
    []
  );

  useEffect(() => {
    wishlistCountRef.current = wishlist.length;
  }, [wishlist.length]);

  const navigateToStore = useCallback((detail?: GameDealGroup | null) => {
    setStoreInitialDetail(detail || null);
    setUpdateModalOpen(false);
    setHomeMenuOpen(false);
    setQuickMenuOpen(false);
    setPs5ProfileMenuOpen(false);
    setPs5MoreMenuOpen(false);
    setPs4OptionsOpen(false);
    setPs4Area('content');
    setPs5TopFocus(false);
    setStoreOpen(true);
  }, []);

  const handleOpenWishlistItemInStore = useCallback(
    (item: WishlistItem) => {
      const storeId = item.storeName.toLowerCase().includes('nuuvem')
        ? 'nuuvem'
        : item.storeName.toLowerCase().includes('steam')
        ? 'steam'
        : 'other';
      const offerUrl =
        item.offerUrl || (item.steamAppId > 0 ? `https://store.steampowered.com/app/${item.steamAppId}/` : '');
      const deal: GameDealGroup = {
        id: item.id,
        title: item.title,
        coverUrl: item.coverUrl,
        heroUrl: item.heroUrl || item.coverUrl,
        steamAppId: item.steamAppId,
        bestPriceBrl: item.priceBrl,
        bestPriceLabel: item.priceLabel || 'Ver preço',
        bestStoreName: item.storeName || 'Loja',
        maxDiscountPercent: item.discountPercent,
        hasDiscount: item.isPromo || item.discountPercent > 0,
        offers: offerUrl
          ? [
              {
                storeId,
                storeName: item.storeName || 'Loja',
                priceBrl: item.priceBrl,
                originalPriceBrl: item.originalPriceBrl,
                discountPercent: item.discountPercent,
                isPromo: item.isPromo || item.discountPercent > 0,
                priceLabel: item.priceLabel || 'Ver na loja',
                originalLabel: item.originalLabel || '',
                isEstimatedBrl: (item.priceLabel || '').startsWith('~'),
                url: offerUrl,
                currency: 'BRL',
              },
            ]
          : [],
      };
      navigateToStore(deal);
    },
    [navigateToStore]
  );

  const handleOpenPromoNotification = useCallback(
    (notif: PromoNotification) => {
      const match = wishlist.find(
        (w) =>
          w.id === notif.wishlistId ||
          (notif.steamAppId > 0 && w.steamAppId === notif.steamAppId)
      );
      if (match) {
        handleOpenWishlistItemInStore(match);
        return;
      }
      navigateToStore({
        id: notif.wishlistId || notif.id,
        title: notif.title,
        coverUrl: notif.coverUrl,
        heroUrl: notif.coverUrl,
        steamAppId: notif.steamAppId,
        bestPriceBrl: 0,
        bestPriceLabel: notif.priceLabel,
        bestStoreName: notif.storeName,
        maxDiscountPercent: notif.discountPercent,
        hasDiscount: notif.discountPercent > 0,
        offers: notif.offerUrl
          ? [
              {
                storeId: notif.storeName.toLowerCase().includes('nuuvem')
                  ? 'nuuvem'
                  : notif.storeName.toLowerCase().includes('steam')
                  ? 'steam'
                  : 'other',
                storeName: notif.storeName,
                priceBrl: 0,
                originalPriceBrl: 0,
                discountPercent: notif.discountPercent,
                isPromo: notif.discountPercent > 0,
                priceLabel: notif.priceLabel,
                originalLabel: notif.originalLabel,
                isEstimatedBrl: (notif.priceLabel || '').startsWith('~'),
                url: notif.offerUrl,
                currency: 'BRL',
              },
            ]
          : [],
      });
    },
    [handleOpenWishlistItemInStore, navigateToStore, wishlist]
  );

  const handleToggleWishlist = useCallback(
    async (deal: GameDealGroup) => {
      try {
        const best = deal.offers[0];
        const res = (await ToggleWishlist({
          id: deal.id,
          title: deal.title,
          coverUrl: deal.coverUrl,
          heroUrl: deal.heroUrl || deal.coverUrl,
          steamAppId: deal.steamAppId || 0,
          priceBrl: deal.bestPriceBrl || 0,
          originalPriceBrl: best?.originalPriceBrl || 0,
          discountPercent: deal.maxDiscountPercent || 0,
          isPromo: Boolean(deal.hasDiscount),
          priceLabel: deal.bestPriceLabel || '',
          originalLabel: best?.originalLabel || '',
          storeName: deal.bestStoreName || '',
          offerUrl: best?.url || '',
        })) as WishlistToggleResult;
        setWishlist((res.items as WishlistItem[]) || []);
        if (!res.added) {
          const notifs = (await GetPromoNotifications().catch(() => [])) as PromoNotification[];
          setPromoNotifications(notifs || []);
        }
        showWishlistToast({
          title: deal.title,
          message: res.added
            ? 'Adicionado à sua lista de desejos.'
            : 'Removido da sua lista de desejos.',
          coverUrl: deal.coverUrl,
          kind: res.added ? 'added' : 'removed',
        });
      } catch (err) {
        showToast(`Erro na lista de desejos: ${String(err)}`);
      }
    },
    [showToast, showWishlistToast]
  );

  const handleRemoveFromWishlist = useCallback(
    async (id: string) => {
      const removed = wishlist.find((w) => w.id === id);
      try {
        const updated = (await RemoveFromWishlist(id)) as WishlistItem[];
        setWishlist(updated || []);
        const notifs = (await GetPromoNotifications().catch(() => [])) as PromoNotification[];
        setPromoNotifications(notifs || []);
        if (removed) {
          showWishlistToast({
            title: removed.title,
            message: 'Removido da sua lista de desejos.',
            coverUrl: removed.coverUrl,
            kind: 'removed',
          });
        }
      } catch (err) {
        showToast(`Erro ao remover item: ${String(err)}`);
      }
    },
    [showToast, showWishlistToast, wishlist]
  );

  const runWishlistPromoCheck = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (checkingWishlistPromos) return;
      if (runningCountRef.current > 0 && opts?.silent) return;
      setCheckingWishlistPromos(true);
      try {
        const res = (await CheckWishlistPromos()) as PromoCheckResult;
        if (res) {
          setWishlist((res.items as WishlistItem[]) || []);
          setPromoNotifications((res.notifications as PromoNotification[]) || []);
          if (res.newNotifications && res.newNotifications.length > 0) {
            const first = res.newNotifications[0];
            showWishlistToast({
              title: first.title,
              message: `Em promoção (-${first.discountPercent}%) por ${(first.priceLabel || '').split(' (')[0]} na ${first.storeName}!`,
              coverUrl: first.coverUrl,
              kind: 'promo',
              onClick: () => handleOpenPromoNotification(first),
            });
          } else if (!opts?.silent) {
            showToast('Lista de desejos verificada. Nenhuma nova promoção no momento.');
          }
        }
      } catch (err) {
        if (!opts?.silent) {
          showToast(`Erro ao verificar promoções: ${String(err)}`);
        }
      } finally {
        setCheckingWishlistPromos(false);
      }
    },
    [checkingWishlistPromos, handleOpenPromoNotification, showToast, showWishlistToast]
  );

  const handleClearNotifications = useCallback(async () => {
    try {
      await ClearNotifications();
      setPromoNotifications([]);
      if (updateInfo?.latestVersion) {
        setDismissedUpdateBannerVersion(updateInfo.latestVersion);
        try {
          window.localStorage.setItem('pixelnite_dismissed_update_banner', updateInfo.latestVersion);
        } catch {
          // ignore
        }
      }
      showToast('Notificações limpas.');
    } catch (err) {
      showToast(`Erro ao limpar notificações: ${String(err)}`);
    }
  }, [showToast, updateInfo?.latestVersion]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      runUpdateCheck({ silent: true, openModalOnUpdate: false });
      if (runningCountRef.current === 0 && wishlistCountRef.current > 0) {
        runWishlistPromoCheck({ silent: true });
      }
    }, 5000);
    const intervalId = window.setInterval(() => {
      if (runningCountRef.current === 0) {
        runUpdateCheck({ silent: true, openModalOnUpdate: false });
        if (wishlistCountRef.current > 0) {
          runWishlistPromoCheck({ silent: true });
        }
      }
    }, 15 * 60 * 1000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
    // Run only once on mount and poll every 15 minutes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStartSteamLogin = useCallback(async () => {
    const profile = (await StartSteamLogin()) as SteamProfile;
    const loaded = await GetSettings();
    if (loaded?.steam) {
      setSettings((prev) => ({
        ...prev,
        steam: { ...DEFAULT_STEAM_SETTINGS, ...loaded.steam },
      }));
    }
    return profile;
  }, []);

  const handleConnectSteamManual = useCallback(async (identifier: string, apiKey: string) => {
    const profile = (await ConnectSteamAccount(identifier, apiKey)) as SteamProfile;
    const loaded = await GetSettings();
    if (loaded?.steam) {
      setSettings((prev) => ({
        ...prev,
        steam: { ...DEFAULT_STEAM_SETTINGS, ...loaded.steam },
      }));
    }
    return profile;
  }, []);

  const handleDisconnectSteam = useCallback(async () => {
    await DisconnectSteamAccount();
    setSettings((prev) => ({
      ...prev,
      steam: { ...DEFAULT_STEAM_SETTINGS },
    }));
    showToast('Conta Steam desconectada.');
  }, [showToast]);

  const handleSyncSteam = useCallback(
    async (opts: SteamSyncOptions) => {
      setSteamSyncProgress({
        stage: 'start',
        current: 0,
        total: 0,
        message: 'Iniciando sincronização com a Steam...',
      });
      const summary = (await SyncSteamLibrary(opts)) as SteamSyncSummary;
      const [list, archivedList, loaded] = await Promise.all([
        GetGames(),
        GetArchivedGames().catch(() => []),
        GetSettings(),
      ]);
      setGames((list as Game[]) || []);
      setArchivedGames((archivedList as Game[]) || []);
      if (loaded?.steam) {
        setSettings((prev) => ({
          ...prev,
          steam: { ...DEFAULT_STEAM_SETTINGS, ...loaded.steam },
        }));
      }
      showToast(summary.message);
      return summary;
    },
    [showToast]
  );

  const handleOpenControllerSettings = useCallback(() => {
    setHomeMenuOpen(false);
    setControllerModalOpen(true);
  }, []);

  const handleAddGameFromSettings = useCallback(() => {
    setHomeMenuOpen(false);
    setEditingGame(null);
    setModalOpen(true);
  }, []);

  const handlePreviewControllerSettings = useCallback((controller: ControllerSettings) => {
    const payload = settingsModels.ControllerSettings.createFrom(controller);
    PreviewControllerConfig(payload).catch(() => {
      // Ignore transient preview errors while dragging rapidly
    });
  }, []);

  const handleSaveControllerSettings = useCallback(
    async (controller: ControllerSettings) => {
      await persistSettings({
        ...settings,
        controller,
      });
      showToast('Configurações do controle salvas!');
    },
    [persistSettings, settings, showToast]
  );

  const handleSaveScanFolders = useCallback(
    async (folders: string[]) => {
      await persistSettings({
        ...settings,
        scanFolders: folders,
      });
    },
    [persistSettings, settings]
  );

  const handleImportScannedGames = useCallback(
    async (inputs: GameInput[]) => {
      const added = (await ImportScannedGames(
        inputs.map((inp) => libraryModels.GameInput.createFrom(inp))
      )) as Game[];
      const count = Array.isArray(added) ? added.length : 0;
      const [list, archivedList] = await Promise.all([
        GetGames(),
        GetArchivedGames().catch(() => []),
      ]);
      setGames((list as Game[]) || []);
      setArchivedGames((archivedList as Game[]) || []);
      if (count > 0) {
        showToast(`${count} jogo(s) importado(s) para a biblioteca!`);
      } else {
        showToast('Nenhum jogo novo foi importado.');
      }
      return count;
    },
    [showToast]
  );

  const ps4FunctionItems = useMemo(
    () => [
      {
        id: 'add',
        label: 'Adicionar Jogo',
        action: () => {
          setEditingGame(null);
          setModalOpen(true);
        },
      },
      {
        id: 'scan',
        label: 'Escanear Pastas',
        action: () => handleOpenScanner(),
      },
      {
        id: 'captures',
        label: 'Galeria de Capturas',
        action: () => {
          setPs4Area('content');
          setPs4View('captures');
        },
      },
      {
        id: 'controller',
        label: 'Controles',
        action: () => handleOpenControllerSettings(),
      },
      {
        id: 'profile',
        label: 'Onda Pixel',
        action: () => {
          setPs4Area('content');
          setPs4View('library');
          setSelectedIndex(0);
        },
      },
      {
        id: 'trophies',
        label: 'Troféus',
        action: () => {
          setPs4Area('content');
          setPs4View('trophies');
          setTrophySelectedIndex(0);
        },
      },
      {
        id: 'notifications',
        label: 'Notificações',
        action: () => handleOpenUpdateModal(),
      },
      {
        id: 'settings',
        label: 'Configurações',
        action: () => toggleHomeMenu(),
      },
      {
        id: 'store',
        label: 'Loja & Ofertas',
        action: () => navigateToStore(null),
      },
      {
        id: 'media',
        label: 'Mídia',
        action: () => setMediaOpen(true),
      },
      {
        id: 'power',
        label: isFullscreen ? 'Modo Janela' : 'Tela Cheia',
        action: () => handleToggleFullscreen(),
      },
    ],
    [
      handleOpenControllerSettings,
      handleOpenScanner,
      handleOpenUpdateModal,
      handleToggleFullscreen,
      isFullscreen,
      toggleHomeMenu,
    ]
  );

  const ps5TopItems = useMemo(() => {
    const items: Array<{
      id:
        | 'tab-home'
        | 'tab-library'
        | 'tab-store'
        | 'tab-media'
        | 'tab-trophies'
        | 'search'
        | 'notifications'
        | 'settings'
        | 'profile'
        | 'controller';
      label: string;
      action: () => void;
    }> = [
      {
        id: 'tab-home',
        label: 'Início',
        action: () => {
          setPs5View('home');
          setSelectedIndex(0);
          setPs5HomeFocus('ribbon');
          setPs5TopFocus(false);
          setPs5ProfileMenuOpen(false);
        },
      },
      {
        id: 'tab-library',
        label: 'Biblioteca',
        action: () => {
          setPs5View('library');
          setPs5LibraryTab('collection');
          setSelectedIndex(0);
          setPs5HomeFocus('ribbon');
          setPs5TopFocus(false);
          setPs5ProfileMenuOpen(false);
        },
      },
      {
        id: 'tab-store',
        label: 'Loja',
        action: () => {
          navigateToStore(null);
        },
      },
      {
        id: 'tab-media',
        label: 'Mídia',
        action: () => {
          setPs5TopFocus(false);
          setPs5ProfileMenuOpen(false);
          setMediaOpen(true);
        },
      },
      {
        id: 'tab-trophies',
        label: 'Troféus',
        action: () => {
          setPs5View('trophies');
          setTrophySelectedIndex(0);
          setPs5HomeFocus('ribbon');
          setPs5TopFocus(false);
          setPs5ProfileMenuOpen(false);
        },
      },
      {
        id: 'search',
        label: 'Buscar',
        action: () => {
          setPs5TopFocus(false);
          setPs5ProfileMenuOpen(false);
          setPs5SearchOpen(true);
          window.setTimeout(() => ps5SearchInputRef.current?.focus(), 40);
        },
      },
      {
        id: 'notifications',
        label: updateInfo?.hasUpdate
          ? `Atualizar ${updateInfo.latestVersion}`
          : hasNotifications
          ? `Notificações (${unreadNotifCount})`
          : 'Notificações',
        action: () => {
          handleOpenUpdateModal();
        },
      },
      {
        id: 'settings',
        label: 'Configurações',
        action: () => {
          setPs5TopFocus(false);
          setPs5ProfileMenuOpen(false);
          toggleHomeMenu();
        },
      },
      {
        id: 'profile',
        label: 'Perfil',
        action: () => {
          setPs5ProfileMenuIndex(0);
          setPs5ProfileMenuOpen((v) => !v);
        },
      },
    ];
    if (telemetry.length > 0 || hasFallbackCtrl) {
      items.push({
        id: 'controller',
        label: 'Controle',
        action: () => {
          setPs5TopFocus(false);
          setPs5ProfileMenuOpen(false);
          handleOpenControllerSettings();
        },
      });
    }
    return items;
  }, [
    handleOpenControllerSettings,
    handleOpenUpdateModal,
    hasFallbackCtrl,
    hasNotifications,
    navigateToStore,
    telemetry.length,
    toggleHomeMenu,
    unreadNotifCount,
    updateInfo?.hasUpdate,
    updateInfo?.latestVersion,
  ]);

  useEffect(() => {
    if (ps5TopIndex >= ps5TopItems.length) {
      setPs5TopIndex(Math.max(0, ps5TopItems.length - 1));
    }
  }, [ps5TopIndex, ps5TopItems.length]);

  const ps5ProfileMenuActions = useMemo(
    () => [
      {
        id: 'overview',
        icon: '👤',
        label: 'Perfil (Visão Geral)',
        onSelect: () => {
          setPs5ProfileTab('overview');
          setPs5View('profile');
          setPs5ProfileMenuOpen(false);
          setPs5TopFocus(false);
        },
      },
      {
        id: 'games',
        icon: '🎮',
        label: 'Jogos',
        onSelect: () => {
          setPs5ProfileTab('games');
          setPs5View('profile');
          setPs5ProfileMenuOpen(false);
          setPs5TopFocus(false);
        },
      },
      {
        id: 'trophies',
        icon: '🏆',
        label: 'Troféus',
        onSelect: () => {
          setPs5View('trophies');
          setTrophySelectedIndex(0);
          setPs5ProfileMenuOpen(false);
          setPs5TopFocus(false);
        },
      },
      {
        id: 'shared',
        icon: '📷',
        label: 'Capturas (Shared)',
        onSelect: () => {
          setPs5ProfileTab('shared');
          setPs5View('profile');
          setPs5ProfileMenuOpen(false);
          setPs5TopFocus(false);
        },
      },
      {
        id: 'settings',
        icon: '⚙',
        label: 'Configurações',
        onSelect: () => {
          setPs5ProfileMenuOpen(false);
          setPs5TopFocus(false);
          toggleHomeMenu();
        },
      },
      {
        id: 'window',
        icon: '⤡',
        label: 'Voltar para modo janela (F11)',
        onSelect: () => {
          setPs5ProfileMenuOpen(false);
          setPs5TopFocus(false);
          handleToggleFullscreen();
        },
      },
    ],
    [handleToggleFullscreen, toggleHomeMenu]
  );

  const openGameOptions = useCallback(
    (explicit?: Game | null) => {
      const target = explicit !== undefined ? explicit : selectedGame || activeGame || null;
      if (!target && !canReturnToGame) return;
      setOptionsTargetGame(target);
      setPs4OptionsIndex(0);
      setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
      setPs4OptionsOpen(true);
    },
    [activeGame, canReturnToGame, selectedGame]
  );

  const handleUninstallGame = useCallback(
    async (id: string) => {
      try {
        const msg = await UninstallGame(id);
        const [list, archivedList] = await Promise.all([
          GetGames(),
          GetArchivedGames().catch(() => []),
        ]);
        setGames((list as Game[]) || []);
        setArchivedGames((archivedList as Game[]) || []);
        showToast(msg || 'Desinstalador iniciado. Horas e troféus mantidos.');
      } catch (err) {
        showToast(`Falha ao desinstalar: ${String(err)}`);
      }
    },
    [showToast]
  );

  const ps4OptionsActions = useMemo(() => {
    const target = optionsTargetGame || selectedGame || activeGame || null;
    if (!target && !canReturnToGame) return [];
    const list: Array<{ id: string; label: string; danger?: boolean; primary?: boolean; onSelect: () => void }> = [];
    const isTargetRun = Boolean(target && runningIds.has(target.id));
    const isTargetReturnable =
      isTargetRun ||
      Boolean(canReturnToGame && (!activeGame || (target && activeGame.id === target.id)));

    if (isTargetRun || isTargetReturnable) {
      list.push({
        id: 'resume',
        label: '▶ Voltar para o jogo',
        primary: true,
        onSelect: () => {
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          handleResumeGame();
        },
      });
      list.push({
        id: 'close',
        label: target ? `■ Fechar ${target.title}` : '■ Fechar jogo',
        danger: true,
        onSelect: () => {
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          if (target && runningIds.has(target.id)) handleStopGame(target);
          else handleCloseActiveGame();
        },
      });
    } else if (target) {
      list.push({
        id: 'launch',
        label: '▶ Iniciar jogo',
        primary: true,
        onSelect: () => {
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          handleLaunchOrStop(target);
        },
      });
      if (activeGame || canReturnToGame) {
        list.push({
          id: 'resume-other',
          label: `▶ Voltar para ${activeGame ? activeGame.title : 'jogo em execução'}`,
          onSelect: () => {
            setPs4OptionsOpen(false);
            setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
            handleResumeGame();
          },
        });
        list.push({
          id: 'close-other',
          label: `■ Fechar ${activeGame ? activeGame.title : 'jogo em execução'}`,
          danger: true,
          onSelect: () => {
            setPs4OptionsOpen(false);
            setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
            if (activeGame) handleStopGame(activeGame);
            else handleCloseActiveGame();
          },
        });
      }
    }

    if (target) {
      list.push({
        id: 'edit',
        label: '✎ Editar jogo',
        onSelect: () => {
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          setEditingGame(target);
          setModalOpen(true);
        },
      });
      list.push({
        id: 'metadata',
        label:
          fetchingMetaId === target.id
            ? 'Buscando info PT-BR...'
            : '✨ Baixar info PT-BR',
        onSelect: () => {
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          handleAutoFetchMetadata(target);
        },
      });
      if (target.achievementsTotal && target.achievementsTotal > 0) {
        list.push({
          id: 'trophies',
          label: `🏆 Ver troféus (${target.achievementsUnlocked || 0}/${target.achievementsTotal})`,
          onSelect: () => {
            setPs4OptionsOpen(false);
            setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
            if (isPs4Layout) setPs4View('trophies');
            else if (isPs5Layout) setPs5View('trophies');
            else setSidebarFilter('trophies');
            setTrophyDetailGameId(target.id);
            setTrophyDetailCardIndex(0);
          },
        });
      }
    }

    list.push({
      id: 'capture',
      label: '📷 Capturar tela (F12)',
      onSelect: () => {
        setPs4OptionsOpen(false);
        setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
        handleCaptureScreen();
      },
    });
    list.push({
      id: 'controller',
      label: '🎮 Configurar controle',
      onSelect: () => {
        setPs4OptionsOpen(false);
        setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
        handleOpenControllerSettings();
      },
    });

    if (target) {
      list.push({
        id: 'delete',
        label: ps4ConfirmDelete ? 'Confirmar remoção?' : 'Remover da lista',
        danger: true,
        onSelect: async () => {
          if (!ps4ConfirmDelete) {
            setPs4ConfirmUninstall(false);
            setPs4ConfirmDelete(true);
            return;
          }
          const id = target.id;
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          await DeleteGame(id);
          const [nextList, nextArchived] = await Promise.all([
            GetGames(),
            GetArchivedGames().catch(() => []),
          ]);
          setGames((nextList as Game[]) || []);
          setArchivedGames((nextArchived as Game[]) || []);
          showToast('Jogo removido da lista (horas e troféus mantidos).');
        },
      });
      list.push({
        id: 'uninstall',
        label: ps4ConfirmUninstall ? 'Confirmar desinstalação?' : 'Desinstalar jogo',
        danger: true,
        onSelect: async () => {
          if (!ps4ConfirmUninstall) {
            setPs4ConfirmDelete(false);
            setPs4ConfirmUninstall(true);
            return;
          }
          const id = target.id;
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          await handleUninstallGame(id);
        },
      });
    }
    return list;
  }, [
    activeGame,
    canReturnToGame,
    fetchingMetaId,
    handleAutoFetchMetadata,
    handleCaptureScreen,
    handleCloseActiveGame,
    handleLaunchOrStop,
    handleOpenControllerSettings,
    handleResumeGame,
    handleStopGame,
    handleUninstallGame,
    isPs4Layout,
    isPs5Layout,
    optionsTargetGame,
    ps4ConfirmDelete,
    ps4ConfirmUninstall,
    runningIds,
    selectedGame,
    showToast,
  ]);

  const ps5MoreMenuActions = useMemo(() => {
    if (!selectedGame) return [];
    const target = selectedGame;
    const isRun = runningIds.has(target.id);
    const list: Array<{
      id: string;
      label: string;
      primary?: boolean;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }> = [
      {
        id: 'play',
        label: isRun ? '▶ Retomar jogo' : '▶ Iniciar jogo',
        primary: true,
        onSelect: () => {
          setPs5MoreMenuOpen(false);
          setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
          handleLaunchOrStop(target);
        },
      },
    ];
    if (isRun) {
      list.push({
        id: 'stop',
        label: '■ Fechar jogo',
        danger: true,
        onSelect: () => {
          setPs5MoreMenuOpen(false);
          setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
          handleStopGame(target);
        },
      });
    }
    list.push({
      id: 'edit',
      label: '✎ Editar jogo',
      onSelect: () => {
        setPs5MoreMenuOpen(false);
        setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
        setEditingGame(target);
        setModalOpen(true);
      },
    });
    list.push({
      id: 'metadata',
      label:
        fetchingMetaId === target.id ? 'Buscando info PT-BR...' : '↻ Baixar info PT-BR',
      disabled: fetchingMetaId === target.id,
      onSelect: () => {
        setPs5MoreMenuOpen(false);
        setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
        handleAutoFetchMetadata(target);
      },
    });
    if (target.achievementsTotal && target.achievementsTotal > 0) {
      list.push({
        id: 'trophies',
        label: `🏆 Ver troféus (${target.achievementsUnlocked || 0}/${target.achievementsTotal})`,
        onSelect: () => {
          setPs5MoreMenuOpen(false);
          setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
          setPs5View('trophies');
          setTrophyDetailGameId(target.id);
          setTrophyDetailCardIndex(0);
        },
      });
    }
    list.push({
      id: 'capture',
      label: '📷 Capturar tela (F12)',
      onSelect: () => {
        setPs5MoreMenuOpen(false);
        setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
        handleCaptureScreen();
      },
    });
    list.push({
      id: 'delete',
      label: ps5MoreConfirmDelete ? 'Confirmar remoção?' : 'Remover da lista',
      danger: true,
      onSelect: async () => {
        if (!ps5MoreConfirmDelete) {
          setPs5MoreConfirmUninstall(false);
          setPs5MoreConfirmDelete(true);
          return;
        }
        const id = target.id;
        setPs5MoreMenuOpen(false);
        setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
        await DeleteGame(id);
        const [nextList, nextArchived] = await Promise.all([
          GetGames(),
          GetArchivedGames().catch(() => []),
        ]);
        setGames((nextList as Game[]) || []);
        setArchivedGames((nextArchived as Game[]) || []);
        showToast('Jogo removido da lista (horas e troféus mantidos).');
      },
    });
    list.push({
      id: 'uninstall',
      label: ps5MoreConfirmUninstall ? 'Confirmar desinstalação?' : 'Desinstalar jogo',
      danger: true,
      onSelect: async () => {
        if (!ps5MoreConfirmUninstall) {
          setPs5MoreConfirmDelete(false);
          setPs5MoreConfirmUninstall(true);
          return;
        }
        const id = target.id;
        setPs5MoreMenuOpen(false);
        setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
        await handleUninstallGame(id);
      },
    });
    return list;
  }, [
    fetchingMetaId,
    handleAutoFetchMetadata,
    handleCaptureScreen,
    handleLaunchOrStop,
    handleStopGame,
    handleUninstallGame,
    ps5MoreConfirmDelete,
    ps5MoreConfirmUninstall,
    runningIds,
    selectedGame,
    showToast,
  ]);

  const handleGoHome = useCallback(() => {
    setQuickMenuOpen(false);
    setHomeMenuOpen(false);
    setUpdateModalOpen(false);
    setMediaOpen(false);
    setOndaPixelOpen(false);
    setPs5MoreMenuOpen(false);
    setPs5ProfileMenuOpen(false);
    setPs5TopFocus(false);
    setPs4OptionsOpen(false);
    setPs4Area('content');
    setTrophyDetailGameId(null);
    if (isPs5Layout) {
      setPs5View('home');
      setSelectedIndex(0);
    } else if (isPs4Layout) {
      setPs4View('home');
      setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
    } else if (isDefaultLayout) {
      setSidebarFilter('all');
      setGenreFilter('all');
      setSelectedIndex(0);
    } else {
      setLibraryTab('all');
      setSelectedIndex(0);
    }
  }, [filteredGames.length, isDefaultLayout, isPs4Layout, isPs5Layout]);

  const handleControllerHome = useCallback(
    (payload: HomeEventPayload | string) => {
      if (introPlaying) {
        setIntroPlaying(false);
        return;
      }
      const kind = typeof payload === 'string' ? 'tap' : payload.kind || 'tap';
      const wasInGame = Boolean(typeof payload !== 'string' && payload.wasInGame);
      const hasReturn = Boolean(
        typeof payload !== 'string' && payload.hasReturnableGame
      );
      if (typeof payload !== 'string' && payload.source) {
        setInputMode(payload.source === 'ds4' ? 'ds4' : 'xbox');
      }
      if (hasReturn) setCanReturnToGame(true);

      if (kind === 'hold') {
        setHomeMenuOpen(false);
        if (wasInGame) {
          triggerToMenuTransition();
          setQuickMenuOpen(true);
        } else {
          playSfxRef.current('home');
          setQuickMenuOpen((prev) => {
            const next = !prev;
            if (next) {
              HasReturnableGame()
                .then((ok) => setCanReturnToGame(Boolean(ok)))
                .catch(() => {});
            }
            return next;
          });
        }
        return;
      }

      // Short tap: console-style switch between Game and Home
      if (wasInGame) {
        triggerToMenuTransition();
        handleGoHome();
        return;
      }
      if (quickMenuOpen) {
        setQuickMenuOpen(false);
        return;
      }
      if (updateModalOpen) {
        if (!downloadingUpdate) setUpdateModalOpen(false);
        return;
      }
      if (homeMenuOpen) {
        setHomeMenuOpen(false);
        return;
      }
      if (activeGame || canReturnToGame || hasReturn) {
        handleResumeGame();
        return;
      }
      if (isSteamDeckLayout && steamDeckSidebarRef.current && !storeOpen && !homeMenuOpen && !updateModalOpen) {
        steamDeckSidebarRef.current();
        return;
      }
      toggleHomeMenu();
    },
    [
      activeGame,
      canReturnToGame,
      handleGoHome,
      handleResumeGame,
      homeMenuOpen,
      introPlaying,
      isSteamDeckLayout,
      quickMenuOpen,
      storeOpen,
      toggleHomeMenu,
      triggerToMenuTransition,
      updateModalOpen,
      downloadingUpdate,
    ]
  );

  useEffect(() => {
    homeHandlerRef.current = handleControllerHome;
  }, [handleControllerHome]);

  const navigateGrid = useCallback(
    (dir: GamepadDirection) => {
      if (introPlaying || homeMenuOpen || quickMenuOpen || updateModalOpen) return;
      if (modalOpen || scanModalOpen || controllerModalOpen || steamModalOpen || storeModalId !== null) return;
      if (updateBannerFocus !== null) {
        if (dir === 'left' || dir === 'right') {
          setUpdateBannerFocus((curr) => (curr === 'cta' ? 'close' : 'cta'));
        } else if (dir === 'up') {
          setUpdateBannerFocus(null);
        }
        return;
      }
      if (ps5MoreMenuOpen && ps5MoreMenuActions.length > 0) {
        if (dir === 'down') {
          setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
          setPs5MoreMenuIndex((i) => (i + 1) % ps5MoreMenuActions.length);
        } else if (dir === 'up') {
          setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
          setPs5MoreMenuIndex(
            (i) => (i - 1 + ps5MoreMenuActions.length) % ps5MoreMenuActions.length
          );
        }
        return;
      }
      if (ps5ProfileMenuOpen && ps5ProfileMenuActions.length > 0) {
        if (dir === 'down') {
          setPs5ProfileMenuIndex((i) => (i + 1) % ps5ProfileMenuActions.length);
        } else if (dir === 'up') {
          setPs5ProfileMenuIndex(
            (i) => (i - 1 + ps5ProfileMenuActions.length) % ps5ProfileMenuActions.length
          );
        }
        return;
      }
      if (isPs5Layout && isFullscreen && ps5TopFocus) {
        if (dir === 'right') {
          setPs5TopIndex((i) => Math.min(ps5TopItems.length - 1, i + 1));
        } else if (dir === 'left') {
          setPs5TopIndex((i) => Math.max(0, i - 1));
        } else if (dir === 'down') {
          setPs5TopFocus(false);
          setPs5ProfileMenuOpen(false);
        }
        return;
      }
      const enterPs5TopBar = () => {
        const targetId =
          ps5View === 'library'
            ? 'tab-library'
            : ps5View === 'trophies'
            ? 'tab-trophies'
            : ps5View === 'profile'
            ? 'profile'
            : 'tab-home';
        const idx = ps5TopItems.findIndex((item) => item.id === targetId);
        setPs5TopIndex(idx >= 0 ? idx : 0);
        setPs5HomeFocus('ribbon');
        setPs5TopFocus(true);
      };
      if (isPs5Layout && ps5View === 'profile') {
        if (dir === 'up' && isFullscreen) {
          enterPs5TopBar();
        } else if (dir === 'left' || dir === 'right') {
          const tabs: Array<'overview' | 'games' | 'shared'> = ['overview', 'games', 'shared'];
          const curIdx = tabs.indexOf(ps5ProfileTab);
          const nextIdx =
            dir === 'right'
              ? Math.min(tabs.length - 1, curIdx + 1)
              : Math.max(0, curIdx - 1);
          setPs5ProfileTab(tabs[nextIdx]);
        } else if (dir === 'down' && isUpdateBannerVisible) {
          setUpdateBannerFocus('cta');
        }
        return;
      }
      if (ps4OptionsOpen && ps4OptionsActions.length > 0) {
        if (dir === 'down') {
          setPs4OptionsIndex((i) => (i + 1) % ps4OptionsActions.length);
        } else if (dir === 'up') {
          setPs4OptionsIndex(
            (i) => (i - 1 + ps4OptionsActions.length) % ps4OptionsActions.length
          );
        }
        return;
      }
      if (isPs4Layout && ps4View === 'home') {
        if (ps4Area === 'function') {
          if (dir === 'right') {
            setPs4FuncIndex((i) => Math.min(ps4FunctionItems.length - 1, i + 1));
          } else if (dir === 'left') {
            setPs4FuncIndex((i) => Math.max(0, i - 1));
          } else if (dir === 'down') {
            setPs4Area('content');
          }
          return;
        }
        const maxIdx = filteredGames.length + 2;
        if (dir === 'right') setSelectedIndex((curr) => Math.min(maxIdx, curr + 1));
        else if (dir === 'left') setSelectedIndex((curr) => Math.max(0, curr - 1));
        else if (dir === 'up') setPs4Area('function');
        else if (dir === 'down' && isUpdateBannerVisible) setUpdateBannerFocus('cta');
        return;
      }
      if (isWishlistView) {
        if (wishlist.length === 0) {
          if (isPs5Layout && isFullscreen && dir === 'up') {
            enterPs5TopBar();
          } else if (dir === 'down' && isUpdateBannerVisible) {
            setUpdateBannerFocus('cta');
          }
          return;
        }
        const cols = isPs5Layout ? 4 : isPs4Layout ? 3 : 4;
        if (isPs5Layout && isFullscreen && dir === 'up' && selectedIndex < cols) {
          enterPs5TopBar();
          return;
        }
        setSelectedIndex((curr) => {
          if (dir === 'right') return Math.min(wishlist.length - 1, curr + 1);
          if (dir === 'left') return Math.max(0, curr - 1);
          if (dir === 'down') return Math.min(wishlist.length - 1, curr + cols);
          if (dir === 'up') return Math.max(0, curr - cols);
          return curr;
        });
        return;
      }
      if (isPs4Library) {
        if (ps4LibraryGames.length === 0) return;
        let cols = 3;
        if (ps4LibGridRef.current) {
          const template = window.getComputedStyle(ps4LibGridRef.current).gridTemplateColumns;
          const parsed = template ? template.trim().split(/\s+/).filter(Boolean).length : 0;
          cols = parsed > 0 ? parsed : 3;
        }
        setSelectedIndex((curr) => {
          if (dir === 'right') return Math.min(ps4LibraryGames.length - 1, curr + 1);
          if (dir === 'left') return Math.max(0, curr - 1);
          if (dir === 'down') return Math.min(ps4LibraryGames.length - 1, curr + cols);
          if (dir === 'up') return Math.max(0, curr - cols);
          return curr;
        });
        return;
      }
      if (isPs4Captures) return;
      if (isTrophiesView) {
        if (trophyDetailGameId && trophyDetailGame) {
          const count = trophyDetailGame.achievements?.length || 0;
          if (count === 0) return;
          setTrophyDetailCardIndex((curr) => {
            if (dir === 'right' || dir === 'down') return Math.min(count - 1, curr + 1);
            if (dir === 'left' || dir === 'up') return Math.max(0, curr - 1);
            return curr;
          });
          return;
        }
        if (trophyGames.length === 0) {
          if (isPs5Layout && isFullscreen && dir === 'up') {
            enterPs5TopBar();
          }
          return;
        }
        if (isPs5Layout && isFullscreen && dir === 'up' && trophySelectedIndex === 0) {
          enterPs5TopBar();
          return;
        }
        setTrophySelectedIndex((curr) => {
          if (dir === 'down' || dir === 'right') {
            return Math.min(trophyGames.length - 1, curr + 1);
          }
          if (dir === 'up' || dir === 'left') {
            return Math.max(0, curr - 1);
          }
          return curr;
        });
        return;
      }
      if (isPs5Library) {
        if (ps5LibraryGames.length === 0) {
          if (isFullscreen && dir === 'up') {
            enterPs5TopBar();
          } else if (dir === 'down' && isUpdateBannerVisible) {
            setUpdateBannerFocus('cta');
          }
          return;
        }
        let cols = 5;
        if (ps5LibGridRef.current) {
          const template = window.getComputedStyle(ps5LibGridRef.current).gridTemplateColumns;
          const parsed = template ? template.trim().split(/\s+/).filter(Boolean).length : 0;
          cols = parsed > 0 ? parsed : 5;
        }
        if (isFullscreen && dir === 'up' && selectedIndex < cols) {
          enterPs5TopBar();
          return;
        }
        setSelectedIndex((curr) => {
          if (dir === 'right') return Math.min(ps5LibraryGames.length - 1, curr + 1);
          if (dir === 'left') return Math.max(0, curr - 1);
          if (dir === 'down') return Math.min(ps5LibraryGames.length - 1, curr + cols);
          if (dir === 'up') return Math.max(0, curr - cols);
          return curr;
        });
        return;
      }
      if (isPs5Layout && ps5View === 'home') {
        if (ps5HomeFocus === 'play') {
          if (dir === 'up') {
            setPs5HomeFocus('ribbon');
          } else if (dir === 'right' && selectedGame) {
            setPs5HomeFocus('more');
          } else if (dir === 'down' && isUpdateBannerVisible) {
            setUpdateBannerFocus('cta');
          }
          return;
        }
        if (ps5HomeFocus === 'more') {
          if (dir === 'up') {
            setPs5HomeFocus('ribbon');
          } else if (dir === 'left') {
            setPs5HomeFocus('play');
          } else if (dir === 'down' && isUpdateBannerVisible) {
            setUpdateBannerFocus('cta');
          }
          return;
        }
        if (dir === 'up' && isFullscreen) {
          enterPs5TopBar();
          return;
        }
        if (dir === 'down') {
          if (selectedGame || isLibraryTileSelected || isPs5StoreTileSelected) {
            setPs5HomeFocus('play');
          } else if (isUpdateBannerVisible) {
            setUpdateBannerFocus('cta');
          }
          return;
        }
        const maxIdx = filteredGames.length + 1;
        setSelectedIndex((curr) => {
          if (dir === 'right') return Math.min(maxIdx, curr + 1);
          if (dir === 'left') return Math.max(0, curr - 1);
          return curr;
        });
        return;
      }
      if (filteredGames.length === 0) return;
      if (isConsoleRibbon) {
        const maxIdx = filteredGames.length + 1;
        setSelectedIndex((curr) => {
          if (dir === 'right') return Math.min(maxIdx, curr + 1);
          if (dir === 'left') return Math.max(0, curr - 1);
          return curr;
        });
        return;
      }
      if (isDefaultLayout) {
        let cols = 1;
        if (viewMode === 'grid') {
          if (nxGridRef.current) {
            const template = window.getComputedStyle(nxGridRef.current).gridTemplateColumns;
            const parsed = template ? template.trim().split(/\s+/).filter(Boolean).length : 0;
            cols = parsed > 0 ? parsed : 1;
          } else {
            cols = Math.max(1, Math.floor((window.innerWidth - 280) / (cardSize + 16)));
          }
        }
        setSelectedIndex((curr) => {
          if (dir === 'right') return Math.min(filteredGames.length - 1, curr + 1);
          if (dir === 'left') return Math.max(0, curr - 1);
          if (dir === 'down') return Math.min(filteredGames.length - 1, curr + cols);
          if (dir === 'up') return Math.max(0, curr - cols);
          return curr;
        });
        return;
      }
      const effectiveWidth = Math.min(window.innerWidth, 1920);
      const cols = Math.max(1, Math.floor((effectiveWidth - 48) / 186));
      setSelectedIndex((curr) => {
        if (dir === 'right') return Math.min(filteredGames.length - 1, curr + 1);
        if (dir === 'left') return Math.max(0, curr - 1);
        if (dir === 'down') return Math.min(filteredGames.length - 1, curr + cols);
        if (dir === 'up') return Math.max(0, curr - cols);
        return curr;
      });
    },
    [
      cardSize,
      filteredGames.length,
      homeMenuOpen,
      introPlaying,
      isConsoleRibbon,
      isDefaultLayout,
      isFullscreen,
      isLibraryTileSelected,
      isPs4Captures,
      isPs4Layout,
      isPs4Library,
      isPs5Layout,
      isPs5Library,
      isPs5StoreTileSelected,
      isTrophiesView,
      isUpdateBannerVisible,
      isWishlistView,
      modalOpen,
      ps4Area,
      ps4FunctionItems.length,
      ps4LibraryFilter,
      ps4LibraryGames.length,
      ps4OptionsActions.length,
      ps4OptionsOpen,
      ps4View,
      ps5HomeFocus,
      ps5LibraryGames.length,
      ps5LibraryTab,
      ps5MoreMenuActions.length,
      ps5MoreMenuOpen,
      ps5ProfileMenuActions.length,
      ps5ProfileMenuOpen,
      ps5ProfileTab,
      ps5TopFocus,
      ps5TopItems,
      ps5View,
      quickMenuOpen,
      scanModalOpen,
      selectedGame,
      selectedIndex,
      steamModalOpen,
      storeModalId,
      controllerModalOpen,
      trophyDetailGame,
      trophyDetailGameId,
      trophyGames.length,
      trophySelectedIndex,
      updateBannerFocus,
      updateModalOpen,
      viewMode,
      wishlist.length,
    ]
  );

  const handleSwitchTab = useCallback(
    (delta: -1 | 1) => {
      setUpdateBannerFocus(null);
      if (isPs5Layout) {
        setPs5TopFocus(false);
        setPs5HomeFocus('ribbon');
        if (ps5View === 'library') {
          const libOrder: Array<'collection' | 'recent' | 'wishlist'> = [
            'collection',
            'recent',
            'wishlist',
          ];
          const cur = libOrder.indexOf(ps5LibraryTab);
          const next = cur + delta;
          if (next >= 0 && next < libOrder.length) {
            setPs5LibraryTab(libOrder[next]);
            setSelectedIndex(0);
            return;
          }
        }
        const idx = PS5_VIEWS.indexOf(ps5View);
        const nextIdx = (idx + delta + PS5_VIEWS.length) % PS5_VIEWS.length;
        const nextView = PS5_VIEWS[nextIdx];
        if (nextView === 'library') {
          setPs5LibraryTab(delta > 0 ? 'collection' : 'wishlist');
        }
        setPs5View(nextView);
        setSelectedIndex(0);
        return;
      }
      if (isPs4Layout) {
        if (ps4View === 'library') {
          const libOrder: Array<'all' | 'recent' | 'wishlist'> = [
            'all',
            'recent',
            'wishlist',
          ];
          const cur = libOrder.indexOf(ps4LibraryFilter);
          const next = cur + delta;
          if (next >= 0 && next < libOrder.length) {
            setPs4LibraryFilter(libOrder[next]);
            setSelectedIndex(0);
            return;
          }
        }
        setPs4Area('content');
        setPs4OptionsOpen(false);
        setPs4View((curr) => {
          const idx = PS4_VIEWS.indexOf(curr);
          const next = (idx + delta + PS4_VIEWS.length) % PS4_VIEWS.length;
          return PS4_VIEWS[next];
        });
        setSelectedIndex(0);
        return;
      }
      if (isDefaultLayout) {
        setSidebarFilter((curr) => {
          const baseIdx = DEFAULT_SIDEBAR_ORDER.indexOf(
            curr === 'running' ? 'all' : curr
          );
          const next =
            (baseIdx + delta + DEFAULT_SIDEBAR_ORDER.length) % DEFAULT_SIDEBAR_ORDER.length;
          return DEFAULT_SIDEBAR_ORDER[next];
        });
        return;
      }
      setLibraryTab((curr) => {
        const idx = LIBRARY_TABS.indexOf(curr);
        const next = (idx + delta + LIBRARY_TABS.length) % LIBRARY_TABS.length;
        return LIBRARY_TABS[next];
      });
    },
    [isDefaultLayout, isPs4Layout, isPs5Layout, ps4LibraryFilter, ps4View, ps5LibraryTab, ps5View]
  );

  const handleNavAction = useCallback(
    (action: string) => {
      if (introPlaying) {
        if (action === 'confirm' || action === 'back' || action === 'home') {
          setIntroPlaying(false);
        }
        return;
      }
      if (action === 'home') {
        toggleHomeMenu();
        return;
      }
      if (controllerModalOpen && controllerModalNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back' ||
          action === 'prev_tab' ||
          action === 'next_tab'
        ) {
          controllerModalNavRef.current(action);
        }
        return;
      }
      if (quickMenuOpen && quickMenuNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back'
        ) {
          quickMenuNavRef.current(action);
        }
        return;
      }
      if (updateModalOpen && updateModalNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back' ||
          action === 'scroll_up' ||
          action === 'scroll_down'
        ) {
          updateModalNavRef.current(action);
        }
        return;
      }
      if (homeMenuOpen && homeMenuNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back' ||
          action === 'prev_tab' ||
          action === 'next_tab'
        ) {
          homeMenuNavRef.current(action);
        }
        return;
      }
      if (modalOpen && gameModalNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back'
        ) {
          gameModalNavRef.current(action);
        }
        return;
      }
      if (ps4OptionsOpen) {
        if (action === 'back' || action === 'options') {
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
        } else if (action === 'up' && ps4OptionsActions.length > 0) {
          setPs4OptionsIndex((i) => (i - 1 + ps4OptionsActions.length) % ps4OptionsActions.length);
        } else if (action === 'down' && ps4OptionsActions.length > 0) {
          setPs4OptionsIndex((i) => (i + 1) % ps4OptionsActions.length);
        } else if (action === 'confirm' && ps4OptionsActions[ps4OptionsIndex]) {
          ps4OptionsActions[ps4OptionsIndex].onSelect();
        }
        return;
      }
      if (action === 'options') {
        if (!homeMenuOpen && !quickMenuOpen && !updateModalOpen && !modalOpen && !scanModalOpen && !controllerModalOpen && !steamModalOpen && storeModalId === null && !isStoreView) {
          if (isSteamDeckLayout && steamDeckNavRef.current) {
            steamDeckNavRef.current('options');
          } else if (isSwitchLayout && switchNavRef.current) {
            switchNavRef.current('options');
          } else if (isXboxLayout && xboxNavRef.current) {
            xboxNavRef.current('options');
          } else {
            const target = isTrophiesView
              ? trophyGames[trophySelectedIndex] || activeGame || selectedGame
              : activeGame || selectedGame;
            openGameOptions(target);
          }
        }
        return;
      }
      if (ondaPixelOpen && ondaPixelNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back' ||
          action === 'edit' ||
          action === 'metadata' ||
          action === 'prev_tab' ||
          action === 'next_tab'
        ) {
          ondaPixelNavRef.current(action);
        }
        return;
      }
      if (isMediaView && mediaHubNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back'
        ) {
          mediaHubNavRef.current(action);
        }
        return;
      }
      if (isStoreView && storeDealsNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back' ||
          action === 'prev_tab' ||
          action === 'next_tab'
        ) {
          storeDealsNavRef.current(action);
        }
        return;
      }
      if (isSteamDeckLayout && steamDeckNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back' ||
          action === 'prev_tab' ||
          action === 'next_tab' ||
          action === 'edit' ||
          action === 'metadata'
        ) {
          steamDeckNavRef.current(action);
        }
        return;
      }
      if (isSwitchLayout && switchNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back' ||
          action === 'prev_tab' ||
          action === 'next_tab' ||
          action === 'edit' ||
          action === 'metadata'
        ) {
          switchNavRef.current(action);
        }
        return;
      }
      if (isXboxLayout && xboxNavRef.current) {
        if (
          action === 'up' ||
          action === 'down' ||
          action === 'left' ||
          action === 'right' ||
          action === 'confirm' ||
          action === 'back' ||
          action === 'prev_tab' ||
          action === 'next_tab' ||
          action === 'edit' ||
          action === 'metadata'
        ) {
          xboxNavRef.current(action);
        }
        return;
      }
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
        navigateGrid(action);
        return;
      }
      if (action === 'prev_tab') {
        if (!homeMenuOpen && !modalOpen && !scanModalOpen && !controllerModalOpen) {
          handleSwitchTab(-1);
        }
        return;
      }
      if (action === 'next_tab') {
        if (!homeMenuOpen && !modalOpen && !scanModalOpen && !controllerModalOpen) {
          handleSwitchTab(1);
        }
        return;
      }
      if (action === 'confirm') {
        if (!modalOpen && !scanModalOpen && !controllerModalOpen && !steamModalOpen) {
          if (updateBannerFocus !== null) {
            if (updateBannerFocus === 'cta') {
              setUpdateBannerFocus(null);
              handleOpenUpdateModal();
            } else {
              setUpdateBannerFocus(null);
              handleDismissUpdateBanner();
            }
            return;
          }
          if (ps5ProfileMenuOpen && ps5ProfileMenuActions[ps5ProfileMenuIndex]) {
            ps5ProfileMenuActions[ps5ProfileMenuIndex].onSelect();
            return;
          }
          if (ps5MoreMenuOpen && ps5MoreMenuActions[ps5MoreMenuIndex]) {
            const act = ps5MoreMenuActions[ps5MoreMenuIndex];
            if (!act.disabled) act.onSelect();
            return;
          }
          if (isPs5Layout && isFullscreen && ps5TopFocus && ps5TopItems[ps5TopIndex]) {
            ps5TopItems[ps5TopIndex].action();
            return;
          }
          if (ps4OptionsOpen && ps4OptionsActions[ps4OptionsIndex]) {
            ps4OptionsActions[ps4OptionsIndex].onSelect();
            return;
          }
          if (isPs5Layout && ps5View === 'home' && ps5HomeFocus === 'more') {
            if (selectedGame) {
              setPs5MoreMenuIndex(0);
              setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
              setPs5MoreMenuOpen((v) => !v);
            }
            return;
          }
          if (isPs5Layout && ps5View === 'home' && ps5HomeFocus === 'play') {
            if (isPs5StoreTileSelected) {
              navigateToStore(null);
            } else if (isLibraryTileSelected) {
              setPs5View('library');
              setSelectedIndex(0);
              setPs5HomeFocus('ribbon');
            } else if (selectedGame) {
              handleLaunchOrStop(selectedGame);
            }
            return;
          }
          if (isPs4Layout && ps4View === 'home') {
            if (ps4Area === 'function') {
              ps4FunctionItems[ps4FuncIndex]?.action();
              return;
            }
            if (isPs4CapturesTileSelected) {
              setPs4View('captures');
              return;
            }
            if (isPs4LibraryTileSelected) {
              setPs4View('library');
              setSelectedIndex(0);
              return;
            }
            if (isPs4StoreTileSelected) {
              navigateToStore(null);
              return;
            }
            if (selectedGame) {
              handleLaunchOrStop(selectedGame);
            }
            return;
          }
          if (isWishlistView) {
            if (wishlist.length === 0) {
              navigateToStore(null);
              return;
            }
            const item = wishlist[selectedIndex];
            if (item) handleOpenWishlistItemInStore(item);
            return;
          }
          if (isPs4Library) {
            const target = ps4LibraryGames[selectedIndex];
            if (target) handleLaunchOrStop(target);
            return;
          }
          if (isTrophiesView) {
            if (!trophyDetailGameId) {
              const target = trophyGames[trophySelectedIndex];
              if (target) {
                setTrophyDetailGameId(target.id);
                setTrophyDetailCardIndex(0);
              }
            }
            return;
          }
          if (isPs5Library) {
            const target = ps5LibraryGames[selectedIndex];
            if (target) handleLaunchOrStop(target);
            return;
          }
          if (isPs5StoreTileSelected) {
            navigateToStore(null);
            return;
          }
          if (isLibraryTileSelected) {
            setPs5View('library');
            setSelectedIndex(0);
            return;
          }
          if (selectedGame) {
            handleLaunchOrStop(selectedGame);
          }
        }
        return;
      }
      if (action === 'back') {
        if (launchingGame) {
          dismissLaunchSplash();
          return;
        }
        if (updateBannerFocus !== null) {
          setUpdateBannerFocus(null);
          return;
        }
        if (ps4OptionsOpen) {
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          return;
        }
        if (ps5ProfileMenuOpen) {
          setPs5ProfileMenuOpen(false);
          return;
        }
        if (isPs5Layout && isFullscreen && ps5TopFocus) {
          setPs5TopFocus(false);
          return;
        }
        if (ps5MoreMenuOpen) {
          setPs5MoreMenuOpen(false);
          setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
          return;
        }
        if (isPs5Layout && ps5View === 'home' && ps5HomeFocus !== 'ribbon') {
          setPs5HomeFocus('ribbon');
          return;
        }
        if (ps5SearchOpen) {
          setPs5SearchOpen(false);
          return;
        }
        if (homeMenuOpen) {
          setHomeMenuOpen(false);
          return;
        }
        if (storeModalId !== null) {
          setStoreModalId(null);
          return;
        }
        if (steamModalOpen) {
          CancelSteamLogin().catch(() => {});
          setSteamModalOpen(false);
          return;
        }
        if (controllerModalOpen) {
          setControllerModalOpen(false);
          return;
        }
        if (scanModalOpen) {
          setScanModalOpen(false);
          return;
        }
        if (modalOpen) {
          setModalOpen(false);
          return;
        }
        if (isPs4Layout && ps4View === 'home' && ps4Area === 'function') {
          setPs4Area('content');
          return;
        }
        if (isPs4Library || isPs4Captures) {
          setPs4View('home');
          setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
          return;
        }
        if (isPs5Layout && ps5View === 'profile') {
          setPs5View('home');
          setSelectedIndex(0);
          return;
        }
        if (isWishlistView) {
          if (isDefaultLayout) {
            setSidebarFilter('all');
          } else if (isPs5Layout) {
            setPs5LibraryTab('collection');
          } else if (isPs4Layout) {
            setPs4LibraryFilter('all');
          } else {
            setLibraryTab('all');
          }
          setSelectedIndex(0);
          return;
        }
        if (isCapturesView) {
          setSidebarFilter('all');
          setSelectedIndex(0);
          return;
        }
        if (isTrophiesView) {
          if (trophyDetailGameId) {
            setTrophyDetailGameId(null);
            setTrophyDetailCardIndex(0);
            return;
          }
          if (isDefaultLayout) {
            setSidebarFilter('all');
            setSelectedIndex(0);
          } else if (isPs5Layout) {
            setPs5View('home');
            setSelectedIndex(0);
          } else if (isPs4Layout) {
            setPs4View('home');
            setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
          } else {
            setLibraryTab('all');
            setSelectedIndex(0);
          }
          return;
        }
        if (isPs5Library) {
          setPs5View('home');
          setSelectedIndex(0);
        }
        return;
      }
      if (action === 'edit') {
        if (!homeMenuOpen && !modalOpen && !scanModalOpen && !controllerModalOpen) {
          if (isWishlistView) {
            const item = wishlist[selectedIndex];
            if (item) handleRemoveFromWishlist(item.id);
            return;
          }
          if (isPs4Layout && !isTrophiesView && selectedGame) {
            setPs4OptionsIndex(0);
            setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
            setPs4OptionsOpen(true);
            return;
          }
          const target = isTrophiesView ? trophyGames[trophySelectedIndex] : selectedGame;
          if (target) {
            setEditingGame(target);
            setModalOpen(true);
          }
        }
        return;
      }
      if (action === 'metadata') {
        if (!homeMenuOpen && !modalOpen && !scanModalOpen && !controllerModalOpen) {
          const target = isTrophiesView ? trophyGames[trophySelectedIndex] : selectedGame;
          if (target) {
            handleAutoFetchMetadata(target);
          }
        }
      }
    },
    [
      dismissLaunchSplash,
      filteredGames.length,
      homeMenuOpen,
      introPlaying,
      isCapturesView,
      isDefaultLayout,
      isFullscreen,
      isLibraryTileSelected,
      isPs4Captures,
      isPs4CapturesTileSelected,
      isPs4Layout,
      isPs4Library,
      isPs4LibraryTileSelected,
      isPs5Layout,
      isPs5Library,
      isMediaView,
      isStoreView,
      isTrophiesView,
      isWishlistView,
      ondaPixelOpen,
      handleOpenWishlistItemInStore,
      handleRemoveFromWishlist,
      wishlist,
      launchingGame,
      modalOpen,
      ps4Area,
      ps4FuncIndex,
      ps4FunctionItems,
      ps4LibraryGames,
      ps4OptionsActions,
      ps4OptionsIndex,
      ps4OptionsOpen,
      ps4View,
      ps5LibraryGames,
      ps5MoreMenuActions,
      ps5MoreMenuIndex,
      ps5MoreMenuOpen,
      ps5HomeFocus,
      ps5ProfileMenuActions,
      ps5ProfileMenuIndex,
      ps5ProfileMenuOpen,
      ps5SearchOpen,
      ps5TopFocus,
      ps5TopIndex,
      ps5TopItems,
      ps5View,
      quickMenuOpen,
      scanModalOpen,
      steamModalOpen,
      storeModalId,
      controllerModalOpen,
      selectedGame,
      selectedIndex,
      trophyDetailGameId,
      trophyGames,
      trophySelectedIndex,
      updateBannerFocus,
      updateModalOpen,
      handleAutoFetchMetadata,
      handleDismissUpdateBanner,
      handleLaunchOrStop,
      handleOpenUpdateModal,
      handleSwitchTab,
      isPs5StoreTileSelected,
      navigateGrid,
      navigateToStore,
      openGameOptions,
      toggleHomeMenu,
    ]
  );

  useEffect(() => {
    navHandlerRef.current = handleNavAction;
  }, [handleNavAction]);

  const controllers = useGamepad({
    onNavigate: (dir) => {
      if (!sidecarAvailable) {
        setInputMode('xbox');
        if (introPlayingRef.current) return;
        if (!ondaPlayerActiveRef.current) playSfxRef.current('nav');
        handleNavAction(dir);
      }
    },
    onConfirm: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) {
        setIntroPlaying(false);
        return;
      }
      if (!ondaPlayerActiveRef.current) playSfxRef.current('confirm');
      handleNavAction('confirm');
    },
    onBack: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) {
        setIntroPlaying(false);
        return;
      }
      if (!ondaPlayerActiveRef.current) playSfxRef.current('back');
      handleNavAction('back');
    },
    onEdit: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) return;
      handleNavAction('edit');
    },
    onMetadata: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) return;
      handleNavAction('metadata');
    },
    onHome: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) {
        setIntroPlaying(false);
        return;
      }
      playSfxRef.current('home');
      toggleHomeMenu();
    },
    onPrevTab: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) return;
      playSfxRef.current('tab');
      handleNavAction('prev_tab');
    },
    onNextTab: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) return;
      playSfxRef.current('tab');
      handleNavAction('next_tab');
    },
    onOptions: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) return;
      playSfxRef.current('tab');
      handleNavAction('options');
    },
    onScroll: (dir) => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      if (introPlayingRef.current) return;
      handleNavAction(dir === 'up' ? 'scroll_up' : 'scroll_down');
    },
  }, !sidecarAvailable && !isLowPowerGameMode);

  useEffect(() => {
    if (isFullscreen || introPlaying) {
      setCursorAutoHidden(true);
    } else {
      setCursorAutoHidden(false);
    }
  }, [isFullscreen, introPlaying]);

  useEffect(() => {
    if (inputMode !== 'keyboard') {
      setCursorAutoHidden(true);
    }
  }, [inputMode]);

  useEffect(() => {
    const shouldHide =
      inputMode !== 'keyboard' || introPlaying || cursorAutoHidden;
    document.documentElement.classList.toggle('cursor-hidden', shouldHide);
    return () => {
      document.documentElement.classList.remove('cursor-hidden');
    };
  }, [inputMode, introPlaying, cursorAutoHidden]);

  useEffect(() => {
    const revealCursor = () => {
      setInputMode('keyboard');
      setCursorAutoHidden(false);
    };
    const onMouseMove = (e: MouseEvent) => {
      const last = lastMousePosRef.current;
      if (!last) {
        lastMousePosRef.current = { x: e.clientX, y: e.clientY };
        return;
      }
      if (Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 8) {
        lastMousePosRef.current = { x: e.clientX, y: e.clientY };
        revealCursor();
      }
    };
    window.addEventListener('mousedown', revealCursor);
    window.addEventListener('wheel', revealCursor, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousedown', revealCursor);
      window.removeEventListener('wheel', revealCursor);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      setInputMode('keyboard');
      if (introPlaying) return;
      const targetEl = e.target as HTMLElement | null;
      const isTyping =
        targetEl?.tagName === 'INPUT' ||
        targetEl?.tagName === 'TEXTAREA' ||
        targetEl?.isContentEditable;
      if (!isTyping) {
        if (
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight'
        ) {
          playSfxRef.current('nav');
        } else if (e.key === 'Tab' && !e.repeat) {
          playSfxRef.current('tab');
        } else if (e.key === 'Enter' && !e.repeat) {
          playSfxRef.current('confirm');
        }
      }
      if (e.key === 'F11') {
        e.preventDefault();
        if (!e.repeat) {
          handleToggleFullscreen();
        }
        return;
      }
      if (!isTyping && (e.key === 'o' || e.key === 'O' || e.key === 'ContextMenu') && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
        e.preventDefault();
        handleNavAction('options');
        return;
      }
      if (isSteamDeckLayout && !isStoreView && !ps4OptionsOpen && !homeMenuOpen && !quickMenuOpen && !updateModalOpen && !modalOpen && !scanModalOpen && !controllerModalOpen && !steamModalOpen && storeModalId === null && !isTyping && steamDeckNavRef.current) {
        if (e.key === 'ArrowRight') { e.preventDefault(); steamDeckNavRef.current('right'); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); steamDeckNavRef.current('left'); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); steamDeckNavRef.current('down'); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); steamDeckNavRef.current('up'); return; }
        if (e.key === 'Enter') { e.preventDefault(); steamDeckNavRef.current('confirm'); return; }
        if (e.key === 'Escape') { e.preventDefault(); steamDeckNavRef.current('back'); return; }
        if (e.key === 'Tab') { e.preventDefault(); steamDeckNavRef.current(e.shiftKey ? 'prev_tab' : 'next_tab'); return; }
      }
      if (isSwitchLayout && !isStoreView && !ps4OptionsOpen && !homeMenuOpen && !quickMenuOpen && !updateModalOpen && !modalOpen && !scanModalOpen && !controllerModalOpen && !steamModalOpen && storeModalId === null && !isTyping && switchNavRef.current) {
        if (e.key === 'ArrowRight') { e.preventDefault(); switchNavRef.current('right'); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); switchNavRef.current('left'); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); switchNavRef.current('down'); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); switchNavRef.current('up'); return; }
        if (e.key === 'Enter') { e.preventDefault(); switchNavRef.current('confirm'); return; }
        if (e.key === 'Escape') { e.preventDefault(); switchNavRef.current('back'); return; }
        if (e.key === 'Tab') { e.preventDefault(); switchNavRef.current(e.shiftKey ? 'prev_tab' : 'next_tab'); return; }
      }
      if (isXboxLayout && !isStoreView && !ps4OptionsOpen && !homeMenuOpen && !quickMenuOpen && !updateModalOpen && !modalOpen && !scanModalOpen && !controllerModalOpen && !steamModalOpen && storeModalId === null && !isTyping && xboxNavRef.current) {
        if (e.key === 'ArrowRight') { e.preventDefault(); xboxNavRef.current('right'); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); xboxNavRef.current('left'); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); xboxNavRef.current('down'); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); xboxNavRef.current('up'); return; }
        if (e.key === 'Enter') { e.preventDefault(); xboxNavRef.current('confirm'); return; }
        if (e.key === 'Escape') { e.preventDefault(); xboxNavRef.current('back'); return; }
        if (e.key === 'Tab') { e.preventDefault(); xboxNavRef.current(e.shiftKey ? 'prev_tab' : 'next_tab'); return; }
      }
      if (e.key === 'Escape') {
        playSfxRef.current('back');
        if (storeModalId !== null) {
          setStoreModalId(null);
          return;
        }
        if (steamModalOpen) {
          CancelSteamLogin().catch(() => {});
          setSteamModalOpen(false);
          return;
        }
        if (launchingGame) {
          dismissLaunchSplash();
          return;
        }
        if (updateBannerFocus !== null) {
          setUpdateBannerFocus(null);
          return;
        }
        if (ps4OptionsOpen) {
          setPs4OptionsOpen(false);
          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          return;
        }
        if (ps4Area === 'function' && isPs4Layout && ps4View === 'home') {
          setPs4Area('content');
          return;
        }
        if (ps5ProfileMenuOpen) {
          setPs5ProfileMenuOpen(false);
          return;
        }
        if (isPs5Layout && isFullscreen && ps5TopFocus) {
          setPs5TopFocus(false);
          return;
        }
        if (ps5MoreMenuOpen) {
          setPs5MoreMenuOpen(false);
          setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
          return;
        }
        if (isPs5Layout && ps5View === 'home' && ps5HomeFocus !== 'ribbon') {
          setPs5HomeFocus('ribbon');
          return;
        }
        if (ps5SearchOpen) {
          setPs5SearchOpen(false);
          return;
        }
        if (isTrophiesView && trophyDetailGameId) {
          setTrophyDetailGameId(null);
          setTrophyDetailCardIndex(0);
          return;
        }
        if (!homeMenuOpen && !modalOpen && !scanModalOpen && !controllerModalOpen) {
          if (isTrophiesView) {
            if (isDefaultLayout) {
              setSidebarFilter('all');
              setSelectedIndex(0);
            } else if (isPs5Layout) {
              setPs5View('home');
              setSelectedIndex(0);
            } else if (isPs4Layout) {
              setPs4View('home');
              setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
            } else {
              setLibraryTab('all');
              setSelectedIndex(0);
            }
            return;
          }
          if (isPs4Library || isPs4Captures) {
            setPs4View('home');
            setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
            return;
          }
          if (isPs5Library || (isPs5Layout && ps5View === 'profile')) {
            setPs5View('home');
            setSelectedIndex(0);
            return;
          }
          if (isWishlistView) {
          if (isDefaultLayout) {
            setSidebarFilter('all');
          } else if (isPs5Layout) {
            setPs5LibraryTab('collection');
          } else if (isPs4Layout) {
            setPs4LibraryFilter('all');
          } else {
            setLibraryTab('all');
          }
          setSelectedIndex(0);
          return;
        }
        if (isCapturesView) {
            setSidebarFilter('all');
            setSelectedIndex(0);
            return;
          }
        }
      }
      if (e.key === 'Home') {
        e.preventDefault();
        if (e.shiftKey) {
          setHomeMenuOpen(false);
          setQuickMenuOpen((prev) => !prev);
        } else {
          toggleHomeMenu();
        }
        return;
      }
      if (updateModalOpen) {
        if (updateModalNavRef.current) {
          if (e.key === 'Escape' || e.key === 'Backspace') {
            e.preventDefault();
            updateModalNavRef.current('back');
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            updateModalNavRef.current('down');
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            updateModalNavRef.current('up');
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            updateModalNavRef.current('left');
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            updateModalNavRef.current('right');
          } else if (e.key === 'PageDown') {
            e.preventDefault();
            updateModalNavRef.current('scroll_down');
          } else if (e.key === 'PageUp') {
            e.preventDefault();
            updateModalNavRef.current('scroll_up');
          } else if (e.key === 'Enter') {
            e.preventDefault();
            updateModalNavRef.current('confirm');
          }
        } else if (e.key === 'Escape' && !downloadingUpdate) {
          setUpdateModalOpen(false);
        }
        return;
      }
      if (quickMenuOpen) {
        if (quickMenuNavRef.current) {
          if (e.key === 'Escape' || e.key === 'Backspace') {
            e.preventDefault();
            quickMenuNavRef.current('back');
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            quickMenuNavRef.current('down');
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            quickMenuNavRef.current('up');
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            quickMenuNavRef.current('left');
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            quickMenuNavRef.current('right');
          } else if (e.key === 'Enter') {
            e.preventDefault();
            quickMenuNavRef.current('confirm');
          }
        } else if (e.key === 'Escape') {
          setQuickMenuOpen(false);
        }
        return;
      }
      if (homeMenuOpen) {
        if (homeMenuNavRef.current) {
          if (e.key === 'Escape' || e.key === 'Backspace') {
            e.preventDefault();
            homeMenuNavRef.current('back');
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            homeMenuNavRef.current('down');
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            homeMenuNavRef.current('up');
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            homeMenuNavRef.current('left');
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            homeMenuNavRef.current('right');
          } else if (e.key === 'Enter') {
            e.preventDefault();
            homeMenuNavRef.current('confirm');
          } else if (e.key === 'Tab') {
            e.preventDefault();
            homeMenuNavRef.current(e.shiftKey ? 'prev_tab' : 'next_tab');
          }
        } else if (e.key === 'Escape') {
          setHomeMenuOpen(false);
        }
        return;
      }
      if (controllerModalOpen) {
        if (e.key === 'Escape') setControllerModalOpen(false);
        return;
      }
      if (scanModalOpen) {
        if (e.key === 'Escape') setScanModalOpen(false);
        return;
      }
      if (modalOpen) {
        if (e.key === 'Escape') setModalOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (ondaPixelOpen && ondaPixelNavRef.current) {
        if (e.key === 'Escape') {
          e.preventDefault();
          ondaPixelNavRef.current('back');
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          ondaPixelNavRef.current(e.shiftKey ? 'prev_tab' : 'next_tab');
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          ondaPixelNavRef.current('right');
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          ondaPixelNavRef.current('left');
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          ondaPixelNavRef.current('down');
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          ondaPixelNavRef.current('up');
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          ondaPixelNavRef.current('confirm');
          return;
        }
      }
      if (isMediaView && mediaHubNavRef.current) {
        if (e.key === 'Escape') {
          e.preventDefault();
          mediaHubNavRef.current('back');
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          mediaHubNavRef.current('right');
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          mediaHubNavRef.current('left');
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          mediaHubNavRef.current('down');
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          mediaHubNavRef.current('up');
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          mediaHubNavRef.current('confirm');
          return;
        }
      }
      if (isStoreView && storeDealsNavRef.current) {
        if (e.key === 'Tab') {
          e.preventDefault();
          storeDealsNavRef.current(e.shiftKey ? 'prev_tab' : 'next_tab');
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          storeDealsNavRef.current('back');
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          storeDealsNavRef.current('right');
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          storeDealsNavRef.current('left');
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          storeDealsNavRef.current('down');
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          storeDealsNavRef.current('up');
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          storeDealsNavRef.current('confirm');
          return;
        }
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        handleSwitchTab(e.shiftKey ? -1 : 1);
        return;
      }
      if (e.key === 'ArrowRight') navigateGrid('right');
      else if (e.key === 'ArrowLeft') navigateGrid('left');
      else if (e.key === 'ArrowDown') navigateGrid('down');
      else if (e.key === 'ArrowUp') navigateGrid('up');
      else if (e.key === 'Enter') {
        if (updateBannerFocus !== null) {
          if (updateBannerFocus === 'cta') {
            setUpdateBannerFocus(null);
            handleOpenUpdateModal();
          } else {
            setUpdateBannerFocus(null);
            handleDismissUpdateBanner();
          }
          return;
        }
        if (ps5ProfileMenuOpen && ps5ProfileMenuActions[ps5ProfileMenuIndex]) {
          ps5ProfileMenuActions[ps5ProfileMenuIndex].onSelect();
          return;
        }
        if (ps5MoreMenuOpen && ps5MoreMenuActions[ps5MoreMenuIndex]) {
          const act = ps5MoreMenuActions[ps5MoreMenuIndex];
          if (!act.disabled) act.onSelect();
          return;
        }
        if (isPs5Layout && isFullscreen && ps5TopFocus && ps5TopItems[ps5TopIndex]) {
          ps5TopItems[ps5TopIndex].action();
          return;
        }
        if (ps4OptionsOpen && ps4OptionsActions[ps4OptionsIndex]) {
          ps4OptionsActions[ps4OptionsIndex].onSelect();
          return;
        }
        if (isPs5Layout && ps5View === 'home' && ps5HomeFocus === 'more') {
          if (selectedGame) {
            setPs5MoreMenuIndex(0);
            setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
            setPs5MoreMenuOpen((v) => !v);
          }
          return;
        }
        if (isPs5Layout && ps5View === 'home' && ps5HomeFocus === 'play') {
          if (isPs5StoreTileSelected) {
            navigateToStore(null);
          } else if (isLibraryTileSelected) {
            setPs5View('library');
            setSelectedIndex(0);
            setPs5HomeFocus('ribbon');
          } else if (selectedGame) {
            handleLaunchOrStop(selectedGame);
          }
          return;
        }
        if (isWishlistView) {
          if (wishlist.length === 0) {
            navigateToStore(null);
            return;
          }
          const item = wishlist[selectedIndex];
          if (item) handleOpenWishlistItemInStore(item);
          return;
        }
        if (isPs4Layout && ps4View === 'home') {
          if (ps4Area === 'function') {
            ps4FunctionItems[ps4FuncIndex]?.action();
            return;
          }
          if (isPs4CapturesTileSelected) {
            setPs4View('captures');
            return;
          }
          if (isPs4LibraryTileSelected) {
            setPs4View('library');
            setSelectedIndex(0);
            return;
          }
          if (isPs4StoreTileSelected) {
            navigateToStore(null);
            return;
          }
          if (selectedGame) handleLaunchOrStop(selectedGame);
          return;
        }
        if (isPs5StoreTileSelected) {
          navigateToStore(null);
          return;
        }
        if (isLibraryTileSelected) {
          setPs5View('library');
          setSelectedIndex(0);
          return;
        }
        if (isPs4Library) {
          const target = ps4LibraryGames[selectedIndex];
          if (target) handleLaunchOrStop(target);
          return;
        }
        if (isTrophiesView) {
          if (!trophyDetailGameId) {
            const target = trophyGames[trophySelectedIndex];
            if (target) {
              setTrophyDetailGameId(target.id);
              setTrophyDetailCardIndex(0);
            }
          }
          return;
        }
        const target = isPs5Library
          ? ps5LibraryGames[selectedIndex]
          : selectedGame;
        if (target) handleLaunchOrStop(target);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    dismissLaunchSplash,
    filteredGames.length,
    homeMenuOpen,
    introPlaying,
    isCapturesView,
    isDefaultLayout,
    isFullscreen,
    isPs4Captures,
    isPs4CapturesTileSelected,
    isPs4Layout,
    isPs4Library,
    isPs4LibraryTileSelected,
    isPs5Layout,
    isPs5Library,
    isMediaView,
    isStoreView,
    isTrophiesView,
    ondaPixelOpen,
    launchingGame,
    modalOpen,
    ps4Area,
    ps4FuncIndex,
    ps4FunctionItems,
    ps4LibraryGames,
    ps4OptionsActions,
    ps4OptionsIndex,
    ps4OptionsOpen,
    ps4View,
    ps5LibraryGames,
    ps5MoreMenuActions,
    ps5MoreMenuIndex,
    ps5MoreMenuOpen,
    ps5HomeFocus,
    ps5ProfileMenuActions,
    ps5ProfileMenuIndex,
    ps5ProfileMenuOpen,
    ps5SearchOpen,
    ps5TopFocus,
    ps5TopIndex,
    ps5TopItems,
    ps5View,
    quickMenuOpen,
    updateBannerFocus,
    updateModalOpen,
    scanModalOpen,
    steamModalOpen,
    storeModalId,
    controllerModalOpen,
    navigateGrid,
    selectedGame,
    selectedIndex,
    trophyDetailGameId,
    trophyGames,
    trophySelectedIndex,
    wishlist,
    isWishlistView,
    isLibraryTileSelected,
    isPs5StoreTileSelected,
    handleDismissUpdateBanner,
    handleLaunchOrStop,
    handleOpenUpdateModal,
    handleOpenWishlistItemInStore,
    handleSwitchTab,
    handleToggleFullscreen,
    navigateToStore,
    openGameOptions,
    toggleHomeMenu,
  ]);

  const handleSaveGame = async (input: GameInput, id?: string, selectedAppId?: number) => {
    const payload = libraryModels.GameInput.createFrom(input);
    if (id) {
      await UpdateGame(id, payload);
      showToast('Jogo atualizado.');
    } else {
      const created = (await AddGame(payload)) as Game | undefined;
      if (selectedAppId && selectedAppId > 0 && created?.id) {
        try {
          await ApplyMetadataByAppID(created.id, selectedAppId);
        } catch {
          // Keep the newly added game even if metadata fetch fails.
        }
      }
      showToast('Jogo adicionado à biblioteca!');
    }
    const [list, archivedList] = await Promise.all([
      GetGames(),
      GetArchivedGames().catch(() => []),
    ]);
    setGames((list as Game[]) || []);
    setArchivedGames((archivedList as Game[]) || []);
  };

  const handleDeleteGame = async (id: string) => {
    await DeleteGame(id);
    const [list, archivedList] = await Promise.all([
      GetGames(),
      GetArchivedGames().catch(() => []),
    ]);
    setGames((list as Game[]) || []);
    setArchivedGames((archivedList as Game[]) || []);
    showToast('Jogo removido da lista (horas e troféus mantidos).');
  };

  const handleSearchOnline = useCallback(async (query: string) => {
    return (await SearchMetadata(query)) as SearchResult[];
  }, []);

  const handleApplyOnline = useCallback(
    async (gameId: string, appId: number) => {
      const updated = (await ApplyMetadataByAppID(gameId, appId)) as Game;
      setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      setEditingGame((curr) => (curr && curr.id === updated.id ? updated : curr));
      showToast(`Capa e dados atualizados: ${updated.title}`);
      return updated;
    },
    [showToast]
  );

  const primaryTelemetry = telemetry[0] || null;
  useEffect(() => {
    setHasFallbackCtrl(controllers.length > 0);
  }, [controllers.length]);

  // Show a subtle slow-dissolve notification when a controller connects or starts charging.
  useEffect(() => {
    const activeItems: Array<{ key: string; name: string; sub: string; charging: boolean }> =
      telemetry.length > 0
        ? telemetry.map((t) => ({
            key: `t:${t.name}`,
            name: t.name,
            charging: Boolean(t.isCharging),
            sub: t.isCharging
              ? `Carregando bateria · ${t.batteryPercent >= 0 ? `${t.batteryPercent}%` : 'USB'}`
              : t.batteryLabel
              ? `Conectado · ${t.batteryLabel}`
              : 'Conectado e pronto',
          }))
        : controllers.map((c) => ({
            key: `w:${c.id}`,
            name: shortenControllerName(c.id),
            charging: false,
            sub: 'Conectado e pronto',
          }));

    const nextKeys = new Set(activeItems.map((it) => it.key));
    const nextCharging = new Set(activeItems.filter((it) => it.charging).map((it) => it.key));
    const newlyConnected = activeItems.find((it) => !prevControllersKeyRef.current.has(it.key));
    const newlyCharging = activeItems.find(
      (it) =>
        it.charging &&
        prevControllersKeyRef.current.has(it.key) &&
        !prevChargingKeysRef.current.has(it.key)
    );
    prevControllersKeyRef.current = nextKeys;
    prevChargingKeysRef.current = nextCharging;

    const triggerNotice = newlyConnected || newlyCharging;
    if (triggerNotice && !isLowPowerGameMode) {
      if (controllerNoticeFadeRef.current !== null) window.clearTimeout(controllerNoticeFadeRef.current);
      if (controllerNoticeClearRef.current !== null) window.clearTimeout(controllerNoticeClearRef.current);
      setControllerNotice({
        name: triggerNotice.name,
        sub: triggerNotice.sub,
        fading: false,
        charging: triggerNotice.charging,
      });
      controllerNoticeFadeRef.current = window.setTimeout(() => {
        setControllerNotice((curr) => (curr ? { ...curr, fading: true } : null));
      }, 2600);
      controllerNoticeClearRef.current = window.setTimeout(() => {
        setControllerNotice(null);
      }, 4500);
    }
  }, [controllers, isLowPowerGameMode, telemetry]);

  useEffect(() => {
    return () => {
      if (controllerNoticeFadeRef.current !== null) window.clearTimeout(controllerNoticeFadeRef.current);
      if (controllerNoticeClearRef.current !== null) window.clearTimeout(controllerNoticeClearRef.current);
    };
  }, []);
  const selectedIsRunning = selectedGame ? runningIds.has(selectedGame.id) : false;
  const selectedLiveSeconds =
    selectedGame && selectedIsRunning && startedAtMap[selectedGame.id]
      ? Math.max(0, Math.floor((nowMs - startedAtMap[selectedGame.id]) / 1000))
      : 0;
  const wishlistBackdropItem = isWishlistView ? wishlist[selectedIndex] || null : null;
  const backdropGame = isWishlistView
    ? null
    : isTrophiesView
    ? trophyDetailGame || trophyGames[trophySelectedIndex] || selectedGame
    : selectedGame;
  const selectedHeroImage = isWishlistView
    ? wishlistBackdropItem
      ? wishlistBackdropItem.heroUrl || wishlistBackdropItem.coverUrl || ''
      : ''
    : getHeroArtwork(backdropGame);
  const selectedCover = selectedGame ? getGameCover(selectedGame) : '';

  return (
    <div
      className={`app-shell ${menuTransition ? `menu-transition-${menuTransition}` : ''}`}
      data-theme={effectiveTheme}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      data-low-power={isLowPowerGameMode ? 'true' : undefined}
    >
      {isPs5Layout && (
        <div
          className={`console-bg ${isPs5Library || !selectedHeroImage ? 'is-ps5-library-bg' : ''}`}
          aria-hidden="true"
        >
          {isPs5Library ? (
            <Ps5LibraryParticles paused={isLowPowerGameMode || !isWindowFocused} />
          ) : selectedHeroImage ? (
            <img src={selectedHeroImage} alt="" />
          ) : (
            <Ps5LibraryParticles paused={isLowPowerGameMode || !isWindowFocused} />
          )}
          <div className="console-bg-scrim" />
        </div>
      )}

      {isPs4Layout && (
        <div className="ps4-flow-bg" aria-hidden="true">
          <div className="ps4-flow-wave ps4-flow-wave-1" />
          <div className="ps4-flow-wave ps4-flow-wave-2" />
          <div className="ps4-flow-wave ps4-flow-wave-3" />
        </div>
      )}

      {isDefaultLayout ? (
        <>
          <header className="nx-topbar">
            <div className="nx-topbar-left">
              <div
                className="nx-brand"
                onClick={() => {
                  setSidebarFilter('all');
                  setGenreFilter('all');
                  setSearch('');
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setSidebarFilter('all');
                    setGenreFilter('all');
                    setSearch('');
                  }
                }}
                title="Onda Pixel — Voltar para toda a biblioteca"
              >
                <img src={ondaPixelLogo} alt="Onda Pixel" className="nx-brand-logo" />
              </div>

              <nav className="nx-nav" aria-label="Navegação principal">
                <button
                  type="button"
                  className={`nx-nav-btn ${sidebarFilter === 'all' && genreFilter === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('all');
                    setGenreFilter('all');
                  }}
                >
                  BIBLIOTECA
                </button>
                <button
                  type="button"
                  className="nx-nav-btn"
                  onClick={() => navigateToStore(null)}
                >
                  LOJA
                </button>
                <button
                  type="button"
                  className="nx-nav-btn"
                  onClick={() => setMediaOpen(true)}
                >
                  MÍDIA
                </button>
                <button
                  type="button"
                  className="nx-nav-btn"
                  onClick={() => setEmulatorsModalOpen(true)}
                >
                  EMULADORES
                </button>
                <button
                  type="button"
                  className="nx-nav-btn"
                  onClick={() => setPluginsModalOpen(true)}
                >
                  PLUGINS
                </button>
              </nav>
            </div>

            <div className="nx-topbar-right">
              <label className="nx-search-wrap" aria-label="Buscar jogos">
                <svg
                  className="nx-search-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  type="search"
                  className="nx-search-input"
                  placeholder="Buscar jogos..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>

              <button
                type="button"
                className="nx-add-btn"
                onClick={() => {
                  setEditingGame(null);
                  setModalOpen(true);
                }}
              >
                <span aria-hidden="true">+</span> Adicionar
              </button>

              <button
                type="button"
                className={`nx-icon-btn notif-bell-btn ${hasNotifications ? 'has-update' : ''}`}
                onClick={handleOpenUpdateModal}
                title={
                  hasNotifications
                    ? `${unreadNotifCount} notificação(ões) pendente(s)`
                    : 'Notificações e atualizações'
                }
                aria-label={
                  hasNotifications
                    ? `Notificações — ${unreadNotifCount} pendente(s)`
                    : 'Notificações'
                }
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {hasNotifications && <span className="notif-bell-dot" aria-hidden="true" />}
              </button>

              <button
                type="button"
                className="nx-icon-btn"
                onClick={toggleHomeMenu}
                title="Configurações (Home / PS)"
                aria-label="Configurações"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>

              <button
                type="button"
                className="nx-console-mode-btn"
                onClick={handleToggleFullscreen}
                title={
                  isFullscreen
                    ? 'Voltar para o Modo Desktop completo (F11)'
                    : `Entrar no Modo Console ${getThemeDefinition(settings.theme).label} em tela cheia (F11)`
                }
              >
                {isFullscreen
                  ? 'Modo Desktop'
                  : 'Modo Console'}
              </button>

              {isFullscreen && <span className="nx-clock">{clockText}</span>}
            </div>
          </header>

          <div className="nx-workspace">
            <aside className="nx-sidebar" aria-label="Menu lateral da biblioteca">
              <div className="nx-sidebar-section">
                <div className="nx-sidebar-title">MINHA BIBLIOTECA</div>
                <button
                  type="button"
                  className={`nx-side-item ${sidebarFilter === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('all');
                    setGenreFilter('all');
                  }}
                >
                  <span className="nx-side-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="14" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                    </svg>
                  </span>
                  <span className="nx-side-label">Todos os Jogos</span>
                  <span className="nx-side-count">{libraryCounts.all}</span>
                </button>

                <button
                  type="button"
                  className={`nx-side-item ${sidebarFilter === 'trophies' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('trophies');
                    setGenreFilter('all');
                  }}
                >
                  <span className="nx-side-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                      <path d="M4 22h16" />
                      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                    </svg>
                  </span>
                  <span className="nx-side-label">Troféus</span>
                  <span className="nx-side-count">{trophyTotals.unlocked}</span>
                </button>

                <button
                  type="button"
                  className={`nx-side-item ${sidebarFilter === 'captures' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('captures');
                    setGenreFilter('all');
                  }}
                >
                  <span className="nx-side-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                      <circle cx="12" cy="13" r="4" />
                    </svg>
                  </span>
                  <span className="nx-side-label">Capturas</span>
                  <span className="nx-side-count">{captures.length}</span>
                </button>

                <button
                  type="button"
                  className={`nx-side-item ${sidebarFilter === 'wishlist' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('wishlist');
                    setGenreFilter('all');
                    setSelectedIndex(0);
                  }}
                >
                  <span className="nx-side-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                  </span>
                  <span className="nx-side-label">Lista de Desejos</span>
                  <span className="nx-side-count">{wishlist.length}</span>
                </button>
              </div>

              <div className="nx-sidebar-divider" />

              <div className="nx-sidebar-section nx-recent-section">
                <div className="nx-sidebar-title-row">
                  <span className="nx-sidebar-title">JOGADOS RECENTEMENTE</span>
                </div>

                {recentSidebarGames.length === 0 ? (
                  <p className="nx-side-empty">Adicione jogos para vê-los aqui.</p>
                ) : (
                  <div className="nx-recent-list">
                    {recentSidebarGames.map((game) => {
                      const cover = getGameCover(game);
                      const isRun = runningIds.has(game.id);
                      const isCurr = selectedGame?.id === game.id;
                      const liveSec =
                        isRun && startedAtMap[game.id]
                          ? Math.max(0, Math.floor((nowMs - startedAtMap[game.id]) / 1000))
                          : 0;
                      return (
                        <button
                          key={game.id}
                          type="button"
                          className={`nx-recent-item ${isCurr ? 'active' : ''}`}
                          onClick={() => {
                            const foundIdx = filteredGames.findIndex((g) => g.id === game.id);
                            if (foundIdx >= 0) {
                              setSelectedIndex(foundIdx);
                            } else {
                              setSidebarFilter('all');
                              setGenreFilter('all');
                              setSearch('');
                            }
                          }}
                          onDoubleClick={() => handleLaunchOrStop(game)}
                          title={`${game.title} — clique duplo para ${isRun ? 'retomar' : 'jogar'}`}
                        >
                          <div className="nx-recent-thumb">
                            {cover ? (
                              <img src={cover} alt="" />
                            ) : (
                              <span>{game.title.slice(0, 2).toUpperCase()}</span>
                            )}
                            {isRun && <span className="nx-recent-live-dot" />}
                          </div>
                          <div className="nx-recent-meta">
                            <span className="nx-recent-name">{game.title}</span>
                            <span className="nx-recent-time">
                              {isRun
                                ? `Rodando · ${formatDurationClock(liveSec)}`
                                : formatPlayTime(game.playTimeSeconds)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {bridge && (!bridge.vigemInstalled || bridge.mode === 'unavailable') && (
                <div className="nx-sidebar-footer">
                  <div className="nx-sys-card is-warn" title={bridge.message || ''}>
                    <div className="nx-sys-row">
                      <span className="nx-sys-dot warn" />
                      <div className="nx-sys-info">
                        <strong>ViGEmBus com problema</strong>
                        <small>{bridge.message || 'Driver necessário para emular controle Xbox 360'}</small>
                      </div>
                      <button
                        type="button"
                        className="nx-sys-btn"
                        onClick={handleRefreshBridge}
                        title="Reverificar driver e sidecar"
                        aria-label="Reverificar driver e sidecar"
                      >
                        ↻
                      </button>
                    </div>
                    {!bridge.vigemInstalled && (
                      <button
                        type="button"
                        className="nx-sys-install-btn"
                        onClick={handleInstallVigem}
                        disabled={installingVigem}
                      >
                        {installingVigem ? 'Instalando...' : 'Instalar ViGEmBus'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </aside>

            <main className="nx-main">
              {games.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">🕹️</div>
                  <h2>Sua biblioteca está vazia</h2>
                  <p>
                    Adicione qualquer jogo <code>.exe</code> instalado fora das lojas. Você pode
                    baixar capa, sinopse e troféus em PT-BR e ativar a emulação Xbox 360 por jogo.
                  </p>
                  <div className="empty-actions">
                    <button
                      type="button"
                      className="btn btn-primary nx-primary-grad"
                      onClick={() => {
                        setEditingGame(null);
                        setModalOpen(true);
                      }}
                    >
                      + Adicionar primeiro jogo
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleOpenScanner}
                    >
                      Escanear pasta de jogos
                    </button>
                  </div>
                </div>
              ) : sidebarFilter === 'captures' ? (
                <div className="nx-main-inner">
                  <CapturesView
                    captures={captures}
                    games={games}
                    capturing={capturing}
                    onCaptureNow={handleCaptureScreen}
                    onImportImage={handleImportCapture}
                    onCopyCapture={handleCopyCapture}
onDeleteCapture={handleDeleteCapture}
                    onOpenFolder={handleOpenCapturesFolder}
                  />
                </div>
              ) : sidebarFilter === 'wishlist' ? (
                <div className="nx-main-inner">
                  <WishlistLibraryGrid
                    theme={effectiveTheme}
                    items={wishlist}
                    selectedIndex={selectedIndex}
                    checkingPromos={checkingWishlistPromos}
                    onSelectIndex={setSelectedIndex}
                    onOpenInStore={handleOpenWishlistItemInStore}
                    onOpenOfferUrl={handleOpenStoreOffer}
                    onRemove={handleRemoveFromWishlist}
                    onCheckPromos={() => runWishlistPromoCheck({ silent: false })}
                    onExploreStore={() => navigateToStore(null)}
                  />
                </div>
              ) : sidebarFilter === 'trophies' ? (
                <div className="nx-main-inner">
                  <TrophiesView
                    games={trophyGames}
                    runningIds={runningIds}
                    selectedIndex={trophySelectedIndex}
                    fetchingMetaId={fetchingMetaId}
                    fetchingAll={fetchingAll}
                    detailGameId={trophyDetailGameId}
                    detailCardIndex={trophyDetailCardIndex}
                    onSelectIndex={setTrophySelectedIndex}
                    onOpenDetail={(id) => {
                      setTrophyDetailGameId(id);
                      setTrophyDetailCardIndex(0);
                    }}
                    onCloseDetail={() => {
                      setTrophyDetailGameId(null);
                      setTrophyDetailCardIndex(0);
                    }}
                    onSelectDetailCard={setTrophyDetailCardIndex}
                    onLaunchOrStop={handleLaunchOrStop}
                    onFetchGameMetadata={handleAutoFetchMetadata}
                    onFetchAllMetadata={handleFetchAllMetadata}
                  />
                </div>
              ) : (
                <div className="nx-main-inner">
                  {selectedGame && (() => {
                    const achTotal = selectedGame.achievementsTotal || 0;
                    const achUnlocked = selectedGame.achievementsUnlocked || 0;
                    const achPct = achTotal > 0 ? Math.round((achUnlocked / achTotal) * 100) : null;
                    const subtitleParts = [
                      ...(selectedGame.genres ? selectedGame.genres.slice(0, 3) : []),
                      ...(selectedGame.developer ? [selectedGame.developer] : []),
                      ...(selectedGame.releaseDate ? [selectedGame.releaseDate] : []),
                    ];

                    return (
                      <section className="nx-hero">
                        {selectedHeroImage && (
                          <div className="nx-hero-art" aria-hidden="true">
                            <img src={selectedHeroImage} alt="" />
                          </div>
                        )}
                        <div className="nx-hero-scrim" aria-hidden="true" />

                        <div className="nx-hero-content">
                          <div className="nx-hero-title-row">
                            <h2>{selectedGame.title}</h2>
                            {selectedIsRunning && (
                              <span className="hero-chip running">
                                ● Rodando · {formatDurationClock(selectedLiveSeconds)}
                              </span>
                            )}
                          </div>

                          <div className="nx-hero-subtitle">
                            {subtitleParts.length > 0
                              ? subtitleParts.join(' • ')
                              : 'Jogo da sua biblioteca local'}
                          </div>

                          <div className="nx-hero-actions">
                            <button
                              type="button"
                              className={`nx-play-btn ${selectedIsRunning ? 'is-running' : ''}`}
                              onClick={() => handleLaunchOrStop(selectedGame)}
                            >
                              {selectedIsRunning ? '▶ RETOMAR JOGO' : '▶ JOGAR AGORA'}
                            </button>
                            <button
                              type="button"
                              className="nx-secondary-btn"
                              onClick={() => {
                                setEditingGame(selectedGame);
                                setModalOpen(true);
                              }}
                            >
                              EDITAR
                            </button>
                          </div>

                          <div className="nx-hero-stats">
                            <div className="nx-stat">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="9" />
                                <path d="M12 7v5l3 2" />
                              </svg>
                              <div>
                                <strong>
                                  {formatPlayTime(
                                    selectedGame.playTimeSeconds + selectedLiveSeconds
                                  )}
                                </strong>
                                <span>Tempo Jogado</span>
                              </div>
                            </div>

                            <div className="nx-stat">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                                <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                                <path d="M4 22h16" />
                                <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                                <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                                <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                              </svg>
                              <div>
                                <strong>{achPct !== null ? `${achPct}%` : '—'}</strong>
                                <span>
                                  {achTotal > 0
                                    ? `Troféus (${achUnlocked}/${achTotal})`
                                    : 'Sem troféus'}
                                </span>
                              </div>
                            </div>

                            <div className="nx-stat">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="3" y="4" width="18" height="18" rx="2" />
                                <path d="M16 2v4M8 2v4M3 10h18" />
                              </svg>
                              <div>
                                <strong>
                                  {formatLastPlayed(selectedGame.lastPlayedAt, selectedIsRunning)}
                                </strong>
                                <span>Última Sessão</span>
                              </div>
                            </div>

                            <div className="nx-stat">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="2" y="6" width="20" height="12" rx="4" />
                                <path d="M6 12h4M8 10v4" />
                                <circle cx="15" cy="11" r="1" fill="currentColor" stroke="none" />
                                <circle cx="17.5" cy="13" r="1" fill="currentColor" stroke="none" />
                              </svg>
                              <div>
                                <strong>
                                  {selectedGame.emulateXInput ? 'XInput Ativo' : 'Nativo'}
                                </strong>
                                <span>Controle</span>
                              </div>
                            </div>
                          </div>

                          {selectedGame.synopsis && (
                            <p className="nx-hero-synopsis">{selectedGame.synopsis}</p>
                          )}
                        </div>
                      </section>
                    );
                  })()}

                  <section className="nx-controls-bar" aria-label="Filtros e ordenação">
                    <div className="nx-filter-pills">
                      <span className="nx-filter-label">FILTRAR:</span>
                      <button
                        type="button"
                        className={`nx-filter-pill ${
                          sidebarFilter === 'all' &&
                          genreFilter === 'all' &&
                          libraryStoreFilter === 'all' &&
                          statusFilter === 'all' &&
                          tagFilter === 'all'
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => {
                          setSidebarFilter('all');
                          setGenreFilter('all');
                          setLibraryStoreFilter('all');
                          setStatusFilter('all');
                          setTagFilter('all');
                        }}
                      >
                        Todos
                      </button>
                      {availableLibraryStores.length > 0 && (
                        <>
                          <button
                            type="button"
                            className={`nx-filter-pill ${libraryStoreFilter === 'all' ? 'active' : ''}`}
                            onClick={() => setLibraryStoreFilter('all')}
                          >
                            Todas as lojas
                          </button>
                          {availableLibraryStores.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              className={`nx-filter-pill ${libraryStoreFilter === st.id ? 'active' : ''}`}
                              onClick={() =>
                                setLibraryStoreFilter((curr) => (curr === st.id ? 'all' : st.id))
                              }
                            >
                              {st.label} ({st.count})
                            </button>
                          ))}
                        </>
                      )}
                      {topGenres.map((genre) => (
                        <button
                          key={genre}
                          type="button"
                          className={`nx-filter-pill ${genreFilter === genre ? 'active' : ''}`}
                          onClick={() =>
                            setGenreFilter((curr) => (curr === genre ? 'all' : genre))
                          }
                        >
                          {genre}
                        </button>
                      ))}
                      <select
                        className="nx-sort-select"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        aria-label="Filtrar por status de conclusão"
                      >
                        <option value="all">Status: Todos</option>
                        <option value="playing">Jogando</option>
                        <option value="backlog">Na fila</option>
                        <option value="completed">Zerado</option>
                        <option value="beaten_100">Platinado</option>
                        <option value="on_hold">Pausado</option>
                        <option value="dropped">Abandonado</option>
                        <option value="">Não iniciado</option>
                      </select>
                      {allTags.length > 0 && (
                        <select
                          className="nx-sort-select"
                          value={tagFilter}
                          onChange={(e) => setTagFilter(e.target.value)}
                          aria-label="Filtrar por tag"
                        >
                          <option value="all">Tag: Todas</option>
                          {allTags.map((t) => (
                            <option key={t} value={t}>
                              #{t}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        className={`nx-filter-pill ${batchMode ? 'active' : ''}`}
                        onClick={() => {
                          setBatchMode((prev) => {
                            if (prev) setSelectedBatchIds(new Set());
                            return !prev;
                          });
                        }}
                      >
                        {batchMode ? `Lote (${selectedBatchIds.size})` : 'Editar em lote'}
                      </button>
                    </div>

                    <div className="nx-controls-right">
                      <label className="nx-sort-wrap">
                        <span>Ordenar:</span>
                        <select
                          className="nx-sort-select"
                          value={sortBy}
                          onChange={(e) =>
                            setSortBy(
                              e.target.value as 'recent' | 'title' | 'playtime' | 'added'
                            )
                          }
                        >
                          <option value="recent">Recentes</option>
                          <option value="title">A–Z</option>
                          <option value="playtime">Mais jogados</option>
                          <option value="added">Adicionados</option>
                        </select>
                      </label>

                      <div className="nx-view-toggle" role="group" aria-label="Modo de visualização">
                        <button
                          type="button"
                          className={`nx-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                          onClick={() => setViewMode('grid')}
                          title="Visualização em grade"
                          aria-label="Visualização em grade"
                        >
                          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <rect x="3" y="3" width="7" height="7" rx="1.2" />
                            <rect x="14" y="3" width="7" height="7" rx="1.2" />
                            <rect x="3" y="14" width="7" height="7" rx="1.2" />
                            <rect x="14" y="14" width="7" height="7" rx="1.2" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className={`nx-view-btn ${viewMode === 'list' ? 'active' : ''}`}
                          onClick={() => setViewMode('list')}
                          title="Visualização em lista"
                          aria-label="Visualização em lista"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                            <path d="M4 6h16M4 12h16M4 18h16" />
                          </svg>
                        </button>
                      </div>

                      {viewMode === 'grid' && (
                        <label className="nx-size-slider" title={`Tamanho dos cards: ${cardSize}px`}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <rect x="3" y="3" width="7" height="7" rx="1" />
                            <rect x="14" y="14" width="7" height="7" rx="1" />
                          </svg>
                          <input
                            type="range"
                            min={200}
                            max={340}
                            step={10}
                            value={cardSize}
                            onChange={(e) => setCardSize(Number(e.target.value))}
                            aria-label="Tamanho dos cards"
                          />
                        </label>
                      )}
                    </div>
                  </section>

                  {filteredGames.length === 0 ? (
                    <div className="recent-empty">
                      <p>Nenhum jogo encontrado com os filtros atuais.</p>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setSidebarFilter('all');
                          setGenreFilter('all');
                          setLibraryStoreFilter('all');
                          setStatusFilter('all');
                          setTagFilter('all');
                          setSearch('');
                        }}
                      >
                        Limpar filtros
                      </button>
                    </div>
                  ) : viewMode === 'grid' ? (
                    <div
                      ref={nxGridRef}
                      className="nx-game-grid"
                      style={{ ['--nx-card-min' as string]: `${cardSize}px` }}
                    >
                      {filteredGames.map((game, idx) => {
                        const isSelected = idx === selectedIndex;
                        const isRunning = runningIds.has(game.id);
                        const cardImg = getGameCardImage(game);
                        const liveSec =
                          isRunning && startedAtMap[game.id]
                            ? Math.max(0, Math.floor((nowMs - startedAtMap[game.id]) / 1000))
                            : 0;
                        const totalSec = game.playTimeSeconds + liveSec;
                        const achTotal = game.achievementsTotal || 0;
                        const achUnlocked = game.achievementsUnlocked || 0;
                        const barPct = isRunning
                          ? 100
                          : achTotal > 0
                          ? Math.round((achUnlocked / achTotal) * 100)
                          : totalSec > 0
                          ? Math.min(100, Math.max(10, Math.round((totalSec / 36000) * 100)))
                          : 0;
                        const primaryGenre = game.genres?.[0] || '';

                        return (
                          <article
                            key={game.id}
                            ref={(el) => {
                              cardRefs.current[idx] = el;
                            }}
                            className={`nx-game-card ${isSelected ? 'selected' : ''} ${
                              isRunning ? 'running' : ''
                            } ${selectedBatchIds.has(game.id) ? 'is-batch-selected' : ''}`}
                            onClick={(e) => {
                              if (batchMode || e.ctrlKey) {
                                setSelectedBatchIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(game.id)) next.delete(game.id);
                                  else next.add(game.id);
                                  return next;
                                });
                                return;
                              }
                              setSelectedIndex(idx);
                            }}
                            onDoubleClick={() => handleLaunchOrStop(game)}
                          >
                            <div className="nx-card-media">
                              {cardImg ? (
                                <img
                                  src={cardImg}
                                  alt={game.title}
                                  onError={(e) => {
                                    const imgEl = e.currentTarget;
                                    const tried = (imgEl.dataset.tried || '').split('|').filter(Boolean);
                                    const nextCandidates = getGameCardFallbacks(game, imgEl.src).filter(
                                      (u) => !tried.includes(u)
                                    );
                                    if (nextCandidates.length > 0) {
                                      imgEl.dataset.tried = [...tried, imgEl.src].join('|');
                                      imgEl.src = nextCandidates[0];
                                    } else {
                                      imgEl.style.display = 'none';
                                      const ph = imgEl.nextElementSibling as HTMLElement | null;
                                      if (ph && ph.classList.contains('nx-card-placeholder')) {
                                        ph.style.display = 'grid';
                                      }
                                    }
                                  }}
                                />
                              ) : null}
                              <div
                                className="nx-card-placeholder"
                                style={cardImg ? { display: 'none' } : undefined}
                              >
                                <span>{game.title.slice(0, 2).toUpperCase()}</span>
                              </div>
                              <div className="nx-card-scrim" aria-hidden="true" />
                              {(batchMode || selectedBatchIds.has(game.id)) && (
                                <span
                                  className={`nx-batch-check ${
                                    selectedBatchIds.has(game.id) ? 'checked' : ''
                                  }`}
                                  aria-hidden="true"
                                >
                                  {selectedBatchIds.has(game.id) ? '✓' : ''}
                                </span>
                              )}
                              {isRunning && (
                                <span className="nx-card-badge is-running">
                                  ▶ RODANDO
                                </span>
                              )}
                            </div>

                            <div className="nx-card-footer">
                              <h3 title={game.title}>{game.title}</h3>
                              <div className="nx-card-meta">
                                <span>
                                  {isRunning
                                    ? formatDurationClock(liveSec)
                                    : formatPlayTime(totalSec)}
                                </span>
                                {primaryGenre && (
                                  <>
                                    <span className="nx-dot-sep">•</span>
                                    <span>{primaryGenre}</span>
                                  </>
                                )}
                              </div>
                              <div className="nx-card-progress">
                                <div
                                  className={`nx-card-progress-fill ${
                                    isRunning ? 'is-running' : ''
                                  }`}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="nx-game-list">
                      {filteredGames.map((game, idx) => {
                        const isSelected = idx === selectedIndex;
                        const isRunning = runningIds.has(game.id);
                        const cardImg = getGameCardImage(game);
                        const liveSec =
                          isRunning && startedAtMap[game.id]
                            ? Math.max(0, Math.floor((nowMs - startedAtMap[game.id]) / 1000))
                            : 0;

                        return (
                          <article
                            key={game.id}
                            ref={(el) => {
                              cardRefs.current[idx] = el;
                            }}
                            className={`nx-list-row ${isSelected ? 'selected' : ''} ${
                              isRunning ? 'running' : ''
                            }`}
                            onClick={() => setSelectedIndex(idx)}
                            onDoubleClick={() => handleLaunchOrStop(game)}
                          >
                            <div className="nx-list-thumb">
                              {cardImg ? (
                                <img src={cardImg} alt={game.title} />
                              ) : (
                                <span>{game.title.slice(0, 2).toUpperCase()}</span>
                              )}
                            </div>
                            <div className="nx-list-info">
                              <h3>{game.title}</h3>
                              <span>
                                {game.genres?.slice(0, 2).join(' • ') ||
                                  game.developer ||
                                  'Biblioteca local'}
                              </span>
                            </div>
                            <div className="nx-list-col">
                              <small>Tempo</small>
                              <strong>{formatPlayTime(game.playTimeSeconds + liveSec)}</strong>
                            </div>
                            <div className="nx-list-col">
                              <small>Última sessão</small>
                              <strong>{formatLastPlayed(game.lastPlayedAt, isRunning)}</strong>
                            </div>
                            <div className="nx-list-badges">
                              {isRunning && (
                                <span className="nx-card-badge is-running static">
                                  {formatDurationClock(liveSec)}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              className={`nx-list-play ${isRunning ? 'is-running' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleLaunchOrStop(game);
                              }}
                            >
                              {isRunning ? '▶ Retomar' : '▶ Jogar'}
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </main>
          </div>

          <footer className="nx-statusbar">
            <div className="nx-status-left">
              {(isFullscreen || inputMode !== 'keyboard') && (
                inputMode === 'keyboard' ? (
                  <>
                    <PromptItem mode={inputMode} action="dpad" label="Navegar" />
                    {isTrophiesView && trophyDetailGameId ? (
                      <PromptItem mode={inputMode} action="back" label="Voltar" />
                    ) : (
                      <PromptItem
                        mode={inputMode}
                        action="confirm"
                        label={isTrophiesView ? 'Ver troféus' : 'Jogar'}
                      />
                    )}
                    <PromptItem mode={inputMode} action="shoulders" label="Abas" />
                    <PromptItem mode={inputMode} action="home" label="Menu" />
                    <PromptItem mode={inputMode} action="fullscreen" label="Tela cheia" />
                  </>
                ) : (
                  <>
                    <PromptItem mode={inputMode} action="dpad" label="Navegar" />
                    {isTrophiesView && trophyDetailGameId ? (
                      <PromptItem mode={inputMode} action="back" label="Voltar" />
                    ) : (
                      <PromptItem
                        mode={inputMode}
                        action="confirm"
                        label={isTrophiesView ? 'Ver troféus' : 'Jogar'}
                      />
                    )}
                    <PromptItem mode={inputMode} action="metadata" label="Info PT-BR" />
                    <PromptItem mode={inputMode} action="edit" label="Editar" />
                    <PromptItem mode={inputMode} action="shoulders" label="Abas" />
                    <PromptItem mode={inputMode} action="home" label="Menu" />
                  </>
                )
              )}
            </div>

            <div className="nx-status-right">
              {bridge && (!bridge.vigemInstalled || bridge.mode === 'unavailable') && (
                <>
                  <span className="nx-status-chip">
                    <span className="nx-status-dot warn" />
                    ViGEmBus com problema
                  </span>
                  <span className="nx-status-sep">•</span>
                </>
              )}
              <span className="nx-status-chip">{libraryCounts.all} jogo(s)</span>
              <span className="nx-status-sep">•</span>
              <span className="nx-status-chip">
                {primaryTelemetry
                  ? primaryTelemetry.name
                  : controllers.length > 0
                  ? `${controllers.length} controle(s)`
                  : 'Teclado'}
              </span>
              <span className="nx-status-sep">•</span>
              <span className="nx-status-brand">Onda Pixel</span>
            </div>
          </footer>
        </>
      ) : isSteamDeckLayout ? (
        <SteamDeckLayout
          games={games}
          runningIds={runningIds}
          startedAtMap={startedAtMap}
          nowMs={nowMs}
          captures={captures}
          wishlist={wishlist}
          unreadNotifCount={unreadNotifCount}
          controllers={telemetry}
          fallbackControllers={controllers}
          steamSettings={settings.steam}
          clockText={clockText}
          isFullscreen={isFullscreen}
          inputMode={inputMode}
          fetchingMetaId={fetchingMetaId}
          fetchingAll={fetchingAll}
          checkingWishlistPromos={checkingWishlistPromos}
          canReturnToGame={canReturnToGame}
          navHandlerRef={steamDeckNavRef}
          sidebarToggleRef={steamDeckSidebarRef}
          onLaunchGame={handleLaunchOrStop}
          onResumeGame={handleResumeGame}
          onStopGame={handleStopGame}
          onCloseActiveGame={handleCloseActiveGame}
          onEditGame={(g) => {
            setEditingGame(g);
            setModalOpen(true);
          }}
          onUpdateGameInline={async (id, inp) => {
            await handleSaveGame(inp, id);
          }}
          onDeleteGame={handleDeleteGame}
          onAutoFetchMetadata={handleAutoFetchMetadata}
          onFetchAllMetadata={handleFetchAllMetadata}
          onOpenStore={() => navigateToStore(null)}
          onOpenMedia={() => setMediaOpen(true)}
          onOpenSettings={() => setHomeMenuOpen(true)}
          onOpenControllerSettings={handleOpenControllerSettings}
          onOpenNotifications={handleOpenUpdateModal}
          onOpenGameOptions={(g) => openGameOptions(g)}
          onToggleFullscreen={handleToggleFullscreen}
          onCaptureScreen={handleCaptureScreen}
          onImportCapture={handleImportCapture}
          onOpenCapturesFolder={handleOpenCapturesFolder}
          onCopyCapture={handleCopyCapture}
          onDeleteCapture={async (id) => {
            await DeleteCapture(id);
            const list = (await GetCaptures()) as Capture[];
            setCaptures(list || []);
          }}
          onOpenWishlistItemInStore={handleOpenWishlistItemInStore}
          onOpenOfferUrl={handleOpenStoreOffer}
          onRemoveFromWishlist={handleRemoveFromWishlist}
          onCheckWishlistPromos={() => runWishlistPromoCheck({ silent: false })}
        />
      ) : isSwitchLayout ? (
        <NintendoSwitchLayout
          games={games}
          runningIds={runningIds}
          startedAtMap={startedAtMap}
          nowMs={nowMs}
          captures={captures}
          wishlist={wishlist}
          unreadNotifCount={unreadNotifCount}
          controllers={telemetry}
          fallbackControllers={controllers}
          steamSettings={settings.steam}
          clockText={clockText}
          isFullscreen={isFullscreen}
          inputMode={inputMode}
          checkingWishlistPromos={checkingWishlistPromos}
          canReturnToGame={canReturnToGame}
          navHandlerRef={switchNavRef}
          onLaunchGame={handleLaunchOrStop}
          onResumeGame={handleResumeGame}
          onStopGame={handleStopGame}
          onCloseActiveGame={handleCloseActiveGame}
          onEditGame={(g) => {
            setEditingGame(g);
            setModalOpen(true);
          }}
          onAutoFetchMetadata={handleAutoFetchMetadata}
          onFetchAllMetadata={handleFetchAllMetadata}
          fetchingMetaId={fetchingMetaId}
          fetchingAll={fetchingAll}
          onOpenStore={() => navigateToStore(null)}
          onOpenMedia={() => setMediaOpen(true)}
          onOpenSettings={() => setHomeMenuOpen(true)}
          onOpenControllerSettings={handleOpenControllerSettings}
          onOpenNotifications={handleOpenUpdateModal}
          onOpenGameOptions={(g) => openGameOptions(g)}
          onToggleFullscreen={handleToggleFullscreen}
          onCaptureScreen={handleCaptureScreen}
          onImportCapture={handleImportCapture}
          onOpenCapturesFolder={handleOpenCapturesFolder}
          onCopyCapture={handleCopyCapture}
          onDeleteCapture={async (id) => {
            await DeleteCapture(id);
            const list = (await GetCaptures()) as Capture[];
            setCaptures(list || []);
          }}
          onOpenWishlistItemInStore={handleOpenWishlistItemInStore}
          onRemoveFromWishlist={handleRemoveFromWishlist}
          onCheckWishlistPromos={() => runWishlistPromoCheck({ silent: false })}
        />
      ) : isXboxLayout ? (
        <XboxLayout
          games={games}
          runningIds={runningIds}
          startedAtMap={startedAtMap}
          nowMs={nowMs}
          captures={captures}
          wishlist={wishlist}
          unreadNotifCount={unreadNotifCount}
          controllers={telemetry}
          fallbackControllers={controllers}
          steamSettings={settings.steam}
          clockText={clockText}
          isFullscreen={isFullscreen}
          inputMode={inputMode}
          fetchingMetaId={fetchingMetaId}
          fetchingAll={fetchingAll}
          checkingWishlistPromos={checkingWishlistPromos}
          navHandlerRef={xboxNavRef}
          onLaunchGame={handleLaunchOrStop}
          onOpenStore={() => navigateToStore(null)}
          onOpenMedia={() => setMediaOpen(true)}
          onOpenSettings={() => setHomeMenuOpen(true)}
          onOpenControllerSettings={handleOpenControllerSettings}
          onOpenNotifications={handleOpenUpdateModal}
          onOpenGameOptions={(g) => openGameOptions(g)}
          onAutoFetchMetadata={handleAutoFetchMetadata}
          onFetchAllMetadata={handleFetchAllMetadata}
          onToggleFullscreen={handleToggleFullscreen}
          onCaptureScreen={handleCaptureScreen}
          onImportCapture={handleImportCapture}
          onOpenCapturesFolder={handleOpenCapturesFolder}
          onCopyCapture={handleCopyCapture}
          onDeleteCapture={async (id) => {
            await DeleteCapture(id);
            const list = (await GetCaptures()) as Capture[];
            setCaptures(list || []);
          }}
          onOpenWishlistItemInStore={handleOpenWishlistItemInStore}
          onRemoveFromWishlist={handleRemoveFromWishlist}
          onCheckWishlistPromos={() => runWishlistPromoCheck({ silent: false })}
        />
      ) : isPs4Layout ? (
        <div className="ps4-shell">
          {ps4View === 'home' ? (
            <>
              <header
                className={`ps4-top-bar ${ps4Area === 'function' ? 'is-hidden' : ''}`}
                onClick={() => setPs4Area('function')}
                title="Clique ou pressione ↑ para abrir o menu superior"
              >
                <div className="ps4-top-left">
                  <button
                    type="button"
                    className="ps4-top-glyph-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingGame(null);
                      setModalOpen(true);
                    }}
                    title="Adicionar jogo"
                    aria-label="Adicionar jogo"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="ps4-top-glyph-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenScanner();
                    }}
                    title="Escanear pastas"
                    aria-label="Escanear pastas"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
                      <path d="M7 12h10" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="ps4-top-glyph-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigateToStore(null);
                    }}
                    title="Loja & Ofertas"
                    aria-label="Loja e Ofertas"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M6 7h12l1 12H5L6 7z" />
                      <path d="M9 7a3 3 0 0 1 6 0" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="ps4-top-glyph-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMediaOpen(true);
                    }}
                    title="Mídia"
                    aria-label="Abrir Mídia"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="2" y="4" width="20" height="16" rx="3" />
                      <polygon points="10 9 16 12 10 15 10 9" fill="currentColor" stroke="none" />
                    </svg>
                  </button>
                </div>

                <div className="ps4-top-center">
                  <button
                    type="button"
                    className="ps4-top-profile"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPs4Area('function');
                      setPs4FuncIndex(4);
                    }}
                  >
                    <span className="ps4-online-dot" />
                    <img src={ondaPixelLogo} alt="Onda Pixel" />
                    <span>Onda Pixel</span>
                  </button>

                  <button
                    type="button"
                    className="ps4-top-trophies"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPs4View('trophies');
                      setTrophySelectedIndex(0);
                    }}
                    title="Abrir Troféus"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M6 3h12v2h3v3a4 4 0 0 1-4 4h-.5A5.5 5.5 0 0 1 13 15.9V18h4v2H7v-2h4v-2.1A5.5 5.5 0 0 1 7.5 12H7a4 4 0 0 1-4-4V5h3V3zm-1 4v1a2 2 0 0 0 2 2V7H5zm12 3a2 2 0 0 0 2-2V7h-2v3z" />
                    </svg>
                    <span>{ps4TrophyTierTotals.unlocked}</span>
                  </button>
                </div>

                <div className="ps4-top-right">
                  {bridge && !bridge.vigemInstalled && (
                    <button
                      type="button"
                      className="pill-action"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleInstallVigem();
                      }}
                      disabled={installingVigem}
                    >
                      {installingVigem ? 'Instalando...' : 'Instalar ViGEmBus'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`ps4-top-glyph-btn notif-bell-btn ${hasNotifications ? 'has-update' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenUpdateModal();
                    }}
                    title={
                      hasNotifications
                        ? `${unreadNotifCount} notificação(ões) pendente(s)`
                        : 'Notificações e atualizações'
                    }
                    aria-label="Notificações"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    {hasNotifications && <span className="notif-bell-dot" aria-hidden="true" />}
                  </button>
                  <span className="ps4-top-clock">{clockText}</span>
                </div>
              </header>

              {ps4Area === 'function' && (
                <section className="ps4-function-stage" aria-label="Menu superior PS4">
                  <div className="ps4-func-head">
                    <span className="ps4-func-heading">
                      {ps4FunctionItems[ps4FuncIndex]?.id === 'trophies'
                        ? 'Troféus Conquistados'
                        : ps4FunctionItems[ps4FuncIndex]?.label}
                    </span>
                    <span className="ps4-top-clock">{clockText}</span>
                  </div>

                  <div className="ps4-func-preview">
                    {ps4FunctionItems[ps4FuncIndex]?.id === 'trophies' ? (
                      <div className="ps4-func-trophy-summary">
                        <div className="ps4-fts-level">
                          <span className="ps4-fts-pct">{ps4TrophyTierTotals.percent}%</span>
                          <div className="ps4-fts-bar">
                            <div style={{ width: `${ps4TrophyTierTotals.percent}%` }} />
                          </div>
                        </div>
                        <div className="ps4-fts-total">
                          <small>Total</small>
                          <strong>{ps4TrophyTierTotals.unlocked}</strong>
                        </div>
                        <div className="ps4-fts-tiers">
                          <span>
                            <TrophyTierIcon tier="platinum" size={38} />
                            <strong>{ps4TrophyTierTotals.platinum}</strong>
                          </span>
                          <span>
                            <TrophyTierIcon tier="gold" size={38} />
                            <strong>{ps4TrophyTierTotals.gold}</strong>
                          </span>
                          <span>
                            <TrophyTierIcon tier="silver" size={38} />
                            <strong>{ps4TrophyTierTotals.silver}</strong>
                          </span>
                          <span>
                            <TrophyTierIcon tier="bronze" size={38} />
                            <strong>{ps4TrophyTierTotals.bronze}</strong>
                          </span>
                        </div>
                      </div>
                    ) : ps4FunctionItems[ps4FuncIndex]?.id === 'controller' ? (
                      <div className="ps4-func-info-block">
                        <strong>
                          {primaryTelemetry
                            ? primaryTelemetry.name
                            : controllers.length > 0
                            ? shortenControllerName(controllers[0].id)
                            : 'Nenhum controle conectado'}
                        </strong>
                        <span>
                          {primaryTelemetry
                            ? `${primaryTelemetry.isCharging ? '⚡ ' : ''}${primaryTelemetry.batteryLabel}`
                            : 'Pressione Enter / ✕ para configurar LED e zona de drift'}
                        </span>
                      </div>
                    ) : (
                      <div className="ps4-func-info-block">
                        <strong>{ps4FunctionItems[ps4FuncIndex]?.label}</strong>
                        <span>
                          {ps4FunctionItems[ps4FuncIndex]?.id === 'profile'
                            ? `${games.length} jogo(s) na biblioteca · ${formatPlayTime(totalPlayTimeSeconds)} jogados`
                            : ps4FunctionItems[ps4FuncIndex]?.id === 'notifications'
                            ? hasNotifications
                              ? `${unreadNotifCount} notificação(ões) pendente(s) — pressione Enter / ✕ para ver`
                              : `Nenhuma notificação pendente · Pixelnite v${appVersion.replace(/^v/i, '')}`
                            : ps4FunctionItems[ps4FuncIndex]?.id === 'captures'
                            ? `${captures.length} captura(s) salva(s) na Galeria`
                            : ps4FunctionItems[ps4FuncIndex]?.id === 'settings'
                            ? 'Ajuste visual, controle, tela cheia e sistema'
                            : ps4FunctionItems[ps4FuncIndex]?.id === 'store'
                            ? 'Pesquise jogos e compare preços na Steam, Nuuvem, Epic e GOG'
                            : ps4FunctionItems[ps4FuncIndex]?.id === 'media'
                            ? 'Netflix e apps de streaming em tela cheia com navegação pelo controle'
                            : ps4FunctionItems[ps4FuncIndex]?.id === 'power'
                            ? isFullscreen
                              ? 'Alternar para modo janela (F11)'
                              : 'Alternar para tela cheia (F11)'
                            : 'Pressione Enter / ✕ para abrir'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="ps4-func-bar" role="menubar" aria-label="Atalhos do sistema">
                    {ps4FunctionItems.map((item, idx) => {
                      const focused = idx === ps4FuncIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          className={`ps4-func-item ${focused ? 'focused' : ''}`}
                          onMouseEnter={() => setPs4FuncIndex(idx)}
                          onClick={item.action}
                        >
                          <div className="ps4-func-icon">
                            {item.id === 'add' && (
                              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z" />
                              </svg>
                            )}
                            {item.id === 'scan' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
                                <path d="M7 12h10" />
                              </svg>
                            )}
                            {item.id === 'captures' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="2" y="7" width="14" height="11" rx="1" />
                                <path d="m2 15 4-4 3 3 3-3 4 4" />
                                <path d="M8 7V5h14v11h-6" />
                              </svg>
                            )}
                            {item.id === 'controller' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M6.5 8h11a4.5 4.5 0 0 1 4.4 5.5l-.8 3.6a2.5 2.5 0 0 1-4.3 1.1L14.8 16H9.2l-2 2.2a2.5 2.5 0 0 1-4.3-1.1l-.8-3.6A4.5 4.5 0 0 1 6.5 8z" />
                                <path d="M7 11.5v3M5.5 13h3" />
                              </svg>
                            )}
                            {item.id === 'profile' && (
                              <div className="ps4-func-avatar">
                                <span className="ps4-online-dot" />
                                <img src={ondaPixelLogo} alt="Onda Pixel" />
                              </div>
                            )}
                            {item.id === 'trophies' && (
                              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d="M6 3h12v2h3v3a4 4 0 0 1-4 4h-.5A5.5 5.5 0 0 1 13 15.9V18h4v2H7v-2h4v-2.1A5.5 5.5 0 0 1 7.5 12H7a4 4 0 0 1-4-4V5h3V3zm-1 4v1a2 2 0 0 0 2 2V7H5zm12 3a2 2 0 0 0 2-2V7h-2v3z" />
                              </svg>
                            )}
                            {item.id === 'notifications' && (
                              <span className="ps4-func-bell-wrap">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                                </svg>
                                {hasNotifications && <span className="notif-bell-dot" aria-hidden="true" />}
                              </span>
                            )}
                            {item.id === 'settings' && (
                              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d="M9 4h6a2 2 0 0 1 2 2v1h3a2 2 0 0 1 2 2v4H2V9a2 2 0 0 1 2-2h3V6a2 2 0 0 1 2-2zm0 3h6V6H9v1zm-7 8h8v1h4v-1h8v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z" />
                              </svg>
                            )}
                            {item.id === 'store' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M6 7h12l1 12H5L6 7z" />
                                <path d="M9 7a3 3 0 0 1 6 0" />
                              </svg>
                            )}
                            {item.id === 'media' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="2" y="4" width="20" height="16" rx="3" />
                                <polygon points="10 9 16 12 10 15 10 9" fill="currentColor" stroke="none" />
                              </svg>
                            )}
                            {item.id === 'power' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
                                <path d="M12 3v8" />
                                <path d="M6.8 6.8a8 8 0 1 0 10.4 0" />
                              </svg>
                            )}
                          </div>
                          {focused && <span className="ps4-func-label">{item.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section
                className={`ps4-ribbon-stage ${ps4Area === 'function' ? 'is-peeking' : ''}`}
                onClick={() => {
                  if (ps4Area === 'function') setPs4Area('content');
                }}
              >
                <div className="ps4-ribbon" role="list" aria-label="Jogos e aplicativos PS4">
                  {/* Tile 0: Galeria de Capturas (arqu/ps4/menu.png) */}
                  <button
                    type="button"
                    ref={(el) => {
                      cardRefs.current[0] = el;
                    }}
                    className={`ps4-tile ps4-tile-system ${
                      isPs4CapturesTileSelected && ps4Area === 'content' ? 'selected' : ''
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (ps4Area === 'function') {
                        setPs4Area('content');
                        setSelectedIndex(0);
                        return;
                      }
                      if (selectedIndex === 0) setPs4View('captures');
                      else setSelectedIndex(0);
                    }}
                    onDoubleClick={() => setPs4View('captures')}
                    title="Galeria de Capturas"
                  >
                    <div className="ps4-tile-media ps4-tile-captures">
                      <svg viewBox="0 0 64 48" fill="currentColor" aria-hidden="true">
                        <path d="M4 16h38v28H4V16zm4 4v14l9-9 8 8 6-6 7 7V20H8z" />
                        <path d="M22 4h38v30h-6V10H22V4zm24 6v6h4v-6h-4zm0 10v6h4v-6h-4zm0 10v4h4v-4h-4z" />
                      </svg>
                    </div>
                    {isPs4CapturesTileSelected && ps4Area === 'content' && (
                      <div className="ps4-tile-start">Iniciar</div>
                    )}
                  </button>

                  {/* Tiles 1..N: Games */}
                  {filteredGames.map((game, gIdx) => {
                    const idx = gIdx + 1;
                    const isSelected = selectedIndex === idx && ps4Area === 'content';
                    const isRunning = runningIds.has(game.id);
                    const cover = getGameCover(game);
                    const liveSec =
                      isRunning && startedAtMap[game.id]
                        ? Math.max(0, Math.floor((nowMs - startedAtMap[game.id]) / 1000))
                        : 0;

                    return (
                      <button
                        key={game.id}
                        type="button"
                        ref={(el) => {
                          cardRefs.current[idx] = el;
                        }}
                        className={`ps4-tile ${isSelected ? 'selected' : ''} ${
                          isRunning ? 'running' : ''
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (ps4Area === 'function') {
                            setPs4Area('content');
                            setSelectedIndex(idx);
                            return;
                          }
                          if (selectedIndex === idx) handleLaunchOrStop(game);
                          else setSelectedIndex(idx);
                        }}
                        onDoubleClick={() => handleLaunchOrStop(game)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setSelectedIndex(idx);
                          setPs4OptionsIndex(0);
                          setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
                          setPs4OptionsOpen(true);
                        }}
                        title={game.title}
                      >
                        <div className="ps4-tile-media">
                          <SquareTileImage game={game} />
                          {isRunning && (
                            <span className="badge badge-running">
                              {formatDurationClock(liveSec)}
                            </span>
                          )}
                        </div>
                        {isSelected && (
                          <div className="ps4-tile-start">
                            {isRunning ? 'Retomar' : 'Iniciar'}
                          </div>
                        )}
                      </button>
                    );
                  })}

                  {/* Last Tile: Biblioteca (arqu/ps4/iconebiblioteca.png) */}
                  <button
                    type="button"
                    ref={(el) => {
                      cardRefs.current[filteredGames.length + 1] = el;
                    }}
                    className={`ps4-tile ps4-tile-system ${
                      isPs4LibraryTileSelected && ps4Area === 'content' ? 'selected' : ''
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      const libIdx = filteredGames.length + 1;
                      if (ps4Area === 'function') {
                        setPs4Area('content');
                        setSelectedIndex(libIdx);
                        return;
                      }
                      if (selectedIndex === libIdx) {
                        setPs4View('library');
                        setSelectedIndex(0);
                      } else {
                        setSelectedIndex(libIdx);
                      }
                    }}
                    onDoubleClick={() => {
                      setPs4View('library');
                      setSelectedIndex(0);
                    }}
                    title="Biblioteca"
                  >
                    <div className="ps4-tile-media ps4-tile-library">
                      <svg viewBox="0 0 64 56" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="8" y="6" width="48" height="38" rx="1.5" />
                        <line x1="8" y1="25" x2="56" y2="25" />
                        <line x1="18" y1="12" x2="18" y2="20" />
                        <line x1="25" y1="12" x2="25" y2="20" />
                        <line x1="32" y1="12" x2="32" y2="20" />
                        <line x1="39" y1="12" x2="39" y2="20" />
                        <line x1="46" y1="12" x2="46" y2="20" />
                        <line x1="18" y1="31" x2="18" y2="39" />
                        <line x1="25" y1="31" x2="25" y2="39" />
                        <line x1="32" y1="31" x2="32" y2="39" />
                        <line x1="39" y1="31" x2="39" y2="39" />
                        <line x1="46" y1="31" x2="46" y2="39" />
                        <line x1="10" y1="44" x2="10" y2="50" />
                        <line x1="54" y1="44" x2="54" y2="50" />
                      </svg>
                    </div>
                    {isPs4LibraryTileSelected && ps4Area === 'content' && (
                      <div className="ps4-tile-start">Iniciar</div>
                    )}
                  </button>

                  {/* Last Tile: Loja */}
                  <button
                    type="button"
                    ref={(el) => {
                      cardRefs.current[filteredGames.length + 2] = el;
                    }}
                    className={`ps4-tile ps4-tile-system ${
                      isPs4StoreTileSelected && ps4Area === 'content' ? 'selected' : ''
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      const sIdx = filteredGames.length + 2;
                      if (ps4Area === 'function') {
                        setPs4Area('content');
                        setSelectedIndex(sIdx);
                        return;
                      }
                      if (selectedIndex === sIdx) navigateToStore(null);
                      else setSelectedIndex(sIdx);
                    }}
                    onDoubleClick={() => navigateToStore(null)}
                    title="Loja"
                  >
                    <div className="ps4-tile-media ps4-tile-store">
                      <PixelniteStoreEmblem size={68} />
                    </div>
                    {isPs4StoreTileSelected && ps4Area === 'content' && (
                      <div className="ps4-tile-start">Abrir Loja</div>
                    )}
                  </button>

                  {ps4Area === 'content' && (
                    <span
                      className="ps4-ribbon-title"
                      style={{ left: `${16 + selectedIndex * (164 + 8) + 250 + 22}px` }}
                      aria-hidden="true"
                    >
                      {isPs4CapturesTileSelected
                        ? 'Galeria de Capturas'
                        : isPs4StoreTileSelected
                        ? 'Loja'
                        : isPs4LibraryTileSelected
                        ? 'Biblioteca'
                        : selectedGame?.title || ''}
                    </span>
                  )}
                </div>
              </section>
            </>
          ) : ps4View === 'library' ? (
            <section className="ps4-library-view" aria-label="Biblioteca PlayStation 4">
              <header className="ps4-page-header">
                <div className="ps4-page-breadcrumb">
                  <button
                    type="button"
                    className="ps4-cfg-back-btn"
                    onClick={() => {
                      setPs4View('home');
                      setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
                    }}
                  >
                    <svg className="settings-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M19 12H5M11 6l-6 6 6 6" />
                    </svg>
                    <span>Início</span>
                  </button>
                  <span className="ps4-cfg-sep" aria-hidden="true">›</span>
                  <h1>Biblioteca</h1>
                </div>
                <div className="ps4-page-header-actions">
                  <select
                    className="ps4-sort-select"
                    value={ps4LibrarySort}
                    onChange={(e) =>
                      setPs4LibrarySort(e.target.value as 'title' | 'recent' | 'playtime')
                    }
                    aria-label="Ordenar biblioteca"
                  >
                    <option value="title">Nome: A–Z</option>
                    <option value="recent">Mais recentes</option>
                    <option value="playtime">Mais jogados</option>
                  </select>
                </div>
              </header>

              <div className="ps4-lib-layout">
                <aside className="ps4-lib-sidebar">
                  <label className="ps4-lib-search">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                    <input
                      type="search"
                      placeholder="Buscar"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>

                  <div className="ps4-lib-group-title">Este Sistema</div>
                  <button
                    type="button"
                    className={`ps4-lib-filter ${ps4LibraryFilter === 'all' && libraryStoreFilter === 'all' ? 'active' : ''}`}
                    onClick={() => {
                      setPs4LibraryFilter('all');
                      setLibraryStoreFilter('all');
                      setSelectedIndex(0);
                    }}
                  >
                    <span>Todos</span>
                    <strong>{games.length}</strong>
                  </button>
                  <button
                    type="button"
                    className={`ps4-lib-filter ${ps4LibraryFilter === 'recent' ? 'active' : ''}`}
                    onClick={() => {
                      setPs4LibraryFilter('recent');
                      setSelectedIndex(0);
                    }}
                  >
                    <span>Recentes</span>
                    <strong>{libraryCounts.recent}</strong>
                  </button>
                  <button
                    type="button"
                    className={`ps4-lib-filter ${ps4LibraryFilter === 'wishlist' ? 'active' : ''}`}
                    onClick={() => {
                      setPs4LibraryFilter('wishlist');
                      setSelectedIndex(0);
                    }}
                  >
                    <span>Lista de Desejos</span>
                    <strong>{wishlist.length}</strong>
                  </button>

                  {availableLibraryStores.length > 0 && (
                    <>
                      <div className="ps4-lib-group-title">Por Loja</div>
                      <button
                        type="button"
                        className={`ps4-lib-filter ${libraryStoreFilter === 'all' && ps4LibraryFilter !== 'wishlist' ? 'active' : ''}`}
                        onClick={() => {
                          setLibraryStoreFilter('all');
                          if (ps4LibraryFilter === 'wishlist') setPs4LibraryFilter('all');
                          setSelectedIndex(0);
                        }}
                      >
                        <span>Todas as lojas</span>
                        <strong>{games.length}</strong>
                      </button>
                      {availableLibraryStores.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          className={`ps4-lib-filter ${libraryStoreFilter === st.id && ps4LibraryFilter !== 'wishlist' ? 'active' : ''}`}
                          onClick={() => {
                            setLibraryStoreFilter(st.id);
                            if (ps4LibraryFilter === 'wishlist') setPs4LibraryFilter('all');
                            setSelectedIndex(0);
                          }}
                        >
                          <span>{st.label}</span>
                          <strong>{st.count}</strong>
                        </button>
                      ))}
                    </>
                  )}

                  <div className="ps4-lib-group-title user">
                    <img src={ondaPixelLogo} alt="Onda Pixel" />
                    <span>Onda Pixel</span>
                  </div>
                  <button
                    type="button"
                    className="ps4-lib-filter"
                    onClick={() => {
                      setEditingGame(null);
                      setModalOpen(true);
                    }}
                  >
                    <span>+ Adicionar jogo</span>
                  </button>
                  <button
                    type="button"
                    className="ps4-lib-filter"
                    onClick={handleOpenScanner}
                  >
                    <span>Escanear pastas</span>
                  </button>
                  <button
                    type="button"
                    className="ps4-lib-filter"
                    onClick={handleOpenSteamSync}
                  >
                    <span>Sincronizar Steam</span>
                  </button>
                </aside>

                <div className="ps4-lib-grid-wrap">
                  {ps4LibraryFilter === 'wishlist' ? (
                    <WishlistLibraryGrid
                      theme={effectiveTheme}
                      items={wishlist}
                      selectedIndex={selectedIndex}
                      checkingPromos={checkingWishlistPromos}
                      onSelectIndex={setSelectedIndex}
                      onOpenInStore={handleOpenWishlistItemInStore}
                      onOpenOfferUrl={handleOpenStoreOffer}
                      onRemove={handleRemoveFromWishlist}
                      onCheckPromos={() => runWishlistPromoCheck({ silent: false })}
                      onExploreStore={() => navigateToStore(null)}
                    />
                  ) : ps4LibraryGames.length === 0 ? (
                    <div className="trophies-empty ps4-empty">
                      <h3>Nenhum jogo encontrado</h3>
                      <p>Tente limpar a busca ou adicionar um novo jogo.</p>
                    </div>
                  ) : (
                    <div ref={ps4LibGridRef} className="ps4-lib-grid">
                      {ps4LibraryGames.map((game, idx) => {
                        const cover = getGameCover(game);
                        const isSelected = idx === selectedIndex;
                        const isRunning = runningIds.has(game.id);
                        return (
                          <button
                            key={game.id}
                            type="button"
                            ref={(el) => {
                              cardRefs.current[idx] = el;
                            }}
                            className={`ps4-lib-card ${isSelected ? 'selected' : ''}`}
                            onMouseEnter={() => setSelectedIndex(idx)}
                            onClick={() => handleLaunchOrStop(game)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setSelectedIndex(idx);
                              setPs4OptionsIndex(0);
                              setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
                              setPs4OptionsOpen(true);
                            }}
                          >
                            <div className="ps4-lib-card-art">
                              <SquareTileImage game={game} />
                            </div>
                            <div className="ps4-lib-card-info">
                              <strong>{game.title}</strong>
                              <small>
                                {isRunning
                                  ? 'Em execução'
                                  : formatPlayTime(game.playTimeSeconds)}
                              </small>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : ps4View === 'trophies' ? (
            <TrophiesView
              games={trophyGames}
              runningIds={runningIds}
              selectedIndex={trophySelectedIndex}
              fetchingMetaId={fetchingMetaId}
              fetchingAll={fetchingAll}
              variant="ps4"
              detailGameId={trophyDetailGameId}
              detailCardIndex={trophyDetailCardIndex}
              onSelectIndex={setTrophySelectedIndex}
              onBack={() => {
                setPs4View('home');
                setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
              }}
              onOpenDetail={(id) => {
                setTrophyDetailGameId(id);
                setTrophyDetailCardIndex(0);
              }}
              onCloseDetail={() => {
                setTrophyDetailGameId(null);
                setTrophyDetailCardIndex(0);
              }}
              onSelectDetailCard={setTrophyDetailCardIndex}
              onLaunchOrStop={handleLaunchOrStop}
              onFetchGameMetadata={handleAutoFetchMetadata}
              onFetchAllMetadata={handleFetchAllMetadata}
            />
          ) : (
            <CapturesView
              captures={captures}
              capturing={capturing}
              variant="ps4"
              onBack={() => {
                setPs4View('home');
                setSelectedIndex(filteredGames.length > 0 ? 1 : 0);
              }}
              onCaptureNow={handleCaptureScreen}
              onImportImage={handleImportCapture}
              onCopyCapture={handleCopyCapture}
onDeleteCapture={handleDeleteCapture}
              onOpenFolder={handleOpenCapturesFolder}
            />
          )}

          <footer
            className={`ps4-footer-bar ${
              ps4View === 'home' && ps4Area === 'function' ? 'is-hidden' : ''
            }`}
          >
            <div className="ps4-footer-prompts">
              {ps4View === 'home' && ps4Area === 'content' ? (
                <>
                  <PromptItem mode={inputMode} action="confirm" label="Iniciar" />
                  <button
                    type="button"
                    className="ps4-footer-action-btn"
                    onClick={() => setPs4Area('function')}
                  >
                    ↑ Menu Superior
                  </button>
                  {selectedGame && (
                    <button
                      type="button"
                      className="ps4-footer-action-btn"
                      onClick={() => {
                        setPs4OptionsIndex(0);
                        setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
                        setPs4OptionsOpen(true);
                      }}
                    >
                      <span className="ps4-options-key">OPTIONS</span> Opções
                    </button>
                  )}
                </>
              ) : ps4View === 'home' && ps4Area === 'function' ? (
                <>
                  <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
                  <button
                    type="button"
                    className="ps4-footer-action-btn"
                    onClick={() => handleNavAction('back')}
                  >
                    <PromptItem mode={inputMode} action="back" label="Voltar" />
                  </button>
                </>
              ) : (
                <>
                  <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
                  <button
                    type="button"
                    className="ps4-footer-action-btn"
                    onClick={() => handleNavAction('back')}
                  >
                    <PromptItem mode={inputMode} action="back" label="Voltar" />
                  </button>
                  {ps4View === 'library' && selectedGame && (
                    <button
                      type="button"
                      className="ps4-footer-action-btn"
                      onClick={() => {
                        setPs4OptionsIndex(0);
                        setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
                        setPs4OptionsOpen(true);
                      }}
                    >
                      <span className="ps4-options-key">OPTIONS</span> Opções
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="ps4-footer-user">
              <img src={ondaPixelLogo} alt="Onda Pixel" />
              <span>Onda Pixel</span>
            </div>
          </footer>
        </div>
      ) : (
        <>
          {isFullscreen ? (
        <header className="ps5-header">
          <div className="ps5-header-inner">
            <div className="ps5-nav-tabs">
              {isPs5Layout ? (
                <>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${ps5View === 'home' ? 'active' : ''} ${
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'tab-home'
                        ? 'ps5-top-focused'
                        : ''
                    }`}
                    onClick={() => {
                      setPs5View('home');
                      setSelectedIndex(0);
                      setPs5HomeFocus('ribbon');
                      setPs5TopFocus(false);
                    }}
                  >
                    Início
                  </button>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${ps5View === 'library' ? 'active' : ''} ${
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'tab-library'
                        ? 'ps5-top-focused'
                        : ''
                    }`}
                    onClick={() => {
                      setPs5View('library');
                      setPs5LibraryTab('collection');
                      setSelectedIndex(0);
                      setPs5HomeFocus('ribbon');
                      setPs5TopFocus(false);
                    }}
                  >
                    Biblioteca
                  </button>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'tab-store'
                        ? 'ps5-top-focused'
                        : ''
                    }`}
                    onClick={() => {
                      navigateToStore(null);
                    }}
                  >
                    Loja
                  </button>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'tab-media'
                        ? 'ps5-top-focused'
                        : ''
                    }`}
                    onClick={() => {
                      setMediaOpen(true);
                    }}
                  >
                    Mídia
                  </button>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${ps5View === 'trophies' ? 'active' : ''} ${
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'tab-trophies'
                        ? 'ps5-top-focused'
                        : ''
                    }`}
                    onClick={() => {
                      setPs5View('trophies');
                      setTrophySelectedIndex(0);
                      setPs5HomeFocus('ribbon');
                      setPs5TopFocus(false);
                    }}
                  >
                    Troféus
                  </button>
                </>
              ) : isSteamDeckLayout ? (
        <SteamDeckLayout
          games={games}
          runningIds={runningIds}
          startedAtMap={startedAtMap}
          nowMs={nowMs}
          captures={captures}
          wishlist={wishlist}
          unreadNotifCount={unreadNotifCount}
          controllers={telemetry}
          fallbackControllers={controllers}
          steamSettings={settings.steam}
          clockText={clockText}
          isFullscreen={isFullscreen}
          inputMode={inputMode}
          fetchingMetaId={fetchingMetaId}
          fetchingAll={fetchingAll}
          checkingWishlistPromos={checkingWishlistPromos}
          canReturnToGame={canReturnToGame}
          navHandlerRef={steamDeckNavRef}
          sidebarToggleRef={steamDeckSidebarRef}
          onLaunchGame={handleLaunchOrStop}
          onResumeGame={handleResumeGame}
          onStopGame={handleStopGame}
          onCloseActiveGame={handleCloseActiveGame}
          onEditGame={(g) => {
            setEditingGame(g);
            setModalOpen(true);
          }}
          onUpdateGameInline={async (id, inp) => {
            await handleSaveGame(inp, id);
          }}
          onDeleteGame={handleDeleteGame}
          onAutoFetchMetadata={handleAutoFetchMetadata}
          onFetchAllMetadata={handleFetchAllMetadata}
          onOpenStore={() => navigateToStore(null)}
          onOpenMedia={() => setMediaOpen(true)}
          onOpenSettings={() => setHomeMenuOpen(true)}
          onOpenControllerSettings={handleOpenControllerSettings}
          onOpenNotifications={handleOpenUpdateModal}
          onOpenGameOptions={(g) => openGameOptions(g)}
          onToggleFullscreen={handleToggleFullscreen}
          onCaptureScreen={handleCaptureScreen}
          onImportCapture={handleImportCapture}
          onOpenCapturesFolder={handleOpenCapturesFolder}
          onCopyCapture={handleCopyCapture}
          onDeleteCapture={async (id) => {
            await DeleteCapture(id);
            const list = (await GetCaptures()) as Capture[];
            setCaptures(list || []);
          }}
          onOpenWishlistItemInStore={handleOpenWishlistItemInStore}
          onOpenOfferUrl={handleOpenStoreOffer}
          onRemoveFromWishlist={handleRemoveFromWishlist}
          onCheckWishlistPromos={() => runWishlistPromoCheck({ silent: false })}
        />
      ) : isSwitchLayout ? (
        <NintendoSwitchLayout
          games={games}
          runningIds={runningIds}
          startedAtMap={startedAtMap}
          nowMs={nowMs}
          captures={captures}
          wishlist={wishlist}
          unreadNotifCount={unreadNotifCount}
          controllers={telemetry}
          fallbackControllers={controllers}
          steamSettings={settings.steam}
          clockText={clockText}
          isFullscreen={isFullscreen}
          inputMode={inputMode}
          checkingWishlistPromos={checkingWishlistPromos}
          canReturnToGame={canReturnToGame}
          navHandlerRef={switchNavRef}
          onLaunchGame={handleLaunchOrStop}
          onResumeGame={handleResumeGame}
          onStopGame={handleStopGame}
          onCloseActiveGame={handleCloseActiveGame}
          onEditGame={(g) => {
            setEditingGame(g);
            setModalOpen(true);
          }}
          onAutoFetchMetadata={handleAutoFetchMetadata}
          onFetchAllMetadata={handleFetchAllMetadata}
          fetchingMetaId={fetchingMetaId}
          fetchingAll={fetchingAll}
          onOpenStore={() => navigateToStore(null)}
          onOpenMedia={() => setMediaOpen(true)}
          onOpenSettings={() => setHomeMenuOpen(true)}
          onOpenControllerSettings={handleOpenControllerSettings}
          onOpenNotifications={handleOpenUpdateModal}
          onOpenGameOptions={(g) => openGameOptions(g)}
          onToggleFullscreen={handleToggleFullscreen}
          onCaptureScreen={handleCaptureScreen}
          onImportCapture={handleImportCapture}
          onOpenCapturesFolder={handleOpenCapturesFolder}
          onCopyCapture={handleCopyCapture}
          onDeleteCapture={async (id) => {
            await DeleteCapture(id);
            const list = (await GetCaptures()) as Capture[];
            setCaptures(list || []);
          }}
          onOpenWishlistItemInStore={handleOpenWishlistItemInStore}
          onRemoveFromWishlist={handleRemoveFromWishlist}
          onCheckWishlistPromos={() => runWishlistPromoCheck({ silent: false })}
        />
      ) : isXboxLayout ? (
        <XboxLayout
          games={games}
          runningIds={runningIds}
          startedAtMap={startedAtMap}
          nowMs={nowMs}
          captures={captures}
          wishlist={wishlist}
          unreadNotifCount={unreadNotifCount}
          controllers={telemetry}
          fallbackControllers={controllers}
          steamSettings={settings.steam}
          clockText={clockText}
          isFullscreen={isFullscreen}
          inputMode={inputMode}
          fetchingMetaId={fetchingMetaId}
          fetchingAll={fetchingAll}
          checkingWishlistPromos={checkingWishlistPromos}
          navHandlerRef={xboxNavRef}
          onLaunchGame={handleLaunchOrStop}
          onOpenStore={() => navigateToStore(null)}
          onOpenMedia={() => setMediaOpen(true)}
          onOpenSettings={() => setHomeMenuOpen(true)}
          onOpenControllerSettings={handleOpenControllerSettings}
          onOpenNotifications={handleOpenUpdateModal}
          onOpenGameOptions={(g) => openGameOptions(g)}
          onAutoFetchMetadata={handleAutoFetchMetadata}
          onFetchAllMetadata={handleFetchAllMetadata}
          onToggleFullscreen={handleToggleFullscreen}
          onCaptureScreen={handleCaptureScreen}
          onImportCapture={handleImportCapture}
          onOpenCapturesFolder={handleOpenCapturesFolder}
          onCopyCapture={handleCopyCapture}
          onDeleteCapture={async (id) => {
            await DeleteCapture(id);
            const list = (await GetCaptures()) as Capture[];
            setCaptures(list || []);
          }}
          onOpenWishlistItemInStore={handleOpenWishlistItemInStore}
          onRemoveFromWishlist={handleRemoveFromWishlist}
          onCheckWishlistPromos={() => runWishlistPromoCheck({ silent: false })}
        />
      ) : isPs4Layout ? (
                <>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${ps4View === 'home' ? 'active' : ''}`}
                    onClick={() => {
                      setPs4View('home');
                      setSelectedIndex(0);
                    }}
                  >
                    Jogos
                  </button>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${ps4View === 'trophies' ? 'active' : ''}`}
                    onClick={() => {
                      setPs4View('trophies');
                      setTrophySelectedIndex(0);
                    }}
                  >
                    Troféus
                  </button>
                  <button
                    type="button"
                    className="ps5-tab-btn"
                    onClick={() => setMediaOpen(true)}
                  >
                    Mídia
                  </button>
                  <span className="ps5-count">{filteredGames.length} na biblioteca</span>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${libraryTab !== 'trophies' ? 'active' : ''}`}
                    onClick={() => {
                      setLibraryTab('all');
                      setSelectedIndex(0);
                    }}
                  >
                    Jogos
                  </button>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${libraryTab === 'trophies' ? 'active' : ''}`}
                    onClick={() => {
                      setLibraryTab('trophies');
                      setTrophySelectedIndex(0);
                    }}
                  >
                    Troféus
                  </button>
                  <button
                    type="button"
                    className="ps5-tab-btn"
                    onClick={() => setMediaOpen(true)}
                  >
                    Mídia
                  </button>
                  <span className="ps5-count">{filteredGames.length} na biblioteca</span>
                </>
              )}
            </div>

            <div className="ps5-status-right">
              {isPs5Layout ? (
                <>
                  {bridge && !bridge.vigemInstalled && (
                    <button
                      type="button"
                      className="pill-action"
                      onClick={handleInstallVigem}
                      disabled={installingVigem}
                    >
                      {installingVigem ? 'Instalando...' : 'Instalar ViGEmBus'}
                    </button>
                  )}

                  <div className="ps5-top-search">
                    {ps5SearchOpen && (
                      <input
                        ref={ps5SearchInputRef}
                        type="search"
                        className="ps5-top-search-input"
                        placeholder="Buscar jogo..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onBlur={() => {
                          if (!search.trim()) setPs5SearchOpen(false);
                        }}
                      />
                    )}
                    <button
                      type="button"
                      className={`ps5-top-icon ${ps5SearchOpen ? 'active' : ''} ${
                        ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'search' ? 'ps5-top-focused' : ''
                      }`}
                      data-focus-label={
                        ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'search' ? 'Buscar' : undefined
                      }
                      onMouseEnter={() => {
                        const idx = ps5TopItems.findIndex((i) => i.id === 'search');
                        if (idx >= 0) setPs5TopIndex(idx);
                      }}
                      onClick={() => setPs5SearchOpen((v) => !v)}
                      title="Buscar jogos"
                      aria-label="Buscar jogos"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="11" cy="11" r="7" />
                        <path d="m20 20-3.8-3.8" />
                      </svg>
                    </button>
                  </div>

                  <button
                    type="button"
                    className={`ps5-top-icon notif-bell-btn ${hasNotifications ? 'has-update' : ''} ${
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'notifications' ? 'ps5-top-focused' : ''
                    }`}
                    data-focus-label={
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'notifications'
                        ? hasNotifications
                          ? `Notificações (${unreadNotifCount})`
                          : 'Notificações'
                        : undefined
                    }
                    onMouseEnter={() => {
                      const idx = ps5TopItems.findIndex((i) => i.id === 'notifications');
                      if (idx >= 0) setPs5TopIndex(idx);
                    }}
                    onClick={handleOpenUpdateModal}
                    title={
                      hasNotifications
                        ? `${unreadNotifCount} notificação(ões) pendente(s)`
                        : 'Notificações e atualizações'
                    }
                    aria-label="Notificações"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    {hasNotifications && <span className="notif-bell-dot" aria-hidden="true" />}
                  </button>

                  <button
                    type="button"
                    className={`ps5-top-icon ${
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'settings' ? 'ps5-top-focused' : ''
                    }`}
                    data-focus-label={
                      ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'settings' ? 'Configurações' : undefined
                    }
                    onMouseEnter={() => {
                      const idx = ps5TopItems.findIndex((i) => i.id === 'settings');
                      if (idx >= 0) setPs5TopIndex(idx);
                    }}
                    onClick={toggleHomeMenu}
                    title="Configurações (Home / PS)"
                    aria-label="Configurações"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                  </button>

                  <div className="ps5-avatar-wrap">
                    <button
                      type="button"
                      className={`ps5-avatar-btn ${
                        ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'profile' ? 'ps5-top-focused' : ''
                      }`}
                      data-focus-label={
                        ps5TopFocus &&
                        !ps5ProfileMenuOpen &&
                        ps5TopItems[ps5TopIndex]?.id === 'profile'
                          ? 'Perfil'
                          : undefined
                      }
                      onMouseEnter={() => {
                        const idx = ps5TopItems.findIndex((i) => i.id === 'profile');
                        if (idx >= 0) setPs5TopIndex(idx);
                      }}
                      onClick={() => {
                        setPs5ProfileMenuIndex(0);
                        setPs5ProfileMenuOpen((v) => !v);
                      }}
                      title="Perfil Onda Pixel"
                      aria-label="Abrir menu do perfil"
                    >
                      <img src={ondaPixelLogo} alt="Onda Pixel" />
                      <span className="ps5-avatar-online" />
                    </button>
                    {ps5ProfileMenuOpen && (
                      <div className="ps5-profile-menu" role="menu">
                        <div className="ps5-pm-header">
                          <strong>Onda Pixel</strong>
                          <small>{games.length} jogos · {captures.length} capturas</small>
                        </div>
                        {ps5ProfileMenuActions.map((act, idx) => (
                          <button
                            key={act.id}
                            type="button"
                            role="menuitem"
                            className={idx === ps5ProfileMenuIndex ? 'focused' : ''}
                            onMouseEnter={() => setPs5ProfileMenuIndex(idx)}
                            onClick={act.onSelect}
                          >
                            <span>{act.icon}</span> {act.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <span className="ps5-clock">{clockText}</span>

                  {(primaryTelemetry || controllers.length > 0) && (
                    <button
                      type="button"
                      className={`ps5-ctrl-badge ${
                        primaryTelemetry?.isCharging ? 'is-charging' : ''
                      } ${
                        ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'controller' ? 'ps5-top-focused' : ''
                      }`}
                      data-focus-label={
                        ps5TopFocus && ps5TopItems[ps5TopIndex]?.id === 'controller'
                          ? primaryTelemetry?.isCharging
                            ? 'Controle (Carregando)'
                            : 'Controle'
                          : undefined
                      }
                      onMouseEnter={() => {
                        const idx = ps5TopItems.findIndex((i) => i.id === 'controller');
                        if (idx >= 0) setPs5TopIndex(idx);
                      }}
                      onClick={handleOpenControllerSettings}
                      title={
                        primaryTelemetry
                          ? `${primaryTelemetry.name} — ${
                              primaryTelemetry.isCharging ? 'Carregando · ' : ''
                            }${primaryTelemetry.batteryLabel}`
                          : `${controllers.length} controle(s) conectado(s)`
                      }
                    >
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M6.5 7.5h11a4.5 4.5 0 0 1 4.4 5.4l-.8 3.6a2.6 2.6 0 0 1-4.4 1.2L14.8 16H9.2l-1.9 1.7a2.6 2.6 0 0 1-4.4-1.2l-.8-3.6A4.5 4.5 0 0 1 6.5 7.5zm.5 3v1.5H5.5v1.5H7V15h1.5v-1.5H10V12H8.5v-1.5H7zm9.5.8a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm2 1.9a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" />
                      </svg>
                      {primaryTelemetry && (
                        <span className="ps5-ctrl-bat">
                          {primaryTelemetry.isCharging && (
                            <span className="ctrl-charging-bolt" aria-label="Carregando">⚡</span>
                          )}
                          {primaryTelemetry.batteryPercent >= 0
                            ? `${primaryTelemetry.batteryPercent}%`
                            : primaryTelemetry.isWired
                            ? 'USB'
                            : primaryTelemetry.batteryLabel}
                          {primaryTelemetry.isCharging && (
                            <span className="ps5-ctrl-charging-label"> · Carregando</span>
                          )}
                        </span>
                      )}
                    </button>
                  )}
                </>
              ) : (
                <>
                  {primaryTelemetry ? (
                    <span
                      className={`ps5-chip ${primaryTelemetry.isCharging ? 'is-charging' : ''}`}
                      title={primaryTelemetry.name}
                    >
                      🎮 {primaryTelemetry.isCharging ? '⚡ Carregando · ' : ''}
                      {primaryTelemetry.batteryLabel}
                    </span>
                  ) : controllers.length > 0 ? (
                    <span className="ps5-chip">🎮 {controllers.length}</span>
                  ) : null}

                  {bridge && !bridge.vigemInstalled ? (
                    <button
                      type="button"
                      className="pill-action"
                      onClick={handleInstallVigem}
                      disabled={installingVigem}
                    >
                      {installingVigem ? 'Instalando...' : 'Instalar ViGEmBus'}
                    </button>
                  ) : (
                    <span
                      className={`ps5-driver-dot ${
                        bridge?.mode === 'emulating'
                          ? 'active'
                          : bridge?.mode === 'idle'
                          ? 'ok'
                          : 'warn'
                      }`}
                      title={bridge?.message || ''}
                    />
                  )}

                  <button
                    type="button"
                    className={`ps5-icon-btn notif-bell-btn ${hasNotifications ? 'has-update' : ''}`}
                    onClick={handleOpenUpdateModal}
                    title={
                      hasNotifications
                        ? `${unreadNotifCount} notificação(ões) pendente(s)`
                        : 'Notificações e atualizações'
                    }
                    aria-label="Notificações"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    {hasNotifications && <span className="notif-bell-dot" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    className="ps5-icon-btn"
                    onClick={toggleHomeMenu}
                    title="Configurações (Home / PS)"
                  >
                    ⚙
                  </button>
                  <button
                    type="button"
                    className="ps5-icon-btn"
                    onClick={handleToggleFullscreen}
                    title="Voltar para modo janela (F11)"
                  >
                    ⤡
                  </button>
                  <span className="ps5-clock">{clockText}</span>
                </>
              )}
            </div>
          </div>
        </header>
      ) : (
        <>
          <header className="topbar">
            <div className="brand">
              <div className="brand-logo">
                <img src={appIcon} alt="Pixelnite" className="brand-logo-img" />
              </div>
              <div>
                <h1>Pixelnite</h1>
                <span className="subtitle">Biblioteca console em PT-BR</span>
              </div>
            </div>

            <div className="topbar-actions">
              <input
                type="search"
                className="search-input"
                placeholder="Buscar jogo..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleToggleFullscreen}
                title="Alternar tela cheia (F11)"
              >
                {isFullscreen ? 'Janela' : 'Tela cheia'}
              </button>
              <button
                type="button"
                className={`btn btn-secondary notif-bell-btn notif-bell-text ${hasNotifications ? 'has-update' : ''}`}
                onClick={handleOpenUpdateModal}
                title={
                  hasNotifications
                    ? `${unreadNotifCount} notificação(ões) pendente(s)`
                    : 'Notificações e atualizações'
                }
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {hasNotifications && <span className="notif-bell-dot" aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={toggleHomeMenu}
                title="Abrir configurações (Home)"
              >
                Configurações
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleOpenScanner}
                title="Escanear pasta de jogos"
              >
                Escanear
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditingGame(null);
                  setModalOpen(true);
                }}
              >
                + Adicionar
              </button>
            </div>
          </header>

          <section className="status-strip">
            <div
              className={`status-pill ${
                telemetry.length > 0 || controllers.length > 0 ? 'ok' : 'muted'
              } ${primaryTelemetry?.isCharging ? 'is-charging' : ''}`}
            >
              <span className="dot" />
              {primaryTelemetry ? (
                <span>
                  <strong>{primaryTelemetry.name}:</strong>{' '}
                  {primaryTelemetry.isCharging ? (
                    <span className="ctrl-charging-pill inline">⚡ Carregando</span>
                  ) : null}{' '}
                  {primaryTelemetry.batteryLabel}
                  {telemetry.length > 1 ? ` (+${telemetry.length - 1})` : ''}
                </span>
              ) : controllers.length > 0 ? (
                <span>
                  <strong>{controllers.length} controle(s):</strong>{' '}
                  {shortenControllerName(controllers[0].id)}
                </span>
              ) : (
                <span>Nenhum controle detectado</span>
              )}
              <button
                type="button"
                className="pill-refresh"
                onClick={handleOpenControllerSettings}
                title="Configurar controle (LED e zona de drift)"
                aria-label="Configurar controle"
              >
                ⚙
              </button>
            </div>

            <div
              className={`status-pill ${
                bridge?.mode === 'emulating'
                  ? 'active'
                  : bridge?.mode === 'idle'
                  ? 'ok'
                  : 'warn'
              }`}
              title={bridge?.message || ''}
            >
              <span className="dot" />
              <span>{bridge?.message || 'Verificando driver ViGEmBus...'}</span>
              {bridge && !bridge.vigemInstalled && (
                <button
                  type="button"
                  className="pill-action"
                  onClick={handleInstallVigem}
                  disabled={installingVigem}
                >
                  {installingVigem ? 'Instalando...' : 'Instalar ViGEmBus'}
                </button>
              )}
              <button
                type="button"
                className="pill-refresh"
                onClick={handleRefreshBridge}
                title="Reverificar ViGEmBus e sidecar"
              >
                ↻
              </button>
            </div>
          </section>
        </>
      )}

      <main className="library-area">
        <div className="library-inner">
          {games.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">🕹️</div>
              <h2>Sua biblioteca está vazia</h2>
              <p>
                Adicione qualquer jogo <code>.exe</code> instalado fora das lojas. Você pode
                baixar capa, sinopse e troféus em PT-BR e ativar a emulação Xbox 360 por jogo.
              </p>
              <div className="empty-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setEditingGame(null);
                    setModalOpen(true);
                  }}
                >
                  + Adicionar primeiro jogo
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleOpenScanner}
                >
                  Escanear pasta de jogos
                </button>
              </div>
            </div>
          ) : isConsoleRibbon ? (
            <div className={`console-stage layout-${activeTheme.layout}`}>
              {isPs5Layout && !isFullscreen && (
                <div className="ps5-subtabs" role="tablist" aria-label="Seções PS5">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ps5View === 'home'}
                    className={`ps5-tab-btn ${ps5View === 'home' ? 'active' : ''}`}
                    onClick={() => {
                      setPs5View('home');
                      setSelectedIndex(0);
                    }}
                  >
                    Início
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ps5View === 'library'}
                    className={`ps5-tab-btn ${ps5View === 'library' ? 'active' : ''}`}
                    onClick={() => {
                      setPs5View('library');
                      setPs5LibraryTab('collection');
                      setSelectedIndex(0);
                    }}
                  >
                    Biblioteca
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={false}
                    className="ps5-tab-btn"
                    onClick={() => navigateToStore(null)}
                  >
                    Loja
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={false}
                    className="ps5-tab-btn"
                    onClick={() => setMediaOpen(true)}
                  >
                    Mídia
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ps5View === 'trophies'}
                    className={`ps5-tab-btn ${ps5View === 'trophies' ? 'active' : ''}`}
                    onClick={() => {
                      setPs5View('trophies');
                      setTrophySelectedIndex(0);
                    }}
                  >
                    Troféus
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ps5View === 'profile'}
                    className={`ps5-tab-btn ${ps5View === 'profile' ? 'active' : ''}`}
                    onClick={() => {
                      setPs5View('profile');
                    }}
                  >
                    Perfil
                  </button>
                  <span className="ps5-count">{filteredGames.length} jogo(s)</span>
                </div>
              )}

              {isPs4Layout && !isFullscreen && (
                <div className="ps5-subtabs" role="tablist" aria-label="Seções PS4">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ps4View === 'home'}
                    className={`ps5-tab-btn ${ps4View === 'home' ? 'active' : ''}`}
                    onClick={() => {
                      setPs4View('home');
                      setSelectedIndex(0);
                    }}
                  >
                    Jogos
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ps4View === 'trophies'}
                    className={`ps5-tab-btn ${ps4View === 'trophies' ? 'active' : ''}`}
                    onClick={() => {
                      setPs4View('trophies');
                      setTrophySelectedIndex(0);
                    }}
                  >
                    Troféus
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={false}
                    className="ps5-tab-btn"
                    onClick={() => setMediaOpen(true)}
                  >
                    Mídia
                  </button>
                  <span className="ps5-count">{filteredGames.length} jogo(s)</span>
                </div>
              )}

              {isPs5Layout && ps5View === 'profile' ? (
                <section className="ps5-profile-view" aria-label="Perfil Onda Pixel">
                  <div className="ps5-profile-hero">
                    <div className="ps5-profile-avatar">
                      <img src={ondaPixelLogo} alt="Onda Pixel" />
                      <span className="ps5-avatar-online lg" />
                    </div>
                    <div className="ps5-profile-identity">
                      <h2>Onda Pixel</h2>
                      <span>Biblioteca local · PC / Windows</span>
                    </div>
                  </div>

                  <div className="ps5-profile-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={ps5ProfileTab === 'overview'}
                      className={ps5ProfileTab === 'overview' ? 'active' : ''}
                      onClick={() => setPs5ProfileTab('overview')}
                    >
                      Visão Geral
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={ps5ProfileTab === 'games'}
                      className={ps5ProfileTab === 'games' ? 'active' : ''}
                      onClick={() => setPs5ProfileTab('games')}
                    >
                      Jogos
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={ps5ProfileTab === 'shared'}
                      className={ps5ProfileTab === 'shared' ? 'active' : ''}
                      onClick={() => setPs5ProfileTab('shared')}
                    >
                      Capturas (Shared)
                    </button>
                  </div>

                  {ps5ProfileTab === 'overview' ? (
                    <div className="ps5-overview-grid">
                      <div className="ps5-overview-card">
                        <span className="ps5-ov-icon">🏆</span>
                        <strong>{trophyTotals.unlocked}</strong>
                        <small>
                          Troféus conquistados
                          {trophyTotals.total > 0 ? ` de ${trophyTotals.total}` : ''}
                        </small>
                      </div>
                      <div className="ps5-overview-card">
                        <span className="ps5-ov-icon">🎮</span>
                        <strong>{games.length}</strong>
                        <small>Jogos na biblioteca</small>
                      </div>
                      <div className="ps5-overview-card">
                        <span className="ps5-ov-icon">⏱</span>
                        <strong>{formatPlayTime(totalPlayTimeSeconds)}</strong>
                        <small>Tempo total jogado</small>
                      </div>
                      <button
                        type="button"
                        className="ps5-overview-card clickable"
                        onClick={() => setPs5ProfileTab('shared')}
                      >
                        <span className="ps5-ov-icon">📷</span>
                        <strong>{captures.length}</strong>
                        <small>Capturas salvas (Shared)</small>
                      </button>
                    </div>
                  ) : ps5ProfileTab === 'games' ? (
                    <div className="ps5-profile-games">
                      <div className="ps5-pg-head">
                        <span>Jogados recentemente</span>
                        <span>Resumo de troféus</span>
                      </div>
                      <div className="ps5-games-list">
                        {ps5ProfileGames.map((g) => {
                          const cover = getGameCover(g);
                          const total = g.achievementsTotal || 0;
                          const unlocked = g.achievementsUnlocked || 0;
                          const pct = total > 0 ? Math.round((unlocked / total) * 100) : 0;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              className="ps5-pg-row"
                              onClick={() => handleLaunchOrStop(g)}
                            >
                              <div className="ps5-pg-thumb">
                                <SquareTileImage game={g} />
                              </div>
                              <div className="ps5-pg-info">
                                <strong>{g.title}</strong>
                                <span>
                                  Última sessão: {formatLastPlayed(g.lastPlayedAt, runningIds.has(g.id))}
                                  {' | '}Tempo total: {formatPlayTime(g.playTimeSeconds)}
                                </span>
                              </div>
                              <div className="ps5-pg-trophies">
                                {total > 0 ? (
                                  <>
                                    <strong>{pct}%</strong>
                                    <small>
                                      {unlocked}/{total}
                                    </small>
                                  </>
                                ) : (
                                  <small>—</small>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <CapturesView
                      captures={captures}
                      capturing={capturing}
                      onCaptureNow={handleCaptureScreen}
                      onImportImage={handleImportCapture}
                      onCopyCapture={handleCopyCapture}
onDeleteCapture={handleDeleteCapture}
                      onOpenFolder={handleOpenCapturesFolder}
                    />
                  )}
                </section>
              ) : isTrophiesView ? (
                <div className="console-trophies-wrap">
                  <TrophiesView
                    games={trophyGames}
                    runningIds={runningIds}
                    selectedIndex={trophySelectedIndex}
                    fetchingMetaId={fetchingMetaId}
                    fetchingAll={fetchingAll}
                    variant={isPs5Layout ? 'ps5' : 'default'}
                    detailGameId={trophyDetailGameId}
                    detailCardIndex={trophyDetailCardIndex}
                    onSelectIndex={setTrophySelectedIndex}
                    onOpenDetail={(id) => {
                      setTrophyDetailGameId(id);
                      setTrophyDetailCardIndex(0);
                    }}
                    onCloseDetail={() => {
                      setTrophyDetailGameId(null);
                      setTrophyDetailCardIndex(0);
                    }}
                    onSelectDetailCard={setTrophyDetailCardIndex}
                    onLaunchOrStop={handleLaunchOrStop}
                    onFetchGameMetadata={handleAutoFetchMetadata}
                    onFetchAllMetadata={handleFetchAllMetadata}
                  />
                </div>
              ) : isPs5Library ? (
                <section className="ps5-library-section">
                  <div className="ps5-lib-header">
                    <div className="ps5-lib-title-row">
                      <span className="ps5-lib-glyph" aria-hidden="true">
                        ⊞
                      </span>
                      <h2>Biblioteca de Jogos</h2>
                    </div>

                    <div className="ps5-lib-subtabs" role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={ps5LibraryTab === 'collection'}
                        className={ps5LibraryTab === 'collection' ? 'active' : ''}
                        onClick={() => setPs5LibraryTab('collection')}
                      >
                        Sua Coleção
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={ps5LibraryTab === 'recent'}
                        className={ps5LibraryTab === 'recent' ? 'active' : ''}
                        onClick={() => setPs5LibraryTab('recent')}
                      >
                        Recentes
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={ps5LibraryTab === 'wishlist'}
                        className={ps5LibraryTab === 'wishlist' ? 'active' : ''}
                        onClick={() => {
                          setPs5LibraryTab('wishlist');
                          setSelectedIndex(0);
                        }}
                      >
                        Lista de Desejos ({wishlist.length})
                      </button>
                    </div>

                    {ps5LibraryTab !== 'wishlist' && (
                      <div className="ps5-lib-meta-row">
                        <span>Todos: {ps5LibraryGames.length}</span>
                        <div className="ps5-lib-meta-controls">
                          {availableLibraryStores.length > 0 && (
                            <label className="ps5-lib-sort">
                              <span>Loja:</span>
                              <select
                                value={libraryStoreFilter}
                                onChange={(e) => {
                                  setLibraryStoreFilter(e.target.value as GameStoreFilterKey);
                                  setSelectedIndex(0);
                                }}
                              >
                                <option value="all">Todas as lojas ({games.length})</option>
                                {availableLibraryStores.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.label} ({st.count})
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          <label className="ps5-lib-sort">
                            <span>Ordenar por:</span>
                            <select
                              value={ps5LibrarySort}
                              onChange={(e) =>
                                setPs5LibrarySort(
                                  e.target.value as 'recent' | 'title' | 'playtime'
                                )
                              }
                            >
                              <option value="recent">Mais recentes</option>
                              <option value="title">A–Z</option>
                              <option value="playtime">Mais jogados</option>
                            </select>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>

                  {ps5LibraryTab === 'wishlist' ? (
                    <WishlistLibraryGrid
                      theme={effectiveTheme}
                      items={wishlist}
                      selectedIndex={selectedIndex}
                      checkingPromos={checkingWishlistPromos}
                      onSelectIndex={setSelectedIndex}
                      onOpenInStore={handleOpenWishlistItemInStore}
                      onOpenOfferUrl={handleOpenStoreOffer}
                      onRemove={handleRemoveFromWishlist}
                      onCheckPromos={() => runWishlistPromoCheck({ silent: false })}
                      onExploreStore={() => navigateToStore(null)}
                    />
                  ) : ps5LibraryGames.length === 0 ? (
                    <div className="ps5-lib-empty">
                      <h3>
                        {ps5LibraryTab === 'recent'
                          ? 'Nenhum jogo recente ainda'
                          : 'Nenhum jogo encontrado'}
                      </h3>
                      <p>
                        {ps5LibraryTab === 'recent'
                          ? 'Inicie um jogo da sua coleção para vê-lo aqui.'
                          : 'Tente limpar a busca ou trocar o filtro de loja.'}
                      </p>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          setPs5LibraryTab('collection');
                          setSearch('');
                          setLibraryStoreFilter('all');
                          setSelectedIndex(0);
                        }}
                      >
                        Ver toda a coleção
                      </button>
                    </div>
                  ) : (
                  <div ref={ps5LibGridRef} className="ps5-square-grid">
                    {ps5LibraryGames.map((game, idx) => {
                      const isSelected = idx === selectedIndex;
                      const isRunning = runningIds.has(game.id);
                      const cover = getGameCover(game);
                      const liveSec =
                        isRunning && startedAtMap[game.id]
                          ? Math.max(0, Math.floor((nowMs - startedAtMap[game.id]) / 1000))
                          : 0;

                      return (
                        <article
                          key={game.id}
                          ref={(el) => {
                            cardRefs.current[idx] = el;
                          }}
                          className={`ps5-square-card ${isSelected ? 'selected' : ''} ${
                            isRunning ? 'running' : ''
                          }`}
                          onClick={() => setSelectedIndex(idx)}
                          onDoubleClick={() => handleLaunchOrStop(game)}
                        >
                          <SquareTileImage game={game} />
                          <div className="ps5-square-scrim" />
                          <div className="ps5-square-label">
                            <span className="ps5-square-status">
                              {isRunning
                                ? `● ${formatDurationClock(liveSec)}`
                                : game.playTimeSeconds >= 60
                                ? formatPlayTime(game.playTimeSeconds)
                                : 'Instalado'}
                            </span>
                            <strong title={game.title}>{game.title}</strong>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  )}
                </section>
              ) : (
                <>
                  <div className="console-ribbon" role="list" aria-label="Jogos">
                    {filteredGames.map((game, idx) => {
                      const isSelected = idx === selectedIndex;
                      const isRunning = runningIds.has(game.id);
                      const cover = getGameCover(game);
                      const liveSec =
                        isRunning && startedAtMap[game.id]
                          ? Math.max(0, Math.floor((nowMs - startedAtMap[game.id]) / 1000))
                          : 0;

                      return (
                        <button
                          key={game.id}
                          type="button"
                          ref={(el) => {
                            cardRefs.current[idx] = el;
                          }}
                          className={`console-tile ${
                            isSelected &&
                            !ps5TopFocus &&
                            (!isPs5Layout || ps5HomeFocus === 'ribbon')
                              ? 'selected'
                              : isSelected && isPs5Layout
                              ? 'is-current'
                              : ''
                          } ${isRunning ? 'running' : ''}`}
                          onClick={() => {
                            setSelectedIndex(idx);
                            setPs5HomeFocus('ribbon');
                          }}
                          onDoubleClick={() => handleLaunchOrStop(game)}
                          title={game.title}
                        >
                          <SquareTileImage game={game} />
                          {isRunning && (
                            <span className="badge badge-running">
                              {formatDurationClock(liveSec)}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {isPs5Layout && (
                      <>
                        <button
                          type="button"
                          ref={(el) => {
                            cardRefs.current[filteredGames.length] = el;
                          }}
                          className={`console-tile console-tile-library ${
                            isLibraryTileSelected && !ps5TopFocus && ps5HomeFocus === 'ribbon'
                              ? 'selected'
                              : isLibraryTileSelected
                              ? 'is-current'
                              : ''
                          }`}
                          onClick={() => {
                            setPs5View('library');
                            setSelectedIndex(0);
                          }}
                          title="Biblioteca de Jogos"
                          aria-label="Abrir Biblioteca de Jogos"
                        >
                          <div className="library-tile-inner">
                            <svg
                              className="ps5-lib-tile-svg"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.9"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <rect x="3" y="3" width="7" height="7" rx="1.5" />
                              <rect x="14" y="3" width="7" height="7" rx="1.5" />
                              <rect x="3" y="14" width="7" height="7" rx="1.5" />
                              <rect x="14" y="14" width="7" height="7" rx="1.5" />
                            </svg>
                          </div>
                        </button>

                        <button
                          type="button"
                          ref={(el) => {
                            cardRefs.current[filteredGames.length + 1] = el;
                          }}
                          className={`console-tile console-tile-store ${
                            isPs5StoreTileSelected && !ps5TopFocus && ps5HomeFocus === 'ribbon'
                              ? 'selected'
                              : isPs5StoreTileSelected
                              ? 'is-current'
                              : ''
                          }`}
                          onClick={() => {
                            const sIdx = filteredGames.length + 1;
                            if (selectedIndex === sIdx) navigateToStore(null);
                            else setSelectedIndex(sIdx);
                          }}
                          onDoubleClick={() => navigateToStore(null)}
                          title="Loja"
                          aria-label="Abrir Loja"
                        >
                          <div className="store-tile-inner">
                            <PixelniteStoreEmblem size={46} />
                          </div>
                        </button>

                        <span
                          className="ps5-ribbon-title"
                          style={{ left: `${10 + selectedIndex * (108 + 14) + 158 + 16}px` }}
                          aria-hidden="true"
                        >
                          {isLibraryTileSelected
                            ? 'Biblioteca de Jogos'
                            : isPs5StoreTileSelected
                            ? 'Loja'
                            : selectedGame?.title || ''}
                        </span>
                      </>
                    )}
                  </div>

                  {isPs5StoreTileSelected ? (
                    <section className="console-details">
                      <div className="hero-title-row">
                        <h2>Loja</h2>
                      </div>
                      <p className="hero-synopsis">
                        Compare preços e promoções em tempo real na Steam, Nuuvem, Epic Games, GOG e mais — com alertas automáticos da sua Lista de Desejos.
                      </p>
                      <div className="hero-actions">
                        <button
                          type="button"
                          className={`btn btn-lg btn-primary console-play-btn ${
                            ps5HomeFocus === 'play' && !ps5TopFocus && updateBannerFocus === null
                              ? 'ps5-action-focused'
                              : ''
                          }`}
                          onClick={() => navigateToStore(null)}
                        >
                          Abrir Loja
                        </button>
                      </div>
                    </section>
                  ) : isLibraryTileSelected ? (
                    <section className="console-details">
                      <div className="hero-title-row">
                        <h2>Biblioteca de Jogos</h2>
                      </div>
                      <p className="hero-synopsis">
                        Veja todos os {filteredGames.length} jogo(s) da sua biblioteca em grade
                        completa, com tempo jogado e acesso rápido.
                      </p>
                      <div className="hero-actions">
                        <button
                          type="button"
                          className={`btn btn-lg btn-primary console-play-btn ${
                            ps5HomeFocus === 'play' && !ps5TopFocus && updateBannerFocus === null
                              ? 'ps5-action-focused'
                              : ''
                          }`}
                          onClick={() => {
                            setPs5View('library');
                            setPs5LibraryTab('collection');
                            setSelectedIndex(0);
                            setPs5HomeFocus('ribbon');
                          }}
                        >
                          Abrir Biblioteca
                        </button>
                      </div>
                    </section>
                  ) : (
                    selectedGame && (
                      isPs5Layout ? (
                        <div className="ps5-home-bottom-row">
                          <section className="console-details">
                            <div className="hero-title-row">
                              <h2>{selectedGame.title}</h2>
                              {selectedIsRunning && (
                                <span className="hero-chip running">
                                  ● Rodando · {formatDurationClock(selectedLiveSeconds)}
                                </span>
                              )}
                            </div>

                            <p className="ps5-home-synopsis">
                              {selectedGame.synopsis
                                ? selectedGame.synopsis
                                : 'Pressione ••• ou Y / △ para baixar sinopse e troféus em PT-BR.'}
                            </p>

                            <div className="hero-actions">
                              <button
                                type="button"
                                className={`btn btn-lg ${
                                  selectedIsRunning ? 'btn-danger' : 'btn-primary console-play-btn'
                                } ${
                                  ps5HomeFocus === 'play' &&
                                  !ps5TopFocus &&
                                  updateBannerFocus === null
                                    ? 'ps5-action-focused'
                                    : ''
                                }`}
                                onClick={() => handleLaunchOrStop(selectedGame)}
                              >
                                {selectedIsRunning ? 'Retomar jogo' : 'Jogar'}
                              </button>
                              <div className="ps5-more-wrap">
                                <button
                                  type="button"
                                  className={`ps5-more-btn ${
                                    ps5HomeFocus === 'more' &&
                                    !ps5TopFocus &&
                                    updateBannerFocus === null
                                      ? 'ps5-action-focused'
                                      : ''
                                  }`}
                                  onClick={() => {
                                    setPs5HomeFocus('more');
                                    setPs5MoreMenuIndex(0);
                                    setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
                                    setPs5MoreMenuOpen((v) => !v);
                                  }}
                                  title="Mais opções (Start / O)"
                                  aria-label="Mais opções"
                                  aria-expanded={ps5MoreMenuOpen}
                                >
                                  •••
                                </button>
                                {ps5MoreMenuOpen && ps5MoreMenuActions.length > 0 && (
                                  <div className="ps5-more-menu" role="menu">
                                    {ps5MoreMenuActions.map((act, idx) => (
                                      <button
                                        key={act.id}
                                        type="button"
                                        role="menuitem"
                                        disabled={act.disabled}
                                        className={`${idx === ps5MoreMenuIndex ? 'focused' : ''} ${
                                          act.danger ? 'danger' : ''
                                        } ${act.primary ? 'primary' : ''}`.trim()}
                                        onMouseEnter={() => {
                                          if (idx !== ps5MoreMenuIndex) {
                                            setPs5MoreConfirmDelete(false); setPs5MoreConfirmUninstall(false);
                                            setPs5MoreMenuIndex(idx);
                                          }
                                        }}
                                        onClick={act.onSelect}
                                      >
                                        {act.label}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </section>

                          <aside className="ps5-home-stats" aria-label="Estatísticas do jogo">
                            <div className="ps5-home-stat">
                              <span className="ps5-home-stat-label">Tempo jogado</span>
                              <strong>
                                {formatPlayTime(
                                  selectedGame.playTimeSeconds + selectedLiveSeconds
                                )}
                              </strong>
                            </div>
                            {selectedGame.achievementsTotal &&
                            selectedGame.achievementsTotal > 0 ? (
                              <button
                                type="button"
                                className="ps5-home-stat clickable"
                                onClick={() => {
                                  setPs5View('trophies');
                                  setTrophyDetailGameId(selectedGame.id);
                                  setTrophyDetailCardIndex(0);
                                }}
                                title="Ver troféus deste jogo"
                              >
                                <span className="ps5-home-stat-label">Troféus</span>
                                <strong>
                                  {selectedGame.achievementsUnlocked || 0}/
                                  {selectedGame.achievementsTotal} ·{' '}
                                  {Math.round(
                                    ((selectedGame.achievementsUnlocked || 0) /
                                      selectedGame.achievementsTotal) *
                                      100
                                  )}
                                  %
                                </strong>
                              </button>
                            ) : null}
                          </aside>
                        </div>
                      ) : (
                        <section className="console-details">
                          <div className="hero-title-row">
                            <h2>{selectedGame.title}</h2>
                            {selectedGame.emulateXInput && (
                              <span className="hero-chip accent">XInput</span>
                            )}
                            {selectedIsRunning && (
                              <span className="hero-chip running">
                                ● Rodando · {formatDurationClock(selectedLiveSeconds)}
                              </span>
                            )}
                          </div>

                          <div className="hero-meta-row">
                            {selectedGame.developer && <span>{selectedGame.developer}</span>}
                            {selectedGame.releaseDate && <span>{selectedGame.releaseDate}</span>}
                            <span>
                              Tempo total:{' '}
                              <strong>
                                {formatPlayTime(selectedGame.playTimeSeconds + selectedLiveSeconds)}
                              </strong>
                            </span>
                            {selectedGame.genres &&
                              selectedGame.genres.slice(0, 3).map((genre) => (
                                <span key={genre} className="hero-genre">
                                  {genre}
                                </span>
                              ))}
                          </div>

                          <p className="hero-synopsis">
                            {selectedGame.synopsis
                              ? selectedGame.synopsis
                              : 'Sem sinopse ainda. Pressione Y / △ ou clique em "Baixar info PT-BR" para buscar capa, sinopse e troféus na Steam.'}
                          </p>

                          {selectedGame.achievementsTotal && selectedGame.achievementsTotal > 0 ? (
                            <div className="trophy-section">
                              <span className="trophy-count">
                                🏆 {selectedGame.achievementsUnlocked || 0} /{' '}
                                {selectedGame.achievementsTotal} troféus
                              </span>
                              {selectedGame.achievements && selectedGame.achievements.length > 0 && (
                                <div className="trophy-strip">
                                  {selectedGame.achievements.slice(0, 6).map((ach) => (
                                    <div
                                      key={`${ach.name}-${ach.iconUrl}`}
                                      className="trophy-item"
                                      title={ach.name}
                                    >
                                      <img src={ach.iconUrl} alt={ach.name} />
                                      <span>{ach.name}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : null}

                          <div className="hero-actions">
                            <button
                              type="button"
                              className={`btn btn-lg ${
                                selectedIsRunning ? 'btn-danger' : 'btn-primary console-play-btn'
                              }`}
                              onClick={() => handleLaunchOrStop(selectedGame)}
                            >
                              {selectedIsRunning ? 'Retomar jogo' : '▶ Jogar'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={fetchingMetaId === selectedGame.id}
                              onClick={() => handleAutoFetchMetadata(selectedGame)}
                            >
                              {fetchingMetaId === selectedGame.id
                                ? 'Buscando...'
                                : 'Baixar info PT-BR'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => {
                                setEditingGame(selectedGame);
                                setModalOpen(true);
                              }}
                            >
                              Editar
                            </button>
                          </div>
                        </section>
                      )
                    )
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              {libraryTab !== 'trophies' && selectedGame && (
                <section className="hero-panel">
                  {selectedHeroImage && (
                    <img
                      className="hero-backdrop"
                      src={selectedHeroImage}
                      alt=""
                      aria-hidden="true"
                    />
                  )}
                  <div className="hero-scrim" />

                  <div className="hero-content">
                    <div className="hero-cover">
                      {selectedCover ? (
                        <img src={selectedCover} alt={selectedGame.title} />
                      ) : (
                        <div className="cover-placeholder">
                          <span>{selectedGame.title.slice(0, 2).toUpperCase()}</span>
                        </div>
                      )}
                    </div>

                    <div className="hero-info">
                      <div className="hero-title-row">
                        <h2>{selectedGame.title}</h2>
                        {selectedGame.emulateXInput && (
                          <span className="hero-chip accent">XInput</span>
                        )}
                        {selectedIsRunning && (
                          <span className="hero-chip running">
                            ● Rodando · {formatDurationClock(selectedLiveSeconds)}
                          </span>
                        )}
                      </div>

                      <div className="hero-meta-row">
                        {selectedGame.developer && <span>{selectedGame.developer}</span>}
                        {selectedGame.releaseDate && <span>{selectedGame.releaseDate}</span>}
                        <span>
                          Tempo total:{' '}
                          <strong>
                            {formatPlayTime(selectedGame.playTimeSeconds + selectedLiveSeconds)}
                          </strong>
                        </span>
                        {selectedGame.genres &&
                          selectedGame.genres.slice(0, 3).map((genre) => (
                            <span key={genre} className="hero-genre">
                              {genre}
                            </span>
                          ))}
                      </div>

                      <p className="hero-synopsis">
                        {selectedGame.synopsis
                          ? selectedGame.synopsis
                          : 'Sem sinopse ainda. Pressione Y / △ ou clique em "Baixar info PT-BR" para buscar capa, sinopse e troféus na Steam.'}
                      </p>

                      {selectedGame.achievementsTotal && selectedGame.achievementsTotal > 0 ? (
                        <div className="trophy-section">
                          <span className="trophy-count">
                            🏆 {selectedGame.achievementsUnlocked || 0} /{' '}
                            {selectedGame.achievementsTotal} troféus
                          </span>
                          {selectedGame.achievements && selectedGame.achievements.length > 0 && (
                            <div className="trophy-strip">
                              {selectedGame.achievements.slice(0, 6).map((ach) => (
                                <div
                                  key={`${ach.name}-${ach.iconUrl}`}
                                  className="trophy-item"
                                  title={ach.name}
                                >
                                  <img src={ach.iconUrl} alt={ach.name} />
                                  <span>{ach.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : null}

                      <div className="hero-actions">
                        <button
                          type="button"
                          className={`btn btn-lg ${selectedIsRunning ? 'btn-danger' : 'btn-primary'}`}
                          onClick={() => handleLaunchOrStop(selectedGame)}
                        >
                          {selectedIsRunning ? 'Retomar jogo' : '▶ Jogar'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={fetchingMetaId === selectedGame.id}
                          onClick={() => handleAutoFetchMetadata(selectedGame)}
                        >
                          {fetchingMetaId === selectedGame.id
                            ? 'Buscando...'
                            : 'Baixar info PT-BR'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setEditingGame(selectedGame);
                            setModalOpen(true);
                          }}
                        >
                          Editar
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              <section className="shelf-section">
                <div className="shelf-header">
                  <div className="shelf-tabs" role="tablist" aria-label="Filtro da biblioteca">
                    {inputMode !== 'keyboard' && (
                      <span className="shelf-tab-prompt">
                        <ButtonPrompt mode={inputMode} action="prev-tab" size="sm" />
                      </span>
                    )}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={libraryTab === 'all'}
                      className={`shelf-tab ${libraryTab === 'all' ? 'active' : ''}`}
                      onClick={() => setLibraryTab('all')}
                    >
                      Biblioteca
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={libraryTab === 'recent'}
                      className={`shelf-tab ${libraryTab === 'recent' ? 'active' : ''}`}
                      onClick={() => setLibraryTab('recent')}
                    >
                      Últimos jogados
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={libraryTab === 'trophies'}
                      className={`shelf-tab ${libraryTab === 'trophies' ? 'active' : ''}`}
                      onClick={() => setLibraryTab('trophies')}
                    >
                      🏆 Troféus
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={libraryTab === 'wishlist'}
                      className={`shelf-tab ${libraryTab === 'wishlist' ? 'active' : ''}`}
                      onClick={() => {
                        setLibraryTab('wishlist');
                        setSelectedIndex(0);
                      }}
                    >
                      Lista de Desejos ({wishlist.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={false}
                      className="shelf-tab"
                      onClick={() => navigateToStore(null)}
                    >
                      Loja
                    </button>
                    {inputMode !== 'keyboard' && (
                      <span className="shelf-tab-prompt">
                        <ButtonPrompt mode={inputMode} action="next-tab" size="sm" />
                      </span>
                    )}
                  </div>
                  <div className="shelf-header-right">
                    {(libraryTab === 'all' || libraryTab === 'recent') && availableLibraryStores.length > 0 && (
                      <select
                        className="shelf-store-select"
                        aria-label="Filtrar por loja"
                        value={libraryStoreFilter}
                        onChange={(e) => {
                          setLibraryStoreFilter(e.target.value as GameStoreFilterKey);
                          setSelectedIndex(0);
                        }}
                      >
                        <option value="all">Todas as lojas ({games.length})</option>
                        {availableLibraryStores.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.label} ({st.count})
                          </option>
                        ))}
                      </select>
                    )}
                    <span>
                      {libraryTab === 'trophies'
                        ? `${trophyTotals.unlocked} / ${trophyTotals.total} troféus`
                        : `${filteredGames.length} jogo(s)`}
                    </span>
                  </div>
                </div>

                {libraryTab === 'wishlist' ? (
                  <WishlistLibraryGrid
                    theme={effectiveTheme}
                    items={wishlist}
                    selectedIndex={selectedIndex}
                    checkingPromos={checkingWishlistPromos}
                    onSelectIndex={setSelectedIndex}
                    onOpenInStore={handleOpenWishlistItemInStore}
                    onOpenOfferUrl={handleOpenStoreOffer}
                    onRemove={handleRemoveFromWishlist}
                    onCheckPromos={() => runWishlistPromoCheck({ silent: false })}
                    onExploreStore={() => navigateToStore(null)}
                  />
                ) : libraryTab === 'trophies' ? (
                  <TrophiesView
                    games={trophyGames}
                    runningIds={runningIds}
                    selectedIndex={trophySelectedIndex}
                    fetchingMetaId={fetchingMetaId}
                    fetchingAll={fetchingAll}
                    detailGameId={trophyDetailGameId}
                    detailCardIndex={trophyDetailCardIndex}
                    onSelectIndex={setTrophySelectedIndex}
                    onOpenDetail={(id) => {
                      setTrophyDetailGameId(id);
                      setTrophyDetailCardIndex(0);
                    }}
                    onCloseDetail={() => {
                      setTrophyDetailGameId(null);
                      setTrophyDetailCardIndex(0);
                    }}
                    onSelectDetailCard={setTrophyDetailCardIndex}
                    onLaunchOrStop={handleLaunchOrStop}
                    onFetchGameMetadata={handleAutoFetchMetadata}
                    onFetchAllMetadata={handleFetchAllMetadata}
                  />
                ) : filteredGames.length === 0 ? (
                  <div className="recent-empty">
                    <p>
                      {libraryTab === 'recent'
                        ? 'Nenhum jogo recente ainda. Abra um jogo para aparecer aqui.'
                        : 'Nenhum jogo encontrado para esta busca.'}
                    </p>
                    {libraryTab === 'recent' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setLibraryTab('all')}
                      >
                        Ver biblioteca completa
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="game-grid">
                  {filteredGames.map((game, idx) => {
                    const isSelected = idx === selectedIndex;
                    const isRunning = runningIds.has(game.id);
                    const cover = getGameCover(game);
                    const liveSec =
                      isRunning && startedAtMap[game.id]
                        ? Math.max(0, Math.floor((nowMs - startedAtMap[game.id]) / 1000))
                        : 0;

                    return (
                      <article
                        key={game.id}
                        ref={(el) => {
                          cardRefs.current[idx] = el;
                        }}
                        className={`game-card ${isSelected ? 'selected' : ''} ${
                          isRunning ? 'running' : ''
                        }`}
                        onClick={() => setSelectedIndex(idx)}
                        onDoubleClick={() => handleLaunchOrStop(game)}
                      >
                        <div className="card-cover">
                          {cover ? (
                            <img src={cover} alt={game.title} />
                          ) : (
                            <div className="cover-placeholder">
                              <span>{game.title.slice(0, 2).toUpperCase()}</span>
                            </div>
                          )}
                          {isRunning && (
                            <span className="badge badge-running">
                              {formatDurationClock(liveSec)}
                            </span>
                          )}
                        </div>

                        <div className="card-body">
                          <h3 title={game.title}>{game.title}</h3>
                          <span className="meta">
                            {formatPlayTime(game.playTimeSeconds + liveSec)}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {isPs5Layout && isFullscreen && ps5View === 'home' ? (
        <footer className="ps5-home-footer">
          <div className="ps5-home-footer-line" aria-hidden="true" />
          <button
            type="button"
            className="ps5-home-footer-chevron"
            onClick={() => {
              setPs5View('library');
              setSelectedIndex(0);
            }}
            title="Abrir Biblioteca"
            aria-label="Abrir Biblioteca"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 15 6-6 6 6" />
            </svg>
          </button>
          <div className="ps5-home-footer-line" aria-hidden="true" />
        </footer>
      ) : (
        <footer className="hint-bar">
          {inputMode === 'keyboard' ? (
            <>
              <PromptItem mode={inputMode} action="dpad" label="Navegar" />
              {isTrophiesView && trophyDetailGameId ? (
                <PromptItem mode={inputMode} action="back" label="Voltar" />
              ) : (
                <PromptItem
                  mode={inputMode}
                  action="confirm"
                  label={isTrophiesView ? 'Ver troféus' : 'Jogar'}
                />
              )}
              <PromptItem mode={inputMode} action="shoulders" label="Abas" />
              <PromptItem mode={inputMode} action="home" label="Menu" />
              <PromptItem mode={inputMode} action="fullscreen" label="Tela cheia" />
            </>
          ) : (
            <>
              <PromptItem mode={inputMode} action="dpad" label="Navegar" />
              {isTrophiesView && trophyDetailGameId ? (
                <PromptItem mode={inputMode} action="back" label="Voltar" />
              ) : (
                <PromptItem
                  mode={inputMode}
                  action="confirm"
                  label={isTrophiesView ? 'Ver troféus' : 'Jogar'}
                />
              )}
              <PromptItem mode={inputMode} action="metadata" label="Info PT-BR" />
              <PromptItem mode={inputMode} action="edit" label="Editar" />
              <PromptItem mode={inputMode} action="shoulders" label="Abas" />
              <PromptItem mode={inputMode} action="home" label="Menu" />
            </>
          )}
        </footer>
      )}
        </>
      )}

      {ondaPixelOpen && !introPlaying && (
        <div
          className={`opm-screen-overlay opm-theme--${effectiveTheme}`}
          role="dialog"
          aria-modal="true"
          aria-label="Media Pixel"
        >
          <Suspense fallback={<div className="opm-lazy-loading">Carregando Media Pixel...</div>}>
            <OndaPixelMediaView
              theme={effectiveTheme}
              inputMode={inputMode}
              isFullscreen={isFullscreen}
              navHandlerRef={ondaPixelNavRef}
              onPlayerActiveChange={(active) => {
                ondaPlayerActiveRef.current = active;
              }}
              onBack={() => {
                ondaPlayerActiveRef.current = false;
                setOndaPixelOpen(false);
              }}
              onToast={showToast}
            />
          </Suspense>
        </div>
      )}

      {mediaOpen && !ondaPixelOpen && !introPlaying && (
        <div
          className={`media-screen-overlay media-screen--${effectiveTheme}`}
          role="dialog"
          aria-modal="true"
          aria-label="Mídia"
        >
          <MediaHubView
            theme={effectiveTheme}
            inputMode={inputMode}
            isFullscreen={isFullscreen}
            activeSession={activeMedia}
            navHandlerRef={mediaHubNavRef}
            onLoadApps={async (forceRefresh) => ((await GetMediaApps(forceRefresh)) as MediaAppInfo[]) || []}
            onLaunchMedia={async (appId) => {
              try {
                const res = (await LaunchMediaApp(appId)) as MediaLaunchResult;
                if (res?.message) showToast(res.message);
                return res;
              } catch (err) {
                showToast(`Erro ao abrir mídia: ${String(err)}`);
                return null;
              }
            }}
            onOpenOndaPixel={() => setOndaPixelOpen(true)}
            onFocusMedia={async () => {
              const ok = await FocusActiveMedia();
              if (!ok) showToast('Não foi possível focar a janela de mídia.');
              return Boolean(ok);
            }}
            onCloseMedia={async () => {
              try {
                await CloseActiveMedia();
                showToast('App de mídia fechado.');
              } catch (err) {
                showToast(`Erro ao fechar mídia: ${String(err)}`);
              }
            }}
            onOpenStorePage={async (appId) => {
              try {
                await OpenMediaStorePage(appId);
              } catch (err) {
                showToast(`Erro ao abrir Microsoft Store: ${String(err)}`);
              }
            }}
            onBack={() => setMediaOpen(false)}
          />
        </div>
      )}

      {storeOpen && !introPlaying && (
        <div
          className={`store-screen-overlay store-screen--${effectiveTheme}`}
          role="dialog"
          aria-modal="true"
          aria-label="Loja"
        >
          <StoreDealsView
            theme={effectiveTheme}
            inputMode={inputMode}
            isFullscreen={isFullscreen}
            navHandlerRef={storeDealsNavRef}
            wishlist={wishlist}
            initialDetailDeal={storeInitialDetail}
            onClearInitialDetail={() => setStoreInitialDetail(null)}
            onSearchDeals={async (q) => ((await SearchStoreDeals(q)) as GameDealGroup[]) || []}
            onGetFeaturedDeals={async () => ((await GetFeaturedStoreDeals()) as GameDealGroup[]) || []}
            onGetCategoryDeals={async (cat) => ((await GetStoreDealsByCategory(cat)) as GameDealGroup[]) || []}
            onGetGameMedia={async (appId, title) => ((await GetStoreGameMedia(appId, title)) as GameMediaInfo) || null}
            onGetGameReviews={async (appId, title, filter) => ((await GetStoreGameReviews(appId, title, filter || 'all')) as GameReviewsInfo) || null}
            onCompareGameOffers={async (appId, title) => ((await CompareStoreGameOffers(appId, title)) as GameDealGroup) || null}
            onToggleWishlist={handleToggleWishlist}
            onOpenOfferUrl={handleOpenStoreOffer}
            onBack={() => setStoreOpen(false)}
          />
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}

      {controllerNotice && !introPlaying && (
        <aside
          className={`controller-connect-toast ${controllerNotice.fading ? 'is-fading' : ''} ${
            controllerNotice.charging ? 'is-charging' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="cct-icon" aria-hidden="true">
            {controllerNotice.charging ? '⚡' : '🎮'}
          </span>
          <div className="cct-text">
            <strong>{controllerNotice.name}</strong>
            <small>{controllerNotice.sub}</small>
          </div>
        </aside>
      )}

      {ps4OptionsOpen && ps4OptionsActions.length > 0 && (
        <div
          className={`ps4-options-overlay game-options-overlay theme-${effectiveTheme}`}
          onClick={() => {
            setPs4OptionsOpen(false);
            setPs4ConfirmDelete(false); setPs4ConfirmUninstall(false);
          }}
        >
          <aside
            className="ps4-options-drawer game-options-drawer"
            onClick={(e) => e.stopPropagation()}
            role="menu"
            aria-label={`Opções de ${(optionsTargetGame || selectedGame || activeGame)?.title || 'Jogo'}`}
          >
            <div className="ps4-options-title">
              <span>{(optionsTargetGame || selectedGame || activeGame)?.title || 'Jogo em execução'}</span>
              {(activeGame || canReturnToGame) && (
                <small className="game-options-live-badge">EM EXECUÇÃO</small>
              )}
            </div>
            <div className="ps4-options-list">
              {ps4OptionsActions.map((opt, idx) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitem"
                  className={`ps4-options-item ${
                    idx === ps4OptionsIndex ? 'focused' : ''
                  } ${opt.danger ? 'danger' : ''} ${opt.primary ? 'primary' : ''}`}
                  onMouseEnter={() => {
                    if (idx !== ps4OptionsIndex) {
                      setPs4ConfirmDelete(false);
                      setPs4ConfirmUninstall(false);
                      setPs4OptionsIndex(idx);
                    }
                  }}
                  onClick={opt.onSelect}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="game-options-footer">
              <PromptItem mode={inputMode} action="dpad-ud" label="Mover" />
              <PromptItem mode={inputMode} action="confirm" label="OK" />
              <PromptItem mode={inputMode} action="back" label="Fechar" />
            </div>
          </aside>
        </div>
      )}

      {trophyToast && (
        <aside
          className={`trophy-toast-card theme-${effectiveTheme} tier-${trophyToast.tier || 'bronze'}`}
          role="status"
          aria-live="polite"
          onClick={() => setTrophyToast(null)}
        >
          <div className="trophy-toast-art" aria-hidden="true">
            {trophyToast.iconUrl ? (
              <img src={trophyToast.iconUrl} alt="" />
            ) : (
              <TrophyTierIcon
                tier={(trophyToast.tier as 'platinum' | 'gold' | 'silver' | 'bronze') || 'bronze'}
                size={34}
              />
            )}
          </div>
          <div className="trophy-toast-body">
            <div className="trophy-toast-headline">
              <TrophyTierIcon
                tier={(trophyToast.tier as 'platinum' | 'gold' | 'silver' | 'bronze') || 'bronze'}
                size={21}
                className="trophy-toast-cup"
              />
              <strong className="trophy-toast-title">{trophyToast.name}</strong>
            </div>
            <small className="trophy-toast-sub">
              {effectiveTheme === 'steamdeck' || effectiveTheme === 'xbox'
                ? 'Conquista desbloqueada!'
                : 'Troféu conquistado!'}
              {trophyToast.gameTitle && trophyToast.gameTitle.toLowerCase() !== 'pixelnite'
                ? ` · ${trophyToast.gameTitle}`
                : ''}
            </small>
          </div>
        </aside>
      )}

      {wishlistToast && !introPlaying && (
        <aside
          className={`ps5-wishlist-toast wl-toast-${wishlistToast.kind} wl-theme-${effectiveTheme}`}
          role="status"
          onClick={() => {
            if (wishlistToast.onClick) {
              wishlistToast.onClick();
              setWishlistToast(null);
            }
          }}
        >
          <div className="ps5-wt-thumb">
            {wishlistToast.coverUrl ? (
              <img src={wishlistToast.coverUrl} alt="" />
            ) : (
              <span>
                {wishlistToast.kind === 'promo'
                  ? '%'
                  : wishlistToast.kind === 'removed'
                  ? '−'
                  : '♥'}
              </span>
            )}
          </div>
          <div className="ps5-wt-text">
            <span className="ps5-wt-title">{wishlistToast.title}</span>
            <strong className="ps5-wt-msg">{wishlistToast.message}</strong>
          </div>
        </aside>
      )}

      {isUpdateBannerVisible && updateInfo && (
        <aside
          className={`update-front-banner update-banner--${effectiveTheme} ${
            updateBannerFocus !== null ? 'is-focused' : ''
          }`}
          role="status"
          aria-label="Atualização disponível"
        >
          <div className="update-card-top">
            <div className="update-card-brand">
              <div className="update-banner-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3v12" />
                  <path d="m7 10 5 5 5-5" />
                  <path d="M5 20h14" />
                </svg>
              </div>
              <span className="update-card-kicker">Atualização do sistema</span>
            </div>
            <span className="update-card-ver">{updateInfo.latestVersion}</span>
            <button
              type="button"
              className="update-banner-close"
              onClick={() => {
                setUpdateBannerFocus(null);
                handleDismissUpdateBanner();
              }}
              aria-label="Dispensar aviso"
              title="Dispensar aviso"
            >
              ×
            </button>
          </div>

          <div className="update-card-body">
            <strong>Nova versão disponível</strong>
            <p>O Pixelnite {updateInfo.latestVersion} está pronto para instalar.</p>
          </div>

          <div className="update-card-actions">
            <button
              type="button"
              className={`update-banner-cta ${
                updateBannerFocus === 'cta' ? 'is-focused' : ''
              }`}
              onMouseEnter={() => setUpdateBannerFocus('cta')}
              onClick={() => {
                setUpdateBannerFocus(null);
                handleOpenUpdateModal();
              }}
            >
              Atualizar
            </button>
            <button
              type="button"
              className={`update-banner-later ${
                updateBannerFocus === 'close' ? 'is-focused' : ''
              }`}
              onMouseEnter={() => setUpdateBannerFocus('close')}
              onClick={() => {
                setUpdateBannerFocus(null);
                handleDismissUpdateBanner();
              }}
            >
              Mais tarde
            </button>
          </div>
        </aside>
      )}

      <UpdateModal
        isOpen={updateModalOpen}
        theme={effectiveTheme}
        inputMode={inputMode}
        isFullscreen={isFullscreen}
        appVersion={appVersion}
        updateInfo={updateInfo}
        promoNotifications={promoNotifications}
        checking={checkingUpdates}
        downloading={downloadingUpdate}
        progress={updateProgress}
        downloadedPath={downloadedUpdatePath}
        errorMessage={updateError}
        navHandlerRef={updateModalNavRef}
        onClose={() => {
          if (!downloadingUpdate) setUpdateModalOpen(false);
        }}
        onDownload={handleDownloadUpdate}
        onOpenReleaseUrl={handleOpenUpdateReleaseUrl}
        onOpenLink={(url) => OpenUpdateURL(url)}
        onCheckUpdates={handleManualRecheckUpdates}
        onOpenPromoOffer={handleOpenPromoNotification}
        onClearNotifications={handleClearNotifications}
      />

      <QuickMenu
        isOpen={quickMenuOpen}
        theme={effectiveTheme}
        inputMode={inputMode}
        clockText={clockText}
        activeGame={activeGame}
        activeMediaName={activeMedia?.active ? activeMedia.appName : ''}
        liveSeconds={
          activeGame && startedAtMap[activeGame.id]
            ? Math.max(0, Math.floor((nowMs - startedAtMap[activeGame.id]) / 1000))
            : 0
        }
        canReturnToGame={canReturnToGame}
        isFullscreen={isFullscreen}
        controllers={telemetry}
        fallbackControllers={controllers}
        navHandlerRef={quickMenuNavRef}
        onClose={() => setQuickMenuOpen(false)}
        onResumeGame={handleResumeGame}
        onStopActiveGame={() => {
          if (activeGame) {
            handleStopGame(activeGame);
            setQuickMenuOpen(false);
          }
        }}
        onCloseActiveMedia={async () => {
          setQuickMenuOpen(false);
          try {
            await CloseActiveMedia();
            showToast('App de mídia fechado.');
          } catch (err) {
            showToast(`Erro ao fechar mídia: ${String(err)}`);
          }
        }}
        onCaptureScreen={() => {
          setQuickMenuOpen(false);
          handleCaptureScreen();
        }}
        onGoHome={handleGoHome}
        onOpenControllerSettings={() => {
          setQuickMenuOpen(false);
          handleOpenControllerSettings();
        }}
        onOpenSettings={() => {
          setQuickMenuOpen(false);
          setHomeMenuOpen(true);
        }}
        onToggleFullscreen={handleToggleFullscreen}
        onQuitApp={() => {
          setQuickMenuOpen(false);
          QuitApp();
        }}
        onShutdownPC={async () => {
          setQuickMenuOpen(false);
          try {
            await ShutdownPC();
          } catch (err) {
            showToast(`Falha ao desligar computador: ${String(err)}`);
          }
        }}
      />

      <HomeMenu
        isOpen={homeMenuOpen}
        controllers={telemetry}
        fallbackControllers={controllers}
        bridge={bridge}
        isFullscreen={isFullscreen}
        activeGame={activeGame}
        gamesCount={games.length}
        capturesCount={captures.length}
        clockText={clockText}
        settings={settings}
        displayTheme={effectiveTheme}
        inputMode={inputMode}
        navHandlerRef={homeMenuNavRef}
        onClose={() => setHomeMenuOpen(false)}
        onToggleFullscreen={handleToggleFullscreen}
        onToggleStartFullscreen={handleToggleStartFullscreen}
        onToggleUiSounds={handleToggleUiSounds}
        onToggleTrophyNotifications={handleToggleTrophyNotifications}
        onTestTrophyNotification={() => {
          TestTrophyNotification().catch(() => {});
        }}
        onStopActiveGame={() => {
          if (activeGame) {
            handleStopGame(activeGame);
            setHomeMenuOpen(false);
          }
        }}
        onRefreshBridge={handleRefreshBridge}
        onSelectTheme={handleSelectTheme}
        onAddGame={handleAddGameFromSettings}
        onOpenControllerSettings={handleOpenControllerSettings}
        onOpenScanner={handleOpenScanner}
        onOpenSteamSync={handleOpenSteamSync}
        onOpenEmulators={() => {
          setHomeMenuOpen(false);
          setEmulatorsModalOpen(true);
        }}
        onOpenPlugins={() => {
          setHomeMenuOpen(false);
          setPluginsModalOpen(true);
        }}
        storesOverview={storesOverview}
        onOpenStoreSync={handleOpenStoreSync}
        appVersion={appVersion}
        updateInfo={updateInfo}
        checkingUpdates={checkingUpdates}
        onCheckUpdates={handleCheckUpdates}
        onCaptureScreen={handleCaptureScreen}
        onImportCapture={handleImportCapture}
        onOpenCapturesFolder={handleOpenCapturesFolder}
        onFetchAllMetadata={handleFetchAllMetadata}
        onPickIntroVideo={handlePickIntroVideo}
        onCycleIntroFit={handleCycleIntroFit}
        onChangeIntroVolume={handleChangeIntroVolume}
        onPreviewIntro={handlePreviewIntro}
        onClearIntroVideo={handleClearIntroVideo}
        fetchingAll={fetchingAll}
        installingVigem={installingVigem}
        onInstallVigem={handleInstallVigem}
      />

      <GameModal
        isOpen={modalOpen}
        editingGame={editingGame}
        inputMode={inputMode}
        isDesktopMode={!isFullscreen}
        navHandlerRef={gameModalNavRef}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveGame}
        onDelete={handleDeleteGame}
        onUninstall={handleUninstallGame}
        onPickExecutable={PickExecutable}
        onPickCoverImage={PickCoverImage}
        onSearchOnline={handleSearchOnline}
        onPreviewOnline={async (appId) => {
          const meta = await PreviewMetadataByAppID(appId);
          return {
            title: meta?.title,
            coverUrl: meta?.coverUrl,
            heroUrl: meta?.heroUrl,
          };
        }}
        onApplyOnline={handleApplyOnline}
        steamSettings={settings.steam || DEFAULT_STEAM_SETTINGS}
        steamSyncProgress={steamSyncProgress}
        onDetectLocalSteamAccounts={async () =>
          ((await DetectLocalSteamAccounts()) as SteamLocalAccount[]) || []
        }
        onStartSteamLogin={handleStartSteamLogin}
        onCancelSteamLogin={async () => {
          await CancelSteamLogin();
        }}
        onConnectSteamManual={handleConnectSteamManual}
        onDisconnectSteam={handleDisconnectSteam}
        onSyncSteam={handleSyncSteam}
        onScanStore={async (id) => ((await ScanStoreGames(id)) as StoreGame[]) || []}
        onImportStoreGames={handleImportStoreGames}
      />

      <EmulatorsModal
        isOpen={emulatorsModalOpen}
        onClose={() => setEmulatorsModalOpen(false)}
        onGetPresets={async () => ((await GetEmulatorPresets()) || []) as any}
        onGetEmulators={async () => ((await GetEmulators()) || []) as any}
        onSaveEmulator={async (p) => (await SaveEmulator(p as any)) as any}
        onDeleteEmulator={async (id) => {
          await DeleteEmulator(id);
        }}
        onScanRoms={async (id) => ((await ScanEmulatorRoms(id)) || []) as any}
        onImportRoms={async (id, roms, fetchMeta) =>
          await ImportEmulatorRoms(id, roms as any, fetchMeta)
        }
        onPickExecutable={PickExecutable}
        onPickDirectory={() => PickDirectory('Escolher pasta de ROMs')}
        onImported={async () => {
          const list = await GetGames();
          setGames((list as Game[]) || []);
        }}
      />

      <PluginsModal
        isOpen={pluginsModalOpen}
        onClose={() => setPluginsModalOpen(false)}
        onGetPlugins={async () => ((await GetPlugins()) || []) as any}
        onSetPluginEnabled={async (id, enabled) => {
          await SetPluginEnabled(id, enabled);
        }}
        onInstallTemplate={async (tid) => (await InstallPluginTemplate(tid)) as any}
        onDeletePlugin={async (id) => {
          await DeletePlugin(id);
        }}
        onTestPlugin={async (id, hook) => (await TestPluginHook(id, hook)) as any}
        onOpenPluginsFolder={async () => {
          await OpenPluginsFolder();
        }}
        onGetGlobalScripts={async () => (await GetGlobalScripts()) as any}
        onSaveGlobalScripts={async (s) => (await SaveGlobalScripts(s as any)) as any}
        onGetLogs={async () => ((await GetScriptLogs()) || []) as any}
        onClearLogs={async () => {
          await ClearScriptLogs();
        }}
      />

      <LaunchOptionModal
        game={launchPickerGame}
        onClose={() => setLaunchPickerGame(null)}
        onSelect={(g, optId) => executeLaunch(g, optId)}
      />

      {isDefaultLayout && selectedBatchIds.size > 0 && (
        <aside className="nx-batch-bar" role="region" aria-label="Edição em lote">
          <strong>{selectedBatchIds.size} selecionado(s)</strong>
          <select
            value={batchStatusDraft}
            onChange={(e) => setBatchStatusDraft(e.target.value)}
            aria-label="Status em lote"
          >
            <option value="">Definir status...</option>
            <option value="playing">Jogando</option>
            <option value="backlog">Na fila</option>
            <option value="completed">Zerado</option>
            <option value="beaten_100">Platinado</option>
            <option value="on_hold">Pausado</option>
            <option value="dropped">Abandonado</option>
          </select>
          <input
            type="text"
            placeholder="Adicionar tag..."
            value={batchTagDraft}
            onChange={(e) => setBatchTagDraft(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={async () => {
              const ids = [...selectedBatchIds];
              const payload: Record<string, unknown> = { gameIds: ids };
              if (batchStatusDraft) payload.setCompletionStatus = batchStatusDraft;
              if (batchTagDraft.trim()) payload.addTags = [batchTagDraft.trim()];
              const next = (await BatchUpdateGames(payload as any)) as Game[];
              setGames(next || []);
              setBatchStatusDraft('');
              setBatchTagDraft('');
              setSelectedBatchIds(new Set());
              setBatchMode(false);
              showToast(`${ids.length} jogo(s) atualizado(s) em lote!`);
            }}
          >
            Aplicar
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={async () => {
              const ids = [...selectedBatchIds];
              const next = (await BatchUpdateGames({ gameIds: ids, deleteGames: true } as any)) as Game[];
              setGames(next || []);
              GetArchivedGames()
                .then((list) => setArchivedGames((list as Game[]) || []))
                .catch(() => {});
              setSelectedBatchIds(new Set());
              setBatchMode(false);
              showToast(`${ids.length} jogo(s) removido(s).`);
            }}
          >
            Excluir
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setSelectedBatchIds(new Set());
              setBatchMode(false);
            }}
          >
            Cancelar
          </button>
        </aside>
      )}

      <ScanModal
        isOpen={scanModalOpen}
        scanFolders={settings.scanFolders}
        onClose={() => setScanModalOpen(false)}
        onPickDirectory={PickDirectory}
        onScanFolder={async (dir) => (await ScanFolder(dir)) as ScanResult}
        onScanConfiguredFolders={async () =>
          ((await ScanConfiguredFolders()) as ScanResult[]) || []
        }
        onSaveScanFolders={handleSaveScanFolders}
        onImportGames={handleImportScannedGames}
      />

      <SteamModal
        isOpen={steamModalOpen}
        steamSettings={settings.steam || DEFAULT_STEAM_SETTINGS}
        progress={steamSyncProgress}
        onClose={() => setSteamModalOpen(false)}
        onDetectLocalAccounts={async () =>
          ((await DetectLocalSteamAccounts()) as SteamLocalAccount[]) || []
        }
        onStartLogin={handleStartSteamLogin}
        onCancelLogin={async () => {
          await CancelSteamLogin();
        }}
        onConnectManual={handleConnectSteamManual}
        onDisconnect={handleDisconnectSteam}
        onSync={handleSyncSteam}
      />

      <StoreSyncModal
        storeId={storeModalId}
        onClose={() => setStoreModalId(null)}
        onScanStore={async (id) => ((await ScanStoreGames(id)) as StoreGame[]) || []}
        onImportGames={handleImportStoreGames}
      />

      <ControllerModal
        isOpen={controllerModalOpen}
        value={settings.controller}
        onClose={() => setControllerModalOpen(false)}
        onSave={handleSaveControllerSettings}
        onPreview={handlePreviewControllerSettings}
        navHandlerRef={controllerModalNavRef}
      />

      <IntroPlayer
        isOpen={introPlaying}
        theme={effectiveTheme}
        fit={settings.introVideoFit}
        volume={settings.introVideoVolume ?? 100}
        nonce={introNonce}
        onFinish={() => setIntroPlaying(false)}
        onError={(msg) => showToast(msg)}
      />

      {launchingGame && (
        <div
          className="launch-splash"
          onClick={dismissLaunchSplash}
          role="status"
          aria-label={`Iniciando ${launchingGame.title}`}
        >
          {(launchingGame.heroDataUrl ||
            launchingGame.heroUrl ||
            launchingGame.coverUrl ||
            launchingGame.coverDataUrl) && (
            <img
              src={
                launchingGame.heroDataUrl ||
                launchingGame.heroUrl ||
                launchingGame.coverUrl ||
                launchingGame.coverDataUrl ||
                ''
              }
              alt={launchingGame.title}
            />
          )}
          <div className="launch-splash-scrim" aria-hidden="true" />
          <div className="launch-splash-info">
            <span className="launch-splash-kicker">Iniciando jogo...</span>
            <strong className="launch-splash-title">{launchingGame.title}</strong>
            <small className="launch-splash-hint">
              Aguarde o jogo abrir · Pressione ○ ou Esc para voltar ao menu
            </small>
          </div>
          <div className="launch-splash-spinner" aria-hidden="true" />
        </div>
      )}

      {menuTransition && (
        <div
          className={`game-switch-curtain is-${menuTransition} theme-${effectiveTheme}`}
          aria-hidden="true"
        >
          <div className="game-switch-pill">
            <span className="game-switch-dot" />
            <span>
              {menuTransition === 'to-menu'
                ? `Menu Principal${activeGame ? ` · ${activeGame.title} em segundo plano` : ''}`
                : activeGame
                ? `Voltando para ${activeGame.title}...`
                : 'Voltando para o jogo...'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
