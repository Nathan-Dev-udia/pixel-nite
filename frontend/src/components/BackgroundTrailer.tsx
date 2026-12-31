import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { GetStoreGameMedia } from '../../wailsjs/go/main/App';
import { Game, GameMediaInfo, MediaTrailer } from '../types';

/** Wait before fetching, so browsing quickly through games never starts a download. */
const START_DELAY_MS = 1500;

interface BackgroundTrailerProps {
  game?: Game | null;
  /** When false, nothing is fetched and any current playback is torn down. */
  enabled?: boolean;
  /** Holds playback in place (menus open, window without focus). */
  paused?: boolean;
}

/**
 * Muted, looping trailer drawn over a game's static artwork. It stays invisible until
 * the video is actually playing, so the artwork remains the fallback when there is no
 * trailer, no connection or the stream fails.
 */
export const BackgroundTrailer: React.FC<BackgroundTrailerProps> = ({
  game,
  enabled = false,
  paused = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [trailer, setTrailer] = useState<MediaTrailer | null>(null);
  const [visible, setVisible] = useState(false);

  const gameId = game?.id || '';
  const title = game?.title || '';
  const steamAppId = game?.steamAppId || 0;

  useEffect(() => {
    setTrailer(null);
    setVisible(false);
    if (!enabled || !gameId) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const info = (await GetStoreGameMedia(steamAppId, title)) as GameMediaInfo | null;
        if (!cancelled) setTrailer(info?.trailers?.[0] || null);
      } catch {
        // No connection or no store page: keep the static artwork.
      }
    }, START_DELAY_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, gameId, steamAppId, title]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !trailer) return;

    let hls: Hls | null = null;
    const directSrc = trailer.mp4Url || trailer.webmUrl;
    const start = () => {
      if (!pausedRef.current) video.play().catch(() => {});
    };
    const onPlaying = () => setVisible(true);
    const onError = () => setVisible(false);

    // React does not reliably set the muted attribute, and autoplay depends on it.
    video.muted = true;
    video.addEventListener('canplay', start);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('error', onError);

    if (trailer.hlsUrl && Hls.isSupported()) {
      hls = new Hls({
        capLevelToPlayerSize: true,
        maxBufferLength: 12,
        maxMaxBufferLength: 20,
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        hls?.destroy();
        hls = null;
        setVisible(false);
        if (directSrc) video.src = directSrc;
      });
      hls.loadSource(trailer.hlsUrl);
      hls.attachMedia(video);
    } else if (directSrc) {
      video.src = directSrc;
    }

    return () => {
      video.removeEventListener('canplay', start);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', onError);
      hls?.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [trailer]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !trailer) return;
    if (paused) video.pause();
    else video.play().catch(() => {});
  }, [paused, trailer]);

  if (!trailer) return null;
  return (
    <video
      ref={videoRef}
      className={`bg-trailer ${visible ? 'is-visible' : ''}`}
      muted
      loop
      playsInline
      tabIndex={-1}
      aria-hidden="true"
    />
  );
};
