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
import { BackgroundTrailer } from './BackgroundTrailer';
import { CapturesView } from './CapturesView';
import { sortGamesForTrophies, TrophiesView } from './TrophiesView';
import { WishlistLibraryGrid } from './WishlistLibraryGrid';

type XboxView = 'home' | 'library' | 'trophies' | 'captures' | 'wishlist';
type XboxHomeZone = 'top' | 'recent' | 'featured';
type XboxLibFilter = 'all' | 'steam' | 'played';
type XboxLibSort = 'recent' | 'playtime' | 'alpha';

export interface XboxLayoutProps {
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
  navHandlerRef: React.MutableRefObject<((action: string) => void) | null>;
  onLaunchGame: (game: Game) => void;
  onOpenStore: () => void;
  onOpenSettings: () => void;
  onOpenControllerSettings: () => void;
  onOpenNotifications: () => void;
  onOpenGameOptions: (game?: Game | null) => void;
  onAutoFetchMetadata: (game: Game) => void;
  onFetchAllMetadata: () => void;
  onToggleFullscreen: () => void;
  onCaptureScreen: () => void;
  onImportCapture: () => void;
  onOpenCapturesFolder: () => void;
  onCopyCapture: (id: string) => Promise<void>;
  onDeleteCapture: (id: string) => Promise<void>;
  onOpenWishlistItemInStore: (item: WishlistItem) => void;
  onRemoveFromWishlist: (id: string) => Promise<void>;
  onCheckWishlistPromos: () => void;
  trailerEnabled?: boolean;
  trailerPaused?: boolean;
}

const TOP_ACTIONS: Array<{ id: string; label: string }> = [
  { id: 'library', label: 'Meus jogos e apps' },
  { id: 'store', label: 'Loja' },
  { id: 'captures', label: 'Capturas' },
  { id: 'search', label: 'Buscar' },
  { id: 'settings', label: 'Configurações' },
];

const FEATURED_CARDS: Array<{ id: string; title: string; badge?: string }> = [
  { id: 'browse', title: 'Explorar seus jogos' },
  { id: 'customize', title: 'Personalizar sua Home' },
  { id: 'store', title: 'Loja & Promoções', badge: 'LOJA' },
  { id: 'pro', title: 'Controle & Conquistas' },
];

