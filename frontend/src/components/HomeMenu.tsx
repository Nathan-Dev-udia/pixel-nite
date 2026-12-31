import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConnectedController } from '../hooks/useGamepad';
import { getThemeDefinition, THEMES } from '../themes/themes';
import ondaPixelLogo from '../assets/images/onda-pixel-logo.png';
import { PromptItem } from './ButtonPrompt';
import {
  AppSettings,
  BridgeStatus,
  ControllerTelemetry,
  Game,
  InputMode,
  IntroVideoFit,
  StoreID,
  StoreInfo,
  UITheme,
  UpdateInfo,
} from '../types';

export type SettingsCategoryId =
  | 'games'
  | 'integrations'
  | 'controller'
  | 'appearance'
  | 'display'
  | 'captures'
  | 'system';

type SettingsIconName =
  | SettingsCategoryId
  | 'back'
  | 'check'
  | 'chevron'
  | 'close'
  | 'stop'
  | 'plus'
  | 'scan'
  | 'sparkle'
  | 'sliders'
  | 'refresh'
  | 'monitor'
  | 'film'
  | 'expand'
  | 'play'
  | 'trash'
  | 'camera'
  | 'upload'
  | 'folder'
  | 'palette'
  | 'shield'
  | 'home'
  | 'update'
  | 'store-steam'
  | 'store-epic'
  | 'store-gog'
  | 'store-xbox'
  | 'store-ubisoft'
  | 'store-ea';

interface SettingsOptionItem {
  id: string;
  label: string;
  sublabel?: string;
  badge?: string;
  checked?: boolean;
  rangeValue?: number;
  onRangeChange?: (val: number) => void;
  icon: SettingsIconName;
  active?: boolean;
  danger?: boolean;
  ledColor?: string;
  onSelect: () => void;
}

interface SettingsCategoryDef {
  id: SettingsCategoryId;
  label: string;
  description: string;
  summary: string;
  icon: SettingsCategoryId;
  items: SettingsOptionItem[];
}

