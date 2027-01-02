import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  OndaGetLibrary,
  OndaRescanMovieMetadata,
  OndaSaveEpisodeThumbnail,
  OndaScanLibrary,
  OndaSearchTMDBMovies,
  OndaUpdateMovieMetadata,
} from '../../../wailsjs/go/main/App';
import { EventsOff, EventsOn } from '../../../wailsjs/runtime/runtime';
import { ondapixel } from '../../../wailsjs/go/models';
import { PromptItem } from '../ButtonPrompt';
import { MediaPixelLogo } from '../MediaPixelLogo';
import { InputMode, UITheme } from '../../types';
import { OndaPixelFolderBrowser } from './OndaPixelFolderBrowser';
import { OndaPixelPlayer, PlayableOndaMedia } from './OndaPixelPlayer';

export interface OndaPixelMediaViewProps {
  theme: UITheme;
  inputMode: InputMode;
  isFullscreen: boolean;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onPlayerActiveChange?: (active: boolean) => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

type ViewMode = 'home' | 'movie' | 'series' | 'player';
type HomeZone = 'hero' | 'continue' | 'grid';

interface InProgressEp {
  series: ondapixel.Series;
  episode: ondapixel.Episode;
}

// Local frame capture queue (max 2 concurrent) for episodes without a TMDB still.
const MAX_CAPTURES = 2;
let activeCapCount = 0;
const capQueue: Array<() => void> = [];
const failedThumbIds = new Set<number>();
const cachedThumbUrls = new Map<number, string>();

function queueCapture(task: (done: () => void) => void): () => void {
  let cancelled = false;
  let started = false;

  const next = () => {
    while (activeCapCount < MAX_CAPTURES && capQueue.length > 0) {
      const job = capQueue.shift();
      if (job) job();
    }
  };
  const run = () => {
    if (cancelled) {
      next();
      return;
    }
    started = true;
    activeCapCount++;
    task(() => {
      activeCapCount--;
      next();
    });
  };
  if (activeCapCount < MAX_CAPTURES) run();
  else capQueue.push(run);

  return () => {
    cancelled = true;
    if (!started) {
      const idx = capQueue.indexOf(run);
      if (idx >= 0) capQueue.splice(idx, 1);
    }
  };
}

function resolveThumbSrc(raw: string, streamBaseUrl: string): string {
  if (!raw) return '';
  if (raw.startsWith('/thumb?') && streamBaseUrl) {
    return `${streamBaseUrl}${raw}`;
  }
  return raw;
}

const LocalEpisodeThumb: React.FC<{
  episode: ondapixel.Episode;
  streamBaseUrl: string;
  fallbackPoster?: string;
}> = ({ episode, streamBaseUrl, fallbackPoster }) => {
  const known = resolveThumbSrc(episode.still_path, streamBaseUrl) || cachedThumbUrls.get(episode.id) || '';
  const [src, setSrc] = useState(known);

  useEffect(() => {
    const initial = resolveThumbSrc(episode.still_path, streamBaseUrl) || cachedThumbUrls.get(episode.id) || '';
    if (initial) {
      setSrc(initial);
      return;
    }
    setSrc('');
    if (!episode.file_path || !streamBaseUrl || failedThumbIds.has(episode.id)) return;

    let videoEl: HTMLVideoElement | null = null;
    let timer: number | null = null;
    let finished = false;

    const cancel = queueCapture((done) => {
      const cleanup = () => {
        if (finished) return;
        finished = true;
        if (timer !== null) window.clearTimeout(timer);
        if (videoEl) {
          videoEl.onloadedmetadata = null;
          videoEl.onseeked = null;
          videoEl.onerror = null;
          videoEl.removeAttribute('src');
          videoEl.load();
          videoEl = null;
        }
        done();
      };
      const fail = () => {
        failedThumbIds.add(episode.id);
        cleanup();
      };

      try {
        const video = document.createElement('video');
        videoEl = video;
        video.crossOrigin = 'anonymous';
        video.muted = true;
        video.playsInline = true;
        video.preload = 'metadata';
        timer = window.setTimeout(fail, 10000);

        video.onloadedmetadata = () => {
          if (finished) return;
          const dur = video.duration;
          if (!dur || !Number.isFinite(dur) || dur <= 0) {
            fail();
            return;
          }
          video.currentTime = Math.min(180, Math.max(5, dur * 0.15), Math.max(0, dur - 1));
        };

        video.onseeked = async () => {
          if (finished) return;
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 480;
            canvas.height = 270;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              fail();
              return;
            }
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
            if (!dataUrl || dataUrl.length < 1000) {
              fail();
              return;
            }
            cachedThumbUrls.set(episode.id, dataUrl);
            setSrc(dataUrl);
            const saved = await OndaSaveEpisodeThumbnail(episode.id, dataUrl);
            if (saved) {
              const resolved = resolveThumbSrc(saved, streamBaseUrl);
              cachedThumbUrls.set(episode.id, resolved);
              setSrc(resolved);
            }
            cleanup();
          } catch {
            fail();
          }
        };

        video.onerror = fail;
        video.src = `${streamBaseUrl}/stream?path=${encodeURIComponent(episode.file_path)}`;
      } catch {
        fail();
      }
    });

    return () => {
      finished = true;
      if (timer !== null) window.clearTimeout(timer);
      if (videoEl) {
        videoEl.onloadedmetadata = null;
        videoEl.onseeked = null;
        videoEl.onerror = null;
        videoEl.removeAttribute('src');
        videoEl.load();
        videoEl = null;
      }
      cancel();
    };
  }, [episode.file_path, episode.id, episode.still_path, streamBaseUrl]);

  if (src) {
    return (
      <img
        src={src}
        alt={episode.title}
        className="opm-ep-thumb-img"
        onError={() => {
          failedThumbIds.add(episode.id);
          setSrc('');
        }}
      />
    );
  }
  if (fallbackPoster) {
    return <img src={fallbackPoster} alt={episode.title} className="opm-ep-thumb-img is-fallback" />;
  }
  return <div className="opm-ep-thumb-placeholder">Sem imagem</div>;
};

