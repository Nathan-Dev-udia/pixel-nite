import React, { useEffect, useState } from 'react';
import { Game, GameInput, SearchResult } from '../types';

interface GameModalProps {
  isOpen: boolean;
  editingGame: Game | null;
  onClose: () => void;
  onSave: (input: GameInput, id?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onPickExecutable: () => Promise<string>;
  onPickCoverImage: () => Promise<string>;
  onSearchOnline?: (query: string) => Promise<SearchResult[]>;
  onApplyOnline?: (gameId: string, appId: number) => Promise<Game>;
}

export const GameModal: React.FC<GameModalProps> = ({
  isOpen,
  editingGame,
  onClose,
  onSave,
  onDelete,
  onPickExecutable,
  onPickCoverImage,
  onSearchOnline,
  onApplyOnline,
}) => {
  const [title, setTitle] = useState('');
  const [executablePath, setExecutablePath] = useState('');
  const [workingDir, setWorkingDir] = useState('');
  const [args, setArgs] = useState('');
  const [coverDataUrl, setCoverDataUrl] = useState('');
  const [heroDataUrl, setHeroDataUrl] = useState('');
  const [onlineCoverUrl, setOnlineCoverUrl] = useState('');
  const [onlineHeroUrl, setOnlineHeroUrl] = useState('');
  const [emulateXInput, setEmulateXInput] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [onlineTarget, setOnlineTarget] = useState<'cover' | 'hero' | null>(null);
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineResults, setOnlineResults] = useState<SearchResult[]>([]);
  const [applyingAppId, setApplyingAppId] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setOnlineTarget(null);
    setOnlineResults([]);
    setOnlineLoading(false);
    setApplyingAppId(null);

    if (editingGame) {
      setTitle(editingGame.title);
      setExecutablePath(editingGame.executablePath);
      setWorkingDir(editingGame.workingDir);
      setArgs(editingGame.args);
      setCoverDataUrl(editingGame.coverDataUrl || '');
      setHeroDataUrl(editingGame.heroDataUrl || '');
      setOnlineCoverUrl(editingGame.coverUrl || '');
      setOnlineHeroUrl(editingGame.heroUrl || '');
      setOnlineQuery(editingGame.title);
      setEmulateXInput(editingGame.emulateXInput);
    } else {
      setTitle('');
      setExecutablePath('');
      setWorkingDir('');
      setArgs('');
      setCoverDataUrl('');
      setHeroDataUrl('');
      setOnlineCoverUrl('');
      setOnlineHeroUrl('');
      setOnlineQuery('');
      setEmulateXInput(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingGame?.id]);

  if (!isOpen) return null;

  const handlePickExe = async () => {
    try {
      const selected = await onPickExecutable();
      if (!selected) return;
      setExecutablePath(selected);
      if (!title.trim()) {
        const parts = selected.split(/[\\/]/);
        const fileName = parts[parts.length - 1] || '';
        setTitle(fileName.replace(/\.exe$/i, ''));
      }
      if (!workingDir.trim()) {
        const idx = Math.max(selected.lastIndexOf('\\'), selected.lastIndexOf('/'));
        if (idx > 0) setWorkingDir(selected.slice(0, idx));
      }
    } catch (err) {
      setError(String(err));
    }
  };

  const handlePickCover = async () => {
    try {
      const dataUrl = await onPickCoverImage();
      if (dataUrl) setCoverDataUrl(dataUrl);
    } catch (err) {
      setError(String(err));
    }
  };

  const handlePickHero = async () => {
    try {
      const dataUrl = await onPickCoverImage();
      if (dataUrl) setHeroDataUrl(dataUrl);
    } catch (err) {
      setError(String(err));
    }
  };

  const runOnlineSearch = async (queryText: string) => {
    if (!onSearchOnline) return;
    const q = queryText.trim();
    if (!q) return;
    setError('');
    setOnlineLoading(true);
    try {
      const hits = await onSearchOnline(q);
      setOnlineResults(hits || []);
    } catch (err) {
      setError(String(err));
    } finally {
      setOnlineLoading(false);
    }
  };

  const handleOpenOnline = (target: 'cover' | 'hero') => {
    if (onlineTarget === target) {
      setOnlineTarget(null);
      return;
    }
    setOnlineTarget(target);
    const initialQ = (onlineQuery || title).trim();
    setOnlineQuery(initialQ);
    if (initialQ) {
      runOnlineSearch(initialQ);
    }
  };

