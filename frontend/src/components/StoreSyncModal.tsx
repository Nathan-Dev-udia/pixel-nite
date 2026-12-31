import React, { useCallback, useEffect, useState } from 'react';
import { StoreGame, StoreID, StoreImportResult } from '../types';

const STORE_LABELS: Record<StoreID, { name: string; color: string }> = {
  epic: { name: 'Epic Games', color: '#e2e8f0' },
  gog: { name: 'GOG Galaxy', color: '#c084fc' },
  xbox: { name: 'Xbox / PC Game Pass', color: '#4ade80' },
  ubisoft: { name: 'Ubisoft Connect', color: '#60a5fa' },
  ea: { name: 'EA App', color: '#fb7185' },
};

interface StoreSyncModalProps {
  storeId: StoreID | null;
  embedded?: boolean;
  onClose: () => void;
  onScanStore: (storeId: StoreID) => Promise<StoreGame[]>;
  onImportGames: (
    storeId: StoreID,
    games: StoreGame[],
    fetchMetadata: boolean
  ) => Promise<StoreImportResult>;
}

export const StoreSyncModal: React.FC<StoreSyncModalProps> = ({
  storeId,
  embedded = false,
  onClose,
  onScanStore,
  onImportGames,
}) => {
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [games, setGames] = useState<StoreGame[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [fetchMetadata, setFetchMetadata] = useState(true);
  const [error, setError] = useState('');
  const [result, setResult] = useState<StoreImportResult | null>(null);

  const gameKey = (g: StoreGame) => `${g.store}:${g.storeAppId || g.title}`;

  const runScan = useCallback(
    async (id: StoreID) => {
      setLoading(true);
      setError('');
      setResult(null);
      try {
        const list = (await onScanStore(id)) || [];
        setGames(list);
        const pre = new Set<string>();
        for (const g of list) {
          if (!g.alreadyAdded) pre.add(gameKey(g));
        }
        setSelectedKeys(pre);
      } catch (err) {
        setError(String(err));
        setGames([]);
      } finally {
        setLoading(false);
      }
    },
    [onScanStore]
  );

  useEffect(() => {
    if (!storeId) return;
    runScan(storeId);
  }, [storeId, runScan]);

  if (!storeId) return null;

  const meta = STORE_LABELS[storeId];

  const toggleItem = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedKeys.size === games.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(games.map(gameKey)));
    }
  };

  const handleImport = async () => {
    if (importing || selectedKeys.size === 0) return;
    setImporting(true);
    setError('');
    setResult(null);
    try {
      const chosen = games.filter((g) => selectedKeys.has(gameKey(g)));
      const res = await onImportGames(storeId, chosen, fetchMetadata);
      setResult(res);
      await runScan(storeId);
    } catch (err) {
      setError(String(err));
    } finally {
      setImporting(false);
    }
  };

  const innerContent = (
    <>
        <div className={embedded ? 'store-modal-body gm-embedded-body' : 'modal-body store-modal-body'}>
          {loading ? (
            <div className="steam-waiting-row">
              <span className="steam-spinner" aria-hidden="true" />
              <span>Escaneando jogos de {meta.name}...</span>
            </div>
          ) : games.length === 0 ? (
            <div className="store-empty-box">
              <strong>Nenhum jogo de {meta.name} detectado neste PC.</strong>
              <small>
                Verifique se o launcher está instalado e se há jogos baixados localmente. Você também pode adicionar manualmente via <em>Escanear pasta</em>.
              </small>
            </div>
          ) : (
            <>
              <div className="store-list-head">
                <span>
                  {games.length} jogo(s) encontrado(s) · {selectedKeys.size} selecionado(s)
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={toggleAll}>
                  {selectedKeys.size === games.length ? 'Desmarcar todos' : 'Marcar todos'}
                </button>
              </div>

              <div className="store-list">
                {games.map((g) => {
                  const key = gameKey(g);
                  const checked = selectedKeys.has(key);
                  const launchKind = g.launchUri && storeId !== 'gog' && storeId !== 'ea'
                    ? 'Launcher'
                    : '.exe';
                  return (
                    <label
                      key={key}
                      className={`store-item ${checked ? 'checked' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(key)}
                      />
                      <div className="store-item-info">
                        <strong>{g.title}</strong>
                        <small>{g.installDir || g.workingDir || g.launchUri}</small>
                      </div>
                      <div className="store-item-badges">
                        <span className="gm-pill">{launchKind}</span>
                        {g.alreadyAdded && (
                          <span className="gm-pill is-steam">Na biblioteca</span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>

              <label className="scan-check-label">
                <input
                  type="checkbox"
                  checked={fetchMetadata}
                  onChange={(e) => setFetchMetadata(e.target.checked)}
                />
                <span>Baixar capas, sinopses e troféus (PT-BR) após importar</span>
              </label>
            </>
          )}

          {result && (
            <div className="steam-summary-box">
              <strong>{result.message}</strong>
              {result.metadataFetched > 0 && (
                <small>{result.metadataFetched} capa(s) e metadados PT-BR atualizados</small>
              )}
            </div>
          )}

          {error && <div className="steam-error-box">{error}</div>}
        </div>

        <div className={embedded ? 'gm-embedded-footer' : 'modal-footer'}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => runScan(storeId)}
            disabled={loading || importing}
          >
            Reescanear
          </button>
          <div className="footer-right">
            {!embedded && (
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Fechar
              </button>
            )}
            {games.length > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleImport}
                disabled={importing || selectedKeys.size === 0}
              >
                {importing
                  ? 'Importando...'
                  : `Importar ${selectedKeys.size} jogo(s)`}
              </button>
            )}
          </div>
        </div>
    </>
  );

  if (embedded) {
    return (
      <div className="gm-embedded-store">
        <div className="gm-embedded-store-head">
          <strong style={{ color: meta.color }}>{meta.name}</strong>
          <small>Jogos detectados automaticamente nesta loja no seu PC</small>
        </div>
        {innerContent}
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal store-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 style={{ color: meta.color }}>{meta.name}</h2>
            <small className="scan-subtitle">
              Jogos detectados automaticamente nesta loja no seu PC
            </small>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>
        {innerContent}
      </div>
    </div>
  );
};
