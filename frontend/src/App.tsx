import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AddGame,
  ApplyMetadataByAppID,
  AutoFetchMetadata,
  CaptureScreen,
  DeleteCapture,
  DeleteGame,
  FetchAllMetadata,
  GetBridgeStatus,
  GetCaptures,
  GetControllers,
  GetGames,
  GetRunningGameIDs,
  GetRunningSessions,
  GetSettings,
  ImportCapture,
  ImportScannedGames,
  InstallViGEmBus,
  IsFullscreen,
  LaunchGame,
  OpenCapturesFolder,
  PickCoverImage,
  PickDirectory,
  PickExecutable,
  PickIntroVideo,
  PreviewControllerConfig,
  RefreshBridgeStatus,
  ScanConfiguredFolders,
  ScanFolder,
  SearchMetadata,
  StopGame,
  ToggleFullscreen,
  UpdateGame,
  UpdateSettings,
} from '../wailsjs/go/main/App';
import { EventsOff, EventsOn } from '../wailsjs/runtime/runtime';
import { settings as settingsModels } from '../wailsjs/go/models';
import { ButtonPrompt, PromptItem } from './components/ButtonPrompt';
import { ControllerModal, DEFAULT_CONTROLLER_SETTINGS } from './components/ControllerModal';
import { GameModal } from './components/GameModal';
import { formatIntroFitLabel, HomeMenu } from './components/HomeMenu';
import { IntroPlayer } from './components/IntroPlayer';
import { ScanModal } from './components/ScanModal';
import { CapturesView } from './components/CapturesView';
import { sortGamesForTrophies, TrophiesView } from './components/TrophiesView';
import { GamepadDirection, useGamepad } from './hooks/useGamepad';
import { getThemeDefinition, THEME_ORDER } from './themes/themes';
import ondaPixelLogo from './assets/images/onda-pixel-logo.png';
import {
  AppSettings,
  BridgeStatus,
  Capture,
  ControllerSettings,
  ControllerTelemetry,
  Game,
  GameInput,
  GameStateEvent,
  InputMode,
  IntroVideoFit,
  LightbarMode,
  NavEventPayload,
  ScanResult,
  SearchResult,
  UITheme,
} from './types';
import './App.css';

const DEFAULT_SETTINGS: AppSettings = {
  introVideoPath: '',
  introVideoByTheme: {},
  introVideoFit: 'ambient',
  playIntroOnFullscreen: true,
  theme: 'pixelnite',
  scanFolders: [],
  controller: DEFAULT_CONTROLLER_SETTINGS,
};