  const handleApplyOnlineResult = async (item: SearchResult) => {
    if (!editingGame || !onApplyOnline || applyingAppId !== null) return;
    setError('');
    setApplyingAppId(item.appId);
    try {
      const updated = await onApplyOnline(editingGame.id, item.appId);
      setTitle(updated.title);
      setOnlineCoverUrl(updated.coverUrl || '');
      setOnlineHeroUrl(updated.heroUrl || '');
      if (onlineTarget === 'cover') setCoverDataUrl('');
      if (onlineTarget === 'hero') setHeroDataUrl('');
      setOnlineTarget(null);
    } catch (err) {
      setError(String(err));
    } finally {
      setApplyingAppId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!executablePath.trim()) {
      setError('Selecione o executável (.exe) do jogo.');
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          title: title.trim(),
          executablePath: executablePath.trim(),
          workingDir: workingDir.trim(),
          args: args.trim(),
          coverDataUrl,
          heroDataUrl,
          emulateXInput,
        },
        editingGame?.id
      );
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingGame || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(editingGame.id);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const displayedCover = coverDataUrl || onlineCoverUrl;
  const displayedHero = heroDataUrl || onlineHeroUrl;
  const canSearchOnline = Boolean(editingGame && onSearchOnline && onApplyOnline);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{editingGame ? 'Editar jogo' : 'Adicionar jogo'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <label className="field">
            <span>Executável (.exe)</span>
            <div className="input-row">
              <input
                type="text"
                value={executablePath}
                onChange={(e) => setExecutablePath(e.target.value)}
                placeholder="C:\Jogos\MeuJogo\game.exe"
              />
              <button type="button" className="btn btn-secondary" onClick={handlePickExe}>
                Procurar
              </button>
            </div>
          </label>

          <label className="field">
            <span>Nome do jogo</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Hollow Knight"
            />
          </label>

          <div className="field-grid">
            <label className="field">
              <span>Pasta de trabalho (opcional)</span>
              <input
                type="text"
                value={workingDir}
                onChange={(e) => setWorkingDir(e.target.value)}
                placeholder="Automático (pasta do .exe)"
              />
            </label>
            <label className="field">
              <span>Argumentos (opcional)</span>
              <input
                type="text"
                value={args}
                onChange={(e) => setArgs(e.target.value)}
                placeholder="-fullscreen -skipintro"
              />
            </label>
          </div>

          <div className="field-grid">
            <div className="field">
              <span>Capa vertical (opcional)</span>
              <div className="cover-row">
                <div className="cover-preview">
                  {displayedCover ? (
                    <img src={displayedCover} alt="Prévia da capa" />
                  ) : (
                    <span>Sem capa</span>
                  )}
                </div>
                <div className="cover-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handlePickCover}
                  >
                    Importar do PC
                  </button>
                  {canSearchOnline && (
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        onlineTarget === 'cover' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => handleOpenOnline('cover')}
                    >
                      Procurar online
                    </button>
                  )}
                  {coverDataUrl && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setCoverDataUrl('')}
                    >
                      Usar da Steam
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="field">
              <span>Banner / Fundo (opcional)</span>
              <div className="cover-row">
                <div className="hero-preview">
                  {displayedHero ? (
                    <img src={displayedHero} alt="Prévia do banner" />
                  ) : (
                    <span>Sem banner</span>
                  )}
                </div>
                <div className="cover-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handlePickHero}
                  >
                    Importar do PC
                  </button>
                  {canSearchOnline && (
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        onlineTarget === 'hero' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => handleOpenOnline('hero')}
                    >
                      Procurar online
                    </button>
                  )}
                  {heroDataUrl && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setHeroDataUrl('')}
                    >
                      Usar da Steam
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {canSearchOnline && onlineTarget !== null && (
            <div className="online-picker">
              <div className="online-picker-header">
                <span>
                  {onlineTarget === 'cover'
                    ? 'Buscar capa online (Steam PT-BR)'
                    : 'Buscar banner online (Steam PT-BR)'}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setOnlineTarget(null)}
                  aria-label="Fechar busca online"
                >
                  ✕
                </button>
              </div>
              <div className="input-row">
                <input
                  type="text"
                  value={onlineQuery}
                  onChange={(e) => setOnlineQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      runOnlineSearch(onlineQuery);
                    }
                  }}
                  placeholder="Nome do jogo na Steam..."
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={onlineLoading}
                  onClick={() => runOnlineSearch(onlineQuery)}
                >
                  {onlineLoading ? 'Buscando...' : 'Buscar'}
                </button>
              </div>

              <div className="online-results">
                {onlineLoading ? (
                  <div className="online-empty">Buscando jogos na Steam...</div>
                ) : onlineResults.length === 0 ? (
                  <div className="online-empty">Nenhum resultado encontrado.</div>
                ) : (
                  onlineResults.map((item) => (
                    <button
                      key={item.appId}
                      type="button"
                      className="online-result-item"
                      disabled={applyingAppId !== null}
                      onClick={() => handleApplyOnlineResult(item)}
                    >
                      {item.tinyImage ? (
                        <img src={item.tinyImage} alt={item.name} />
                      ) : (
                        <div className="online-thumb-placeholder" />
                      )}
                      <span className="online-result-name">{item.name}</span>
                      <span className="online-apply-badge">
                        {applyingAppId === item.appId ? 'Aplicando...' : 'Aplicar'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          <label className="toggle-card">
            <input
              type="checkbox"
              checked={emulateXInput}
              onChange={(e) => setEmulateXInput(e.target.checked)}
            />
            <div>
              <strong>Emular controle Xbox 360 automaticamente</strong>
              <small>
                Ativa o input-bridge (ViGEmBus) quando o jogo abrir e desliga ao fechar.
              </small>
            </div>
          </label>

          {error && <div className="error-banner">{error}</div>}

          <div className="modal-footer">
            {editingGame && onDelete ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDelete}
                disabled={saving}
              >
                Excluir
              </button>
            ) : (
              <span />
            )}
            <div className="footer-right">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Salvando...' : editingGame ? 'Salvar' : 'Adicionar'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
