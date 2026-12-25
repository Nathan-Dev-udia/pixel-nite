import React, { useEffect, useState } from 'react';
import { GlobalScripts, PluginInfo, ScriptLogEntry } from '../types';

interface PluginsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGetPlugins: () => Promise<PluginInfo[]>;
  onSetPluginEnabled: (id: string, enabled: boolean) => Promise<void>;
  onInstallTemplate: (templateId: string) => Promise<PluginInfo>;
  onDeletePlugin: (id: string) => Promise<void>;
  onTestPlugin: (id: string, hook: string) => Promise<ScriptLogEntry>;
  onOpenPluginsFolder: () => Promise<void>;
  onGetGlobalScripts: () => Promise<GlobalScripts>;
  onSaveGlobalScripts: (s: GlobalScripts) => Promise<GlobalScripts>;
  onGetLogs: () => Promise<ScriptLogEntry[]>;
  onClearLogs: () => Promise<void>;
}

type PluginsTab = 'plugins' | 'global' | 'logs';

export const PluginsModal: React.FC<PluginsModalProps> = ({
  isOpen,
  onClose,
  onGetPlugins,
  onSetPluginEnabled,
  onInstallTemplate,
  onDeletePlugin,
  onTestPlugin,
  onOpenPluginsFolder,
  onGetGlobalScripts,
  onSaveGlobalScripts,
  onGetLogs,
  onClearLogs,
}) => {
  const [tab, setTab] = useState<PluginsTab>('plugins');
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [globalScripts, setGlobalScripts] = useState<GlobalScripts>({
    preLaunchScript: '',
    postExitScript: '',
  });
  const [logs, setLogs] = useState<ScriptLogEntry[]>([]);
  const [busyId, setBusyId] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const refresh = async () => {
    const [pList, gScripts, lList] = await Promise.all([
      onGetPlugins(),
      onGetGlobalScripts(),
      onGetLogs(),
    ]);
    setPlugins(pList || []);
    setGlobalScripts(gScripts || { preLaunchScript: '', postExitScript: '' });
    setLogs(lList || []);
  };

  useEffect(() => {
    if (!isOpen) return;
    setTab('plugins');
    setStatusMsg('');
    setErrorMsg('');
    refresh().catch((err) => setErrorMsg(String(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleInstall = async (templateId: string) => {
    setErrorMsg('');
    setBusyId(templateId);
    try {
      const p = await onInstallTemplate(templateId);
      await refresh();
      setStatusMsg(`Plugin "${p.name}" instalado! Edite os scripts na pasta para personalizar.`);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyId('');
    }
  };

  const handleToggle = async (p: PluginInfo) => {
    setErrorMsg('');
    try {
      await onSetPluginEnabled(p.id, !p.enabled);
      await refresh();
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleTest = async (p: PluginInfo) => {
    setErrorMsg('');
    setBusyId(p.id);
    try {
      const hook = p.hooks?.onBeforeLaunch ? 'before_launch' : 'after_exit';
      const entry = await onTestPlugin(p.id, hook);
      await refresh();
      setStatusMsg(
        entry.success
          ? `Teste OK (${entry.durationMs}ms): ${entry.output || 'sem saída'}`
          : `Teste falhou: ${entry.error}`
      );
      setTab('logs');
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyId('');
    }
  };

  const handleSaveGlobal = async () => {
    setErrorMsg('');
    setBusyId('global');
    try {
      const saved = await onSaveGlobalScripts(globalScripts);
      setGlobalScripts(saved);
      setStatusMsg('Scripts globais salvos!');
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Plugins e Scripts">
      <div className="modal dm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Plugins &amp; Scripts</h2>
            <p className="dm-sub">Extensões locais da comunidade e scripts PowerShell executados automaticamente antes e depois de abrir um jogo.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">✕</button>
        </div>

        <div className="dm-tabs">
          <button type="button" className={tab === 'plugins' ? 'active' : ''} onClick={() => setTab('plugins')}>
            Plugins ({plugins.length})
          </button>
          <button type="button" className={tab === 'global' ? 'active' : ''} onClick={() => setTab('global')}>
            Scripts Globais
          </button>
          <button type="button" className={tab === 'logs' ? 'active' : ''} onClick={() => { setTab('logs'); onGetLogs().then((l) => setLogs(l || [])); }}>
            Logs ({logs.length})
          </button>
        </div>

        <div className="dm-modal-body">
          {errorMsg && <div className="dm-alert is-error">{errorMsg}</div>}
          {statusMsg && <div className="dm-alert is-ok">{statusMsg}</div>}

          {tab === 'plugins' && (
            <>
              <div className="dm-actions-row">
                <button type="button" className="btn btn-secondary" onClick={onOpenPluginsFolder}>
                  Abrir pasta de plugins
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyId === 'save-backup'}
                  onClick={() => handleInstall('save-backup')}
                >
                  + Backup de Saves
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyId === 'power-plan'}
                  onClick={() => handleInstall('power-plan')}
                >
                  + Plano Alto Desempenho
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyId === 'custom-sample'}
                  onClick={() => handleInstall('custom-sample')}
                >
                  + Modelo Personalizado
                </button>
              </div>

              {plugins.length === 0 ? (
                <div className="dm-empty-box">
                  <strong>Nenhum plugin instalado</strong>
                  <span>Use um dos modelos prontos acima ou coloque uma pasta com <code>manifest.json</code> na pasta de plugins.</span>
                </div>
              ) : (
                <div className="dm-plugin-list">
                  {plugins.map((p) => (
                    <div key={p.id} className="dm-plugin-card">
                      <div className="dm-plugin-info">
                        <div className="dm-plugin-head">
                          <strong>{p.name}</strong>
                          <span className="dm-pill">v{p.version || '1.0'}</span>
                          <span className={`dm-pill ${p.enabled ? 'is-ok' : ''}`}>
                            {p.enabled ? 'Ativo' : 'Desativado'}
                          </span>
                        </div>
                        <small>{p.description}</small>
                        <div className="dm-plugin-hooks">
                          {p.hooks?.onBeforeLaunch && <span>Antes: {p.hooks.onBeforeLaunch}</span>}
                          {p.hooks?.onAfterExit && <span>Depois: {p.hooks.onAfterExit}</span>}
                          {p.author && <span>Autor: {p.author}</span>}
                        </div>
                      </div>
                      <div className="dm-plugin-btns">
                        <button type="button" className="btn btn-secondary" onClick={() => handleToggle(p)}>
                          {p.enabled ? 'Desativar' : 'Ativar'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyId === p.id}
                          onClick={() => handleTest(p)}
                        >
                          {busyId === p.id ? 'Testando...' : 'Testar'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={async () => {
                            await onDeletePlugin(p.id);
                            await refresh();
                          }}
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'global' && (
            <>
              <div className="dm-env-hint">
                <strong>Variáveis disponíveis no PowerShell:</strong>{' '}
                <code>$env:PIXELNITE_EVENT</code>, <code>$env:PIXELNITE_GAME_TITLE</code>,{' '}
                <code>$env:PIXELNITE_GAME_EXE</code>, <code>$env:PIXELNITE_GAME_DIR</code>,{' '}
                <code>$env:PIXELNITE_PLATFORM</code>, <code>$env:PIXELNITE_DURATION_SEC</code>.
              </div>
              <label className="dm-field">
                <span>Antes de abrir qualquer jogo (PowerShell)</span>
                <textarea
                  rows={5}
                  value={globalScripts.preLaunchScript}
                  placeholder="# Ex.: trocar resolução, ativar HDR, backup prévio..."
                  onChange={(e) => setGlobalScripts((g) => ({ ...g, preLaunchScript: e.target.value }))}
                />
              </label>
              <label className="dm-field">
                <span>Depois de fechar qualquer jogo (PowerShell)</span>
                <textarea
                  rows={5}
                  value={globalScripts.postExitScript}
                  placeholder="# Ex.: restaurar resolução/HDR, fazer backup de saves..."
                  onChange={(e) => setGlobalScripts((g) => ({ ...g, postExitScript: e.target.value }))}
                />
              </label>
              <div className="dm-actions-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyId === 'global'}
                  onClick={handleSaveGlobal}
                >
                  {busyId === 'global' ? 'Salvando...' : 'Salvar scripts globais'}
                </button>
              </div>
            </>
          )}

          {tab === 'logs' && (
            <>
              <div className="dm-actions-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={async () => {
                    await onClearLogs();
                    setLogs([]);
                  }}
                >
                  Limpar logs
                </button>
              </div>
              {logs.length === 0 ? (
                <div className="dm-empty-box">
                  <span>Nenhuma execução registrada ainda.</span>
                </div>
              ) : (
                <div className="dm-log-list">
                  {logs.map((l, idx) => (
                    <div key={`${l.timestamp}-${idx}`} className={`dm-log-row ${l.success ? 'is-ok' : 'is-err'}`}>
                      <div className="dm-log-head">
                        <span className={`dm-pill ${l.success ? 'is-ok' : 'is-err'}`}>
                          {l.success ? 'OK' : 'ERRO'}
                        </span>
                        <strong>{l.source}</strong>
                        <span>{l.event} · {l.gameTitle} · {l.durationMs}ms</span>
                      </div>
                      {l.output && <pre>{l.output}</pre>}
                      {l.error && <pre className="is-err">{l.error}</pre>}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
