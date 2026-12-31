import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capture, Game } from '../types';

interface CapturesViewProps {
  captures: Capture[];
  games?: Game[];
  capturing?: boolean;
  variant?: 'default' | 'ps4';
  onBack?: () => void;
  onCaptureNow: () => void;
  onImportImage: () => void;
  onCopyCapture?: (id: string) => Promise<void> | void;
  onDeleteCapture: (id: string) => void;
  onOpenFolder: () => void;
}

function formatCaptureDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function captureUrl(fileName: string): string {
  return `/local-media/captures/${encodeURIComponent(fileName)}`;
}

export const CapturesView: React.FC<CapturesViewProps> = ({
  captures,
  games = [],
  capturing = false,
  variant = 'default',
  onBack,
  onCaptureNow,
  onImportImage,
  onCopyCapture,
  onDeleteCapture,
  onOpenFolder,
}) => {
  const [selectedGameFolder, setSelectedGameFolder] = useState<string | null>(null);
  const [ps4Folder, setPs4Folder] = useState<string | null>(null);
  const [ps4FocusIdx, setPs4FocusIdx] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const handleCopy = useCallback(
    async (id: string) => {
      if (!onCopyCapture) return;
      try {
        await onCopyCapture(id);
        setCopiedId(id);
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1800);
      } catch {
        setCopiedId(null);
      }
    },
    [onCopyCapture]
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const gameCoverByTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of games) {
      const img = g.coverDataUrl || g.coverUrl || g.heroDataUrl || g.heroUrl || '';
      if (img && g.title) map.set(g.title, img);
    }
    return map;
  }, [games]);

  const gameFolders = useMemo(() => {
    const map = new Map<
      string,
      { title: string; count: number; latestFile: string; latestDate: string; coverUrl: string }
    >();
    for (const c of captures) {
      const title = c.gameTitle || 'Captura de Tela';
      const existing = map.get(title);
      if (existing) {
        existing.count += 1;
        if (c.createdAt > existing.latestDate) {
          existing.latestDate = c.createdAt;
          existing.latestFile = c.fileName;
        }
      } else {
        map.set(title, {
          title,
          count: 1,
          latestFile: c.fileName,
          latestDate: c.createdAt,
          coverUrl: gameCoverByTitle.get(title) || '',
        });
      }
    }
    return [...map.values()].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }, [captures, gameCoverByTitle]);

  const visibleCaptures = useMemo(() => {
    if (variant === 'ps4') {
      if (!ps4Folder || ps4Folder === '__all__') return captures;
      return captures.filter((c) => (c.gameTitle || 'Captura de Tela') === ps4Folder);
    }
    if (!selectedGameFolder) return captures;
    return captures.filter((c) => (c.gameTitle || 'Captura de Tela') === selectedGameFolder);
  }, [captures, selectedGameFolder, ps4Folder, variant]);

  const ps4Folders = useMemo(() => {
    return [
      { id: '__all__', title: 'Todos', count: captures.length, latestFile: '' },
      ...gameFolders.map((item) => ({ id: item.title, ...item })),
    ];
  }, [captures.length, gameFolders]);

  useEffect(() => {
    if (
      selectedGameFolder !== null &&
      !gameFolders.some((f) => f.title === selectedGameFolder)
    ) {
      setSelectedGameFolder(null);
    }
  }, [selectedGameFolder, gameFolders]);

  useEffect(() => {
    if (variant !== 'default' || selectedGameFolder === null || lightboxIndex !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setSelectedGameFolder(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [variant, selectedGameFolder, lightboxIndex]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    if (visibleCaptures.length === 0) {
      setLightboxIndex(null);
      return;
    }
    if (lightboxIndex >= visibleCaptures.length) {
      setLightboxIndex(visibleCaptures.length - 1);
    }
  }, [lightboxIndex, visibleCaptures.length]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightboxIndex(null);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && onCopyCapture) {
        const cap = visibleCaptures[lightboxIndex];
        if (cap) {
          e.preventDefault();
          e.stopPropagation();
          handleCopy(cap.id);
        }
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((curr) =>
          curr === null ? null : (curr + 1) % visibleCaptures.length
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((curr) =>
          curr === null
            ? null
            : (curr - 1 + visibleCaptures.length) % visibleCaptures.length
        );
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lightboxIndex, visibleCaptures, onCopyCapture, handleCopy]);

  useEffect(() => {
    if (variant !== 'ps4' || ps4Folder === null || lightboxIndex !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPs4Folder(null);
        setPs4FocusIdx(0);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [variant, ps4Folder, lightboxIndex]);

  const activeCapture =
    lightboxIndex !== null ? visibleCaptures[lightboxIndex] || null : null;

  const lightboxMarkup =
    activeCapture && lightboxIndex !== null ? (
      <div
        className="capture-lightbox"
        onClick={() => setLightboxIndex(null)}
        role="dialog"
        aria-modal="true"
        aria-label={`Visualização de captura: ${activeCapture.gameTitle}`}
      >
        <div
          className="capture-lightbox-inner"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="capture-lightbox-top">
            <div>
              <strong>{activeCapture.gameTitle}</strong>
              <span>
                {formatCaptureDate(activeCapture.createdAt)}
                {activeCapture.width > 0 && activeCapture.height > 0
                  ? ` · ${activeCapture.width}×${activeCapture.height}`
                  : ''}
              </span>
            </div>
            <div className="capture-lightbox-actions">
              {onCopyCapture && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleCopy(activeCapture.id)}
                  title="Copiar imagem (Ctrl+C)"
                >
                  {copiedId === activeCapture.id ? '✓ Copiada!' : 'Copiar imagem'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  const idToDelete = activeCapture.id;
                  if (visibleCaptures.length <= 1) {
                    setLightboxIndex(null);
                  }
                  onDeleteCapture(idToDelete);
                }}
              >
                Excluir
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setLightboxIndex(null)}
              >
                Fechar (Esc)
              </button>
            </div>
          </div>

          <div className="capture-lightbox-stage">
            {visibleCaptures.length > 1 && (
              <button
                type="button"
                className="capture-nav-btn prev"
                onClick={() =>
                  setLightboxIndex(
                    (lightboxIndex - 1 + visibleCaptures.length) % visibleCaptures.length
                  )
                }
                aria-label="Captura anterior"
              >
                ‹
              </button>
            )}

            <img
              src={captureUrl(activeCapture.fileName)}
              alt={activeCapture.gameTitle}
            />

            {visibleCaptures.length > 1 && (
              <button
                type="button"
                className="capture-nav-btn next"
                onClick={() =>
                  setLightboxIndex((lightboxIndex + 1) % visibleCaptures.length)
                }
                aria-label="Próxima captura"
              >
                ›
              </button>
            )}
          </div>
        </div>
      </div>
    ) : null;

  if (variant === 'ps4') {
    const folderTitle =
      ps4Folder === '__all__' ? 'Todos' : ps4Folder || '';

    return (
      <section className="ps4-captures-view" aria-label="Galeria de Capturas PlayStation 4">
        <header className="ps4-page-header">
          <div className="ps4-page-breadcrumb">
            {ps4Folder !== null ? (
              <>
                <button
                  type="button"
                  className="ps4-cfg-back-btn"
                  onClick={() => {
                    setPs4Folder(null);
                    setPs4FocusIdx(0);
                  }}
                >
                  <svg className="settings-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M19 12H5M11 6l-6 6 6 6" />
                  </svg>
                  <span>Galeria de Capturas</span>
                </button>
                <span className="ps4-cfg-sep" aria-hidden="true">›</span>
                <h1>{folderTitle}</h1>
              </>
            ) : (
              <>
                {onBack && (
                  <>
                    <button
                      type="button"
                      className="ps4-cfg-back-btn"
                      onClick={onBack}
                    >
                      <svg
                        className="settings-svg-icon"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M19 12H5M11 6l-6 6 6 6" />
                      </svg>
                      <span>Início</span>
                    </button>
                    <span className="ps4-cfg-sep" aria-hidden="true">›</span>
                  </>
                )}
                <h1>Galeria de Capturas</h1>
              </>
            )}
          </div>
          <div className="ps4-page-header-actions">
            <button
              type="button"
              className="ps4-outline-btn"
              onClick={onCaptureNow}
              disabled={capturing}
            >
              {capturing ? 'Capturando...' : 'Capturar agora'}
            </button>
            <button
              type="button"
              className="ps4-outline-btn"
              onClick={onImportImage}
            >
              Importar imagem
            </button>
            <button
              type="button"
              className="ps4-outline-btn"
              onClick={onOpenFolder}
            >
              Abrir pasta
            </button>
          </div>
        </header>

        <div className="ps4-captures-body">
          {ps4Folder === null ? (
            <div className="ps4-cap-wrap">
              <div className="ps4-cap-grid">
                {ps4Folders.map((folder, idx) => {
                  const isAll = folder.id === '__all__';
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      className={`ps4-cap-card ${ps4FocusIdx === idx ? 'selected' : ''}`}
                      onMouseEnter={() => setPs4FocusIdx(idx)}
                      onClick={() => {
                        setPs4FocusIdx(idx);
                        setPs4Folder(folder.id);
                      }}
                    >
                      <div className={`ps4-cap-media ${isAll ? 'is-all' : ''}`}>
                        {isAll ? (
                          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M3 6a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z" />
                          </svg>
                        ) : (
                          <img
                            src={captureUrl(folder.latestFile)}
                            alt={folder.title}
                            loading="lazy"
                          />
                        )}
                      </div>
                      <div className={`ps4-cap-info ${isAll ? 'is-all' : ''}`}>
                        <strong>{folder.title}</strong>
                        <span>
                          {folder.count} {folder.count === 1 ? 'captura' : 'capturas'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="ps4-list-rail" aria-hidden="true">
                <div className="ps4-list-rail-thumb" style={{ height: '38%', top: '0%' }} />
              </div>
            </div>
          ) : visibleCaptures.length === 0 ? (
            <div className="trophies-empty ps4-empty">
              <h3>Nenhuma captura nesta pasta</h3>
              <p>Pressione F12 durante um jogo ou clique em &ldquo;Capturar agora&rdquo;.</p>
            </div>
          ) : (
            <div className="ps4-cap-grid ps4-cap-shots-grid">
              {visibleCaptures.map((cap, idx) => (
                <button
                  key={cap.id}
                  type="button"
                  className="ps4-cap-shot"
                  onClick={() => setLightboxIndex(idx)}
                >
                  <img src={captureUrl(cap.fileName)} alt={cap.gameTitle} loading="lazy" />
                  <div className="ps4-cap-shot-meta">
                    <strong title={cap.gameTitle}>{cap.gameTitle}</strong>
                    <span>{formatCaptureDate(cap.createdAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {lightboxMarkup}
      </section>
    );
  }

  return (
    <section className="captures-view" aria-label="Galeria de capturas de tela">
      <div className="captures-header">
        <div>
          {selectedGameFolder !== null ? (
            <div className="captures-breadcrumb">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedGameFolder(null)}
              >
                ← Voltar para jogos
              </button>
              <div>
                <h2>{selectedGameFolder}</h2>
                <p className="captures-subtitle">
                  {visibleCaptures.length} {visibleCaptures.length === 1 ? 'captura' : 'capturas'}
                </p>
              </div>
            </div>
          ) : (
            <>
              <h2>Capturas de Tela</h2>
              <p className="captures-subtitle">
                {captures.length} captura(s) em {gameFolders.length} {gameFolders.length === 1 ? 'jogo' : 'jogos'} · Pressione <kbd>F12</kbd> durante um jogo para printar.
              </p>
            </>
          )}
        </div>

        <div className="captures-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onCaptureNow}
            disabled={capturing}
          >
            {capturing ? 'Capturando...' : '📷 Capturar agora'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onImportImage}
          >
            🖼 Importar imagem
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onOpenFolder}
          >
            📂 Abrir pasta
          </button>
        </div>
      </div>

      {captures.length === 0 ? (
        <div className="captures-empty">
          <span className="captures-empty-icon" aria-hidden="true">
            📸
          </span>
          <h3>Nenhuma captura ainda</h3>
          <p>
            Pressione <kbd>F12</kbd> enquanto estiver jogando para salvar um print
            automaticamente, ou clique em &ldquo;Capturar agora&rdquo; / &ldquo;Importar
            imagem&rdquo;.
          </p>
          <div className="captures-empty-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onCaptureNow}
              disabled={capturing}
            >
              {capturing ? 'Capturando...' : '📷 Capturar agora'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onImportImage}
            >
              🖼 Importar imagem
            </button>
          </div>
        </div>
      ) : selectedGameFolder === null ? (
        <div className="captures-folder-grid">
          {gameFolders.map((folder) => (
            <button
              key={folder.title}
              type="button"
              className="capture-folder-card"
              onClick={() => setSelectedGameFolder(folder.title)}
            >
              <div className="capture-folder-thumb">
                <img
                  src={captureUrl(folder.latestFile)}
                  alt={folder.title}
                  loading="lazy"
                />
                <span className="capture-folder-badge">
                  {folder.count} {folder.count === 1 ? 'captura' : 'capturas'}
                </span>
              </div>
              <div className="capture-meta">
                <strong title={folder.title}>{folder.title}</strong>
                <span>Última: {formatCaptureDate(folder.latestDate)}</span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="captures-grid">
          {visibleCaptures.map((cap, idx) => (
            <article
              key={cap.id}
              className="capture-card"
              onClick={() => setLightboxIndex(idx)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setLightboxIndex(idx);
                }
              }}
            >
              <div className="capture-media">
                <img src={captureUrl(cap.fileName)} alt={cap.gameTitle} loading="lazy" />
              </div>
              <div className="capture-meta">
                <strong title={cap.gameTitle}>{cap.gameTitle}</strong>
                <span>{formatCaptureDate(cap.createdAt)}</span>
              </div>
            </article>
          ))}
        </div>
      )}

      {lightboxMarkup}
    </section>
  );
};