const FIT_ORDER: IntroVideoFit[] = ['ambient', 'cover', 'contain'];
const LIBRARY_TABS: Array<'all' | 'recent' | 'trophies'> = ['all', 'recent', 'trophies'];
const DEFAULT_SIDEBAR_ORDER: Array<'all' | 'recent' | 'xinput' | 'trophies' | 'captures'> = [
  'all',
  'recent',
  'xinput',
  'trophies',
  'captures',
];
const PS5_VIEWS: Array<'home' | 'library' | 'trophies' | 'profile'> = [
  'home',
  'library',
  'trophies',
  'profile',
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
  return game.heroDataUrl || game.heroUrl || game.coverDataUrl || game.coverUrl || '';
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
  const [introPlaying, setIntroPlaying] = useState(false);
  const [introNonce, setIntroNonce] = useState(0);
  const [search, setSearch] = useState('');
  const [libraryTab, setLibraryTab] = useState<'all' | 'recent' | 'trophies'>('all');
  const [sidebarFilter, setSidebarFilter] = useState<
    'all' | 'recent' | 'xinput' | 'running' | 'trophies' | 'captures'
  >('all');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'title' | 'playtime' | 'added'>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [cardSize, setCardSize] = useState<number>(250);
  const [ps5View, setPs5View] = useState<'home' | 'library' | 'trophies' | 'profile'>('home');
  const [ps5ProfileTab, setPs5ProfileTab] = useState<'overview' | 'games' | 'shared'>('overview');
  const [ps5ProfileMenuOpen, setPs5ProfileMenuOpen] = useState(false);
  const [ps5MoreMenuOpen, setPs5MoreMenuOpen] = useState(false);
  const [ps5LibraryTab, setPs5LibraryTab] = useState<'collection' | 'recent' | 'xinput'>('collection');
  const [ps5LibrarySort, setPs5LibrarySort] = useState<'recent' | 'title' | 'playtime'>('recent');
  const [ps4View, setPs4View] = useState<'home' | 'trophies'>('home');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [trophySelectedIndex, setTrophySelectedIndex] = useState(0);
  const [trophyDetailGameId, setTrophyDetailGameId] = useState<string | null>(null);
  const [trophyDetailCardIndex, setTrophyDetailCardIndex] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [controllerModalOpen, setControllerModalOpen] = useState(false);
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const [homeFocusedIndex, setHomeFocusedIndex] = useState(0);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [installingVigem, setInstallingVigem] = useState(false);
  const [fetchingMetaId, setFetchingMetaId] = useState<string>('');
  const [fetchingAll, setFetchingAll] = useState(false);
  const [inputMode, setInputMode] = useState<InputMode>('keyboard');
  const [toast, setToast] = useState<string>('');

  const lastHomeToggleRef = useRef(0);
  const navHandlerRef = useRef<(action: string) => void>(() => {});
  const controllerModalNavRef = useRef<((action: string) => void) | null>(null);
  const runningCountRef = useRef(0);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const nxGridRef = useRef<HTMLDivElement | null>(null);
  const launchSplashTimerRef = useRef<number | null>(null);
  const sidecarAvailable = Boolean(bridge?.sidecarAvailable);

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
    setHomeMenuOpen((prev) => {
      if (!prev) setHomeFocusedIndex(0);
      return !prev;
    });
  }, [introPlaying]);

  const startIntroVideo = useCallback(() => {
    setHomeMenuOpen(false);
    setIntroNonce((n) => n + 1);
    setIntroPlaying(true);
  }, []);

  const loadInitialData = useCallback(async () => {
    const [list, running, sessions, bridgeStatus, ctrls, fs, loadedSettings, capList] =
      await Promise.all([
        GetGames(),
        GetRunningGameIDs(),
        GetRunningSessions(),
        GetBridgeStatus(),
        GetControllers(),
        IsFullscreen(),
        GetSettings(),
        GetCaptures(),
      ]);
    setGames((list as Game[]) || []);
    setCaptures((capList as Capture[]) || []);
    setRunningIds(new Set(running || []));
    setStartedAtMap((sessions as Record<string, number>) || {});
    setBridge(bridgeStatus as BridgeStatus);
    setTelemetry((ctrls as ControllerTelemetry[]) || []);
    setIsFullscreen(Boolean(fs));
    if (loadedSettings) {
      setSettings({
        introVideoPath: '',
        introVideoByTheme: (loadedSettings.introVideoByTheme as Partial<Record<UITheme, string>>) || {},
        introVideoFit: (loadedSettings.introVideoFit as IntroVideoFit) || 'ambient',
        playIntroOnFullscreen: loadedSettings.playIntroOnFullscreen ?? true,
        theme: (loadedSettings.theme as UITheme) || 'pixelnite',
        scanFolders: Array.isArray(loadedSettings.scanFolders) ? loadedSettings.scanFolders : [],
        controller: {
          ...DEFAULT_CONTROLLER_SETTINGS,
          ...(loadedSettings.controller || {}),
          lightbarMode:
            (loadedSettings.controller?.lightbarMode as LightbarMode) ||
            DEFAULT_CONTROLLER_SETTINGS.lightbarMode,
        },
      });
    }
  }, []);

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
        GetGames().then((list) => setGames((list as Game[]) || []));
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

    EventsOn('controller:home', () => {
      toggleHomeMenu();
    });

    EventsOn('capture:created', (cap: Capture) => {
      if (!cap?.id) return;
      setCaptures((prev) => [cap, ...prev.filter((c) => c.id !== cap.id)]);
      showToast(`Captura salva: ${cap.gameTitle}`);
    });

    EventsOn('controller:nav', (payload: NavEventPayload | string) => {
      if (runningCountRef.current > 0 && !document.hasFocus()) return;
      if (typeof payload === 'string') {
        setInputMode('xbox');
        navHandlerRef.current(payload);
        return;
      }
      setInputMode(payload.source === 'ds4' ? 'ds4' : 'xbox');
      navHandlerRef.current(payload.action);
    });

    return () => {
      EventsOff('game:state');
      EventsOff('bridge:status');
      EventsOff('controller:telemetry');
      EventsOff('controller:home');
      EventsOff('capture:created');
      EventsOff('controller:nav');
      if (launchSplashTimerRef.current !== null) {
        window.clearTimeout(launchSplashTimerRef.current);
      }
    };
  }, [loadInitialData, showToast, toggleHomeMenu]);

  // Tick every second while any game is running for live playtime display
  useEffect(() => {
    runningCountRef.current = runningIds.size;
    if (runningIds.size === 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [runningIds.size]);

  // Keep PS5 fullscreen clock fresh
  useEffect(() => {
    const updateClock = () => setClockText(formatClockHHMM(new Date()));
    updateClock();
    const id = window.setInterval(updateClock, 30000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveTheme: UITheme = settings.theme;
  const activeTheme = getThemeDefinition(effectiveTheme);
  const isDefaultLayout = activeTheme.layout === 'default';
  const isConsoleRibbon = activeTheme.layout === 'ps5' || activeTheme.layout === 'ps4';
  const isPs5Layout = activeTheme.layout === 'ps5';
  const isPs4Layout = activeTheme.layout === 'ps4';
  const isPs5Library = isPs5Layout && ps5View === 'library';
  const isTrophiesView =
    (isDefaultLayout && sidebarFilter === 'trophies') ||
    (isPs5Layout && ps5View === 'trophies') ||
    (isPs4Layout && ps4View === 'trophies') ||
    (activeTheme.layout === 'grid' && libraryTab === 'trophies');

  const isCapturesView = isDefaultLayout && sidebarFilter === 'captures';

  const totalPlayTimeSeconds = useMemo(
    () => games.reduce((sum, g) => sum + (g.playTimeSeconds || 0), 0),
    [games]
  );

  const ps5LibraryGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = q ? games.filter((g) => g.title.toLowerCase().includes(q)) : [...games];
    if (ps5LibraryTab === 'recent') {
      list = list.filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id));
    } else if (ps5LibraryTab === 'xinput') {
      list = list.filter((g) => g.emulateXInput);
    }
    return list.sort((a, b) => {
      const aRun = runningIds.has(a.id) ? 1 : 0;
      const bRun = runningIds.has(b.id) ? 1 : 0;
      if (aRun !== bRun) return bRun - aRun;
      if (ps5LibrarySort === 'title') return a.title.localeCompare(b.title, 'pt-BR');
      if (ps5LibrarySort === 'playtime') return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
      return (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '');
    });
  }, [games, search, ps5LibraryTab, ps5LibrarySort, runningIds]);

  const ps5ProfileGames = useMemo(() => {
    return [...games].sort((a, b) => {
      const cmp = (b.lastPlayedAt || '').localeCompare(a.lastPlayedAt || '');
      if (cmp !== 0) return cmp;
      return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
    });
  }, [games]);

  useEffect(() => {
    setPs5MoreMenuOpen(false);
    setPs5ProfileMenuOpen(false);
  }, [ps5View, selectedIndex, effectiveTheme]);

  useEffect(() => {
    if (activeTheme.layout !== 'ps5') {
      setPs5View('home');
    }
    if (activeTheme.layout !== 'ps4') {
      setPs4View('home');
    }
  }, [activeTheme.layout]);

  const trophyTotals = useMemo(() => {
    let unlocked = 0;
    let total = 0;
    let gamesWithTrophies = 0;
    for (const g of games) {
      const gTotal = g.achievementsTotal || 0;
      const gUnlocked = g.achievementsUnlocked || 0;
      if (gTotal > 0) {
        gamesWithTrophies++;
        total += gTotal;
        unlocked += Math.min(gUnlocked, gTotal);
      }
    }
    return { unlocked, total, gamesWithTrophies };
  }, [games]);

  const trophyGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = q
      ? games.filter(
          (g) =>
            g.title.toLowerCase().includes(q) ||
            (g.genres && g.genres.some((genre) => genre.toLowerCase().includes(q))) ||
            (g.developer && g.developer.toLowerCase().includes(q))
        )
      : games;
    return sortGamesForTrophies(base);
  }, [games, search]);

  const libraryCounts = useMemo(() => {
    let recent = 0;
    let xinput = 0;
    let running = 0;
    for (const g of games) {
      const isRun = runningIds.has(g.id);
      if (isRun) running++;
      if (g.lastPlayedAt || isRun) recent++;
      if (g.emulateXInput) xinput++;
    }
    return { all: games.length, recent, xinput, running };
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

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    let base = q
      ? games.filter(
          (g) =>
            g.title.toLowerCase().includes(q) ||
            (g.genres && g.genres.some((genre) => genre.toLowerCase().includes(q))) ||
            (g.developer && g.developer.toLowerCase().includes(q))
        )
      : games;

    if (isDefaultLayout) {
      if (sidebarFilter === 'recent') {
        base = base.filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id));
      } else if (sidebarFilter === 'xinput') {
        base = base.filter((g) => g.emulateXInput);
      } else if (sidebarFilter === 'running') {
        base = base.filter((g) => runningIds.has(g.id));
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
    sortBy,
    isConsoleRibbon,
    libraryTab,
    runningIds,
  ]);

  const isLibraryTileSelected =
    isPs5Layout && ps5View === 'home' && selectedIndex === filteredGames.length;

  useEffect(() => {
    setSelectedIndex(0);
  }, [libraryTab, sidebarFilter, genreFilter, sortBy]);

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
      isPs5Layout && ps5View === 'home'
        ? filteredGames.length
        : Math.max(0, filteredGames.length - 1);
    if (selectedIndex > maxIndex) {
      setSelectedIndex(maxIndex);
    }
  }, [filteredGames.length, selectedIndex, isPs5Layout, ps5View]);

  useEffect(() => {
    if (isTrophiesView) return;
    const el = cardRefs.current[selectedIndex];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [selectedIndex, ps5View, isTrophiesView]);

  const selectedGame = isLibraryTileSelected
    ? filteredGames[filteredGames.length - 1] || null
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
      playIntroOnFullscreen: saved.playIntroOnFullscreen ?? true,
      theme: (saved.theme as UITheme) || 'pixelnite',
      scanFolders: Array.isArray(saved.scanFolders) ? saved.scanFolders : [],
      controller: {
        ...DEFAULT_CONTROLLER_SETTINGS,
        ...(saved.controller || {}),
      },
    });
    return saved;
  }, []);

  const activeIntroVideoPath = settings.introVideoByTheme?.[settings.theme] || '';

  const handleCycleTheme = useCallback(async () => {
    try {
      const currentIdx = THEME_ORDER.indexOf(settings.theme);
      const nextTheme = THEME_ORDER[(currentIdx + 1) % THEME_ORDER.length];
      await persistSettings({
        ...settings,
        theme: nextTheme,
      });
      showToast(`Visual: ${getThemeDefinition(nextTheme).label}`);
    } catch (err) {
      showToast(String(err));
    }
  }, [persistSettings, settings, showToast]);

  const handleToggleFullscreen = useCallback(async () => {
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

  const handleLaunchOrStop = useCallback(
    async (game: Game) => {
      try {
        if (runningIds.has(game.id)) {
          await StopGame(game.id);
          showToast(`Encerrando ${game.title}...`);
        } else {
          setPs5MoreMenuOpen(false);
          setLaunchingGame(game);
          if (launchSplashTimerRef.current !== null) {
            window.clearTimeout(launchSplashTimerRef.current);
          }
          launchSplashTimerRef.current = window.setTimeout(() => {
            setLaunchingGame(null);
            launchSplashTimerRef.current = null;
          }, 2400);
          await LaunchGame(game.id);
          showToast(
            game.emulateXInput
              ? `Abrindo ${game.title} (emulação XInput ativa se disponível)`
              : `Abrindo ${game.title}`
          );
        }
      } catch (err) {
        if (launchSplashTimerRef.current !== null) {
          window.clearTimeout(launchSplashTimerRef.current);
          launchSplashTimerRef.current = null;
        }
        setLaunchingGame(null);
        showToast(String(err));
      }
    },
    [runningIds, showToast]
  );

  const dismissLaunchSplash = useCallback(() => {
    if (launchSplashTimerRef.current !== null) {
      window.clearTimeout(launchSplashTimerRef.current);
      launchSplashTimerRef.current = null;
    }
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

  const handleOpenControllerSettings = useCallback(() => {
    setHomeMenuOpen(false);
    setControllerModalOpen(true);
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
      const added = (await ImportScannedGames(inputs)) as Game[];
      const count = Array.isArray(added) ? added.length : 0;
      const list = await GetGames();
      setGames((list as Game[]) || []);
      if (count > 0) {
        showToast(`${count} jogo(s) importado(s) para a biblioteca!`);
      } else {
        showToast('Nenhum jogo novo foi importado.');
      }
      return count;
    },
    [showToast]
  );

  const hasIntroVideo = Boolean(activeIntroVideoPath);
  const needsVigemInstall = Boolean(bridge && !bridge.vigemInstalled);
  const homeActionIds = useMemo(() => {
    const ids = ['fullscreen'];
    if (activeGame) ids.push('stop-game');
    ids.push(
      'cycle-theme',
      'controller-settings',
      'scan-games',
      'capture-screen',
      'fetch-all',
      'pick-intro',
      'cycle-intro-fit'
    );
    if (hasIntroVideo) ids.push('preview-intro', 'clear-intro');
    if (needsVigemInstall) ids.push('install-vigem');
    ids.push('refresh-bridge', 'close');
    return ids;
  }, [activeGame, hasIntroVideo, needsVigemInstall]);

  const homeActionCount = homeActionIds.length;

  const triggerHomeAction = useCallback(
    (idx: number) => {
      const chosen = homeActionIds[idx];
      if (chosen === 'fullscreen') handleToggleFullscreen();
      else if (chosen === 'stop-game' && activeGame) handleLaunchOrStop(activeGame);
      else if (chosen === 'cycle-theme') handleCycleTheme();
      else if (chosen === 'controller-settings') handleOpenControllerSettings();
      else if (chosen === 'scan-games') handleOpenScanner();
      else if (chosen === 'capture-screen') handleCaptureScreen();
      else if (chosen === 'fetch-all') handleFetchAllMetadata();
      else if (chosen === 'pick-intro') handlePickIntroVideo();
      else if (chosen === 'cycle-intro-fit') handleCycleIntroFit();
      else if (chosen === 'preview-intro') handlePreviewIntro();
      else if (chosen === 'clear-intro') handleClearIntroVideo();
      else if (chosen === 'install-vigem') handleInstallVigem();
      else if (chosen === 'refresh-bridge') handleRefreshBridge();
      else if (chosen === 'close') setHomeMenuOpen(false);
    },
    [
      activeGame,
      homeActionIds,
      handleCaptureScreen,
      handleClearIntroVideo,
      handleCycleIntroFit,
      handleCycleTheme,
      handleFetchAllMetadata,
      handleInstallVigem,
      handleLaunchOrStop,
      handleOpenControllerSettings,
      handleOpenScanner,
      handlePickIntroVideo,
      handlePreviewIntro,
      handleRefreshBridge,
      handleToggleFullscreen,
    ]
  );

  const navigateGrid = useCallback(
    (dir: GamepadDirection) => {
      if (introPlaying) return;
      if (homeMenuOpen) {
        if (dir === 'down') setHomeFocusedIndex((curr) => (curr + 1) % homeActionCount);
        if (dir === 'up')
          setHomeFocusedIndex((curr) => (curr - 1 + homeActionCount) % homeActionCount);
        return;
      }
      if (modalOpen || scanModalOpen || controllerModalOpen || filteredGames.length === 0) return;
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
        if (trophyGames.length === 0) return;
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
        const effectiveWidth = Math.min(window.innerWidth, 1920);
        const cols = Math.max(1, Math.floor((effectiveWidth - 48) / 205));
        setSelectedIndex((curr) => {
          if (dir === 'right') return Math.min(filteredGames.length - 1, curr + 1);
          if (dir === 'left') return Math.max(0, curr - 1);
          if (dir === 'down') return Math.min(filteredGames.length - 1, curr + cols);
          if (dir === 'up') return Math.max(0, curr - cols);
          return curr;
        });
        return;
      }
      if (isConsoleRibbon) {
        const maxIdx = isPs5Layout ? filteredGames.length : filteredGames.length - 1;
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
      homeActionCount,
      homeMenuOpen,
      introPlaying,
      isConsoleRibbon,
      isDefaultLayout,
      isPs5Layout,
      isPs5Library,
      isTrophiesView,
      modalOpen,
      scanModalOpen,
      controllerModalOpen,
      trophyDetailGame,
      trophyDetailGameId,
      trophyGames.length,
      viewMode,
    ]
  );

  const handleSwitchTab = useCallback(
    (delta: -1 | 1) => {
      if (isPs5Layout) {
        setPs5View((curr) => {
          const idx = PS5_VIEWS.indexOf(curr);
          const next = (idx + delta + PS5_VIEWS.length) % PS5_VIEWS.length;
          return PS5_VIEWS[next];
        });
        setSelectedIndex(0);
        return;
      }
      if (isPs4Layout) {
        setPs4View((curr) => (curr === 'home' ? 'trophies' : 'home'));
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
    [isDefaultLayout, isPs4Layout, isPs5Layout]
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
        if (homeMenuOpen) {
          triggerHomeAction(homeFocusedIndex);
          return;
        }
        if (!modalOpen && !scanModalOpen && !controllerModalOpen) {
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
        if (ps5ProfileMenuOpen) {
          setPs5ProfileMenuOpen(false);
          return;
        }
        if (ps5MoreMenuOpen) {
          setPs5MoreMenuOpen(false);
          return;
        }
        if (homeMenuOpen) {
          setHomeMenuOpen(false);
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
        if (isPs5Layout && ps5View === 'profile') {
          setPs5View('home');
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
          if (isDefaultLayout) setSidebarFilter('all');
          else if (isPs5Layout) setPs5View('home');
          else if (isPs4Layout) setPs4View('home');
          else setLibraryTab('all');
          setSelectedIndex(0);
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
      homeFocusedIndex,
      homeMenuOpen,
      introPlaying,
      isCapturesView,
      isDefaultLayout,
      isLibraryTileSelected,
      isPs4Layout,
      isPs5Layout,
      isPs5Library,
      isTrophiesView,
      launchingGame,
      modalOpen,
      ps5LibraryGames,
      ps5MoreMenuOpen,
      ps5ProfileMenuOpen,
      ps5View,
      scanModalOpen,
      controllerModalOpen,
      selectedGame,
      selectedIndex,
      trophyDetailGameId,
      trophyGames,
      trophySelectedIndex,
      handleAutoFetchMetadata,
      handleLaunchOrStop,
      handleSwitchTab,
      navigateGrid,
      toggleHomeMenu,
      triggerHomeAction,
    ]
  );

  useEffect(() => {
    navHandlerRef.current = handleNavAction;
  }, [handleNavAction]);

  const controllers = useGamepad({
    onNavigate: (dir) => {
      if (!sidecarAvailable) {
        setInputMode('xbox');
        navigateGrid(dir);
      }
    },
    onConfirm: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      handleNavAction('confirm');
    },
    onBack: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      handleNavAction('back');
    },
    onEdit: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      handleNavAction('edit');
    },
    onMetadata: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      handleNavAction('metadata');
    },
    onHome: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      toggleHomeMenu();
    },
    onPrevTab: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      handleNavAction('prev_tab');
    },
    onNextTab: () => {
      if (sidecarAvailable) return;
      setInputMode('xbox');
      handleNavAction('next_tab');
    },
  });

  useEffect(() => {
    const onPointerOrKey = () => setInputMode('keyboard');
    window.addEventListener('mousedown', onPointerOrKey);
    return () => window.removeEventListener('mousedown', onPointerOrKey);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      setInputMode('keyboard');
      if (introPlaying) return;
      if (e.key === 'F11') {
        e.preventDefault();
        handleToggleFullscreen();
        return;
      }
      if (e.key === 'Escape') {
        if (launchingGame) {
          dismissLaunchSplash();
          return;
        }
        if (ps5ProfileMenuOpen) {
          setPs5ProfileMenuOpen(false);
          return;
        }
        if (ps5MoreMenuOpen) {
          setPs5MoreMenuOpen(false);
          return;
        }
        if (isTrophiesView && trophyDetailGameId) {
          setTrophyDetailGameId(null);
          setTrophyDetailCardIndex(0);
          return;
        }
      }
      if (e.key === 'Home') {
        e.preventDefault();
        toggleHomeMenu();
        return;
      }
      if (homeMenuOpen) {
        if (e.key === 'Escape') setHomeMenuOpen(false);
        else if (e.key === 'ArrowDown') navigateGrid('down');
        else if (e.key === 'ArrowUp') navigateGrid('up');
        else if (e.key === 'Enter') triggerHomeAction(homeFocusedIndex);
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
    homeMenuOpen,
    homeFocusedIndex,
    introPlaying,
    isPs5Library,
    isTrophiesView,
    launchingGame,
    modalOpen,
    ps5LibraryGames,
    ps5MoreMenuOpen,
    ps5ProfileMenuOpen,
    scanModalOpen,
    controllerModalOpen,
    navigateGrid,
    selectedGame,
    selectedIndex,
    trophyDetailGameId,
    trophyGames,
    trophySelectedIndex,
    handleLaunchOrStop,
    handleSwitchTab,
    handleToggleFullscreen,
    toggleHomeMenu,
    triggerHomeAction,
  ]);

  const handleSaveGame = async (input: GameInput, id?: string) => {
    if (id) {
      await UpdateGame(id, input);
      showToast('Jogo atualizado.');
    } else {
      await AddGame(input);
      showToast('Jogo adicionado à biblioteca!');
    }
    const list = await GetGames();
    setGames((list as Game[]) || []);
  };

  const handleDeleteGame = async (id: string) => {
    await DeleteGame(id);
    const list = await GetGames();
    setGames((list as Game[]) || []);
    showToast('Jogo removido.');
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
  const selectedIsRunning = selectedGame ? runningIds.has(selectedGame.id) : false;
  const selectedLiveSeconds =
    selectedGame && selectedIsRunning && startedAtMap[selectedGame.id]
      ? Math.max(0, Math.floor((nowMs - startedAtMap[selectedGame.id]) / 1000))
      : 0;
  const selectedHeroImage = selectedGame
    ? selectedGame.heroDataUrl ||
      selectedGame.heroUrl ||
      selectedGame.coverUrl ||
      selectedGame.coverDataUrl ||
      ''
    : '';
  const selectedCover = selectedGame ? getGameCover(selectedGame) : '';

  return (
    <div
      className="app-shell"
      data-theme={effectiveTheme}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
    >
      {isConsoleRibbon && (
        <div className="console-bg" aria-hidden="true">
          {selectedHeroImage && <img src={selectedHeroImage} alt="" />}
          <div className="console-bg-scrim" />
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
                  className={`nx-nav-btn ${sidebarFilter === 'recent' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('recent');
                    setGenreFilter('all');
                  }}
                >
                  RECENTES
                </button>
                <button
                  type="button"
                  className={`nx-nav-btn ${sidebarFilter === 'trophies' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('trophies');
                    setGenreFilter('all');
                  }}
                >
                  TROFÉUS
                </button>
                <button
                  type="button"
                  className={`nx-nav-btn ${sidebarFilter === 'captures' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('captures');
                    setGenreFilter('all');
                  }}
                >
                  CAPTURAS
                </button>
                <button
                  type="button"
                  className="nx-nav-btn"
                  onClick={handleOpenScanner}
                >
                  ESCANEAR
                </button>
                <button
                  type="button"
                  className="nx-nav-btn"
                  onClick={handleOpenControllerSettings}
                >
                  CONTROLE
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
                className="nx-icon-btn"
                onClick={toggleHomeMenu}
                title="Menu Rápido (Home / PS)"
                aria-label="Menu Rápido"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>

              <button
                type="button"
                className="nx-icon-btn"
                onClick={handleToggleFullscreen}
                title={isFullscreen ? 'Voltar para modo janela (F11)' : 'Ativar tela cheia (F11)'}
                aria-label="Alternar tela cheia"
              >
                {isFullscreen ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                    <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                    <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                    <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 8V5a2 2 0 0 1 2-2h3" />
                    <path d="M16 3h3a2 2 0 0 1 2 2v3" />
                    <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
                    <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
                  </svg>
                )}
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
                  className={`nx-side-item ${sidebarFilter === 'recent' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('recent');
                    setGenreFilter('all');
                  }}
                >
                  <span className="nx-side-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" />
                    </svg>
                  </span>
                  <span className="nx-side-label">Recentes</span>
                  <span className="nx-side-count">{libraryCounts.recent}</span>
                </button>

                <button
                  type="button"
                  className={`nx-side-item ${sidebarFilter === 'xinput' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('xinput');
                    setGenreFilter('all');
                  }}
                >
                  <span className="nx-side-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="6" width="20" height="12" rx="4" />
                      <path d="M6 12h4M8 10v4" />
                      <circle cx="15" cy="11" r="1" fill="currentColor" stroke="none" />
                      <circle cx="17.5" cy="13" r="1" fill="currentColor" stroke="none" />
                    </svg>
                  </span>
                  <span className="nx-side-label">Com XInput</span>
                  <span className="nx-side-count">{libraryCounts.xinput}</span>
                </button>

                <button
                  type="button"
                  className={`nx-side-item ${sidebarFilter === 'running' ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarFilter('running');
                    setGenreFilter('all');
                  }}
                >
                  <span className="nx-side-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="6 4 20 12 6 20 6 4" />
                    </svg>
                  </span>
                  <span className="nx-side-label">Em Execução</span>
                  <span className={`nx-side-count ${libraryCounts.running > 0 ? 'live' : ''}`}>
                    {libraryCounts.running}
                  </span>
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
              </div>

              <div className="nx-sidebar-divider" />

              <div className="nx-sidebar-section nx-recent-section">
                <div className="nx-sidebar-title-row">
                  <span className="nx-sidebar-title">JOGADOS RECENTEMENTE</span>
                  <button
                    type="button"
                    className="nx-mini-plus"
                    onClick={() => {
                      setEditingGame(null);
                      setModalOpen(true);
                    }}
                    title="Adicionar novo jogo"
                    aria-label="Adicionar novo jogo"
                  >
                    +
                  </button>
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
                          title={`${game.title} — clique duplo para ${isRun ? 'encerrar' : 'jogar'}`}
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

              <div className="nx-sidebar-footer">
                <div className="nx-sidebar-title">CONTROLE & SISTEMA</div>

                <div className="nx-sys-card">
                  <div className="nx-sys-row">
                    <span
                      className={`nx-sys-dot ${
                        telemetry.length > 0 || controllers.length > 0 ? 'ok' : ''
                      }`}
                    />
                    <div className="nx-sys-info">
                      <strong>
                        {primaryTelemetry
                          ? primaryTelemetry.name
                          : controllers.length > 0
                          ? shortenControllerName(controllers[0].id)
                          : 'Nenhum controle'}
                      </strong>
                      <small>
                        {primaryTelemetry
                          ? `${primaryTelemetry.isCharging ? '⚡ ' : ''}${primaryTelemetry.batteryLabel}`
                          : controllers.length > 0
                          ? `${controllers.length} conectado(s)`
                          : 'Conecte um controle ou use teclado'}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="nx-sys-btn"
                      onClick={handleOpenControllerSettings}
                      title="Configurar controle"
                      aria-label="Configurar controle"
                    >
                      ⚙
                    </button>
                  </div>
                  {primaryTelemetry && primaryTelemetry.batteryPercent >= 0 && (
                    <div className="nx-battery-track">
                      <div
                        className={`nx-battery-fill ${
                          primaryTelemetry.isWired
                            ? 'ok'
                            : primaryTelemetry.batteryPercent <= 25
                            ? 'low'
                            : primaryTelemetry.batteryPercent <= 60
                            ? 'mid'
                            : 'ok'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(4, primaryTelemetry.batteryPercent))}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="nx-sys-card" title={bridge?.message || ''}>
                  <div className="nx-sys-row">
                    <span
                      className={`nx-sys-dot ${
                        bridge?.mode === 'emulating'
                          ? 'active'
                          : bridge?.mode === 'idle'
                          ? 'ok'
                          : 'warn'
                      }`}
                    />
                    <div className="nx-sys-info">
                      <strong>
                        {bridge?.mode === 'emulating'
                          ? 'XInput Emulando'
                          : bridge?.vigemInstalled
                          ? 'ViGEmBus Pronto'
                          : 'ViGEmBus Ausente'}
                      </strong>
                      <small>{bridge?.message || 'Verificando driver...'}</small>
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
                  {bridge && !bridge.vigemInstalled && (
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
                    capturing={capturing}
                    onCaptureNow={handleCaptureScreen}
                    onImportImage={handleImportCapture}
                    onDeleteCapture={handleDeleteCapture}
                    onOpenFolder={handleOpenCapturesFolder}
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
                              {selectedIsRunning ? '■ ENCERRAR JOGO' : '▶ JOGAR AGORA'}
                            </button>
                            <button
                              type="button"
                              className="nx-secondary-btn"
                              disabled={fetchingMetaId === selectedGame.id}
                              onClick={() => handleAutoFetchMetadata(selectedGame)}
                            >
                              {fetchingMetaId === selectedGame.id
                                ? 'BUSCANDO...'
                                : 'BAIXAR INFO PT-BR'}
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
                          sidebarFilter === 'all' && genreFilter === 'all' ? 'active' : ''
                        }`}
                        onClick={() => {
                          setSidebarFilter('all');
                          setGenreFilter('all');
                        }}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        className={`nx-filter-pill ${sidebarFilter === 'recent' ? 'active' : ''}`}
                        onClick={() => setSidebarFilter('recent')}
                      >
                        Recentes
                      </button>
                      <button
                        type="button"
                        className={`nx-filter-pill ${sidebarFilter === 'xinput' ? 'active' : ''}`}
                        onClick={() => setSidebarFilter('xinput')}
                      >
                        XInput
                      </button>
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
                            }`}
                            onClick={() => setSelectedIndex(idx)}
                            onDoubleClick={() => handleLaunchOrStop(game)}
                          >
                            <div className="nx-card-media">
                              {cardImg ? (
                                <img src={cardImg} alt={game.title} />
                              ) : (
                                <div className="nx-card-placeholder">
                                  <span>{game.title.slice(0, 2).toUpperCase()}</span>
                                </div>
                              )}
                              <div className="nx-card-scrim" aria-hidden="true" />
                              <span
                                className={`nx-card-badge ${
                                  isRunning ? 'is-running' : game.emulateXInput ? 'is-xinput' : ''
                                }`}
                              >
                                {isRunning
                                  ? `▶ RODANDO`
                                  : game.emulateXInput
                                  ? 'XINPUT'
                                  : 'PRONTO'}
                              </span>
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
                              {game.emulateXInput && (
                                <span className="nx-card-badge is-xinput static">XINPUT</span>
                              )}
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
                              {isRunning ? '■ Encerrar' : '▶ Jogar'}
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
            </div>

            <div className="nx-status-right">
              <span className="nx-status-chip">
                <span
                  className={`nx-status-dot ${
                    bridge?.mode === 'emulating'
                      ? 'active'
                      : bridge?.vigemInstalled
                      ? 'ok'
                      : 'warn'
                  }`}
                />
                {bridge?.mode === 'emulating'
                  ? 'XInput Emulando'
                  : bridge?.vigemInstalled
                  ? 'ViGEmBus OK'
                  : 'Sem ViGEmBus'}
              </span>
              <span className="nx-status-sep">•</span>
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
                    className={`ps5-tab-btn ${ps5View === 'library' ? 'active' : ''}`}
                    onClick={() => {
                      setPs5View('library');
                      setSelectedIndex(0);
                    }}
                  >
                    Biblioteca
                  </button>
                  <button
                    type="button"
                    className={`ps5-tab-btn ${ps5View === 'trophies' ? 'active' : ''}`}
                    onClick={() => {
                      setPs5View('trophies');
                      setTrophySelectedIndex(0);
                    }}
                  >
                    Troféus
                  </button>
                  <span className="ps5-count">{filteredGames.length} na biblioteca</span>
                </>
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
                  <span className="ps5-count">{filteredGames.length} na biblioteca</span>
                </>
              )}
            </div>

            <div className="ps5-status-right">
              {primaryTelemetry ? (
                <span className="ps5-chip" title={primaryTelemetry.name}>
                  🎮 {primaryTelemetry.isCharging ? '⚡ ' : ''}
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
                className="ps5-icon-btn"
                onClick={toggleHomeMenu}
                title="Menu Rápido (Home / PS)"
              >
                ⚙
              </button>
              {isPs5Layout && (
                <div className="ps5-avatar-wrap">
                  <button
                    type="button"
                    className="ps5-avatar-btn"
                    onClick={() => setPs5ProfileMenuOpen((v) => !v)}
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
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPs5ProfileTab('overview');
                          setPs5View('profile');
                          setPs5ProfileMenuOpen(false);
                        }}
                      >
                        <span>👤</span> Perfil (Visão Geral)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPs5ProfileTab('games');
                          setPs5View('profile');
                          setPs5ProfileMenuOpen(false);
                        }}
                      >
                        <span>🎮</span> Jogos
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPs5View('trophies');
                          setTrophySelectedIndex(0);
                          setPs5ProfileMenuOpen(false);
                        }}
                      >
                        <span>🏆</span> Troféus
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPs5ProfileTab('shared');
                          setPs5View('profile');
                          setPs5ProfileMenuOpen(false);
                        }}
                      >
                        <span>📷</span> Capturas (Shared)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPs5ProfileMenuOpen(false);
                          toggleHomeMenu();
                        }}
                      >
                        <span>⚙</span> Configurações
                      </button>
                    </div>
                  )}
                </div>
              )}
              <button
                type="button"
                className="ps5-icon-btn"
                onClick={handleToggleFullscreen}
                title="Voltar para modo janela (F11)"
              >
                ⤡
              </button>
              <span className="ps5-clock">{clockText}</span>
            </div>
          </div>
        </header>
      ) : (
        <>
          <header className="topbar">
            <div className="brand">
              <div className="brand-logo">🎮</div>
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
                className="btn btn-secondary"
                onClick={toggleHomeMenu}
                title="Abrir menu rápido (Home)"
              >
                Menu Home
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
              }`}
            >
              <span className="dot" />
              {primaryTelemetry ? (
                <span>
                  <strong>{primaryTelemetry.name}:</strong>{' '}
                  {primaryTelemetry.isCharging ? '⚡ ' : ''}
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
                      setSelectedIndex(0);
                    }}
                  >
                    Biblioteca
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
                                {cover ? (
                                  <img src={cover} alt={g.title} />
                                ) : (
                                  <span>{g.title.slice(0, 2).toUpperCase()}</span>
                                )}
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
                        aria-selected={ps5LibraryTab === 'xinput'}
                        className={ps5LibraryTab === 'xinput' ? 'active' : ''}
                        onClick={() => setPs5LibraryTab('xinput')}
                      >
                        XInput
                      </button>
                    </div>

                    <div className="ps5-lib-meta-row">
                      <span>Todos: {ps5LibraryGames.length}</span>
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

                  <div className="ps5-square-grid">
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
                          {cover ? (
                            <img src={cover} alt={game.title} />
                          ) : (
                            <div className="cover-placeholder">
                              <span>{game.title.slice(0, 2).toUpperCase()}</span>
                            </div>
                          )}
                          <div className="ps5-square-scrim" />
                          <div className="ps5-square-label">
                            <span className="ps5-square-status">
                              {isRunning ? `● ${formatDurationClock(liveSec)}` : 'Instalado'}
                            </span>
                            <strong title={game.title}>{game.title}</strong>
                          </div>
                        </article>
                      );
                    })}
                  </div>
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
                          className={`console-tile ${isSelected ? 'selected' : ''} ${
                            isRunning ? 'running' : ''
                          }`}
                          onClick={() => setSelectedIndex(idx)}
                          onDoubleClick={() => handleLaunchOrStop(game)}
                          title={game.title}
                        >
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
                        </button>
                      );
                    })}

                    {isPs5Layout && (
                      <button
                        type="button"
                        ref={(el) => {
                          cardRefs.current[filteredGames.length] = el;
                        }}
                        className={`console-tile console-tile-library ${
                          isLibraryTileSelected ? 'selected' : ''
                        }`}
                        onClick={() => {
                          setPs5View('library');
                          setSelectedIndex(0);
                        }}
                        title="Abrir Biblioteca de Jogos"
                      >
                        <div className="library-tile-inner">
                          <span className="library-tile-icon" aria-hidden="true">
                            ⊞
                          </span>
                          <strong>Biblioteca</strong>
                          <small>{filteredGames.length} jogo(s)</small>
                        </div>
                      </button>
                    )}
                  </div>

                  {isLibraryTileSelected ? (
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
                          className="btn btn-lg btn-primary console-play-btn"
                          onClick={() => {
                            setPs5View('library');
                            setSelectedIndex(0);
                          }}
                        >
                          Abrir Biblioteca
                        </button>
                      </div>
                    </section>
                  ) : (
                    selectedGame && (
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
                            {selectedIsRunning ? 'Encerrar jogo' : isPs5Layout ? 'Jogar' : '▶ Jogar'}
                          </button>
                          {isPs5Layout ? (
                            <div className="ps5-more-wrap">
                              <button
                                type="button"
                                className="ps5-more-btn"
                                onClick={() => setPs5MoreMenuOpen((v) => !v)}
                                title="Mais opções"
                                aria-label="Mais opções"
                              >
                                •••
                              </button>
                              {ps5MoreMenuOpen && (
                                <div className="ps5-more-menu" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    disabled={fetchingMetaId === selectedGame.id}
                                    onClick={() => {
                                      setPs5MoreMenuOpen(false);
                                      handleAutoFetchMetadata(selectedGame);
                                    }}
                                  >
                                    {fetchingMetaId === selectedGame.id
                                      ? 'Buscando info PT-BR...'
                                      : '↻ Baixar info PT-BR'}
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setPs5MoreMenuOpen(false);
                                      setEditingGame(selectedGame);
                                      setModalOpen(true);
                                    }}
                                  >
                                    ✎ Editar jogo
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setPs5MoreMenuOpen(false);
                                      handleCaptureScreen();
                                    }}
                                  >
                                    📷 Capturar tela (F12)
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <>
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
                            </>
                          )}
                        </div>
                      </section>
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
                          {selectedIsRunning ? 'Encerrar jogo' : '▶ Jogar'}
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
                    {inputMode !== 'keyboard' && (
                      <span className="shelf-tab-prompt">
                        <ButtonPrompt mode={inputMode} action="next-tab" size="sm" />
                      </span>
                    )}
                  </div>
                  <span>
                    {libraryTab === 'trophies'
                      ? `${trophyTotals.unlocked} / ${trophyTotals.total} troféus`
                      : `${filteredGames.length} jogo(s)`}
                  </span>
                </div>

                {libraryTab === 'trophies' ? (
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
                          {game.emulateXInput && (
                            <span className="badge badge-xinput" title="Emulação Xbox 360 ativa">
                              XInput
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
        </>
      )}

      {toast && <div className="toast">{toast}</div>}

      <HomeMenu
        isOpen={homeMenuOpen}
        controllers={telemetry}
        fallbackControllers={controllers}
        bridge={bridge}
        isFullscreen={isFullscreen}
        activeGame={activeGame}
        settings={settings}
        inputMode={inputMode}
        focusedIndex={homeFocusedIndex}
        onFocusChange={setHomeFocusedIndex}
        onClose={() => setHomeMenuOpen(false)}
        onToggleFullscreen={handleToggleFullscreen}
        onStopActiveGame={() => {
          if (activeGame) {
            handleLaunchOrStop(activeGame);
            setHomeMenuOpen(false);
          }
        }}
        onRefreshBridge={handleRefreshBridge}
        onCycleTheme={handleCycleTheme}
        onOpenControllerSettings={handleOpenControllerSettings}
        onOpenScanner={handleOpenScanner}
        onCaptureScreen={handleCaptureScreen}
        onFetchAllMetadata={handleFetchAllMetadata}
        onPickIntroVideo={handlePickIntroVideo}
        onCycleIntroFit={handleCycleIntroFit}
        onPreviewIntro={handlePreviewIntro}
        onClearIntroVideo={handleClearIntroVideo}
        fetchingAll={fetchingAll}
        installingVigem={installingVigem}
        onInstallVigem={handleInstallVigem}
      />

      <GameModal
        isOpen={modalOpen}
        editingGame={editingGame}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveGame}
        onDelete={handleDeleteGame}
        onPickExecutable={PickExecutable}
        onPickCoverImage={PickCoverImage}
        onSearchOnline={handleSearchOnline}
        onApplyOnline={handleApplyOnline}
      />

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
          <div className="launch-splash-spinner" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
