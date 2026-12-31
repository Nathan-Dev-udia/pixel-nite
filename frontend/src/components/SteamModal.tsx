import React, { useEffect, useState } from 'react';
import {
  SteamLocalAccount,
  SteamProfile,
  SteamSettings,
  SteamSyncMode,
  SteamSyncOptions,
  SteamSyncProgress,
  SteamSyncSummary,
} from '../types';

interface SteamModalProps {
  isOpen: boolean;
  embedded?: boolean;
  steamSettings: SteamSettings;
  progress: SteamSyncProgress | null;
  onClose: () => void;
  onDetectLocalAccounts: () => Promise<SteamLocalAccount[]>;
  onStartLogin: () => Promise<SteamProfile>;
  onCancelLogin: () => Promise<void>;
  onConnectManual: (identifier: string, apiKey: string) => Promise<SteamProfile>;
  onDisconnect: () => Promise<void>;
  onSync: (opts: SteamSyncOptions) => Promise<SteamSyncSummary>;
}

function formatSyncTime(iso?: string): string {
  if (!iso) return 'Nunca sincronizado';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Nunca sincronizado';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SteamModal: React.FC<SteamModalProps> = ({
  isOpen,
  embedded = false,
  steamSettings,
  progress,
  onClose,
  onDetectLocalAccounts,
  onStartLogin,
  onCancelLogin,
  onConnectManual,
  onDisconnect,
  onSync,
}) => {
  const [localAccounts, setLocalAccounts] = useState<SteamLocalAccount[]>([]);
  const [manualInput, setManualInput] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState(steamSettings.apiKey || '');
  const [syncMode, setSyncMode] = useState<SteamSyncMode>('installed');
  const [syncAchievements, setSyncAchievements] = useState(true);
  const [authWaiting, setAuthWaiting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<SteamSyncSummary | null>(null);

  const isConnected = Boolean(steamSettings.steamId);

  useEffect(() => {
    if (!isOpen) {
      setAuthWaiting(false);
      setConnecting(false);
      setError('');
      return;
    }
    setApiKeyInput(steamSettings.apiKey || '');
    setSummary(null);
    setError('');
    if (!steamSettings.steamId) {
      onDetectLocalAccounts()
        .then((list) => setLocalAccounts(list || []))
        .catch(() => setLocalAccounts([]));
    }
  }, [isOpen, steamSettings.steamId, steamSettings.apiKey, onDetectLocalAccounts]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (authWaiting) {
      onCancelLogin().catch(() => {});
      setAuthWaiting(false);
    }
    onClose();
  };

  const handleStartBrowserLogin = async () => {
    setError('');
    setSummary(null);
    setAuthWaiting(true);
    try {
      await onStartLogin();
    } catch (err) {
      setError(String(err));
    } finally {
      setAuthWaiting(false);
    }
  };

  const handleCancelBrowserLogin = async () => {
    setAuthWaiting(false);
    await onCancelLogin().catch(() => {});
  };

  const handleConnect = async (identifier: string) => {
    const clean = identifier.trim();
    if (!clean) {
      setError('Informe um SteamID64 ou URL do perfil Steam.');
      return;
    }
    setError('');
    setSummary(null);
    setConnecting(true);
    try {
      await onConnectManual(clean, apiKeyInput.trim());
    } catch (err) {
      setError(String(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectClick = async () => {
    setError('');
    setSummary(null);
    try {
      await onDisconnect();
    } catch (err) {
      setError(String(err));
    }
  };

  const handleRunSync = async () => {
    if (syncing) return;
    setError('');
    setSummary(null);
    setSyncing(true);
    try {
      const res = await onSync({
        mode: syncMode,
        syncAchievements,
        apiKey: apiKeyInput.trim(),
      });
      setSummary(res);
    } catch (err) {
      setError(String(err));
    } finally {
      setSyncing(false);
    }
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  const innerContent = (
    <>
      <div className={embedded ? 'steam-modal-body gm-embedded-body' : 'modal-body steam-modal-body'}>
          {!isConnected ? (
            <>
              <section className="steam-card steam-login-hero">
                <div className="steam-logo-badge" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2a10 10 0 0 0-9.9 8.7l5.3 2.2a2.8 2.8 0 0 1 1.6-.5l2.4-3.5v-.1a3.7 3.7 0 1 1 3.7 3.7h-.1l-3.4 2.4a2.8 2.8 0 0 1-5.6.3L2.2 13.7A10 10 0 1 0 12 2zm-3.8 14.3-1.2-.5a2.1 2.1 0 0 0 3.9-.2 2.1 2.1 0 0 0-1.1-2.7l1.2.5a1.5 1.5 0 1 1-1.2 2.8zm6.9-5.1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm0-4.1a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2z" />
                  </svg>
                </div>
                <div className="steam-login-copy">
                  <h3>Entrar pela Steam (OpenID)</h3>
                  <p>
                    Abre a página oficial da Steam no navegador para autorizar sua conta com segurança, sem digitar senha aqui.
                  </p>
                </div>
                {authWaiting ? (
                  <div className="steam-waiting-row">
                    <span className="steam-spinner" aria-hidden="true" />
                    <span>Aguardando login no navegador...</span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleCancelBrowserLogin}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary steam-login-btn"
                    onClick={handleStartBrowserLogin}
                    disabled={connecting}
                  >
                    Entrar com a Steam
                  </button>
                )}
              </section>

              {localAccounts.length > 0 && (
                <section className="steam-section">
                  <h4>Contas Steam detectadas neste PC</h4>
                  <div className="steam-local-list">
                    {localAccounts.map((acc) => (
                      <div key={acc.steamId} className="steam-local-item">
                        <div>
                          <strong>{acc.personaName || acc.accountName}</strong>
                          <small>
                            SteamID: {acc.steamId}
                            {acc.mostRecent ? ' · Mais recente' : ''}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={connecting || authWaiting}
                          onClick={() => handleConnect(acc.steamId)}
                        >
                          Conectar
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="steam-section">
                <h4>Conectar manualmente (SteamID64 ou URL do perfil)</h4>
                <div className="steam-manual-row">
                  <input
                    type="text"
                    placeholder="Ex: 76561198012345678 ou steamcommunity.com/id/seuperfil"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    disabled={connecting || authWaiting}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={connecting || authWaiting}
                    onClick={() => handleConnect(manualInput)}
                  >
                    {connecting ? 'Conectando...' : 'Conectar'}
                  </button>
                </div>
                <label className="steam-apikey-field">
                  <span>Steam Web API Key (opcional — recomendada se o perfil tiver restrições)</span>
                  <input
                    type="password"
                    placeholder="Cole sua chave de steamcommunity.com/dev/apikey"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                  />
                </label>
              </section>
            </>
          ) : (
            <>
              <section className="steam-account-card">
                <div className="steam-account-left">
                  {steamSettings.avatarUrl ? (
                    <img
                      src={steamSettings.avatarUrl}
                      alt={steamSettings.personaName}
                      className="steam-account-avatar"
                    />
                  ) : (
                    <div className="steam-account-avatar placeholder">S</div>
                  )}
                  <div className="steam-account-meta">
                    <strong>{steamSettings.personaName || steamSettings.steamId}</strong>
                    <span>ID: {steamSettings.steamId}</span>
                    <small>Última sincronização: {formatSyncTime(steamSettings.lastSyncAt)}</small>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleDisconnectClick}
                  disabled={syncing}
                >
                  Desconectar
                </button>
              </section>

              <section className="steam-section">
                <h4>O que sincronizar</h4>
                <div className="steam-modes-grid">
                  <button
                    type="button"
                    className={`steam-mode-card ${syncMode === 'installed' ? 'active' : ''}`}
                    onClick={() => setSyncMode('installed')}
                    disabled={syncing}
                  >
                    <strong>Jogos instalados no PC</strong>
                    <small>Importa os jogos Steam encontrados neste computador e atualiza horas e conquistas.</small>
                    <span className="steam-mode-tag">Recomendado</span>
                  </button>
                  <button
                    type="button"
                    className={`steam-mode-card ${syncMode === 'all' ? 'active' : ''}`}
                    onClick={() => setSyncMode('all')}
                    disabled={syncing}
                  >
                    <strong>Toda a biblioteca Steam</strong>
                    <small>Puxa todos os jogos da sua conta, incluindo não instalados (abrem via Steam).</small>
                  </button>
                  <button
                    type="button"
                    className={`steam-mode-card ${syncMode === 'update-only' ? 'active' : ''}`}
                    onClick={() => setSyncMode('update-only')}
                    disabled={syncing}
                  >
                    <strong>Só atualizar existentes</strong>
                    <small>Atualiza horas jogadas e conquistas apenas dos jogos já adicionados aqui.</small>
                  </button>
                </div>
              </section>

              <section className="steam-section">
                <label className="scan-check-label">
                  <input
                    type="checkbox"
                    checked={syncAchievements}
                    onChange={(e) => setSyncAchievements(e.target.checked)}
                    disabled={syncing}
                  />
                  <span>Sincronizar conquistas (troféus desbloqueados) da Steam</span>
                </label>

                <label className="steam-apikey-field">
                  <span>Steam Web API Key (opcional)</span>
                  <input
                    type="password"
                    placeholder="Deixe em branco para usar dados públicos da Steam"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    disabled={syncing}
                  />
                </label>
                <p className="steam-tip">
                  Dica: deixe <strong>Detalhes dos jogos</strong> como <em>Público</em> nas configurações de privacidade da Steam para puxar horas jogadas e conquistas mesmo sem API Key.
                </p>
              </section>

              {syncing && progress && (
                <div className="steam-progress-box">
                  <div className="steam-progress-head">
                    <span>{progress.message}</span>
                    {progress.total > 0 && <strong>{progressPct}%</strong>}
                  </div>
                  <div className="steam-progress-track">
                    <div
                      className={`steam-progress-fill ${progress.total === 0 ? 'indeterminate' : ''}`}
                      style={{ width: progress.total > 0 ? `${progressPct}%` : '45%' }}
                    />
                  </div>
                </div>
              )}

              {summary && (
                <div className="steam-summary-box">
                  <strong>{summary.message}</strong>
                  <small>
                    {summary.installedCount} instalado(s) no PC · {summary.totalSteamGames} encontrado(s) na Steam
                  </small>
                </div>
              )}
            </>
          )}

          {error && <div className="steam-error-box">{error}</div>}
        </div>

        <div className={embedded ? 'gm-embedded-footer' : 'modal-footer'}>
          {!embedded && (
            <button type="button" className="btn btn-secondary" onClick={handleClose}>
              Fechar
            </button>
          )}
          {isConnected && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleRunSync}
              disabled={syncing}
            >
              {syncing ? 'Sincronizando...' : 'Sincronizar agora'}
            </button>
          )}
        </div>
    </>
  );

  if (embedded) {
    return <div className="gm-embedded-store">{innerContent}</div>;
  }

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div className="modal steam-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Sincronizar com a Steam</h2>
            <small className="scan-subtitle">
              Conecte sua conta para importar jogos, horas jogadas e conquistas
            </small>
          </div>
          <button type="button" className="icon-btn" onClick={handleClose} aria-label="Fechar">
            ✕
          </button>
        </div>
        {innerContent}
      </div>
    </div>
  );
};
