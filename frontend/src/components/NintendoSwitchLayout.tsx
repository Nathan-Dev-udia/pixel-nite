import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ondaPixelLogo from '../assets/images/onda-pixel-logo.png';
import { ConnectedController } from '../hooks/useGamepad';
import {
  Capture,
  ControllerTelemetry,
  Game,
  InputMode,
  SteamSettings,
  WishlistItem,
} from '../types';
import { sortGamesForTrophies, TrophiesView } from './TrophiesView';
import { WishlistLibraryGrid } from './WishlistLibraryGrid';
import { SquareTileImage } from './SquareTileImage';
import { getGridColumnCount, scrollElementIntoView } from '../utils/scrollFocus';

type SwitchView = 'home' | 'all_software' | 'album' | 'profile' | 'trophies' | 'wishlist';
type SwitchHomeZone = 'top' | 'games' | 'dock';
type AllFilterMode = 'all' | 'steam' | 'played';
type AllSortMode = 'playtime' | 'recent' | 'alpha';
type ProfileSection = 'profile' | 'trophies' | 'wishlist' | 'settings';

export interface NintendoSwitchLayoutProps {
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
  checkingWishlistPromos: boolean;
  canReturnToGame: boolean;
  navHandlerRef: React.MutableRefObject<((action: string) => void) | null>;
  onLaunchGame: (game: Game) => void;
  onResumeGame: () => void;
  onStopGame: (game: Game) => void;
  onCloseActiveGame: () => void;
  onEditGame: (game: Game) => void;
  onAutoFetchMetadata: (game: Game) => void;
  onFetchAllMetadata: () => void;
  fetchingMetaId: string;
  fetchingAll: boolean;
  onOpenStore: () => void;
  onOpenMedia: () => void;
  onOpenSettings: () => void;
  onOpenControllerSettings: () => void;
  onOpenNotifications: () => void;
  onOpenGameOptions: (game?: Game | null) => void;
  onToggleFullscreen: () => void;
  onCaptureScreen: () => void;
  onImportCapture: () => void;
  onOpenCapturesFolder: () => void;
  onCopyCapture: (id: string) => Promise<void>;
  onDeleteCapture: (id: string) => Promise<void>;
  onOpenWishlistItemInStore: (item: WishlistItem) => void;
  onRemoveFromWishlist: (id: string) => Promise<void>;
  onCheckWishlistPromos: () => void;
}

const DOCK_ITEMS: Array<{ id: string; label: string }> = [
  { id: 'trophies', label: 'Troféus' },
  { id: 'news', label: 'Notícias' },
  { id: 'store', label: 'Loja' },
  { id: 'media', label: 'Mídia' },
  { id: 'album', label: 'Álbum' },
  { id: 'controllers', label: 'Controles' },
  { id: 'settings', label: 'Configurações do Sistema' },
  { id: 'power', label: 'Modo Janela / Desktop' },
];

const PROFILE_SECTIONS: Array<{ id: ProfileSection; label: string }> = [
  { id: 'profile', label: 'Perfil' },
  { id: 'trophies', label: 'Troféus' },
  { id: 'wishlist', label: 'Lista de Desejos' },
  { id: 'settings', label: 'Configurações' },
];

function captureUrl(fileName: string): string {
  return `/local-media/captures/${encodeURIComponent(fileName)}`;
}

function getSwitchTileImg(game: Game): string {
  if (game.coverDataUrl) return game.coverDataUrl;
  if (game.coverUrl && !game.coverUrl.includes('library_600x900')) return game.coverUrl;
  if (game.steamAppId && game.steamAppId > 0) {
    return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/header.jpg`;
  }
  return game.coverUrl || game.heroDataUrl || game.heroUrl || '';
}

function getSwitchFallbacks(game: Game, currentSrc: string): string[] {
  const list = [
    game.coverUrl || '',
    game.heroDataUrl || '',
    game.heroUrl || '',
    game.steamAppId && game.steamAppId > 0
      ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/header.jpg`
      : '',
  ].filter(Boolean);
  return list.filter((u, idx) => u !== currentSrc && list.indexOf(u) === idx);
}

function formatSwitchPlayActivity(seconds: number): string {
  if (!seconds || seconds < 3600) return 'Jogado por menos de 1 hora';
  const h = Math.floor(seconds / 3600);
  if (h === 1) return 'Jogado por 1 hora ou mais';
  return `Jogado por ${h} horas ou mais`;
}

function formatCaptureDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const SwitchTileImage: React.FC<{ game: Game }> = ({ game }) => {
  return <SquareTileImage game={game} />;
};

