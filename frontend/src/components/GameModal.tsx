import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Game, GameInput, InputMode, SearchResult } from '../types';
import { PromptItem } from './ButtonPrompt';

type FocusRowId = 'name' | 'xinput' | 'artwork' | 'advanced' | 'pick-exe' | 'footer';

interface GameModalProps {
  isOpen: boolean;
  editingGame: Game | null;
  inputMode?: InputMode;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onClose: () => void;
  onSave: (input: GameInput, id?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onPickExecutable: () => Promise<string>;
  onPickCoverImage: () => Promise<string>;
  onSearchOnline?: (query: string) => Promise<SearchResult[]>;
  onApplyOnline?: (gameId: string, appId: number) => Promise<Game>;
}

function formatCompactPlayTime(seconds?: number): string {
  if (!seconds || seconds < 60) return 'Menos de 1 min';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export const GameModal: React.FC<GameModalProps> = ({
  isOpen,
  editingGame,
  inputMode = 'keyboard',
  navHandlerRef,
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
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [onlineOpen, setOnlineOpen] = useState(false);
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineResults, setOnlineResults] = useState<SearchResult[]>([]);
  const [onlineIndex, setOnlineIndex] = useState(0);
  const [applyingAppId, setApplyingAppId] = useState<number | null>(null);

  const [focusRow, setFocusRow] = useState<FocusRowId>('xinput');
  const [artBtnIdx, setArtBtnIdx] = useState(0);
  const [footerBtnIdx, setFooterBtnIdx] = useState(0);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const onlineItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const savingRef = useRef(false);

  const canSearchOnline = Boolean(editingGame && onSearchOnline && onApplyOnline);
  const isSteamGame =
    editingGame?.source === 'steam' ||
    executablePath.trim().toLowerCase().startsWith('steam://');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setOnlineOpen(false);
    setOnlineResults([]);
    setOnlineLoading(false);
    setOnlineIndex(0);
    setApplyingAppId(null);
    setConfirmDelete(false);
    setArtBtnIdx(0);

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
      setAdvancedOpen(false);
      setFocusRow('xinput');
      setFooterBtnIdx(onDelete ? 2 : 1);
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
      setAdvancedOpen(true);
      setFocusRow('pick-exe');
      setFooterBtnIdx(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingGame?.id]);

  useEffect(() => {
    if (!onlineOpen) return;
    const el = onlineItemRefs.current[onlineIndex];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [onlineOpen, onlineIndex]);

  const handlePickExe = useCallback(async () => {
    try {
      const selected = await onPickExecutable();
      if (!selected) return;
      setExecutablePath(selected);
      setTitle((prev) => {
        if (prev.trim()) return prev;
        const parts = selected.split(/[\\/]/);
        const fileName = parts[parts.length - 1] || '';
        return fileName.replace(/\.exe$/i, '');
      });
      setWorkingDir((prev) => {
        if (prev.trim()) return prev;
        const idx = Math.max(selected.lastIndexOf('\\'), selected.lastIndexOf('/'));
        return idx > 0 ? selected.slice(0, idx) : prev;
      });
    } catch (err) {
      setError(String(err));
    }
  }, [onPickExecutable]);

  const handlePickCover = useCallback(async () => {
    try {
      const dataUrl = await onPickCoverImage();
      if (dataUrl) setCoverDataUrl(dataUrl);
    } catch (err) {
      setError(String(err));
    }
  }, [onPickCoverImage]);

  const handlePickHero = useCallback(async () => {
    try {
      const dataUrl = await onPickCoverImage();
      if (dataUrl) setHeroDataUrl(dataUrl);
    } catch (err) {
      setError(String(err));
    }
  }, [onPickCoverImage]);

  const runOnlineSearch = useCallback(
    async (queryText: string) => {
      if (!onSearchOnline) return;
      const q = queryText.trim();
      if (!q) return;
      setError('');
      setOnlineLoading(true);
      setOnlineIndex(0);
      try {
        const hits = await onSearchOnline(q);
        setOnlineResults(hits || []);
      } catch (err) {
        setError(String(err));
      } finally {
        setOnlineLoading(false);
      }
    },
    [onSearchOnline]
  );

  const handleToggleOnline = useCallback(() => {
    setOnlineOpen((prev) => {
      const next = !prev;
      if (next) {
        const initialQ = (onlineQuery || title).trim();
        setOnlineQuery(initialQ);
        if (initialQ) {
          runOnlineSearch(initialQ);
        }
      }
      return next;
    });
  }, [onlineQuery, title, runOnlineSearch]);

  const handleApplyOnlineResult = useCallback(
    async (item: SearchResult) => {
      if (!editingGame || !onApplyOnline || applyingAppId !== null) return;
      setError('');
      setApplyingAppId(item.appId);
      try {
        const updated = await onApplyOnline(editingGame.id, item.appId);
        setTitle(updated.title);
        setOnlineCoverUrl(updated.coverUrl || '');
        setOnlineHeroUrl(updated.heroUrl || '');
        setCoverDataUrl('');
        setHeroDataUrl('');
        setOnlineOpen(false);
      } catch (err) {
        setError(String(err));
      } finally {
        setApplyingAppId(null);
      }
    },
    [editingGame, onApplyOnline, applyingAppId]
  );

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    setError('');
    if (!executablePath.trim()) {
      setError('Selecione o executável (.exe) do jogo.');
      setAdvancedOpen(true);
      setFocusRow('pick-exe');
      return;
    }
    savingRef.current = true;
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
      savingRef.current = false;
      setSaving(false);
    }
  }, [
    executablePath,
    title,
    workingDir,
    args,
    coverDataUrl,
    heroDataUrl,
    emulateXInput,
    editingGame,
    onSave,
    onClose,
  ]);

  const handleDelete = useCallback(async () => {
    if (!editingGame || !onDelete || savingRef.current) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await onDelete(editingGame.id);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [editingGame, onDelete, confirmDelete, onClose]);

  const hasCustomArt = Boolean(coverDataUrl || heroDataUrl);

  const artworkButtons = useMemo(() => {
    const btns: Array<{ id: string; label: string; primary?: boolean; onSelect: () => void }> = [];
    if (canSearchOnline) {
      btns.push({
        id: 'online',
        label: onlineOpen ? 'Fechar busca' : 'Buscar na Steam (PT-BR)',
        primary: onlineOpen,
        onSelect: handleToggleOnline,
      });
    }
    btns.push({
      id: 'cover',
      label: 'Capa do PC',
      onSelect: handlePickCover,
    });
    btns.push({
      id: 'hero',
      label: 'Banner do PC',
      onSelect: handlePickHero,
    });
    if (hasCustomArt && (onlineCoverUrl || onlineHeroUrl)) {
      btns.push({
        id: 'reset',
        label: 'Restaurar Steam',
        onSelect: () => {
          setCoverDataUrl('');
          setHeroDataUrl('');
        },
      });
    }
    return btns;
  }, [
    canSearchOnline,
    onlineOpen,
    handleToggleOnline,
    handlePickCover,
    handlePickHero,
    hasCustomArt,
    onlineCoverUrl,
    onlineHeroUrl,
  ]);

  const footerButtons = useMemo(() => {
    const btns: Array<{
      id: string;
      label: string;
      kind: 'danger' | 'ghost' | 'primary';
      onSelect: () => void;
    }> = [];
    if (editingGame && onDelete) {
      btns.push({
        id: 'delete',
        label: confirmDelete ? 'Confirmar exclusão?' : 'Excluir',
        kind: 'danger',
        onSelect: handleDelete,
      });
    }
    btns.push({
      id: 'cancel',
      label: 'Cancelar',
      kind: 'ghost',
      onSelect: onClose,
    });
    btns.push({
      id: 'save',
      label: saving ? 'Salvando...' : editingGame ? 'Salvar' : 'Adicionar',
      kind: 'primary',
      onSelect: handleSave,
    });
    return btns;
  }, [editingGame, onDelete, confirmDelete, handleDelete, onClose, saving, handleSave]);

  const visibleRows = useMemo<FocusRowId[]>(() => {
    const rows: FocusRowId[] = ['name', 'xinput', 'artwork', 'advanced'];
    if (advancedOpen) rows.push('pick-exe');
    rows.push('footer');
    return rows;
  }, [advancedOpen]);

  useEffect(() => {
    if (!visibleRows.includes(focusRow)) {
      setFocusRow(visibleRows[0]);
    }
  }, [visibleRows, focusRow]);

  useEffect(() => {
    if (artBtnIdx >= artworkButtons.length) {
      setArtBtnIdx(Math.max(0, artworkButtons.length - 1));
    }
  }, [artBtnIdx, artworkButtons.length]);

  useEffect(() => {
    if (footerBtnIdx >= footerButtons.length) {
      setFooterBtnIdx(Math.max(0, footerButtons.length - 1));
    }
  }, [footerBtnIdx, footerButtons.length]);

  const navStateRef = useRef({
    visibleRows,
    focusRow,
    artBtnIdx,
    footerBtnIdx,
    artworkButtons,
    footerButtons,
    onlineOpen,
    onlineResults,
    onlineIndex,
    confirmDelete,
    onClose,
    handlePickExe,
    handleApplyOnlineResult,
  });
  navStateRef.current = {
    visibleRows,
    focusRow,
    artBtnIdx,
    footerBtnIdx,
    artworkButtons,
    footerButtons,
    onlineOpen,
    onlineResults,
    onlineIndex,
    confirmDelete,
    onClose,
    handlePickExe,
    handleApplyOnlineResult,
  };

  useEffect(() => {
    if (!isOpen || !navHandlerRef) return;

    navHandlerRef.current = (action: string) => {
      const st = navStateRef.current;

      if (st.onlineOpen) {
        if (action === 'back') {
          setOnlineOpen(false);
          setFocusRow('artwork');
          return;
        }
        if (st.onlineResults.length > 0) {
          if (action === 'down') {
            setOnlineIndex((i) => Math.min(st.onlineResults.length - 1, i + 1));
            return;
          }
          if (action === 'up') {
            setOnlineIndex((i) => Math.max(0, i - 1));
            return;
          }
          if (action === 'confirm') {
            const picked = st.onlineResults[st.onlineIndex];
            if (picked) st.handleApplyOnlineResult(picked);
            return;
          }
        }
        return;
      }

      if (action === 'back') {
        if (st.confirmDelete) {
          setConfirmDelete(false);
          return;
        }
        st.onClose();
        return;
      }

      const rowIdx = Math.max(0, st.visibleRows.indexOf(st.focusRow));
      if (action === 'down') {
        const nextRow = st.visibleRows[(rowIdx + 1) % st.visibleRows.length];
        if (nextRow !== 'footer' && st.confirmDelete) setConfirmDelete(false);
        setFocusRow(nextRow);
        return;
      }
      if (action === 'up') {
        const prevRow =
          st.visibleRows[(rowIdx - 1 + st.visibleRows.length) % st.visibleRows.length];
        if (prevRow !== 'footer' && st.confirmDelete) setConfirmDelete(false);
        setFocusRow(prevRow);
        return;
      }

      if (st.focusRow === 'xinput') {
        if (action === 'confirm' || action === 'left' || action === 'right') {
          setEmulateXInput((v) => !v);
        }
        return;
      }

      if (st.focusRow === 'artwork') {
        if (action === 'right') {
          setArtBtnIdx((i) => (i + 1) % st.artworkButtons.length);
        } else if (action === 'left') {
          setArtBtnIdx((i) => (i - 1 + st.artworkButtons.length) % st.artworkButtons.length);
        } else if (action === 'confirm') {
          st.artworkButtons[st.artBtnIdx]?.onSelect();
        }
        return;
      }

      if (st.focusRow === 'footer') {
        if (action === 'right') {
          setFooterBtnIdx((i) => (i + 1) % st.footerButtons.length);
        } else if (action === 'left') {
          setFooterBtnIdx((i) => (i - 1 + st.footerButtons.length) % st.footerButtons.length);
        } else if (action === 'confirm') {
          st.footerButtons[st.footerBtnIdx]?.onSelect();
        }
        return;
      }

      if (action === 'confirm') {
        if (st.focusRow === 'name') {
          nameInputRef.current?.focus();
        } else if (st.focusRow === 'advanced') {
          setAdvancedOpen((v) => !v);
        } else if (st.focusRow === 'pick-exe') {
          st.handlePickExe();
        }
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [isOpen, navHandlerRef]);

  if (!isOpen) return null;

  const displayedCover = coverDataUrl || onlineCoverUrl;
  const displayedHero = heroDataUrl || onlineHeroUrl;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal game-modal-compact" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{editingGame ? 'Editar jogo' : 'Adicionar jogo'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
          className="modal-body gm-body"
        >
          {editingGame && (
            <div className="gm-summary">
              <div className="gm-summary-cover">
                {displayedCover ? (
                  <img src={displayedCover} alt={editingGame.title} />
                ) : (
                  <span>{(title || editingGame.title).slice(0, 2).toUpperCase()}</span>
                )}
              </div>
              <div className="gm-summary-info">
                <strong>{title || editingGame.title}</strong>
                <div className="gm-summary-pills">
                  <span className="gm-pill">
                    ⏱ {formatCompactPlayTime(editingGame.playTimeSeconds)}
                  </span>
                  {isSteamGame && <span className="gm-pill is-steam">Steam</span>}
                  {editingGame.achievementsTotal && editingGame.achievementsTotal > 0 ? (
                    <span className="gm-pill">
                      🏆 {editingGame.achievementsUnlocked || 0}/{editingGame.achievementsTotal}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {/* Row 1: Name */}
          <label
            className={`field gm-row ${focusRow === 'name' ? 'focused' : ''}`}
            onMouseEnter={() => setFocusRow('name')}
          >
            <span>Nome do jogo</span>
            <input
              ref={nameInputRef}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Hollow Knight"
            />
          </label>

          {/* Row 2: XInput Toggle */}
          <label
            className={`toggle-card gm-row gm-toggle-row ${
              focusRow === 'xinput' ? 'focused' : ''
            }`}
            onMouseEnter={() => setFocusRow('xinput')}
          >
            <input
              type="checkbox"
              checked={emulateXInput}
              onChange={(e) => setEmulateXInput(e.target.checked)}
            />
            <div>
              <strong>Emular controle Xbox 360 (XInput)</strong>
              <small>
                Ativa o input-bridge automaticamente ao abrir o jogo e desliga ao fechar.
              </small>
            </div>
            <span className={`gm-switch-pill ${emulateXInput ? 'on' : ''}`}>
              {emulateXInput ? 'Ligado' : 'Desligado'}
            </span>
          </label>

          {/* Row 3: Artwork */}
          <div
            className={`gm-art-card gm-row ${focusRow === 'artwork' ? 'focused' : ''}`}
            onMouseEnter={() => setFocusRow('artwork')}
          >
            <div className="gm-art-previews">
              <div className="cover-preview gm-mini-cover">
                {displayedCover ? (
                  <img src={displayedCover} alt="Prévia da capa" />
                ) : (
                  <span>Capa</span>
                )}
              </div>
              <div className="hero-preview gm-mini-hero">
                {displayedHero ? (
                  <img src={displayedHero} alt="Prévia do banner" />
                ) : (
                  <span>Banner</span>
                )}
              </div>
            </div>

            <div className="gm-art-buttons">
              {artworkButtons.map((btn, idx) => {
                const isBtnFocused = focusRow === 'artwork' && artBtnIdx === idx;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    className={`btn btn-sm ${btn.primary ? 'btn-primary' : 'btn-secondary'} ${
                      isBtnFocused ? 'gm-btn-focused' : ''
                    }`}
                    onMouseEnter={() => {
                      setFocusRow('artwork');
                      setArtBtnIdx(idx);
                    }}
                    onClick={btn.onSelect}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inline Online Steam Picker */}
          {canSearchOnline && onlineOpen && (
            <div className="online-picker">
              <div className="online-picker-header">
                <span>Buscar capa e banner na Steam (PT-BR)</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setOnlineOpen(false)}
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
                  onlineResults.map((item, idx) => (
                    <button
                      key={item.appId}
                      ref={(el) => {
                        onlineItemRefs.current[idx] = el;
                      }}
                      type="button"
                      className={`online-result-item ${idx === onlineIndex ? 'focused' : ''}`}
                      disabled={applyingAppId !== null}
                      onMouseEnter={() => setOnlineIndex(idx)}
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

          {/* Row 4: Collapsible Advanced Section */}
          <button
            type="button"
            className={`gm-advanced-toggle gm-row ${focusRow === 'advanced' ? 'focused' : ''}`}
            aria-expanded={advancedOpen}
            onMouseEnter={() => setFocusRow('advanced')}
            onClick={() => setAdvancedOpen((v) => !v)}
          >
            <span>Opções avançadas (executável, pasta e argumentos)</span>
            <span>{advancedOpen ? '▲' : '▼'}</span>
          </button>

          {advancedOpen && (
            <div className="gm-advanced-body">
              <div
                className={`field gm-row ${focusRow === 'pick-exe' ? 'focused' : ''}`}
                onMouseEnter={() => setFocusRow('pick-exe')}
              >
                <span>Executável (.exe ou link Steam)</span>
                <div className="input-row">
                  <input
                    type="text"
                    value={executablePath}
                    onChange={(e) => setExecutablePath(e.target.value)}
                    placeholder="C:\Jogos\MeuJogo\game.exe"
                  />
                  <button
                    type="button"
                    className={`btn btn-secondary ${
                      focusRow === 'pick-exe' ? 'gm-btn-focused' : ''
                    }`}
                    onClick={handlePickExe}
                  >
                    Procurar
                  </button>
                </div>
              </div>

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
            </div>
          )}

          {error && <div className="error-banner">{error}</div>}

          {/* Row 5: Footer */}
          <div
            className={`modal-footer gm-footer ${focusRow === 'footer' ? 'focused' : ''}`}
            onMouseEnter={() => setFocusRow('footer')}
          >
            <div className="gm-footer-left">
              {footerButtons.slice(0, editingGame && onDelete ? 1 : 0).map((btn, idx) => {
                const isBtnFocused = focusRow === 'footer' && footerBtnIdx === idx;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    className={`btn btn-danger ${isBtnFocused ? 'gm-btn-focused' : ''}`}
                    onMouseEnter={() => {
                      setFocusRow('footer');
                      setFooterBtnIdx(idx);
                    }}
                    onClick={btn.onSelect}
                    disabled={saving}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>

            <div className="footer-right">
              {footerButtons.slice(editingGame && onDelete ? 1 : 0).map((btn, offset) => {
                const idx = offset + (editingGame && onDelete ? 1 : 0);
                const isBtnFocused = focusRow === 'footer' && footerBtnIdx === idx;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    className={`btn ${
                      btn.kind === 'primary' ? 'btn-primary' : 'btn-ghost'
                    } ${isBtnFocused ? 'gm-btn-focused' : ''}`}
                    onMouseEnter={() => {
                      setFocusRow('footer');
                      setFooterBtnIdx(idx);
                    }}
                    onClick={btn.onSelect}
                    disabled={saving}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="gm-prompts">
            <PromptItem mode={inputMode} action="dpad" label="Navegar" />
            <PromptItem mode={inputMode} action="confirm" label="Confirmar" />
            <PromptItem mode={inputMode} action="back" label="Fechar" />
          </div>
        </form>
      </div>
    </div>
  );
};
