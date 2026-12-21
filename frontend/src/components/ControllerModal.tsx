import React, { useEffect, useState } from 'react';
import { ControllerSettings, LightbarMode } from '../types';

export const DEFAULT_CONTROLLER_SETTINGS: ControllerSettings = {
  lightbarMode: 'static',
  lightbarColor: '#3b82f6',
  leftStickDeadzone: 8,
  rightStickDeadzone: 8,
  triggerDeadzone: 5,
  invertLeftY: false,
  invertRightY: false,
  swapFaceButtons: false,
};

const COLOR_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'Azul PlayStation', value: '#3b82f6' },
  { label: 'Ciano', value: '#06b6d4' },
  { label: 'Verde Xbox', value: '#22c55e' },
  { label: 'Roxo', value: '#8b5cf6' },
  { label: 'Rosa', value: '#ec4899' },
  { label: 'Vermelho', value: '#ef4444' },
  { label: 'Laranja', value: '#f97316' },
  { label: 'Âmbar', value: '#f59e0b' },
  { label: 'Branco', value: '#f8fafc' },
];

interface ControllerModalProps {
  isOpen: boolean;
  value: ControllerSettings;
  onClose: () => void;
  onSave: (next: ControllerSettings) => Promise<void>;
}

interface StickPair {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  connected: boolean;
}

function StickRadar({
  label,
  x,
  y,
  deadzonePercent,
}: {
  label: string;
  x: number;
  y: number;
  deadzonePercent: number;
}) {
  const mag = Math.sqrt(x * x + y * y);
  const inside = mag <= deadzonePercent / 100;
  const cx = 50 + Math.max(-1, Math.min(1, x)) * 42;
  const cy = 50 + Math.max(-1, Math.min(1, y)) * 42;
  const dzRadius = Math.max(0, Math.min(45, deadzonePercent)) * 0.42;

  return (
    <div className="stick-radar-card">
      <svg className="stick-radar" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="rgba(13, 16, 23, 0.9)" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
        <line x1="8" y1="50" x2="92" y2="50" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        <line x1="50" y1="8" x2="50" y2="92" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        {dzRadius > 0 && (
          <circle
            cx="50"
            cy="50"
            r={dzRadius}
            fill="rgba(245, 158, 11, 0.14)"
            stroke="rgba(245, 158, 11, 0.65)"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />
        )}
        <circle
          cx={cx}
          cy={cy}
          r="5"
          fill={inside ? '#7ee7a8' : '#6f86ff'}
          stroke="#ffffff"
          strokeWidth="1.5"
        />
      </svg>
      <div className="stick-radar-meta">
        <strong>{label}</strong>
        <span>
          {Math.round(mag * 100)}% {inside ? '· zona morta' : ''}
        </span>
      </div>
    </div>
  );
}

