import React, { useEffect, useMemo, useState } from 'react';
import { GameInput, ScanCandidate, ScanResult } from '../types';

interface ScanModalProps {
  isOpen: boolean;
  scanFolders: string[];
  onClose: () => void;
  onPickDirectory: (title: string) => Promise<string>;
  onScanFolder: (dir: string) => Promise<ScanResult>;
  onScanConfiguredFolders: () => Promise<ScanResult[]>;
  onSaveScanFolders: (folders: string[]) => Promise<void>;
  onImportGames: (inputs: GameInput[]) => Promise<number>;
}

interface ReviewItem {
  candidate: ScanCandidate;
  selected: boolean;
  title: string;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function mergeScanResults(results: ScanResult[]): {
  items: ReviewItem[];
  totalScanned: number;
  filteredCount: number;
  alreadyInLib: number;
  roots: string[];
} {
  const seen = new Set<string>();
  const items: ReviewItem[] = [];
  let totalScanned = 0;
  let filteredCount = 0;
  let alreadyInLib = 0;
  const roots: string[] = [];

  for (const res of results) {
    if (!res) continue;
    roots.push(res.rootDir);
    totalScanned += res.totalScanned || 0;
    filteredCount += res.filteredCount || 0;
    alreadyInLib += res.alreadyInLib || 0;
    for (const c of res.candidates || []) {
      const key = c.executablePath.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        candidate: c,
        selected: Boolean(c.recommended && !c.alreadyAdded),
        title: c.title,
      });
    }
  }

  return { items, totalScanned, filteredCount, alreadyInLib, roots };
}

