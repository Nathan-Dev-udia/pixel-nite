import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ondaPixelLogo from '../assets/images/onda-pixel-logo.png';
import { ConnectedController } from '../hooks/useGamepad';
import {
  Capture,
  ControllerTelemetry,
  Game,
  GameInput,
  InputMode,
  SteamSettings,
  WishlistItem,
} from '../types';
import { ButtonPrompt, PromptItem } from './ButtonPrompt';
import { CapturesView } from './CapturesView';
import { sortGamesForTrophies, TrophiesView } from './TrophiesView';
import { getPortraitCover, getPortraitCoverFallbacks } from '../utils/gameArtwork';
import { getAchievementTier, TrophyTierIcon } from './TrophyTierIcon';
import { WishlistLibraryGrid } from './WishlistLibraryGrid';
import { getGridColumnCount, scrollElementIntoView } from '../utils/scrollFocus';

type DeckView = 'home' | 'library' | 'trophies' | 'captures' | 'wishlist' | 'game' | 'properties';
type DeckHomeShelfTab = 'news' | 'trophies' | 'deals';
type DeckLibraryTab = 'all' | 'recent' | 'trophies' | 'wishlist';
type DeckGameTab = 'activity' | 'achievements' | 'media' | 'info';
type DeckPropSection = 'general' | 'controller' | 'launch' | 'metadata' | 'manage';

const DECK_SIDEBAR_ITEMS: Array<{
  id: 'home' | 'library' | 'store' | 'media' | 'trophies' | 'captures' | 'wishlist' | 'settings' | 'power';
  label: string;
}> = [
  { id: 'home', label: 'Início' },
  { id: 'library', label: 'Biblioteca' },
  { id: 'store', label: 'Loja' },
  { id: 'media', label: 'Mídia' },
  { id: 'trophies', label: 'Troféus' },
  { id: 'captures', label: 'Capturas' },
  { id: 'wishlist', label: 'Lista de Desejos' },
  { id: 'settings', label: 'Configurações' },
  { id: 'power', label: 'Energia / Tela' },
];

const DECK_LIBRARY_TABS: Array<{ id: DeckLibraryTab; label: string }> = [
  { id: 'all', label: 'Todos os Jogos' },
  { id: 'recent', label: 'Recentes' },
  { id: 'trophies', label: 'Troféus' },
  { id: 'wishlist', label: 'Lista de Desejos' },
];

const DECK_HOME_SHELF_TABS: Array<{ id: DeckHomeShelfTab; label: string }> = [
  { id: 'news', label: 'Novidades' },
  { id: 'trophies', label: 'Troféus' },
  { id: 'deals', label: 'Ofertas da Loja' },
];

const DECK_GAME_TABS: Array<{ id: DeckGameTab; label: string }> = [
  { id: 'activity', label: 'Atividade' },
  { id: 'achievements', label: 'Conquistas' },
  { id: 'media', label: 'Capturas' },
  { id: 'info', label: 'Info do Jogo' },
];

const DECK_PROP_SECTIONS: Array<{ id: DeckPropSection; label: string }> = [
  { id: 'general', label: 'Geral' },
  { id: 'controller', label: 'Controle & Compatibilidade' },
  { id: 'launch', label: 'Execução' },
  { id: 'metadata', label: 'Metadados' },
  { id: 'manage', label: 'Gerenciar' },
];

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Não iniciado' },
  { value: 'playing', label: 'Jogando' },
  { value: 'backlog', label: 'Na fila' },
  { value: 'completed', label: 'Zerado' },
  { value: 'beaten_100', label: 'Platinado' },
  { value: 'on_hold', label: 'Pausado' },
  { value: 'dropped', label: 'Abandonado' },
];

export interface SteamDeckLayoutProps {
  games: Game[];
  runningIds: Set<string>;
  startedAtMap: Record<string, number>;
  nowMs: number;
  captures: Capture[];
  wishlist: WishlistItem[];
  unreadNotifCount: number;
  controllers: ControllerTelemetry[];
  fallbackControllers: ConnectedController[];
  steamSettings?: SteamSettings;
  clockText: string;
  isFullscreen: boolean;
  inputMode: InputMode;
  fetchingMetaId: string;
  fetchingAll: boolean;
  checkingWishlistPromos: boolean;
  canReturnToGame: boolean;
  navHandlerRef: React.MutableRefObject<((action: string) => void) | null>;
  sidebarToggleRef: React.MutableRefObject<(() => void) | null>;
  onLaunchGame: (game: Game) => void;
  onResumeGame: () => void;
  onStopGame: (game: Game) => void;
  onCloseActiveGame: () => void;
  onEditGame: (game: Game) => void;
  onUpdateGameInline: (id: string, input: GameInput) => Promise<void>;
  onDeleteGame: (id: string) => Promise<void>;
  onAutoFetchMetadata: (game: Game) => void;
  onFetchAllMetadata: () => void;
  onOpenStore: () => void;
  onOpenMedia: () => void;
  onOpenSettings: () => void;
  onOpenControllerSettings: () => void;
  onOpenNotifications: () => void;
  onOpenGameOptions: (game: Game | null) => void;
  onToggleFullscreen: () => void;
  onCaptureScreen: () => void;
  onImportCapture: () => void;
  onOpenCapturesFolder: () => void;
  onCopyCapture?: (id: string) => Promise<void>;
  onDeleteCapture: (id: string) => Promise<void>;
  onOpenWishlistItemInStore: (item: WishlistItem) => void;
  onOpenOfferUrl: (url: string, meta?: { storeId?: string; steamAppId?: number; title?: string }) => void;
  onRemoveFromWishlist: (id: string) => Promise<void>;
  onCheckWishlistPromos: () => void;
}

function getHeroImg(g?: Game | null): string {
  if (!g) return '';
  return g.heroDataUrl || g.heroUrl || g.coverDataUrl || g.coverUrl || '';
}

function getCoverImg(g?: Game | null): string {
  if (!g) return '';
  return getPortraitCover(g);
}

const PortraitPosterImg: React.FC<{ game: Game }> = ({ game }) => {
  const primary = getPortraitCover(game);
  const candidates = useMemo(() => {
    const list: string[] = [];
    if (primary) list.push(primary);
    for (const fb of getPortraitCoverFallbacks(game, primary)) {
      if (fb && !list.includes(fb)) list.push(fb);
    }
    return list;
  }, [game, primary]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [game.id, primary]);

  const src = candidates[idx];
  if (!src) {
    return <div className="sd-card-fallback">{game.title.slice(0, 2).toUpperCase()}</div>;
  }
  return (
    <img
      src={src}
      alt={game.title}
      loading="lazy"
      onError={() => setIdx((prev) => prev + 1)}
    />
  );
};

