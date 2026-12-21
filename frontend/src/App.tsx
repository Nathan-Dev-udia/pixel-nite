import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AddGame,
  DeleteGame,
  GetBridgeStatus,
  GetGames,
  GetRunningGameIDs,
  LaunchGame,
  PickCoverImage,
  PickExecutable,
  RefreshBridgeStatus,
  StopGame,
  UpdateGame,
} from '../wailsjs/go/main/App';
import { EventsOff, EventsOn } from '../wailsjs/runtime/runtime';
import { GameModal } from './components/GameModal';
import { GamepadDirection, useGamepad } from './hooks/useGamepad';
import { BridgeStatus, Game, GameInput, GameStateEvent } from './types';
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
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [toast, setToast] = useState<string>('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 3500);
  }, []);

  const loadInitialData = useCallback(async () => {
    const [list, running, bridgeStatus] = await Promise.all([
      GetGames(),
      GetRunningGameIDs(),
      GetBridgeStatus(),
    ]);
    setGames((list as Game[]) || []);
    setRunningIds(new Set(running || []));
    setBridge(bridgeStatus as BridgeStatus);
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

    return () => {
      EventsOff('game:state');
      EventsOff('bridge:status');
    };
  }, [loadInitialData, showToast]);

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

  const navigateGrid = useCallback(
    (dir: GamepadDirection) => {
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
    [filteredGames.length, modalOpen]
  );

  const controllers = useGamepad({
    onNavigate: navigateGrid,
    onConfirm: () => {
      if (!modalOpen && selectedGame) {
        handleLaunchOrStop(selectedGame);
      }
    },
    onBack: () => {
      if (modalOpen) setModalOpen(false);
    },
    onEdit: () => {
      if (!modalOpen && selectedGame) {
        setEditingGame(selectedGame);
        setModalOpen(true);
      }
    },
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
  }, [modalOpen, navigateGrid, selectedGame, handleLaunchOrStop]);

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

  const handleRefreshBridge = async () => {
    const st = (await RefreshBridgeStatus()) as BridgeStatus;
    setBridge(st);
    showToast(st.message);
  };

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
        <div className={`status-pill ${controllers.length > 0 ? 'ok' : 'muted'}`}>
          <span className="dot" />
          {controllers.length > 0 ? (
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
          <kbd>B / Esc</kbd> Fechar modal
        </span>
      </footer>

      {toast && <div className="toast">{toast}</div>}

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
