import React, { useEffect, useMemo, useRef, useState } from 'react';
import appIcon from '../assets/images/app-icon.png';
import { PromptItem } from './ButtonPrompt';
import { InputMode, UITheme, UpdateInfo, UpdateProgress } from '../types';

interface UpdateAction {
  id: string;
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface UpdateModalProps {
  isOpen: boolean;
  theme: UITheme;
  inputMode: InputMode;
  appVersion: string;
  updateInfo: UpdateInfo | null;
  checking: boolean;
  downloading: boolean;
  progress?: UpdateProgress | null;
  downloadedPath: string | null;
  errorMessage: string | null;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onClose: () => void;
  onDownload: () => void;
  onOpenReleaseUrl: () => void;
  onCheckUpdates: () => void;
}

function formatVersion(v: string | undefined): string {
  const clean = (v || '').trim().replace(/^v/i, '');
  return clean ? `v${clean}` : 'v1.0.0';
}

function formatPublishedDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatMB(bytes: number): string {
  if (bytes <= 0) return '0,0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function getThemeLabel(theme: UITheme): string {
  switch (theme) {
    case 'ps5':
      return 'Software do Sistema';
    case 'ps4':
      return 'Atualização do Software do Sistema';
    case 'xbox':
      return 'Atualização do Pixelnite';
    default:
      return 'Central de Atualizações';
  }
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  theme,
  inputMode,
  appVersion,
  updateInfo,
  checking,
  downloading,
  progress,
  downloadedPath,
  errorMessage,
  navHandlerRef,
  onClose,
  onDownload,
  onOpenReleaseUrl,
  onCheckUpdates,
}) => {
  const [focusedIdx, setFocusedIdx] = useState(0);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const hasUpdate = Boolean(updateInfo?.hasUpdate);
  const currentVer = formatVersion(updateInfo?.currentVersion || appVersion);
  const latestVer = formatVersion(updateInfo?.latestVersion || appVersion);
  const publishedText = formatPublishedDate(updateInfo?.publishedAt);
  const releaseNotes = (updateInfo?.releaseNotes || '').trim();
  const canUpdateDirectly = Boolean(updateInfo?.packageUrl || updateInfo?.downloadUrl);
  const pct = Math.max(0, Math.min(100, progress?.percent ?? (downloading ? 8 : 0)));

  const actions: UpdateAction[] = useMemo(() => {
    const list: UpdateAction[] = [];

    if (hasUpdate) {
      if (canUpdateDirectly) {
        list.push({
          id: 'download',
          label: downloading ? 'Atualizando...' : 'Atualizar agora',
          primary: true,
          disabled: downloading,
          onSelect: onDownload,
        });
      } else if (updateInfo?.releaseUrl) {
        list.push({
          id: 'open-release',
          label: 'Abrir no GitHub',
          primary: true,
          onSelect: onOpenReleaseUrl,
        });
      }

      if (canUpdateDirectly && updateInfo?.releaseUrl) {
        list.push({
          id: 'open-release',
          label: 'Ver no GitHub',
          onSelect: onOpenReleaseUrl,
        });
      }

      list.push({
        id: 'recheck',
        label: checking ? 'Verificando...' : 'Verificar novamente',
        disabled: checking,
        onSelect: onCheckUpdates,
      });

      list.push({
        id: 'close',
        label: 'Mais tarde',
        onSelect: onClose,
      });
    } else {
      list.push({
        id: 'recheck',
        label: checking ? 'Verificando...' : 'Verificar atualizações',
        primary: true,
        disabled: checking,
        onSelect: onCheckUpdates,
      });

      list.push({
        id: 'open-release',
        label: 'Ver Releases no GitHub',
        onSelect: onOpenReleaseUrl,
      });

      list.push({
        id: 'close',
        label: 'Fechar',
        onSelect: onClose,
      });
    }

    return list;
  }, [
    canUpdateDirectly,
    checking,
    downloading,
    hasUpdate,
    onCheckUpdates,
    onClose,
    onDownload,
    onOpenReleaseUrl,
    updateInfo?.releaseUrl,
  ]);

  useEffect(() => {
    if (isOpen) {
      setFocusedIdx(0);
    }
  }, [isOpen, hasUpdate]);

  useEffect(() => {
    if (!isOpen) return;
    if (focusedIdx >= actions.length) {
      setFocusedIdx(Math.max(0, actions.length - 1));
    }
  }, [actions.length, focusedIdx, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const el = btnRefs.current[focusedIdx];
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [focusedIdx, isOpen]);

  useEffect(() => {
    if (!navHandlerRef) return;
    if (!isOpen) {
      navHandlerRef.current = null;
      return;
    }

    navHandlerRef.current = (action: string) => {
      if (downloading) {
        return;
      }
      if (action === 'back') {
        onClose();
        return;
      }
      if (action === 'left' || action === 'up') {
        setFocusedIdx((prev) => (prev > 0 ? prev - 1 : actions.length - 1));
        return;
      }
      if (action === 'right' || action === 'down') {
        setFocusedIdx((prev) => (prev + 1) % actions.length);
        return;
      }
      if (action === 'confirm') {
        const current = actions[focusedIdx];
        if (current && !current.disabled) {
          current.onSelect();
        }
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [actions, downloading, focusedIdx, isOpen, navHandlerRef, onClose]);

  if (!isOpen) return null;

  const isPs4 = theme === 'ps4';
  const isPs5 = theme === 'ps5';
  const isXbox = theme === 'xbox';

  const stageTitle =
    isPs5 || isPs4
      ? 'Atualizando o software do sistema...'
      : `Atualizando o Pixelnite para ${latestVer}...`;

  const stageMessage =
    progress?.message || 'Preparando atualização do sistema...';

  const xboxActiveStep =
    progress?.stage === 'restarting'
      ? 3
      : progress?.stage === 'applying'
      ? 2
      : progress?.stage === 'extracting'
      ? 1
      : 0;

  return (
    <div
      className={`update-modal-overlay update-overlay--${theme} ${downloading ? 'is-installing' : ''}`}
      onClick={() => {
        if (!downloading) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={
        downloading
          ? 'Atualizando o sistema'
          : hasUpdate
          ? 'Atualização disponível'
          : 'Notificações e atualizações'
      }
    >
      <div
        className={`update-modal update-modal--${theme} ${
          downloading ? 'is-installing' : hasUpdate ? 'is-update' : 'is-up-to-date'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {isPs4 && (
          <div className="update-ps4-waves" aria-hidden="true">
            <span className="update-ps4-wave w1" />
            <span className="update-ps4-wave w2" />
          </div>
        )}

        {isXbox && <div className="update-xbox-topbar" aria-hidden="true" />}

        {downloading ? (
          <div className="update-installing-stage">
            <div className={`update-installing-emblem emblem--${theme}`} aria-hidden="true">
              {isPs5 ? (
                <div className="update-ps5-ring" />
              ) : isPs4 ? (
                <div className="update-ps4-ring" />
              ) : isXbox ? (
                <div className="update-xbox-ring">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 4v12" />
                    <path d="m7.5 11.5 4.5 4.5 4.5-4.5" />
                    <path d="M5 20h14" />
                  </svg>
                </div>
              ) : (
                <div className="update-pn-installing-wrap">
                  <img src={appIcon} alt="" className="update-pn-installing-logo" />
                </div>
              )}
            </div>

            <div className="update-installing-kicker">
              {currentVer} → {latestVer}
            </div>
            <h2 className="update-installing-title">{stageTitle}</h2>
            <p className="update-installing-msg">{stageMessage}</p>

            <div className="update-progress-wrap">
              <div className="update-progress-meta">
                <span className="update-progress-bytes">
                  {progress && progress.totalBytes > 0
                    ? `${formatMB(progress.bytesDownloaded)} / ${formatMB(progress.totalBytes)}`
                    : progress?.stage === 'restarting'
                    ? 'Concluído'
                    : progress?.stage === 'applying'
                    ? 'Substituindo arquivos...'
                    : progress?.stage === 'extracting'
                    ? 'Extraindo pacote...'
                    : 'Preparando...'}
                </span>
                <strong className="update-progress-pct">{pct}%</strong>
              </div>
              <div className="update-progress-track">
                <div
                  className="update-progress-fill"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            {isXbox && (
              <div className="update-xbox-steps" aria-hidden="true">
                {['Baixar', 'Extrair', 'Aplicar', 'Reiniciar'].map((label, idx) => (
                  <span
                    key={label}
                    className={`update-xbox-step ${idx <= xboxActiveStep ? 'done' : ''} ${
                      idx === xboxActiveStep ? 'active' : ''
                    }`}
                  >
                    {idx + 1}. {label}
                  </span>
                ))}
              </div>
            )}

            <div className="update-installing-note">
              Não desligue o computador. O Pixelnite será reiniciado automaticamente.
            </div>
          </div>
        ) : (
          <div className="update-modal-inner">
            <header className="update-modal-header">
              <div className="update-modal-brand">
                {isPs5 ? (
                  <div className="update-ps5-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 3v12" />
                      <path d="m7 10 5 5 5-5" />
                      <path d="M5 20h14" />
                    </svg>
                  </div>
                ) : isPs4 ? (
                  <div className="update-ps4-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </div>
                ) : isXbox ? (
                  <div className="update-xbox-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 12a9 9 0 1 1-9-9" />
                      <path d="M12 7v8" />
                      <path d="m8.5 11.5 3.5 3.5 3.5-3.5" />
                    </svg>
                  </div>
                ) : (
                  <img src={appIcon} alt="Pixelnite" className="update-pn-logo" />
                )}

                <div>
                  <div className="update-modal-kicker">
                    {hasUpdate ? getThemeLabel(theme) : 'Notificações'}
                  </div>
                  <h2 className="update-modal-title">
                    {hasUpdate
                      ? `Nova versão disponível: ${latestVer}`
                      : 'Nenhuma atualização pendente'}
                  </h2>
                </div>
              </div>

              {hasUpdate && (
                <div className="update-version-pill">
                  <span className="uvp-old">{currentVer}</span>
                  <span className="uvp-arrow" aria-hidden="true">→</span>
                  <span className="uvp-new">{latestVer}</span>
                </div>
              )}
            </header>

            <div className="update-modal-body">
              {hasUpdate ? (
                <>
                  <p className="update-modal-lead">
                    {publishedText
                      ? `Uma nova versão do Pixelnite foi publicada em ${publishedText}. Pressione "Atualizar agora" para atualizar automaticamente sem sair do controle.`
                      : 'Uma nova versão do Pixelnite foi publicada no GitHub Releases. Pressione "Atualizar agora" para atualizar automaticamente sem sair do controle.'}
                  </p>

                  <div className="update-notes-card">
                    <div className="update-notes-label">Notas da versão ({latestVer})</div>
                    <div className="update-notes-content">
                      {releaseNotes || 'Melhorias gerais, correções e ajustes de desempenho.'}
                    </div>
                  </div>
                </>
              ) : (
                <div className="update-uptodate-card">
                  <div className="update-uptodate-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                      <path d="m22 4-10 10.01-3-3" />
                    </svg>
                  </div>
                  <div>
                    <strong>Tudo em dia!</strong>
                    <p>
                      Você já está usando a versão mais recente do Pixelnite ({currentVer}).
                      Assim que uma nova Release for publicada no GitHub, ela aparecerá aqui automaticamente.
                    </p>
                  </div>
                </div>
              )}

              {downloadedPath && (
                <div className="update-status-banner is-success">
                  <span>
                    {downloadedPath.toLowerCase().endsWith('.exe')
                      ? 'Instalador baixado e iniciado: '
                      : 'Download concluído e aberto no Explorer: '}
                    <strong>{downloadedPath}</strong>
                  </span>
                </div>
              )}

              {errorMessage && (
                <div className="update-status-banner is-error">
                  <span>{errorMessage}</span>
                </div>
              )}
            </div>

            <footer className="update-modal-footer">
              <div className="update-modal-actions">
                {actions.map((act, idx) => (
                  <button
                    key={act.id}
                    ref={(el) => {
                      btnRefs.current[idx] = el;
                    }}
                    type="button"
                    disabled={act.disabled}
                    className={`update-action-btn ${act.primary ? 'is-primary' : ''} ${
                      idx === focusedIdx ? 'is-focused' : ''
                    }`}
                    onMouseEnter={() => setFocusedIdx(idx)}
                    onClick={act.onSelect}
                  >
                    {act.label}
                  </button>
                ))}
              </div>

              <div className="update-modal-hints">
                <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
                <PromptItem mode={inputMode} action="back" label="Fechar" />
              </div>
            </footer>
          </div>
        )}
      </div>
    </div>
  );
};
