import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PromptItem } from './ButtonPrompt';
import { MediaPixelLogo } from './MediaPixelLogo';
import { InputMode, MediaAppInfo, MediaLaunchResult, MediaSessionState, UITheme } from '../types';

export interface MediaHubViewProps {
  theme: UITheme;
  inputMode: InputMode;
  isFullscreen: boolean;
  activeSession: MediaSessionState | null;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onLoadApps: (forceRefresh: boolean) => Promise<MediaAppInfo[]>;
  onLaunchMedia: (appId: string) => Promise<MediaLaunchResult | null>;
  onOpenOndaPixel: () => void;
  onFocusMedia: () => Promise<boolean>;
  onCloseMedia: () => Promise<void>;
  onOpenStorePage: (appId: string) => Promise<void>;
  onBack: () => void;
}

interface MediaShortcut {
  keys: string;
  label: string;
}

function getMediaShortcuts(mode: InputMode): MediaShortcut[] {
  if (mode === 'ds4') {
    return [
      { keys: 'Analógico Esq.', label: 'Mover cursor' },
      { keys: 'Analógico Dir.', label: 'Rolar página' },
      { keys: '✕', label: 'Clicar / arrastar' },
      { keys: '□', label: 'Play / Pause' },
      { keys: '△', label: 'Tela cheia do vídeo' },
      { keys: '○', label: 'Voltar / Esc' },
      { keys: 'D-Pad ← / →', label: 'Retroceder / avançar 10s' },
      { keys: 'D-Pad ↑ / ↓', label: 'Volume do sistema' },
      { keys: 'L1', label: 'Página anterior' },
      { keys: 'R1', label: 'Pular abertura (S)' },
      { keys: 'Options', label: 'Tela cheia do app (F11)' },
      { keys: 'Botão PS', label: 'Voltar ao Pixelnite' },
    ];
  }
  return [
    { keys: 'Analógico Esq.', label: 'Mover cursor' },
    { keys: 'Analógico Dir.', label: 'Rolar página' },
    { keys: 'A', label: 'Clicar / arrastar' },
    { keys: 'X', label: 'Play / Pause' },
    { keys: 'Y', label: 'Tela cheia do vídeo' },
    { keys: 'B', label: 'Voltar / Esc' },
    { keys: 'D-Pad ← / →', label: 'Retroceder / avançar 10s' },
    { keys: 'D-Pad ↑ / ↓', label: 'Volume do sistema' },
    { keys: 'LB', label: 'Página anterior' },
    { keys: 'RB', label: 'Pular abertura (S)' },
    { keys: 'Start / Menu', label: 'Tela cheia do app (F11)' },
    { keys: 'Guide / Home', label: 'Voltar ao Pixelnite' },
  ];
}

const MediaAppLogo: React.FC<{ appId: string; name: string }> = ({ appId, name }) => {
  if (appId === 'ondapixel') {
    return <MediaPixelLogo size={64} className="media-hub-logo-svg" />;
  }
  if (appId === 'netflix') {
    return (
      <svg className="media-hub-logo-svg" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M16 8h10l12 31V8h10v48H38L26 25v31H16V8z" fill="#E50914" />
        <path d="M16 8h10l12 48h10L26 8H16z" fill="#B20710" opacity="0.5" />
      </svg>
    );
  }
  return <span className="media-hub-logo-fallback">{name.slice(0, 1).toUpperCase()}</span>;
};

