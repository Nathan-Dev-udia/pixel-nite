import React, { useEffect, useMemo, useState } from 'react';
import { Game } from '../types';
import { getSquareCover, getSquareCoverFallbacks } from '../utils/gameArtwork';

interface SquareTileImageProps {
  game: Game;
  alt?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

/**
 * Renders square (1:1) console tile artwork using Steam's near-square/portrait capsule first,
 * and falls back to a blurred ambient backdrop + object-fit: contain when only a wide image exists.
 */
export const SquareTileImage: React.FC<SquareTileImageProps> = ({
  game,
  alt,
  className = '',
  loading,
}) => {
  const primary = useMemo(
    () => getSquareCover(game),
    [game.coverDataUrl, game.squareCoverUrl, game.portraitCoverUrl, game.steamAppId, game.coverUrl, game.heroDataUrl, game.heroUrl]
  );

  const candidates = useMemo(() => {
    const list: string[] = [];
    if (primary) list.push(primary);
    for (const fb of getSquareCoverFallbacks(game, primary)) {
      if (fb && !list.includes(fb)) list.push(fb);
    }
    return list;
  }, [game, primary]);

  const [idx, setIdx] = useState(0);
  const [isWide, setIsWide] = useState(false);

  useEffect(() => {
    setIdx(0);
    setIsWide(false);
  }, [game.id, primary]);

  const src = candidates[idx];
  if (!src) {
    return (
      <div className="cover-placeholder">
        <span>{game.title.slice(0, 2).toUpperCase()}</span>
      </div>
    );
  }

  return (
    <span className={`tile-art-frame ${isWide ? 'is-wide' : ''} ${className}`.trim()}>
      {isWide && (
        <img
          className="tile-art-blur"
          src={src}
          alt=""
          aria-hidden="true"
          loading={loading}
        />
      )}
      <img
        className={`tile-art-main ${isWide ? 'is-wide' : ''}`}
        src={src}
        alt={alt || game.title}
        loading={loading}
        onLoad={(e) => {
          const w = e.currentTarget.naturalWidth;
          const h = e.currentTarget.naturalHeight;
          setIsWide(h > 0 && w / h > 1.45);
        }}
        onError={() => {
          setIsWide(false);
          setIdx((prev) => prev + 1);
        }}
      />
    </span>
  );
};
