import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AddGame,
  DeleteGame,
  GetBridgeStatus,
  GetControllers,
  GetGames,
  GetRunningGameIDs,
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

function shortenControllerName(id: string): string {
  const cleaned = id.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  return cleaned.length > 34 ? `${cleaned.slice(0, 34)}…` : cleaned || 'Controle conectado';
}

export default function App() {
  const [games, setGames] = useState<Game[]>([]);
  const [runningIds, setRunningIds] = useState<Set<string>>(new Set());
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
  const [toast, setToast] = useState<string>('');
  const lastHomeToggleRef = useRef(0);
  const navHandlerRef = useRef<(action: string) => void>(() => {});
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
    const [list, running, bridgeStatus, ctrls, fs] = await Promise.all([
      GetGames(),
      GetRunningGameIDs(),
      GetBridgeStatus(),
      GetControllers(),
      IsFullscreen(),
    ]);
    setGames((list as Game[]) || []);
    setRunningIds(new Set(running || []));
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
      else if (chosen === 'install-vigem') handleInstallVigem();
      else if (chosen === 'refresh-bridge') handleRefreshBridge();
      else if (chosen === 'close') setHomeMenuOpen(false);
    },
    [
      activeGame,
      homeActionIds,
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
      const cols = Math.max(1, Math.floor((window.innerWidth - 64) / 216));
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
      }
    },
    [
      homeFocusedIndex,
      homeMenuOpen,
      modalOpen,
      selectedGame,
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

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-logo">🎮</div>
          <div>
            <h1>Pixelnite</h1>
            <span className="subtitle">Launcher com suporte nativo a controle</span>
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
            + Adicionar jogo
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
            <span>Nenhum controle detectado (conecte ou aperte um botão)</span>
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
              ativar a emulação automática de controle Xbox 360 por jogo.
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
          <div className="game-grid">
            {filteredGames.map((game, idx) => {
              const isSelected = idx === selectedIndex;
              const isRunning = runningIds.has(game.id);
              return (
                <article
                  key={game.id}
                  className={`game-card ${isSelected ? 'selected' : ''} ${
                    isRunning ? 'running' : ''
                  }`}
                  onClick={() => setSelectedIndex(idx)}
                  onDoubleClick={() => handleLaunchOrStop(game)}
                >
                  <div className="card-cover">
                    {game.coverDataUrl ? (
                      <img src={game.coverDataUrl} alt={game.title} />
                    ) : (
                      <div className="cover-placeholder">
                        <span>{game.title.slice(0, 2).toUpperCase()}</span>
                      </div>
                    )}
                    {isRunning && <span className="badge badge-running">Rodando</span>}
                    {game.emulateXInput && (
                      <span className="badge badge-xinput" title="Emulação Xbox 360 ativa">
                        XInput
                      </span>
                    )}
                  </div>

                  <div className="card-body">
                    <h3 title={game.title}>{game.title}</h3>
                    <span className="meta">{formatPlayTime(game.playTimeSeconds)}</span>

                    <div className="card-actions">
                      <button
                        type="button"
                        className={`btn btn-sm ${isRunning ? 'btn-danger' : 'btn-primary'}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLaunchOrStop(game);
                        }}
                      >
                        {isRunning ? 'Fechar' : 'Jogar'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingGame(game);
                          setModalOpen(true);
                        }}
                      >
                        Editar
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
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
          <kbd>X</kbd> Editar
        </span>
        <span>
          <kbd>Home / PS / Guide</kbd> Menu rápido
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