function formatPlayTime(seconds: number): string {
  if (!seconds || seconds < 60) return '< 1 min';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h},${Math.round((m / 60) * 10)} h`;
}

function formatLastPlayed(iso?: string, isRunning?: boolean): string {
  if (isRunning) return 'Agora mesmo';
  if (!iso) return 'Nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Nunca';
  const now = new Date();
  const diffDays = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) /
      86400000
  );
  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

function gameToInput(g: Game, patch?: Partial<GameInput>): GameInput {
  return {
    title: g.title,
    executablePath: g.executablePath,
    workingDir: g.workingDir,
    args: g.args,
    coverDataUrl: g.coverDataUrl,
    heroDataUrl: g.heroDataUrl,
    emulateXInput: g.emulateXInput,
    completionStatus: g.completionStatus || '',
    tags: g.tags || [],
    platform: g.platform || '',
    emulatorId: g.emulatorId || '',
    romPath: g.romPath || '',
    launchOptions: g.launchOptions || [],
    preLaunchScript: g.preLaunchScript || '',
    postExitScript: g.postExitScript || '',
    ...(patch || {}),
  };
}

export const SteamDeckLayout: React.FC<SteamDeckLayoutProps> = ({
  games,
  runningIds,
  startedAtMap,
  nowMs,
  captures,
  wishlist,
  unreadNotifCount,
  controllers,
  fallbackControllers,
  steamSettings,
  clockText,
  isFullscreen,
  inputMode,
  fetchingMetaId,
  fetchingAll,
  checkingWishlistPromos,
  canReturnToGame,
  navHandlerRef,
  sidebarToggleRef,
  onLaunchGame,
  onResumeGame,
  onStopGame,
  onCloseActiveGame,
  onEditGame,
  onUpdateGameInline,
  onDeleteGame,
  onAutoFetchMetadata,
  onFetchAllMetadata,
  onOpenStore,
  onOpenMedia,
  onOpenSettings,
  onOpenControllerSettings,
  onOpenNotifications,
  onOpenGameOptions,
  onToggleFullscreen,
  onCaptureScreen,
  onImportCapture,
  onOpenCapturesFolder,
  onCopyCapture,
  onDeleteCapture,
  onOpenWishlistItemInStore,
  onOpenOfferUrl,
  onRemoveFromWishlist,
  onCheckWishlistPromos,
}) => {
  const [view, setView] = useState<DeckView>('home');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarIdx, setSidebarIdx] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');

  // Home state
  const [recentIdx, setRecentIdx] = useState(0);
  const [homeZone, setHomeZone] = useState<'recent' | 'shelf'>('recent');
  const [homeShelfTab, setHomeShelfTab] = useState<DeckHomeShelfTab>('news');
  const [homeShelfIdx, setHomeShelfIdx] = useState(0);

  // Library state
  const [libTab, setLibTab] = useState<DeckLibraryTab>('all');
  const [libIdx, setLibIdx] = useState(0);
  const [trophySelIdx, setTrophySelIdx] = useState(0);
  const [trophyDetailId, setTrophyDetailId] = useState<string | null>(null);
  const [trophyDetailCardIdx, setTrophyDetailCardIdx] = useState(0);

  // Game front page & properties state
  const [focusedGameId, setFocusedGameId] = useState<string | null>(null);
  const [gameTab, setGameTab] = useState<DeckGameTab>('activity');
  const [gameActionIdx, setGameActionIdx] = useState(0);
  const [propSectionIdx, setPropSectionIdx] = useState(0);
  const [argsDraft, setArgsDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const recentRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const libCardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const libGridRef = useRef<HTMLDivElement | null>(null);

  const recentGames = useMemo(() => {
    const sorted = [...games].sort((a, b) => {
      const aRun = runningIds.has(a.id) ? 1 : 0;
      const bRun = runningIds.has(b.id) ? 1 : 0;
      if (aRun !== bRun) return bRun - aRun;
      const ta = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
      const tb = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
      return tb - ta;
    });
    return sorted.slice(0, 12);
  }, [games, runningIds]);

  const trophyGames = useMemo(() => sortGamesForTrophies(games), [games]);

  const filteredLibraryGames = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    let list = [...games];
    if (libTab === 'recent') {
      list = list.filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id));
    }
    if (q) {
      list = list.filter((g) => g.title.toLowerCase().includes(q));
    }
    list.sort((a, b) => {
      if (libTab === 'recent') {
        const ta = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
        const tb = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
        return tb - ta;
      }
      return a.title.localeCompare(b.title, 'pt-BR');
    });
    return list;
  }, [games, libTab, runningIds, searchText]);

  const activeRecentGame = recentGames[recentIdx] || recentGames[0] || null;
  const currentGame = useMemo(() => {
    if (focusedGameId) {
      const found = games.find((g) => g.id === focusedGameId);
      if (found) return found;
    }
    return activeRecentGame || games[0] || null;
  }, [activeRecentGame, focusedGameId, games]);

  const activeRunningGame = useMemo(
    () => games.find((g) => runningIds.has(g.id)) || null,
    [games, runningIds]
  );

  const openGamePage = useCallback((game: Game) => {
    setFocusedGameId(game.id);
    setGameTab('activity');
    setGameActionIdx(0);
    setArgsDraft(game.args || '');
    setConfirmDelete(false);
    setView('game');
    setSidebarOpen(false);
  }, []);

  const homeShelfCards = useMemo(() => {
    if (homeShelfTab === 'trophies') {
      return trophyGames.slice(0, 8).map((g) => ({
        id: `tr-${g.id}`,
        kicker: 'CONQUISTAS',
        title: g.title,
        sub: `${g.achievementsUnlocked || 0}/${g.achievementsTotal || 0} troféus`,
        image: getHeroImg(g),
        onSelect: () => openGamePage(g),
      }));
    }
    if (homeShelfTab === 'deals') {
      if (wishlist.length > 0) {
        return wishlist.slice(0, 8).map((w) => ({
          id: `wl-${w.id}`,
          kicker: w.isPromo ? `-${w.discountPercent}% OFF` : 'LISTA DE DESEJOS',
          title: w.title,
          sub: w.priceLabel || 'Abrir na loja',
          image: w.heroUrl || w.coverUrl,
          onSelect: () => onOpenWishlistItemInStore(w),
        }));
      }
      return [
        {
          id: 'open-store',
          kicker: 'LOJA',
          title: 'Comparar preços em Steam, Epic, Nuuvem e GOG',
          sub: 'Abrir Loja agora',
          image: getHeroImg(activeRecentGame),
          onSelect: onOpenStore,
        },
      ];
    }
    return recentGames.slice(0, 8).map((g) => ({
      id: `nw-${g.id}`,
      kicker: runningIds.has(g.id) ? 'EM EXECUÇÃO' : 'NOVIDADES',
      title: g.title,
      sub: `${formatPlayTime(g.playTimeSeconds)} jogados · ${formatLastPlayed(g.lastPlayedAt, runningIds.has(g.id))}`,
      image: getHeroImg(g),
      onSelect: () => openGamePage(g),
    }));
  }, [activeRecentGame, homeShelfTab, onOpenStore, onOpenWishlistItemInStore, openGamePage, recentGames, runningIds, trophyGames, wishlist]);

  useEffect(() => {
    if (recentIdx >= recentGames.length) {
      setRecentIdx(Math.max(0, recentGames.length - 1));
    }
  }, [recentGames.length, recentIdx]);

  useEffect(() => {
    if (libIdx >= filteredLibraryGames.length) {
      setLibIdx(Math.max(0, filteredLibraryGames.length - 1));
    }
  }, [filteredLibraryGames.length, libIdx]);

  useEffect(() => {
    if (view === 'home' && homeZone === 'recent') {
      recentRefs.current[recentIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    } else if (view === 'library' && (libTab === 'all' || libTab === 'recent')) {
      const el = libCardRefs.current[libIdx];
      if (el) {
        scrollElementIntoView(el, { isFirstRow: libIdx < getGridColumnCount(el.parentElement, 5) });
      }
    }
  }, [homeZone, libIdx, libTab, recentIdx, view]);

  useEffect(() => {
    sidebarToggleRef.current = () => {
      setSidebarOpen((v) => !v);
    };
    return () => {
      sidebarToggleRef.current = null;
    };
  }, [sidebarToggleRef]);

  const executeSidebarItem = useCallback(
    (id: (typeof DECK_SIDEBAR_ITEMS)[number]['id']) => {
      setSidebarOpen(false);
      switch (id) {
        case 'home':
          setView('home');
          break;
        case 'library':
          setLibTab('all');
          setView('library');
          break;
        case 'store':
          onOpenStore();
          break;
        case 'media':
          onOpenMedia();
          break;
        case 'trophies':
          setTrophyDetailId(null);
          setView('trophies');
          break;
        case 'captures':
          setView('captures');
          break;
        case 'wishlist':
          setView('wishlist');
          break;
        case 'settings':
          onOpenSettings();
          break;
        case 'power':
          onToggleFullscreen();
          break;
      }
    },
    [onOpenMedia, onOpenSettings, onOpenStore, onToggleFullscreen]
  );

  const getCurrentContextGame = useCallback((): Game | null => {
    if (view === 'game' || view === 'properties') return currentGame;
    if (view === 'library' && (libTab === 'all' || libTab === 'recent')) {
      return filteredLibraryGames[libIdx] || null;
    }
    if (view === 'home') return activeRecentGame;
    if (view === 'trophies') return trophyGames[trophySelIdx] || null;
    return activeRunningGame;
  }, [activeRecentGame, activeRunningGame, currentGame, filteredLibraryGames, libIdx, libTab, trophyGames, trophySelIdx, view]);

  const navStateRef = useRef({
    view,
    sidebarOpen,
    sidebarIdx,
    homeZone,
    recentIdx,
    recentGames,
    homeShelfIdx,
    homeShelfCards,
    libTab,
    libIdx,
    filteredLibraryGames,
    trophyGames,
    trophySelIdx,
    trophyDetailId,
    gameTab,
    gameActionIdx,
    currentGame,
    propSectionIdx,
    runningIds,
    canReturnToGame,
    wishlist,
    executeSidebarItem,
    openGamePage,
    onLaunchGame,
    onResumeGame,
    onStopGame,
    onOpenControllerSettings,
    onOpenGameOptions,
    onOpenWishlistItemInStore,
    onRemoveFromWishlist,
    getCurrentContextGame,
  });
  navStateRef.current = {
    view,
    sidebarOpen,
    sidebarIdx,
    homeZone,
    recentIdx,
    recentGames,
    homeShelfIdx,
    homeShelfCards,
    libTab,
    libIdx,
    filteredLibraryGames,
    trophyGames,
    trophySelIdx,
    trophyDetailId,
    gameTab,
    gameActionIdx,
    currentGame,
    propSectionIdx,
    runningIds,
    canReturnToGame,
    wishlist,
    executeSidebarItem,
    openGamePage,
    onLaunchGame,
    onResumeGame,
    onStopGame,
    onOpenControllerSettings,
    onOpenGameOptions,
    onOpenWishlistItemInStore,
    onRemoveFromWishlist,
    getCurrentContextGame,
  };

  useEffect(() => {
    navHandlerRef.current = (rawAction: string) => {
      const action = rawAction.replace('-', '_');
      const st = navStateRef.current;

      if (action === 'options') {
        const target = st.getCurrentContextGame();
        st.onOpenGameOptions(target);
        return;
      }

      if (st.sidebarOpen) {
        if (action === 'back' || action === 'right') {
          setSidebarOpen(false);
        } else if (action === 'up') {
          setSidebarIdx((i) => Math.max(0, i - 1));
        } else if (action === 'down') {
          setSidebarIdx((i) => Math.min(DECK_SIDEBAR_ITEMS.length - 1, i + 1));
        } else if (action === 'confirm') {
          const item = DECK_SIDEBAR_ITEMS[st.sidebarIdx];
          if (item) st.executeSidebarItem(item.id);
        }
        return;
      }

      if (st.view === 'properties') {
        if (action === 'back') {
          setView('game');
          setConfirmDelete(false);
        } else if (action === 'up') {
          setPropSectionIdx((i) => Math.max(0, i - 1));
          setConfirmDelete(false);
        } else if (action === 'down') {
          setPropSectionIdx((i) => Math.min(DECK_PROP_SECTIONS.length - 1, i + 1));
          setConfirmDelete(false);
        }
        return;
      }

      if (st.view === 'game') {
        const isRun = Boolean(st.currentGame && st.runningIds.has(st.currentGame.id));
        const maxActIdx = isRun ? 3 : 2;
        if (action === 'back') {
          setView('home');
        } else if (action === 'prev_tab' || action === 'next_tab') {
          const order = DECK_GAME_TABS.map((t) => t.id);
          const idx = order.indexOf(st.gameTab);
          const next = action === 'next_tab' ? (idx + 1) % order.length : (idx - 1 + order.length) % order.length;
          setGameTab(order[next]);
        } else if (action === 'left') {
          setGameActionIdx((i) => Math.max(0, i - 1));
        } else if (action === 'right') {
          setGameActionIdx((i) => Math.min(maxActIdx, i + 1));
        } else if (action === 'confirm' && st.currentGame) {
          if (isRun) {
            if (st.gameActionIdx === 0) st.onResumeGame();
            else if (st.gameActionIdx === 1) st.onStopGame(st.currentGame);
            else if (st.gameActionIdx === 2) st.onOpenControllerSettings();
            else {
              setArgsDraft(st.currentGame.args || '');
              setView('properties');
            }
          } else {
            if (st.gameActionIdx === 0) st.onLaunchGame(st.currentGame);
            else if (st.gameActionIdx === 1) st.onOpenControllerSettings();
            else {
              setArgsDraft(st.currentGame.args || '');
              setView('properties');
            }
          }
        }
        return;
      }

      if (st.view === 'library') {
        if (action === 'back') {
          if (st.libTab === 'trophies' && st.trophyDetailId) {
            setTrophyDetailId(null);
            return;
          }
          setView('home');
          return;
        }
        if (action === 'prev_tab' || action === 'next_tab') {
          const order = DECK_LIBRARY_TABS.map((t) => t.id);
          const cur = order.indexOf(st.libTab);
          const next = action === 'next_tab' ? (cur + 1) % order.length : (cur - 1 + order.length) % order.length;
          setLibTab(order[next]);
          setLibIdx(0);
          return;
        }
        if (st.libTab === 'trophies') {
          if (action === 'up') setTrophySelIdx((i) => Math.max(0, i - 1));
          else if (action === 'down') setTrophySelIdx((i) => Math.min(Math.max(0, st.trophyGames.length - 1), i + 1));
          else if (action === 'confirm' && st.trophyGames[st.trophySelIdx]) {
            setTrophyDetailId(st.trophyGames[st.trophySelIdx].id);
            setTrophyDetailCardIdx(0);
          }
          return;
        }
        if (st.libTab === 'wishlist') {
          const count = st.wishlist.length;
          if (count === 0) return;
          if (action === 'right') setLibIdx((i) => Math.min(count - 1, i + 1));
          else if (action === 'left') setLibIdx((i) => Math.max(0, i - 1));
          else if (action === 'down') setLibIdx((i) => Math.min(count - 1, i + 4));
          else if (action === 'up') setLibIdx((i) => Math.max(0, i - 4));
          else if (action === 'edit' && st.wishlist[st.libIdx]) st.onRemoveFromWishlist(st.wishlist[st.libIdx].id);
          else if (action === 'confirm' && st.wishlist[st.libIdx]) st.onOpenWishlistItemInStore(st.wishlist[st.libIdx]);
          return;
        }

        const count = st.filteredLibraryGames.length;
        if (count === 0) return;
        let cols = 6;
        if (libGridRef.current) {
          const tpl = window.getComputedStyle(libGridRef.current).gridTemplateColumns;
          const parsed = tpl ? tpl.trim().split(/\s+/).filter(Boolean).length : 0;
          if (parsed > 0) cols = parsed;
        }
        if (action === 'right') setLibIdx((i) => Math.min(count - 1, i + 1));
        else if (action === 'left') setLibIdx((i) => Math.max(0, i - 1));
        else if (action === 'down') setLibIdx((i) => Math.min(count - 1, i + cols));
        else if (action === 'up') setLibIdx((i) => Math.max(0, i - cols));
        else if (action === 'confirm' && st.filteredLibraryGames[st.libIdx]) {
          st.openGamePage(st.filteredLibraryGames[st.libIdx]);
        }
        return;
      }

      if (st.view === 'trophies') {
        if (action === 'back') {
          if (st.trophyDetailId) setTrophyDetailId(null);
          else setView('home');
        } else if (action === 'up') {
          setTrophySelIdx((i) => Math.max(0, i - 1));
        } else if (action === 'down') {
          setTrophySelIdx((i) => Math.min(Math.max(0, st.trophyGames.length - 1), i + 1));
        } else if (action === 'confirm' && st.trophyGames[st.trophySelIdx]) {
          setTrophyDetailId(st.trophyGames[st.trophySelIdx].id);
          setTrophyDetailCardIdx(0);
        }
        return;
      }

      if (st.view === 'captures' || st.view === 'wishlist') {
        if (action === 'back') setView('home');
        return;
      }

      // HOME VIEW
      if (action === 'back') {
        if (st.homeZone === 'shelf') setHomeZone('recent');
        else setSidebarOpen(true);
        return;
      }
      if (action === 'prev_tab' || action === 'next_tab') {
        const order = DECK_HOME_SHELF_TABS.map((t) => t.id);
        const cur = order.indexOf(homeShelfTab);
        const next = action === 'next_tab' ? (cur + 1) % order.length : (cur - 1 + order.length) % order.length;
        setHomeShelfTab(order[next]);
        setHomeShelfIdx(0);
        return;
      }
      if (st.homeZone === 'shelf') {
        if (action === 'up') setHomeZone('recent');
        else if (action === 'right') setHomeShelfIdx((i) => Math.min(Math.max(0, st.homeShelfCards.length - 1), i + 1));
        else if (action === 'left') setHomeShelfIdx((i) => Math.max(0, i - 1));
        else if (action === 'confirm') st.homeShelfCards[st.homeShelfIdx]?.onSelect();
        return;
      }
      // Recent games ribbon
      if (action === 'right') {
        setRecentIdx((i) => Math.min(Math.max(0, st.recentGames.length - 1), i + 1));
      } else if (action === 'left') {
        setRecentIdx((i) => Math.max(0, i - 1));
      } else if (action === 'down') {
        setHomeZone('shelf');
        setHomeShelfIdx(0);
      } else if (action === 'confirm' && st.recentGames[st.recentIdx]) {
        st.openGamePage(st.recentGames[st.recentIdx]);
      }
    };
    return () => {
      navHandlerRef.current = null;
    };
  }, [homeShelfTab, navHandlerRef]);

  const primaryCtrl = controllers[0] || null;
  const batteryPct = primaryCtrl?.batteryPercent ?? (fallbackControllers.length > 0 ? 100 : -1);
  const heroBg = view === 'game' ? getHeroImg(currentGame) : getHeroImg(activeRecentGame);
  const propSection = DECK_PROP_SECTIONS[propSectionIdx]?.id || 'general';
  const currentGameRunning = Boolean(currentGame && runningIds.has(currentGame.id));
  const currentGameLiveSec =
    currentGame && currentGameRunning && startedAtMap[currentGame.id]
      ? Math.max(0, Math.floor((nowMs - startedAtMap[currentGame.id]) / 1000))
      : 0;
  const gameCaptures = useMemo(
    () => (currentGame ? captures.filter((c) => c.gameId === currentGame.id) : []),
    [captures, currentGame]
  );

  return (
    <div className="sd-root">
      {heroBg && (
        <div className="sd-ambient-bg" aria-hidden="true">
          <img src={heroBg} alt="" />
          <div className="sd-ambient-scrim" />
        </div>
      )}

      {/* Top Status Bar (matches arqu/steamdeck/menu.png) */}
      <header className="sd-topbar">
        <div className="sd-topbar-left">
          {view !== 'home' && (
            <button
              type="button"
              className="sd-topbar-back"
              onClick={() => (view === 'properties' ? setView('game') : setView('home'))}
            >
              ‹ {view === 'properties' ? currentGame?.title || 'Voltar' : 'Início'}
            </button>
          )}
          {searchOpen && (
            <input
              ref={searchInputRef}
              type="search"
              className="sd-topbar-search"
              placeholder="Buscar na biblioteca..."
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                if (view !== 'library') {
                  setLibTab('all');
                  setView('library');
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchOpen(false);
                  setSearchText('');
                }
              }}
            />
          )}
        </div>

        <div className="sd-topbar-right">
          <button
            type="button"
            className="sd-status-icon-btn"
            title="Buscar"
            aria-label="Buscar"
            onClick={() => {
              setSearchOpen((v) => !v);
              setTimeout(() => searchInputRef.current?.focus(), 40);
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </button>

          <button
            type="button"
            className={`sd-status-icon-btn ${unreadNotifCount > 0 ? 'has-badge' : ''}`}
            title="Notificações"
            aria-label="Notificações"
            onClick={onOpenNotifications}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadNotifCount > 0 && <span className="sd-notif-dot">{unreadNotifCount}</span>}
          </button>

          {batteryPct >= 0 && (
            <button
              type="button"
              className={`sd-battery-pill ${primaryCtrl?.isCharging ? 'is-charging' : ''}`}
              title={
                primaryCtrl?.isCharging
                  ? `Controle carregando (${batteryPct}%)`
                  : 'Configurações do controle'
              }
              onClick={onOpenControllerSettings}
            >
              <span className="sd-bat-shell">
                <span className="sd-bat-fill" style={{ width: `${Math.max(10, Math.min(100, batteryPct))}%` }} />
              </span>
              <small>
                {primaryCtrl?.isCharging ? '⚡ Carregando · ' : ''}
                {batteryPct}%
              </small>
            </button>
          )}

          <span className="sd-clock">{clockText}</span>

          <button
            type="button"
            className="sd-avatar-btn"
            title="Configurações"
            onClick={onOpenSettings}
          >
            <img src={steamSettings?.avatarUrl || ondaPixelLogo} alt="Perfil" />
          </button>
        </div>
      </header>

      {/* Main Content Stage */}
      <main className="sd-stage">
        {/* HOME (menu.png) */}
        {view === 'home' && (
          <div className="sd-home">
            <h2 className="sd-section-title">Jogos Recentes</h2>

            {recentGames.length === 0 ? (
              <div className="sd-empty-box">
                <strong>Nenhum jogo adicionado ainda</strong>
                <p>Abra o menu STEAM ou Configurações para escanear suas pastas e lojas.</p>
                <button type="button" className="sd-play-btn" onClick={onOpenSettings}>
                  Abrir Configurações
                </button>
              </div>
            ) : (
              <div className="sd-recent-ribbon">
                {recentGames.map((g, idx) => {
                  const focused = homeZone === 'recent' && idx === recentIdx;
                  const isRun = runningIds.has(g.id);
                  const img = focused ? getHeroImg(g) : getCoverImg(g);
                  return (
                    <button
                      key={g.id}
                      ref={(el) => {
                        recentRefs.current[idx] = el;
                      }}
                      type="button"
                      className={`sd-recent-card ${focused ? 'is-focused' : ''} ${isRun ? 'is-running' : ''}`}
                      onMouseEnter={() => {
                        setHomeZone('recent');
                        setRecentIdx(idx);
                      }}
                      onClick={() => openGamePage(g)}
                    >
                      {img ? (
                        <img src={img} alt={g.title} />
                      ) : (
                        <span className="sd-card-fallback">{g.title.slice(0, 2).toUpperCase()}</span>
                      )}
                      {isRun && <span className="sd-running-chip">EM EXECUÇÃO</span>}
                      {focused && (
                        <div className="sd-recent-overlay">
                          <strong>{g.title}</strong>
                          <small>
                            {formatPlayTime(g.playTimeSeconds)} · {formatLastPlayed(g.lastPlayedAt, isRun)}
                          </small>
                        </div>
                      )}
                      {focused && <span className="sd-focus-bar" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="sd-shelf-section">
              <div className="sd-pill-tabs" role="tablist" aria-label="Destaques">
                {DECK_HOME_SHELF_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={homeShelfTab === t.id}
                    className={`sd-pill-tab ${homeShelfTab === t.id ? 'active' : ''}`}
                    onClick={() => {
                      setHomeShelfTab(t.id);
                      setHomeShelfIdx(0);
                    }}
                  >
                    {t.label}
                    {t.id === 'deals' && wishlist.length > 0 && (
                      <span className="sd-pill-badge">{wishlist.length}</span>
                    )}
                  </button>
                ))}
              </div>

              <div className="sd-shelf-grid">
                {homeShelfCards.map((card, idx) => {
                  const focused = homeZone === 'shelf' && idx === homeShelfIdx;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      className={`sd-shelf-card ${focused ? 'focused' : ''}`}
                      onMouseEnter={() => {
                        setHomeZone('shelf');
                        setHomeShelfIdx(idx);
                      }}
                      onClick={card.onSelect}
                    >
                      <span className="sd-shelf-kicker">{card.kicker}</span>
                      <div className="sd-shelf-art">
                        {card.image ? (
                          <img src={card.image} alt={card.title} />
                        ) : (
                          <div className="sd-card-fallback">{card.title.slice(0, 2).toUpperCase()}</div>
                        )}
                      </div>
                      <div className="sd-shelf-meta">
                        <small>{card.sub}</small>
                        <strong>{card.title}</strong>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* LIBRARY (BIBLIOTECA.png) */}
        {view === 'library' && (
          <div className="sd-library">
            <div className="sd-lib-header">
              <ButtonPrompt mode={inputMode} action="prev-tab" size="sm" />
              <div className="sd-pill-tabs" role="tablist">
                {DECK_LIBRARY_TABS.map((tab) => {
                  const count =
                    tab.id === 'all'
                      ? games.length
                      : tab.id === 'recent'
                      ? games.filter((g) => Boolean(g.lastPlayedAt) || runningIds.has(g.id)).length
                      : tab.id === 'trophies'
                      ? trophyGames.length
                      : wishlist.length;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={libTab === tab.id}
                      className={`sd-pill-tab ${libTab === tab.id ? 'active' : ''}`}
                      onClick={() => {
                        setLibTab(tab.id);
                        setLibIdx(0);
                      }}
                    >
                      <span>{tab.label}</span>
                      <span className="sd-pill-count">{count}</span>
                    </button>
                  );
                })}
              </div>
              <ButtonPrompt mode={inputMode} action="next-tab" size="sm" />
            </div>

            {libTab === 'trophies' ? (
              <div className="sd-subview-pad">
                <TrophiesView
                  games={trophyGames}
                  runningIds={runningIds}
                  selectedIndex={trophySelIdx}
                  fetchingMetaId={fetchingMetaId}
                  fetchingAll={fetchingAll}
                  detailGameId={trophyDetailId}
                  detailCardIndex={trophyDetailCardIdx}
                  onSelectIndex={setTrophySelIdx}
                  onOpenDetail={(id) => {
                    setTrophyDetailId(id);
                    setTrophyDetailCardIdx(0);
                  }}
                  onCloseDetail={() => setTrophyDetailId(null)}
                  onSelectDetailCard={setTrophyDetailCardIdx}
                  onLaunchOrStop={(g) => (runningIds.has(g.id) ? onResumeGame() : onLaunchGame(g))}
                  onFetchGameMetadata={onAutoFetchMetadata}
                  onFetchAllMetadata={onFetchAllMetadata}
                />
              </div>
            ) : libTab === 'wishlist' ? (
              <div className="sd-subview-pad">
                <WishlistLibraryGrid
                  theme="steamdeck"
                  items={wishlist}
                  selectedIndex={libIdx}
                  checkingPromos={checkingWishlistPromos}
                  onSelectIndex={setLibIdx}
                  onOpenInStore={onOpenWishlistItemInStore}
                  onOpenOfferUrl={onOpenOfferUrl}
                  onRemove={onRemoveFromWishlist}
                  onCheckPromos={onCheckWishlistPromos}
                  onExploreStore={onOpenStore}
                />
              </div>
            ) : (
              <div ref={libGridRef} className="sd-poster-grid">
                {filteredLibraryGames.map((g, idx) => {
                  const focused = idx === libIdx;
                  const isRun = runningIds.has(g.id);
                  return (
                    <button
                      key={g.id}
                      ref={(el) => {
                        libCardRefs.current[idx] = el;
                      }}
                      type="button"
                      className={`sd-poster-card ${focused ? 'focused' : ''}`}
                      onMouseEnter={() => setLibIdx(idx)}
                      onClick={() => openGamePage(g)}
                    >
                      <PortraitPosterImg game={g} />
                      {g.emulateXInput && (
                        <span className="sd-verified-badge" title="Compatibilidade XInput ativa">✓</span>
                      )}
                      {isRun && <span className="sd-running-chip">ABERTO</span>}
                      <span className="sd-poster-title">{g.title}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* GAME FRONT PAGE (frontdojogo.png) */}
        {view === 'game' && currentGame && (
          <div className="sd-game-page">
            <div className="sd-game-hero">
              {getHeroImg(currentGame) && (
                <img src={getHeroImg(currentGame)} alt={currentGame.title} />
              )}
              <div className="sd-game-hero-scrim" />
              <div className="sd-game-hero-title">
                <h1>{currentGame.title}</h1>
                {currentGame.developer && <span>{currentGame.developer}</span>}
              </div>
            </div>

            <div className="sd-game-actionbar">
              <div className="sd-game-actions-left">
                {currentGameRunning ? (
                  <>
                    <button
                      type="button"
                      className={`sd-play-btn ${gameActionIdx === 0 ? 'focused' : ''}`}
                      onClick={onResumeGame}
                    >
                      ▶ Retomar
                    </button>
                    <button
                      type="button"
                      className={`sd-stop-btn ${gameActionIdx === 1 ? 'focused' : ''}`}
                      onClick={() => onStopGame(currentGame)}
                    >
                      ■ Fechar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={`sd-play-btn ${gameActionIdx === 0 ? 'focused' : ''}`}
                    onClick={() => onLaunchGame(currentGame)}
                  >
                    ▶ Jogar
                  </button>
                )}

                <div className="sd-game-stats">
                  <div>
                    <small>ÚLTIMA SESSÃO</small>
                    <strong>{formatLastPlayed(currentGame.lastPlayedAt, currentGameRunning)}</strong>
                  </div>
                  <div>
                    <small>TEMPO DE JOGO</small>
                    <strong>{formatPlayTime(currentGame.playTimeSeconds + currentGameLiveSec)}</strong>
                  </div>
                  {Boolean(currentGame.achievementsTotal && currentGame.achievementsTotal > 0) && (
                    <div className="sd-ach-stat">
                      <small>CONQUISTAS</small>
                      <strong>
                        {currentGame.achievementsUnlocked || 0}/{currentGame.achievementsTotal}
                      </strong>
                      <div className="sd-ach-bar">
                        <span
                          style={{
                            width: `${Math.min(
                              100,
                              ((currentGame.achievementsUnlocked || 0) /
                                Math.max(1, currentGame.achievementsTotal || 1)) *
                                100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="sd-game-actions-right">
                <button
                  type="button"
                  className={`sd-icon-sq-btn ${gameActionIdx === (currentGameRunning ? 2 : 1) ? 'focused' : ''}`}
                  title="Controle"
                  aria-label="Configurar controle"
                  onClick={onOpenControllerSettings}
                >
                  🎮
                </button>
                <button
                  type="button"
                  className={`sd-icon-sq-btn ${gameActionIdx === (currentGameRunning ? 3 : 2) ? 'focused' : ''}`}
                  title="Propriedades do jogo"
                  aria-label="Propriedades do jogo"
                  onClick={() => {
                    setArgsDraft(currentGame.args || '');
                    setPropSectionIdx(0);
                    setConfirmDelete(false);
                    setView('properties');
                  }}
                >
                  ⚙
                </button>
              </div>
            </div>

            <div className="sd-game-subtabs-wrap">
              <div className="sd-pill-tabs" role="tablist">
                {DECK_GAME_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={gameTab === tab.id}
                    className={`sd-pill-tab ${gameTab === tab.id ? 'active' : ''}`}
                    onClick={() => setGameTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sd-game-body">
              {gameTab === 'activity' && (
                <div className="sd-panel-grid">
                  <div className="sd-info-panel">
                    <h3>Resumo</h3>
                    <p>{currentGame.synopsis || 'Nenhuma sinopse baixada ainda. Clique em "Baixar Info PT-BR" para preencher automaticamente.'}</p>
                    <div className="sd-panel-actions">
                      <button
                        type="button"
                        className="sd-sec-btn"
                        onClick={() => onAutoFetchMetadata(currentGame)}
                        disabled={fetchingMetaId === currentGame.id}
                      >
                        {fetchingMetaId === currentGame.id ? 'Buscando...' : 'Baixar Info PT-BR'}
                      </button>
                      <button
                        type="button"
                        className="sd-sec-btn"
                        onClick={() => onEditGame(currentGame)}
                      >
                        Editar completo
                      </button>
                    </div>
                  </div>
                  <div className="sd-info-panel">
                    <h3>Detalhes Rápidos</h3>
                    <ul className="sd-kv-list">
                      <li><span>Plataforma</span><strong>{currentGame.platform || 'PC'}</strong></li>
                      <li><span>Lançamento</span><strong>{currentGame.releaseDate || '—'}</strong></li>
                      <li><span>Status</span><strong>{STATUS_OPTIONS.find((s) => s.value === (currentGame.completionStatus || ''))?.label || 'Não iniciado'}</strong></li>
                      <li><span>Emulação XInput</span><strong>{currentGame.emulateXInput ? 'Ativa' : 'Desativada'}</strong></li>
                    </ul>
                  </div>
                </div>
              )}

              {gameTab === 'achievements' && (
                <div className="sd-ach-grid">
                  {(currentGame.achievements || []).length === 0 ? (
                    <div className="sd-info-panel">
                      <p>Nenhuma conquista sincronizada para este jogo.</p>
                    </div>
                  ) : (
                    (currentGame.achievements || []).slice(0, 36).map((ach, i) => (
                      <div key={`${ach.name}-${i}`} className={`sd-ach-card ${ach.unlocked ? 'unlocked' : 'locked'}`}>
                        <div className="sd-ach-icon">
                          {ach.iconUrl ? (
                            <img src={ach.iconUrl} alt="" />
                          ) : (
                            <TrophyTierIcon
                              tier={ach.unlocked ? getAchievementTier(i, currentGame.achievements?.length || 1) : 'locked'}
                              size={26}
                            />
                          )}
                        </div>
                        <div className="sd-ach-text">
                          <strong>{ach.name}</strong>
                          {ach.description && <small>{ach.description}</small>}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {gameTab === 'media' && (
                <div className="sd-info-panel">
                  {gameCaptures.length === 0 ? (
                    <p>Nenhuma captura para este jogo ainda. Pressione F12 durante a partida.</p>
                  ) : (
                    <div className="sd-mini-cap-grid">
                      {gameCaptures.map((c) => (
                        <div key={c.id} className="sd-mini-cap">
                          <span>{c.fileName}</span>
                          <small>{c.width}×{c.height}</small>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {gameTab === 'info' && (
                <div className="sd-info-panel">
                  <h3>Informações Técnicas</h3>
                  <ul className="sd-kv-list">
                    <li><span>Executável</span><strong>{currentGame.executablePath}</strong></li>
                    <li><span>Pasta</span><strong>{currentGame.workingDir || '—'}</strong></li>
                    <li><span>Argumentos</span><strong>{currentGame.args || 'Nenhum'}</strong></li>
                    <li><span>Gêneros</span><strong>{(currentGame.genres || []).join(', ') || '—'}</strong></li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        {/* GAME PROPERTIES (opcoesdojogo.png) */}
        {view === 'properties' && currentGame && (
          <div className="sd-props-layout">
            <nav className="sd-props-rail" aria-label="Opções do jogo">
              <div className="sd-props-game-title">{currentGame.title}</div>
              {DECK_PROP_SECTIONS.map((sec, idx) => (
                <button
                  key={sec.id}
                  type="button"
                  className={`sd-props-nav-item ${idx === propSectionIdx ? 'active' : ''}`}
                  onClick={() => {
                    setPropSectionIdx(idx);
                    setConfirmDelete(false);
                  }}
                >
                  {sec.label}
                </button>
              ))}
            </nav>

            <section className="sd-props-content">
              <h2>{DECK_PROP_SECTIONS[propSectionIdx]?.label}</h2>

              {propSection === 'general' && (
                <div className="sd-props-group">
                  <div className="sd-props-row">
                    <span>Status de conclusão</span>
                    <select
                      value={currentGame.completionStatus || ''}
                      onChange={(e) =>
                        onUpdateGameInline(currentGame.id, gameToInput(currentGame, { completionStatus: e.target.value }))
                      }
                    >
                      {STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sd-props-row">
                    <span>Tempo jogado</span>
                    <strong>{formatPlayTime(currentGame.playTimeSeconds)}</strong>
                  </div>
                  <div className="sd-props-row">
                    <span>Editar todos os campos</span>
                    <button type="button" className="sd-sec-btn" onClick={() => onEditGame(currentGame)}>
                      Abrir editor completo
                    </button>
                  </div>
                </div>
              )}

              {propSection === 'controller' && (
                <div className="sd-props-group">
                  <label className="sd-props-check">
                    <input
                      type="checkbox"
                      checked={Boolean(currentGame.emulateXInput)}
                      onChange={(e) =>
                        onUpdateGameInline(currentGame.id, gameToInput(currentGame, { emulateXInput: e.target.checked }))
                      }
                    />
                    <span>Emular controle Xbox 360 (ViGEmBus) para este jogo</span>
                  </label>
                  <button type="button" className="sd-sec-btn" onClick={onOpenControllerSettings}>
                    Ajustar LED, Deadzone e Botões
                  </button>
                </div>
              )}

              {propSection === 'launch' && (
                <div className="sd-props-group">
                  <div className="sd-props-field">
                    <label>Argumentos de inicialização</label>
                    <input
                      type="text"
                      value={argsDraft}
                      placeholder="-dx11 -fullscreen"
                      onChange={(e) => setArgsDraft(e.target.value)}
                    />
                  </div>
                  <div className="sd-panel-actions">
                    <button
                      type="button"
                      className="sd-play-btn"
                      onClick={() => onUpdateGameInline(currentGame.id, gameToInput(currentGame, { args: argsDraft }))}
                    >
                      Salvar argumentos
                    </button>
                    {currentGameRunning && (
                      <button type="button" className="sd-stop-btn" onClick={() => onStopGame(currentGame)}>
                        Fechar jogo em execução
                      </button>
                    )}
                  </div>
                </div>
              )}

              {propSection === 'metadata' && (
                <div className="sd-props-group">
                  <p>Atualize capa, banner, sinopse em português e conquistas direto da Steam.</p>
                  <button
                    type="button"
                    className="sd-play-btn"
                    onClick={() => onAutoFetchMetadata(currentGame)}
                    disabled={fetchingMetaId === currentGame.id}
                  >
                    {fetchingMetaId === currentGame.id ? 'Buscando...' : 'Baixar Info PT-BR'}
                  </button>
                </div>
              )}

              {propSection === 'manage' && (
                <div className="sd-props-group">
                  {currentGameRunning && (
                    <button type="button" className="sd-stop-btn" onClick={() => onStopGame(currentGame)}>
                      ■ Encerrar processo do jogo
                    </button>
                  )}
                  <button
                    type="button"
                    className="sd-stop-btn"
                    onClick={async () => {
                      if (!confirmDelete) {
                        setConfirmDelete(true);
                        return;
                      }
                      await onDeleteGame(currentGame.id);
                      setConfirmDelete(false);
                      setView('home');
                    }}
                  >
                    {confirmDelete ? 'Confirmar remoção da biblioteca?' : 'Remover da biblioteca'}
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {view === 'trophies' && (
          <div className="sd-subview-pad">
            <TrophiesView
              games={trophyGames}
              runningIds={runningIds}
              selectedIndex={trophySelIdx}
              fetchingMetaId={fetchingMetaId}
              fetchingAll={fetchingAll}
              detailGameId={trophyDetailId}
              detailCardIndex={trophyDetailCardIdx}
              onSelectIndex={setTrophySelIdx}
              onOpenDetail={(id) => {
                setTrophyDetailId(id);
                setTrophyDetailCardIdx(0);
              }}
              onCloseDetail={() => setTrophyDetailId(null)}
              onSelectDetailCard={setTrophyDetailCardIdx}
              onLaunchOrStop={(g) => (runningIds.has(g.id) ? onResumeGame() : onLaunchGame(g))}
              onFetchGameMetadata={onAutoFetchMetadata}
              onFetchAllMetadata={onFetchAllMetadata}
            />
          </div>
        )}

        {view === 'captures' && (
          <div className="sd-subview-pad">
            <CapturesView
              captures={captures}
              capturing={false}
              onCaptureNow={onCaptureScreen}
              onImportImage={onImportCapture}
              onOpenFolder={onOpenCapturesFolder}
              onCopyCapture={onCopyCapture}
              onDeleteCapture={onDeleteCapture}
            />
          </div>
        )}

        {view === 'wishlist' && (
          <div className="sd-subview-pad">
            <WishlistLibraryGrid
              theme="steamdeck"
              items={wishlist}
              selectedIndex={libIdx}
              checkingPromos={checkingWishlistPromos}
              onSelectIndex={setLibIdx}
              onOpenInStore={onOpenWishlistItemInStore}
              onOpenOfferUrl={onOpenOfferUrl}
              onRemove={onRemoveFromWishlist}
              onCheckPromos={onCheckWishlistPromos}
              onExploreStore={onOpenStore}
            />
          </div>
        )}
      </main>

      {/* Steam Left Sidebar Overlay (barralateral.png) */}
      {sidebarOpen && (
        <div className="sd-sidebar-backdrop" onClick={() => setSidebarOpen(false)}>
          <aside className="sd-sidebar" onClick={(e) => e.stopPropagation()} aria-label="Menu Steam Deck">
            <div className="sd-sidebar-list">
              {DECK_SIDEBAR_ITEMS.map((item, idx) => {
                const isActive =
                  (item.id === 'home' && view === 'home') ||
                  (item.id === 'library' && view === 'library') ||
                  (item.id === 'trophies' && view === 'trophies') ||
                  (item.id === 'captures' && view === 'captures') ||
                  (item.id === 'wishlist' && view === 'wishlist');
                const focused = idx === sidebarIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`sd-sidebar-item ${isActive ? 'active' : ''} ${focused ? 'focused' : ''}`}
                    onMouseEnter={() => setSidebarIdx(idx)}
                    onClick={() => executeSidebarItem(item.id)}
                  >
                    <span className="sd-sb-bar" aria-hidden="true" />
                    <span>{item.id === 'power' ? (isFullscreen ? 'Modo Janela' : 'Tela Cheia') : item.label}</span>
                  </button>
                );
              })}

              {(activeRunningGame || canReturnToGame) && (
                <div className="sd-sidebar-running">
                  <button
                    type="button"
                    className="sd-sidebar-item is-resume"
                    onClick={() => {
                      setSidebarOpen(false);
                      onResumeGame();
                    }}
                  >
                    <span>▶ Retomar {activeRunningGame?.title || 'jogo'}</span>
                  </button>
                  <button
                    type="button"
                    className="sd-sidebar-item is-close-game"
                    onClick={() => {
                      setSidebarOpen(false);
                      if (activeRunningGame) onStopGame(activeRunningGame);
                      else onCloseActiveGame();
                    }}
                  >
                    <span>■ Fechar jogo</span>
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Bottom Black SteamOS Prompt Bar */}
      <footer className="sd-bottom-bar">
        <button
          type="button"
          className="sd-steam-btn"
          onClick={() => setSidebarOpen((v) => !v)}
        >
          <span className="sd-steam-pill">PIXEL</span>
          <span>MENU</span>
        </button>

        <div className="sd-bottom-prompts">
          <PromptItem mode={inputMode} action="options" label="Opções" />
          <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
          <PromptItem mode={inputMode} action="back" label={sidebarOpen ? 'Fechar' : 'Voltar'} />
        </div>
      </footer>
    </div>
  );
};