const JoyConPairIcon: React.FC = () => (
  <svg className="sw-joycon-pair" viewBox="0 0 36 22" fill="none" aria-hidden="true">
    <rect x="1" y="2" width="10" height="18" rx="4" fill="#d4d4d8" />
    <circle cx="6" cy="7.5" r="2" fill="#2d2d2d" />
    <circle cx="6" cy="14" r="1.2" fill="#2d2d2d" />
    <rect x="14" y="2" width="10" height="18" rx="4" fill="#ffffff" />
    <circle cx="19" cy="12" r="2" fill="#2d2d2d" />
    <circle cx="19" cy="7" r="1.2" fill="#2d2d2d" />
    <rect x="27" y="4" width="3" height="14" rx="1.5" fill="#fde047" />
  </svg>
);

const DockIconSvg: React.FC<{ id: string }> = ({ id }) => {
  switch (id) {
    case 'trophies':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
        </svg>
      );
    case 'news':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <line x1="8" y1="8" x2="16" y2="8" />
          <line x1="8" y1="12" x2="13" y2="12" />
        </svg>
      );
    case 'store':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
          <path d="M3 6h18" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      );
    case 'media':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="4" width="20" height="16" rx="3" />
          <polygon points="10 9 16 12 10 15 10 9" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'album':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      );
    case 'controllers':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="4" width="7" height="16" rx="3.5" />
          <rect x="13" y="4" width="7" height="16" rx="3.5" />
          <circle cx="7.5" cy="9.5" r="1.1" fill="currentColor" stroke="none" />
          <circle cx="16.5" cy="14" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2v10" />
          <path d="M18.4 6.6a9 9 0 1 1-12.8 0" />
        </svg>
      );
  }
};

