import React, { useEffect, useState } from 'react';
import { Game, LaunchOption } from '../types';

interface LaunchOptionModalProps {
  game: Game | null;
  onSelect: (game: Game, optionId: string) => void;
  onClose: () => void;
}

export const LaunchOptionModal: React.FC<LaunchOptionModalProps> = ({
  game,
  onSelect,
  onClose,
}) => {
  const [idx, setIdx] = useState(0);

  const options: Array<{ id: string; name: string; detail: string }> = game
    ? [
        {
          id: '',
          name: 'Padrão',
          detail: game.args ? `Argumentos: ${game.args}` : 'Execução padrão configurada',
        },
        ...(game.launchOptions || []).map((o: LaunchOption) => ({
          id: o.id,
          name: o.name,
          detail: [o.executablePath, o.args].filter(Boolean).join(' ') || 'Mesmo executável padrão',
        })),
      ]
    : [];

  useEffect(() => {
    setIdx(0);
  }, [game?.id]);

  useEffect(() => {
    if (!game) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setIdx((i) => Math.min(options.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const picked = options[idx];
        if (picked) onSelect(game, picked.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, idx, options.length]);

  if (!game) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={`Como deseja abrir ${game.title}?`}>
      <div className="modal dm-launch-picker" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Como deseja abrir?</h2>
            <p className="dm-sub">{game.title}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">✕</button>
        </div>
        <div className="dm-launch-list">
          {options.map((opt, i) => (
            <button
              key={opt.id || 'default'}
              type="button"
              className={`dm-launch-opt ${i === idx ? 'focused' : ''}`}
              onMouseEnter={() => setIdx(i)}
              onClick={() => onSelect(game, opt.id)}
            >
              <strong>{opt.name}</strong>
              <small>{opt.detail}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
