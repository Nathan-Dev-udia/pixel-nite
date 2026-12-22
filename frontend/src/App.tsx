import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AddGame,
  ApplyMetadataByAppID,
  AutoFetchMetadata,
  DeleteGame,
  FetchAllMetadata,
  GetBridgeStatus,
  GetControllers,
  GetGames,
  GetRunningGameIDs,
  GetRunningSessions,
  GetSettings,
  ImportScannedGames,
  InstallViGEmBus,
  IsFullscreen,
  LaunchGame,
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
import { GamepadDirection, useGamepad } from './hooks/useGamepad';
import { getThemeDefinition, THEME_ORDER } from './themes/themes';
import {
  AppSettings,
  BridgeStatus,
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
const LIBRARY_TABS: Array<'all' | 'recent'> = ['all', 'recent'];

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
  const [libraryTab, setLibraryTab] = useState<'all' | 'recent'>('all');
  const [ps5View, setPs5View] = useState<'home' | 'library'>('home');
  const [selectedIndex, setSelectedIndex] = useState(0);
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
    const [list, running, sessions, bridgeStatus, ctrls, fs, loadedSettings] = await Promise.all([
      GetGames(),
      GetRunningGameIDs(),
      GetRunningSessions(),
      GetBridgeStatus(),
      GetControllers(),
      IsFullscreen(),
      GetSettings(),
    ]);
    setGames((list as Game[]) || []);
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
      EventsOff('controller:nav');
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
  const isConsoleRibbon = activeTheme.layout === 'ps5' || activeTheme.layout === 'ps4';
  const isPs5Layout = activeTheme.layout === 'ps5';
  const isPs5Library = isPs5Layout && ps5View === 'library';

  useEffect(() => {
    if (activeTheme.layout !== 'ps5') {
      setPs5View('home');
    }
  }, [activeTheme.layout]);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = q ? games.filter((g) => g.title.toLowerCase().includes(q)) : games;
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
  }, [games, search, isConsoleRibbon, libraryTab, runningIds]);

  const isLibraryTileSelected =
    isPs5Layout && !isPs5Library && selectedIndex === filteredGames.length;

  useEffect(() => {
    setSelectedIndex(0);
  }, [libraryTab]);

  useEffect(() => {
    const maxIndex =
      isPs5Layout && !isPs5Library
        ? filteredGames.length
        : Math.max(0, filteredGames.length - 1);
    if (selectedIndex > maxIndex) {
      setSelectedIndex(maxIndex);
    }
  }, [filteredGames.length, selectedIndex, isPs5Layout, isPs5Library]);

  useEffect(() => {
    const el = cardRefs.current[selectedIndex];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [selectedIndex, ps5View]);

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
          await LaunchGame(game.id);
          showToast(
            game.emulateXInput
              ? `Abrindo ${game.title} (emulação XInput ativa se disponível)`
              : `Abrindo ${game.title}`
          );
        }
      } catch (err) {
        showToast(String(err));
      }
    },
    [runningIds, showToast]
  );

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
      filteredGames.length,
      homeActionCount,
      homeMenuOpen,
      introPlaying,
      isConsoleRibbon,
      isPs5Layout,
      isPs5Library,
      modalOpen,
      scanModalOpen,
      controllerModalOpen,
    ]
  );

  const handleSwitchTab = useCallback(
    (delta: -1 | 1) => {
      if (isPs5Layout) {
        setPs5View((curr) => (curr === 'home' ? 'library' : 'home'));
        setSelectedIndex(0);
        return;
      }
      if (isConsoleRibbon) {
        if (filteredGames.length === 0) return;
        setSelectedIndex((curr) =>
          Math.max(0, Math.min(filteredGames.length - 1, curr + delta * 5))
        );
        return;
      }
      setLibraryTab((curr) => {
        const idx = LIBRARY_TABS.indexOf(curr);
        const next = (idx + delta + LIBRARY_TABS.length) % LIBRARY_TABS.length;
        return LIBRARY_TABS[next];
      });
    },
    [filteredGames.length, isConsoleRibbon, isPs5Layout]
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
        if (isPs5Library) {
          setPs5View('home');
          setSelectedIndex(0);
        }
        return;
      }
      if (action === 'edit') {
        if (!homeMenuOpen && !modalOpen && !scanModalOpen && !controllerModalOpen && selectedGame) {
          setEditingGame(selectedGame);
          setModalOpen(true);
        }
        return;
      }
      if (action === 'metadata') {
        if (!homeMenuOpen && !modalOpen && !scanModalOpen && !controllerModalOpen && selectedGame) {
          handleAutoFetchMetadata(selectedGame);
        }
      }
    },
    [
      homeFocusedIndex,
      homeMenuOpen,
      introPlaying,
      modalOpen,
      scanModalOpen,
      controllerModalOpen,
      selectedGame,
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
      else if (e.key === 'Enter' && selectedGame) handleLaunchOrStop(selectedGame);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    homeMenuOpen,
    homeFocusedIndex,
    introPlaying,
    modalOpen,
    scanModalOpen,
    controllerModalOpen,
    navigateGrid,
    selectedGame,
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
                  <span className="ps5-count">{filteredGames.length} na biblioteca</span>
                </>
              ) : (
                <>
                  <span className="ps5-tab active">Jogos</span>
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
                  <span className="ps5-count">{filteredGames.length} jogo(s)</span>
                </div>
              )}

              {isPs5Library ? (
                <section className="ps5-library-section">
                  <div className="shelf-header">
                    <span className="ps5-library-title">Biblioteca de Jogos</span>
                    <span>{filteredGames.length} jogo(s)</span>
                  </div>
                  <div className="ps5-library-grid">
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
                      </section>
                    )
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              {selectedGame && (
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
                    {inputMode !== 'keyboard' && (
                      <span className="shelf-tab-prompt">
                        <ButtonPrompt mode={inputMode} action="next-tab" size="sm" />
                      </span>
                    )}
                  </div>
                  <span>{filteredGames.length} jogo(s)</span>
                </div>

                {filteredGames.length === 0 ? (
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
            <PromptItem mode={inputMode} action="confirm" label="Jogar" />
            <PromptItem
              mode={inputMode}
              action="shoulders"
              label={isConsoleRibbon ? 'Pular 5' : 'Abas'}
            />
            <PromptItem mode={inputMode} action="home" label="Menu" />
            <PromptItem mode={inputMode} action="fullscreen" label="Tela cheia" />
          </>
        ) : (
          <>
            <PromptItem mode={inputMode} action="dpad" label="Navegar" />
            <PromptItem mode={inputMode} action="confirm" label="Jogar" />
            <PromptItem mode={inputMode} action="metadata" label="Info PT-BR" />
            <PromptItem mode={inputMode} action="edit" label="Editar" />
            <PromptItem
              mode={inputMode}
              action="shoulders"
              label={isConsoleRibbon ? 'Pular 5' : 'Abas'}
            />
            <PromptItem mode={inputMode} action="home" label="Menu" />
          </>
        )}
      </footer>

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
    </div>
  );
}
