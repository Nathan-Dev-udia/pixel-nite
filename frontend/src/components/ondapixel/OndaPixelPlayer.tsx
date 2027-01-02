import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  OndaProbeMediaTracks,
  OndaSaveEpisodeProgress,
  OndaSaveMovieProgress,
} from '../../../wailsjs/go/main/App';
import { ondapixel } from '../../../wailsjs/go/models';
import { PromptItem } from '../ButtonPrompt';
import { InputMode } from '../../types';

export interface PlayableOndaMedia {
  id: number;
  seriesId?: number;
  title: string;
  subtitle?: string;
  file_path: string;
  current_time: number;
  duration: number;
  mediaType: 'movie' | 'episode';
}

interface OndaPixelPlayerProps {
  media: PlayableOndaMedia;
  streamBaseUrl: string;
  inputMode: InputMode;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onBack: () => void;
  onNextEpisode?: () => void;
  nextEpisodeLabel?: string;
}

interface AudioTrackLike {
  id?: string;
  kind?: string;
  label?: string;
  language?: string;
  enabled: boolean;
}

interface AudioTrackListLike {
  length: number;
  [index: number]: AudioTrackLike;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface VideoWithAudioTracks extends HTMLVideoElement {
  audioTracks?: AudioTrackListLike;
}

interface AudioOption {
  id: string;
  label: string;
  source: 'default' | 'native' | 'mkv';
  trackNumber?: number;
  audioIndex?: number;
}

interface SubOption {
  id: string;
  label: string;
  source: 'off' | 'external' | 'embedded';
  track?: ondapixel.SubtitleTrack;
}

type SubSize = 'small' | 'medium' | 'large';
type SubBg = 'none' | 'soft' | 'box';
type AspectMode = 'original' | 'fill_zoom' | 'stretch' | 'cinema_21_9' | 'classic_4_3';
type DrawerTab = 'audio' | 'subtitles' | 'style' | 'screen';

interface PlayerVisualPrefs {
  subFontSize: number;
  subBg: SubBg;
  aspectMode: AspectMode;
  subPosX: number;
  subPosY: number;
  balanceAudio: boolean;
}

const SUB_FONT_MIN = 18;
const SUB_FONT_MAX = 80;
const SUB_FONT_STEP = 2;
const SUB_FONT_DEFAULT = 40;

const SUB_POS_X_MIN = -40;
const SUB_POS_X_MAX = 40;
const SUB_POS_X_DEFAULT = 0;

const SUB_POS_Y_MIN = 0;
const SUB_POS_Y_MAX = 85;
const SUB_POS_Y_DEFAULT = 5;

const SUB_POS_STEP = 2;

const MAX_VOLUME = 2;

function volumeToGain(vol: number): number {
  if (vol <= 0) return 0;
  if (vol <= 1) return vol;
  return 1 + (vol - 1) * 2.5;
}

const LEGACY_SIZE_MAP: Record<SubSize, number> = {
  small: 30,
  medium: 40,
  large: 52,
};

const PLAYER_PREFS_KEY = 'pixelnite-media-player-prefs';
const PLAYER_TITLE_PREFS_KEY = 'pixelnite-media-player-title-prefs';

const DEFAULT_PREFS: PlayerVisualPrefs = {
  subFontSize: SUB_FONT_DEFAULT,
  subBg: 'none',
  aspectMode: 'original',
  subPosX: SUB_POS_X_DEFAULT,
  subPosY: SUB_POS_Y_DEFAULT,
  balanceAudio: false,
};

const DRAWER_TABS: { id: DrawerTab; label: string }[] = [
  { id: 'audio', label: 'Áudio' },
  { id: 'subtitles', label: 'Legendas' },
  { id: 'style', label: 'Estilo' },
  { id: 'screen', label: 'Tela' },
];

const SUB_SIZE_PRESETS: { id: SubSize; label: string; hint: string; px: number }[] = [
  { id: 'small', label: 'Pequena', hint: '30px', px: 30 },
  { id: 'medium', label: 'Média', hint: '40px · Padrão', px: 40 },
  { id: 'large', label: 'Grande', hint: '52px', px: 52 },
];

const SUB_BG_OPTIONS: { id: SubBg; label: string; hint: string }[] = [
  { id: 'none', label: 'Sem fundo (só branca)', hint: 'Contorno suave' },
  { id: 'soft', label: 'Sombra suave', hint: 'Faixa leve' },
  { id: 'box', label: 'Fundo escuro', hint: 'Alto contraste' },
];

const STYLE_ITEMS: Array<
  | { kind: 'size'; id: SubSize; label: string; hint: string; px: number }
  | { kind: 'custom_size'; id: 'custom'; label: string }
  | { kind: 'position'; id: 'position'; label: string }
  | { kind: 'bg'; id: SubBg; label: string; hint: string }
> = [
  ...SUB_SIZE_PRESETS.map((o) => ({ kind: 'size' as const, ...o })),
  { kind: 'custom_size' as const, id: 'custom' as const, label: 'Personalizado' },
  { kind: 'position' as const, id: 'position' as const, label: 'Posição (X / Y)' },
  ...SUB_BG_OPTIONS.map((o) => ({ kind: 'bg' as const, ...o })),
];

const ASPECT_OPTIONS: { id: AspectMode; label: string; hint: string }[] = [
  { id: 'original', label: 'Original (Padrão)', hint: 'Mantém proporção real' },
  { id: 'fill_zoom', label: 'Preencher tela (Zoom)', hint: 'Remove bordas pretas' },
  { id: 'stretch', label: 'Esticar na tela', hint: 'Ajusta largura e altura' },
  { id: 'cinema_21_9', label: 'Cinema (21:9)', hint: 'Ultrawide cinematográfico' },
  { id: 'classic_4_3', label: 'Clássico (4:3)', hint: 'Formato TV antiga' },
];

function clampSubFontSize(val: number): number {
  return Math.max(SUB_FONT_MIN, Math.min(SUB_FONT_MAX, Math.round(val)));
}

function clampSubPosX(val: number): number {
  return Math.max(SUB_POS_X_MIN, Math.min(SUB_POS_X_MAX, Math.round(val)));
}

function clampSubPosY(val: number): number {
  return Math.max(SUB_POS_Y_MIN, Math.min(SUB_POS_Y_MAX, Math.round(val)));
}

function getMediaPrefKey(media: PlayableOndaMedia): string {
  if (media.mediaType === 'episode') {
    return media.seriesId ? `series:${media.seriesId}` : `episode:${media.id}`;
  }
  return `movie:${media.id}`;
}

function normalizePrefs(
  parsed: (Partial<PlayerVisualPrefs> & { subSize?: SubSize }) | undefined | null
): PlayerVisualPrefs {
  if (!parsed || typeof parsed !== 'object') return DEFAULT_PREFS;
  const validBg: SubBg[] = ['none', 'soft', 'box'];
  const validAspect: AspectMode[] = ['original', 'fill_zoom', 'stretch', 'cinema_21_9', 'classic_4_3'];
  let subFontSize = DEFAULT_PREFS.subFontSize;
  if (typeof parsed.subFontSize === 'number' && Number.isFinite(parsed.subFontSize)) {
    subFontSize = clampSubFontSize(parsed.subFontSize);
  } else if (parsed.subSize && parsed.subSize in LEGACY_SIZE_MAP) {
    subFontSize = LEGACY_SIZE_MAP[parsed.subSize];
  }
  const subPosX =
    typeof parsed.subPosX === 'number' && Number.isFinite(parsed.subPosX)
      ? clampSubPosX(parsed.subPosX)
      : DEFAULT_PREFS.subPosX;
  const subPosY =
    typeof parsed.subPosY === 'number' && Number.isFinite(parsed.subPosY)
      ? clampSubPosY(parsed.subPosY)
      : DEFAULT_PREFS.subPosY;
  return {
    subFontSize,
    subBg: parsed.subBg && validBg.includes(parsed.subBg) ? parsed.subBg : DEFAULT_PREFS.subBg,
    aspectMode:
      parsed.aspectMode && validAspect.includes(parsed.aspectMode)
        ? parsed.aspectMode
        : DEFAULT_PREFS.aspectMode,
    subPosX,
    subPosY,
    balanceAudio:
      typeof parsed.balanceAudio === 'boolean' ? parsed.balanceAudio : DEFAULT_PREFS.balanceAudio,
  };
}

function loadPlayerPrefs(prefKey: string): PlayerVisualPrefs {
  try {
    const titleRaw = window.localStorage.getItem(PLAYER_TITLE_PREFS_KEY);
    if (titleRaw) {
      const titleMap = JSON.parse(titleRaw) as Record<
        string,
        Partial<PlayerVisualPrefs> & { subSize?: SubSize }
      >;
      if (titleMap && titleMap[prefKey]) {
        return normalizePrefs(titleMap[prefKey]);
      }
    }
    const raw = window.localStorage.getItem(PLAYER_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return normalizePrefs(JSON.parse(raw) as Partial<PlayerVisualPrefs> & { subSize?: SubSize });
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePlayerPrefs(prefKey: string, prefs: PlayerVisualPrefs): void {
  try {
    window.localStorage.setItem(PLAYER_PREFS_KEY, JSON.stringify(prefs));
    const titleRaw = window.localStorage.getItem(PLAYER_TITLE_PREFS_KEY);
    const titleMap = titleRaw
      ? (JSON.parse(titleRaw) as Record<string, PlayerVisualPrefs>)
      : {};
    titleMap[prefKey] = prefs;
    window.localStorage.setItem(PLAYER_TITLE_PREFS_KEY, JSON.stringify(titleMap));
  } catch {
    // Ignore storage quota/availability errors
  }
}

function sanitizeCueText(raw: string): string[] {
  if (!raw) return [];
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
  return cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function extractActiveCueLines(track: TextTrack | null | undefined): string[] {
  if (!track || !track.activeCues || track.activeCues.length === 0) return [];
  const lines: string[] = [];
  for (let i = 0; i < track.activeCues.length; i++) {
    const cue = track.activeCues[i] as VTTCue;
    if (typeof cue?.text === 'string') {
      lines.push(...sanitizeCueText(cue.text));
    }
  }
  return lines;
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

const LANG_LABELS: Record<string, string> = {
  pt: 'Português',
  por: 'Português',
  'pt-br': 'Português (BR)',
  'pt-pt': 'Português (PT)',
  pob: 'Português (BR)',
  en: 'Inglês',
  eng: 'Inglês',
  es: 'Espanhol',
  spa: 'Espanhol',
  fr: 'Francês',
  fre: 'Francês',
  fra: 'Francês',
  de: 'Alemão',
  deu: 'Alemão',
  ger: 'Alemão',
  it: 'Italiano',
  ita: 'Italiano',
  ja: 'Japonês',
  jpn: 'Japonês',
  ko: 'Coreano',
  kor: 'Coreano',
};

function formatLangLabel(rawLang?: string, rawLabel?: string, fallback?: string): string {
  const cleanLabel = (rawLabel || '').trim();
  const cleanLang = (rawLang || '').trim().toLowerCase();
  const mapped = LANG_LABELS[cleanLang] || LANG_LABELS[cleanLang.split('-')[0]] || '';

  if (cleanLabel && mapped && !cleanLabel.toLowerCase().includes(mapped.toLowerCase())) {
    return `${mapped} — ${cleanLabel}`;
  }
  return cleanLabel || mapped || fallback || 'Desconhecido';
}

function formatResolution(height?: number, width?: number): string {
  if (!height && !width) return '';
  if ((width && width >= 3600) || (height && height >= 1900)) return '4K';
  if ((width && width >= 2400) || (height && height >= 1300)) return '1440p';
  if ((width && width >= 1700) || (height && height >= 950)) return '1080p';
  if ((width && width >= 1150) || (height && height >= 640)) return '720p';
  if (height && height > 0) return `${height}p`;
  return '';
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export const OndaPixelPlayer: React.FC<OndaPixelPlayerProps> = ({
  media,
  streamBaseUrl,
  inputMode,
  navHandlerRef,
  onBack,
  onNextEpisode,
  nextEpisodeLabel,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const volTimerRef = useRef<number | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const lastSavedRef = useRef<number>(0);
  const resumeTimeRef = useRef<number>(media.current_time || 0);
  const triedFfmpegFallbackRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [showVolToast, setShowVolToast] = useState(false);
  const [osdText, setOsdText] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoError, setVideoError] = useState<string | null>(null);

  // Real MKV + external track probe
  const [probe, setProbe] = useState<ondapixel.MediaTracksInfo | null>(null);
  const [nativeAudioList, setNativeAudioList] = useState<AudioOption[]>([]);
  const [activeAudioId, setActiveAudioId] = useState<string>('default-0');
  const [selectedAudioTrackNum, setSelectedAudioTrackNum] = useState<number | null>(null);
  const [transcodeAudio, setTranscodeAudio] = useState<{ audioIdx: number; start: number } | null>(null);

  const [activeSubId, setActiveSubId] = useState<string>('off');
  const [loadingSub, setLoadingSub] = useState(false);
  const [activeCueLines, setActiveCueLines] = useState<string[]>([]);

  const prefKey = useMemo(() => getMediaPrefKey(media), [media.id, media.mediaType, media.seriesId]);

  const [prefs, setPrefs] = useState<PlayerVisualPrefs>(() => loadPlayerPrefs(prefKey));
  const { subFontSize, subBg, aspectMode, subPosX, subPosY, balanceAudio } = prefs;
  const balanceAudioRef = useRef(balanceAudio);
  balanceAudioRef.current = balanceAudio;

  const audioGraphRef = useRef<{
    ctx: AudioContext;
    source: MediaElementAudioSourceNode;
    dryGain: GainNode;
    wetGain: GainNode;
    outputGain: GainNode;
  } | null>(null);
  const seekStreakRef = useRef<{
    dir: -1 | 1;
    startedAt: number;
    lastEventAt: number;
    lastSeekAt: number;
  } | null>(null);

  useEffect(() => {
    setPrefs(loadPlayerPrefs(prefKey));
  }, [prefKey]);

  const [tracksPanelOpen, setTracksPanelOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('audio');
  const [panelIdx, setPanelIdx] = useState(0);
  const [editingSubSize, setEditingSubSize] = useState(false);
  const [editingSubPos, setEditingSubPos] = useState(false);
  const editingSubPosRef = useRef(false);
  editingSubPosRef.current = editingSubPos;
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null);

  const updatePref = useCallback(
    <K extends keyof PlayerVisualPrefs>(key: K, value: PlayerVisualPrefs[K]) => {
      setPrefs((prev) => {
        const next = { ...prev, [key]: value };
        savePlayerPrefs(prefKey, next);
        return next;
      });
    },
    [prefKey]
  );

  const stepSubFontSize = useCallback(
    (delta: number) => {
      setPrefs((prev) => {
        const nextSize = clampSubFontSize(prev.subFontSize + delta);
        if (nextSize === prev.subFontSize) return prev;
        const next = { ...prev, subFontSize: nextSize };
        savePlayerPrefs(prefKey, next);
        return next;
      });
    },
    [prefKey]
  );

  const stepSubPos = useCallback(
    (dx: number, dy: number) => {
      setPrefs((prev) => {
        const nextX = clampSubPosX(prev.subPosX + dx);
        const nextY = clampSubPosY(prev.subPosY + dy);
        if (nextX === prev.subPosX && nextY === prev.subPosY) return prev;
        const next = { ...prev, subPosX: nextX, subPosY: nextY };
        savePlayerPrefs(prefKey, next);
        return next;
      });
    },
    [prefKey]
  );

  const showOsd = useCallback((label: string) => {
    setOsdText(label);
    if (osdTimerRef.current !== null) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => setOsdText(null), 1200);
  }, []);

  const resetSubPos = useCallback(() => {
    setPrefs((prev) => {
      const next = { ...prev, subPosX: SUB_POS_X_DEFAULT, subPosY: SUB_POS_Y_DEFAULT };
      savePlayerPrefs(prefKey, next);
      return next;
    });
    showOsd('Posição da legenda centralizada');
  }, [prefKey, showOsd]);

  const videoSrc = useMemo(() => {
    if (!streamBaseUrl) return '';
    let url = `${streamBaseUrl}/stream?path=${encodeURIComponent(media.file_path)}`;
    if (transcodeAudio) {
      url += `&transcodeAudio=1&audioIdx=${transcodeAudio.audioIdx}&start=${Math.floor(transcodeAudio.start)}`;
    } else if (selectedAudioTrackNum && selectedAudioTrackNum > 0) {
      url += `&audioTrack=${selectedAudioTrackNum}`;
    }
    return url;
  }, [media.file_path, selectedAudioTrackNum, streamBaseUrl, transcodeAudio]);

  const syncNativeAudioTracks = useCallback(() => {
    const v = videoRef.current as VideoWithAudioTracks | null;
    const at = v?.audioTracks;
    if (!at || at.length === 0) {
      setNativeAudioList([]);
      return;
    }
    const list: AudioOption[] = [];
    for (let i = 0; i < at.length; i++) {
      const t = at[i];
      list.push({
        id: `native-a-${i}`,
        label: formatLangLabel(t.language, t.label, `Áudio ${i + 1}`),
        source: 'native',
        audioIndex: i,
      });
    }
    setNativeAudioList(list);
  }, []);

  // Probe embedded MKV tracks & external subtitles on file change
  useEffect(() => {
    let cancelled = false;
    setProbe(null);
    setNativeAudioList([]);
    setSelectedAudioTrackNum(null);
    setTranscodeAudio(null);
    setActiveSubId('off');
    setActiveCueLines([]);
    setLoadingSub(false);
    setTracksPanelOpen(false);
    setEditingSubSize(false);
    setEditingSubPos(false);
    resumeTimeRef.current = media.current_time || 0;
    triedFfmpegFallbackRef.current = false;

    OndaProbeMediaTracks(media.file_path)
      .then((info) => {
        if (cancelled) return;
        setProbe(info || null);
        if (info?.audioTracks && info.audioTracks.length > 0) {
          const def = info.audioTracks.find((t) => t.isDefault) || info.audioTracks[0];
          setActiveAudioId(def.id);
        } else {
          setActiveAudioId('default-0');
        }
      })
      .catch(() => {
        if (!cancelled) setProbe(null);
      });
    return () => {
      cancelled = true;
    };
  }, [media.file_path, media.current_time]);

  const audioOptions = useMemo<AudioOption[]>(() => {
    if (probe?.audioTracks && probe.audioTracks.length > 0) {
      return probe.audioTracks.map((t) => ({
        id: t.id,
        label: t.label,
        source: 'mkv',
        trackNumber: t.trackNumber,
        audioIndex: t.audioIndex,
      }));
    }
    if (nativeAudioList.length > 0) {
      return nativeAudioList;
    }
    return [{ id: 'default-0', label: 'Faixa padrão (única detectada)', source: 'default' }];
  }, [nativeAudioList, probe?.audioTracks]);

  const subtitleOptions = useMemo<SubOption[]>(() => {
    const list: SubOption[] = [{ id: 'off', label: 'Desligada', source: 'off' }];
    (probe?.subtitles || []).forEach((sub) => {
      list.push({
        id: sub.id,
        label: sub.source === 'embedded' ? `${sub.label}` : `${sub.label} (externa)`,
        source: sub.source === 'embedded' ? 'embedded' : 'external',
        track: sub,
      });
    });
    return list;
  }, [probe?.subtitles]);

  // Only render a <track> element for the currently active subtitle (lazy extraction!)
  const activeSubTrack = useMemo<ondapixel.SubtitleTrack | null>(() => {
    if (activeSubId === 'off') return null;
    return (probe?.subtitles || []).find((s) => s.id === activeSubId) || null;
  }, [activeSubId, probe?.subtitles]);

  const activeSubUrl = useMemo(() => {
    if (!activeSubTrack || !streamBaseUrl) return '';
    if (activeSubTrack.source === 'embedded' && activeSubTrack.trackNumber > 0) {
      return `${streamBaseUrl}/subtitle?video=${encodeURIComponent(media.file_path)}&track=${activeSubTrack.trackNumber}`;
    }
    if (activeSubTrack.path) {
      return `${streamBaseUrl}/subtitle?path=${encodeURIComponent(activeSubTrack.path)}`;
    }
    return '';
  }, [activeSubTrack, media.file_path, streamBaseUrl]);

  const syncActiveCues = useCallback(() => {
    const v = videoRef.current;
    if (!v?.textTracks || !activeSubTrack) {
      setActiveCueLines((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let nextLines: string[] = [];
    for (let i = 0; i < v.textTracks.length; i++) {
      const t = v.textTracks[i];
      if (t.mode !== 'hidden') t.mode = 'hidden';
      const lines = extractActiveCueLines(t);
      if (lines.length > 0) nextLines.push(...lines);
    }
    setActiveCueLines((prev) => (sameStringArray(prev, nextLines) ? prev : nextLines));
  }, [activeSubTrack]);

  // Keep native WebVTT rendering hidden and drive our custom clean white overlay via cuechange
  useEffect(() => {
    const v = videoRef.current;
    if (!v?.textTracks) {
      setActiveCueLines([]);
      return;
    }
    if (!activeSubTrack) {
      for (let i = 0; i < v.textTracks.length; i++) {
        v.textTracks[i].mode = 'disabled';
      }
      setActiveCueLines([]);
      return;
    }
    const cleanups: Array<() => void> = [];
    for (let i = 0; i < v.textTracks.length; i++) {
      const track = v.textTracks[i];
      track.mode = 'hidden';
      const onCueChange = () => {
        const lines = extractActiveCueLines(track);
        setActiveCueLines((prev) => (sameStringArray(prev, lines) ? prev : lines));
      };
      track.addEventListener('cuechange', onCueChange);
      onCueChange();
      cleanups.push(() => track.removeEventListener('cuechange', onCueChange));
    }
    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [activeSubTrack, activeSubUrl]);

  const selectAudioTrack = useCallback(
    (opt: AudioOption) => {
      const v = videoRef.current as VideoWithAudioTracks | null;
      if (!v) return;

      if (opt.source === 'default') {
        showOsd(`Áudio: ${opt.label}`);
        return;
      }

      // Fast path: WebView2 natively exposed all audio tracks
      if (opt.source === 'native' && v.audioTracks && opt.audioIndex !== undefined) {
        for (let i = 0; i < v.audioTracks.length; i++) {
          v.audioTracks[i].enabled = i === opt.audioIndex;
        }
        if (Number.isFinite(v.currentTime) && v.currentTime > 0) {
          v.currentTime = v.currentTime;
        }
        setActiveAudioId(opt.id);
        showOsd(`Áudio: ${opt.label}`);
        return;
      }

      if (
        opt.source === 'mkv' &&
        v.audioTracks &&
        probe?.audioTracks &&
        v.audioTracks.length >= probe.audioTracks.length &&
        opt.audioIndex !== undefined &&
        v.audioTracks.length > 1
      ) {
        for (let i = 0; i < v.audioTracks.length; i++) {
          v.audioTracks[i].enabled = i === opt.audioIndex;
        }
        if (Number.isFinite(v.currentTime) && v.currentTime > 0) {
          v.currentTime = v.currentTime;
        }
        setActiveAudioId(opt.id);
        showOsd(`Áudio: ${opt.label}`);
        return;
      }

      // MKV TrackType header-patch path (zero CPU, 100% seekable, keeps exact video quality)
      if (opt.source === 'mkv' && opt.trackNumber) {
        resumeTimeRef.current = Number.isFinite(v.currentTime) ? v.currentTime : 0;
        triedFfmpegFallbackRef.current = false;
        setTranscodeAudio(null);
        setVideoError(null);
        setActiveAudioId(opt.id);
        setSelectedAudioTrackNum(opt.trackNumber);
        showOsd(`Áudio: ${opt.label}`);
      }
    },
    [probe?.audioTracks, showOsd]
  );

  const selectSubtitleTrack = useCallback(
    (opt: SubOption) => {
      if (opt.source === 'off') {
        const v = videoRef.current;
        if (v?.textTracks) {
          for (let i = 0; i < v.textTracks.length; i++) v.textTracks[i].mode = 'disabled';
        }
        setActiveSubId('off');
        setActiveCueLines([]);
        setLoadingSub(false);
        showOsd('Legenda: Desligada');
        return;
      }
      setActiveCueLines([]);
      setActiveSubId(opt.id);
      if (opt.source === 'embedded') {
        setLoadingSub(true);
        showOsd(`Extraindo legenda: ${opt.label}...`);
      } else {
        setLoadingSub(false);
        showOsd(`Legenda: ${opt.label}`);
      }
    },
    [showOsd]
  );

  const selectStyleItem = useCallback(
    (item: (typeof STYLE_ITEMS)[number]) => {
      if (item.kind === 'size') {
        setEditingSubSize(false);
        setEditingSubPos(false);
        updatePref('subFontSize', item.px);
        showOsd(`Legenda: ${item.label} (${item.px}px)`);
      } else if (item.kind === 'custom_size') {
        setEditingSubPos(false);
        setEditingSubSize((prev) => !prev);
      } else if (item.kind === 'position') {
        setEditingSubSize(false);
        setEditingSubPos((prev) => !prev);
      } else {
        setEditingSubSize(false);
        setEditingSubPos(false);
        updatePref('subBg', item.id);
        showOsd(`Fundo: ${item.label}`);
      }
    },
    [showOsd, updatePref]
  );

  const selectAspectMode = useCallback(
    (opt: (typeof ASPECT_OPTIONS)[number]) => {
      updatePref('aspectMode', opt.id);
      showOsd(`Tela: ${opt.label}`);
    },
    [showOsd, updatePref]
  );

  const getTabLength = useCallback(
    (tab: DrawerTab) => {
      if (tab === 'audio') return audioOptions.length + 1;
      if (tab === 'subtitles') return subtitleOptions.length;
      if (tab === 'style') return STYLE_ITEMS.length;
      return ASPECT_OPTIONS.length;
    },
    [audioOptions.length, subtitleOptions.length]
  );

  useEffect(() => {
    const len = getTabLength(drawerTab);
    if (panelIdx >= len) {
      setPanelIdx(Math.max(0, len - 1));
    }
  }, [drawerTab, getTabLength, panelIdx]);

  const persistProgress = useCallback(
    async (overrideCurrent?: number, overrideDuration?: number) => {
      const video = videoRef.current;
      const cur =
        overrideCurrent !== undefined
          ? overrideCurrent
          : video
          ? (transcodeAudio ? transcodeAudio.start + video.currentTime : video.currentTime)
          : 0;
      const dur = overrideDuration !== undefined ? overrideDuration : video ? video.duration : 0;
      if (!(cur > 0 && dur > 0) || !Number.isFinite(dur)) return;
      try {
        if (media.mediaType === 'episode') {
          await OndaSaveEpisodeProgress(media.id, cur, dur);
        } else {
          await OndaSaveMovieProgress(media.id, cur, dur);
        }
      } catch {
        // Ignore transient save error
      }
    },
    [media.id, media.mediaType, transcodeAudio]
  );

  const revealControls = useCallback(() => {
    if (editingSubPosRef.current) return;
    setShowControls(true);
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    if (isPlaying && !tracksPanelOpen) {
      hideTimerRef.current = window.setTimeout(() => setShowControls(false), 3000);
    }
  }, [isPlaying, tracksPanelOpen]);

  const revealControlsRef = useRef(revealControls);
  revealControlsRef.current = revealControls;

  useEffect(() => {
    if (!showControls) {
      lastMousePosRef.current = null;
    }
  }, [showControls]);

  useEffect(() => {
    const onPointerActivity = (e: MouseEvent) => {
      if (editingSubPosRef.current) return;
      if (e.type === 'mousedown') {
        revealControlsRef.current();
        return;
      }
      const last = lastMousePosRef.current;
      if (!last) {
        lastMousePosRef.current = { x: e.clientX, y: e.clientY };
        revealControlsRef.current();
        return;
      }
      if (Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 2) {
        lastMousePosRef.current = { x: e.clientX, y: e.clientY };
        revealControlsRef.current();
      }
    };
    window.addEventListener('mousemove', onPointerActivity, { capture: true, passive: true });
    window.addEventListener('pointermove', onPointerActivity, { capture: true, passive: true });
    window.addEventListener('mousedown', onPointerActivity, { capture: true, passive: true });
    return () => {
      window.removeEventListener('mousemove', onPointerActivity, true);
      window.removeEventListener('pointermove', onPointerActivity, true);
      window.removeEventListener('mousedown', onPointerActivity, true);
    };
  }, []);

  useEffect(() => {
    setIsPlaying(true);
    setVideoError(null);
    lastSavedRef.current = 0;
    const v = videoRef.current;
    if (!v || !videoSrc) return;
    v.src = videoSrc;
    v.load();
    v.play().catch(() => setIsPlaying(false));
    return () => {
      v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, [videoSrc]);

  useEffect(() => {
    if (editingSubPos) {
      setShowControls(false);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      return;
    }
    if (!isPlaying || tracksPanelOpen) {
      setShowControls(true);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    } else {
      revealControls();
    }
  }, [editingSubPos, isPlaying, revealControls, tracksPanelOpen]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (volTimerRef.current !== null) window.clearTimeout(volTimerRef.current);
      if (osdTimerRef.current !== null) window.clearTimeout(osdTimerRef.current);
    };
  }, []);

  const flashVolume = useCallback(() => {
    setShowVolToast(true);
    if (volTimerRef.current !== null) window.clearTimeout(volTimerRef.current);
    volTimerRef.current = window.setTimeout(() => setShowVolToast(false), 1400);
  }, []);

  const ensureAudioGraph = useCallback(() => {
    if (audioGraphRef.current) return audioGraphRef.current;
    const v = videoRef.current;
    if (!v) return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(v);

      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const outputGain = ctx.createGain();

      // Dry path
      source.connect(dryGain);
      dryGain.connect(outputGain);

      // Wet "Balancear áudio" path: tame sub rumble, lift dialogue clarity, compress dynamic range, hard-limit peaks
      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 100;
      lowShelf.gain.value = -3;

      const voiceBoost = ctx.createBiquadFilter();
      voiceBoost.type = 'peaking';
      voiceBoost.frequency.value = 2200;
      voiceBoost.Q.value = 0.9;
      voiceBoost.gain.value = 3.5;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -26;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.28;

      const makeupGain = ctx.createGain();
      makeupGain.gain.value = 1.65;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;

      source.connect(lowShelf);
      lowShelf.connect(voiceBoost);
      voiceBoost.connect(compressor);
      compressor.connect(makeupGain);
      makeupGain.connect(limiter);
      limiter.connect(wetGain);
      wetGain.connect(outputGain);

      const outputLimiter = ctx.createDynamicsCompressor();
      outputLimiter.threshold.value = -1;
      outputLimiter.knee.value = 6;
      outputLimiter.ratio.value = 16;
      outputLimiter.attack.value = 0.002;
      outputLimiter.release.value = 0.08;

      outputGain.connect(outputLimiter);
      outputLimiter.connect(ctx.destination);

      dryGain.gain.value = balanceAudioRef.current ? 0 : 1;
      wetGain.gain.value = balanceAudioRef.current ? 1 : 0;
      outputGain.gain.value = v.muted ? 0 : volumeToGain(v.volume);

      // Keep element at full gain so compression does not depend on user volume.
      v.volume = 1;
      v.muted = false;

      audioGraphRef.current = { ctx, source, dryGain, wetGain, outputGain };
      return audioGraphRef.current;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!balanceAudio && !audioGraphRef.current) return;
    const graph = ensureAudioGraph();
    if (!graph) return;
    if (graph.ctx.state === 'suspended') {
      void graph.ctx.resume().catch(() => {});
    }
    const now = graph.ctx.currentTime;
    graph.dryGain.gain.setTargetAtTime(balanceAudio ? 0 : 1, now, 0.03);
    graph.wetGain.gain.setTargetAtTime(balanceAudio ? 1 : 0, now, 0.03);
  }, [balanceAudio, ensureAudioGraph]);

  useEffect(() => {
    const graph = audioGraphRef.current;
    if (!graph) return;
    const target = isMuted ? 0 : volumeToGain(volume);
    graph.outputGain.gain.setTargetAtTime(target, graph.ctx.currentTime, 0.02);
  }, [isMuted, volume]);

  useEffect(() => {
    return () => {
      const graph = audioGraphRef.current;
      audioGraphRef.current = null;
      if (graph) {
        void graph.ctx.close().catch(() => {});
      }
    };
  }, []);

  const toggleBalanceAudio = useCallback(() => {
    const next = !balanceAudio;
    updatePref('balanceAudio', next);
    showOsd(next ? 'Balancear áudio: Ligado' : 'Balancear áudio: Desligado');
  }, [balanceAudio, showOsd, updatePref]);

  const applyVolume = useCallback(
    (next: number) => {
      let clamped = Math.max(0, Math.min(MAX_VOLUME, Math.round(next * 20) / 20));
      let graph = audioGraphRef.current;
      if (clamped > 1 && !graph) {
        graph = ensureAudioGraph();
        if (!graph) {
          clamped = 1;
        }
      }
      const muted = clamped === 0;
      setVolume(clamped);
      setIsMuted(muted);
      if (graph) {
        if (graph.ctx.state === 'suspended') {
          void graph.ctx.resume().catch(() => {});
        }
        graph.outputGain.gain.setTargetAtTime(
          muted ? 0 : volumeToGain(clamped),
          graph.ctx.currentTime,
          0.02
        );
      } else if (videoRef.current) {
        videoRef.current.volume = clamped;
        videoRef.current.muted = muted;
      }
      flashVolume();
    },
    [ensureAudioGraph, flashVolume]
  );

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setIsPlaying(true);
      showOsd('▶ Reproduzindo');
    } else {
      v.pause();
      setIsPlaying(false);
      showOsd('⏸ Pausado');
      void persistProgress();
    }
    revealControls();
  }, [persistProgress, revealControls, showOsd]);

  const skip = useCallback(
    (deltaSec: number) => {
      const v = videoRef.current;
      if (!v) return;
      const target = Math.max(0, Math.min(v.duration || Infinity, v.currentTime + deltaSec));
      v.currentTime = target;
      setCurrentTime(target);
      const abs = Math.abs(deltaSec);
      const stepLabel = abs >= 60 ? `${deltaSec > 0 ? '+' : '-'}${abs / 60} min` : `${deltaSec > 0 ? '+' : ''}${deltaSec}s`;
      showOsd(`${stepLabel} · ${formatClock(target)}`);
      revealControls();
    },
    [revealControls, showOsd]
  );

  const skipHold = useCallback(
    (dir: -1 | 1) => {
      const now = performance.now();
      const prev = seekStreakRef.current;
      let step = 15;
      if (prev && prev.dir === dir && now - prev.lastEventAt <= 500) {
        prev.lastEventAt = now;
        if (now - prev.lastSeekAt < 180) return;
        prev.lastSeekAt = now;
        const elapsed = now - prev.startedAt;
        step = elapsed >= 4500 ? 60 : elapsed >= 2000 ? 30 : 15;
      } else {
        seekStreakRef.current = { dir, startedAt: now, lastEventAt: now, lastSeekAt: now };
      }
      skip(dir * step);
    },
    [skip]
  );

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const graph = audioGraphRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    let nextVol = volume;
    if (!nextMuted && nextVol === 0) {
      nextVol = 0.2;
      setVolume(0.2);
    }
    if (graph) {
      graph.outputGain.gain.setTargetAtTime(
        nextMuted ? 0 : volumeToGain(nextVol),
        graph.ctx.currentTime,
        0.02
      );
    } else {
      v.muted = nextMuted;
      if (!nextMuted && v.volume === 0) {
        v.volume = nextVol;
      }
    }
    flashVolume();
  }, [flashVolume, isMuted, volume]);

  const toggleTracksPanel = useCallback(() => {
    syncNativeAudioTracks();
    setTracksPanelOpen((open) => {
      const next = !open;
      setEditingSubSize(false);
      setEditingSubPos(false);
      if (next) {
        setDrawerTab('audio');
        const idx = audioOptions.findIndex((o) => o.id === activeAudioId);
        setPanelIdx(idx >= 0 ? idx : 0);
      }
      return next;
    });
  }, [activeAudioId, audioOptions, syncNativeAudioTracks]);

  const handleBack = useCallback(async () => {
    await persistProgress();
    onBack();
  }, [onBack, persistProgress]);

  const handleNext = useCallback(async () => {
    if (!onNextEpisode) return;
    await persistProgress();
    onNextEpisode();
  }, [onNextEpisode, persistProgress]);

  const actionRef = useRef({
    tracksPanelOpen,
    editingSubSize,
    editingSubPos,
    drawerTab,
    panelIdx,
    audioOptions,
    subtitleOptions,
    volume,
    togglePlay,
    skip,
    skipHold,
    applyVolume,
    toggleMute,
    toggleBalanceAudio,
    toggleTracksPanel,
    selectAudioTrack,
    selectSubtitleTrack,
    selectStyleItem,
    selectAspectMode,
    stepSubFontSize,
    stepSubPos,
    resetSubPos,
    getTabLength,
    handleNext,
    handleBack,
    onNextEpisode,
  });
  actionRef.current = {
    tracksPanelOpen,
    editingSubSize,
    editingSubPos,
    drawerTab,
    panelIdx,
    audioOptions,
    subtitleOptions,
    volume,
    togglePlay,
    skip,
    skipHold,
    applyVolume,
    toggleMute,
    toggleBalanceAudio,
    toggleTracksPanel,
    selectAudioTrack,
    selectSubtitleTrack,
    selectStyleItem,
    selectAspectMode,
    stepSubFontSize,
    stepSubPos,
    resetSubPos,
    getTabLength,
    handleNext,
    handleBack,
    onNextEpisode,
  };

  useEffect(() => {
    if (!navHandlerRef) return;
    navHandlerRef.current = (action: string) => {
      const a = actionRef.current;

      if (a.tracksPanelOpen) {
        if (a.editingSubPos) {
          if (action === 'up') {
            a.stepSubPos(0, SUB_POS_STEP);
            return;
          }
          if (action === 'down') {
            a.stepSubPos(0, -SUB_POS_STEP);
            return;
          }
          if (action === 'left') {
            a.stepSubPos(-SUB_POS_STEP, 0);
            return;
          }
          if (action === 'right') {
            a.stepSubPos(SUB_POS_STEP, 0);
            return;
          }
          if (action === 'edit') {
            a.resetSubPos();
            return;
          }
          if (action === 'confirm' || action === 'back') {
            setEditingSubPos(false);
            return;
          }
          if (action === 'metadata') {
            setEditingSubPos(false);
            setTracksPanelOpen(false);
            return;
          }
          return;
        }
        if (a.editingSubSize) {
          if (action === 'up' || action === 'right') {
            a.stepSubFontSize(SUB_FONT_STEP);
            return;
          }
          if (action === 'down' || action === 'left') {
            a.stepSubFontSize(-SUB_FONT_STEP);
            return;
          }
          if (action === 'confirm' || action === 'back') {
            setEditingSubSize(false);
            return;
          }
          if (action === 'metadata') {
            setEditingSubSize(false);
            setTracksPanelOpen(false);
            return;
          }
          return;
        }
        if (action === 'back' || action === 'metadata') {
          setEditingSubSize(false);
          setEditingSubPos(false);
          setTracksPanelOpen(false);
          return;
        }
        if (action === 'left' || action === 'prev_tab') {
          const curIdx = DRAWER_TABS.findIndex((t) => t.id === a.drawerTab);
          const nextTab = DRAWER_TABS[(curIdx - 1 + DRAWER_TABS.length) % DRAWER_TABS.length].id;
          setEditingSubSize(false);
          setEditingSubPos(false);
          setDrawerTab(nextTab);
          setPanelIdx(0);
          return;
        }
        if (action === 'right' || action === 'next_tab') {
          const curIdx = DRAWER_TABS.findIndex((t) => t.id === a.drawerTab);
          const nextTab = DRAWER_TABS[(curIdx + 1) % DRAWER_TABS.length].id;
          setEditingSubSize(false);
          setEditingSubPos(false);
          setDrawerTab(nextTab);
          setPanelIdx(0);
          return;
        }
        const len = a.getTabLength(a.drawerTab);
        if (action === 'up' && len > 0) {
          setPanelIdx((i) => Math.max(0, i - 1));
          return;
        }
        if (action === 'down' && len > 0) {
          setPanelIdx((i) => Math.min(len - 1, i + 1));
          return;
        }
        if (action === 'confirm') {
          if (a.drawerTab === 'audio') {
            if (a.panelIdx < a.audioOptions.length && a.audioOptions[a.panelIdx]) {
              a.selectAudioTrack(a.audioOptions[a.panelIdx]);
            } else if (a.panelIdx === a.audioOptions.length) {
              a.toggleBalanceAudio();
            }
          } else if (a.drawerTab === 'subtitles' && a.subtitleOptions[a.panelIdx]) {
            a.selectSubtitleTrack(a.subtitleOptions[a.panelIdx]);
          } else if (a.drawerTab === 'style' && STYLE_ITEMS[a.panelIdx]) {
            a.selectStyleItem(STYLE_ITEMS[a.panelIdx]);
          } else if (a.drawerTab === 'screen' && ASPECT_OPTIONS[a.panelIdx]) {
            a.selectAspectMode(ASPECT_OPTIONS[a.panelIdx]);
          }
          return;
        }
        return;
      }

      switch (action) {
        case 'confirm':
          a.togglePlay();
          break;
        case 'left':
          a.skipHold(-1);
          break;
        case 'right':
          a.skipHold(1);
          break;
        case 'up':
          a.applyVolume(a.volume + 0.05);
          break;
        case 'down':
          a.applyVolume(a.volume - 0.05);
          break;
        case 'edit':
          a.toggleMute();
          break;
        case 'metadata':
          a.toggleTracksPanel();
          break;
        case 'next_tab':
          if (a.onNextEpisode) void a.handleNext();
          break;
        case 'back':
          void a.handleBack();
          break;
      }
    };
    return () => {
      navHandlerRef.current = null;
    };
  }, [navHandlerRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        e.stopPropagation();
        togglePlay();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        e.stopPropagation();
        toggleMute();
      } else if (e.key === 'c' || e.key === 'C' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        e.stopPropagation();
        toggleTracksPanel();
      } else if (e.key === 'n' || e.key === 'N') {
        if (onNextEpisode) {
          e.preventDefault();
          e.stopPropagation();
          void handleNext();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [handleNext, onNextEpisode, toggleMute, togglePlay, toggleTracksPanel]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const resLabel = formatResolution(probe?.videoHeight, probe?.videoWidth);
  const qualityBadge = [resLabel, probe?.videoCodec].filter(Boolean).join(' · ');
  const effectiveShowControls = showControls && !editingSubPos;
  const isStylePreview = tracksPanelOpen && drawerTab === 'style';
  const overlayLines =
    activeSubTrack && activeCueLines.length > 0
      ? activeCueLines
      : isStylePreview
      ? ['Exemplo de legenda na tela', 'Ajuste o tamanho e o fundo em tempo real.']
      : [];
  const showSubLoadingInPlace = Boolean(
    loadingSub && activeSubTrack && activeCueLines.length === 0 && !isStylePreview
  );

  return (
    <div
      className={`opm-player ${effectiveShowControls ? 'controls-visible' : 'controls-hidden'}`}
      onMouseMove={revealControls}
      onWheel={(e) => {
        if (tracksPanelOpen || Math.abs(e.deltaY) < 1) return;
        applyVolume(volume + (e.deltaY < 0 ? 0.05 : -0.05));
      }}
      onClick={() => {
        if (tracksPanelOpen) {
          setEditingSubSize(false);
          setEditingSubPos(false);
          setTracksPanelOpen(false);
        } else {
          togglePlay();
        }
      }}
    >
      <video
        ref={videoRef}
        className={`opm-player-video opm-aspect-${aspectMode}`}
        crossOrigin="anonymous"
        playsInline
        autoPlay
        onLoadedMetadata={() => {
          const v = videoRef.current;
          if (!v) return;
          setDuration(v.duration || 0);
          if (!transcodeAudio && resumeTimeRef.current > 5 && resumeTimeRef.current < (v.duration || 0) - 5) {
            v.currentTime = resumeTimeRef.current;
            setCurrentTime(resumeTimeRef.current);
            lastSavedRef.current = resumeTimeRef.current;
          }
          syncNativeAudioTracks();
          if (v.textTracks) {
            for (let i = 0; i < v.textTracks.length; i++) {
              v.textTracks[i].mode = activeSubTrack ? 'hidden' : 'disabled';
            }
          }
          if (activeSubTrack) syncActiveCues();
        }}
        onTimeUpdate={() => {
          const v = videoRef.current;
          if (!v) return;
          const displayTime = transcodeAudio ? transcodeAudio.start + v.currentTime : v.currentTime;
          setCurrentTime(displayTime);
          if (activeSubTrack) syncActiveCues();
          if (v.duration > 0 && Math.abs(displayTime - lastSavedRef.current) >= 10) {
            lastSavedRef.current = displayTime;
            void persistProgress(displayTime, v.duration);
          }
        }}
        onPlay={() => {
          setIsPlaying(true);
          if (audioGraphRef.current?.ctx.state === 'suspended') {
            void audioGraphRef.current.ctx.resume().catch(() => {});
          }
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          const dur = videoRef.current?.duration || duration;
          if (dur > 0) void persistProgress(dur, dur);
        }}
        onError={() => {
          // If a patched MKV audio track failed (e.g. EAC3/AC3/DTS) and ffmpeg is available, retry cleanly.
          if (
            selectedAudioTrackNum &&
            !transcodeAudio &&
            !triedFfmpegFallbackRef.current &&
            probe?.ffmpegAvailable
          ) {
            const chosen = probe.audioTracks?.find((t) => t.trackNumber === selectedAudioTrackNum);
            if (chosen) {
              triedFfmpegFallbackRef.current = true;
              setTranscodeAudio({
                audioIdx: chosen.audioIndex,
                start: Math.max(0, resumeTimeRef.current),
              });
              showOsd(`Convertendo áudio (${chosen.codec}) via FFmpeg...`);
              return;
            }
          }
          setVideoError(
            !streamBaseUrl
              ? 'Servidor local de streaming indisponível. Reabra o Media Pixel.'
              : selectedAudioTrackNum
              ? 'O WebView2 não conseguiu decodificar o codec desta faixa de áudio. Instale o FFmpeg para converter apenas o áudio em tempo real (mantendo 100% da qualidade de vídeo).'
              : 'Não foi possível reproduzir este arquivo de vídeo (formato/codec não suportado pelo WebView2).'
          );
        }}
      >
        {activeSubTrack && activeSubUrl && (
          <track
            key={activeSubUrl}
            default
            kind="subtitles"
            src={activeSubUrl}
            srcLang={activeSubTrack.language}
            label={activeSubTrack.label}
            onLoad={(e) => {
              setLoadingSub(false);
              const track = e.currentTarget.track;
              if (track) {
                track.mode = 'hidden';
                const lines = extractActiveCueLines(track);
                setActiveCueLines(lines);
              }
              showOsd(`Legenda: ${activeSubTrack.label}`);
            }}
            onError={() => {
              setLoadingSub(false);
              setActiveCueLines([]);
              showOsd('Erro ao carregar legenda');
            }}
          />
        )}
      </video>

      {(overlayLines.length > 0 || showSubLoadingInPlace) && (
        <div
          className={`opm-sub-overlay is-bg-${subBg}`}
          style={{
            fontSize: `${subFontSize}px`,
            left: `calc(50% + ${subPosX}%)`,
            bottom:
              effectiveShowControls && !tracksPanelOpen
                ? `max(${subPosY}%, 138px)`
                : `${subPosY}%`,
          }}
          aria-live="polite"
        >
          {overlayLines.length > 0 ? (
            overlayLines.map((line, i) => (
              <span key={i} className="opm-sub-line">
                {line}
              </span>
            ))
          ) : (
            <span className="opm-sub-loading-pill">
              <span className="opm-sub-loading-dot" />
              Extraindo legenda...
            </span>
          )}
        </div>
      )}

      {osdText && <div className="opm-player-osd">{osdText}</div>}

      {tracksPanelOpen && (
        <aside
          className="opm-tracks-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Opções do Player"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="opm-tracks-head">
            <h3>Opções do Player</h3>
            <button
              type="button"
              className="opm-player-btn"
              onClick={() => {
                setEditingSubSize(false);
                setEditingSubPos(false);
                setTracksPanelOpen(false);
              }}
            >
              Fechar
            </button>
          </div>

          <div className="opm-drawer-tabs" role="tablist" aria-label="Categorias de opções">
            {DRAWER_TABS.map((tab) => {
              const active = drawerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`opm-drawer-tab ${active ? 'active' : ''}`}
                  onClick={() => {
                    setEditingSubSize(false);
                    setEditingSubPos(false);
                    setDrawerTab(tab.id);
                    setPanelIdx(0);
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="opm-drawer-body">
            {drawerTab === 'audio' && (
              <div className="opm-tracks-col">
                <div className="opm-drawer-group-label">Faixas de áudio</div>
                {audioOptions.map((opt, idx) => {
                  const focused = panelIdx === idx;
                  const active = activeAudioId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`opm-track-item ${focused ? 'is-focused' : ''} ${
                        active ? 'is-active' : ''
                      }`}
                      onMouseEnter={() => setPanelIdx(idx)}
                      onClick={() => selectAudioTrack(opt)}
                    >
                      <span>{opt.label}</span>
                      {active && <span className="opm-track-check">✓</span>}
                    </button>
                  );
                })}

                <div className="opm-drawer-group-label">Processamento</div>
                <button
                  type="button"
                  className={`opm-track-item ${
                    panelIdx === audioOptions.length ? 'is-focused' : ''
                  } ${balanceAudio ? 'is-active' : ''}`}
                  onMouseEnter={() => setPanelIdx(audioOptions.length)}
                  onClick={toggleBalanceAudio}
                >
                  <span className="opm-track-text">
                    <span>Balancear áudio</span>
                    <small>Aumenta diálogos baixos e segura explosões</small>
                  </span>
                  <span className={`opm-toggle-pill ${balanceAudio ? 'is-on' : ''}`}>
                    {balanceAudio ? 'Ligado ✓' : 'Desligado'}
                  </span>
                </button>
              </div>
            )}

            {drawerTab === 'subtitles' && (
              <div className="opm-tracks-col">
                {loadingSub && (
                  <p className="opm-drawer-hint">Extraindo legenda embutida...</p>
                )}
                {subtitleOptions.map((opt, idx) => {
                  const focused = panelIdx === idx;
                  const active = activeSubId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`opm-track-item ${focused ? 'is-focused' : ''} ${
                        active ? 'is-active' : ''
                      }`}
                      onMouseEnter={() => setPanelIdx(idx)}
                      onClick={() => selectSubtitleTrack(opt)}
                    >
                      <span>{opt.label}</span>
                      {active && <span className="opm-track-check">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {drawerTab === 'style' && (
              <div className="opm-tracks-col">
                <div className="opm-drawer-group-label">Tamanho</div>
                {SUB_SIZE_PRESETS.map((opt, idx) => {
                  const focused = panelIdx === idx;
                  const active = subFontSize === opt.px;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`opm-track-item ${focused ? 'is-focused' : ''} ${
                        active ? 'is-active' : ''
                      }`}
                      onMouseEnter={() => {
                        if (!editingSubSize && !editingSubPos) setPanelIdx(idx);
                      }}
                      onClick={() => selectStyleItem({ kind: 'size', ...opt })}
                    >
                      <span className="opm-track-text">
                        <span>{opt.label}</span>
                        <small>{opt.hint}</small>
                      </span>
                      {active && <span className="opm-track-check">✓</span>}
                    </button>
                  );
                })}

                <div
                  role="button"
                  tabIndex={0}
                  className={`opm-track-item ${panelIdx === SUB_SIZE_PRESETS.length ? 'is-focused' : ''} ${
                    editingSubSize ? 'is-editing' : ''
                  }`}
                  onMouseEnter={() => {
                    if (!editingSubSize && !editingSubPos) setPanelIdx(SUB_SIZE_PRESETS.length);
                  }}
                  onClick={() => selectStyleItem({ kind: 'custom_size', id: 'custom', label: 'Personalizado' })}
                >
                  <span className="opm-track-text">
                    <span>Personalizado</span>
                    <small>
                      {editingSubSize
                        ? 'Segure ↑ / ↓ para ajustar · ✕ confirmar'
                        : 'Aperte ✕ e segure ↑ / ↓ para ajustar'}
                    </small>
                  </span>
                  <div className="opm-size-stepper" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="opm-step-btn"
                      aria-label="Diminuir tamanho da legenda"
                      onClick={() => stepSubFontSize(-SUB_FONT_STEP)}
                    >
                      −
                    </button>
                    <span className="opm-size-val">{subFontSize}px</span>
                    <button
                      type="button"
                      className="opm-step-btn"
                      aria-label="Aumentar tamanho da legenda"
                      onClick={() => stepSubFontSize(SUB_FONT_STEP)}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="opm-drawer-group-label">Posição</div>
                <div
                  role="button"
                  tabIndex={0}
                  className={`opm-track-item opm-pos-row ${
                    panelIdx === SUB_SIZE_PRESETS.length + 1 ? 'is-focused' : ''
                  } ${editingSubPos ? 'is-editing' : ''}`}
                  onMouseEnter={() => {
                    if (!editingSubSize && !editingSubPos) setPanelIdx(SUB_SIZE_PRESETS.length + 1);
                  }}
                  onClick={() => selectStyleItem({ kind: 'position', id: 'position', label: 'Posição (X / Y)' })}
                >
                  <div className="opm-pos-head">
                    <span className="opm-track-text">
                      <span>Posição (X / Y)</span>
                      <small>
                        {editingSubPos
                          ? 'Use ↑↓←→ para mover · □ resetar · ✕ concluir'
                          : 'Aperte ✕ e mova com as setas'}
                      </small>
                    </span>
                    <span className="opm-pos-readout">
                      X {subPosX}% · Y {subPosY}%
                    </span>
                  </div>
                  <div className="opm-pos-controls" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="opm-step-btn"
                      aria-label="Mover legenda para a esquerda"
                      onClick={() => stepSubPos(-SUB_POS_STEP, 0)}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      className="opm-step-btn"
                      aria-label="Mover legenda para cima"
                      onClick={() => stepSubPos(0, SUB_POS_STEP)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="opm-step-btn"
                      aria-label="Mover legenda para baixo"
                      onClick={() => stepSubPos(0, -SUB_POS_STEP)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="opm-step-btn"
                      aria-label="Mover legenda para a direita"
                      onClick={() => stepSubPos(SUB_POS_STEP, 0)}
                    >
                      →
                    </button>
                    <button
                      type="button"
                      className="opm-step-btn"
                      aria-label="Centralizar legenda"
                      title="Centralizar"
                      onClick={resetSubPos}
                    >
                      ↺
                    </button>
                  </div>
                </div>

                <div className="opm-drawer-group-label">Fundo</div>
                {SUB_BG_OPTIONS.map((opt, i) => {
                  const idx = SUB_SIZE_PRESETS.length + 2 + i;
                  const focused = panelIdx === idx;
                  const active = subBg === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`opm-track-item ${focused ? 'is-focused' : ''} ${
                        active ? 'is-active' : ''
                      }`}
                      onMouseEnter={() => {
                        if (!editingSubSize && !editingSubPos) setPanelIdx(idx);
                      }}
                      onClick={() => selectStyleItem({ kind: 'bg', ...opt })}
                    >
                      <span className="opm-track-text">
                        <span>{opt.label}</span>
                        <small>{opt.hint}</small>
                      </span>
                      {active && <span className="opm-track-check">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {drawerTab === 'screen' && (
              <div className="opm-tracks-col">
                <div className="opm-drawer-group-label">Proporção de tela</div>
                {ASPECT_OPTIONS.map((opt, idx) => {
                  const focused = panelIdx === idx;
                  const active = aspectMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`opm-track-item ${focused ? 'is-focused' : ''} ${
                        active ? 'is-active' : ''
                      }`}
                      onMouseEnter={() => setPanelIdx(idx)}
                      onClick={() => selectAspectMode(opt)}
                    >
                      <span className="opm-track-text">
                        <span>{opt.label}</span>
                        <small>{opt.hint}</small>
                      </span>
                      {active && <span className="opm-track-check">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="opm-player-prompts">
            {editingSubPos ? (
              <>
                <PromptItem mode={inputMode} action="dpad" label="Mover X / Y" />
                <PromptItem mode={inputMode} action="edit" label="Centralizar" />
                <PromptItem mode={inputMode} action="confirm" label="Concluir" />
              </>
            ) : editingSubSize ? (
              <>
                <PromptItem mode={inputMode} action="dpad" label="↑/↓ Ajustar tamanho" />
                <PromptItem mode={inputMode} action="confirm" label="Concluir" />
              </>
            ) : (
              <>
                <PromptItem mode={inputMode} action="dpad" label="Abas / Mover" />
                <PromptItem mode={inputMode} action="confirm" label="Aplicar" />
                <PromptItem mode={inputMode} action="back" label="Fechar" />
              </>
            )}
          </div>
        </aside>
      )}

      {videoError && (
        <div className="opm-player-error" onClick={(e) => e.stopPropagation()}>
          <p>{videoError}</p>
          <button
            type="button"
            className="opm-btn is-primary"
            onClick={() => {
              if (selectedAudioTrackNum) {
                setSelectedAudioTrackNum(null);
                setTranscodeAudio(null);
                setVideoError(null);
              } else {
                void handleBack();
              }
            }}
          >
            {selectedAudioTrackNum ? 'Voltar ao áudio padrão' : 'Voltar'}
          </button>
        </div>
      )}

      {showVolToast && (
        <div className={`opm-player-vol-toast ${!isMuted && volume > 1 ? 'is-boost' : ''}`}>
          <span>{isMuted || volume === 0 ? 'Mudo' : `Volume ${Math.round(volume * 100)}%`}</span>
          <div className="opm-vol-toast-bar" aria-hidden="true">
            <div
              className="opm-vol-toast-fill"
              style={{ width: `${isMuted ? 0 : Math.min(100, (volume / MAX_VOLUME) * 100)}%` }}
            />
            <span className="opm-vol-toast-mark" />
          </div>
        </div>
      )}

      <div className="opm-player-top" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="opm-player-back" onClick={() => void handleBack()}>
          ← Voltar
        </button>
        <div className="opm-player-meta">
          <div className="opm-player-title-row">
            <strong>{media.title}</strong>
            {qualityBadge && <span className="opm-quality-badge">{qualityBadge}</span>}
          </div>
          {media.subtitle && <span>{media.subtitle}</span>}
        </div>
      </div>

      <div className="opm-player-bottom" onClick={(e) => e.stopPropagation()}>
        <div
          className="opm-player-bar"
          onClick={(e) => {
            const v = videoRef.current;
            if (!v || !duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            v.currentTime = pct * duration;
            setCurrentTime(pct * duration);
          }}
        >
          <div className="opm-player-bar-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="opm-player-row">
          <div className="opm-player-controls">
            <button type="button" className="opm-player-btn" onClick={() => skip(-15)}>
              -15s
            </button>
            <button type="button" className="opm-player-btn is-main" onClick={togglePlay}>
              {isPlaying ? 'Pausar' : 'Reproduzir'}
            </button>
            <button type="button" className="opm-player-btn" onClick={() => skip(15)}>
              +15s
            </button>
            <button
              type="button"
              className={`opm-player-btn ${!isMuted && volume > 1 ? 'is-boost' : ''}`}
              onClick={toggleMute}
            >
              {isMuted || volume === 0 ? 'Sem som' : `${Math.round(volume * 100)}%`}
            </button>
            <input
              type="range"
              className={`opm-vol-slider ${!isMuted && volume > 1 ? 'is-boost' : ''}`}
              min={0}
              max={200}
              step={5}
              value={isMuted ? 0 : Math.round(volume * 100)}
              onChange={(e) => applyVolume(Number(e.target.value) / 100)}
              aria-label="Volume"
            />
            <button type="button" className="opm-player-btn" onClick={toggleTracksPanel}>
              Opções
            </button>
            <span className="opm-player-time">
              {formatClock(currentTime)} / {formatClock(duration)}
            </span>
          </div>

          {onNextEpisode && (
            <button type="button" className="opm-btn is-primary" onClick={() => void handleNext()}>
              Próximo{nextEpisodeLabel ? `: ${nextEpisodeLabel}` : ''}
            </button>
          )}
        </div>

        <div className="opm-player-prompts">
          <PromptItem mode={inputMode} action="confirm" label={isPlaying ? 'Pausar' : 'Reproduzir'} />
          <PromptItem mode={inputMode} action="dpad" label="±15s+ / Vol" />
          <PromptItem mode={inputMode} action="edit" label="Mudo" />
          <PromptItem mode={inputMode} action="metadata" label="Opções" />
          {onNextEpisode && <PromptItem mode={inputMode} action="next-tab" label="Próximo" />}
          <PromptItem mode={inputMode} action="back" label="Voltar" />
        </div>
      </div>
    </div>
  );
};
