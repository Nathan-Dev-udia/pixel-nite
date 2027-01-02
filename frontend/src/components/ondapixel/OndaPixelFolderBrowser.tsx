import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  OndaAddMediaFolderPath,
  OndaBrowseFolders,
  OndaPickMediaFolder,
  OndaRemoveMediaFolder,
  OndaSetTMDBApiKey,
} from '../../../wailsjs/go/main/App';
import { ondapixel } from '../../../wailsjs/go/models';
import { PromptItem } from '../ButtonPrompt';
import { InputMode } from '../../types';

interface OndaPixelFolderBrowserProps {
  movieFolders: string[];
  seriesFolders: string[];
  hasTmdbKey: boolean;
  initialBrowseType?: 'movie' | 'series' | null;
  inputMode: InputMode;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onClose: () => void;
  onChanged: (triggerScan: boolean) => Promise<void>;
  onToast: (msg: string) => void;
}

type OverviewAction = {
  id: string;
  section: 'movie' | 'series' | 'tmdb';
  kind: 'folder' | 'add' | 'tmdb';
  label: string;
  sublabel?: string;
  danger?: boolean;
  onSelect: () => void;
};

export const OndaPixelFolderBrowser: React.FC<OndaPixelFolderBrowserProps> = ({
  movieFolders,
  seriesFolders,
  hasTmdbKey,
  initialBrowseType = null,
  inputMode,
  navHandlerRef,
  onClose,
  onChanged,
  onToast,
}) => {
  const [browseType, setBrowseType] = useState<'movie' | 'series' | null>(initialBrowseType);
  const [overviewIdx, setOverviewIdx] = useState(0);

  const [listing, setListing] = useState<ondapixel.FolderListing | null>(null);
  const [browseIdx, setBrowseIdx] = useState(0);
  const [loadingDir, setLoadingDir] = useState(false);
  const [busy, setBusy] = useState(false);

  const [tmdbInput, setTmdbInput] = useState('');
  const [showTmdbInput, setShowTmdbInput] = useState(false);

  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const loadDirectory = useCallback(
    async (dirPath: string) => {
      setLoadingDir(true);
      try {
        const res = await OndaBrowseFolders(dirPath);
        setListing(res);
        setBrowseIdx(0);
      } catch (err) {
        onToast(`Erro ao listar pasta: ${String(err)}`);
      } finally {
        setLoadingDir(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (browseType) {
      void loadDirectory('');
    }
  }, [browseType, loadDirectory]);

  useEffect(() => {
    const idx = browseType ? browseIdx : overviewIdx;
    const el = itemRefs.current[idx];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [browseType, browseIdx, overviewIdx]);

  const handleSelectCurrentFolder = useCallback(
    async (folderPath: string) => {
      if (!browseType || !folderPath) return;
      setBusy(true);
      try {
        await OndaAddMediaFolderPath(browseType, folderPath);
        onToast(
          browseType === 'movie'
            ? `Pasta de filmes adicionada: ${folderPath}`
            : `Pasta de séries adicionada: ${folderPath}`
        );
        setBrowseType(null);
        await onChanged(true);
      } catch (err) {
        onToast(`Erro ao salvar pasta: ${String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [browseType, onChanged, onToast]
  );

  const handlePickNative = useCallback(
    async (mediaType: 'movie' | 'series') => {
      setBusy(true);
      try {
        const picked = await OndaPickMediaFolder(mediaType);
        if (picked) {
          onToast(
            mediaType === 'movie'
              ? `Pasta de filmes adicionada: ${picked}`
              : `Pasta de séries adicionada: ${picked}`
          );
          setBrowseType(null);
          await onChanged(true);
        }
      } catch (err) {
        onToast(`Erro ao abrir seletor: ${String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [onChanged, onToast]
  );

  const handleRemove = useCallback(
    async (mediaType: 'movie' | 'series', folderPath: string) => {
      setBusy(true);
      try {
        await OndaRemoveMediaFolder(mediaType, folderPath);
        onToast('Pasta removida.');
        await onChanged(false);
      } catch (err) {
        onToast(`Erro ao remover pasta: ${String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [onChanged, onToast]
  );

  const handleSaveTmdbKey = useCallback(async () => {
    setBusy(true);
    try {
      await OndaSetTMDBApiKey(tmdbInput.trim());
      setShowTmdbInput(false);
      setTmdbInput('');
      onToast(tmdbInput.trim() ? 'Chave TMDB salva! Buscando capas...' : 'Chave TMDB removida.');
      await onChanged(Boolean(tmdbInput.trim()));
    } catch (err) {
      onToast(`Erro ao salvar chave TMDB: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  }, [onChanged, onToast, tmdbInput]);

  // Logical top-to-bottom order: Filmes (folders -> + Adicionar) -> Séries (folders -> + Adicionar) -> optional TMDB fallback ONLY if missing
  const overviewActions = useMemo<OverviewAction[]>(() => {
    const list: OverviewAction[] = [];

    movieFolders.forEach((f, i) => {
      list.push({
        id: `rm-movie-${i}`,
        section: 'movie',
        kind: 'folder',
        label: f,
        danger: true,
        onSelect: () => void handleRemove('movie', f),
      });
    });
    list.push({
      id: 'add-movie',
      section: 'movie',
      kind: 'add',
      label: '+ Adicionar pasta de Filmes',
      onSelect: () => setBrowseType('movie'),
    });

    seriesFolders.forEach((f, i) => {
      list.push({
        id: `rm-series-${i}`,
        section: 'series',
        kind: 'folder',
        label: f,
        danger: true,
        onSelect: () => void handleRemove('series', f),
      });
    });
    list.push({
      id: 'add-series',
      section: 'series',
      kind: 'add',
      label: '+ Adicionar pasta de Séries',
      onSelect: () => setBrowseType('series'),
    });

    if (!hasTmdbKey) {
      list.push({
        id: 'tmdb-key',
        section: 'tmdb',
        kind: 'tmdb',
        label: 'Configurar chave TMDB (opcional)',
        sublabel: 'Necessária apenas se quiser baixar capas e sinopses em PT-BR',
        onSelect: () => setShowTmdbInput((v) => !v),
      });
    }

    return list;
  }, [handleRemove, hasTmdbKey, movieFolders, seriesFolders]);

  useEffect(() => {
    if (overviewIdx >= overviewActions.length) {
      setOverviewIdx(Math.max(0, overviewActions.length - 1));
    }
  }, [overviewActions.length, overviewIdx]);

  const navStateRef = useRef({
    browseType,
    listing,
    browseIdx,
    overviewIdx,
    overviewActions,
    showTmdbInput,
    onClose,
    loadDirectory,
    handleSelectCurrentFolder,
  });
  navStateRef.current = {
    browseType,
    listing,
    browseIdx,
    overviewIdx,
    overviewActions,
    showTmdbInput,
    onClose,
    loadDirectory,
    handleSelectCurrentFolder,
  };

  useEffect(() => {
    if (!navHandlerRef) return;
    navHandlerRef.current = (action: string) => {
      const st = navStateRef.current;

      if (st.browseType) {
        const entries = st.listing?.entries || [];
        if (action === 'back') {
          if (st.listing && !st.listing.isRoot) {
            void st.loadDirectory(st.listing.parentPath || '');
          } else {
            setBrowseType(null);
          }
          return;
        }
        if (action === 'up' && entries.length > 0) {
          setBrowseIdx((i) => Math.max(0, i - 1));
          return;
        }
        if (action === 'down' && entries.length > 0) {
          setBrowseIdx((i) => Math.min(entries.length - 1, i + 1));
          return;
        }
        if (action === 'confirm' && entries[st.browseIdx]) {
          void st.loadDirectory(entries[st.browseIdx].path);
          return;
        }
        if (action === 'edit') {
          const target =
            st.listing && !st.listing.isRoot && st.listing.currentPath
              ? st.listing.currentPath
              : entries[st.browseIdx]?.path || '';
          if (target) {
            void st.handleSelectCurrentFolder(target);
          }
          return;
        }
        return;
      }

      if (action === 'back') {
        if (st.showTmdbInput) {
          setShowTmdbInput(false);
        } else {
          st.onClose();
        }
        return;
      }
      if (action === 'up' && st.overviewActions.length > 0) {
        setOverviewIdx((i) => Math.max(0, i - 1));
      } else if (action === 'down' && st.overviewActions.length > 0) {
        setOverviewIdx((i) => Math.min(st.overviewActions.length - 1, i + 1));
      } else if (action === 'confirm' && st.overviewActions[st.overviewIdx]) {
        st.overviewActions[st.overviewIdx].onSelect();
      }
    };
    return () => {
      navHandlerRef.current = null;
    };
  }, [navHandlerRef]);

  const movieActions = overviewActions
    .map((act, idx) => ({ act, idx }))
    .filter((x) => x.act.section === 'movie');
  const seriesActions = overviewActions
    .map((act, idx) => ({ act, idx }))
    .filter((x) => x.act.section === 'series');
  const tmdbActions = overviewActions
    .map((act, idx) => ({ act, idx }))
    .filter((x) => x.act.section === 'tmdb');

  return (
    <div
      className="opm-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Pastas de Mídia"
    >
      <div className="opm-modal" onClick={(e) => e.stopPropagation()}>
        {browseType ? (
          <>
            <header className="opm-modal-head">
              <div>
                <h2>Selecionar pasta de {browseType === 'movie' ? 'Filmes' : 'Séries'}</h2>
                <p className="opm-modal-path">
                  {listing?.isRoot ? 'Acesso rápido e discos' : listing?.currentPath || ''}
                </p>
              </div>
              <button type="button" className="opm-btn" onClick={() => setBrowseType(null)}>
                Voltar
              </button>
            </header>

            <div className="opm-browse-cta-bar">
              <div className="opm-browse-cta-left">
                {listing && !listing.isRoot && (
                  <button
                    type="button"
                    className="opm-btn"
                    disabled={loadingDir}
                    onClick={() => void loadDirectory(listing.parentPath || '')}
                  >
                    ↑ Pasta anterior
                  </button>
                )}
                <button
                  type="button"
                  className="opm-btn"
                  disabled={busy}
                  onClick={() => void handlePickNative(browseType)}
                >
                  Usar seletor do Windows
                </button>
              </div>

              {listing && !listing.isRoot && (
                <button
                  type="button"
                  className="opm-btn is-primary"
                  disabled={busy}
                  onClick={() => void handleSelectCurrentFolder(listing.currentPath)}
                >
                  Selecionar esta pasta
                </button>
              )}
            </div>

            <div className="opm-modal-list">
              {loadingDir ? (
                <div className="opm-modal-empty">Carregando pastas...</div>
              ) : !listing || listing.entries.length === 0 ? (
                <div className="opm-modal-empty">
                  Nenhuma subpasta aqui. Use &quot;Selecionar esta pasta&quot; acima para adicionar este diretório.
                </div>
              ) : (
                listing.entries.map((entry, idx) => (
                  <button
                    key={entry.path}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`opm-folder-row ${idx === browseIdx ? 'is-focused' : ''}`}
                    onMouseEnter={() => setBrowseIdx(idx)}
                    onClick={() => void loadDirectory(entry.path)}
                  >
                    <span className="opm-folder-kind">
                      {entry.kind === 'drive' ? 'DISCO' : entry.kind === 'quick' ? 'ATALHO' : 'PASTA'}
                    </span>
                    <strong className="opm-folder-name">{entry.name}</strong>
                    <span className="opm-folder-path">{entry.path}</span>
                    {!listing.isRoot && (
                      <span
                        className="opm-folder-pick-chip"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleSelectCurrentFolder(entry.path);
                        }}
                      >
                        Usar
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>

            <footer className="opm-modal-footer">
              <PromptItem mode={inputMode} action="dpad-ud" label="Mover" />
              <PromptItem mode={inputMode} action="confirm" label="Entrar" />
              <PromptItem mode={inputMode} action="edit" label="Selecionar pasta" />
              <PromptItem mode={inputMode} action="back" label="Voltar" />
            </footer>
          </>
        ) : (
          <>
            <header className="opm-modal-head">
              <div>
                <h2>Pastas de Mídia</h2>
                <p className="opm-modal-path">Organize suas pastas de filmes e séries</p>
              </div>
              <button type="button" className="opm-btn" onClick={onClose}>
                Fechar
              </button>
            </header>

            <div className="opm-modal-list opm-modal-sections">
              <section className="opm-modal-section">
                <h3 className="opm-modal-section-title">Filmes</h3>
                {movieFolders.length === 0 && (
                  <p className="opm-modal-empty-inline">Nenhuma pasta de filmes configurada.</p>
                )}
                {movieActions.map(({ act, idx }) => (
                  <button
                    key={act.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    disabled={busy}
                    className={`opm-folder-row ${act.kind === 'add' ? 'is-add' : 'opm-folder-pill'} ${
                      idx === overviewIdx ? 'is-focused' : ''
                    }`}
                    onMouseEnter={() => setOverviewIdx(idx)}
                    onClick={act.onSelect}
                  >
                    <strong>{act.label}</strong>
                    {act.kind === 'folder' && <span className="opm-remove-chip">Remover</span>}
                  </button>
                ))}
              </section>

              <section className="opm-modal-section">
                <h3 className="opm-modal-section-title">Séries</h3>
                {seriesFolders.length === 0 && (
                  <p className="opm-modal-empty-inline">Nenhuma pasta de séries configurada.</p>
                )}
                {seriesActions.map(({ act, idx }) => (
                  <button
                    key={act.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    disabled={busy}
                    className={`opm-folder-row ${act.kind === 'add' ? 'is-add' : 'opm-folder-pill'} ${
                      idx === overviewIdx ? 'is-focused' : ''
                    }`}
                    onMouseEnter={() => setOverviewIdx(idx)}
                    onClick={act.onSelect}
                  >
                    <strong>{act.label}</strong>
                    {act.kind === 'folder' && <span className="opm-remove-chip">Remover</span>}
                  </button>
                ))}
              </section>

              {tmdbActions.length > 0 && (
                <section className="opm-modal-section">
                  {tmdbActions.map(({ act, idx }) => (
                    <button
                      key={act.id}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      disabled={busy}
                      className={`opm-folder-row is-subtle ${idx === overviewIdx ? 'is-focused' : ''}`}
                      onMouseEnter={() => setOverviewIdx(idx)}
                      onClick={act.onSelect}
                    >
                      <div className="opm-action-copy">
                        <strong>{act.label}</strong>
                        {act.sublabel && <small>{act.sublabel}</small>}
                      </div>
                    </button>
                  ))}

                  {showTmdbInput && (
                    <form
                      className="opm-tmdb-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveTmdbKey();
                      }}
                    >
                      <input
                        type="password"
                        className="opm-input"
                        placeholder="Cole sua TMDB_API_KEY"
                        value={tmdbInput}
                        onChange={(e) => setTmdbInput(e.target.value)}
                        autoFocus
                      />
                      <button type="submit" className="opm-btn is-primary" disabled={busy}>
                        Salvar
                      </button>
                    </form>
                  )}
                </section>
              )}
            </div>

            <footer className="opm-modal-footer">
              <PromptItem mode={inputMode} action="dpad-ud" label="Mover" />
              <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
              <PromptItem mode={inputMode} action="back" label="Fechar" />
            </footer>
          </>
        )}
      </div>
    </div>
  );
};