export interface HomeMenuProps {
  isOpen: boolean;
  controllers: ControllerTelemetry[];
  fallbackControllers: ConnectedController[];
  bridge: BridgeStatus | null;
  isFullscreen: boolean;
  activeGame: Game | null;
  gamesCount: number;
  capturesCount: number;
  clockText: string;
  settings: AppSettings;
  displayTheme?: UITheme;
  inputMode: InputMode;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onClose: () => void;
  onToggleFullscreen: () => void;
  onToggleStartFullscreen: () => void;
  onToggleUiSounds: () => void;
  onToggleTrophyNotifications: () => void;
  onToggleBackgroundTrailer: () => void;
  onTestTrophyNotification?: () => void;
  onStopActiveGame: () => void;
  onSelectTheme: (theme: UITheme) => void;
  onAddGame: () => void;
  onOpenControllerSettings: () => void;
  onOpenScanner: () => void;
  onOpenSteamSync: () => void;
  onOpenEmulators?: () => void;
  onOpenPlugins?: () => void;
  storesOverview?: StoreInfo[];
  onOpenStoreSync: (storeId: StoreID) => void;
  appVersion?: string;
  updateInfo?: UpdateInfo | null;
  checkingUpdates?: boolean;
  onCheckUpdates: () => void;
  onCaptureScreen: () => void;
  onImportCapture: () => void;
  onOpenCapturesFolder: () => void;
  onRefreshBridge: () => void;
  onFetchAllMetadata: () => void;
  onPickIntroVideo: () => void;
  onCycleIntroFit: () => void;
  onChangeIntroVolume: (vol: number) => void;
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

function formatLightbarLabel(settings: AppSettings['controller']): string {
  if (settings.lightbarMode === 'off') return 'LED desligado';
  if (settings.lightbarMode === 'battery') return 'LED por bateria';
  return `LED ${settings.lightbarColor.toUpperCase()}`;
}

function batteryColorClass(pct: number, isWired: boolean): string {
  if (isWired) return 'bat-wired';
  if (pct < 0) return 'bat-unknown';
  if (pct <= 25) return 'bat-low';
  if (pct <= 60) return 'bat-mid';
  return 'bat-full';
}

const SettingsIcon: React.FC<{ name: SettingsIconName; className?: string }> = ({
  name,
  className = 'settings-svg-icon',
}) => {
  switch (name) {
    case 'games':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.4" />
          <rect x="14" y="3" width="7" height="7" rx="1.4" />
          <rect x="14" y="14" width="7" height="7" rx="1.4" />
          <rect x="3" y="14" width="7" height="7" rx="1.4" />
        </svg>
      );
    case 'controller':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6.5 8h11a4.5 4.5 0 0 1 4.4 5.5l-.8 3.6a2.5 2.5 0 0 1-4.3 1.1L14.8 16H9.2l-2 2.2a2.5 2.5 0 0 1-4.3-1.1l-.8-3.6A4.5 4.5 0 0 1 6.5 8z" />
          <path d="M7 11.5v3M5.5 13h3" />
          <circle cx="15.5" cy="12" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="17.5" cy="13.8" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'appearance':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="13.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="17.5" cy="10.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="8.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="6.5" cy="12.5" r="1" fill="currentColor" stroke="none" />
          <path d="M12 2a10 10 0 0 0 0 20c1.4 0 2.5-1.1 2.5-2.5 0-.6-.2-1.2-.6-1.6-.4-.4-.6-1-.6-1.6 0-1.4 1.1-2.5 2.5-2.5H17a5 5 0 0 0 5-5C22 5.4 17.5 2 12 2z" />
        </svg>
      );
    case 'display':
    case 'monitor':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <path d="M8 21h8M12 17v4" />
        </svg>
      );
    case 'captures':
    case 'camera':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
      );
    case 'system':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2 3.5 6.8v10.4L12 22l8.5-4.8V6.8L12 2z" />
          <path d="M12 12 3.5 6.8M12 12l8.5-5.2M12 12v10" />
        </svg>
      );
    case 'back':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      );
    case 'check':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      );
    case 'chevron':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
      );
    case 'close':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      );
    case 'stop':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'plus':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case 'scan':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
          <path d="M7 12h10" />
        </svg>
      );
    case 'sparkle':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3z" />
          <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" />
        </svg>
      );
    case 'sliders':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
          <path d="M1 14h6M9 8h6M17 16h6" />
        </svg>
      );
    case 'refresh':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 12a9 9 0 0 1 15.4-6.4L21 8" />
          <path d="M21 3v5h-5" />
          <path d="M21 12a9 9 0 0 1-15.4 6.4L3 16" />
          <path d="M3 21v-5h5" />
        </svg>
      );
    case 'film':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="M7 4v16M17 4v16M2 12h20M2 8h5M17 8h5M2 16h5M17 16h5" />
        </svg>
      );
    case 'expand':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
      );
    case 'play':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="7 5 19 12 7 19 7 5" />
        </svg>
      );
    case 'trash':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
          <path d="M10 11v5M14 11v5" />
        </svg>
      );
    case 'upload':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="M17 8l-5-5-5 5M12 3v12" />
        </svg>
      );
    case 'folder':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      );
    case 'palette':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 10v10" />
        </svg>
      );
    case 'shield':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    case 'home':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <path d="M9 22V12h6v10" />
        </svg>
      );
    case 'integrations':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4" />
          <circle cx="12" cy="12" r="4" />
        </svg>
      );
    case 'update':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="m7 10 5 5 5-5M12 15V3" />
        </svg>
      );
    case 'store-steam':
      return (
        <svg className={`${className} store-brand-steam`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-9.9 8.7l5.3 2.2a2.8 2.8 0 0 1 1.6-.5l2.4-3.5v-.1a3.7 3.7 0 1 1 3.7 3.7h-.1l-3.4 2.4a2.8 2.8 0 0 1-5.6.3L2.2 13.7A10 10 0 1 0 12 2zm-3.8 14.3-1.2-.5a2.1 2.1 0 0 0 3.9-.2 2.1 2.1 0 0 0-1.1-2.7l1.2.5a1.5 1.5 0 1 1-1.2 2.8zm6.9-5.1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm0-4.1a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2z" />
        </svg>
      );
    case 'store-epic':
      return (
        <svg className={`${className} store-brand-epic`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M5 2h14a1 1 0 0 1 1 1v14.1a1 1 0 0 1-.55.9L12 22l-7.45-4a1 1 0 0 1-.55-.9V3a1 1 0 0 1 1-1zm3 4v9h3.6v-2.1h-1.4v-1.5h1.2V9.3h-1.2V8.1h1.4V6H8zm5 0v9h2.2v-3.2h.9c1.5 0 2.6-1.1 2.6-2.9S17.6 6 16.1 6H13zm2.2 2h.7c.5 0 .8.4.8.9s-.3.9-.8.9h-.7V8z" />
        </svg>
      );
    case 'store-gog':
      return (
        <svg className={`${className} store-brand-gog`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="5" />
          <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-24 12 12)" />
        </svg>
      );
    case 'store-xbox':
      return (
        <svg className={`${className} store-brand-xbox`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-6.5 2.4c1.3.4 3.5 1.8 6.5 4.4 3-2.6 5.2-4 6.5-4.4A10 10 0 0 0 12 2zm8.2 4c-1.4.8-3.8 2.6-6.2 5.4 3 3.3 4.8 6.4 5 8.1A10 10 0 0 0 20.2 6zM3.8 6A10 10 0 0 0 5 19.5c.2-1.7 2-4.8 5-8.1C7.6 8.6 5.2 6.8 3.8 6zM12 12.6C8.7 16 6.6 18.8 6.4 20.3a10 10 0 0 0 11.2 0c-.2-1.5-2.3-4.3-5.6-7.7z" />
        </svg>
      );
    case 'store-ubisoft':
      return (
        <svg className={`${className} store-brand-ubisoft`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 3a9 9 0 1 0 9 9" />
          <path d="M12 7a5 5 0 1 0 5 5c0-2-1.4-3.3-3-3.3a2.2 2.2 0 1 0 2.2 2.2" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'store-ea':
      return (
        <svg className={`${className} store-brand-ea`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M7.5 9h4M7.5 12h3.2M7.5 15h4M13.5 15l2-6 2 6M14.2 13h2.6" />
        </svg>
      );
  }
};

export const HomeMenu: React.FC<HomeMenuProps> = ({
  isOpen,
  controllers,
  fallbackControllers,
  bridge,
  isFullscreen,
  activeGame,
  gamesCount,
  capturesCount,
  clockText,
  settings,
  displayTheme,
  inputMode,
  navHandlerRef,
  onClose,
  onToggleFullscreen,
  onToggleStartFullscreen,
  onToggleUiSounds,
  onToggleTrophyNotifications,
  onToggleBackgroundTrailer,
  onTestTrophyNotification,
  onStopActiveGame,
  onSelectTheme,
  onAddGame,
  onOpenControllerSettings,
  onOpenScanner,
  onOpenSteamSync,
  onOpenEmulators,
  onOpenPlugins,
  storesOverview = [],
  onOpenStoreSync,
  appVersion = '1.0.0',
  updateInfo,
  checkingUpdates = false,
  onCheckUpdates,
  onCaptureScreen,
  onImportCapture,
  onOpenCapturesFolder,
  onRefreshBridge,
  onFetchAllMetadata,
  onPickIntroVideo,
  onCycleIntroFit,
  onChangeIntroVolume,
  onPreviewIntro,
  onClearIntroVideo,
  fetchingAll,
  installingVigem,
  onInstallVigem,
}) => {
  const theme = displayTheme || settings.theme;
  const isDrillDown = theme === 'ps5' || theme === 'ps4';
  const showShortcuts = isFullscreen || inputMode !== 'keyboard';
  const currentTheme = getThemeDefinition(theme);
  const activeIntroPath = settings.introVideoByTheme?.[settings.theme] || '';
  const introName = fileNameFromPath(activeIntroPath);
  const connectedCount = controllers.length > 0 ? controllers.length : fallbackControllers.length;
  const [editingSliderId, setEditingSliderId] = useState<string | null>(null);

  const categories: SettingsCategoryDef[] = useMemo(() => {
    const controllerSummary =
      connectedCount > 0
        ? `${connectedCount} conectado${connectedCount > 1 ? 's' : ''}`
        : 'Nenhum conectado';

    const bridgeSummary =
      bridge?.mode === 'emulating'
        ? 'XInput ativo'
        : bridge?.vigemInstalled
        ? 'ViGEmBus OK'
        : 'Sem ViGEmBus';

    const displaySummary = isFullscreen ? 'Tela cheia' : 'Janela';

    return [
      {
        id: 'games',
        label: 'Jogos e Biblioteca',
        description: 'Adicionar jogos, escanear pastas e baixar capas e troféus em PT-BR',
        summary: `${gamesCount} jogo${gamesCount === 1 ? '' : 's'}`,
        icon: 'games',
        items: [
          {
            id: 'add-game',
            label: 'Adicionar jogos e sincronizar lojas',
            sublabel: 'Importar da Steam, Epic, GOG e outras lojas ou adicionar .exe manualmente',
            icon: 'plus',
            onSelect: onAddGame,
          },
          {
            id: 'scan-games',
            label: 'Escanear pasta de jogos',
            sublabel: `Detectar .exe automaticamente · ${settings.scanFolders.length} pasta(s) salva(s)`,
            badge: settings.scanFolders.length > 0 ? `${settings.scanFolders.length} pasta(s)` : undefined,
            icon: 'scan',
            onSelect: onOpenScanner,
          },
          ...(!isFullscreen && onOpenEmulators
            ? [
                {
                  id: 'emulators-roms',
                  label: 'Emuladores e ROMs',
                  sublabel: 'Configurar RetroArch, PCSX2, RPCS3, Dolphin e importar ROMs',
                  badge: 'Desktop',
                  icon: 'controller' as SettingsIconName,
                  onSelect: onOpenEmulators,
                },
              ]
            : []),
          ...(!isFullscreen && onOpenPlugins
            ? [
                {
                  id: 'plugins-scripts',
                  label: 'Plugins e Scripts',
                  sublabel: 'Extensões locais e scripts PowerShell antes/depois de abrir jogos',
                  badge: 'Desktop',
                  icon: 'sparkle' as SettingsIconName,
                  onSelect: onOpenPlugins,
                },
              ]
            : []),
          {
            id: 'fetch-all',
            label: fetchingAll
              ? 'Baixando informações PT-BR...'
              : 'Baixar capas, sinopses e troféus (PT-BR)',
            sublabel: 'Busca metadados e troféus da Steam para jogos sem info',
            badge: fetchingAll ? 'Buscando' : undefined,
            icon: 'sparkle',
            onSelect: onFetchAllMetadata,
          },
          ...(activeGame
            ? [
                {
                  id: 'stop-game-games',
                  label: `Encerrar ${activeGame.title}`,
                  sublabel: 'Fecha o processo do jogo em execução',
                  danger: true,
                  icon: 'stop' as SettingsIconName,
                  onSelect: onStopActiveGame,
                },
              ]
            : []),
        ],
      },
      {
        id: 'integrations',
        label: 'Integrações e Lojas',
        description: 'Conecte e importe jogos de Steam, Epic, GOG, Xbox, Ubisoft e EA',
        summary: settings.steam?.steamId
          ? `Steam + ${storesOverview.reduce((s, x) => s + x.detectedCount, 0)} local`
          : '6 lojas',
        icon: 'integrations',
        items: [
          {
            id: 'store-steam',
            label: 'Steam',
            sublabel: settings.steam?.steamId
              ? `Conectado como ${settings.steam.personaName || settings.steam.steamId} · Jogos, horas e conquistas`
              : 'Login via navegador (OpenID), jogos instalados, horas e conquistas',
            badge: settings.steam?.steamId ? 'Conectado' : 'Conectar',
            active: Boolean(settings.steam?.steamId),
            icon: 'store-steam',
            onSelect: onOpenSteamSync,
          },
          ...(
            [
              {
                id: 'epic' as StoreID,
                label: 'Epic Games',
                fallback: 'Importar jogos instalados pelo Epic Games Launcher',
                icon: 'store-epic' as SettingsIconName,
              },
              {
                id: 'gog' as StoreID,
                label: 'GOG Galaxy',
                fallback: 'Importar jogos DRM-free instalados via GOG',
                icon: 'store-gog' as SettingsIconName,
              },
              {
                id: 'xbox' as StoreID,
                label: 'Xbox / PC Game Pass',
                fallback: 'Importar jogos instalados da pasta XboxGames',
                icon: 'store-xbox' as SettingsIconName,
              },
              {
                id: 'ubisoft' as StoreID,
                label: 'Ubisoft Connect',
                fallback: 'Importar jogos instalados via Ubisoft Connect',
                icon: 'store-ubisoft' as SettingsIconName,
              },
              {
                id: 'ea' as StoreID,
                label: 'EA App',
                fallback: 'Importar jogos Electronic Arts instalados no PC',
                icon: 'store-ea' as SettingsIconName,
              },
            ]
          ).map((store) => {
            const info = storesOverview.find((s) => s.id === store.id);
            const count = info?.detectedCount ?? 0;
            return {
              id: `store-${store.id}`,
              label: store.label,
              sublabel: info?.description || store.fallback,
              badge: count > 0 ? `${count} jogo(s)` : info?.installed ? '0 jogos' : 'Importar',
              active: count > 0,
              icon: store.icon,
              onSelect: () => onOpenStoreSync(store.id),
            };
          }),
        ],
      },
      {
        id: 'controller',
        label: 'Controles e Acessórios',
        description: 'Bateria, cor do LED, zona de drift e emulação XInput',
        summary: controllerSummary,
        icon: 'controller',
        items: [
          {
            id: 'controller-settings',
            label: 'Configurar LED e zona de drift',
            sublabel: `${formatLightbarLabel(settings.controller)} · Deadzone E ${settings.controller.leftStickDeadzone}% / D ${settings.controller.rightStickDeadzone}%`,
            badge:
              settings.controller.lightbarMode === 'off'
                ? 'LED Off'
                : settings.controller.lightbarMode === 'battery'
                ? 'Bateria'
                : settings.controller.lightbarColor.toUpperCase(),
            ledColor:
              settings.controller.lightbarMode === 'off'
                ? '#334155'
                : settings.controller.lightbarMode === 'battery'
                ? '#22c55e'
                : settings.controller.lightbarColor,
            icon: 'sliders',
            onSelect: onOpenControllerSettings,
          },
          ...(bridge && !bridge.vigemInstalled && onInstallVigem
            ? [
                {
                  id: 'install-vigem-ctrl',
                  label: installingVigem
                    ? 'Instalando driver ViGEmBus...'
                    : 'Instalar driver ViGEmBus',
                  sublabel: 'Baixa e executa o instalador oficial para emular Xbox 360',
                  badge: installingVigem ? 'Instalando' : 'Ausente',
                  icon: 'shield' as SettingsIconName,
                  onSelect: onInstallVigem,
                },
              ]
            : []),
          {
            id: 'refresh-bridge-ctrl',
            label: 'Reverificar ViGEmBus e sidecar',
            sublabel: bridge?.message || 'Verificando...',
            badge: bridge?.vigemInstalled ? 'OK' : 'Pendente',
            icon: 'refresh',
            onSelect: onRefreshBridge,
          },
        ],
      },
      {
        id: 'appearance',
        label: 'Aparência e Estilo',
        description: 'Escolha o visual do launcher e desta tela de configurações',
        summary: currentTheme.label,
        icon: 'appearance',
        items: THEMES.map((t) => ({
          id: `theme-${t.id}`,
          label: t.label,
          sublabel: t.description,
          badge: settings.theme === t.id ? 'Ativo' : undefined,
          active: settings.theme === t.id,
          icon: 'palette' as SettingsIconName,
          onSelect: () => onSelectTheme(t.id),
        })),
      },
      {
        id: 'display',
        label: 'Tela e Vídeo de Abertura',
        description: 'Tela cheia, vídeo de abertura por tema e modo Ultrawide',
        summary: displaySummary,
        icon: 'display',
        items: [
          {
            id: 'fullscreen',
            label: 'Modo de exibição',
            sublabel: isFullscreen
              ? 'Voltar para modo janela (F11)'
              : 'Ativar modo tela cheia (F11)',
            badge: isFullscreen ? 'Tela cheia' : 'Janela',
            icon: 'monitor',
            onSelect: onToggleFullscreen,
          },
          {
            id: 'start-fullscreen',
            label: 'Sempre abrir em tela cheia',
            sublabel: 'Inicia o Pixelnite diretamente em tela cheia ao abrir o app',
            checked: Boolean(settings.startFullscreen),
            badge: settings.startFullscreen ? 'Ativado' : 'Desativado',
            active: Boolean(settings.startFullscreen),
            icon: 'monitor',
            onSelect: onToggleStartFullscreen,
          },
          {
            id: 'ui-sounds',
            label: 'Sons da interface',
            sublabel: 'Efeitos sonoros ao navegar, alternar abas e iniciar jogos',
            checked: settings.uiSoundsEnabled ?? true,
            badge: (settings.uiSoundsEnabled ?? true) ? 'Ativado' : 'Desativado',
            active: settings.uiSoundsEnabled ?? true,
            icon: 'sparkle',
            onSelect: onToggleUiSounds,
          },
          {
            id: 'trophy-notifications',
            label: 'Notificações de conquistas / troféus',
            sublabel: 'Exibe um card animado e som ao conquistar um troféu em jogo',
            checked: settings.trophyNotificationsEnabled ?? true,
            badge: (settings.trophyNotificationsEnabled ?? true) ? 'Ativado' : 'Desativado',
            active: settings.trophyNotificationsEnabled ?? true,
            icon: 'sparkle',
            onSelect: onToggleTrophyNotifications,
          },
          ...((settings.trophyNotificationsEnabled ?? true) && onTestTrophyNotification
            ? [
                {
                  id: 'test-trophy-notification',
                  label: 'Testar card de conquista',
                  sublabel: 'Pré-visualiza o alerta de troféu desbloqueado agora',
                  icon: 'play' as SettingsIconName,
                  onSelect: onTestTrophyNotification,
                },
              ]
            : []),
          {
            id: 'background-trailer',
            label: 'Trailer de fundo na Biblioteca',
            sublabel: 'Toca sem som atrás do jogo selecionado (Pixelnite, PS5, Steam Deck e Xbox). Usa internet',
            checked: Boolean(settings.backgroundTrailerEnabled),
            badge: settings.backgroundTrailerEnabled ? 'Ativado' : 'Desativado',
            active: Boolean(settings.backgroundTrailerEnabled),
            icon: 'film',
            onSelect: onToggleBackgroundTrailer,
          },
          {
            id: 'pick-intro',
            label: `Vídeo de abertura (${currentTheme.label})`,
            sublabel: introName
              ? `Atual: ${introName}`
              : `Escolher .mp4/.webm para ${currentTheme.label}`,
            badge: activeIntroPath ? 'Configurado' : 'Nenhum',
            icon: 'film',
            onSelect: onPickIntroVideo,
          },
          {
            id: 'cycle-intro-fit',
            label: 'Modo Ultrawide',
            sublabel: 'Alterna entre Ambient Blur, Preencher tela e Bordas pretas',
            badge: formatIntroFitLabel(settings.introVideoFit),
            icon: 'expand',
            onSelect: onCycleIntroFit,
          },
          {
            id: 'intro-volume',
            label: 'Volume do vídeo de abertura',
            sublabel: 'Ajuste de 0% a 100% em passos de 10 (clique ou aperte X/Enter e use as setas)',
            badge:
              (settings.introVideoVolume ?? 100) === 0
                ? 'Mudo (0%)'
                : `${settings.introVideoVolume ?? 100}%`,
            rangeValue: settings.introVideoVolume ?? 100,
            onRangeChange: (val) => onChangeIntroVolume(Math.max(0, Math.min(100, Math.round(val / 10) * 10))),
            icon: 'sparkle',
            onSelect: () => {
              setEditingSliderId((prev) => (prev === 'intro-volume' ? null : 'intro-volume'));
            },
          },
          ...(activeIntroPath
            ? [
                {
                  id: 'preview-intro',
                  label: 'Testar vídeo de abertura',
                  sublabel: 'Reproduz agora no modo Ultrawide escolhido',
                  icon: 'play' as SettingsIconName,
                  onSelect: onPreviewIntro,
                },
                {
                  id: 'clear-intro',
                  label: 'Remover vídeo de abertura',
                  sublabel: `Remove o vídeo configurado para ${currentTheme.label}`,
                  danger: true,
                  icon: 'trash' as SettingsIconName,
                  onSelect: onClearIntroVideo,
                },
              ]
            : []),
        ],
      },
      {
        id: 'captures',
        label: 'Capturas e Mídia',
        description: 'Prints de tela, importação de imagens e pasta de capturas',
        summary: `${capturesCount} salva${capturesCount === 1 ? '' : 's'}`,
        icon: 'captures',
        items: [
          {
            id: 'capture-screen',
            label: 'Capturar tela agora (F12)',
            sublabel: 'Salva um print na aba de Capturas (Shared)',
            icon: 'camera',
            onSelect: onCaptureScreen,
          },
          {
            id: 'import-capture',
            label: 'Importar imagem',
            sublabel: 'Adiciona uma imagem externa à galeria de capturas',
            icon: 'upload',
            onSelect: onImportCapture,
          },
          {
            id: 'open-captures-folder',
            label: 'Abrir pasta de capturas',
            sublabel: 'Abre no Explorador de Arquivos do Windows',
            badge: `${capturesCount} salva(s)`,
            icon: 'folder',
            onSelect: onOpenCapturesFolder,
          },
        ],
      },
      {
        id: 'system',
        label: 'Sistema',
        description: 'Status do launcher, drivers e sessão atual',
        summary: bridgeSummary,
        icon: 'system',
        items: [
          ...(activeGame
            ? [
                {
                  id: 'stop-game-sys',
                  label: `Encerrar ${activeGame.title}`,
                  sublabel: 'Fecha o processo do jogo em execução',
                  danger: true,
                  icon: 'stop' as SettingsIconName,
                  onSelect: onStopActiveGame,
                },
              ]
            : []),
          ...(bridge && !bridge.vigemInstalled && onInstallVigem
            ? [
                {
                  id: 'install-vigem-sys',
                  label: installingVigem
                    ? 'Instalando driver ViGEmBus...'
                    : 'Instalar driver ViGEmBus',
                  sublabel: 'Baixa e executa o instalador oficial',
                  badge: installingVigem ? 'Instalando' : 'Ausente',
                  icon: 'shield' as SettingsIconName,
                  onSelect: onInstallVigem,
                },
              ]
            : []),
          {
            id: 'refresh-bridge-sys',
            label: 'Reverificar ViGEmBus e sidecar',
            sublabel: bridge?.message || 'Verificando...',
            badge: bridge?.vigemInstalled ? 'Pronto' : 'Pendente',
            icon: 'refresh',
            onSelect: onRefreshBridge,
          },
          {
            id: 'check-updates',
            label: checkingUpdates
              ? 'Verificando atualizações...'
              : updateInfo?.hasUpdate
              ? `Atualização disponível: ${updateInfo.latestVersion}`
              : 'Verificar atualizações (GitHub)',
            sublabel: `Versão atual: v${appVersion.replace(/^v/i, '')} · GitHub Releases`,
            badge: updateInfo?.hasUpdate ? updateInfo.latestVersion : `v${appVersion.replace(/^v/i, '')}`,
            active: Boolean(updateInfo?.hasUpdate),
            icon: 'update',
            onSelect: onCheckUpdates,
          },
          {
            id: 'close-settings',
            label: 'Voltar para o launcher',
            sublabel: 'Fecha a tela de configurações',
            icon: 'home',
            onSelect: onClose,
          },
        ],
      },
    ];
  }, [
    activeGame,
    activeIntroPath,
    appVersion,
    bridge,
    capturesCount,
    checkingUpdates,
    connectedCount,
    currentTheme.label,
    fetchingAll,
    gamesCount,
    installingVigem,
    introName,
    isFullscreen,
    onAddGame,
    onCaptureScreen,
    onCheckUpdates,
    onClearIntroVideo,
    onClose,
    onChangeIntroVolume,
    onCycleIntroFit,
    onFetchAllMetadata,
    onImportCapture,
    onInstallVigem,
    onOpenCapturesFolder,
    onOpenControllerSettings,
    onOpenEmulators,
    onOpenPlugins,
    onOpenScanner,
    onOpenSteamSync,
    onOpenStoreSync,
    onPickIntroVideo,
    onPreviewIntro,
    onRefreshBridge,
    onSelectTheme,
    onStopActiveGame,
    onTestTrophyNotification,
    onToggleBackgroundTrailer,
    onToggleFullscreen,
    onToggleStartFullscreen,
    onToggleTrophyNotifications,
    onToggleUiSounds,
    settings,
    storesOverview,
    updateInfo,
  ]);

  const [activeCategoryId, setActiveCategoryId] = useState<SettingsCategoryId | null>(null);
  const [catIndex, setCatIndex] = useState(0);
  const [itemIndex, setItemIndex] = useState(0);
  const [paneFocus, setPaneFocus] = useState<'categories' | 'items'>('categories');

  const wasOpenRef = useRef(false);
  const catRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Reset state when opening Settings
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setCatIndex(0);
      setItemIndex(0);
      setPaneFocus('categories');
      setActiveCategoryId(isDrillDown ? null : 'games');
      setEditingSliderId(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, isDrillDown]);

  // If theme switches from drill-down to split-pane while open, ensure a category is active
  useEffect(() => {
    if (!isOpen) return;
    if (!isDrillDown && activeCategoryId === null) {
      const target = categories[catIndex] || categories[0];
      if (target) {
        setActiveCategoryId(target.id);
      }
    }
  }, [isOpen, isDrillDown, activeCategoryId, categories, catIndex]);

  const activeCategory = useMemo(() => {
    if (activeCategoryId) {
      return categories.find((c) => c.id === activeCategoryId) || categories[0];
    }
    return isDrillDown ? null : categories[catIndex] || categories[0];
  }, [activeCategoryId, categories, catIndex, isDrillDown]);

  // Clamp itemIndex when category item list shrinks
  useEffect(() => {
    if (!activeCategory) return;
    if (itemIndex >= activeCategory.items.length) {
      setItemIndex(Math.max(0, activeCategory.items.length - 1));
    }
  }, [activeCategory, itemIndex]);

  // Scroll focused category/item into view
  useEffect(() => {
    if (!isOpen) return;
    const el = catRefs.current[catIndex];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [isOpen, catIndex, activeCategoryId]);

  useEffect(() => {
    if (!isOpen || !activeCategory) return;
    if (isDrillDown || paneFocus === 'items') {
      const el = itemRefs.current[itemIndex];
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isOpen, isDrillDown, paneFocus, activeCategory, itemIndex]);

  const openCategory = useCallback((cat: SettingsCategoryDef, idx: number, focusItems = true) => {
    setCatIndex(idx);
    setActiveCategoryId(cat.id);
    setItemIndex(0);
    setEditingSliderId(null);
    if (focusItems) setPaneFocus('items');
  }, []);

  const navStateRef = useRef({
    categories,
    activeCategory,
    activeCategoryId,
    catIndex,
    itemIndex,
    paneFocus,
    isDrillDown,
    theme,
    editingSliderId,
    onClose,
    openCategory,
  });
  navStateRef.current = {
    categories,
    activeCategory,
    activeCategoryId,
    catIndex,
    itemIndex,
    paneFocus,
    isDrillDown,
    theme,
    editingSliderId,
    onClose,
    openCategory,
  };

  // Register unified gamepad & keyboard navigation handler
  useEffect(() => {
    if (!isOpen || !navHandlerRef) return;

    navHandlerRef.current = (action: string) => {
      const st = navStateRef.current;
      const cats = st.categories;
      const catCount = cats.length;

      // Inline slider editing mode (steps of 10)
      if (st.editingSliderId) {
        const activeList = st.activeCategory?.items || [];
        const focusedSlider = activeList.find((it) => it.id === st.editingSliderId);
        if (focusedSlider && typeof focusedSlider.rangeValue === 'number' && focusedSlider.onRangeChange) {
          if (action === 'right' || action === 'up') {
            focusedSlider.onRangeChange(Math.min(100, Math.round((focusedSlider.rangeValue + 10) / 10) * 10));
            return;
          }
          if (action === 'left' || action === 'down') {
            focusedSlider.onRangeChange(Math.max(0, Math.round((focusedSlider.rangeValue - 10) / 10) * 10));
            return;
          }
          if (action === 'confirm' || action === 'back') {
            setEditingSliderId(null);
            return;
          }
        } else {
          setEditingSliderId(null);
        }
      }

      // Drill-down themes (PS5, PS4)
      if (st.isDrillDown) {
        if (!st.activeCategory) {
          if (action === 'down') setCatIndex((i) => (i + 1) % catCount);
          else if (action === 'up') setCatIndex((i) => (i - 1 + catCount) % catCount);
          else if (action === 'confirm' || action === 'right') {
            const target = cats[st.catIndex];
            if (target) st.openCategory(target, st.catIndex, true);
          } else if (action === 'back') {
            st.onClose();
          }
          return;
        }

        const items = st.activeCategory.items;
        const itemCount = items.length;
        if (action === 'down' && itemCount > 0) {
          setItemIndex((i) => (i + 1) % itemCount);
        } else if (action === 'up' && itemCount > 0) {
          setItemIndex((i) => (i - 1 + itemCount) % itemCount);
        } else if (action === 'confirm' && itemCount > 0) {
          items[st.itemIndex]?.onSelect();
        } else if (action === 'back' || action === 'left') {
          setActiveCategoryId(null);
          setItemIndex(0);
        } else if (action === 'prev_tab' || action === 'next_tab') {
          const delta = action === 'next_tab' ? 1 : -1;
          const currIdx = Math.max(0, cats.findIndex((c) => c.id === st.activeCategory?.id));
          const nextIdx = (currIdx + delta + catCount) % catCount;
          st.openCategory(cats[nextIdx], nextIdx, true);
        }
        return;
      }

      // Split-pane themes (Xbox 2-col tile grid, Pixelnite list)
      const activeCat = st.activeCategory || cats[st.catIndex] || cats[0];
      const items = activeCat ? activeCat.items : [];
      const itemCount = items.length;
      const isXboxGrid = st.theme === 'xbox';

      if (action === 'prev_tab' || action === 'next_tab') {
        const delta = action === 'next_tab' ? 1 : -1;
        const nextIdx = (st.catIndex + delta + catCount) % catCount;
        st.openCategory(cats[nextIdx], nextIdx, st.paneFocus === 'items');
        return;
      }

      if (st.paneFocus === 'categories') {
        if (action === 'down') {
          const nextIdx = (st.catIndex + 1) % catCount;
          st.openCategory(cats[nextIdx], nextIdx, false);
        } else if (action === 'up') {
          const nextIdx = (st.catIndex - 1 + catCount) % catCount;
          st.openCategory(cats[nextIdx], nextIdx, false);
        } else if (action === 'right' || action === 'confirm') {
          setPaneFocus('items');
        } else if (action === 'back') {
          st.onClose();
        }
        return;
      }

      // paneFocus === 'items'
      if (action === 'back') {
        setPaneFocus('categories');
        return;
      }

      if (action === 'confirm' && itemCount > 0) {
        items[st.itemIndex]?.onSelect();
        return;
      }

      if (isXboxGrid) {
        if (action === 'right' && itemCount > 0) {
          setItemIndex((i) => Math.min(itemCount - 1, i + 1));
        } else if (action === 'left') {
          if (st.itemIndex % 2 === 0) setPaneFocus('categories');
          else setItemIndex((i) => Math.max(0, i - 1));
        } else if (action === 'down' && itemCount > 0) {
          setItemIndex((i) => (i + 2 < itemCount ? i + 2 : i));
        } else if (action === 'up' && itemCount > 0) {
          setItemIndex((i) => (i - 2 >= 0 ? i - 2 : i));
        }
      } else {
        if (action === 'down' && itemCount > 0) {
          setItemIndex((i) => (i + 1) % itemCount);
        } else if (action === 'up' && itemCount > 0) {
          setItemIndex((i) => (i - 1 + itemCount) % itemCount);
        } else if (action === 'left') {
          setPaneFocus('categories');
        }
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [isOpen, navHandlerRef]);

  if (!isOpen) return null;

  const renderTelemetryBlock = () => {
    if (controllers.length > 0) {
      return (
        <div className="settings-telemetry-grid">
          {controllers.map((ctrl, idx) => {
            const width =
              ctrl.batteryPercent >= 0 ? Math.max(4, Math.min(100, ctrl.batteryPercent)) : 0;
            const colorClass = batteryColorClass(ctrl.batteryPercent, ctrl.isWired);
            return (
              <div key={`${ctrl.kind}-${idx}-${ctrl.name}`} className="controller-card settings-ctrl-card">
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
      );
    }

    if (fallbackControllers.length > 0) {
      return (
        <div className="settings-telemetry-grid">
          {fallbackControllers.map((c) => (
            <div key={c.index} className="controller-card settings-ctrl-card">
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
      );
    }

    return (
      <p className="home-empty settings-empty-box">
        Nenhum controle conectado no momento. Conecte um DualShock 4 ou controle Xbox para ver a bateria em tempo real.
      </p>
    );
  };

  const renderSliderControl = (item: SettingsOptionItem) => {
    if (typeof item.rangeValue !== 'number' || !item.onRangeChange) return null;
    const isEditing = editingSliderId === item.id;
    const val = Math.max(0, Math.min(100, Math.round(item.rangeValue / 10) * 10));
    return (
      <div
        className={`hm-slider-group ${isEditing ? 'is-editing' : ''}`}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="hm-slider-step"
          aria-label={`Diminuir ${item.label}`}
          onClick={() => item.onRangeChange?.(Math.max(0, val - 10))}
        >
          −
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={10}
          value={val}
          className="hm-inline-slider"
          style={{ ['--slider-pct' as string]: `${val}%` }}
          aria-label={item.label}
          onChange={(e) => item.onRangeChange?.(Number(e.target.value))}
        />
        <button
          type="button"
          className="hm-slider-step"
          aria-label={`Aumentar ${item.label}`}
          onClick={() => item.onRangeChange?.(Math.min(100, val + 10))}
        >
          +
        </button>
      </div>
    );
  };

  const renderBadge = (item: SettingsOptionItem) => {
    if (!item.badge) return null;
    const isVigemItem = item.id === 'refresh-bridge-sys' || item.id === 'refresh-bridge-ctrl';
    const vigemOnline = Boolean(bridge?.vigemInstalled || bridge?.mode === 'emulating');
    const stateClass = isVigemItem
      ? vigemOnline
        ? 'is-online'
        : 'is-offline'
      : item.active
      ? 'is-active'
      : '';
    return (
      <span className={`settings-badge ${stateClass}`}>
        {isVigemItem ? (
          <span className={`settings-status-dot ${vigemOnline ? 'is-online' : 'is-offline'}`} />
        ) : (
          item.active && <SettingsIcon name="check" className="settings-badge-check" />
        )}
        {item.badge}
      </span>
    );
  };

  const renderSystemSummary = () => {
    const vigemOnline = Boolean(bridge?.vigemInstalled || bridge?.mode === 'emulating');
    return (
      <div className="settings-sys-grid">
        <div className="settings-sys-stat">
          <span>Visual ativo</span>
          <strong>{currentTheme.label}</strong>
        </div>
        <div className="settings-sys-stat">
          <span>Jogos</span>
          <strong>{gamesCount}</strong>
        </div>
        <div className="settings-sys-stat">
          <span>Capturas</span>
          <strong>{capturesCount}</strong>
        </div>
        <div className="settings-sys-stat">
          <span>Exibição</span>
          <strong>{isFullscreen ? 'Tela cheia' : 'Janela'}</strong>
        </div>
        <div className={`settings-sys-stat wide ${vigemOnline ? 'is-online' : 'is-offline'}`}>
          <span>Driver ViGEmBus &amp; Sidecar</span>
          <strong className="settings-vigem-status">
            <span className={`settings-status-dot ${vigemOnline ? 'is-online' : 'is-offline'}`} />
            {bridge?.mode === 'emulating'
              ? 'XInput emulando'
              : bridge?.vigemInstalled
              ? 'ViGEmBus pronto'
              : 'ViGEmBus ausente'}
          </strong>
          {bridge?.message && <small>{bridge.message}</small>}
        </div>
      </div>
    );
  };

  const renderCategoryContextPanel = (cat: SettingsCategoryDef, focusedItem?: SettingsOptionItem) => {
    const showTelemetry = cat.id === 'controller';
    const showSysSummary = cat.id === 'system';

    return (
      <div className="settings-context-panel">
        {focusedItem && (
          <div className="settings-focus-preview">
            <div className="settings-focus-preview-icon">
              <SettingsIcon name={focusedItem.icon} />
            </div>
            <h3>{focusedItem.label}</h3>
            {focusedItem.sublabel && <p>{focusedItem.sublabel}</p>}
            {focusedItem.ledColor && (
              <div className="settings-led-preview-row">
                <span
                  className="settings-led-dot lg"
                  style={{
                    backgroundColor: focusedItem.ledColor,
                    boxShadow:
                      settings.controller.lightbarMode === 'off'
                        ? 'none'
                        : `0 0 12px ${focusedItem.ledColor}`,
                  }}
                />
                <span>{formatLightbarLabel(settings.controller)}</span>
              </div>
            )}
          </div>
        )}

        {showTelemetry && (
          <div className="settings-context-block">
            <h4 className="settings-block-title">Controles &amp; Bateria</h4>
            {renderTelemetryBlock()}
          </div>
        )}

        {showSysSummary && (
          <div className="settings-context-block">
            <h4 className="settings-block-title">Resumo do Sistema</h4>
            {renderSystemSummary()}
          </div>
        )}

        {cat.id === 'appearance' && (
          <div className="settings-context-block">
            <h4 className="settings-block-title">Prévia Instantânea</h4>
            <p className="settings-context-note">
              Ao selecionar um tema, tanto o launcher quanto esta tela de configurações mudam imediatamente para combinar com o sistema escolhido.
            </p>
          </div>
        )}
      </div>
    );
  };

  const renderRunningBanner = () =>
    activeGame ? (
      <div className="settings-running-banner">
        <span className="settings-running-dot" />
        <span className="settings-running-text">
          Em execução: <strong>{activeGame.title}</strong>
        </span>
        <button type="button" className="settings-running-stop" onClick={onStopActiveGame}>
          Encerrar
        </button>
      </div>
    ) : null;

  const renderFooterPrompts = (drillDownLevel: 'root' | 'sub' | 'split') => {
    if (!showShortcuts) return null;
    return (
      <footer className="settings-prompts">
        {drillDownLevel === 'split' ? (
          <>
            <PromptItem mode={inputMode} action="dpad" label="Navegar" />
            <PromptItem mode={inputMode} action="shoulders" label="Categorias" />
            <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
            <PromptItem
              mode={inputMode}
              action="back"
              label={paneFocus === 'items' ? 'Categorias' : 'Fechar'}
            />
          </>
        ) : (
          <>
            <PromptItem mode={inputMode} action="dpad-ud" label="Mover" />
            {drillDownLevel === 'sub' && (
              <PromptItem mode={inputMode} action="shoulders" label="Categoria" />
            )}
            <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
            <PromptItem
              mode={inputMode}
              action="back"
              label={drillDownLevel === 'sub' ? 'Voltar' : 'Fechar'}
            />
          </>
        )}
      </footer>
    );
  };

  // =========================================================================
  // 1. PlayStation 5 Layout (faithful to arqu/PS5/configs.png)
  // =========================================================================
  if (theme === 'ps5') {
    const thumbHeightPct = Math.max(16, 100 / Math.max(1, categories.length));
    const thumbTopPct =
      categories.length > 1
        ? (catIndex / (categories.length - 1)) * (100 - thumbHeightPct)
        : 0;
    const subThumbHeightPct = activeCategory
      ? Math.max(20, 100 / Math.max(1, activeCategory.items.length))
      : 100;
    const subThumbTopPct =
      activeCategory && activeCategory.items.length > 1
        ? (itemIndex / (activeCategory.items.length - 1)) * (100 - subThumbHeightPct)
        : 0;

    return (
      <div className="settings-screen settings-theme-ps5" role="dialog" aria-modal="true" aria-label="Configurações">
        <div className="ps5-cfg-backdrop" aria-hidden="true" />

        <header className="ps5-cfg-header">
          <div className="ps5-cfg-header-left">
            {activeCategory ? (
              <div className="ps5-cfg-breadcrumb">
                <button
                  type="button"
                  className="ps5-cfg-back-btn"
                  onClick={() => {
                    setActiveCategoryId(null);
                    setItemIndex(0);
                  }}
                >
                  <SettingsIcon name="back" />
                  <span>Configurações</span>
                </button>
                <h1 className="ps5-cfg-title">{activeCategory.label}</h1>
              </div>
            ) : (
              <h1 className="ps5-cfg-title">Configurações</h1>
            )}
          </div>

          <div className="ps5-cfg-header-right">
            {renderRunningBanner()}
            <span className="ps5-cfg-clock">{clockText}</span>
            <button
              type="button"
              className="ps5-cfg-close-btn"
              onClick={onClose}
              aria-label="Fechar configurações"
              title="Fechar (Esc / B)"
            >
              <SettingsIcon name="close" />
            </button>
          </div>
        </header>

        <div className="ps5-cfg-body">
          {!activeCategory ? (
            <div className="ps5-cfg-root-wrap">
              <div className="ps5-cfg-list" role="menu" aria-label="Categorias de configuração">
                {categories.map((cat, idx) => {
                  const focused = showShortcuts && idx === catIndex;
                  return (
                    <button
                      key={cat.id}
                      ref={(el) => {
                        catRefs.current[idx] = el;
                      }}
                      type="button"
                      role="menuitem"
                      className={`ps5-cfg-row ${focused ? 'focused' : ''}`}
                      onClick={() => openCategory(cat, idx, true)}
                    >
                      <span className="ps5-cfg-row-icon">
                        <SettingsIcon name={cat.icon} />
                      </span>
                      <span className="ps5-cfg-row-label">{cat.label}</span>
                      <span className="ps5-cfg-row-summary">{cat.summary}</span>
                    </button>
                  );
                })}
              </div>
              <div className="ps5-cfg-rail" aria-hidden="true">
                <div
                  className="ps5-cfg-rail-thumb"
                  style={{ height: `${thumbHeightPct}%`, top: `${thumbTopPct}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="ps5-cfg-sub-layout">
              <div className="ps5-cfg-sub-list-wrap">
                <div className="ps5-cfg-list" role="menu" aria-label={activeCategory.label}>
                  {activeCategory.items.map((item, idx) => {
                    const focused = showShortcuts && idx === itemIndex;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                        type="button"
                        role="menuitem"
                        className={`ps5-cfg-row ps5-cfg-sub-row ${focused ? 'focused' : ''} ${
                          item.danger ? 'danger' : ''
                        } ${item.active ? 'active' : ''}`}
                        onClick={() => {
                          setItemIndex(idx);
                          item.onSelect();
                        }}
                      >
                        <span className="ps5-cfg-row-icon">
                          <SettingsIcon name={item.icon} />
                        </span>
                        <span className="ps5-cfg-row-text">
                          <span className="ps5-cfg-row-label">{item.label}</span>
                          {item.sublabel && (
                            <span className="ps5-cfg-row-sublabel">{item.sublabel}</span>
                          )}
                        </span>
                        <span className="ps5-cfg-row-end">
                          {item.ledColor && (
                            <span
                              className="settings-led-dot"
                              style={{
                                backgroundColor: item.ledColor,
                                boxShadow:
                                  settings.controller.lightbarMode === 'off'
                                    ? 'none'
                                    : `0 0 8px ${item.ledColor}`,
                              }}
                            />
                          )}
                          {typeof item.checked === 'boolean' && (
                            <span
                              className={`settings-checkbox ${item.checked ? 'is-checked' : ''}`}
                              aria-hidden="true"
                            >
                              {item.checked && <SettingsIcon name="check" className="settings-checkbox-icon" />}
                            </span>
                          )}
                          {renderSliderControl(item)}
                          {renderBadge(item)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="ps5-cfg-rail" aria-hidden="true">
                  <div
                    className="ps5-cfg-rail-thumb"
                    style={{ height: `${subThumbHeightPct}%`, top: `${subThumbTopPct}%` }}
                  />
                </div>
              </div>

              <aside className="ps5-cfg-detail-pane">
                {renderCategoryContextPanel(activeCategory, activeCategory.items[itemIndex])}
              </aside>
            </div>
          )}
        </div>

        {renderFooterPrompts(activeCategory ? 'sub' : 'root')}
      </div>
    );
  }

  // =========================================================================
  // 2. PlayStation 4 Layout (faithful to arqu/ps4/opcoes.png)
  // =========================================================================
  if (theme === 'ps4') {
    const thumbHeightPct = Math.max(16, 100 / Math.max(1, categories.length));
    const thumbTopPct =
      categories.length > 1
        ? (catIndex / (categories.length - 1)) * (100 - thumbHeightPct)
        : 0;
    const subThumbHeightPct = activeCategory
      ? Math.max(20, 100 / Math.max(1, activeCategory.items.length))
      : 100;
    const subThumbTopPct =
      activeCategory && activeCategory.items.length > 1
        ? (itemIndex / (activeCategory.items.length - 1)) * (100 - subThumbHeightPct)
        : 0;

    return (
      <div className="settings-screen settings-theme-ps4" role="dialog" aria-modal="true" aria-label="Configurações">
        <div className="ps4-cfg-wave" aria-hidden="true" />

        <header className="ps4-cfg-header">
          <div className="ps4-cfg-header-left">
            {activeCategory ? (
              <div className="ps4-cfg-breadcrumb">
                <button
                  type="button"
                  className="ps4-cfg-back-btn"
                  onClick={() => {
                    setActiveCategoryId(null);
                    setItemIndex(0);
                  }}
                >
                  <SettingsIcon name="back" />
                  <span>Configurações</span>
                </button>
                <span className="ps4-cfg-sep" aria-hidden="true">›</span>
                <h1>{activeCategory.label}</h1>
              </div>
            ) : (
              <h1>Configurações</h1>
            )}
          </div>
          <div className="ps4-cfg-header-right">
            {renderRunningBanner()}
            <span className="ps4-cfg-clock">{clockText}</span>
            <button
              type="button"
              className="ps4-cfg-close-btn"
              onClick={onClose}
              aria-label="Fechar configurações"
            >
              <SettingsIcon name="close" />
            </button>
          </div>
        </header>

        <div className="ps4-cfg-body">
          {!activeCategory ? (
            <div className="ps4-cfg-root-wrap">
              <div className="ps4-cfg-list" role="menu" aria-label="Categorias de configuração">
                {categories.map((cat, idx) => {
                  const focused = showShortcuts && idx === catIndex;
                  return (
                    <button
                      key={cat.id}
                      ref={(el) => {
                        catRefs.current[idx] = el;
                      }}
                      type="button"
                      role="menuitem"
                      className={`ps4-cfg-row ${focused ? 'focused' : ''}`}
                      onClick={() => openCategory(cat, idx, true)}
                    >
                      <span className="ps4-cfg-icon">
                        <SettingsIcon name={cat.icon} />
                      </span>
                      <span className="ps4-cfg-row-label">{cat.label}</span>
                      <span className="ps4-cfg-row-summary">{cat.summary}</span>
                    </button>
                  );
                })}
              </div>
              <div className="ps4-cfg-rail" aria-hidden="true">
                <div
                  className="ps4-cfg-rail-thumb"
                  style={{ height: `${thumbHeightPct}%`, top: `${thumbTopPct}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="ps4-cfg-sub-layout">
              <div className="ps4-cfg-sub-list-wrap">
                <div className="ps4-cfg-list" role="menu" aria-label={activeCategory.label}>
                  {activeCategory.items.map((item, idx) => {
                    const focused = showShortcuts && idx === itemIndex;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                        type="button"
                        role="menuitem"
                        className={`ps4-cfg-row ps4-cfg-sub-row ${focused ? 'focused' : ''} ${
                          item.danger ? 'danger' : ''
                        } ${item.active ? 'active' : ''}`}
                        onClick={() => {
                          setItemIndex(idx);
                          item.onSelect();
                        }}
                      >
                        <span className="ps4-cfg-icon">
                          <SettingsIcon name={item.icon} />
                        </span>
                        <span className="ps4-cfg-row-text">
                          <strong>{item.label}</strong>
                          {item.sublabel && <small>{item.sublabel}</small>}
                        </span>
                        <span className="ps5-cfg-row-end">
                          {item.ledColor && (
                            <span
                              className="settings-led-dot"
                              style={{
                                backgroundColor: item.ledColor,
                                boxShadow:
                                  settings.controller.lightbarMode === 'off'
                                    ? 'none'
                                    : `0 0 8px ${item.ledColor}`,
                              }}
                            />
                          )}
                          {typeof item.checked === 'boolean' && (
                            <span
                              className={`settings-checkbox ${item.checked ? 'is-checked' : ''}`}
                              aria-hidden="true"
                            >
                              {item.checked && <SettingsIcon name="check" className="settings-checkbox-icon" />}
                            </span>
                          )}
                          {renderSliderControl(item)}
                          {renderBadge(item)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="ps4-cfg-rail" aria-hidden="true">
                  <div
                    className="ps4-cfg-rail-thumb"
                    style={{ height: `${subThumbHeightPct}%`, top: `${subThumbTopPct}%` }}
                  />
                </div>
              </div>

              <aside className="ps4-cfg-detail-pane">
                {renderCategoryContextPanel(activeCategory, activeCategory.items[itemIndex])}
              </aside>
            </div>
          )}
        </div>

        <footer className="ps4-footer-bar">
          {showShortcuts ? (
            <div className="ps4-footer-prompts">
              <PromptItem mode={inputMode} action="confirm" label="Entrar" />
              <PromptItem
                mode={inputMode}
                action="back"
                label={activeCategory ? 'Voltar' : 'Fechar'}
              />
              {activeCategory && (
                <PromptItem mode={inputMode} action="shoulders" label="Categoria" />
              )}
            </div>
          ) : (
            <div />
          )}
          <div className="ps4-footer-user">
            <img src={ondaPixelLogo} alt="Onda Pixel" />
            <span>Onda Pixel</span>
          </div>
        </footer>
      </div>
    );
  }

  // =========================================================================
  // 2.5 Steam Deck Layout (faithful to arqu/steamdeck/opcoesdojogo.png)
  // =========================================================================
  if (theme === 'steamdeck') {
    const currentCat = activeCategory || categories[0];

    return (
      <div className="settings-screen settings-theme-steamdeck" role="dialog" aria-modal="true" aria-label="Configurações Steam Deck">
        <div className="sd-cfg-layout">
          <nav className="sd-cfg-rail" aria-label="Categorias de configuração">
            <div className="sd-cfg-rail-head">
              <span>CONFIGURAÇÕES</span>
              <button
                type="button"
                className="sd-cfg-close-btn"
                onClick={onClose}
                aria-label="Fechar configurações"
              >
                <SettingsIcon name="close" />
              </button>
            </div>
            {categories.map((cat, idx) => {
              const selected = cat.id === currentCat.id;
              const focused = showShortcuts && selected && paneFocus === 'categories';
              return (
                <button
                  key={cat.id}
                  ref={(el) => {
                    catRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`sd-cfg-cat ${selected ? 'selected' : ''} ${focused ? 'focused' : ''}`}
                  onClick={() => openCategory(cat, idx, false)}
                >
                  <SettingsIcon name={cat.icon} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
            <div className="sd-cfg-rail-foot">
              <span className="sd-cfg-clock">{clockText}</span>
              {connectedCount > 0 && (
                <small>
                  {controllers[0]
                    ? `${controllers[0].isCharging ? '⚡ ' : ''}${controllers[0].batteryLabel}`
                    : `${connectedCount} controle(s)`}
                </small>
              )}
            </div>
          </nav>

          <section className="sd-cfg-content">
            <header className="sd-cfg-content-head">
              <div>
                <h1>{currentCat.label}</h1>
                <p>{currentCat.description}</p>
              </div>
              {renderRunningBanner()}
            </header>

            {currentCat.id === 'controller' && (
              <div className="sd-cfg-extra">{renderTelemetryBlock()}</div>
            )}

            {currentCat.id === 'system' && (
              <div className="sd-cfg-extra">{renderSystemSummary()}</div>
            )}

            <div className="sd-cfg-rows">
              {currentCat.items.map((item, idx) => {
                const focused = showShortcuts && paneFocus === 'items' && idx === itemIndex;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`sd-cfg-row ${focused ? 'focused' : ''} ${
                      item.active ? 'active' : ''
                    } ${item.danger ? 'danger' : ''}`}
                    onClick={() => {
                      setPaneFocus('items');
                      setItemIndex(idx);
                      item.onSelect();
                    }}
                  >
                    <span className="sd-cfg-row-icon">
                      <SettingsIcon name={item.icon} />
                    </span>
                    <span className="sd-cfg-row-text">
                      <strong>{item.label}</strong>
                      {item.sublabel && <small>{item.sublabel}</small>}
                    </span>
                    <span className="ps5-cfg-row-end">
                      {item.ledColor && (
                        <span
                          className="settings-led-dot"
                          style={{
                            backgroundColor: item.ledColor,
                            boxShadow:
                              settings.controller.lightbarMode === 'off'
                                ? 'none'
                                : `0 0 8px ${item.ledColor}`,
                          }}
                        />
                      )}
                      {typeof item.checked === 'boolean' && (
                        <span
                          className={`settings-checkbox ${item.checked ? 'is-checked' : ''}`}
                          aria-hidden="true"
                        >
                          {item.checked && <SettingsIcon name="check" className="settings-checkbox-icon" />}
                        </span>
                      )}
                      {renderSliderControl(item)}
                      {renderBadge(item)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="sd-bottom-bar">
          <button type="button" className="sd-steam-btn" onClick={onClose}>
            <span className="sd-steam-pill">PIXEL</span>
            <span>FECHAR</span>
          </button>
          {showShortcuts && (
            <div className="sd-bottom-prompts">
              <PromptItem mode={inputMode} action="dpad" label="Navegar" />
              <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
              <PromptItem mode={inputMode} action="back" label="Voltar" />
            </div>
          )}
        </footer>
      </div>
    );
  }

  // =========================================================================
  // 2.75 Nintendo Switch Layout (faithful to arqu/nitendoswitch/)
  // =========================================================================
  if (theme === 'switch') {
    const currentCat = activeCategory || categories[0];

    return (
      <div
        className="settings-screen settings-theme-switch"
        role="dialog"
        aria-modal="true"
        aria-label="Configurações do Sistema"
      >
        <header className="sw-sub-header">
          <div className="sw-sub-title">
            <SettingsIcon name="system" />
            <h1>Configurações do Sistema</h1>
          </div>
          <div className="sw-sub-actions">
            {renderRunningBanner()}
            <span className="sw-clock">{clockText}</span>
            <button
              type="button"
              className="sw-lr-btn"
              onClick={onClose}
              aria-label="Fechar configurações"
            >
              Fechar
            </button>
          </div>
        </header>

        <div className="sw-profile-layout sw-cfg-layout">
          <nav className="sw-profile-nav" aria-label="Categorias">
            {categories.map((cat, idx) => {
              const selected = cat.id === currentCat.id;
              const focused = showShortcuts && selected && paneFocus === 'categories';
              return (
                <button
                  key={cat.id}
                  ref={(el) => {
                    catRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`sw-side-item ${selected ? 'active' : ''} ${focused ? 'focused' : ''}`}
                  onClick={() => openCategory(cat, idx, false)}
                >
                  <SettingsIcon name={cat.icon} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </nav>

          <section className="sw-cfg-content">
            <div className="sw-cfg-head">
              <h2>{currentCat.label}</h2>
              <p>{currentCat.description}</p>
            </div>

            {currentCat.id === 'controller' && (
              <div className="sw-cfg-extra">{renderTelemetryBlock()}</div>
            )}

            {currentCat.id === 'system' && (
              <div className="sw-cfg-extra">{renderSystemSummary()}</div>
            )}

            <div className="sw-cfg-list">
              {currentCat.items.map((item, idx) => {
                const focused = showShortcuts && paneFocus === 'items' && idx === itemIndex;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`sw-cfg-row ${focused ? 'focused' : ''} ${
                      item.active ? 'active' : ''
                    } ${item.danger ? 'danger' : ''}`}
                    onClick={() => {
                      setPaneFocus('items');
                      setItemIndex(idx);
                      item.onSelect();
                    }}
                  >
                    <span className="sw-cfg-row-icon">
                      <SettingsIcon name={item.icon} />
                    </span>
                    <span className="sw-cfg-row-text">
                      <strong>{item.label}</strong>
                      {item.sublabel && <small>{item.sublabel}</small>}
                    </span>
                    <span className="ps5-cfg-row-end">
                      {item.ledColor && (
                        <span
                          className="settings-led-dot"
                          style={{
                            backgroundColor: item.ledColor,
                            boxShadow:
                              settings.controller.lightbarMode === 'off'
                                ? 'none'
                                : `0 0 8px ${item.ledColor}`,
                          }}
                        />
                      )}
                      {typeof item.checked === 'boolean' && (
                        <span
                          className={`settings-checkbox ${item.checked ? 'is-checked' : ''}`}
                          aria-hidden="true"
                        >
                          {item.checked && <SettingsIcon name="check" className="settings-checkbox-icon" />}
                        </span>
                      )}
                      {renderSliderControl(item)}
                      {renderBadge(item)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {showShortcuts && (
          <footer className="sw-bottom-bar">
            <div />
            <div className="sw-prompts">
              <span className="sw-prompt"><kbd>B</kbd> Voltar</span>
              <span className="sw-prompt"><kbd>A</kbd> OK</span>
            </div>
          </footer>
        )}
      </div>
    );
  }

  // =========================================================================
  // 3. Xbox Layout (Carbon 2-column split with Metro tile grid)
  // =========================================================================
  if (theme === 'xbox') {
    const currentCat = activeCategory || categories[0];

    return (
      <div className="settings-screen settings-theme-xbox" role="dialog" aria-modal="true" aria-label="Configurações">
        <header className="xbox-cfg-header">
          <div className="xbox-cfg-header-left">
            <span className="xbox-cfg-eyebrow">SISTEMA</span>
            <h1>Configurações</h1>
          </div>
          <div className="xbox-cfg-header-right">
            {renderRunningBanner()}
            {connectedCount > 0 && (
              <span className="xbox-cfg-chip">
                {controllers[0]
                  ? `${controllers[0].isCharging ? '⚡ ' : ''}${controllers[0].batteryLabel}`
                  : `${connectedCount} controle(s)`}
              </span>
            )}
            <span className="xbox-cfg-clock">{clockText}</span>
            <button
              type="button"
              className="xbox-cfg-close-btn"
              onClick={onClose}
              aria-label="Fechar configurações"
            >
              <SettingsIcon name="close" />
            </button>
          </div>
        </header>

        <div className="xbox-cfg-layout">
          <nav className="xbox-cfg-rail" aria-label="Categorias">
            {categories.map((cat, idx) => {
              const selected = cat.id === currentCat.id;
              const focused = showShortcuts && selected && paneFocus === 'categories';
              return (
                <button
                  key={cat.id}
                  ref={(el) => {
                    catRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`xbox-cfg-cat ${selected ? 'selected' : ''} ${focused ? 'focused' : ''}`}
                  onClick={() => openCategory(cat, idx, false)}
                >
                  <SettingsIcon name={cat.icon} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </nav>

          <section className="xbox-cfg-content">
            <div className="xbox-cfg-content-head">
              <h2>{currentCat.label}</h2>
              <p>{currentCat.description}</p>
            </div>

            {currentCat.id === 'controller' && (
              <div className="xbox-cfg-extra">{renderTelemetryBlock()}</div>
            )}

            {currentCat.id === 'system' && (
              <div className="xbox-cfg-extra">{renderSystemSummary()}</div>
            )}

            <div className="xbox-cfg-tile-grid">
              {currentCat.items.map((item, idx) => {
                const focused = showShortcuts && paneFocus === 'items' && idx === itemIndex;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`xbox-cfg-tile ${focused ? 'focused' : ''} ${
                      item.active ? 'active' : ''
                    } ${item.danger ? 'danger' : ''}`}
                    onClick={() => {
                      setPaneFocus('items');
                      setItemIndex(idx);
                      item.onSelect();
                    }}
                  >
                    <div className="xbox-cfg-tile-top">
                      <span className="xbox-cfg-tile-icon">
                        <SettingsIcon name={item.icon} />
                      </span>
                      <span className="ps5-cfg-row-end">
                        {item.ledColor && (
                          <span
                            className="settings-led-dot"
                            style={{
                              backgroundColor: item.ledColor,
                              boxShadow:
                                settings.controller.lightbarMode === 'off'
                                  ? 'none'
                                  : `0 0 8px ${item.ledColor}`,
                            }}
                          />
                        )}
                        {typeof item.checked === 'boolean' && (
                          <span
                            className={`settings-checkbox ${item.checked ? 'is-checked' : ''}`}
                            aria-hidden="true"
                          >
                            {item.checked && <SettingsIcon name="check" className="settings-checkbox-icon" />}
                          </span>
                        )}
                        {renderSliderControl(item)}
                        {renderBadge(item)}
                      </span>
                    </div>
                    <strong>{item.label}</strong>
                    {item.sublabel && <small>{item.sublabel}</small>}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {renderFooterPrompts('split')}
      </div>
    );
  }

  // =========================================================================
  // 4. Pixelnite / Onda Pixel Default Layout (Centered glass desktop hub)
  // =========================================================================
  const currentCat = activeCategory || categories[0];

  return (
    <div
      className="settings-screen settings-theme-pixelnite"
      role="dialog"
      aria-modal="true"
      aria-label="Configurações"
      onClick={onClose}
    >
      <div className="nx-cfg-modal" onClick={(e) => e.stopPropagation()}>
        <aside className="nx-cfg-sidebar">
          <div className="nx-cfg-brand">
            <h2>Configurações</h2>
            <span>Onda Pixel</span>
          </div>

          <nav className="nx-cfg-nav" aria-label="Categorias">
            {categories.map((cat, idx) => {
              const selected = cat.id === currentCat.id;
              const focused = showShortcuts && selected && paneFocus === 'categories';
              return (
                <button
                  key={cat.id}
                  ref={(el) => {
                    catRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`nx-cfg-cat ${selected ? 'selected' : ''} ${focused ? 'focused' : ''}`}
                  onClick={() => openCategory(cat, idx, false)}
                >
                  <SettingsIcon name={cat.icon} />
                  <span className="nx-cfg-cat-label">{cat.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="nx-cfg-sidebar-foot">
            <span className={`nx-cfg-foot-dot ${connectedCount > 0 ? 'ok' : ''}`} />
            <span>
              {controllers[0]
                ? `${controllers[0].name} · ${controllers[0].batteryLabel}`
                : connectedCount > 0
                ? `${connectedCount} controle(s)`
                : 'Teclado / Mouse'}
            </span>
          </div>
        </aside>

        <section className="nx-cfg-main">
          <header className="nx-cfg-main-head">
            <div>
              <h1>{currentCat.label}</h1>
              <p>{currentCat.description}</p>
            </div>
            <div className="nx-cfg-main-head-right">
              {renderRunningBanner()}
              <button
                type="button"
                className="nx-cfg-close-btn"
                onClick={onClose}
                aria-label="Fechar configurações"
                title="Fechar (Esc / Home)"
              >
                <SettingsIcon name="close" />
              </button>
            </div>
          </header>

          <div className="nx-cfg-main-body">
            {currentCat.id === 'controller' && (
              <div className="nx-cfg-extra">{renderTelemetryBlock()}</div>
            )}

            {currentCat.id === 'system' && (
              <div className="nx-cfg-extra">{renderSystemSummary()}</div>
            )}

            <div className="nx-cfg-items">
              {currentCat.items.map((item, idx) => {
                const focused = showShortcuts && paneFocus === 'items' && idx === itemIndex;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`nx-cfg-item ${focused ? 'focused' : ''} ${
                      item.active ? 'active' : ''
                    } ${item.danger ? 'danger' : ''}`}
                    onClick={() => {
                      setPaneFocus('items');
                      setItemIndex(idx);
                      item.onSelect();
                    }}
                  >
                    <span className="nx-cfg-item-icon">
                      <SettingsIcon name={item.icon} />
                    </span>
                    <span className="nx-cfg-item-text">
                      <strong>{item.label}</strong>
                      {item.sublabel && <small>{item.sublabel}</small>}
                    </span>
                    <span className="ps5-cfg-row-end">
                      {item.ledColor && (
                        <span
                          className="settings-led-dot"
                          style={{
                            backgroundColor: item.ledColor,
                            boxShadow:
                              settings.controller.lightbarMode === 'off'
                                ? 'none'
                                : `0 0 8px ${item.ledColor}`,
                          }}
                        />
                      )}
                      {typeof item.checked === 'boolean' && (
                        <span
                          className={`settings-checkbox ${item.checked ? 'is-checked' : ''}`}
                          aria-hidden="true"
                        >
                          {item.checked && <SettingsIcon name="check" className="settings-checkbox-icon" />}
                        </span>
                      )}
                      {renderSliderControl(item)}
                      {renderBadge(item)}
                      {typeof item.rangeValue !== 'number' && (
                        <SettingsIcon name="chevron" className="nx-cfg-item-chevron" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {renderFooterPrompts('split')}
        </section>
      </div>
    </div>
  );
};