export const NintendoSwitchLayout: React.FC<NintendoSwitchLayoutProps> = ({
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
  checkingWishlistPromos,
  navHandlerRef,
  onLaunchGame,
  onCloseActiveGame,
  onAutoFetchMetadata,
  onFetchAllMetadata,
  fetchingMetaId,
  fetchingAll,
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
  onRemoveFromWishlist,
  onCheckWishlistPromos,
}) => {
  const [view, setView] = useState<SwitchView>('home');
  const [homeZone, setHomeZone] = useState<SwitchHomeZone>('games');
  const [ribbonIdx, setRibbonIdx] = useState(0);
  const [dockIdx, setDockIdx] = useState(0);

  const [allFilter, setAllFilter] = useState<AllFilterMode>('all');
  const [allSort, setAllSort] = useState<AllSortMode>('playtime');
  const [allIdx, setAllIdx] = useState(0);

  const [albumGameFilter, setAlbumGameFilter] = useState<string>('all');
  const [albumIdx, setAlbumIdx] = useState(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [profileSection, setProfileSection] = useState<ProfileSection>('profile');
  const [profileIdx, setProfileIdx] = useState(0);
  const [trophySelectedIdx, setTrophySelectedIdx] = useState(0);

  const ribbonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const allRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const albumRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const avatarSrc = steamSettings?.avatarUrl || ondaPixelLogo;
  const userName = steamSettings?.personaName || 'Onda Pixel';
  const showPrompts = isFullscreen || inputMode !== 'keyboard';

  // Home ribbon: up to 12 most recent/running games + final "Todos os Softwares" circle button
  const ribbonGames = useMemo(() => {
    const sorted = [...games].sort((a, b) => {
      const aRun = runningIds.has(a.id) ? 1 : 0;
      const bRun = runningIds.has(b.id) ? 1 : 0;
      if (aRun !== bRun) return bRun - aRun;
      const ta = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
      const tb = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
      if (ta !== tb) return tb - ta;
      return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
    });
    return sorted.slice(0, 12);
  }, [games, runningIds]);

  const ribbonCount = ribbonGames.length + 1; // +1 for "All Software" circle button
  const isAllSoftwareBtnSelected = ribbonIdx === ribbonGames.length;
  const focusedHomeGame = !isAllSoftwareBtnSelected ? ribbonGames[ribbonIdx] || null : null;

  const activeRunningGame = useMemo(
    () => games.find((g) => runningIds.has(g.id)) || null,
    [games, runningIds]
  );

  // All Software grid filtering & sorting
  const allSoftwareGames = useMemo(() => {
    let list = [...games];
    if (allFilter === 'steam') {
      list = list.filter((g) => g.source === 'steam' || Boolean(g.steamAppId));
    } else if (allFilter === 'played') {
      list = list.filter((g) => g.playTimeSeconds > 0 || Boolean(g.lastPlayedAt));
    }
    list.sort((a, b) => {
      if (allSort === 'playtime') return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
      if (allSort === 'recent') {
        const ta = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
        const tb = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
        return tb - ta;
      }
      return a.title.localeCompare(b.title, 'pt-BR');
    });
    return list;
  }, [games, allFilter, allSort]);

  const albumGameOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of captures) set.add(c.gameTitle || 'Captura de Tela');
    return ['all', ...[...set].sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [captures]);

  const visibleCaptures = useMemo(() => {
    if (albumGameFilter === 'all') return captures;
    return captures.filter((c) => (c.gameTitle || 'Captura de Tela') === albumGameFilter);
  }, [captures, albumGameFilter]);

  const playActivityGames = useMemo(() => {
    return [...games]
      .filter((g) => g.playTimeSeconds > 0 || runningIds.has(g.id) || Boolean(g.lastPlayedAt))
      .sort((a, b) => {
        const aRun = runningIds.has(a.id) ? 1 : 0;
        const bRun = runningIds.has(b.id) ? 1 : 0;
        if (aRun !== bRun) return bRun - aRun;
        const ta = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
        const tb = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
        return tb - ta;
      })
      .slice(0, 6);
  }, [games, runningIds]);

  const trophyGames = useMemo(() => sortGamesForTrophies(games), [games]);

  const primaryCtrl = controllers[0] || null;
  const batteryPct = primaryCtrl && primaryCtrl.batteryPercent >= 0 ? primaryCtrl.batteryPercent : null;

  useEffect(() => {
    if (ribbonIdx >= ribbonCount) setRibbonIdx(Math.max(0, ribbonCount - 1));
  }, [ribbonIdx, ribbonCount]);

  useEffect(() => {
    if (allIdx >= allSoftwareGames.length) setAllIdx(Math.max(0, allSoftwareGames.length - 1));
  }, [allIdx, allSoftwareGames.length]);

  useEffect(() => {
    if (albumIdx >= visibleCaptures.length) setAlbumIdx(Math.max(0, visibleCaptures.length - 1));
  }, [albumIdx, visibleCaptures.length]);

  useEffect(() => {
    if (view !== 'home' || homeZone !== 'games') return;
    const el = ribbonRefs.current[ribbonIdx];
    if (el) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [view, homeZone, ribbonIdx]);

  useEffect(() => {
    if (view !== 'all_software') return;
    const el = allRefs.current[allIdx];
    if (el) {
      scrollElementIntoView(el, { isFirstRow: allIdx < getGridColumnCount(el.parentElement, 6) });
    }
  }, [view, allIdx]);

  useEffect(() => {
    if (view !== 'album') return;
    const el = albumRefs.current[albumIdx];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [view, albumIdx]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = useCallback(
    async (id: string) => {
      try {
        await onCopyCapture(id);
        setCopiedId(id);
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1800);
      } catch {
        setCopiedId(null);
      }
    },
    [onCopyCapture]
  );

  const cycleAllFilter = useCallback(() => {
    const order: AllFilterMode[] = ['all', 'steam', 'played'];
    setAllFilter((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    setAllIdx(0);
  }, []);

  const cycleAllSort = useCallback(() => {
    const order: AllSortMode[] = ['playtime', 'recent', 'alpha'];
    setAllSort((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    setAllIdx(0);
  }, []);

  const cycleAlbumFilter = useCallback(() => {
    const cur = albumGameOptions.indexOf(albumGameFilter);
    setAlbumGameFilter(albumGameOptions[(cur + 1) % albumGameOptions.length] || 'all');
    setAlbumIdx(0);
  }, [albumGameOptions, albumGameFilter]);

  const activateDockItem = useCallback(
    (id: string) => {
      switch (id) {
        case 'trophies':
          setView('trophies');
          break;
        case 'news':
          onOpenNotifications();
          break;
        case 'store':
          onOpenStore();
          break;
        case 'media':
          onOpenMedia();
          break;
        case 'album':
          setAlbumIdx(0);
          setView('album');
          break;
        case 'controllers':
          onOpenControllerSettings();
          break;
        case 'settings':
          onOpenSettings();
          break;
        case 'power':
          onToggleFullscreen();
          break;
      }
    },
    [onOpenNotifications, onOpenStore, onOpenMedia, onOpenControllerSettings, onOpenSettings, onToggleFullscreen]
  );

  const stateRef = useRef({
    view,
    homeZone,
    ribbonIdx,
    ribbonGames,
    ribbonCount,
    dockIdx,
    allIdx,
    allSoftwareGames,
    albumIdx,
    visibleCaptures,
    lightboxIdx,
    profileIdx,
    activeRunningGame,
    activateDockItem,
    onLaunchGame,
    onCloseActiveGame,
    onOpenGameOptions,
    onDeleteCapture,
    onOpenSettings,
    cycleAllFilter,
    cycleAllSort,
    cycleAlbumFilter,
  });
  stateRef.current = {
    view,
    homeZone,
    ribbonIdx,
    ribbonGames,
    ribbonCount,
    dockIdx,
    allIdx,
    allSoftwareGames,
    albumIdx,
    visibleCaptures,
    lightboxIdx,
    profileIdx,
    activeRunningGame,
    activateDockItem,
    onLaunchGame,
    onCloseActiveGame,
    onOpenGameOptions,
    onDeleteCapture,
    onOpenSettings,
    cycleAllFilter,
    cycleAllSort,
    cycleAlbumFilter,
  };

  useEffect(() => {
    navHandlerRef.current = (action: string) => {
      const st = stateRef.current;

      if (st.lightboxIdx !== null) {
        if (action === 'back') setLightboxIdx(null);
        else if (action === 'right' && st.visibleCaptures.length > 0) {
          setLightboxIdx((st.lightboxIdx + 1) % st.visibleCaptures.length);
        } else if (action === 'left' && st.visibleCaptures.length > 0) {
          setLightboxIdx((st.lightboxIdx - 1 + st.visibleCaptures.length) % st.visibleCaptures.length);
        } else if (action === 'edit') {
          const cap = st.visibleCaptures[st.lightboxIdx];
          if (cap) {
            st.onDeleteCapture(cap.id);
            if (st.visibleCaptures.length <= 1) setLightboxIdx(null);
          }
        }
        return;
      }

      if (st.view === 'home') {
        if (action === 'options') {
          const target =
            st.homeZone === 'games' && st.ribbonIdx < st.ribbonGames.length
              ? st.ribbonGames[st.ribbonIdx]
              : st.activeRunningGame;
          if (target) st.onOpenGameOptions(target);
          return;
        }
        if (action === 'edit' && st.activeRunningGame) {
          st.onCloseActiveGame();
          return;
        }
        if (st.homeZone === 'top') {
          if (action === 'down') setHomeZone('games');
          else if (action === 'confirm') {
            setProfileSection('profile');
            setProfileIdx(0);
            setView('profile');
          }
          return;
        }
        if (st.homeZone === 'games') {
          if (action === 'up') setHomeZone('top');
          else if (action === 'down') setHomeZone('dock');
          else if (action === 'right') setRibbonIdx((i) => Math.min(st.ribbonCount - 1, i + 1));
          else if (action === 'left') setRibbonIdx((i) => Math.max(0, i - 1));
          else if (action === 'confirm') {
            if (st.ribbonIdx >= st.ribbonGames.length) {
              setAllIdx(0);
              setView('all_software');
            } else {
              const g = st.ribbonGames[st.ribbonIdx];
              if (g) st.onLaunchGame(g);
            }
          }
          return;
        }
        // dock
        if (action === 'up') setHomeZone('games');
        else if (action === 'right') setDockIdx((i) => Math.min(DOCK_ITEMS.length - 1, i + 1));
        else if (action === 'left') setDockIdx((i) => Math.max(0, i - 1));
        else if (action === 'confirm') {
          const d = DOCK_ITEMS[st.dockIdx];
          if (d) st.activateDockItem(d.id);
        }
        return;
      }

      if (st.view === 'all_software') {
        const cols = 6;
        const n = st.allSoftwareGames.length;
        if (action === 'back') setView('home');
        else if (action === 'prev_tab') st.cycleAllFilter();
        else if (action === 'next_tab') st.cycleAllSort();
        else if (action === 'options') {
          const g = st.allSoftwareGames[st.allIdx];
          if (g) st.onOpenGameOptions(g);
        } else if (n > 0) {
          if (action === 'right') setAllIdx((i) => Math.min(n - 1, i + 1));
          else if (action === 'left') setAllIdx((i) => Math.max(0, i - 1));
          else if (action === 'down') setAllIdx((i) => Math.min(n - 1, i + cols));
          else if (action === 'up') setAllIdx((i) => Math.max(0, i - cols));
          else if (action === 'confirm') {
            const g = st.allSoftwareGames[st.allIdx];
            if (g) st.onLaunchGame(g);
          }
        }
        return;
      }

      if (st.view === 'album') {
        const cols = 5;
        const n = st.visibleCaptures.length;
        if (action === 'back') setView('home');
        else if (action === 'metadata') st.cycleAlbumFilter();
        else if (action === 'edit' && n > 0) {
          const cap = st.visibleCaptures[st.albumIdx];
          if (cap) st.onDeleteCapture(cap.id);
        } else if (n > 0) {
          if (action === 'right') setAlbumIdx((i) => Math.min(n - 1, i + 1));
          else if (action === 'left') setAlbumIdx((i) => Math.max(0, i - 1));
          else if (action === 'down') setAlbumIdx((i) => Math.min(n - 1, i + cols));
          else if (action === 'up') setAlbumIdx((i) => Math.max(0, i - cols));
          else if (action === 'confirm') setLightboxIdx(st.albumIdx);
        }
        return;
      }

      if (st.view === 'profile') {
        if (action === 'back') setView('home');
        else if (action === 'down') {
          const next = (st.profileIdx + 1) % PROFILE_SECTIONS.length;
          setProfileIdx(next);
          setProfileSection(PROFILE_SECTIONS[next].id);
        } else if (action === 'up') {
          const prev = (st.profileIdx - 1 + PROFILE_SECTIONS.length) % PROFILE_SECTIONS.length;
          setProfileIdx(prev);
          setProfileSection(PROFILE_SECTIONS[prev].id);
        } else if (action === 'confirm') {
          const sec = PROFILE_SECTIONS[st.profileIdx]?.id;
          if (sec === 'settings') st.onOpenSettings();
          else if (sec === 'trophies') setView('trophies');
          else if (sec === 'wishlist') setView('wishlist');
        }
        return;
      }

      if (action === 'back') setView('home');
    };
    return () => {
      navHandlerRef.current = null;
    };
  }, [navHandlerRef]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const cap = visibleCaptures[lightboxIdx];
        if (cap) {
          e.preventDefault();
          handleCopy(cap.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, visibleCaptures, handleCopy]);

  const activeCapture = lightboxIdx !== null ? visibleCaptures[lightboxIdx] || null : null;
  const sortLabel =
    allSort === 'playtime'
      ? 'Por Tempo Jogado (Maior primeiro)'
      : allSort === 'recent'
      ? 'Mais Recentes Primeiro'
      : 'Ordem Alfabética (A–Z)';
  const filterLabel =
    allFilter === 'all' ? 'Todos' : allFilter === 'steam' ? 'Steam' : 'Já Jogados';

  return (
    <div className="sw-shell" role="application" aria-label="Interface Nintendo Switch">
      {view === 'home' && (
        <>
          <header className="sw-topbar">
            <button
              type="button"
              className={`sw-avatar-btn ${homeZone === 'top' ? 'focused' : ''}`}
              onClick={() => {
                setProfileSection('profile');
                setProfileIdx(0);
                setView('profile');
              }}
              title={`Página de ${userName}`}
              aria-label={`Abrir perfil de ${userName}`}
            >
              <img src={avatarSrc} alt={userName} />
              {unreadNotifCount > 0 && <span className="sw-avatar-badge">{unreadNotifCount}</span>}
            </button>

            <div className="sw-status-right">
              <span className="sw-clock">{clockText}</span>
              <svg className="sw-status-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                <path d="M1.42 9a16 16 0 0 1 21.16 0" />
                <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                <line x1="12" y1="20" x2="12.01" y2="20" />
              </svg>
              {batteryPct !== null ? (
                <div
                  className={`sw-battery ${primaryCtrl?.isCharging ? 'is-charging' : ''}`}
                  title={
                    primaryCtrl?.isCharging
                      ? `Controle carregando (${batteryPct}%)`
                      : `Bateria do controle: ${batteryPct}%`
                  }
                >
                  <span>
                    {primaryCtrl?.isCharging ? '⚡ ' : ''}
                    {batteryPct}%
                  </span>
                  <div className="sw-battery-icon">
                    <div className="sw-battery-fill" style={{ width: `${Math.max(8, batteryPct)}%` }} />
                  </div>
                </div>
              ) : fallbackControllers.length > 0 ? (
                <span className="sw-ctrl-pill">{fallbackControllers.length}P</span>
              ) : null}
            </div>
          </header>

          <main className="sw-home-center">
            <div className="sw-ribbon-wrap">
              <div className="sw-ribbon-label-bar">
                {homeZone === 'games' && (
                  <span className="sw-floating-title">
                    {isAllSoftwareBtnSelected ? 'Todos os Softwares' : focusedHomeGame?.title || ''}
                  </span>
                )}
              </div>

              <div className="sw-ribbon" role="list" aria-label="Jogos recentes">
                {ribbonGames.map((game, idx) => {
                  const isFocused = homeZone === 'games' && ribbonIdx === idx;
                  const isRunning = runningIds.has(game.id);
                  return (
                    <button
                      key={game.id}
                      ref={(el) => {
                        ribbonRefs.current[idx] = el;
                      }}
                      type="button"
                      className={`sw-tile ${isFocused ? 'focused' : ''}`}
                      onClick={() => {
                        if (isFocused) onLaunchGame(game);
                        else {
                          setHomeZone('games');
                          setRibbonIdx(idx);
                        }
                      }}
                      onDoubleClick={() => onLaunchGame(game)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onOpenGameOptions(game);
                      }}
                    >
                      <SwitchTileImage game={game} />
                      {isRunning && (
                        <div className="sw-playing-pill">
                          <img src={avatarSrc} alt="" aria-hidden="true" />
                          <span>Jogando</span>
                        </div>
                      )}
                    </button>
                  );
                })}

                <button
                  ref={(el) => {
                    ribbonRefs.current[ribbonGames.length] = el;
                  }}
                  type="button"
                  className={`sw-all-circle-btn ${
                    homeZone === 'games' && isAllSoftwareBtnSelected ? 'focused' : ''
                  }`}
                  onClick={() => {
                    setAllIdx(0);
                    setView('all_software');
                  }}
                  title="Todos os Softwares"
                  aria-label="Todos os Softwares"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                    <rect x="14" y="14" width="7" height="7" rx="1" />
                  </svg>
                </button>
              </div>
            </div>

            <nav className="sw-dock" aria-label="Menu principal Switch">
              {DOCK_ITEMS.map((item, idx) => {
                const isFocused = homeZone === 'dock' && dockIdx === idx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`sw-dock-btn is-${item.id} ${isFocused ? 'focused' : ''}`}
                    onClick={() => {
                      setHomeZone('dock');
                      setDockIdx(idx);
                      activateDockItem(item.id);
                    }}
                    title={item.label}
                    aria-label={item.label}
                  >
                    <span className="sw-dock-circle">
                      <DockIconSvg id={item.id} />
                      {item.id === 'news' && unreadNotifCount > 0 && (
                        <span className="sw-dock-dot" aria-hidden="true" />
                      )}
                    </span>
                    <span className="sw-dock-label">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </main>

          <footer className="sw-bottom-bar">
            <JoyConPairIcon />
            {showPrompts && (
              <div className="sw-prompts">
                {focusedHomeGame && (
                  <span className="sw-prompt">
                    <kbd>+</kbd> Opções
                  </span>
                )}
                {activeRunningGame && (
                  <span className="sw-prompt">
                    <kbd>X</kbd> Fechar Software
                  </span>
                )}
                <span className="sw-prompt">
                  <kbd>A</kbd> {activeRunningGame && focusedHomeGame?.id === activeRunningGame.id ? 'Continuar' : 'Iniciar'}
                </span>
              </div>
            )}
          </footer>
        </>
      )}

      {view === 'all_software' && (
        <>
          <header className="sw-sub-header">
            <div className="sw-sub-title">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
              <h1>Todos os Softwares</h1>
            </div>
            <div className="sw-sub-actions">
              <button type="button" className="sw-lr-btn" onClick={cycleAllFilter}>
                <kbd>L</kbd> Filtro: {filterLabel}
              </button>
              <button type="button" className="sw-lr-btn" onClick={cycleAllSort}>
                <kbd>R</kbd> Ordenar
              </button>
            </div>
          </header>

          <div className="sw-sort-subtitle">{sortLabel}</div>

          <div className="sw-all-scroll">
            <div className="sw-all-grid">
              {allSoftwareGames.map((game, idx) => {
                const isFocused = idx === allIdx;
                const isRunning = runningIds.has(game.id);
                return (
                  <button
                    key={game.id}
                    ref={(el) => {
                      allRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`sw-all-tile ${isFocused ? 'focused' : ''}`}
                    onClick={() => {
                      if (isFocused) onLaunchGame(game);
                      else setAllIdx(idx);
                    }}
                    onDoubleClick={() => onLaunchGame(game)}
                  >
                    <SwitchTileImage game={game} />
                    {isRunning && (
                      <div className="sw-playing-pill">
                        <img src={avatarSrc} alt="" aria-hidden="true" />
                        <span>Jogando</span>
                      </div>
                    )}
                    {isFocused && <span className="sw-all-title-chip">{game.title}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <footer className="sw-bottom-bar">
            <JoyConPairIcon />
            <div className="sw-prompts">
              <button type="button" className="sw-prompt-btn" onClick={() => onOpenGameOptions(allSoftwareGames[allIdx])}>
                <kbd>+</kbd> Opções
              </button>
              <button type="button" className="sw-prompt-btn" onClick={() => setView('home')}>
                <kbd>B</kbd> Voltar
              </button>
              <button type="button" className="sw-prompt-btn" onClick={() => allSoftwareGames[allIdx] && onLaunchGame(allSoftwareGames[allIdx])}>
                <kbd>A</kbd> Iniciar
              </button>
            </div>
          </footer>
        </>
      )}

      {view === 'album' && (
        <>
          <header className="sw-sub-header">
            <div className="sw-sub-title">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="m21 15-5-5L5 21" />
              </svg>
              <h1>Álbum</h1>
            </div>
            <div className="sw-sub-actions">
              <span className="sw-album-count">
                {albumGameFilter === 'all' ? 'Todas as Capturas' : albumGameFilter} ({visibleCaptures.length})
              </span>
              <button type="button" className="sw-lr-btn" onClick={onCaptureScreen}>
                Capturar
              </button>
              <button type="button" className="sw-lr-btn" onClick={onImportCapture}>
                Importar
              </button>
              <button type="button" className="sw-lr-btn" onClick={onOpenCapturesFolder}>
                Abrir pasta
              </button>
            </div>
          </header>

          <div className="sw-album-scroll">
            {visibleCaptures.length === 0 ? (
              <div className="sw-empty">
                <strong>Nenhuma captura salva ainda</strong>
                <span>Pressione F12 durante um jogo ou clique em Capturar acima.</span>
              </div>
            ) : (
              <div className="sw-album-grid">
                {visibleCaptures.map((cap, idx) => (
                  <button
                    key={cap.id}
                    ref={(el) => {
                      albumRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`sw-album-tile ${idx === albumIdx ? 'focused' : ''}`}
                    onClick={() => {
                      setAlbumIdx(idx);
                      setLightboxIdx(idx);
                    }}
                  >
                    <img src={captureUrl(cap.fileName)} alt={cap.gameTitle} loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <footer className="sw-bottom-bar">
            <JoyConPairIcon />
            <div className="sw-prompts">
              <button type="button" className="sw-prompt-btn" onClick={cycleAlbumFilter}>
                <kbd>Y</kbd> Filtrar
              </button>
              {visibleCaptures[albumIdx] && (
                <button type="button" className="sw-prompt-btn" onClick={() => onDeleteCapture(visibleCaptures[albumIdx].id)}>
                  <kbd>X</kbd> Excluir
                </button>
              )}
              <button type="button" className="sw-prompt-btn" onClick={() => setView('home')}>
                <kbd>B</kbd> Voltar
              </button>
              {visibleCaptures[albumIdx] && (
                <button type="button" className="sw-prompt-btn" onClick={() => setLightboxIdx(albumIdx)}>
                  <kbd>A</kbd> OK
                </button>
              )}
            </div>
          </footer>

          {activeCapture && lightboxIdx !== null && (
            <div className="capture-lightbox" onClick={() => setLightboxIdx(null)} role="dialog" aria-modal="true">
              <div className="capture-lightbox-inner" onClick={(e) => e.stopPropagation()}>
                <div className="capture-lightbox-top">
                  <div>
                    <strong>{activeCapture.gameTitle}</strong>
                    <span>{formatCaptureDate(activeCapture.createdAt)}</span>
                  </div>
                  <div className="capture-lightbox-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleCopy(activeCapture.id)}>
                      {copiedId === activeCapture.id ? '✓ Copiada!' : 'Copiar imagem'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        onDeleteCapture(activeCapture.id);
                        if (visibleCaptures.length <= 1) setLightboxIdx(null);
                      }}
                    >
                      Excluir
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLightboxIdx(null)}>
                      Fechar
                    </button>
                  </div>
                </div>
                <div className="capture-lightbox-stage">
                  {visibleCaptures.length > 1 && (
                    <button type="button" className="capture-nav-btn prev" onClick={() => setLightboxIdx((lightboxIdx - 1 + visibleCaptures.length) % visibleCaptures.length)}>
                      ‹
                    </button>
                  )}
                  <img src={captureUrl(activeCapture.fileName)} alt={activeCapture.gameTitle} />
                  {visibleCaptures.length > 1 && (
                    <button type="button" className="capture-nav-btn next" onClick={() => setLightboxIdx((lightboxIdx + 1) % visibleCaptures.length)}>
                      ›
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {view === 'profile' && (
        <>
          <header className="sw-sub-header">
            <div className="sw-sub-title">
              <img className="sw-header-avatar" src={avatarSrc} alt={userName} />
              <h1>Página de {userName}</h1>
            </div>
          </header>

          <div className="sw-profile-layout">
            <nav className="sw-profile-nav" aria-label="Menu do Perfil">
              {PROFILE_SECTIONS.map((sec, idx) => (
                <button
                  key={sec.id}
                  type="button"
                  className={`sw-side-item ${profileSection === sec.id ? 'active' : ''}`}
                  onClick={() => {
                    setProfileIdx(idx);
                    setProfileSection(sec.id);
                    if (sec.id === 'settings') onOpenSettings();
                    else if (sec.id === 'trophies') setView('trophies');
                    else if (sec.id === 'wishlist') setView('wishlist');
                  }}
                >
                  {sec.label}
                </button>
              ))}
            </nav>

            <section className="sw-profile-content">
              <div className="sw-profile-hero">
                <div className="sw-profile-avatar-lg">
                  <img src={avatarSrc} alt={userName} />
                </div>
                <div className="sw-profile-meta">
                  <h2>{userName}</h2>
                  <div className="sw-online-row">
                    <span className="sw-online-dot" />
                    <strong>Online</strong>
                  </div>
                  <p>
                    {activeRunningGame
                      ? activeRunningGame.title
                      : steamSettings?.steamId
                      ? `Steam ID: ${steamSettings.steamId}`
                      : `${games.length} jogo(s) na biblioteca`}
                  </p>
                </div>
              </div>

              <div className="sw-activity-block">
                <h3>Atividade de Jogo</h3>
                {playActivityGames.length === 0 ? (
                  <p className="sw-empty-inline">Nenhuma atividade registrada ainda.</p>
                ) : (
                  <div className="sw-activity-list">
                    {playActivityGames.map((g) => {
                      const isRun = runningIds.has(g.id);
                      const liveSec =
                        isRun && startedAtMap[g.id]
                          ? Math.max(0, Math.floor((nowMs - startedAtMap[g.id]) / 1000))
                          : 0;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          className="sw-activity-row"
                          onClick={() => onLaunchGame(g)}
                        >
                          <div className="sw-activity-icon">
                            <SwitchTileImage game={g} />
                          </div>
                          <div className="sw-activity-info">
                            <strong>{g.title}</strong>
                            <span>{formatSwitchPlayActivity(g.playTimeSeconds + liveSec)}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>

          <footer className="sw-bottom-bar">
            <JoyConPairIcon />
            <div className="sw-prompts">
              <button type="button" className="sw-prompt-btn" onClick={() => setView('home')}>
                <kbd>B</kbd> Voltar
              </button>
            </div>
          </footer>
        </>
      )}

      {view === 'trophies' && (
        <>
          <header className="sw-sub-header">
            <div className="sw-sub-title">
              <h1>Troféus</h1>
            </div>
            <div className="sw-sub-actions">
              <button type="button" className="sw-lr-btn" onClick={() => setView('home')}>
                <kbd>B</kbd> Voltar
              </button>
            </div>
          </header>
          <div className="sw-subview-scroll">
            <TrophiesView
              games={trophyGames}
              runningIds={runningIds}
              selectedIndex={trophySelectedIdx}
              fetchingMetaId={fetchingMetaId}
              fetchingAll={fetchingAll}
              onSelectIndex={setTrophySelectedIdx}
              onLaunchOrStop={onLaunchGame}
              onFetchGameMetadata={onAutoFetchMetadata}
              onFetchAllMetadata={onFetchAllMetadata}
            />
          </div>
        </>
      )}

      {view === 'wishlist' && (
        <>
          <header className="sw-sub-header">
            <div className="sw-sub-title">
              <h1>Lista de Desejos</h1>
            </div>
            <div className="sw-sub-actions">
              <button type="button" className="sw-lr-btn" onClick={() => setView('home')}>
                <kbd>B</kbd> Voltar
              </button>
            </div>
          </header>
          <div className="sw-subview-scroll">
            <WishlistLibraryGrid
              theme="switch"
              items={wishlist}
              selectedIndex={0}
              checkingPromos={checkingWishlistPromos}
              onSelectIndex={() => {}}
              onOpenInStore={onOpenWishlistItemInStore}
              onOpenOfferUrl={() => {}}
              onRemove={onRemoveFromWishlist}
              onCheckPromos={onCheckWishlistPromos}
              onExploreStore={onOpenStore}
            />
          </div>
        </>
      )}
    </div>
  );
};
