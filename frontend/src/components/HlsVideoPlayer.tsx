import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Hls from 'hls.js';

export interface HlsVideoPlayerHandle {
  togglePlay: () => void;
  adjustVolume: (delta: number) => void;
  toggleMute: () => void;
  toggleFullscreen: () => void;
  isFullscreen: () => boolean;
}

interface HlsVideoPlayerProps {
  hlsUrl?: string;
  mp4Url?: string;
  webmUrl?: string;
  poster?: string;
  title?: string;
  autoPlay?: boolean;
  focusedControlIdx?: number | null;
  onFocusControl?: (idx: number) => void;
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const HlsVideoPlayer = forwardRef<HlsVideoPlayerHandle, HlsVideoPlayerProps>(
  (
    {
      hlsUrl,
      mp4Url,
      webmUrl,
      poster,
      title,
      autoPlay = true,
      focusedControlIdx = null,
      onFocusControl,
    },
    ref
  ) => {
    const shellRef = useRef<HTMLDivElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const [volume, setVolume] = useState(0.8);
    const [muted, setMuted] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
      const video = videoRef.current;
      if (!video) return;
      video.volume = volume;
      video.muted = muted;
    }, [volume, muted]);

    useEffect(() => {
      const video = videoRef.current;
      if (!video) return;

      let hls: Hls | null = null;
      const directSrc = mp4Url || webmUrl || '';

      if (hlsUrl && Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
        });
        hls.loadSource(hlsUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (autoPlay) {
            video.play().catch(() => {});
          }
        });
      } else if (hlsUrl && video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = hlsUrl;
        if (autoPlay) {
          video.play().catch(() => {});
        }
      } else if (directSrc) {
        video.src = directSrc;
        if (autoPlay) {
          video.play().catch(() => {});
        }
      } else if (hlsUrl) {
        video.src = hlsUrl;
      }

      const onPlay = () => setPlaying(true);
      const onPause = () => setPlaying(false);
      const onTime = () => setCurrentTime(video.currentTime || 0);
      const onMeta = () => setDuration(video.duration || 0);

      video.addEventListener('play', onPlay);
      video.addEventListener('pause', onPause);
      video.addEventListener('timeupdate', onTime);
      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('durationchange', onMeta);

      return () => {
        video.removeEventListener('play', onPlay);
        video.removeEventListener('pause', onPause);
        video.removeEventListener('timeupdate', onTime);
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('durationchange', onMeta);
        if (hls) hls.destroy();
      };
    }, [hlsUrl, mp4Url, webmUrl, autoPlay]);

    useEffect(() => {
      const onFsChange = () => {
        if (!document.fullscreenElement) {
          setExpanded(false);
        }
      };
      document.addEventListener('fullscreenchange', onFsChange);
      return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, []);

    const togglePlay = () => {
      const v = videoRef.current;
      if (!v) return;
      if (v.paused) v.play().catch(() => {});
      else v.pause();
    };

    const adjustVolume = (delta: number) => {
      setMuted(false);
      setVolume((prev) => Math.max(0, Math.min(1, Math.round((prev + delta) * 100) / 100)));
    };

    const toggleMute = () => {
      setMuted((m) => !m);
    };

    const toggleFullscreen = () => {
      const el = shellRef.current;
      if (!el) return;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => setExpanded(false));
        setExpanded(false);
      } else if (expanded) {
        setExpanded(false);
      } else if (el.requestFullscreen) {
        setExpanded(true);
        el.requestFullscreen().catch(() => {
          // CSS expanded fallback stays active
        });
      } else {
        setExpanded(true);
      }
    };

    useImperativeHandle(ref, () => ({
      togglePlay,
      adjustVolume,
      toggleMute,
      toggleFullscreen,
      isFullscreen: () => Boolean(document.fullscreenElement || expanded),
    }));

    const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
    const displayVol = muted ? 0 : Math.round(volume * 100);

    return (
      <div
        ref={shellRef}
        className={`sdv-player-shell ${expanded ? 'is-expanded' : ''} ${
          focusedControlIdx !== null ? 'is-ctrl-focused' : ''
        }`}
      >
        <video
          ref={videoRef}
          className="sdv-video-el"
          playsInline
          poster={poster}
          aria-label={title || 'Trailer do jogo'}
          onClick={togglePlay}
        />

        <div className="sdv-player-osd">
          <div
            className="sdv-player-scrub"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={duration || 100}
            aria-valuenow={currentTime}
            onClick={(e) => {
              const v = videoRef.current;
              if (!v || !duration) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              v.currentTime = ratio * duration;
            }}
          >
            <div className="sdv-player-scrub-fill" style={{ width: `${pct}%` }} />
          </div>

          <div className="sdv-player-controls">
            <div className="sdv-player-left">
              <button
                type="button"
                className={`sdv-player-btn ${focusedControlIdx === 0 ? 'focused' : ''}`}
                title={playing ? 'Pausar (X / Enter)' : 'Reproduzir (X / Enter)'}
                onMouseEnter={() => onFocusControl?.(0)}
                onClick={togglePlay}
              >
                {playing ? (
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="4" width="4" height="16" rx="1" />
                    <rect x="14" y="4" width="4" height="16" rx="1" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M6 4.5v15l13-7.5L6 4.5z" />
                  </svg>
                )}
                <span>{playing ? 'Pausar' : 'Reproduzir'}</span>
              </button>

              <span className="sdv-player-time">
                {fmtTime(currentTime)} / {fmtTime(duration)}
              </span>
            </div>

            <div className="sdv-player-right">
              <button
                type="button"
                className={`sdv-player-btn icon-only ${focusedControlIdx === 1 ? 'focused' : ''}`}
                title="Diminuir volume"
                aria-label="Diminuir volume"
                onMouseEnter={() => onFocusControl?.(1)}
                onClick={() => adjustVolume(-0.15)}
              >
                −
              </button>

              <div className="sdv-player-volbar" title={`Volume ${displayVol}%`}>
                <div style={{ width: `${displayVol}%` }} />
              </div>

              <button
                type="button"
                className={`sdv-player-btn icon-only ${focusedControlIdx === 2 ? 'focused' : ''}`}
                title="Aumentar volume"
                aria-label="Aumentar volume"
                onMouseEnter={() => onFocusControl?.(2)}
                onClick={() => adjustVolume(0.15)}
              >
                +
              </button>

              <button
                type="button"
                className={`sdv-player-btn icon-only ${focusedControlIdx === 3 ? 'focused' : ''}`}
                title={muted ? 'Ativar som' : 'Mudo'}
                aria-label={muted ? 'Ativar som' : 'Mudo'}
                onMouseEnter={() => onFocusControl?.(3)}
                onClick={toggleMute}
              >
                {muted || volume === 0 ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M11 5 6 9H2v6h4l5 4V5z" />
                    <path d="m22 9-6 6M16 9l6 6" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M11 5 6 9H2v6h4l5 4V5z" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                className={`sdv-player-btn ${focusedControlIdx === 4 ? 'focused' : ''}`}
                title={expanded ? 'Sair da tela cheia' : 'Tela cheia'}
                onMouseEnter={() => onFocusControl?.(4)}
                onClick={toggleFullscreen}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {expanded ? (
                    <>
                      <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                      <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                      <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                      <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                    </>
                  ) : (
                    <>
                      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                      <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                      <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                      <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                    </>
                  )}
                </svg>
                <span>{expanded ? 'Reduzir' : 'Tela cheia'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
HlsVideoPlayer.displayName = 'HlsVideoPlayer';
