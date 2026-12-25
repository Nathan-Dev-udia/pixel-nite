import React, { useEffect, useState } from 'react';
import { EmulatorPreset, EmulatorProfile, RomCandidate } from '../types';

interface EmulatorsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGetPresets: () => Promise<EmulatorPreset[]>;
  onGetEmulators: () => Promise<EmulatorProfile[]>;
  onSaveEmulator: (p: EmulatorProfile) => Promise<EmulatorProfile>;
  onDeleteEmulator: (id: string) => Promise<void>;
  onScanRoms: (emulatorId: string) => Promise<RomCandidate[]>;
  onImportRoms: (emulatorId: string, roms: RomCandidate[], fetchMetadata: boolean) => Promise<number>;
  onPickExecutable: () => Promise<string>;
  onPickDirectory: () => Promise<string>;
  onImported: () => Promise<void>;
}

function formatBytes(n: number): string {
  if (!n || n <= 0) return '';
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(0)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

const EMPTY_FORM: EmulatorProfile = {
  id: '',
  name: '',
  platform: '',
  executablePath: '',
  argsTemplate: '{rom}',
  romsFolder: '',
  extensions: ['.iso', '.chd', '.zip'],
  emulateXInput: true,
};

export const EmulatorsModal: React.FC<EmulatorsModalProps> = ({
  isOpen,
  onClose,
  onGetPresets,
  onGetEmulators,
  onSaveEmulator,
  onDeleteEmulator,
  onScanRoms,
  onImportRoms,
  onPickExecutable,
  onPickDirectory,
  onImported,
}) => {
  const [presets, setPresets] = useState<EmulatorPreset[]>([]);
  const [emulators, setEmulators] = useState<EmulatorProfile[]>([]);
  const [form, setForm] = useState<EmulatorProfile>(EMPTY_FORM);
  const [extText, setExtText] = useState('.iso, .chd, .zip');
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [fetchMeta, setFetchMeta] = useState(true);
  const [candidates, setCandidates] = useState<RomCandidate[]>([]);
  const [selectedRoms, setSelectedRoms] = useState<Set<string>>(new Set());
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const selectProfile = (p: EmulatorProfile) => {
    setForm({ ...p });
    setExtText((p.extensions || []).join(', '));
    setCandidates([]);
    setSelectedRoms(new Set());
    setStatusMsg('');
    setErrorMsg('');
  };

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setStatusMsg('');
    setCandidates([]);
    setSelectedRoms(new Set());
    Promise.all([onGetPresets(), onGetEmulators()])
      .then(([ps, list]) => {
        setPresets(ps || []);
        const items = list || [];
        setEmulators(items);
        if (items.length > 0) {
          selectProfile(items[0]);
        } else {
          setForm(EMPTY_FORM);
          setExtText('.iso, .chd, .zip');
        }
      })
      .catch((err) => setErrorMsg(String(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const applyPreset = (preset: EmulatorPreset) => {
    setForm({
      id: '',
      name: preset.name,
      platform: preset.platform,
      executablePath: preset.exeHints?.[0] || '',
      argsTemplate: preset.argsTemplate || '{rom}',
      romsFolder: '',
      extensions: preset.extensions || [],
      emulateXInput: true,
    });
    setExtText((preset.extensions || []).join(', '));
    setCandidates([]);
    setSelectedRoms(new Set());
    setStatusMsg(`Modelo "${preset.name}" carregado. Ajuste o executável e a pasta de ROMs.`);
    setErrorMsg('');
  };

  const handleSave = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setSaving(true);
    try {
      const exts = extText
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await onSaveEmulator({ ...form, extensions: exts });
      const list = (await onGetEmulators()) || [];
      setEmulators(list);
      selectProfile(saved);
      setStatusMsg(`Emulador "${saved.name}" salvo com sucesso!`);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!form.id) return;
    setErrorMsg('');
    try {
      await onDeleteEmulator(form.id);
      const list = (await onGetEmulators()) || [];
      setEmulators(list);
      if (list.length > 0) selectProfile(list[0]);
      else {
        setForm(EMPTY_FORM);
        setExtText('.iso, .chd, .zip');
      }
      setStatusMsg('Emulador removido.');
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleScan = async () => {
    setErrorMsg('');
    setStatusMsg('');
    let targetId = form.id;
    if (!targetId) {
      setErrorMsg('Salve o perfil do emulador antes de escanear ROMs.');
      return;
    }
    setScanning(true);
    try {
      const exts = extText
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      await onSaveEmulator({ ...form, extensions: exts });
      const list = (await onScanRoms(targetId)) || [];
      setCandidates(list);
      const fresh = new Set(list.filter((c) => !c.alreadyAdded).map((c) => c.romPath));
      setSelectedRoms(fresh);
      setStatusMsg(
        list.length === 0
          ? 'Nenhuma ROM encontrada com as extensões configuradas.'
          : `${list.length} ROM(s) encontrada(s). ${fresh.size} nova(s) selecionada(s).`
      );
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setScanning(false);
    }
  };

  const handleImport = async () => {
    if (!form.id) return;
    const picked = candidates.filter((c) => selectedRoms.has(c.romPath) && !c.alreadyAdded);
    if (picked.length === 0) return;
    setImporting(true);
    setErrorMsg('');
    try {
      const added = await onImportRoms(form.id, picked, fetchMeta);
      await onImported();
      const updated = (await onScanRoms(form.id)) || [];
      setCandidates(updated);
      setSelectedRoms(new Set());
      setStatusMsg(`${added} jogo(s) importado(s) para a biblioteca!`);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Emuladores e ROMs">
      <div className="modal dm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Emuladores &amp; ROMs</h2>
            <p className="dm-sub">Configure emuladores nativos (RetroArch, PCSX2, RPCS3, Dolphin e outros) e importe ROMs automaticamente.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">✕</button>
        </div>

        <div className="dm-two-pane">
          <aside className="dm-sidebar">
            <div className="dm-section-label">Configurados ({emulators.length})</div>
            <div className="dm-list">
              {emulators.length === 0 && (
                <div className="dm-empty-small">Nenhum emulador ainda. Escolha um modelo abaixo.</div>
              )}
              {emulators.map((emu) => (
                <button
                  key={emu.id}
                  type="button"
                  className={`dm-list-item ${form.id === emu.id ? 'active' : ''}`}
                  onClick={() => selectProfile(emu)}
                >
                  <strong>{emu.name}</strong>
                  <small>{emu.platform}</small>
                </button>
              ))}
            </div>

            <div className="dm-section-label">Adicionar por modelo</div>
            <div className="dm-preset-grid">
              {presets.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  className="dm-preset-chip"
                  onClick={() => applyPreset(pr)}
                >
                  + {pr.name}
                </button>
              ))}
            </div>
          </aside>

          <div className="dm-content">
            {errorMsg && <div className="dm-alert is-error">{errorMsg}</div>}
            {statusMsg && <div className="dm-alert is-ok">{statusMsg}</div>}

            <div className="dm-grid-2">
              <label className="dm-field">
                <span>Nome do emulador</span>
                <input
                  type="text"
                  value={form.name}
                  placeholder="Ex.: PCSX2 (PS2)"
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                />
              </label>
              <label className="dm-field">
                <span>Plataforma</span>
                <input
                  type="text"
                  value={form.platform}
                  placeholder="Ex.: PlayStation 2"
                  onChange={(e) => setForm((f) => ({ ...f, platform: e.target.value }))}
                />
              </label>
            </div>

            <label className="dm-field">
              <span>Executável (.exe)</span>
              <div className="dm-input-row">
                <input
                  type="text"
                  value={form.executablePath}
                  placeholder="C:\Program Files\PCSX2\pcsx2-qt.exe"
                  onChange={(e) => setForm((f) => ({ ...f, executablePath: e.target.value }))}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={async () => {
                    const p = await onPickExecutable();
                    if (p) setForm((f) => ({ ...f, executablePath: p }));
                  }}
                >
                  Procurar
                </button>
              </div>
            </label>

            <label className="dm-field">
              <span>Pasta de ROMs</span>
              <div className="dm-input-row">
                <input
                  type="text"
                  value={form.romsFolder}
                  placeholder="D:\ROMs\PS2"
                  onChange={(e) => setForm((f) => ({ ...f, romsFolder: e.target.value }))}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={async () => {
                    const dir = await onPickDirectory();
                    if (dir) setForm((f) => ({ ...f, romsFolder: dir }));
                  }}
                >
                  Escolher pasta
                </button>
              </div>
            </label>

            <div className="dm-grid-2">
              <label className="dm-field">
                <span>Argumentos (use <code>{'{rom}'}</code>)</span>
                <input
                  type="text"
                  value={form.argsTemplate}
                  onChange={(e) => setForm((f) => ({ ...f, argsTemplate: e.target.value }))}
                />
              </label>
              <label className="dm-field">
                <span>Extensões (separadas por vírgula)</span>
                <input
                  type="text"
                  value={extText}
                  onChange={(e) => setExtText(e.target.value)}
                />
              </label>
            </div>

            <label className="dm-check-row">
              <input
                type="checkbox"
                checked={form.emulateXInput}
                onChange={(e) => setForm((f) => ({ ...f, emulateXInput: e.target.checked }))}
              />
              <span>Ativar emulação Xbox 360 (DualShock 4) ao abrir jogos deste emulador</span>
            </label>

            <div className="dm-actions-row">
              <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
                {saving ? 'Salvando...' : form.id ? 'Salvar alterações' : 'Criar emulador'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!form.id || scanning}
                onClick={handleScan}
              >
                {scanning ? 'Escaneando...' : 'Escanear ROMs'}
              </button>
              {form.id && (
                <button type="button" className="btn btn-danger" onClick={handleDelete}>
                  Excluir
                </button>
              )}
            </div>

            {candidates.length > 0 && (
              <div className="dm-rom-results">
                <div className="dm-rom-head">
                  <strong>ROMs encontradas ({candidates.length})</strong>
                  <label className="dm-check-inline">
                    <input
                      type="checkbox"
                      checked={fetchMeta}
                      onChange={(e) => setFetchMeta(e.target.checked)}
                    />
                    <span>Buscar capas PT-BR ao importar</span>
                  </label>
                </div>
                <div className="dm-rom-list">
                  {candidates.map((c) => {
                    const checked = selectedRoms.has(c.romPath);
                    return (
                      <label
                        key={c.romPath}
                        className={`dm-rom-item ${c.alreadyAdded ? 'is-added' : ''}`}
                      >
                        <input
                          type="checkbox"
                          disabled={c.alreadyAdded}
                          checked={c.alreadyAdded || checked}
                          onChange={() => {
                            setSelectedRoms((prev) => {
                              const next = new Set(prev);
                              if (next.has(c.romPath)) next.delete(c.romPath);
                              else next.add(c.romPath);
                              return next;
                            });
                          }}
                        />
                        <div className="dm-rom-meta">
                          <strong>{c.title}</strong>
                          <small>
                            {c.fileName}
                            {c.sizeBytes > 0 ? ` · ${formatBytes(c.sizeBytes)}` : ''}
                          </small>
                        </div>
                        {c.alreadyAdded && <span className="dm-pill">Já importada</span>}
                      </label>
                    );
                  })}
                </div>
                <div className="dm-actions-row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={importing || selectedRoms.size === 0}
                    onClick={handleImport}
                  >
                    {importing ? 'Importando...' : `Importar ${selectedRoms.size} selecionada(s)`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
