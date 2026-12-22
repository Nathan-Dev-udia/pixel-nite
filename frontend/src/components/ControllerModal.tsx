import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const LIGHTBAR_MODES: Array<{ id: LightbarMode; label: string }> = [
  { id: 'static', label: 'Cor fixa' },
  { id: 'battery', label: 'Nível de bateria' },
  { id: 'off', label: 'Desligado' },
];

const WHEEL_SIZE = 156;
const WHEEL_RADIUS = WHEEL_SIZE / 2;
const WHEEL_STEP_PX = 14;

function moveWheelColor(hex: string, dx: number, dy: number): string {
  const hsv = hexToHsv(hex);
  const rad = (hsv.h * Math.PI) / 180;
  let x = Math.cos(rad) * hsv.s * WHEEL_RADIUS + dx;
  let y = Math.sin(rad) * hsv.s * WHEEL_RADIUS + dy;
  const dist = Math.sqrt(x * x + y * y);
  if (dist > WHEEL_RADIUS) {
    x = (x / dist) * WHEEL_RADIUS;
    y = (y / dist) * WHEEL_RADIUS;
  }
  const newHue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const newSat = Math.min(1, Math.sqrt(x * x + y * y) / WHEEL_RADIUS);
  return hsvToHex(newHue, newSat, 1);
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { h: 217, s: 0.76, v: 0.96 };
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return { h: 217, s: 0.76, v: 0.96 };
  }

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToHex(h: number, s: number, v = 1): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const val = Math.max(0, Math.min(1, v));

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  const toHex = (n: number) =>
    Math.round(Math.max(0, Math.min(255, (n + m) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

function ColorWheel({
  color,
  focused,
  editing,
  onChange,
}: {
  color: string;
  focused: boolean;
  editing: boolean;
  onChange: (hex: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE);
    const data = img.data;

    for (let y = 0; y < WHEEL_SIZE; y++) {
      for (let x = 0; x < WHEEL_SIZE; x++) {
        const dx = x - WHEEL_RADIUS;
        const dy = y - WHEEL_RADIUS;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * WHEEL_SIZE + x) * 4;

        if (dist > WHEEL_RADIUS) {
          data[idx + 3] = 0;
          continue;
        }

        const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const sat = Math.min(1, dist / WHEEL_RADIUS);
        const c = sat;
        const xVal = c * (1 - Math.abs(((hue / 60) % 2) - 1));
        const m = 1 - c;

        let r1 = 0;
        let g1 = 0;
        let b1 = 0;
        if (hue < 60) [r1, g1, b1] = [c, xVal, 0];
        else if (hue < 120) [r1, g1, b1] = [xVal, c, 0];
        else if (hue < 180) [r1, g1, b1] = [0, c, xVal];
        else if (hue < 240) [r1, g1, b1] = [0, xVal, c];
        else if (hue < 300) [r1, g1, b1] = [xVal, 0, c];
        else [r1, g1, b1] = [c, 0, xVal];

        data[idx] = Math.round((r1 + m) * 255);
        data[idx + 1] = Math.round((g1 + m) * 255);
        data[idx + 2] = Math.round((b1 + m) * 255);
        data[idx + 3] = dist > WHEEL_RADIUS - 1 ? Math.round((WHEEL_RADIUS - dist) * 255) : 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, []);

  const pickFromClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dx = clientX - rect.left - rect.width / 2;
      const dy = clientY - rect.top - rect.height / 2;
      const radius = rect.width / 2;
      const dist = Math.min(radius, Math.sqrt(dx * dx + dy * dy));
      const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      const sat = Math.min(1, dist / radius);
      onChange(hsvToHex(hue, sat, 1));
    },
    [onChange]
  );

  const hsv = hexToHsv(color);
  const rad = (hsv.h * Math.PI) / 180;
  const thumbX = WHEEL_RADIUS + Math.cos(rad) * hsv.s * (WHEEL_RADIUS - 3);
  const thumbY = WHEEL_RADIUS + Math.sin(rad) * hsv.s * (WHEEL_RADIUS - 3);

  return (
    <div
      className={`color-wheel-wrap ${editing ? 'wheel-editing' : focused ? 'controller-focus-ring' : ''}`}
    >
      <canvas
        ref={canvasRef}
        className="color-wheel-canvas"
        width={WHEEL_SIZE}
        height={WHEEL_SIZE}
        onPointerDown={(e) => {
          draggingRef.current = true;
          (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
          pickFromClientPoint(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          pickFromClientPoint(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      />
      <div
        className="color-wheel-thumb"
        style={{
          left: `${thumbX}px`,
          top: `${thumbY}px`,
          backgroundColor: color,
        }}
        aria-hidden="true"
      />
    </div>
  );
}

interface ControllerModalProps {
  isOpen: boolean;
  value: ControllerSettings;
  onClose: () => void;
  onSave: (next: ControllerSettings) => Promise<void>;
  onPreview?: (next: ControllerSettings) => void;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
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
  onPreview,
  navHandlerRef,
}) => {
  const [draft, setDraft] = useState<ControllerSettings>(value);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [focusRow, setFocusRow] = useState(1);
  const [wheelEditing, setWheelEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sticks, setSticks] = useState<StickPair>({
    lx: 0,
    ly: 0,
    rx: 0,
    ry: 0,
    connected: false,
  });

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const focusRowRef = useRef(focusRow);
  focusRowRef.current = focusRow;
  const wheelEditingRef = useRef(wheelEditing);
  wheelEditingRef.current = wheelEditing;
  const savingRef = useRef(false);
  const previewTimerRef = useRef<number | null>(null);
  const initialValueRef = useRef(value);
  const didInitializeRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      didInitializeRef.current = false;
      return;
    }
    if (!didInitializeRef.current) {
      const initial = { ...DEFAULT_CONTROLLER_SETTINGS, ...value };
      initialValueRef.current = initial;
      setDraft(initial);
      setAdvancedOpen(false);
      setFocusRow(initial.lightbarMode === 'static' ? 1 : 0);
      setWheelEditing(false);
      setError('');
      setSaving(false);
      didInitializeRef.current = true;
    }
  }, [isOpen, value]);

  // Live preview DS4 lightbar color/mode (throttled ~40ms)
  useEffect(() => {
    if (!isOpen || !onPreview || !didInitializeRef.current) return;
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
    }
    previewTimerRef.current = window.setTimeout(() => {
      previewTimerRef.current = null;
      onPreview(draft);
    }, 40);
    return () => {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
    };
  }, [isOpen, draft, onPreview]);

  const visibleRows = useMemo(
    () => (draft.lightbarMode === 'static' ? [0, 1, 2, 3, 4] : [0, 3, 4]),
    [draft.lightbarMode]
  );

  useEffect(() => {
    if (!visibleRows.includes(focusRow)) {
      setFocusRow(visibleRows[0]);
      setWheelEditing(false);
    }
  }, [visibleRows, focusRow]);

  useEffect(() => {
    if (draft.lightbarMode !== 'static' && wheelEditing) {
      setWheelEditing(false);
    }
  }, [draft.lightbarMode, wheelEditing]);

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setError('');
    setSaving(true);
    try {
      await onSave(draftRef.current);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [onSave, onClose]);

  const handleCancel = useCallback(() => {
    if (onPreview) {
      onPreview(initialValueRef.current);
    }
    onClose();
  }, [onPreview, onClose]);

  // Register controller navigation handler while modal is open
  useEffect(() => {
    if (!isOpen || !navHandlerRef) return;

    navHandlerRef.current = (action: string) => {
      const current = draftRef.current;
      const rows = current.lightbarMode === 'static' ? [0, 1, 2, 3, 4] : [0, 3, 4];
      const currentRow = rows.includes(focusRowRef.current) ? focusRowRef.current : rows[0];
      const rowIdx = rows.indexOf(currentRow);

      // Inside 2D Color Wheel editing mode
      if (wheelEditingRef.current) {
        if (action === 'up') {
          setDraft((prev) => ({
            ...prev,
            lightbarColor: moveWheelColor(prev.lightbarColor, 0, -WHEEL_STEP_PX),
          }));
          return;
        }
        if (action === 'down') {
          setDraft((prev) => ({
            ...prev,
            lightbarColor: moveWheelColor(prev.lightbarColor, 0, WHEEL_STEP_PX),
          }));
          return;
        }
        if (action === 'left') {
          setDraft((prev) => ({
            ...prev,
            lightbarColor: moveWheelColor(prev.lightbarColor, -WHEEL_STEP_PX, 0),
          }));
          return;
        }
        if (action === 'right') {
          setDraft((prev) => ({
            ...prev,
            lightbarColor: moveWheelColor(prev.lightbarColor, WHEEL_STEP_PX, 0),
          }));
          return;
        }
        if (action === 'confirm' || action === 'back') {
          setWheelEditing(false);
          setFocusRow(2);
          return;
        }
        return;
      }

      if (action === 'back') {
        handleCancel();
        return;
      }
      if (action === 'up') {
        setFocusRow(rows[(rowIdx - 1 + rows.length) % rows.length]);
        return;
      }
      if (action === 'down') {
        setFocusRow(rows[(rowIdx + 1) % rows.length]);
        return;
      }

      if (currentRow === 0 && (action === 'left' || action === 'right')) {
        const modeIdx = Math.max(0, LIGHTBAR_MODES.findIndex((m) => m.id === current.lightbarMode));
        const delta = action === 'right' ? 1 : -1;
        const nextMode = LIGHTBAR_MODES[(modeIdx + delta + LIGHTBAR_MODES.length) % LIGHTBAR_MODES.length].id;
        setDraft((prev) => ({ ...prev, lightbarMode: nextMode }));
        return;
      }

      if (currentRow === 1 && (action === 'left' || action === 'right')) {
        const presetIdx = COLOR_PRESETS.findIndex(
          (p) => p.value.toLowerCase() === current.lightbarColor.toLowerCase()
        );
        const delta = action === 'right' ? 1 : -1;
        const nextIdx =
          presetIdx < 0
            ? delta > 0
              ? 0
              : COLOR_PRESETS.length - 1
            : (presetIdx + delta + COLOR_PRESETS.length) % COLOR_PRESETS.length;
        setDraft((prev) => ({ ...prev, lightbarColor: COLOR_PRESETS[nextIdx].value }));
        return;
      }

      if (action === 'confirm') {
        if (currentRow === 2) {
          setWheelEditing(true);
          return;
        }
        if (currentRow === 3) {
          setAdvancedOpen((v) => !v);
          return;
        }
        if (currentRow === 4) {
          handleSave();
          return;
        }
        // On mode/swatch rows, confirm moves to Save cleanly
        setFocusRow(4);
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [isOpen, navHandlerRef, handleSave, handleCancel]);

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

  return (
    <div className="modal-backdrop" onClick={handleSave}>
      <div className="modal controller-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Configurar controle</h2>
            <small className="scan-subtitle">
              Cor do LED (DualShock 4) em tempo real e ajustes avançados de calibragem
            </small>
          </div>
          <button type="button" className="icon-btn" onClick={handleCancel} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="modal-body controller-modal-body">
          <section className="controller-section">
            <div className="controller-section-head">
              <h3>Cor do LED (Lightbar)</h3>
              <span className="controller-hex">
                {draft.lightbarMode === 'off'
                  ? 'Desligado'
                  : draft.lightbarMode === 'battery'
                  ? 'Bateria'
                  : draft.lightbarColor.toUpperCase()}
              </span>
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

            <div
              className={`mode-pills ${focusRow === 0 ? 'controller-focus-ring' : ''}`}
              role="group"
              aria-label="Modo do LED"
            >
              {LIGHTBAR_MODES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`mode-pill ${draft.lightbarMode === opt.id ? 'active' : ''}`}
                  onClick={() => {
                    setFocusRow(0);
                    setDraft((prev) => ({ ...prev, lightbarMode: opt.id }));
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {draft.lightbarMode === 'static' && (
              <>
                <div
                  className={`color-picker-row ${focusRow === 1 ? 'controller-focus-ring' : ''}`}
                >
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
                        onClick={() => {
                          setFocusRow(1);
                          setDraft((prev) => ({ ...prev, lightbarColor: preset.value }));
                        }}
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
                    <span>Hex</span>
                  </label>
                </div>

                <div className="color-wheel-section">
                  <ColorWheel
                    color={draft.lightbarColor}
                    focused={focusRow === 2}
                    editing={wheelEditing}
                    onChange={(hex) => {
                      setFocusRow(2);
                      setDraft((prev) => ({ ...prev, lightbarColor: hex }));
                    }}
                  />
                  <div className="color-wheel-help">
                    <strong>{wheelEditing ? 'Editando roda de cores' : 'Roda de cores'}</strong>
                    {wheelEditing ? (
                      <>
                        <span>Use ↑ ↓ ← → para escolher o tom no controle</span>
                        <small>Aperte ✕ / A ou ○ / B para voltar ao menu</small>
                      </>
                    ) : (
                      <>
                        <span>Aperte ✕ / A para entrar e escolher o tom</span>
                        <small>Ou arraste diretamente com o mouse</small>
                      </>
                    )}
                  </div>
                </div>
              </>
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
              className={`advanced-toggle ${focusRow === 3 ? 'controller-focus-ring' : ''}`}
              aria-expanded={advancedOpen}
              onClick={() => {
                setFocusRow(3);
                setAdvancedOpen((v) => !v);
              }}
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
            Prévia ao vivo no controle · ✕ seleciona · ○ volta.
          </span>
          <div className="scan-footer-actions">
            <button type="button" className="btn btn-secondary" onClick={handleCancel}>
              Cancelar
            </button>
            <button
              type="button"
              className={`btn btn-primary ${focusRow === 4 ? 'controller-focus-ring' : ''}`}
              disabled={saving}
              onClick={handleSave}
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