export const ControllerModal: React.FC<ControllerModalProps> = ({
  isOpen,
  value,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<ControllerSettings>(value);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sticks, setSticks] = useState<StickPair>({
    lx: 0,
    ly: 0,
    rx: 0,
    ry: 0,
    connected: false,
  });

  useEffect(() => {
    if (!isOpen) return;
    setDraft({ ...DEFAULT_CONTROLLER_SETTINGS, ...value });
    setAdvancedOpen(false);
    setError('');
    setSaving(false);
  }, [isOpen, value]);

  // Poll live stick axes only while modal is open and advanced panel is expanded
  useEffect(() => {
    if (!isOpen || !advancedOpen) return;
    let rafId = 0;

    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p) => p && p.connected);
      if (pad) {
        setSticks({
          lx: pad.axes[0] ?? 0,
          ly: pad.axes[1] ?? 0,
          rx: pad.axes[2] ?? 0,
          ry: pad.axes[3] ?? 0,
          connected: true,
        });
      } else {
        setSticks((prev) =>
          prev.connected ? { lx: 0, ly: 0, rx: 0, ry: 0, connected: false } : prev
        );
      }
      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, advancedOpen]);

  if (!isOpen) return null;

  const previewColor =
    draft.lightbarMode === 'off'
      ? '#161b26'
      : draft.lightbarMode === 'battery'
      ? '#22c55e'
      : draft.lightbarColor;

  const previewGlow =
    draft.lightbarMode === 'off'
      ? 'none'
      : `0 0 22px ${previewColor}aa, 0 0 6px ${previewColor}`;

  const handleSave = async () => {
    setError('');
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal controller-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Configurar controle</h2>
            <small className="scan-subtitle">
              Cor do LED (DualShock 4) e ajustes avançados de calibragem
            </small>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="modal-body controller-modal-body">
          <section className="controller-section">
            <div className="controller-section-head">
              <h3>Cor do LED (Lightbar)</h3>
              <span className="controller-hex">{draft.lightbarMode === 'off' ? 'Desligado' : draft.lightbarMode === 'battery' ? 'Bateria' : draft.lightbarColor.toUpperCase()}</span>
            </div>

            <div className="lightbar-preview-wrap" aria-hidden="true">
              <div
                className="lightbar-preview"
                style={{
                  background: previewColor,
                  boxShadow: previewGlow,
                }}
              />
            </div>

            <div className="mode-pills" role="group" aria-label="Modo do LED">
              {(
                [
                  { id: 'static', label: 'Cor fixa' },
                  { id: 'battery', label: 'Nível de bateria' },
                  { id: 'off', label: 'Desligado' },
                ] as Array<{ id: LightbarMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`mode-pill ${draft.lightbarMode === opt.id ? 'active' : ''}`}
                  onClick={() => setDraft((prev) => ({ ...prev, lightbarMode: opt.id }))}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {draft.lightbarMode === 'static' && (
              <div className="color-picker-row">
                <div className="color-swatches">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      className={`color-swatch ${
                        draft.lightbarColor.toLowerCase() === preset.value.toLowerCase()
                          ? 'active'
                          : ''
                      }`}
                      style={{ backgroundColor: preset.value }}
                      title={preset.label}
                      aria-label={preset.label}
                      onClick={() => setDraft((prev) => ({ ...prev, lightbarColor: preset.value }))}
                    />
                  ))}
                </div>
                <label className="color-custom-label" title="Escolher cor personalizada">
                  <input
                    type="color"
                    value={draft.lightbarColor}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, lightbarColor: e.target.value.toLowerCase() }))
                    }
                  />
                  <span>Outra cor</span>
                </label>
              </div>
            )}

            {draft.lightbarMode === 'battery' && (
              <p className="controller-hint">
                Verde (&gt; 55%), âmbar (21–55%), vermelho (≤ 20%) e azul enquanto carrega.
              </p>
            )}
          </section>

          <section className="controller-advanced-wrap">
            <button
              type="button"
              className="advanced-toggle"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((v) => !v)}
            >
              <span>Configurações avançadas (zona de drift e eixos)</span>
              <span>{advancedOpen ? '▲' : '▼'}</span>
            </button>

            {advancedOpen && (
              <div className="controller-advanced-body">
                <div className="slider-field">
                  <div className="slider-head">
                    <span>Zona de drift — Analógico esquerdo</span>
                    <strong>{draft.leftStickDeadzone}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    step={1}
                    value={draft.leftStickDeadzone}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        leftStickDeadzone: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-head">
                    <span>Zona de drift — Analógico direito</span>
                    <strong>{draft.rightStickDeadzone}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    step={1}
                    value={draft.rightStickDeadzone}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        rightStickDeadzone: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-head">
                    <span>Zona morta — Gatilhos (L2 / R2)</span>
                    <strong>{draft.triggerDeadzone}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    value={draft.triggerDeadzone}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        triggerDeadzone: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="stick-radar-grid">
                  <StickRadar
                    label="Analógico esquerdo"
                    x={sticks.lx}
                    y={sticks.ly}
                    deadzonePercent={draft.leftStickDeadzone}
                  />
                  <StickRadar
                    label="Analógico direito"
                    x={sticks.rx}
                    y={sticks.ry}
                    deadzonePercent={draft.rightStickDeadzone}
                  />
                </div>
                {!sticks.connected && (
                  <p className="controller-hint">
                    Conecte um controle (ou aperte um botão) para ver o movimento ao vivo no radar.
                  </p>
                )}

                <div className="controller-checks">
                  <label className="scan-check-label">
                    <input
                      type="checkbox"
                      checked={draft.invertLeftY}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, invertLeftY: e.target.checked }))
                      }
                    />
                    <span>Inverter eixo Y (esquerdo)</span>
                  </label>
                  <label className="scan-check-label">
                    <input
                      type="checkbox"
                      checked={draft.invertRightY}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, invertRightY: e.target.checked }))
                      }
                    />
                    <span>Inverter eixo Y (direito)</span>
                  </label>
                  <label className="scan-check-label">
                    <input
                      type="checkbox"
                      checked={draft.swapFaceButtons}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, swapFaceButtons: e.target.checked }))
                      }
                    />
                    <span>Inverter botões frontais (A↔B / X↔Y)</span>
                  </label>
                </div>

                <div className="advanced-reset-row">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDraft({ ...DEFAULT_CONTROLLER_SETTINGS })}
                  >
                    Restaurar padrão
                  </button>
                  <small className="controller-hint">
                    Zona de drift, inversão e troca de botões valem na emulação DS4 → Xbox 360.
                  </small>
                </div>
              </div>
            )}
          </section>

          {error && <div className="form-error">{error}</div>}
        </div>

        <div className="modal-footer scan-footer">
          <span className="controller-hint">
            A cor do LED é aplicada automaticamente ao salvar (via sidecar).
          </span>
          <div className="scan-footer-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
