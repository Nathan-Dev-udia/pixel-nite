import { useEffect, useRef, useState } from 'react';

export type GamepadDirection = 'up' | 'down' | 'left' | 'right';

export interface GamepadCallbacks {
  onNavigate?: (dir: GamepadDirection) => void;
  onConfirm?: () => void;
  onBack?: () => void;
  onEdit?: () => void;
  onMetadata?: () => void;
  onHome?: () => void;
  onPrevTab?: () => void;
  onNextTab?: () => void;
  onOptions?: () => void;
}

export interface ConnectedController {
  index: number;
  id: string;
  mapping: string;
}

const AXIS_THRESHOLD = 0.55;
const REPEAT_DELAY_MS = 220;

export function useGamepad(callbacks: GamepadCallbacks, enabled = true): ConnectedController[] {
  const [controllers, setControllers] = useState<ConnectedController[]>([]);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const syncControllers = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const active: ConnectedController[] = [];
      for (const pad of pads) {
        if (pad && pad.connected) {
          active.push({
            index: pad.index,
            id: pad.id,
            mapping: pad.mapping || 'unknown',
          });
        }
      }
      setControllers(active);
    };

    window.addEventListener('gamepadconnected', syncControllers);
    window.addEventListener('gamepaddisconnected', syncControllers);
    syncControllers();

    let rafId = 0;
    let lastNavAt = 0;
    const prevButtons: Record<number, boolean[]> = {};

    const poll = (now: number) => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p) => p && p.connected);

      if (pad) {
        const prev = prevButtons[pad.index] || [];
        const curr = pad.buttons.map((b) => b.pressed);

        const justPressed = (idx: number) => Boolean(curr[idx] && !prev[idx]);

        let dir: GamepadDirection | null = null;
        if (curr[12] || (pad.axes[1] ?? 0) < -AXIS_THRESHOLD) dir = 'up';
        else if (curr[13] || (pad.axes[1] ?? 0) > AXIS_THRESHOLD) dir = 'down';
        else if (curr[14] || (pad.axes[0] ?? 0) < -AXIS_THRESHOLD) dir = 'left';
        else if (curr[15] || (pad.axes[0] ?? 0) > AXIS_THRESHOLD) dir = 'right';

        if (dir && now - lastNavAt > REPEAT_DELAY_MS) {
          lastNavAt = now;
          cbRef.current.onNavigate?.(dir);
        } else if (!dir) {
          lastNavAt = 0;
        }

        if (justPressed(0)) cbRef.current.onConfirm?.();
        if (justPressed(1)) cbRef.current.onBack?.();
        if (justPressed(2)) cbRef.current.onEdit?.();
        if (justPressed(3)) cbRef.current.onMetadata?.();
        if (justPressed(4)) cbRef.current.onPrevTab?.();
        if (justPressed(5)) cbRef.current.onNextTab?.();
        if (justPressed(9)) cbRef.current.onOptions?.();
        if (justPressed(16)) cbRef.current.onHome?.();

        prevButtons[pad.index] = curr;
      }

      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', syncControllers);
      window.removeEventListener('gamepaddisconnected', syncControllers);
    };
  }, [enabled]);

  return controllers;
}
