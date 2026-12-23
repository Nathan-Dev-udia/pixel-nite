import React, { useEffect } from 'react';
import { ConnectedController } from '../hooks/useGamepad';
import { getThemeDefinition } from '../themes/themes';
import { PromptItem } from './ButtonPrompt';
import {
  AppSettings,
  BridgeStatus,
  ControllerTelemetry,
  Game,
  InputMode,
  IntroVideoFit,
} from '../types';

export interface HomeMenuAction {
  id: string;
  label: string;
  sublabel?: string;
  danger?: boolean;
  onSelect: () => void;
}

interface HomeMenuProps {
  isOpen: boolean;
  controllers: ControllerTelemetry[];
  fallbackControllers: ConnectedController[];
  bridge: BridgeStatus | null;
  isFullscreen: boolean;
  activeGame: Game | null;
  settings: AppSettings;
  inputMode: InputMode;
  focusedIndex: number;
  onFocusChange: (index: number) => void;
  onClose: () => void;
  onToggleFullscreen: () => void;
  onStopActiveGame: () => void;
  onCycleTheme: () => void;
  onOpenControllerSettings: () => void;
  onOpenScanner: () => void;
  onCaptureScreen: () => void;
  onRefreshBridge: () => void;
  onFetchAllMetadata: () => void;
  onPickIntroVideo: () => void;
  onCycleIntroFit: () => void;
  onPreviewIntro: () => void;
  onClearIntroVideo: () => void;
  fetchingAll?: boolean;
  installingVigem?: boolean;
  onInstallVigem?: () => void;
}

function shortenName(id: string): string {
  const cleaned = id.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  return cleaned.length > 34 ? `${cleaned.slice(0, 34)}…` : cleaned || 'Controle conectado';
}

function fileNameFromPath(fullPath: string): string {
  if (!fullPath) return '';
  const parts = fullPath.split(/[\\/]/);
  return parts[parts.length - 1] || fullPath;
}

export function formatIntroFitLabel(fit: IntroVideoFit): string {
  if (fit === 'cover') return 'Preencher tela';
  if (fit === 'contain') return 'Bordas pretas';
  return 'Ambient Blur';
}

function batteryColorClass(pct: number, isWired: boolean): string {
  if (isWired) return 'bat-wired';
  if (pct < 0) return 'bat-unknown';
  if (pct <= 25) return 'bat-low';
  if (pct <= 60) return 'bat-mid';
  return 'bat-full';
}