export const MediaHubView: React.FC<MediaHubViewProps> = ({
  theme,
  inputMode,
  isFullscreen,
  activeSession,
  navHandlerRef,
  onLoadApps,
  onLaunchMedia,
  onOpenOndaPixel,
  onFocusMedia,
  onCloseMedia,
  onOpenStorePage,
  onBack,
}) => {
  const [apps, setApps] = useState<MediaAppInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [focusZone, setFocusZone] = useState<'apps' | 'actions'>('apps');
  const [actionIdx, setActionIdx] = useState(0);

  const load = useCallback(
    async (forceRefresh: boolean) => {
      setLoading(true);
      try {
        const list = await onLoadApps(forceRefresh);
        setApps(Array.isArray(list) ? list : []);
      } catch {
        setApps([]);
      } finally {
        setLoading(false);
      }
    },
    [onLoadApps]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const selectedApp = apps[selectedIdx] || apps[0] || null;
  const isSelectedActive = Boolean(
    selectedApp && activeSession?.active && activeSession.appId === selectedApp.id
  );

  const actionButtons = useMemo(() => {
    if (!selectedApp) return [];
    const list: Array<{
      id: string;
      label: string;
      primary?: boolean;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }> = [];

    if (selectedApp.installSource === 'builtin' && selectedApp.id === 'ondapixel') {
      list.push({
        id: 'launch-builtin',
        label: 'Abrir Media Pixel',
        primary: true,
        disabled: busy,
        onSelect: () => {
          onOpenOndaPixel();
        },
      });
    } else if (isSelectedActive) {
      list.push({
        id: 'focus',
        label: `Voltar para ${selectedApp.name}`,
        primary: true,
        disabled: busy,
        onSelect: () => {
          setBusy(true);
          void onFocusMedia().finally(() => setBusy(false));
        },
      });
      list.push({
        id: 'close',
        label: `Fechar ${selectedApp.name}`,
        danger: true,
        disabled: busy,
        onSelect: () => {
          setBusy(true);
          void onCloseMedia().finally(() => setBusy(false));
        },
      });
    } else {
      list.push({
        id: 'launch',
        label: busy ? 'Abrindo...' : 'Abrir em Tela Cheia',
        primary: true,
        disabled: busy || !selectedApp.canLaunch,
        onSelect: () => {
          setBusy(true);
          void onLaunchMedia(selectedApp.id).finally(() => setBusy(false));
        },
      });
    }

    if (!selectedApp.installed && selectedApp.storeUrl) {
      list.push({
        id: 'store',
        label: 'Instalar na Microsoft Store',
        disabled: busy,
        onSelect: () => {
          setBusy(true);
          void onOpenStorePage(selectedApp.id).finally(() => setBusy(false));
        },
      });
    }

    return list;
  }, [busy, isSelectedActive, onCloseMedia, onFocusMedia, onLaunchMedia, onOpenOndaPixel, onOpenStorePage, selectedApp]);

  useEffect(() => {
    if (actionIdx >= actionButtons.length) {
      setActionIdx(Math.max(0, actionButtons.length - 1));
    }
  }, [actionButtons.length, actionIdx]);

  const navStateRef = useRef({
    apps,
    selectedIdx,
    focusZone,
    actionButtons,
    actionIdx,
    onBack,
  });
  navStateRef.current = {
    apps,
    selectedIdx,
    focusZone,
    actionButtons,
    actionIdx,
    onBack,
  };

  useEffect(() => {
    if (!navHandlerRef) return;
    navHandlerRef.current = (action: string) => {
      const st = navStateRef.current;
      if (action === 'back') {
        if (st.focusZone === 'actions' && st.apps.length > 0) {
          setFocusZone('apps');
        } else {
          st.onBack();
        }
        return;
      }

      if (st.focusZone === 'apps') {
        if (action === 'left' && st.apps.length > 0) {
          setSelectedIdx((i) => Math.max(0, i - 1));
        } else if (action === 'right' && st.apps.length > 0) {
          setSelectedIdx((i) => Math.min(st.apps.length - 1, i + 1));
        } else if (action === 'down' && st.actionButtons.length > 0) {
          setFocusZone('actions');
          setActionIdx(0);
        } else if (action === 'confirm' && st.actionButtons.length > 0) {
          const primary = st.actionButtons[0];
          if (primary && !primary.disabled) primary.onSelect();
        }
        return;
      }

      // focusZone === 'actions'
      if (action === 'up') {
        setFocusZone('apps');
      } else if (action === 'left' && st.actionButtons.length > 0) {
        setActionIdx((i) => Math.max(0, i - 1));
      } else if (action === 'right' && st.actionButtons.length > 0) {
        setActionIdx((i) => Math.min(st.actionButtons.length - 1, i + 1));
      } else if (action === 'confirm') {
        const btn = st.actionButtons[st.actionIdx];
        if (btn && !btn.disabled) btn.onSelect();
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [navHandlerRef]);

  const shortcuts = useMemo(() => getMediaShortcuts(inputMode), [inputMode]);

  return (
    <section
      className={`media-hub media-hub--${theme} ${isFullscreen ? 'is-fullscreen' : ''}`}
      aria-label="Central de Mídia"
    >
      <header className="media-hub-header">
        <div className="media-hub-title-group">
          <button type="button" className="media-hub-back-btn" onClick={onBack}>
            ← Voltar
          </button>
          <div>
            <h1 className="media-hub-title">Mídia</h1>
            <p className="media-hub-subtitle">
              Streaming em tela cheia com navegação pelo controle — zero uso em segundo plano.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="media-hub-refresh-btn"
          onClick={() => void load(true)}
          disabled={loading}
        >
          {loading ? 'Verificando...' : 'Atualizar detecção'}
        </button>
      </header>

      <div className="media-hub-body">
        <div className="media-hub-shelf" role="list" aria-label="Apps de mídia">
          {loading && apps.length === 0 ? (
            <div className="media-hub-empty">Detectando apps de mídia...</div>
          ) : (
            apps.map((app, idx) => {
              const active = Boolean(activeSession?.active && activeSession.appId === app.id);
              const selected = idx === selectedIdx;
              const badgeText = active
                ? 'Em execução'
                : app.installSource === 'builtin'
                ? 'Nativo'
                : app.installed
                ? 'App instalado'
                : app.installSource === 'edge_app'
                ? 'Tela cheia via Edge'
                : app.installSource === 'browser'
                ? 'Via navegador'
                : 'Indisponível';

              return (
                <button
                  key={app.id}
                  type="button"
                  role="listitem"
                  className={`media-hub-card ${selected ? 'is-selected' : ''} ${
                    selected && focusZone === 'apps' ? 'is-focused' : ''
                  } ${active ? 'is-active' : ''}`}
                  style={{ '--media-accent': app.accentColor || '#E50914' } as React.CSSProperties}
                  onMouseEnter={() => {
                    setSelectedIdx(idx);
                    setFocusZone('apps');
                  }}
                  onClick={() => {
                    if (selected && focusZone === 'apps' && actionButtons[0] && !actionButtons[0].disabled) {
                      actionButtons[0].onSelect();
                    } else {
                      setSelectedIdx(idx);
                      setFocusZone('apps');
                    }
                  }}
                >
                  <div className="media-hub-card-art">
                    <MediaAppLogo appId={app.id} name={app.name} />
                  </div>
                  <div className="media-hub-card-meta">
                    <strong className="media-hub-card-name">{app.name}</strong>
                    <span
                      className={`media-hub-badge ${
                        active
                          ? 'is-live'
                          : app.installSource === 'builtin'
                          ? 'is-builtin'
                          : app.installed
                          ? 'is-installed'
                          : ''
                      }`}
                    >
                      {badgeText}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {selectedApp && (
          <div
            className="media-hub-detail"
            style={{ '--media-accent': selectedApp.accentColor || '#E50914' } as React.CSSProperties}
          >
            <div className="media-hub-detail-main">
              <div className="media-hub-detail-head">
                <div className="media-hub-detail-icon">
                  <MediaAppLogo appId={selectedApp.id} name={selectedApp.name} />
                </div>
                <div>
                  <h2 className="media-hub-detail-title">{selectedApp.name}</h2>
                  <p className="media-hub-detail-sub">{selectedApp.subtitle}</p>
                  <p className="media-hub-detail-status">{selectedApp.installDetail}</p>
                </div>
              </div>

              <div className="media-hub-actions">
                {actionButtons.map((btn, idx) => (
                  <button
                    key={btn.id}
                    type="button"
                    className={`media-hub-action-btn ${btn.primary ? 'is-primary' : ''} ${
                      btn.danger ? 'is-danger' : ''
                    } ${focusZone === 'actions' && actionIdx === idx ? 'is-focused' : ''}`}
                    disabled={btn.disabled}
                    onMouseEnter={() => {
                      setFocusZone('actions');
                      setActionIdx(idx);
                    }}
                    onClick={btn.onSelect}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>

            {selectedApp.installSource === 'builtin' ? (
              <aside className="media-hub-legend" aria-label="Navegação nativa pelo controle">
                <h3>Navegação Nativa</h3>
                <p className="media-hub-detail-status">
                  Navegação 100% nativa pelo controle — D-Pad, confirmar, voltar, seletor de pastas e controles de vídeo integrados.
                </p>
              </aside>
            ) : (
              selectedApp.supportsGamepad && (
                <aside className="media-hub-legend" aria-label="Atalhos do controle no modo mídia">
                  <h3>Controle no Modo Mídia</h3>
                  <div className="media-hub-legend-grid">
                    {shortcuts.map((sc) => (
                      <div key={sc.keys} className="media-hub-shortcut">
                        <span className="media-hub-key">{sc.keys}</span>
                        <span className="media-hub-desc">{sc.label}</span>
                      </div>
                    ))}
                  </div>
                </aside>
              )
            )}
          </div>
        )}
      </div>

      <footer className="media-hub-footer">
        <PromptItem mode={inputMode} action="dpad" label="Navegar" />
        <PromptItem mode={inputMode} action="confirm" label="Abrir / Selecionar" />
        <PromptItem mode={inputMode} action="back" label="Voltar" />
      </footer>
    </section>
  );
};
