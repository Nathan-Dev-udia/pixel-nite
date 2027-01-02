import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ConnectedController } from '../hooks/useGamepad';
import { PromptItem } from './ButtonPrompt';
import { ControllerTelemetry, Game, InputMode, UITheme } from '../types';

interface QuickMenuAction {
  id: string;
  label: string;
  sublabel?: string;
  danger?: boolean;
  primary?: boolean;
  onSelect: () => void;
}

interface QuickMenuProps {
  isOpen: boolean;
  theme: UITheme;
  inputMode: InputMode;
  clockText: string;
  activeGame: Game | null;
  activeMediaName?: string;
  liveSeconds: number;
  canReturnToGame: boolean;
  isFullscreen: boolean;
  controllers: ControllerTelemetry[];
  fallbackControllers: ConnectedController[];
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onClose: () => void;
  onResumeGame: () => void;
  onStopActiveGame: () => void;
  onCloseActiveMedia?: () => void;
  onCaptureScreen: () => void;
  onGoHome: () => void;
  onOpenControllerSettings: () => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
  onQuitApp: () => void;
  onShutdownPC: () => void;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export const QuickMenu: React.FC<QuickMenuProps> = ({
  isOpen,
  theme,
  inputMode,
  clockText,
  activeGame,
  activeMediaName,
  liveSeconds,
  canReturnToGame,
  isFullscreen,
  controllers,
  fallbackControllers,
  navHandlerRef,
  onClose,
  onResumeGame,
  onStopActiveGame,
  onCloseActiveMedia,
  onCaptureScreen,
  onGoHome,
  onOpenControllerSettings,
  onOpenSettings,
  onToggleFullscreen,
  onQuitApp,
  onShutdownPC,
}) => {
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [confirmShutdown, setConfirmShutdown] = useState(false);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const actions: QuickMenuAction[] = useMemo(() => {
    const list: QuickMenuAction[] = [];
    if (activeGame || canReturnToGame) {
      list.push({
        id: 'resume',
        label: activeGame
          ? 'Voltar para o jogo'
          : activeMediaName
          ? `Voltar para ${activeMediaName}`
          : 'Voltar para o jogo',
        sublabel: activeGame ? activeGame.title : activeMediaName || 'Janela anterior',
        primary: true,
        onSelect: onResumeGame,
      });
    }
    if (activeGame) {
      list.push({
        id: 'stop',
        label: `Encerrar ${activeGame.title}`,
        sublabel: 'Fecha o processo em execução',
        danger: true,
        onSelect: onStopActiveGame,
      });
    } else if (activeMediaName && onCloseActiveMedia) {
      list.push({
        id: 'stop-media',
        label: `Encerrar ${activeMediaName}`,
        sublabel: 'Fecha a janela de mídia',
        danger: true,
        onSelect: onCloseActiveMedia,
      });
    }
    list.push(
      {
        id: 'capture',
        label: 'Capturar tela',
        sublabel: 'Salvar print na Galeria (F12)',
        onSelect: onCaptureScreen,
      },
      {
        id: 'home',
        label: 'Ir para Início',
        sublabel: 'Voltar para a tela principal',
        onSelect: onGoHome,
      },
      {
        id: 'controller',
        label: 'Controle & LED',
        sublabel: 'Cor da lightbar e zona de drift',
        onSelect: onOpenControllerSettings,
      },
      {
        id: 'settings',
        label: 'Configurações',
        sublabel: 'Temas, Steam, pastas e sistema',
        onSelect: onOpenSettings,
      },
      {
        id: 'fullscreen',
        label: isFullscreen ? 'Modo janela' : 'Tela cheia',
        sublabel: 'Alternar exibição (F11)',
        onSelect: onToggleFullscreen,
      },
      {
        id: 'quit-app',
        label: 'Fechar Pixelnite',
        sublabel: 'Encerra o aplicativo',
        danger: true,
        onSelect: onQuitApp,
      },
      {
        id: 'shutdown-pc',
        label: confirmShutdown ? 'Confirmar desligamento?' : 'Desligar computador',
        sublabel: confirmShutdown
          ? 'Pressione novamente para desligar agora'
          : 'Desliga o Windows com segurança',
        danger: true,
        onSelect: () => {
          if (!confirmShutdown) {
            setConfirmShutdown(true);
            return;
          }
          setConfirmShutdown(false);
          onShutdownPC();
        },
      }
    );
    return list;
  }, [
    activeGame,
    activeMediaName,
    canReturnToGame,
    confirmShutdown,
    isFullscreen,
    onCaptureScreen,
    onCloseActiveMedia,
    onGoHome,
    onOpenControllerSettings,
    onOpenSettings,
    onQuitApp,
    onResumeGame,
    onShutdownPC,
    onStopActiveGame,
    onToggleFullscreen,
  ]);

  useEffect(() => {
    if (isOpen) {
      setFocusedIdx(0);
      setConfirmShutdown(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (confirmShutdown && actions[focusedIdx]?.id !== 'shutdown-pc') {
      setConfirmShutdown(false);
    }
  }, [actions, confirmShutdown, focusedIdx]);

  useEffect(() => {
    if (focusedIdx >= actions.length) {
      setFocusedIdx(Math.max(0, actions.length - 1));
    }
  }, [focusedIdx, actions.length]);

  useEffect(() => {
    if (!isOpen) return;
    const el = itemRefs.current[focusedIdx];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [isOpen, focusedIdx]);

  const navRef = useRef({ actions, focusedIdx, onClose });
  navRef.current = { actions, focusedIdx, onClose };

  useEffect(() => {
    if (!isOpen || !navHandlerRef) return;

    navHandlerRef.current = (action: string) => {
      const st = navRef.current;
      const count = st.actions.length;
      if (action === 'back') {
        st.onClose();
        return;
      }
      if (action === 'confirm' && count > 0) {
        st.actions[st.focusedIdx]?.onSelect();
        return;
      }
      if (action === 'down' && count > 0) {
        setFocusedIdx((i) => (i + 1) % count);
      } else if (action === 'up' && count > 0) {
        setFocusedIdx((i) => (i - 1 + count) % count);
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [isOpen, navHandlerRef]);

  if (!isOpen) return null;

  const primaryCtrl = controllers[0] || null;
  const isCharging = Boolean(primaryCtrl?.isCharging);
  const ctrlSummary = primaryCtrl
    ? `${primaryCtrl.name} · ${isCharging ? 'Carregando · ' : ''}${primaryCtrl.batteryPercent >= 0 ? `${primaryCtrl.batteryPercent}%` : primaryCtrl.batteryLabel}`
    : fallbackControllers.length > 0
    ? `${fallbackControllers.length} controle(s) conectado(s)`
    : 'Nenhum controle detectado';

  return (
    <div
      className={`qm-overlay qm-theme-${theme}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Menu Rápido"
    >
      <aside className="qm-panel" onClick={(e) => e.stopPropagation()}>
        <div className="qm-header">
          <div className="qm-header-left">
            <h2>Menu Rápido</h2>
            <span className="qm-clock">{clockText}</span>
          </div>
          {activeGame && (
            <div className="qm-live-game">
              <span className="qm-live-dot" />
              <strong>{activeGame.title}</strong>
              <small>{formatClock(liveSeconds)}</small>
            </div>
          )}
        </div>

        <div className={`qm-ctrl-strip ${isCharging ? 'is-charging' : ''}`}>
          <span className="qm-ctrl-dot" />
          <span>{ctrlSummary}</span>
          {isCharging && <span className="ctrl-charging-pill">⚡ Carregando</span>}
        </div>

        <div className="qm-actions">
          {actions.map((act, idx) => (
            <button
              key={act.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              className={`qm-action-btn ${idx === focusedIdx ? 'focused' : ''} ${
                act.danger ? 'danger' : ''
              } ${act.primary ? 'primary' : ''}`}
              onMouseEnter={() => setFocusedIdx(idx)}
              onClick={act.onSelect}
            >
              <strong>{act.label}</strong>
              {act.sublabel && <small>{act.sublabel}</small>}
            </button>
          ))}
        </div>

        <div className="qm-prompts">
          <PromptItem mode={inputMode} action="dpad-ud" label="Mover" />
          <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
          <PromptItem mode={inputMode} action="back" label="Fechar" />
        </div>
      </aside>
    </div>
  );
};
