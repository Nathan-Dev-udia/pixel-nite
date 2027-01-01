import React, { useCallback, useEffect, useRef, useState } from 'react';
import { IntroVideoFit, UITheme } from '../types';

interface IntroPlayerProps {
  isOpen: boolean;
  theme: UITheme;
  fit: IntroVideoFit;
  volume?: number;
  nonce: number;
  onFinish: () => void;
  onError?: (msg: string) => void;
}

export const IntroPlayer: React.FC<IntroPlayerProps> = ({
  isOpen,
  theme,
  fit,
  volume = 100,
  nonce,
  onFinish,
  onError,
}) => {
  const normalizedVol = Math.min(1, Math.max(0, (volume ?? 100) / 100));
  const [closing, setClosing] = useState(false);
  const [hintVisible, setHintVisible] = useState(true);
  const fgRef = useRef<HTMLVideoElement | null>(null);
  const bgRef = useRef<HTMLVideoElement | null>(null);
  const finishedRef = useRef(false);

  const triggerClose = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setClosing(true);
    try {
      fgRef.current?.pause();
      bgRef.current?.pause();
    } catch {
      // Ignore pause errors
    }
    window.setTimeout(() => {
      setClosing(false);
      onFinish();
    }, 280);
  }, [onFinish]);

  useEffect(() => {
    if (!isOpen) {
      setHintVisible(true);
      return;
    }
    setHintVisible(true);
    const timer = window.setTimeout(() => {
      setHintVisible(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [isOpen, nonce]);

  useEffect(() => {
    if (!isOpen) {
      finishedRef.current = false;
      setClosing(false);
      return;
    }
    finishedRef.current = false;
    setClosing(false);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        triggerClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const fg = fgRef.current;
    if (fg) {
      fg.volume = normalizedVol;
      fg.muted = normalizedVol === 0;
      fg.play().catch(() => {
        // Fallback when WebView2 blocks unmuted autoplay before a user gesture
        if (fgRef.current) {
          fgRef.current.muted = true;
          fgRef.current.play().catch(() => {});
        }
      });
    }

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, nonce, normalizedVol, triggerClose]);

  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    fg.volume = normalizedVol;
    if (normalizedVol === 0) fg.muted = true;
  }, [normalizedVol]);

  const syncBackground = useCallback(() => {
    const fg = fgRef.current;
    const bg = bgRef.current;
    if (!fg || !bg) return;
    try {
      if (Math.abs(bg.currentTime - fg.currentTime) > 0.25) {
        bg.currentTime = fg.currentTime;
      }
      bg.play().catch(() => {
        // Ignore autoplay rejection on muted background clone
      });
    } catch {
      // Ignore seek errors
    }
  }, []);

  if (!isOpen) return null;

  const src = `/local-media/intro-video?theme=${encodeURIComponent(theme)}&v=${nonce}`;

  return (
    <div
      className={`intro-overlay ${closing ? 'closing' : ''}`}
      onClick={triggerClose}
      role="dialog"
      aria-label="Vídeo de abertura"
    >
      {fit === 'ambient' && (
        <video
          key={`bg-${nonce}`}
          ref={bgRef}
          className="intro-bg-video"
          src={src}
          muted
          playsInline
          autoPlay
          loop
          aria-hidden="true"
        />
      )}

      <video
        key={`fg-${nonce}`}
        ref={fgRef}
        className={`intro-fg-video fit-${fit}`}
        src={src}
        autoPlay
        playsInline
        onPlay={syncBackground}
        onTimeUpdate={() => {
          if (fit === 'ambient' && bgRef.current && fgRef.current) {
            if (Math.abs(bgRef.current.currentTime - fgRef.current.currentTime) > 0.4) {
              bgRef.current.currentTime = fgRef.current.currentTime;
            }
          }
        }}
        onEnded={triggerClose}
        onError={() => {
          onError?.('Não foi possível reproduzir o vídeo de abertura. Verifique o formato (MP4/WebM).');
          triggerClose();
        }}
      />

      <div className={`intro-skip-hint ${hintVisible ? '' : 'is-faded'}`}>
        Pressione X / A / Esc para pular
      </div>
    </div>
  );
};