export const ScanModal: React.FC<ScanModalProps> = ({
  isOpen,
  scanFolders,
  onClose,
  onPickDirectory,
  onScanFolder,
  onScanConfiguredFolders,
  onSaveScanFolders,
  onImportGames,
}) => {
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [hasScanned, setHasScanned] = useState(false);
  const [scannedRoots, setScannedRoots] = useState<string[]>([]);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [totalScanned, setTotalScanned] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [alreadyInLib, setAlreadyInLib] = useState(0);

  const [filterQuery, setFilterQuery] = useState('');
  const [showFiltered, setShowFiltered] = useState(false);
  const [showAlreadyAdded, setShowAlreadyAdded] = useState(false);
  const [emulateXInput, setEmulateXInput] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setScanning(false);
    setImporting(false);
    setHasScanned(false);
    setScannedRoots([]);
    setItems([]);
    setTotalScanned(0);
    setFilteredCount(0);
    setAlreadyInLib(0);
    setFilterQuery('');
    setShowFiltered(false);
    setShowAlreadyAdded(false);
    setEmulateXInput(true);
    setFoldersOpen(scanFolders.length > 0);
  }, [isOpen, scanFolders.length]);

  const applyResults = (results: ScanResult[]) => {
    const merged = mergeScanResults(results);
    setItems(merged.items);
    setTotalScanned(merged.totalScanned);
    setFilteredCount(merged.filteredCount);
    setAlreadyInLib(merged.alreadyInLib);
    setScannedRoots(merged.roots);
    setHasScanned(true);
  };

  const handleScanSpecificFolder = async () => {
    setError('');
    try {
      const dir = await onPickDirectory('Selecionar pasta específica para escanear');
      if (!dir) return;
      setScanning(true);
      const res = await onScanFolder(dir);
      applyResults([res]);
    } catch (err) {
      setError(String(err));
    } finally {
      setScanning(false);
    }
  };

  const handleScanSavedOne = async (dir: string) => {
    setError('');
    setScanning(true);
    try {
      const res = await onScanFolder(dir);
      applyResults([res]);
    } catch (err) {
      setError(String(err));
    } finally {
      setScanning(false);
    }
  };

  const handleScanAllSaved = async () => {
    if (scanFolders.length === 0) return;
    setError('');
    setScanning(true);
    try {
      const results = await onScanConfiguredFolders();
      applyResults(results || []);
    } catch (err) {
      setError(String(err));
    } finally {
      setScanning(false);
    }
  };

  const handleAddConfiguredFolder = async () => {
    setError('');
    try {
      const dir = await onPickDirectory('Adicionar pasta raiz configurada (opcional)');
      if (!dir) return;
      const lower = dir.toLowerCase();
      if (scanFolders.some((f) => f.toLowerCase() === lower)) {
        return;
      }
      await onSaveScanFolders([...scanFolders, dir]);
      setFoldersOpen(true);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleRemoveConfiguredFolder = async (dir: string) => {
    setError('');
    try {
      await onSaveScanFolders(scanFolders.filter((f) => f !== dir));
    } catch (err) {
      setError(String(err));
    }
  };

  const visibleItems = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const c = item.candidate;
        if (!showFiltered && !c.likelyGame) return false;
        if (!showAlreadyAdded && c.alreadyAdded) return false;
        if (q) {
          const hay = `${item.title} ${c.fileName} ${c.relativePath} ${c.folderName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [items, filterQuery, showFiltered, showAlreadyAdded]);

  const selectedCount = useMemo(
    () => items.filter((item) => item.selected && !item.candidate.alreadyAdded).length,
    [items]
  );

  const toggleItem = (index: number) => {
    setItems((prev) =>
      prev.map((item, i) =>
        i === index && !item.candidate.alreadyAdded
          ? { ...item, selected: !item.selected }
          : item
      )
    );
  };

  const updateItemTitle = (index: number, nextTitle: string) => {
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, title: nextTitle } : item))
    );
  };

  const handleSelectRecommended = () => {
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        selected: Boolean(item.candidate.recommended && !item.candidate.alreadyAdded),
      }))
    );
  };

  const handleClearSelection = () => {
    setItems((prev) => prev.map((item) => ({ ...item, selected: false })));
  };

  const handleImport = async () => {
    const chosen = items.filter((item) => item.selected && !item.candidate.alreadyAdded);
    if (chosen.length === 0) return;

    setError('');
    setImporting(true);
    try {
      const inputs: GameInput[] = chosen.map((item) => ({
        title: item.title.trim() || item.candidate.title,
        executablePath: item.candidate.executablePath,
        workingDir: item.candidate.workingDir,
        args: '',
        coverDataUrl: '',
        heroDataUrl: '',
        emulateXInput,
      }));
      const imported = await onImportGames(inputs);
      if (imported > 0) {
        onClose();
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setImporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal scan-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Escanear pasta de jogos</h2>
            <small className="scan-subtitle">
              Ferramenta opcional — nada é escaneado automaticamente ao abrir o app.
            </small>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="modal-body scan-body">
          <div className="scan-top-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={scanning || importing}
              onClick={handleScanSpecificFolder}
            >
              {scanning ? 'Escaneando...' : 'Escanear pasta específica'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={scanning || importing}
              onClick={() => setFoldersOpen((v) => !v)}
            >
              {foldersOpen
                ? 'Ocultar pastas configuradas'
                : `Pastas configuradas (${scanFolders.length})`}
            </button>
          </div>

          {foldersOpen && (
            <section className="scan-folders-box">
              <div className="scan-folders-header">
                <div>
                  <strong>Pastas configuradas (opcional)</strong>
                  <small>
                    Salve suas pastas raiz de jogos para escanear com um clique quando quiser.
                  </small>
                </div>
                <div className="scan-folders-header-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={scanning || importing}
                    onClick={handleAddConfiguredFolder}
                  >
                    + Adicionar pasta
                  </button>
                  {scanFolders.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={scanning || importing}
                      onClick={handleScanAllSaved}
                    >
                      Escanear todas
                    </button>
                  )}
                </div>
              </div>

              {scanFolders.length === 0 ? (
                <p className="scan-folders-empty">
                  Nenhuma pasta salva ainda. Você pode adicionar uma ou usar &quot;Escanear pasta
                  específica&quot; acima sem salvar nada.
                </p>
              ) : (
                <ul className="scan-folders-list">
                  {scanFolders.map((dir) => (
                    <li key={dir} className="scan-folder-row">
                      <span className="scan-folder-path" title={dir}>
                        {dir}
                      </span>
                      <div className="scan-folder-row-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={scanning || importing}
                          onClick={() => handleScanSavedOne(dir)}
                        >
                          Escanear
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={scanning || importing}
                          onClick={() => handleRemoveConfiguredFolder(dir)}
                        >
                          Remover
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {error && <div className="form-error">{error}</div>}

          {!hasScanned ? (
            <div className="scan-placeholder">
              <p>
                Escolha uma <strong>pasta específica</strong> (como a pasta de um único jogo ou uma
                pasta com vários jogos) para listar os executáveis <code>.exe</code> encontrados.
              </p>
              <small>
                Instaladores, crash handlers e utilitários comuns são filtrados por padrão e você
                pode revisar tudo com checkboxes antes de importar.
              </small>
            </div>
          ) : (
            <section className="scan-results">
              <div className="scan-summary">
                <span>
                  <strong>{selectedCount}</strong> selecionado(s)
                </span>
                <span>
                  <strong>{totalScanned}</strong> executável(is) encontrado(s)
                </span>
                <span>
                  <strong>{alreadyInLib}</strong> já na biblioteca
                </span>
                <span>
                  <strong>{filteredCount}</strong> filtrado(s)
                </span>
              </div>

              {scannedRoots.length > 0 && (
                <div className="scan-roots-label" title={scannedRoots.join('\n')}>
                  Origem: {scannedRoots.join(' • ')}
                </div>
              )}

              <div className="scan-toolbar">
                <input
                  type="search"
                  className="search-input scan-filter-input"
                  placeholder="Filtrar por nome ou caminho..."
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                />
                <div className="scan-toolbar-checks">
                  <label className="scan-check-label">
                    <input
                      type="checkbox"
                      checked={showFiltered}
                      onChange={(e) => setShowFiltered(e.target.checked)}
                    />
                    <span>Mostrar filtrados ({filteredCount})</span>
                  </label>
                  <label className="scan-check-label">
                    <input
                      type="checkbox"
                      checked={showAlreadyAdded}
                      onChange={(e) => setShowAlreadyAdded(e.target.checked)}
                    />
                    <span>Mostrar já adicionados ({alreadyInLib})</span>
                  </label>
                </div>
                <div className="scan-toolbar-buttons">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleSelectRecommended}
                  >
                    Selecionar recomendados
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleClearSelection}
                  >
                    Limpar seleção
                  </button>
                </div>
              </div>

              {visibleItems.length === 0 ? (
                <div className="scan-empty-results">
                  Nenhum executável visível com os filtros atuais.
                </div>
              ) : (
                <div className="scan-list">
                  {visibleItems.map(({ item, index }) => {
                    const c = item.candidate;
                    return (
                      <div
                        key={c.executablePath}
                        className={`scan-item ${item.selected ? 'is-selected' : ''} ${
                          c.alreadyAdded ? 'is-added' : ''
                        } ${!c.likelyGame ? 'is-filtered' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="scan-item-check"
                          checked={item.selected}
                          disabled={c.alreadyAdded}
                          onChange={() => toggleItem(index)}
                          aria-label={`Selecionar ${item.title}`}
                        />

                        <div className="scan-item-content">
                          <div className="scan-item-top">
                            <input
                              type="text"
                              className="scan-title-input"
                              value={item.title}
                              disabled={c.alreadyAdded}
                              onChange={(e) => updateItemTitle(index, e.target.value)}
                              aria-label="Título do jogo"
                            />
                            <div className="scan-item-badges">
                              {c.recommended && !c.alreadyAdded && (
                                <span className="scan-badge recommended">Recomendado</span>
                              )}
                              {c.alreadyAdded && (
                                <span className="scan-badge added">Já na biblioteca</span>
                              )}
                              {!c.likelyGame && c.filteredReason && (
                                <span className="scan-badge filtered">{c.filteredReason}</span>
                              )}
                            </div>
                          </div>
                          <div className="scan-item-meta" title={c.executablePath}>
                            <span className="scan-item-path">{c.relativePath || c.fileName}</span>
                            <span className="scan-item-size">{formatFileSize(c.sizeBytes)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>

        <div className="modal-footer scan-footer">
          <label className="scan-check-label">
            <input
              type="checkbox"
              checked={emulateXInput}
              onChange={(e) => setEmulateXInput(e.target.checked)}
            />
            <span>Ativar emulação XInput nos importados</span>
          </label>
          <div className="scan-footer-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={selectedCount === 0 || scanning || importing}
              onClick={handleImport}
            >
              {importing
                ? 'Importando...'
                : `Importar selecionados (${selectedCount})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
