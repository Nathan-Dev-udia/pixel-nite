import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AddGame,
  AutoFetchMetadata,
  DeleteGame,
  FetchAllMetadata,
  GetBridgeStatus,
  GetControllers,
  GetGames,
  GetRunningGameIDs,
  GetRunningSessions,
  InstallViGEmBus,
  IsFullscreen,
  LaunchGame,
  PickCoverImage,
  PickExecutable,
  RefreshBridgeStatus,
  StopGame,
  ToggleFullscreen,
  UpdateGame,
} from '../wailsjs/go/main/App';
import { EventsOff, EventsOn } from '../wailsjs/runtime/runtime';
import { GameModal } from './components/GameModal';
import { HomeMenu } from './components/HomeMenu';
import { GamepadDirection, useGamepad } from './hooks/useGamepad';
import { BridgeStatus, ControllerTelemetry, Game, GameInput, GameStateEvent } from './types';
import './App.css';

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

export default function App() {
  const [games, setGames] = useState<Game[]>([]);
  const [runningIds, setRunningIds] = useState<Set<string>>(new Set());
  const [startedAtMap, setStartedAtMap] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [bridge, setBridge] = useState<BridgeStatus | null>(null);
  const [telemetry, setTelemetry] = useState<ControllerTelemetry[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const [homeFocusedIndex, setHomeFocusedIndex] = useState(0);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [installingVigem, setInstallingVigem] = useState(false);
  const [fetchingMetaId, setFetchingMetaId] = useState<string>('');
  const [fetchingAll, setFetchingAll] = useState(false);
  const [toast, setToast] = useState<string>('');

  const lastHomeToggleRef = useRef(0);
  const navHandlerRef = useRef<(action: string) => void>(() => {});
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const sidecarAvailable = Boolean(bridge?.sidecarAvailable);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 3500);
  }, []);

  const toggleHomeMenu = useCallback(() => {
    const now = Date.now();
    if (now - lastHomeToggleRef.current < 350) return;
    lastHomeToggleRef.current = now;
    setHomeMenuOpen((prev) => {
      if (!prev) setHomeFocusedIndex(0);
      return !prev;
    });
  }, []);

  const loadInitialData = useCallback(async () => {
    const [list, running, sessions, bridgeStatus, ctrls, fs] = await Promise.all([
      GetGames(),
      GetRunningGameIDs(),
      GetRunningSessions(),
      GetBridgeStatus(),
      GetControllers(),
      IsFullscreen(),
    ]);
    setGames((list as Game[]) || []);
    setRunningIds(new Set(running || []));
    setStartedAtMap((sessions as Record<string, number>) || {});
    setBridge(bridgeStatus as BridgeStatus);
    setTelemetry((ctrls as ControllerTelemetry[]) || []);
    setIsFullscreen(Boolean(fs));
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

    EventsOn('controller:nav', (action: string) => {
      if (!document.hasFocus()) return;
      navHandlerRef.current(action);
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
    if (runningIds.size === 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [runningIds.size]);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return games;
    return games.filter((g) => g.title.toLowerCase().includes(q));
  }, [games, search]);

  useEffect(() => {
    if (selectedIndex >= filteredGames.length) {
      setSelectedIndex(Math.max(0, filteredGames.length - 1));
    }
  }, [filteredGames.length, selectedIndex]);

  useEffect(() => {
    const el = cardRefs.current[selectedIndex];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [selectedIndex]);

  const selectedGame = filteredGames[selectedIndex] || null;
  const activeGame = useMemo(
    () => games.find((g) => runningIds.has(g.id)) || null,
    [games, runningIds]
  );

  const handleToggleFullscreen = useCallback(async () => {
    try {
      const fs = await ToggleFullscreen();
      setIsFullscreen(Boolean(fs));
      showToast(fs ? 'Modo tela cheia ativado' : 'Modo janela ativado');
    } catch (err) {
      showToast(String(err));
    }
  }, [showToast]);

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

  const needsVigemInstall = Boolean(bridge && !bridge.vigemInstalled);
  const homeActionIds = useMemo(() => {
    const ids = ['fullscreen'];
    if (activeGame) ids.push('stop-game');
    ids.push('fetch-all');
    if (needsVigemInstall) ids.push('install-vigem');
    ids.push('refresh-bridge', 'close');
    return ids;
  }, [activeGame, needsVigemInstall]);

  const homeActionCount = homeActionIds.length;

  const triggerHomeAction = useCallback(
    (idx: number) => {
      const chosen = homeActionIds[idx];
      if (chosen === 'fullscreen') handleToggleFullscreen();
      else if (chosen === 'stop-game' && activeGame) handleLaunchOrStop(activeGame);
      else if (chosen === 'fetch-all') handleFetchAllMetadata();
      else if (chosen === 'install-vigem') handleInstallVigem();
      else if (chosen === 'refresh-bridge') handleRefreshBridge();
      else if (chosen === 'close') setHomeMenuOpen(false);
    },
    [
      activeGame,
      homeActionIds,
      handleFetchAllMetadata,
      handleInstallVigem,
      handleLaunchOrStop,
      handleRefreshBridge,
      handleToggleFullscreen,
    ]
  );

  const navigateGrid = useCallback(
    (dir: GamepadDirection) => {
      if (homeMenuOpen) {
        if (dir === 'down') setHomeFocusedIndex((curr) => (curr + 1) % homeActionCount);
        if (dir === 'up')
          setHomeFocusedIndex((curr) => (curr - 1 + homeActionCount) % homeActionCount);
        return;
      }
      if (modalOpen || filteredGames.length === 0) return;
      const cols = Math.max(1, Math.floor((window.innerWidth - 64) / 186));
      setSelectedIndex((curr) => {
        if (dir === 'right') return Math.min(filteredGames.length - 1, curr + 1);
        if (dir === 'left') return Math.max(0, curr - 1);
        if (dir === 'down') return Math.min(filteredGames.length - 1, curr + cols);
        if (dir === 'up') return Math.max(0, curr - cols);
        return curr;
      });
    },
    [filteredGames.length, homeActionCount, homeMenuOpen, modalOpen]
  );

  const handleNavAction = useCallback(
    (action: string) => {
      if (action === 'home') {
        toggleHomeMenu();
        return;
      }
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
        navigateGrid(action);
        return;
      }
      if (action === 'confirm') {
        if (homeMenuOpen) {
          triggerHomeAction(homeFocusedIndex);
          return;
        }
        if (!modalOpen && selectedGame) {
          handleLaunchOrStop(selectedGame);
        }
        return;
      }
      if (action === 'back') {
        if (homeMenuOpen) {
          setHomeMenuOpen(false);
          return;
        }
        if (modalOpen) setModalOpen(false);
        return;
      }
      if (action === 'edit') {
        if (!homeMenuOpen && !modalOpen && selectedGame) {
          setEditingGame(selectedGame);
          setModalOpen(true);
        }
        return;
      }
      if (action === 'metadata') {
        if (!homeMenuOpen && !modalOpen && selectedGame) {
          handleAutoFetchMetadata(selectedGame);
        }
      }
    },
    [
      homeFocusedIndex,
      homeMenuOpen,
      modalOpen,
      selectedGame,
      handleAutoFetchMetadata,
      handleLaunchOrStop,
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
      if (!sidecarAvailable) navigateGrid(dir);
    },
    onConfirm: () => {
      if (sidecarAvailable) return;
      handleNavAction('confirm');
    },
    onBack: () => {
      if (sidecarAvailable) return;
      handleNavAction('back');
    },
    onEdit: () => {
      if (sidecarAvailable) return;
      handleNavAction('edit');
    },
    onMetadata: () => {
      if (sidecarAvailable) return;
      handleNavAction('metadata');
    },
    onHome: () => {
      if (sidecarAvailable) return;
      toggleHomeMenu();
    },
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      if (modalOpen) {
        if (e.key === 'Escape') setModalOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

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
    modalOpen,
    navigateGrid,
    selectedGame,
    handleLaunchOrStop,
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

  const primaryTelemetry = telemetry[0] || null;
  const selectedIsRunning = selectedGame ? runningIds.has(selectedGame.id) : false;
  const selectedLiveSeconds =
    selectedGame && selectedIsRunning && startedAtMap[selectedGame.id]
      ? Math.max(0, Math.floor((nowMs - startedAtMap[selectedGame.id]) / 1000))
      : 0;
  const selectedHeroImage = selectedGame
    ? selectedGame.heroUrl || selectedGame.coverUrl || selectedGame.coverDataUrl || ''
    : '';
  const selectedCover = selectedGame ? getGameCover(selectedGame) : '';

  return (
    <div className="app-shell">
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

      <main className="library-area">
        {filteredGames.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🕹️</div>
            <h2>Sua biblioteca está vazia</h2>
            <p>
              Adicione qualquer jogo <code>.exe</code> instalado fora das lojas. Você pode
              baixar capa, sinopse e troféus em PT-BR e ativar a emulação Xbox 360 por jogo.
            </p>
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
                <h3>Sua Biblioteca</h3>
                <span>{filteredGames.length} jogo(s)</span>
              </div>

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
            </section>
          </>
        )}
      </main>

      <footer className="hint-bar">
        <span>
          <kbd>D-Pad / Analógico</kbd> Navegar
        </span>
        <span>
          <kbd>A / Enter</kbd> Jogar
        </span>
        <span>
          <kbd>Y / △</kbd> Baixar info PT-BR
        </span>
        <span>
          <kbd>X / □</kbd> Editar
        </span>
        <span>
          <kbd>Home / PS</kbd> Menu rápido
        </span>
        <span>
          <kbd>F11</kbd> Tela cheia
        </span>
      </footer>

      {toast && <div className="toast">{toast}</div>}

      <HomeMenu
        isOpen={homeMenuOpen}
        controllers={telemetry}
        fallbackControllers={controllers}
        bridge={bridge}
        isFullscreen={isFullscreen}
        activeGame={activeGame}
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
        onFetchAllMetadata={handleFetchAllMetadata}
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
      />
    </div>
  );
}