export const HomeMenu: React.FC<HomeMenuProps> = ({
  isOpen,
  controllers,
  fallbackControllers,
  bridge,
  isFullscreen,
  activeGame,
  settings,
  inputMode,
  focusedIndex,
  onFocusChange,
  onClose,
  onToggleFullscreen,
  onStopActiveGame,
  onCycleTheme,
  onOpenControllerSettings,
  onOpenScanner,
  onCaptureScreen,
  onRefreshBridge,
  onFetchAllMetadata,
  onPickIntroVideo,
  onCycleIntroFit,
  onPreviewIntro,
  onClearIntroVideo,
  fetchingAll,
  installingVigem,
  onInstallVigem,
}) => {
  const currentTheme = getThemeDefinition(settings.theme);
  const activeIntroPath = settings.introVideoByTheme?.[settings.theme] || '';
  const introName = fileNameFromPath(activeIntroPath);

  const actions: HomeMenuAction[] = [
    {
      id: 'fullscreen',
      label: isFullscreen ? 'Voltar para modo janela' : 'Ativar modo tela cheia',
      sublabel: isFullscreen ? 'Atualmente em tela cheia (F11)' : 'Atualmente em janela (F11)',
      onSelect: onToggleFullscreen,
    },
    ...(activeGame
      ? [
          {
            id: 'stop-game',
            label: `Encerrar ${activeGame.title}`,
            sublabel: 'Fecha o processo do jogo em execução',
            danger: true,
            onSelect: onStopActiveGame,
          },
        ]
      : []),
    {
      id: 'cycle-theme',
      label: `Visual: ${currentTheme.label}`,
      sublabel: currentTheme.description,
      onSelect: onCycleTheme,
    },
    {
      id: 'controller-settings',
      label: 'Configurar controle',
      sublabel: 'Cor do LED (PS4) e ajustes avançados (zona de drift)',
      onSelect: onOpenControllerSettings,
    },
    {
      id: 'scan-games',
      label: 'Escanear pasta de jogos',
      sublabel: 'Detectar .exe em uma pasta específica ou configurada',
      onSelect: onOpenScanner,
    },
    {
      id: 'capture-screen',
      label: '📷 Capturar tela (F12)',
      sublabel: 'Salva um print na aba de Capturas (Shared)',
      onSelect: onCaptureScreen,
    },
    {
      id: 'fetch-all',
      label: fetchingAll ? 'Baixando informações PT-BR...' : 'Baixar capas e sinopses (PT-BR)',
      sublabel: 'Busca metadados e troféus da Steam para jogos sem info',
      onSelect: onFetchAllMetadata,
    },
    {
      id: 'pick-intro',
      label: `Vídeo de abertura (${currentTheme.label})`,
      sublabel: introName
        ? `Atual: ${introName}`
        : `Escolher .mp4/.webm para ${currentTheme.label}`,
      onSelect: onPickIntroVideo,
    },
    {
      id: 'cycle-intro-fit',
      label: `Modo Ultrawide: ${formatIntroFitLabel(settings.introVideoFit)}`,
      sublabel: 'Alterna entre Ambient Blur, Preencher tela e Bordas pretas',
      onSelect: onCycleIntroFit,
    },
    ...(activeIntroPath
      ? [
          {
            id: 'preview-intro',
            label: 'Testar vídeo de abertura',
            sublabel: 'Reproduz agora no modo Ultrawide escolhido',
            onSelect: onPreviewIntro,
          },
          {
            id: 'clear-intro',
            label: 'Remover vídeo de abertura',
            sublabel: `Remove o vídeo configurado para ${currentTheme.label}`,
            danger: true,
            onSelect: onClearIntroVideo,
          },
        ]
      : []),
    ...(bridge && !bridge.vigemInstalled && onInstallVigem
      ? [
          {
            id: 'install-vigem',
            label: installingVigem ? 'Instalando driver ViGEmBus...' : 'Instalar driver ViGEmBus',
            sublabel: 'Baixa e executa o instalador oficial',
            onSelect: onInstallVigem,
          },
        ]
      : []),
    {
      id: 'refresh-bridge',
      label: 'Reverificar ViGEmBus e sidecar',
      sublabel: bridge?.message || 'Verificando...',
      onSelect: onRefreshBridge,
    },
    {
      id: 'close',
      label: 'Voltar para o launcher',
      sublabel: 'Botão B / Esc / Home',
      onSelect: onClose,
    },
  ];

  useEffect(() => {
    if (isOpen && focusedIndex >= actions.length) {
      onFocusChange(Math.max(0, actions.length - 1));
    }
  }, [isOpen, focusedIndex, actions.length, onFocusChange]);

  if (!isOpen) return null;

  const hasTelemetry = controllers.length > 0;

  return (
    <div className="home-overlay" onClick={onClose}>
      <aside className="home-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="home-header">
          <div>
            <h2>Menu Rápido</h2>
            <span className="home-subtitle">Pressione Home / PS / Guide para abrir ou fechar</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar menu">
            ✕
          </button>
        </div>

        <section className="home-section">
          <h3>Controles &amp; Bateria</h3>
          {hasTelemetry ? (
            <div className="controller-list">
              {controllers.map((ctrl, idx) => {
                const width =
                  ctrl.batteryPercent >= 0 ? Math.max(4, Math.min(100, ctrl.batteryPercent)) : 0;
                const colorClass = batteryColorClass(ctrl.batteryPercent, ctrl.isWired);
                return (
                  <div key={`${ctrl.kind}-${idx}-${ctrl.name}`} className="controller-card">
                    <div className="controller-card-top">
                      <span className="controller-name">{ctrl.name}</span>
                      <span className={`kind-badge kind-${ctrl.kind}`}>
                        {ctrl.kind === 'ds4' ? 'PS4' : 'Xbox'}
                      </span>
                    </div>
                    <div className="battery-row">
                      <div className="battery-bar">
                        <div
                          className={`battery-fill ${colorClass}`}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                      <span className="battery-label">
                        {ctrl.isCharging && '⚡ '}
                        {ctrl.batteryLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : fallbackControllers.length > 0 ? (
            <div className="controller-list">
              {fallbackControllers.map((c) => (
                <div key={c.index} className="controller-card">
                  <div className="controller-card-top">
                    <span className="controller-name">{shortenName(c.id)}</span>
                    <span className="kind-badge kind-unknown">Gamepad</span>
                  </div>
                  <div className="battery-row">
                    <span className="battery-label">
                      Conectado (aguardando leitura de bateria do sidecar)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="home-empty">Nenhum controle conectado no momento.</p>
          )}
        </section>

        <section className="home-section">
          <h3>Ações</h3>
          <div className="home-actions">
            {actions.map((action, idx) => (
              <button
                key={action.id}
                type="button"
                className={`home-action-btn ${idx === focusedIndex ? 'focused' : ''} ${
                  action.danger ? 'danger' : ''
                }`}
                onMouseEnter={() => onFocusChange(idx)}
                onClick={action.onSelect}
              >
                <strong>{action.label}</strong>
                {action.sublabel && <small>{action.sublabel}</small>}
              </button>
            ))}
          </div>
        </section>

        <div className="home-footer">
          <PromptItem mode={inputMode} action="dpad-ud" label="Mover" />
          <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
          <PromptItem mode={inputMode} action="back" label="Fechar" />
        </div>
      </aside>
    </div>
  );
};