function getXboxTileImg(game: Game): string {
  if (game.coverDataUrl) return game.coverDataUrl;
  if (
    game.coverUrl &&
    !game.coverUrl.includes('cdn.cloudflare.steamstatic.com') &&
    !game.coverUrl.includes('library_600x900') &&
    !game.coverUrl.includes('library_capsule')
  ) {
    return game.coverUrl;
  }
  if (game.steamAppId && game.steamAppId > 0) {
    return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.steamAppId}/header.jpg`;
  }
  return game.coverUrl || game.heroDataUrl || game.heroUrl || '';
}

function getXboxHeroImg(game?: Game | null): string {
  if (!game) return '';
  if (game.heroDataUrl) return game.heroDataUrl;
  if (game.heroUrl && !game.heroUrl.includes('cdn.cloudflare.steamstatic.com')) {
    return game.heroUrl;
  }
  return getXboxTileImg(game);
}

function getXboxFallbacks(game: Game, currentSrc: string): string[] {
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

function formatXboxPlayTime(seconds: number): string {
  if (!seconds || seconds < 60) return 'Novo';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

const XboxTileImg: React.FC<{ game: Game }> = ({ game }) => {
  const primary = getXboxTileImg(game);
  const [src, setSrc] = useState(primary);
  const [tried, setTried] = useState<string[]>([]);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setSrc(primary);
    setTried([]);
    setBroken(false);
  }, [primary]);

  if (!src || broken) {
    return (
      <div className="xb-tile-fallback">
        <span>{game.title.slice(0, 2).toUpperCase()}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={game.title}
      onError={() => {
        const nextList = getXboxFallbacks(game, src).filter((u) => !tried.includes(u));
        if (nextList.length > 0) {
          setTried((prev) => [...prev, src]);
          setSrc(nextList[0]);
        } else {
          setBroken(true);
        }
      }}
    />
  );
};

const XboxTopIcon: React.FC<{ id: string }> = ({ id }) => {
  switch (id) {
    case 'library':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <rect x="4" y="4" width="4" height="16" rx="1" />
          <rect x="10" y="4" width="4" height="16" rx="1" />
          <path d="M16.1 5.2l3.4-.9a1 1 0 0 1 1.2.7l2 14.2a1 1 0 0 1-.8 1.1l-3.4.5a1 1 0 0 1-1.1-.8l-2-13.7a1 1 0 0 1 .7-1.1z" />
        </svg>
      );
    case 'store':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
          <path d="M3 6h18" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      );
    case 'captures':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
      );
    case 'search':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
  }
};

export const XboxLayout: React.FC<XboxLayoutProps> = ({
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
  navHandlerRef,
  onLaunchGame,
  onOpenStore,
  onOpenSettings,
  onOpenControllerSettings,
  onOpenNotifications,
  onOpenGameOptions,
  onAutoFetchMetadata,
  onFetchAllMetadata,
  onToggleFullscreen,
  onCaptureScreen,
  onImportCapture,
  onOpenCapturesFolder,
  onCopyCapture,
  onDeleteCapture,
  onOpenWishlistItemInStore,
  onRemoveFromWishlist,
  onCheckWishlistPromos,
  trailerEnabled,
  trailerPaused,
}) => {
  const [view, setView] = useState<XboxView>('home');
  const [homeZone, setHomeZone] = useState<XboxHomeZone>('recent');
  const [topIdx, setTopIdx] = useState(0);
  const [recentIdx, setRecentIdx] = useState(0);
  const [featuredIdx, setFeaturedIdx] = useState(0);

  const [libSearch, setLibSearch] = useState('');
  const [libFilter, setLibFilter] = useState<XboxLibFilter>('all');
  const [libSort, setLibSort] = useState<XboxLibSort>('recent');
  const [libIdx, setLibIdx] = useState(0);
  const [trophySelectedIdx, setTrophySelectedIdx] = useState(0);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const recentRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const libRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const avatarSrc = steamSettings?.avatarUrl || ondaPixelLogo;
  const gamertag = steamSettings?.personaName || 'Onda Pixel';
  const showPrompts = isFullscreen || inputMode !== 'keyboard';

  const gamerscore = useMemo(() => {
    const unlocked = games.reduce((sum, g) => sum + (g.achievementsUnlocked || 0), 0);
    return unlocked * 50;
  }, [games]);

  const recentGames = useMemo(() => {
    return [...games]
      .sort((a, b) => {
        const aRun = runningIds.has(a.id) ? 1 : 0;
        const bRun = runningIds.has(b.id) ? 1 : 0;
        if (aRun !== bRun) return bRun - aRun;
        const ta = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
        const tb = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
        if (ta !== tb) return tb - ta;
        return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
      })
      .slice(0, 12);
  }, [games, runningIds]);

  const libraryGames = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    let list = [...games];
    if (libFilter === 'steam') {
      list = list.filter((g) => g.source === 'steam' || Boolean(g.steamAppId));
    } else if (libFilter === 'played') {
      list = list.filter((g) => g.playTimeSeconds > 0 || Boolean(g.lastPlayedAt));
    }
    if (q) {
      list = list.filter((g) => g.title.toLowerCase().includes(q));
    }
    list.sort((a, b) => {
      if (libSort === 'playtime') return (b.playTimeSeconds || 0) - (a.playTimeSeconds || 0);
      if (libSort === 'alpha') return a.title.localeCompare(b.title, 'pt-BR');
      const ta = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
      const tb = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
      return tb - ta;
    });
    return list;
  }, [games, libFilter, libSearch, libSort]);

  const collageGames = useMemo(() => recentGames.slice(0, 4), [recentGames]);
  const topWishlistItem = wishlist[0] || null;
  const trophyGames = useMemo(() => sortGamesForTrophies(games), [games]);

  const focusedHomeGame = recentGames[recentIdx] || recentGames[0] || null;
  const heroBgSrc =
    view === 'home' && homeZone === 'recent' && focusedHomeGame
      ? getXboxHeroImg(focusedHomeGame)
      : '';

  const primaryCtrl = controllers[0] || null;
  const batteryPct = primaryCtrl && primaryCtrl.batteryPercent >= 0 ? primaryCtrl.batteryPercent : null;

  useEffect(() => {
    if (recentIdx >= recentGames.length) {
      setRecentIdx(Math.max(0, recentGames.length - 1));
    }
  }, [recentIdx, recentGames.length]);

  useEffect(() => {
    if (libIdx >= libraryGames.length) {
      setLibIdx(Math.max(0, libraryGames.length - 1));
    }
  }, [libIdx, libraryGames.length]);

  useEffect(() => {
    if (view !== 'home' || homeZone !== 'recent') return;
    const el = recentRefs.current[recentIdx];
    if (el) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [view, homeZone, recentIdx]);

  useEffect(() => {
    if (view !== 'library') return;
    const el = libRefs.current[libIdx];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [view, libIdx]);

  const activateTopAction = useCallback(
    (id: string) => {
      switch (id) {
        case 'library':
          setLibIdx(0);
          setView('library');
          break;
        case 'store':
          onOpenStore();
          break;
        case 'captures':
          setView('captures');
          break;
        case 'search':
          setLibIdx(0);
          setView('library');
          window.setTimeout(() => searchInputRef.current?.focus(), 60);
          break;
        case 'settings':
          onOpenSettings();
          break;
      }
    },
    [onOpenStore, onOpenSettings]
  );

  const activateFeatured = useCallback(
    (id: string) => {
      switch (id) {
        case 'browse':
          setLibIdx(0);
          setView('library');
          break;
        case 'customize':
          onOpenSettings();
          break;
        case 'store':
          if (topWishlistItem) onOpenWishlistItemInStore(topWishlistItem);
          else onOpenStore();
          break;
        case 'pro':
          onOpenControllerSettings();
          break;
      }
    },
    [onOpenSettings, onOpenStore, onOpenControllerSettings, onOpenWishlistItemInStore, topWishlistItem]
  );

  const stateRef = useRef({
    view,
    homeZone,
    topIdx,
    recentIdx,
    featuredIdx,
    recentGames,
    libraryGames,
    libIdx,
    activateTopAction,
    activateFeatured,
    onLaunchGame,
    onOpenGameOptions,
    onToggleFullscreen,
  });
  stateRef.current = {
    view,
    homeZone,
    topIdx,
    recentIdx,
    featuredIdx,
    recentGames,
    libraryGames,
    libIdx,
    activateTopAction,
    activateFeatured,
    onLaunchGame,
    onOpenGameOptions,
    onToggleFullscreen,
  };

  useEffect(() => {
    navHandlerRef.current = (action: string) => {
      const st = stateRef.current;

      if (st.view === 'home') {
        if (action === 'options') {
          const target = st.homeZone === 'recent' ? st.recentGames[st.recentIdx] : st.recentGames[0];
          if (target) st.onOpenGameOptions(target);
          return;
        }
        if (st.homeZone === 'top') {
          if (action === 'right') setTopIdx((i) => (i + 1) % TOP_ACTIONS.length);
          else if (action === 'left') setTopIdx((i) => (i - 1 + TOP_ACTIONS.length) % TOP_ACTIONS.length);
          else if (action === 'down') setHomeZone(st.recentGames.length > 0 ? 'recent' : 'featured');
          else if (action === 'confirm') st.activateTopAction(TOP_ACTIONS[st.topIdx].id);
          return;
        }
        if (st.homeZone === 'recent') {
          const n = st.recentGames.length;
          if (action === 'up') setHomeZone('top');
          else if (action === 'down') setHomeZone('featured');
          else if (action === 'right' && n > 0) setRecentIdx((i) => Math.min(n - 1, i + 1));
          else if (action === 'left' && n > 0) setRecentIdx((i) => Math.max(0, i - 1));
          else if (action === 'confirm' && st.recentGames[st.recentIdx]) {
            st.onLaunchGame(st.recentGames[st.recentIdx]);
          }
          return;
        }
        // featured
        if (action === 'up') setHomeZone(st.recentGames.length > 0 ? 'recent' : 'top');
        else if (action === 'right') setFeaturedIdx((i) => Math.min(FEATURED_CARDS.length - 1, i + 1));
        else if (action === 'left') setFeaturedIdx((i) => Math.max(0, i - 1));
        else if (action === 'confirm') st.activateFeatured(FEATURED_CARDS[st.featuredIdx].id);
        return;
      }

      if (st.view === 'library') {
        const cols = 6;
        const n = st.libraryGames.length;
        if (action === 'back') setView('home');
        else if (action === 'options' && st.libraryGames[st.libIdx]) {
          st.onOpenGameOptions(st.libraryGames[st.libIdx]);
        } else if (n > 0) {
          if (action === 'right') setLibIdx((i) => Math.min(n - 1, i + 1));
          else if (action === 'left') setLibIdx((i) => Math.max(0, i - 1));
          else if (action === 'down') setLibIdx((i) => Math.min(n - 1, i + cols));
          else if (action === 'up') setLibIdx((i) => Math.max(0, i - cols));
          else if (action === 'confirm' && st.libraryGames[st.libIdx]) {
            st.onLaunchGame(st.libraryGames[st.libIdx]);
          }
        }
        return;
      }

      if (action === 'back') setView('home');
    };
    return () => {
      navHandlerRef.current = null;
    };
  }, [navHandlerRef]);

  return (
    <div className="xb-shell" role="application" aria-label="Interface Xbox Series">
      {/* Xbox Dynamic Green Flowing Ribbons Background (arqu/xbox/home.png) */}
      <div className="xb-bg" aria-hidden="true">
        <svg className="xb-bg-wave" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="xbGlowA" cx="35%" cy="48%" r="60%">
              <stop offset="0%" stopColor="#6ee835" stopOpacity="0.62" />
              <stop offset="45%" stopColor="#1b6f17" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#071907" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="xbRib1" x1="0%" y1="0%" x2="100%" y2="70%">
              <stop offset="0%" stopColor="#0d3d0c" stopOpacity="0" />
              <stop offset="35%" stopColor="#94f85a" stopOpacity="0.72" />
              <stop offset="68%" stopColor="#35a924" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#0b2d0a" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="xbRib2" x1="0%" y1="15%" x2="100%" y2="90%">
              <stop offset="0%" stopColor="#185c13" stopOpacity="0" />
              <stop offset="42%" stopColor="#d7ffb3" stopOpacity="0.75" />
              <stop offset="76%" stopColor="#2c8f1d" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#081d08" stopOpacity="0" />
            </linearGradient>
            <filter id="xbBlur" x="-10%" y="-10%" width="120%" height="120%">
              <feGaussianBlur stdDeviation="22" />
            </filter>
          </defs>
          <rect width="1920" height="1080" fill="#091d09" />
          <ellipse cx="680" cy="480" rx="1080" ry="620" fill="url(#xbGlowA)" />
          <path
            d="M-80,-40 C260,340 420,560 980,620 C1420,668 1720,760 2020,980"
            stroke="url(#xbRib1)"
            strokeWidth="120"
            fill="none"
            filter="url(#xbBlur)"
          />
          <path
            d="M110,-100 C430,300 540,480 1080,540 C1520,590 1760,700 2060,920"
            stroke="url(#xbRib2)"
            strokeWidth="36"
            fill="none"
            opacity="0.85"
          />
          <path
            d="M280,-120 C560,240 690,410 1200,460 C1560,496 1780,580 2080,760"
            stroke="url(#xbRib1)"
            strokeWidth="18"
            fill="none"
            opacity="0.9"
          />
          <path
            d="M-120,260 C240,560 560,640 1080,720 C1460,780 1720,900 2040,1120"
            stroke="url(#xbRib2)"
            strokeWidth="12"
            fill="none"
            opacity="0.55"
          />
        </svg>

        {heroBgSrc && (
          <img
            key={heroBgSrc}
            src={heroBgSrc}
            alt=""
            className="xb-bg-hero"
          />
        )}
        <BackgroundTrailer
          game={heroBgSrc ? focusedHomeGame : null}
          enabled={trailerEnabled}
          paused={trailerPaused}
        />
        <div className={`xb-bg-scrim ${heroBgSrc ? 'has-hero' : ''}`} />
      </div>

      {/* Top Bar (matches arqu/xbox/home.png) */}
      <header className="xb-topbar">
        <button
          type="button"
          className="xb-profile-btn"
          onClick={() => {
            setTrophySelectedIdx(0);
            setView('trophies');
          }}
          title="Ver Conquistas"
        >
          <img src={avatarSrc} alt={gamertag} className="xb-avatar" />
          <div className="xb-profile-info">
            <div className="xb-gamertag-row">
              <strong>{gamertag}</strong>
              <span className="xb-ultimate-pill">ULTIMATE</span>
            </div>
            <div className="xb-gamerscore">
              <span className="xb-g-icon" aria-hidden="true">G</span>
              <span>{gamerscore.toLocaleString('pt-BR')}</span>
            </div>
          </div>
        </button>

        {view === 'home' ? (
          <nav className="xb-center-nav" aria-label="Atalhos Xbox">
            {TOP_ACTIONS.map((act, idx) => {
              const isFocused = homeZone === 'top' && topIdx === idx;
              return (
                <button
                  key={act.id}
                  type="button"
                  className={`xb-circle-btn ${isFocused ? 'focused' : ''}`}
                  onClick={() => {
                    setHomeZone('top');
                    setTopIdx(idx);
                    activateTopAction(act.id);
                  }}
                  title={act.label}
                  aria-label={act.label}
                >
                  <span className="xb-circle-ring">
                    <XboxTopIcon id={act.id} />
                    {act.id === 'settings' && unreadNotifCount > 0 && (
                      <span className="xb-notif-dot" aria-hidden="true" />
                    )}
                  </span>
                  <span className="xb-circle-label">{act.label}</span>
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="xb-subview-title-bar">
            <button
              type="button"
              className="xb-back-pill"
              onClick={() => setView('home')}
            >
              ← Início
            </button>
            <h1>
              {view === 'library'
                ? 'Meus jogos e apps'
                : view === 'trophies'
                ? 'Conquistas'
                : view === 'captures'
                ? 'Capturas'
                : 'Lista de Desejos'}
            </h1>
          </div>
        )}

        <div className="xb-status-right">
          <button
            type="button"
            className={`xb-mini-icon-btn ${unreadNotifCount > 0 ? 'has-notif' : ''}`}
            onClick={onOpenNotifications}
            title="Notificações"
            aria-label="Notificações"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadNotifCount > 0 && <span className="xb-notif-dot" aria-hidden="true" />}
          </button>

          {batteryPct !== null ? (
            <div className="xb-battery" title={`Bateria do controle: ${batteryPct}%`}>
              <div className="xb-battery-shell">
                <div className="xb-battery-fill" style={{ width: `${Math.max(10, batteryPct)}%` }} />
              </div>
            </div>
          ) : fallbackControllers.length > 0 ? (
            <span className="xb-ctrl-chip">{fallbackControllers.length}P</span>
          ) : null}

          <span className="xb-clock">{clockText}</span>
        </div>
      </header>

      {/* Main Content */}
      {view === 'home' && (
        <main className="xb-home-main">
          <div className="xb-home-spacer">
            {homeZone === 'recent' && focusedHomeGame && (
              <div className="xb-hero-caption">
                <h2>{focusedHomeGame.title}</h2>
                <span>
                  {runningIds.has(focusedHomeGame.id)
                    ? 'Em execução agora'
                    : formatXboxPlayTime(focusedHomeGame.playTimeSeconds)}
                </span>
              </div>
            )}
          </div>

          {/* Recent Games Square Row (exact match to arqu/xbox/home.png) */}
          <section className="xb-recent-section" aria-label="Jogos recentes">
            {recentGames.length === 0 ? (
              <div className="xb-empty-strip">
                <span>Nenhum jogo na biblioteca ainda.</span>
                <button type="button" className="xb-back-pill" onClick={onOpenSettings}>
                  Adicionar jogos
                </button>
              </div>
            ) : (
              <div className="xb-recent-strip">
                {recentGames.map((game, idx) => {
                  const isFocused = homeZone === 'recent' && recentIdx === idx;
                  const isRunning = runningIds.has(game.id);
                  const liveSec =
                    isRunning && startedAtMap[game.id]
                      ? Math.max(0, Math.floor((nowMs - startedAtMap[game.id]) / 1000))
                      : 0;
                  return (
                    <button
                      key={game.id}
                      ref={(el) => {
                        recentRefs.current[idx] = el;
                      }}
                      type="button"
                      className={`xb-recent-tile ${isFocused ? 'focused' : ''}`}
                      onClick={() => {
                        if (isFocused) onLaunchGame(game);
                        else {
                          setHomeZone('recent');
                          setRecentIdx(idx);
                        }
                      }}
                      onDoubleClick={() => onLaunchGame(game)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onOpenGameOptions(game);
                      }}
                      title={`${game.title} · ${formatXboxPlayTime(game.playTimeSeconds + liveSec)}`}
                    >
                      <XboxTileImg game={game} />
                      {isRunning && <span className="xb-running-pill">JOGANDO</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Bottom 4 Featured Wide Cards (exact match to arqu/xbox/home.png) */}
          <section className="xb-featured-grid" aria-label="Destaques Xbox">
            {/* Card 1: Browse your games (4-cover collage) */}
            <button
              type="button"
              className={`xb-featured-card is-browse ${
                homeZone === 'featured' && featuredIdx === 0 ? 'focused' : ''
              }`}
              onClick={() => {
                setHomeZone('featured');
                setFeaturedIdx(0);
                activateFeatured('browse');
              }}
            >
              <div className="xb-collage">
                {[0, 1, 2, 3].map((slot) => {
                  const g = collageGames[slot];
                  return (
                    <div key={slot} className="xb-collage-cell">
                      {g ? <XboxTileImg game={g} /> : <div className="xb-collage-empty" />}
                    </div>
                  );
                })}
              </div>
              <div className="xb-card-scrim" />
              <div className="xb-card-bottom">
                <strong>Explorar seus jogos</strong>
                <small>{games.length} jogo(s)</small>
              </div>
            </button>

            {/* Card 2: Customize your Home */}
            <button
              type="button"
              className={`xb-featured-card is-customize ${
                homeZone === 'featured' && featuredIdx === 1 ? 'focused' : ''
              }`}
              onClick={() => {
                setHomeZone('featured');
                setFeaturedIdx(1);
                activateFeatured('customize');
              }}
            >
              <div className="xb-customize-art" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="12" rx="2" />
                  <path d="M8 20h8M12 16v4" />
                  <path d="m14.5 6.5 3 3-4.5 4.5H10v-3l4.5-4.5z" />
                </svg>
              </div>
              <div className="xb-card-scrim" />
              <div className="xb-card-bottom">
                <strong>Personalizar sua Home</strong>
              </div>
            </button>

            {/* Card 3: Store / Top Wishlist */}
            <button
              type="button"
              className={`xb-featured-card is-store ${
                homeZone === 'featured' && featuredIdx === 2 ? 'focused' : ''
              }`}
              onClick={() => {
                setHomeZone('featured');
                setFeaturedIdx(2);
                activateFeatured('store');
              }}
            >
              {topWishlistItem && (topWishlistItem.heroUrl || topWishlistItem.coverUrl) ? (
                <img
                  src={topWishlistItem.heroUrl || topWishlistItem.coverUrl}
                  alt={topWishlistItem.title}
                  className="xb-featured-img"
                />
              ) : recentGames[0] ? (
                <img
                  src={getXboxHeroImg(recentGames[0])}
                  alt=""
                  className="xb-featured-img"
                />
              ) : null}
              <span className="xb-white-badge">
                {topWishlistItem ? 'DESEJOS' : 'LOJA'}
              </span>
              <div className="xb-card-scrim" />
              <div className="xb-card-bottom">
                <strong>
                  {topWishlistItem ? topWishlistItem.title : 'Loja & Promoções'}
                </strong>
                <small>
                  {topWishlistItem
                    ? topWishlistItem.priceLabel || 'Ver preço'
                    : 'Steam · Epic · Nuuvem · GOG'}
                </small>
              </div>
            </button>

            {/* Card 4: Controller & Pro */}
            <button
              type="button"
              className={`xb-featured-card is-pro ${
                homeZone === 'featured' && featuredIdx === 3 ? 'focused' : ''
              }`}
              onClick={() => {
                setHomeZone('featured');
                setFeaturedIdx(3);
                activateFeatured('pro');
              }}
            >
              <div className="xb-pro-art" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6.5 8h11a4.5 4.5 0 0 1 4.4 5.5l-.8 3.6a2.5 2.5 0 0 1-4.3 1.1L14.8 16H9.2l-2 2.2a2.5 2.5 0 0 1-4.3-1.1l-.8-3.6A4.5 4.5 0 0 1 6.5 8z" />
                  <circle cx="8" cy="11.5" r="1.2" fill="currentColor" stroke="none" />
                  <path d="M10.8 14h2.4M12 12.8v2.4" />
                  <circle cx="16.2" cy="11.2" r="0.8" fill="currentColor" stroke="none" />
                  <circle cx="17.8" cy="12.6" r="0.8" fill="currentColor" stroke="none" />
                </svg>
              </div>
              <div className="xb-card-scrim" />
              <div className="xb-card-bottom">
                <strong>Controle &amp; LED</strong>
                <small>
                  {primaryCtrl
                    ? `${primaryCtrl.name} · ${primaryCtrl.batteryLabel}`
                    : 'Configurar ViGEmBus e drift'}
                </small>
              </div>
            </button>
          </section>

          {showPrompts && (
            <footer className="xb-home-footer">
              <span className="xb-hint"><kbd>A</kbd> Selecionar</span>
              <span className="xb-hint"><kbd>≡</kbd> Opções</span>
              <button type="button" className="xb-exit-btn" onClick={onToggleFullscreen}>
                Modo Desktop
              </button>
            </footer>
          )}
        </main>
      )}

      {view === 'library' && (
        <main className="xb-subview">
          <div className="xb-lib-toolbar">
            <input
              ref={searchInputRef}
              type="search"
              className="xb-search-input"
              placeholder="Buscar em Meus jogos e apps..."
              value={libSearch}
              onChange={(e) => {
                setLibSearch(e.target.value);
                setLibIdx(0);
              }}
            />
            <div className="xb-filter-pills">
              {(['all', 'steam', 'played'] as XboxLibFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`xb-pill ${libFilter === f ? 'active' : ''}`}
                  onClick={() => {
                    setLibFilter(f);
                    setLibIdx(0);
                  }}
                >
                  {f === 'all' ? 'Todos' : f === 'steam' ? 'Steam' : 'Jogados'}
                </button>
              ))}
            </div>
            <select
              className="xb-sort-select"
              value={libSort}
              onChange={(e) => setLibSort(e.target.value as XboxLibSort)}
              aria-label="Ordenar jogos"
            >
              <option value="recent">Mais recentes</option>
              <option value="playtime">Mais jogados</option>
              <option value="alpha">A–Z</option>
            </select>
          </div>

          <div className="xb-lib-scroll">
            <div className="xb-lib-grid">
              {libraryGames.map((game, idx) => {
                const isFocused = idx === libIdx;
                const isRunning = runningIds.has(game.id);
                return (
                  <button
                    key={game.id}
                    ref={(el) => {
                      libRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`xb-lib-tile ${isFocused ? 'focused' : ''}`}
                    onClick={() => {
                      if (isFocused) onLaunchGame(game);
                      else setLibIdx(idx);
                    }}
                    onDoubleClick={() => onLaunchGame(game)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onOpenGameOptions(game);
                    }}
                  >
                    <XboxTileImg game={game} />
                    <div className="xb-lib-tile-bar">
                      <strong title={game.title}>{game.title}</strong>
                      <span>{isRunning ? 'JOGANDO' : formatXboxPlayTime(game.playTimeSeconds)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </main>
      )}

      {view === 'trophies' && (
        <main className="xb-subview xb-subview-scroll">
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
        </main>
      )}

      {view === 'captures' && (
        <main className="xb-subview xb-subview-scroll">
          <CapturesView
            captures={captures}
            games={games}
            capturing={false}
            onCaptureNow={onCaptureScreen}
            onImportImage={onImportCapture}
            onOpenFolder={onOpenCapturesFolder}
            onCopyCapture={onCopyCapture}
            onDeleteCapture={onDeleteCapture}
          />
        </main>
      )}

      {view === 'wishlist' && (
        <main className="xb-subview xb-subview-scroll">
          <WishlistLibraryGrid
            theme="xbox"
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
        </main>
      )}
    </div>
  );
};