function isInProgress(cur: number, dur: number): boolean {
  if (cur <= 10) return false;
  if (!dur) return true;
  return cur / dur < 0.95;
}

function formatEpTag(ep: ondapixel.Episode): string {
  return `S${String(ep.season_number).padStart(2, '0')}E${String(ep.episode_number).padStart(2, '0')}`;
}

function findNextEp(series: ondapixel.Series, current: ondapixel.Episode): ondapixel.Episode | null {
  const ordered: ondapixel.Episode[] = [];
  for (const s of series.seasons || []) {
    for (const ep of s.episodes || []) ordered.push(ep);
  }
  const idx = ordered.findIndex((e) => e.id === current.id);
  return idx >= 0 && idx + 1 < ordered.length ? ordered[idx + 1] : null;
}

function parseCast(raw: string): {
  actors: Array<{ name: string; character: string; profile_path: string }>;
  director: string;
} {
  if (!raw) return { actors: [], director: '' };
  try {
    const p = JSON.parse(raw);
    return {
      actors: Array.isArray(p?.actors) ? p.actors : [],
      director: p?.director || '',
    };
  } catch {
    return { actors: [], director: '' };
  }
}

const OndaPixelMediaView: React.FC<OndaPixelMediaViewProps> = ({
  theme,
  inputMode,
  isFullscreen,
  navHandlerRef,
  onPlayerActiveChange,
  onBack,
  onToast,
}) => {
  const [view, setView] = useState<ViewMode>('home');
  const [activeTab, setActiveTab] = useState<'movies' | 'series'>('movies');
  const [searchQuery, setSearchQuery] = useState('');
  const [isScanning, setIsScanning] = useState(false);

  const [movies, setMovies] = useState<ondapixel.Movie[]>([]);
  const [seriesList, setSeriesList] = useState<ondapixel.Series[]>([]);
  const [movieFolders, setMovieFolders] = useState<string[]>([]);
  const [seriesFolders, setSeriesFolders] = useState<string[]>([]);
  const [hasTmdbKey, setHasTmdbKey] = useState(false);
  const [streamBaseUrl, setStreamBaseUrl] = useState('');
  const [loadedOnce, setLoadedOnce] = useState(false);

  const [selectedMovie, setSelectedMovie] = useState<ondapixel.Movie | null>(null);
  const [selectedSeries, setSelectedSeries] = useState<ondapixel.Series | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<ondapixel.Episode | null>(null);
  const [playingType, setPlayingType] = useState<'movie' | 'episode'>('movie');
  const [playerOrigin, setPlayerOrigin] = useState<'home' | 'movie' | 'series'>('movie');

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folderInitialBrowse, setFolderInitialBrowse] = useState<'movie' | 'series' | null>(null);

  // Movie manual TMDB fix modal
  const [fixOpen, setFixOpen] = useState(false);
  const [fixQuery, setFixQuery] = useState('');
  const [fixYear, setFixYear] = useState('');
  const [fixCandidates, setFixCandidates] = useState<ondapixel.TMDBSearchResult[]>([]);
  const [fixIdx, setFixIdx] = useState(0);
  const [fixBusy, setFixBusy] = useState(false);

  // Fast launch splash + smooth content reveal (unmounts completely after 880ms)
  const [splashPhase, setSplashPhase] = useState<'in' | 'out' | 'done'>('in');

  // Gamepad focus state — always start cleanly at top (hero)
  const [homeZone, setHomeZone] = useState<HomeZone>('hero');
  const [continueIdx, setContinueIdx] = useState(0);
  const [gridIdx, setGridIdx] = useState(0);
  const [emptyIdx, setEmptyIdx] = useState(0);
  const [movieActionIdx, setMovieActionIdx] = useState(0);
  const [seasonIdx, setSeasonIdx] = useState(0);
  const [episodeIdx, setEpisodeIdx] = useState(0);

  const autoBackfillDoneRef = useRef(false);
  const childNavRef = useRef<((action: string) => void) | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const continueRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const heroBtnRef = useRef<HTMLButtonElement | null>(null);
  const epRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fixRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const refreshLibrary = useCallback(async () => {
    try {
      const snap = await OndaGetLibrary();
      setMovies(snap.movies || []);
      setSeriesList(snap.series || []);
      setMovieFolders(snap.movieFolders || []);
      setSeriesFolders(snap.seriesFolders || []);
      setHasTmdbKey(Boolean(snap.hasTmdbKey));
      setStreamBaseUrl(snap.streamBaseUrl || '');
      setLoadedOnce(true);
      return snap;
    } catch (err) {
      onToast(`Erro ao carregar Media Pixel: ${String(err)}`);
      setLoadedOnce(true);
      return null;
    }
  }, [onToast]);

  const runScan = useCallback(
    async (silent = false) => {
      setIsScanning(true);
      try {
        const changed = await OndaScanLibrary();
        await refreshLibrary();
        if (!silent) {
          onToast(changed ? 'Biblioteca Media Pixel atualizada!' : 'Nenhuma novidade encontrada nas pastas.');
        }
      } catch (err) {
        if (!silent) onToast(`Erro ao escanear: ${String(err)}`);
      } finally {
        setIsScanning(false);
      }
    },
    [onToast, refreshLibrary]
  );

  useEffect(() => {
    onPlayerActiveChange?.(view === 'player');
    return () => {
      onPlayerActiveChange?.(false);
    };
  }, [onPlayerActiveChange, view]);

  useEffect(() => {
    const outTimer = window.setTimeout(() => setSplashPhase('out'), 550);
    const doneTimer = window.setTimeout(() => setSplashPhase('done'), 880);
    return () => {
      window.clearTimeout(outTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  useEffect(() => {
    void (async () => {
      const snap = await refreshLibrary();
      if (!snap || autoBackfillDoneRef.current) return;
      const missingCover =
        (snap.movies || []).some((m) => !m.poster_path) ||
        (snap.series || []).some((s) => !s.poster_path);
      if (snap.hasTmdbKey && missingCover) {
        autoBackfillDoneRef.current = true;
        void runScan(true);
      }
    })();

    EventsOn('ondapixel:updated', () => {
      void refreshLibrary();
    });
    return () => {
      EventsOff('ondapixel:updated');
    };
  }, [refreshLibrary, runScan]);

  const normQuery = searchQuery.trim().toLowerCase();
  const filteredMovies = useMemo(
    () => (normQuery ? movies.filter((m) => m.title.toLowerCase().includes(normQuery)) : movies),
    [movies, normQuery]
  );
  const filteredSeries = useMemo(
    () => (normQuery ? seriesList.filter((s) => s.title.toLowerCase().includes(normQuery)) : seriesList),
    [seriesList, normQuery]
  );

  const inProgressMovies = useMemo(
    () => movies.filter((m) => isInProgress(m.current_time, m.duration)),
    [movies]
  );
  const inProgressEpisodes = useMemo<InProgressEp[]>(() => {
    const out: InProgressEp[] = [];
    for (const s of seriesList) {
      for (const se of s.seasons || []) {
        for (const ep of se.episodes || []) {
          if (isInProgress(ep.current_time, ep.duration)) out.push({ series: s, episode: ep });
        }
      }
    }
    return out.sort((a, b) => (b.episode.updated_at || '').localeCompare(a.episode.updated_at || ''));
  }, [seriesList]);

  const continueCount =
    normQuery ? 0 : activeTab === 'movies' ? inProgressMovies.length : inProgressEpisodes.length;
  const activeItemsCount = activeTab === 'movies' ? filteredMovies.length : filteredSeries.length;
  const noFoldersAtAll = movieFolders.length === 0 && seriesFolders.length === 0;
  const featuredMovie =
    activeTab === 'movies' && !normQuery ? movies.find((m) => m.poster_path) || movies[0] : null;
  const featuredSeries =
    activeTab === 'series' && !normQuery
      ? seriesList.find((s) => s.backdrop_path || s.poster_path) || seriesList[0]
      : null;
  const hasHero = Boolean(featuredMovie || featuredSeries);

  useEffect(() => {
    setGridIdx(0);
    setContinueIdx(0);
    setHomeZone(normQuery ? 'grid' : 'hero');
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [activeTab, normQuery]);

  // If current tab has no hero once loaded, move focus cleanly into the first available zone.
  useEffect(() => {
    if (!loadedOnce) return;
    if (homeZone === 'hero' && !hasHero) {
      if (continueCount > 0) setHomeZone('continue');
      else setHomeZone('grid');
    }
  }, [continueCount, hasHero, homeZone, loadedOnce]);

  useEffect(() => {
    if (view !== 'home' || !loadedOnce) return;
    const scroller = scrollBodyRef.current;
    if (homeZone === 'hero') {
      if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (homeZone === 'continue') {
      if (!hasHero && scroller) {
        scroller.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        continueRefs.current[continueIdx]?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'nearest',
        });
      }
      return;
    }
    if (homeZone === 'grid') {
      const cols = getGridCols();
      if (gridIdx < cols && !hasHero && continueCount === 0 && scroller) {
        scroller.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (cardRefs.current[gridIdx]) {
        cardRefs.current[gridIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }, [continueCount, continueIdx, gridIdx, hasHero, homeZone, loadedOnce, view]);

  useEffect(() => {
    if (view === 'series' && epRefs.current[episodeIdx]) {
      epRefs.current[episodeIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [episodeIdx, view]);

  useEffect(() => {
    if (fixOpen && fixRefs.current[fixIdx]) {
      fixRefs.current[fixIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [fixIdx, fixOpen]);

  const getGridCols = useCallback(() => {
    const el = gridRef.current;
    if (!el) return 5;
    const cols = getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
    return cols > 0 ? cols : 5;
  }, []);

  const openFolders = useCallback((initialBrowse: 'movie' | 'series' | null) => {
    setFolderInitialBrowse(initialBrowse);
    setFolderModalOpen(true);
  }, []);

  const currentSeasons = selectedSeries?.seasons || [];
  const activeSeason = currentSeasons[seasonIdx] || currentSeasons[0] || null;
  const activeEpisodes = activeSeason?.episodes || [];

  const handleBackFromPlayer = useCallback(async () => {
    const snap = await refreshLibrary();
    if (snap) {
      if (playingType === 'movie' && selectedMovie) {
        const refreshed = (snap.movies || []).find((m) => m.id === selectedMovie.id);
        if (refreshed) setSelectedMovie(refreshed);
      } else if (playingType === 'episode' && selectedSeries) {
        const refreshedSeries = (snap.series || []).find((s) => s.id === selectedSeries.id) || null;
        setSelectedSeries(refreshedSeries);
      }
    }
    setView(playerOrigin);
  }, [playerOrigin, playingType, refreshLibrary, selectedMovie, selectedSeries]);

  const handleApplyFix = useCallback(
    async (tmdbId: number) => {
      if (!selectedMovie) return;
      setFixBusy(true);
      try {
        await OndaUpdateMovieMetadata(selectedMovie.id, tmdbId);
        const snap = await refreshLibrary();
        const refreshed = snap?.movies?.find((m) => m.id === selectedMovie.id);
        if (refreshed) setSelectedMovie(refreshed);
        setFixOpen(false);
        onToast('Filme corrigido com sucesso!');
      } catch (err) {
        onToast(`Erro ao atualizar filme: ${String(err)}`);
      } finally {
        setFixBusy(false);
      }
    },
    [onToast, refreshLibrary, selectedMovie]
  );

  const movieDetailActions = useMemo(() => {
    if (!selectedMovie) return [];
    return [
      {
        id: 'play',
        label: selectedMovie.current_time > 10 ? 'Continuar assistindo' : 'Reproduzir filme',
        primary: true,
        onSelect: () => {
          setPlayingType('movie');
          setPlayerOrigin('movie');
          setView('player');
        },
      },
      {
        id: 'fix',
        label: 'Corrigir filme (TMDB)',
        onSelect: () => {
          setFixQuery(selectedMovie.title);
          setFixYear(selectedMovie.release_date ? selectedMovie.release_date.slice(0, 4) : '');
          setFixCandidates([]);
          setFixIdx(0);
          setFixOpen(true);
        },
      },
      {
        id: 'rescan',
        label: 'Re-escanear metadados',
        onSelect: async () => {
          try {
            await OndaRescanMovieMetadata(selectedMovie.id);
            const snap = await refreshLibrary();
            const refreshed = snap?.movies?.find((m) => m.id === selectedMovie.id);
            if (refreshed) setSelectedMovie(refreshed);
            onToast('Metadados atualizados!');
          } catch (err) {
            onToast(`Não foi possível re-escanear: ${String(err)}`);
          }
        },
      },
    ];
  }, [onToast, refreshLibrary, selectedMovie]);

  const playHero = useCallback(() => {
    if (featuredMovie) {
      setSelectedMovie(featuredMovie);
      setPlayingType('movie');
      setPlayerOrigin('home');
      setView('player');
    } else if (featuredSeries) {
      setSelectedSeries(featuredSeries);
      setSeasonIdx(0);
      setEpisodeIdx(0);
      setView('series');
    }
  }, [featuredMovie, featuredSeries]);

  // Unified gamepad navigation handler
  const stateRef = useRef({
    view,
    activeTab,
    homeZone,
    hasHero,
    continueCount,
    continueIdx,
    inProgressMovies,
    inProgressEpisodes,
    filteredMovies,
    filteredSeries,
    gridIdx,
    emptyIdx,
    activeItemsCount,
    noFoldersAtAll,
    folderModalOpen,
    fixOpen,
    fixCandidates,
    fixIdx,
    movieDetailActions,
    movieActionIdx,
    currentSeasons,
    seasonIdx,
    activeEpisodes,
    episodeIdx,
    selectedSeries,
    onBack,
    openFolders,
    runScan,
    getGridCols,
    playHero,
    handleApplyFix,
  });
  stateRef.current = {
    view,
    activeTab,
    homeZone,
    hasHero,
    continueCount,
    continueIdx,
    inProgressMovies,
    inProgressEpisodes,
    filteredMovies,
    filteredSeries,
    gridIdx,
    emptyIdx,
    activeItemsCount,
    noFoldersAtAll,
    folderModalOpen,
    fixOpen,
    fixCandidates,
    fixIdx,
    movieDetailActions,
    movieActionIdx,
    currentSeasons,
    seasonIdx,
    activeEpisodes,
    episodeIdx,
    selectedSeries,
    onBack,
    openFolders,
    runScan,
    getGridCols,
    playHero,
    handleApplyFix,
  };

  useEffect(() => {
    if (!navHandlerRef) return;
    navHandlerRef.current = (action: string) => {
      const st = stateRef.current;

      if ((st.folderModalOpen || st.view === 'player') && childNavRef.current) {
        childNavRef.current(action);
        return;
      }

      if (st.fixOpen) {
        if (action === 'back') {
          setFixOpen(false);
        } else if (action === 'up' && st.fixCandidates.length > 0) {
          setFixIdx((i) => Math.max(0, i - 1));
        } else if (action === 'down' && st.fixCandidates.length > 0) {
          setFixIdx((i) => Math.min(st.fixCandidates.length - 1, i + 1));
        } else if (action === 'confirm' && st.fixCandidates[st.fixIdx]) {
          void st.handleApplyFix(st.fixCandidates[st.fixIdx].id);
        }
        return;
      }

      if (st.view === 'movie') {
        if (action === 'back') {
          setView('home');
          return;
        }
        if (action === 'left') setMovieActionIdx((i) => Math.max(0, i - 1));
        else if (action === 'right') setMovieActionIdx((i) => Math.min(st.movieDetailActions.length - 1, i + 1));
        else if (action === 'confirm') st.movieDetailActions[st.movieActionIdx]?.onSelect();
        return;
      }

      if (st.view === 'series') {
        if (action === 'back') {
          setView('home');
          return;
        }
        if (action === 'prev_tab' && st.currentSeasons.length > 1) {
          setSeasonIdx((i) => (i - 1 + st.currentSeasons.length) % st.currentSeasons.length);
          setEpisodeIdx(0);
        } else if (action === 'next_tab' && st.currentSeasons.length > 1) {
          setSeasonIdx((i) => (i + 1) % st.currentSeasons.length);
          setEpisodeIdx(0);
        } else if (action === 'up') {
          setEpisodeIdx((i) => Math.max(0, i - 1));
        } else if (action === 'down') {
          setEpisodeIdx((i) => Math.min(Math.max(0, st.activeEpisodes.length - 1), i + 1));
        } else if (action === 'confirm' && st.activeEpisodes[st.episodeIdx] && st.selectedSeries) {
          setSelectedEpisode(st.activeEpisodes[st.episodeIdx]);
          setPlayingType('episode');
          setPlayerOrigin('series');
          setView('player');
        }
        return;
      }

      // HOME view
      if (action === 'back') {
        st.onBack();
        return;
      }
      if (action === 'prev_tab' || action === 'next_tab') {
        setActiveTab((t) => (t === 'movies' ? 'series' : 'movies'));
        return;
      }
      if (action === 'edit') {
        st.openFolders(null);
        return;
      }
      if (action === 'metadata') {
        void st.runScan(false);
        return;
      }

      if (st.activeItemsCount === 0) {
        if (action === 'left' || action === 'up') setEmptyIdx((i) => Math.max(0, i - 1));
        else if (action === 'right' || action === 'down') setEmptyIdx((i) => Math.min(2, i + 1));
        else if (action === 'confirm') {
          if (st.emptyIdx === 0) st.openFolders('movie');
          else if (st.emptyIdx === 1) st.openFolders('series');
          else void st.runScan(false);
        }
        return;
      }

      if (st.homeZone === 'hero') {
        if (action === 'down') {
          if (st.continueCount > 0) setHomeZone('continue');
          else setHomeZone('grid');
        } else if (action === 'confirm') {
          st.playHero();
        }
        return;
      }

      if (st.homeZone === 'continue') {
        if (action === 'up' && st.hasHero) setHomeZone('hero');
        else if (action === 'down') setHomeZone('grid');
        else if (action === 'left') setContinueIdx((i) => Math.max(0, i - 1));
        else if (action === 'right') setContinueIdx((i) => Math.min(st.continueCount - 1, i + 1));
        else if (action === 'confirm') {
          if (st.activeTab === 'movies') {
            const mv = st.inProgressMovies[st.continueIdx];
            if (mv) {
              setSelectedMovie(mv);
              setPlayingType('movie');
              setPlayerOrigin('home');
              setView('player');
            }
          } else {
            const item = st.inProgressEpisodes[st.continueIdx];
            if (item) {
              setSelectedSeries(item.series);
              setSelectedEpisode(item.episode);
              setPlayingType('episode');
              setPlayerOrigin('home');
              setView('player');
            }
          }
        }
        return;
      }

      // homeZone === 'grid'
      const cols = st.getGridCols();
      if (action === 'right') setGridIdx((i) => Math.min(st.activeItemsCount - 1, i + 1));
      else if (action === 'left') setGridIdx((i) => Math.max(0, i - 1));
      else if (action === 'down') setGridIdx((i) => Math.min(st.activeItemsCount - 1, i + cols));
      else if (action === 'up') {
        if (st.gridIdx - cols >= 0) {
          setGridIdx((i) => i - cols);
        } else if (st.continueCount > 0) {
          setHomeZone('continue');
        } else if (st.hasHero) {
          setHomeZone('hero');
        }
      } else if (action === 'confirm') {
        if (st.activeTab === 'movies') {
          const mv = st.filteredMovies[st.gridIdx];
          if (mv) {
            setSelectedMovie(mv);
            setMovieActionIdx(0);
            setView('movie');
          }
        } else {
          const sr = st.filteredSeries[st.gridIdx];
          if (sr) {
            setSelectedSeries(sr);
            setSeasonIdx(0);
            setEpisodeIdx(0);
            setView('series');
          }
        }
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [navHandlerRef]);

  const handleFixSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fixQuery.trim()) return;
    setFixBusy(true);
    try {
      const results = await OndaSearchTMDBMovies(fixQuery.trim(), fixYear.trim());
      setFixCandidates(results || []);
      setFixIdx(0);
      if (!results || results.length === 0) onToast('Nenhum resultado encontrado no TMDB.');
    } catch (err) {
      onToast(String(err));
    } finally {
      setFixBusy(false);
    }
  };

  // --- PLAYER VIEW ---
  if (view === 'player') {
    if (playingType === 'movie' && selectedMovie) {
      const media: PlayableOndaMedia = {
        id: selectedMovie.id,
        title: selectedMovie.title,
        file_path: selectedMovie.file_path,
        current_time: selectedMovie.current_time,
        duration: selectedMovie.duration,
        mediaType: 'movie',
      };
      return (
        <OndaPixelPlayer
          media={media}
          streamBaseUrl={streamBaseUrl}
          inputMode={inputMode}
          navHandlerRef={childNavRef}
          onBack={handleBackFromPlayer}
        />
      );
    }
    if (playingType === 'episode' && selectedSeries && selectedEpisode) {
      const next = findNextEp(selectedSeries, selectedEpisode);
      const media: PlayableOndaMedia = {
        id: selectedEpisode.id,
        seriesId: selectedSeries.id,
        title: selectedEpisode.title,
        subtitle: `${formatEpTag(selectedEpisode)} • ${selectedSeries.title}`,
        file_path: selectedEpisode.file_path,
        current_time: selectedEpisode.current_time,
        duration: selectedEpisode.duration,
        mediaType: 'episode',
      };
      return (
        <OndaPixelPlayer
          media={media}
          streamBaseUrl={streamBaseUrl}
          inputMode={inputMode}
          navHandlerRef={childNavRef}
          onBack={handleBackFromPlayer}
          onNextEpisode={next ? () => setSelectedEpisode(next) : undefined}
          nextEpisodeLabel={next ? `${formatEpTag(next)} - ${next.title}` : undefined}
        />
      );
    }
  }

  // --- MOVIE DETAILS ---
  if (view === 'movie' && selectedMovie) {
    const cast = parseCast(selectedMovie.cast);
    const year = selectedMovie.release_date ? selectedMovie.release_date.slice(0, 4) : '';
    const pct =
      selectedMovie.duration > 0 ? Math.min(100, (selectedMovie.current_time / selectedMovie.duration) * 100) : 0;

    return (
      <section className={`opm-shell opm-theme--${theme} ${isFullscreen ? 'is-fullscreen' : ''}`}>
        <div
          className="opm-detail-hero"
          style={
            selectedMovie.poster_path
              ? {
                  backgroundImage: `linear-gradient(90deg, rgba(6,9,15,0.96) 35%, rgba(6,9,15,0.72) 100%), url('${selectedMovie.poster_path}')`,
                }
              : undefined
          }
        >
          <button type="button" className="opm-btn opm-detail-back" onClick={() => setView('home')}>
            ← Voltar
          </button>

          <div className="opm-detail-grid">
            <div className="opm-detail-poster">
              {selectedMovie.poster_path ? (
                <img src={selectedMovie.poster_path} alt={selectedMovie.title} />
              ) : (
                <div className="opm-poster-empty">Sem capa</div>
              )}
              {pct > 0 && (
                <div className="opm-progress-bar">
                  <div style={{ width: `${pct}%` }} />
                </div>
              )}
            </div>

            <div className="opm-detail-info">
              <h1>
                {selectedMovie.title} {year && <span>({year})</span>}
              </h1>
              <div className="opm-meta-row">
                {selectedMovie.rating > 0 && (
                  <span className="opm-chip is-accent">★ {selectedMovie.rating.toFixed(1)}</span>
                )}
                {selectedMovie.genres && <span className="opm-chip">{selectedMovie.genres}</span>}
              </div>
              <p className="opm-overview">{selectedMovie.overview || 'Sinopse indisponível.'}</p>
              {cast.director && <p className="opm-director">Direção: {cast.director}</p>}

              <div className="opm-detail-actions">
                {movieDetailActions.map((act, idx) => (
                  <button
                    key={act.id}
                    type="button"
                    className={`opm-btn ${act.primary ? 'is-primary' : ''} ${
                      idx === movieActionIdx ? 'is-focused' : ''
                    }`}
                    onMouseEnter={() => setMovieActionIdx(idx)}
                    onClick={() => void act.onSelect()}
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {cast.actors.length > 0 && (
          <div className="opm-section">
            <h2>Elenco principal</h2>
            <div className="opm-cast-row">
              {cast.actors.map((actor, i) => (
                <div key={i} className="opm-cast-card">
                  {actor.profile_path ? (
                    <img src={actor.profile_path} alt={actor.name} />
                  ) : (
                    <div className="opm-cast-empty">Sem foto</div>
                  )}
                  <strong>{actor.name}</strong>
                  <small>{actor.character}</small>
                </div>
              ))}
            </div>
          </div>
        )}

        {fixOpen && (
          <div className="opm-modal-backdrop" onClick={() => setFixOpen(false)}>
            <div className="opm-modal" onClick={(e) => e.stopPropagation()}>
              <header className="opm-modal-head">
                <h2>Corrigir filme no TMDB</h2>
                <button type="button" className="opm-btn" onClick={() => setFixOpen(false)}>
                  Fechar
                </button>
              </header>
              <form className="opm-tmdb-form" onSubmit={(e) => void handleFixSearch(e)}>
                <input
                  className="opm-input"
                  value={fixQuery}
                  onChange={(e) => setFixQuery(e.target.value)}
                  placeholder="Título do filme"
                  autoFocus
                />
                <input
                  className="opm-input opm-input-year"
                  value={fixYear}
                  onChange={(e) => setFixYear(e.target.value)}
                  placeholder="Ano"
                />
                <button type="submit" className="opm-btn is-primary" disabled={fixBusy}>
                  Buscar
                </button>
              </form>
              <div className="opm-modal-list">
                {fixCandidates.map((c, idx) => (
                  <button
                    key={c.id}
                    ref={(el) => {
                      fixRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`opm-folder-row ${idx === fixIdx ? 'is-focused' : ''}`}
                    disabled={fixBusy}
                    onMouseEnter={() => setFixIdx(idx)}
                    onClick={() => void handleApplyFix(c.id)}
                  >
                    <strong>{c.title}</strong>
                    <span className="opm-folder-path">{c.release_date?.slice(0, 4) || '----'}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <footer className="opm-footer">
          <PromptItem mode={inputMode} action="dpad" label="Mover" />
          <PromptItem mode={inputMode} action="confirm" label="Confirmar" />
          <PromptItem mode={inputMode} action="back" label="Voltar" />
        </footer>
      </section>
    );
  }

  // --- SERIES DETAILS ---
  if (view === 'series' && selectedSeries) {
    const bg = selectedSeries.backdrop_path || selectedSeries.poster_path;
    return (
      <section className={`opm-shell opm-theme--${theme} ${isFullscreen ? 'is-fullscreen' : ''}`}>
        <div
          className="opm-detail-hero"
          style={
            bg
              ? {
                  backgroundImage: `linear-gradient(90deg, rgba(6,9,15,0.96) 35%, rgba(6,9,15,0.72) 100%), url('${bg}')`,
                }
              : undefined
          }
        >
          <button type="button" className="opm-btn opm-detail-back" onClick={() => setView('home')}>
            ← Voltar
          </button>

          <div className="opm-detail-grid">
            <div className="opm-detail-poster">
              {selectedSeries.poster_path ? (
                <img src={selectedSeries.poster_path} alt={selectedSeries.title} />
              ) : (
                <div className="opm-poster-empty">Sem capa</div>
              )}
            </div>
            <div className="opm-detail-info">
              <h1>
                {selectedSeries.title}{' '}
                {selectedSeries.release_year && <span>({selectedSeries.release_year.slice(0, 4)})</span>}
              </h1>
              <div className="opm-meta-row">
                {selectedSeries.rating > 0 && (
                  <span className="opm-chip is-accent">★ {selectedSeries.rating.toFixed(1)}</span>
                )}
                {selectedSeries.genres && <span className="opm-chip">{selectedSeries.genres}</span>}
              </div>
              <p className="opm-overview">{selectedSeries.overview || 'Sinopse indisponível.'}</p>
            </div>
          </div>
        </div>

        <div className="opm-section opm-scroll-body">
          {currentSeasons.length > 0 && (
            <div className="opm-season-tabs">
              {currentSeasons.map((s, idx) => (
                <button
                  key={s.season_number}
                  type="button"
                  className={`opm-tab-btn ${idx === seasonIdx ? 'active' : ''}`}
                  onClick={() => {
                    setSeasonIdx(idx);
                    setEpisodeIdx(0);
                  }}
                >
                  Temporada {s.season_number}
                </button>
              ))}
            </div>
          )}

          <div className="opm-ep-list">
            {activeEpisodes.map((ep, idx) => {
              const pct = ep.duration > 0 ? Math.min(100, (ep.current_time / ep.duration) * 100) : 0;
              return (
                <button
                  key={ep.id}
                  ref={(el) => {
                    epRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`opm-ep-card ${idx === episodeIdx ? 'is-focused' : ''}`}
                  onMouseEnter={() => setEpisodeIdx(idx)}
                  onClick={() => {
                    setSelectedEpisode(ep);
                    setPlayingType('episode');
                    setPlayerOrigin('series');
                    setView('player');
                  }}
                >
                  <div className="opm-ep-thumb">
                    <LocalEpisodeThumb
                      episode={ep}
                      streamBaseUrl={streamBaseUrl}
                      fallbackPoster={bg}
                    />
                    {pct > 0 && (
                      <div className="opm-progress-bar">
                        <div style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="opm-ep-copy">
                    <strong>
                      {ep.episode_number}. {ep.title}
                    </strong>
                    <p>{ep.overview || 'Sinopse indisponível para este episódio.'}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <footer className="opm-footer">
          <PromptItem mode={inputMode} action="dpad-ud" label="Episódio" />
          <PromptItem mode={inputMode} action="shoulders" label="Temporada" />
          <PromptItem mode={inputMode} action="confirm" label="Assistir" />
          <PromptItem mode={inputMode} action="back" label="Voltar" />
        </footer>
      </section>
    );
  }

  // --- HOME VIEW ---
  return (
    <section
      className={`opm-shell opm-theme--${theme} ${isFullscreen ? 'is-fullscreen' : ''}`}
      aria-label="Media Pixel"
    >
      {splashPhase !== 'done' && (
        <div
          className={`opm-splash ${splashPhase === 'out' ? 'is-leaving' : ''}`}
          aria-hidden="true"
        >
          <div className="opm-splash-inner">
            <MediaPixelLogo size={84} className="opm-splash-logo" />
            <div className="opm-splash-wordmark">
              <b>Media</b> Pixel
            </div>
          </div>
        </div>
      )}

      <div className={`opm-shell-content ${splashPhase === 'in' ? 'is-entering' : 'is-ready'}`}>
      <header className="opm-header">
        <div className="opm-header-left">
          <button type="button" className="opm-btn" onClick={onBack}>
            ← Voltar
          </button>
          <span className="opm-brand-wrap">
            <MediaPixelLogo size={28} />
            <span className="opm-brand">
              <b>Media</b> Pixel
            </span>
          </span>
          <nav className="opm-tabs">
            <button
              type="button"
              className={`opm-tab-btn ${activeTab === 'movies' ? 'active' : ''}`}
              onClick={() => setActiveTab('movies')}
            >
              Filmes ({movies.length})
            </button>
            <button
              type="button"
              className={`opm-tab-btn ${activeTab === 'series' ? 'active' : ''}`}
              onClick={() => setActiveTab('series')}
            >
              Séries ({seriesList.length})
            </button>
          </nav>
        </div>

        <div className="opm-header-right">
          <input
            type="text"
            className="opm-search"
            placeholder={activeTab === 'movies' ? 'Buscar filmes...' : 'Buscar séries...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button type="button" className="opm-btn" onClick={() => openFolders(null)}>
            Pastas{noFoldersAtAll ? ' !' : ''}
          </button>
          <button
            type="button"
            className="opm-btn is-primary"
            disabled={isScanning}
            onClick={() => void runScan(false)}
          >
            {isScanning ? 'Escaneando...' : 'Atualizar'}
          </button>
        </div>
      </header>

      <div className="opm-scroll-body" ref={scrollBodyRef}>
        {!loadedOnce ? (
          <div className="opm-empty">Carregando biblioteca local...</div>
        ) : activeItemsCount === 0 ? (
          <div className="opm-empty-card">
            <h2>
              {noFoldersAtAll
                ? 'Configure suas pastas de mídia'
                : `Nenhum item em ${activeTab === 'movies' ? 'Filmes' : 'Séries'}`}
            </h2>
            <p>
              Você pode navegar e escolher suas pastas de filmes e séries usando apenas o controle, sem
              precisar sair do sofá.
            </p>
            <div className="opm-empty-actions">
              <button
                type="button"
                className={`opm-btn is-primary ${emptyIdx === 0 ? 'is-focused' : ''}`}
                onMouseEnter={() => setEmptyIdx(0)}
                onClick={() => openFolders('movie')}
              >
                Definir pasta de Filmes
              </button>
              <button
                type="button"
                className={`opm-btn is-primary ${emptyIdx === 1 ? 'is-focused' : ''}`}
                onMouseEnter={() => setEmptyIdx(1)}
                onClick={() => openFolders('series')}
              >
                Definir pasta de Séries
              </button>
              <button
                type="button"
                className={`opm-btn ${emptyIdx === 2 ? 'is-focused' : ''}`}
                onMouseEnter={() => setEmptyIdx(2)}
                onClick={() => void runScan(false)}
              >
                Escanear agora
              </button>
            </div>
          </div>
        ) : (
          <>
            {hasHero && (
              <div
                className="opm-hero"
                style={{
                  backgroundImage:
                    featuredMovie?.poster_path ||
                    featuredSeries?.backdrop_path ||
                    featuredSeries?.poster_path
                      ? `linear-gradient(90deg, rgba(6,9,15,0.94) 30%, rgba(6,9,15,0.45) 100%), url('${
                          featuredMovie?.poster_path ||
                          featuredSeries?.backdrop_path ||
                          featuredSeries?.poster_path
                        }')`
                      : undefined,
                }}
              >
                <div className="opm-hero-copy">
                  <span className="opm-chip is-accent">Em destaque</span>
                  <h2>{featuredMovie ? featuredMovie.title : featuredSeries?.title}</h2>
                  <p>{featuredMovie ? featuredMovie.overview : featuredSeries?.overview}</p>
                  <button
                    ref={heroBtnRef}
                    type="button"
                    className={`opm-btn is-primary ${homeZone === 'hero' ? 'is-focused' : ''}`}
                    onMouseEnter={() => setHomeZone('hero')}
                    onClick={playHero}
                  >
                    {featuredMovie
                      ? featuredMovie.current_time > 10
                        ? 'Continuar'
                        : 'Assistir'
                      : 'Ver episódios'}
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'movies' && inProgressMovies.length > 0 && !normQuery && (
              <div className="opm-section">
                <h2>Continuar assistindo</h2>
                <div className="opm-continue-row">
                  {inProgressMovies.map((m, idx) => {
                    const pct = m.duration > 0 ? Math.min(100, (m.current_time / m.duration) * 100) : 0;
                    return (
                      <button
                        key={m.id}
                        ref={(el) => {
                          continueRefs.current[idx] = el;
                        }}
                        type="button"
                        className={`opm-continue-card is-movie ${
                          homeZone === 'continue' && continueIdx === idx ? 'is-focused' : ''
                        }`}
                        onMouseEnter={() => {
                          setHomeZone('continue');
                          setContinueIdx(idx);
                        }}
                        onClick={() => {
                          setSelectedMovie(m);
                          setPlayingType('movie');
                          setPlayerOrigin('home');
                          setView('player');
                        }}
                      >
                        <div className="opm-continue-art is-portrait">
                          {m.poster_path ? (
                            <img src={m.poster_path} alt={m.title} />
                          ) : (
                            <div className="opm-poster-empty">Sem capa</div>
                          )}
                          <span className="opm-continue-play-pill" aria-hidden="true">▶</span>
                          <div className="opm-progress-bar">
                            <div style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <strong>{m.title}</strong>
                        <small>{pct > 0 ? `${Math.round(pct)}% assistido` : m.release_date?.slice(0, 4) || 'Retomar'}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'series' && inProgressEpisodes.length > 0 && !normQuery && (
              <div className="opm-section">
                <h2>Continuar assistindo</h2>
                <div className="opm-continue-row">
                  {inProgressEpisodes.map((item, idx) => {
                    const pct =
                      item.episode.duration > 0
                        ? Math.min(100, (item.episode.current_time / item.episode.duration) * 100)
                        : 0;
                    return (
                      <button
                        key={item.episode.id}
                        ref={(el) => {
                          continueRefs.current[idx] = el;
                        }}
                        type="button"
                        className={`opm-continue-card is-episode ${
                          homeZone === 'continue' && continueIdx === idx ? 'is-focused' : ''
                        }`}
                        onMouseEnter={() => {
                          setHomeZone('continue');
                          setContinueIdx(idx);
                        }}
                        onClick={() => {
                          setSelectedSeries(item.series);
                          setSelectedEpisode(item.episode);
                          setPlayingType('episode');
                          setPlayerOrigin('home');
                          setView('player');
                        }}
                      >
                        <div className="opm-continue-art is-landscape">
                          <LocalEpisodeThumb
                            episode={item.episode}
                            streamBaseUrl={streamBaseUrl}
                            fallbackPoster={item.series.backdrop_path || item.series.poster_path}
                          />
                          <span className="opm-continue-ep-badge">{formatEpTag(item.episode)}</span>
                          <span className="opm-continue-play-pill" aria-hidden="true">▶</span>
                          <div className="opm-progress-bar">
                            <div style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <strong>{item.series.title}</strong>
                        <small>{item.episode.title}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="opm-section">
              <h2>{activeTab === 'movies' ? 'Todos os filmes' : 'Todas as séries'}</h2>
              <div className="opm-poster-grid" ref={gridRef}>
                {activeTab === 'movies'
                  ? filteredMovies.map((m, idx) => {
                      const pct = m.duration > 0 ? Math.min(100, (m.current_time / m.duration) * 100) : 0;
                      return (
                        <button
                          key={m.id}
                          ref={(el) => {
                            cardRefs.current[idx] = el;
                          }}
                          type="button"
                          className={`opm-poster-card ${
                            homeZone === 'grid' && idx === gridIdx ? 'is-focused' : ''
                          }`}
                          onMouseEnter={() => {
                            setHomeZone('grid');
                            setGridIdx(idx);
                          }}
                          onClick={() => {
                            setSelectedMovie(m);
                            setMovieActionIdx(0);
                            setView('movie');
                          }}
                        >
                          <div className="opm-poster-art">
                            {m.poster_path ? (
                              <img src={m.poster_path} alt={m.title} />
                            ) : (
                              <div className="opm-poster-empty">Sem capa</div>
                            )}
                            {m.rating > 0 && (
                              <span className="opm-rating-badge">★ {m.rating.toFixed(1)}</span>
                            )}
                            {pct > 0 && (
                              <div className="opm-progress-bar">
                                <div style={{ width: `${pct}%` }} />
                              </div>
                            )}
                          </div>
                          <strong>{m.title}</strong>
                          <small>{m.release_date?.slice(0, 4) || 'Local'}</small>
                        </button>
                      );
                    })
                  : filteredSeries.map((s, idx) => {
                      const epCount = (s.seasons || []).reduce(
                        (sum, se) => sum + (se.episodes || []).length,
                        0
                      );
                      return (
                        <button
                          key={s.id}
                          ref={(el) => {
                            cardRefs.current[idx] = el;
                          }}
                          type="button"
                          className={`opm-poster-card ${
                            homeZone === 'grid' && idx === gridIdx ? 'is-focused' : ''
                          }`}
                          onMouseEnter={() => {
                            setHomeZone('grid');
                            setGridIdx(idx);
                          }}
                          onClick={() => {
                            setSelectedSeries(s);
                            setSeasonIdx(0);
                            setEpisodeIdx(0);
                            setView('series');
                          }}
                        >
                          <div className="opm-poster-art">
                            {s.poster_path ? (
                              <img src={s.poster_path} alt={s.title} />
                            ) : (
                              <div className="opm-poster-empty">Sem capa</div>
                            )}
                            {s.rating > 0 && (
                              <span className="opm-rating-badge">★ {s.rating.toFixed(1)}</span>
                            )}
                          </div>
                          <strong>{s.title}</strong>
                          <small>
                            {epCount} {epCount === 1 ? 'episódio' : 'episódios'}
                          </small>
                        </button>
                      );
                    })}
              </div>
            </div>
          </>
        )}
      </div>

      {folderModalOpen && (
        <OndaPixelFolderBrowser
          movieFolders={movieFolders}
          seriesFolders={seriesFolders}
          hasTmdbKey={hasTmdbKey}
          initialBrowseType={folderInitialBrowse}
          inputMode={inputMode}
          navHandlerRef={childNavRef}
          onClose={() => setFolderModalOpen(false)}
          onChanged={async (triggerScan) => {
            await refreshLibrary();
            if (triggerScan) {
              await runScan(false);
            }
          }}
          onToast={onToast}
        />
      )}

      <footer className="opm-footer">
        <PromptItem mode={inputMode} action="dpad" label="Navegar" />
        <PromptItem mode={inputMode} action="shoulders" label="Filmes / Séries" />
        <PromptItem mode={inputMode} action="edit" label="Pastas" />
        <PromptItem mode={inputMode} action="metadata" label="Atualizar" />
        <PromptItem mode={inputMode} action="confirm" label="Abrir" />
        <PromptItem mode={inputMode} action="back" label="Voltar" />
      </footer>
      </div>
    </section>
  );
};

export default OndaPixelMediaView;
