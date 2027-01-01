import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CompletionStatus,
  Game,
  GameInput,
  InputMode,
  LaunchOption,
  SearchResult,
  SteamLocalAccount,
  SteamProfile,
  SteamSettings,
  SteamSyncOptions,
  SteamSyncProgress,
  SteamSyncSummary,
  StoreGame,
  StoreID,
  StoreImportResult,
} from '../types';
import { PromptItem } from './ButtonPrompt';
import { SteamModal } from './SteamModal';
import { StoreBrandIcon } from './StoreBrandIcon';
import { StoreSyncModal } from './StoreSyncModal';

type FocusRowId = 'pick-exe' | 'artwork' | 'name' | 'xinput' | 'advanced' | 'footer';
type AddModeTab = 'manual' | 'stores';
type ConnectStoreId = 'steam' | StoreID;

const STATUS_CHOICES: Array<{ value: CompletionStatus; label: string }> = [
  { value: '', label: 'Não iniciado' },
  { value: 'playing', label: 'Jogando' },
  { value: 'backlog', label: 'Na fila (Backlog)' },
  { value: 'completed', label: 'Zerado' },
  { value: 'beaten_100', label: 'Platinado' },
  { value: 'on_hold', label: 'Pausado' },
  { value: 'dropped', label: 'Abandonado' },
];

const CONNECT_STORES: Array<{ id: ConnectStoreId; label: string }> = [
  { id: 'steam', label: 'Steam' },
  { id: 'epic', label: 'Epic Games' },
  { id: 'gog', label: 'GOG' },
  { id: 'xbox', label: 'Xbox / Game Pass' },
  { id: 'ubisoft', label: 'Ubisoft' },
  { id: 'ea', label: 'EA App' },
];

export interface OnlinePreviewData {
  title?: string;
  coverUrl?: string;
  heroUrl?: string;
}

interface GameModalProps {
  isOpen: boolean;
  editingGame: Game | null;
  inputMode?: InputMode;
  isDesktopMode?: boolean;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onClose: () => void;
  onSave: (input: GameInput, id?: string, selectedAppId?: number) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onUninstall?: (id: string) => Promise<void>;
  onPickExecutable: () => Promise<string>;
  onPickCoverImage: () => Promise<string>;
  onSearchOnline?: (query: string) => Promise<SearchResult[]>;
  onPreviewOnline?: (appId: number) => Promise<OnlinePreviewData | null>;
  onApplyOnline?: (gameId: string, appId: number) => Promise<Game>;
  steamSettings?: SteamSettings;
  steamSyncProgress?: SteamSyncProgress | null;
  onDetectLocalSteamAccounts?: () => Promise<SteamLocalAccount[]>;
  onStartSteamLogin?: () => Promise<SteamProfile>;
  onCancelSteamLogin?: () => Promise<void>;
  onConnectSteamManual?: (identifier: string, apiKey: string) => Promise<SteamProfile>;
  onDisconnectSteam?: () => Promise<void>;
  onSyncSteam?: (opts: SteamSyncOptions) => Promise<SteamSyncSummary>;
  onScanStore?: (storeId: StoreID) => Promise<StoreGame[]>;
  onImportStoreGames?: (
    storeId: StoreID,
    games: StoreGame[],
    fetchMetadata: boolean
  ) => Promise<StoreImportResult>;
}

const GENERIC_EXE_NAME_RE =
  /^(game|launcher|start|play|client|app|bin|main|bootstrapper|setup|shipping|.*-win(32|64)-shipping)$/i;
const GENERIC_DIR_NAME_RE =
  /^(bin|binaries|win64|win32|game|games|x64|x86|shipping|release|build|dist|retail)$/i;
const REPACK_NOISE_RE =
  /\b(resynced|repack|fitgirl|dodi|elamigos|portable|codex|rune|skidrow|goldberg|tenoke|empress|gog|goty|remastered|definitive|deluxe|ultimate|complete|edition|crack|fix|update|v\d+(\.\d+)*|build\s*\d+)\b/gi;

function cleanNameSegment(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[_.]+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractExeAndFolderTitles(fullPath: string): { exeTitle: string; folderTitle: string } {
  const parts = fullPath.split(/[\\/]+/).filter(Boolean);
  if (parts.length === 0) return { exeTitle: '', folderTitle: '' };
  const rawFile = parts[parts.length - 1].replace(/\.exe$/i, '');
  const exeTitle = GENERIC_EXE_NAME_RE.test(rawFile.trim()) ? '' : cleanNameSegment(rawFile);

  let folderTitle = '';
  for (let i = parts.length - 2; i >= 0; i--) {
    const folder = parts[i].trim();
    if (!folder || /^[a-z]:$/i.test(folder) || GENERIC_DIR_NAME_RE.test(folder)) {
      continue;
    }
    const cleaned = cleanNameSegment(folder)
      .replace(REPACK_NOISE_RE, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 2) {
      folderTitle = cleaned;
      break;
    }
  }
  return { exeTitle, folderTitle };
}

function inferGameTitleFromPath(fullPath: string): string {
  const { exeTitle, folderTitle } = extractExeAndFolderTitles(fullPath);
  return exeTitle || folderTitle;
}

function formatCompactPlayTime(seconds?: number): string {
  if (!seconds || seconds < 60) return 'Menos de 1 min';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export const GameModal: React.FC<GameModalProps> = ({
  isOpen,
  editingGame,
  inputMode = 'keyboard',
  isDesktopMode = true,
  navHandlerRef,
  onClose,
  onSave,
  onDelete,
  onUninstall,
  onPickExecutable,
  onPickCoverImage,
  onSearchOnline,
  onPreviewOnline,
  onApplyOnline,
  steamSettings,
  steamSyncProgress,
  onDetectLocalSteamAccounts,
  onStartSteamLogin,
  onCancelSteamLogin,
  onConnectSteamManual,
  onDisconnectSteam,
  onSyncSteam,
  onScanStore,
  onImportStoreGames,
}) => {
  const isGamepadMode = inputMode !== 'keyboard';
  const [addMode, setAddMode] = useState<AddModeTab>('manual');
  const [selectedStore, setSelectedStore] = useState<ConnectStoreId>('steam');
  const [title, setTitle] = useState('');
  const [executablePath, setExecutablePath] = useState('');
  const [workingDir, setWorkingDir] = useState('');
  const [args, setArgs] = useState('');
  const [coverDataUrl, setCoverDataUrl] = useState('');
  const [heroDataUrl, setHeroDataUrl] = useState('');
  const [onlineCoverUrl, setOnlineCoverUrl] = useState('');
  const [onlineCoverFallback, setOnlineCoverFallback] = useState('');
  const [onlineHeroUrl, setOnlineHeroUrl] = useState('');
  const [coverImgBroken, setCoverImgBroken] = useState(false);
  const [heroImgBroken, setHeroImgBroken] = useState(false);
  const [emulateXInput, setEmulateXInput] = useState(true);
  const [completionStatus, setCompletionStatus] = useState<CompletionStatus>('');
  const [platform, setPlatform] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [emulatorId, setEmulatorId] = useState('');
  const [romPath, setRomPath] = useState('');
  const [launchOptions, setLaunchOptions] = useState<LaunchOption[]>([]);
  const [preLaunchScript, setPreLaunchScript] = useState('');
  const [postExitScript, setPostExitScript] = useState('');
  const [desktopSection, setDesktopSection] = useState<'general' | 'launch' | 'scripts'>('general');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [onlineOpen, setOnlineOpen] = useState(false);
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineResults, setOnlineResults] = useState<SearchResult[]>([]);
  const [onlineIndex, setOnlineIndex] = useState(0);
  const [applyingAppId, setApplyingAppId] = useState<number | null>(null);
  const [pendingAppId, setPendingAppId] = useState<number | null>(null);

  const [focusRow, setFocusRow] = useState<FocusRowId>('xinput');
  const [artBtnIdx, setArtBtnIdx] = useState(0);
  const [footerBtnIdx, setFooterBtnIdx] = useState(0);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const onlineItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const savingRef = useRef(false);

  const canSearchOnline = Boolean(onSearchOnline && (editingGame ? onApplyOnline : true));
  const hasStoreConnections = Boolean(
    onDetectLocalSteamAccounts || onScanStore
  );
  const isSteamGame =
    editingGame?.source === 'steam' ||
    executablePath.trim().toLowerCase().startsWith('steam://');

  useEffect(() => {
    if (!isOpen) return;
    setAddMode('manual');
    setSelectedStore('steam');
    setError('');
    setOnlineOpen(false);
    setOnlineResults([]);
    setOnlineLoading(false);
    setOnlineIndex(0);
    setApplyingAppId(null);
    setPendingAppId(null);
    setOnlineCoverFallback('');
    setCoverImgBroken(false);
    setHeroImgBroken(false);
    setConfirmDelete(false);
    setConfirmUninstall(false);
    setArtBtnIdx(0);

    if (editingGame) {
      setTitle(editingGame.title);
      setExecutablePath(editingGame.executablePath);
      setWorkingDir(editingGame.workingDir);
      setArgs(editingGame.args);
      setCoverDataUrl(editingGame.coverDataUrl || '');
      setHeroDataUrl(editingGame.heroDataUrl || '');
      setOnlineCoverUrl(editingGame.coverUrl || '');
      setOnlineHeroUrl(editingGame.heroUrl || '');
      setOnlineQuery(editingGame.title);
      setEmulateXInput(editingGame.emulateXInput);
      setCompletionStatus((editingGame.completionStatus as CompletionStatus) || '');
      setPlatform(editingGame.platform || '');
      setTags(Array.isArray(editingGame.tags) ? [...editingGame.tags] : []);
      setTagDraft('');
      setEmulatorId(editingGame.emulatorId || '');
      setRomPath(editingGame.romPath || '');
      setLaunchOptions(Array.isArray(editingGame.launchOptions) ? editingGame.launchOptions.map((o) => ({ ...o })) : []);
      setPreLaunchScript(editingGame.preLaunchScript || '');
      setPostExitScript(editingGame.postExitScript || '');
      setDesktopSection('general');
      setAdvancedOpen(false);
      setFocusRow('xinput');
      setFooterBtnIdx(onDelete && onUninstall ? 3 : onDelete || onUninstall ? 2 : 1);
    } else {
      setTitle('');
      setExecutablePath('');
      setWorkingDir('');
      setArgs('');
      setCoverDataUrl('');
      setHeroDataUrl('');
      setOnlineCoverUrl('');
      setOnlineHeroUrl('');
      setOnlineQuery('');
      setEmulateXInput(true);
      setCompletionStatus('');
      setPlatform('');
      setTags([]);
      setTagDraft('');
      setEmulatorId('');
      setRomPath('');
      setLaunchOptions([]);
      setPreLaunchScript('');
      setPostExitScript('');
      setDesktopSection('general');
      setAdvancedOpen(false);
      setFocusRow('pick-exe');
      setFooterBtnIdx(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingGame?.id]);

  useEffect(() => {
    if (!onlineOpen) return;
    const el = onlineItemRefs.current[onlineIndex];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [onlineOpen, onlineIndex]);

  useEffect(() => {
    setCoverImgBroken(false);
  }, [coverDataUrl, onlineCoverUrl]);

  useEffect(() => {
    setHeroImgBroken(false);
  }, [heroDataUrl, onlineHeroUrl]);

  const previewSeqRef = useRef(0);

  const applySteamPreview = useCallback(
    async (item: SearchResult) => {
      const seq = ++previewSeqRef.current;
      const tiny = item.tinyImage || '';
      const headerFallback = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.appId}/header.jpg`;
      setPendingAppId(item.appId);
      setTitle(item.name);
      setCoverDataUrl('');
      setHeroDataUrl('');
      setOnlineCoverFallback(tiny || headerFallback);
      setOnlineCoverUrl(tiny || headerFallback);
      setOnlineHeroUrl(headerFallback || tiny);
      setCoverImgBroken(false);
      setHeroImgBroken(false);

      if (onPreviewOnline) {
        try {
          const meta = await onPreviewOnline(item.appId);
          if (previewSeqRef.current !== seq || !meta) return;
          if (meta.title) setTitle(meta.title);
          if (meta.coverUrl) {
            setOnlineCoverUrl(meta.coverUrl);
            setCoverImgBroken(false);
          }
          if (meta.heroUrl || meta.coverUrl) {
            setOnlineHeroUrl(meta.heroUrl || meta.coverUrl || headerFallback);
            setHeroImgBroken(false);
          }
        } catch {
          // Keep tiny/header preview if details request fails.
        }
      }
    },
    [onPreviewOnline]
  );

  const handlePickExe = useCallback(async () => {
    try {
      const selected = await onPickExecutable();
      if (!selected) return;
      setExecutablePath(selected);
      const dirIdx = Math.max(selected.lastIndexOf('\\'), selected.lastIndexOf('/'));
      const inferredDir = dirIdx > 0 ? selected.slice(0, dirIdx) : '';
      if (inferredDir) {
        setWorkingDir((prev) => (!editingGame || !prev.trim() ? inferredDir : prev));
      }
      const { exeTitle, folderTitle } = extractExeAndFolderTitles(selected);
      const primaryTitle = inferGameTitleFromPath(selected);
      const shouldAutoSearch = Boolean(!editingGame && (exeTitle || folderTitle));
      if (primaryTitle) {
        setTitle((prev) => (!editingGame || !prev.trim() ? primaryTitle : prev));
        setOnlineQuery(primaryTitle);
      }
      if (shouldAutoSearch && onSearchOnline) {
        setError('');
        setOnlineOpen(true);
        setOnlineLoading(true);
        setOnlineIndex(0);
        try {
          const candidates: string[] = [];
          if (exeTitle) candidates.push(exeTitle);
          if (folderTitle && folderTitle.toLowerCase() !== exeTitle.toLowerCase()) {
            candidates.push(folderTitle);
          }
          const folderWords = folderTitle.split(/\s+/).filter(Boolean);
          if (folderWords.length > 3) {
            candidates.push(folderWords.slice(0, 3).join(' '));
          }

          let hits: SearchResult[] = [];
          let matchedQuery = primaryTitle;
          for (const q of candidates) {
            const found = (await onSearchOnline(q)) || [];
            if (found.length > 0) {
              hits = found;
              matchedQuery = q;
              break;
            }
          }
          setOnlineQuery(matchedQuery);
          setOnlineResults(hits);
          if (hits.length > 0) {
            await applySteamPreview(hits[0]);
          } else if (folderTitle) {
            setTitle(folderTitle);
            setOnlineQuery(folderTitle);
          }
        } catch (searchErr) {
          setError(String(searchErr));
        } finally {
          setOnlineLoading(false);
        }
      }
    } catch (err) {
      setError(String(err));
    }
  }, [onPickExecutable, editingGame, onSearchOnline, applySteamPreview]);

  const handlePickCover = useCallback(async () => {
    try {
      const dataUrl = await onPickCoverImage();
      if (dataUrl) setCoverDataUrl(dataUrl);
    } catch (err) {
      setError(String(err));
    }
  }, [onPickCoverImage]);

  const handlePickHero = useCallback(async () => {
    try {
      const dataUrl = await onPickCoverImage();
      if (dataUrl) setHeroDataUrl(dataUrl);
    } catch (err) {
      setError(String(err));
    }
  }, [onPickCoverImage]);

  const runOnlineSearch = useCallback(
    async (queryText: string) => {
      if (!onSearchOnline) return;
      const q = queryText.trim();
      if (!q) return;
      setError('');
      setOnlineLoading(true);
      setOnlineIndex(0);
      try {
        const hits = await onSearchOnline(q);
        setOnlineResults(hits || []);
      } catch (err) {
        setError(String(err));
      } finally {
        setOnlineLoading(false);
      }
    },
    [onSearchOnline]
  );

  const handleToggleOnline = useCallback(() => {
    setOnlineOpen((prev) => {
      const next = !prev;
      if (next) {
        const initialQ = (onlineQuery || title).trim();
        setOnlineQuery(initialQ);
        if (initialQ) {
          runOnlineSearch(initialQ);
        }
      }
      return next;
    });
  }, [onlineQuery, title, runOnlineSearch]);

  const handleApplyOnlineResult = useCallback(
    async (item: SearchResult) => {
      if (applyingAppId !== null) return;
      if (!editingGame || !onApplyOnline) {
        await applySteamPreview(item);
        setOnlineOpen(false);
        return;
      }
      setError('');
      setApplyingAppId(item.appId);
      try {
        const updated = await onApplyOnline(editingGame.id, item.appId);
        setTitle(updated.title);
        setOnlineCoverUrl(updated.coverUrl || '');
        setOnlineHeroUrl(updated.heroUrl || '');
        setCoverDataUrl('');
        setHeroDataUrl('');
        setOnlineOpen(false);
      } catch (err) {
        setError(String(err));
      } finally {
        setApplyingAppId(null);
      }
    },
    [editingGame, onApplyOnline, applyingAppId, applySteamPreview]
  );

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    setError('');
    if (!executablePath.trim()) {
      setError('Selecione o executável (.exe) do jogo.');
      if (editingGame) setAdvancedOpen(true);
      setFocusRow('pick-exe');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave(
        {
          title: title.trim(),
          executablePath: executablePath.trim(),
          workingDir: workingDir.trim(),
          args: args.trim(),
          coverDataUrl,
          heroDataUrl,
          emulateXInput,
          completionStatus,
          platform: platform.trim(),
          tags,
          emulatorId,
          romPath,
          launchOptions: launchOptions.filter((o) => o.name.trim() !== ''),
          preLaunchScript: preLaunchScript.trim(),
          postExitScript: postExitScript.trim(),
        },
        editingGame?.id,
        pendingAppId ?? undefined
      );
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [
    executablePath,
    title,
    workingDir,
    args,
    coverDataUrl,
    heroDataUrl,
    emulateXInput,
    completionStatus,
    platform,
    tags,
    emulatorId,
    romPath,
    launchOptions,
    preLaunchScript,
    postExitScript,
    editingGame,
    pendingAppId,
    onSave,
    onClose,
  ]);

  const handleDelete = useCallback(async () => {
    if (!editingGame || !onDelete || savingRef.current) return;
    if (!confirmDelete) {
      setConfirmUninstall(false);
      setConfirmDelete(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await onDelete(editingGame.id);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [editingGame, onDelete, confirmDelete, onClose]);

  const handleUninstall = useCallback(async () => {
    if (!editingGame || !onUninstall || savingRef.current) return;
    if (!confirmUninstall) {
      setConfirmDelete(false);
      setConfirmUninstall(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await onUninstall(editingGame.id);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [editingGame, onUninstall, confirmUninstall, onClose]);

  const hasCustomArt = Boolean(coverDataUrl || heroDataUrl);

  const artworkButtons = useMemo(() => {
    const btns: Array<{ id: string; label: string; primary?: boolean; onSelect: () => void }> = [];
    if (canSearchOnline) {
      btns.push({
        id: 'online',
        label: onlineOpen ? 'Fechar busca' : 'Buscar na Steam (PT-BR)',
        primary: onlineOpen,
        onSelect: handleToggleOnline,
      });
    }
    btns.push({
      id: 'cover',
      label: 'Capa do PC',
      onSelect: handlePickCover,
    });
    btns.push({
      id: 'hero',
      label: 'Banner do PC',
      onSelect: handlePickHero,
    });
    if (hasCustomArt && (onlineCoverUrl || onlineHeroUrl)) {
      btns.push({
        id: 'reset',
        label: 'Restaurar Steam',
        onSelect: () => {
          setCoverDataUrl('');
          setHeroDataUrl('');
        },
      });
    }
    return btns;
  }, [
    canSearchOnline,
    onlineOpen,
    handleToggleOnline,
    handlePickCover,
    handlePickHero,
    hasCustomArt,
    onlineCoverUrl,
    onlineHeroUrl,
  ]);

  const footerButtons = useMemo(() => {
    const btns: Array<{
      id: string;
      label: string;
      kind: 'danger' | 'ghost' | 'primary';
      onSelect: () => void;
    }> = [];
    if (editingGame && onDelete) {
      btns.push({
        id: 'delete',
        label: confirmDelete ? 'Confirmar remoção?' : 'Remover da lista',
        kind: 'danger',
        onSelect: handleDelete,
      });
    }
    if (editingGame && onUninstall) {
      btns.push({
        id: 'uninstall',
        label: confirmUninstall ? 'Confirmar desinstalação?' : 'Desinstalar',
        kind: 'danger',
        onSelect: handleUninstall,
      });
    }
    btns.push({
      id: 'cancel',
      label: 'Cancelar',
      kind: 'ghost',
      onSelect: onClose,
    });
    btns.push({
      id: 'save',
      label: saving ? 'Salvando...' : editingGame ? 'Salvar' : 'Adicionar',
      kind: 'primary',
      onSelect: handleSave,
    });
    return btns;
  }, [editingGame, onDelete, onUninstall, confirmDelete, confirmUninstall, handleDelete, handleUninstall, onClose, saving, handleSave]);

  const visibleRows = useMemo<FocusRowId[]>(() => {
    if (!editingGame) {
      return ['pick-exe', 'artwork', 'name', 'xinput', 'advanced', 'footer'];
    }
    const rows: FocusRowId[] = ['artwork', 'name', 'xinput', 'advanced'];
    if (advancedOpen) rows.push('pick-exe');
    rows.push('footer');
    return rows;
  }, [editingGame, advancedOpen]);

  useEffect(() => {
    if (!visibleRows.includes(focusRow)) {
      setFocusRow(visibleRows[0]);
    }
  }, [visibleRows, focusRow]);

  useEffect(() => {
    if (artBtnIdx >= artworkButtons.length) {
      setArtBtnIdx(Math.max(0, artworkButtons.length - 1));
    }
  }, [artBtnIdx, artworkButtons.length]);

  useEffect(() => {
    if (footerBtnIdx >= footerButtons.length) {
      setFooterBtnIdx(Math.max(0, footerButtons.length - 1));
    }
  }, [footerBtnIdx, footerButtons.length]);

  const navStateRef = useRef({
    visibleRows,
    focusRow,
    artBtnIdx,
    footerBtnIdx,
    artworkButtons,
    footerButtons,
    onlineOpen,
    onlineResults,
    onlineIndex,
    confirmDelete,
    confirmUninstall,
    onClose,
    handlePickExe,
    handleApplyOnlineResult,
  });
  navStateRef.current = {
    visibleRows,
    focusRow,
    artBtnIdx,
    footerBtnIdx,
    artworkButtons,
    footerButtons,
    onlineOpen,
    onlineResults,
    onlineIndex,
    confirmDelete,
    confirmUninstall,
    onClose,
    handlePickExe,
    handleApplyOnlineResult,
  };

  useEffect(() => {
    if (!isOpen || !navHandlerRef) return;

    navHandlerRef.current = (action: string) => {
      const st = navStateRef.current;

      if (st.onlineOpen) {
        if (action === 'back') {
          setOnlineOpen(false);
          setFocusRow('artwork');
          return;
        }
        if (st.onlineResults.length > 0) {
          if (action === 'down') {
            setOnlineIndex((i) => Math.min(st.onlineResults.length - 1, i + 1));
            return;
          }
          if (action === 'up') {
            setOnlineIndex((i) => Math.max(0, i - 1));
            return;
          }
          if (action === 'confirm') {
            const picked = st.onlineResults[st.onlineIndex];
            if (picked) st.handleApplyOnlineResult(picked);
            return;
          }
        }
        return;
      }

      if (action === 'back') {
        if (st.confirmDelete || st.confirmUninstall) {
          setConfirmDelete(false);
          setConfirmUninstall(false);
          return;
        }
        st.onClose();
        return;
      }

      const rowIdx = Math.max(0, st.visibleRows.indexOf(st.focusRow));
      if (action === 'down') {
        const nextRow = st.visibleRows[(rowIdx + 1) % st.visibleRows.length];
        if (nextRow !== 'footer' && (st.confirmDelete || st.confirmUninstall)) {
          setConfirmDelete(false);
          setConfirmUninstall(false);
        }
        setFocusRow(nextRow);
        return;
      }
      if (action === 'up') {
        const prevRow =
          st.visibleRows[(rowIdx - 1 + st.visibleRows.length) % st.visibleRows.length];
        if (prevRow !== 'footer' && (st.confirmDelete || st.confirmUninstall)) {
          setConfirmDelete(false);
          setConfirmUninstall(false);
        }
        setFocusRow(prevRow);
        return;
      }

      if (st.focusRow === 'xinput') {
        if (action === 'confirm' || action === 'left' || action === 'right') {
          setEmulateXInput((v) => !v);
        }
        return;
      }

      if (st.focusRow === 'artwork') {
        if (action === 'right') {
          setArtBtnIdx((i) => (i + 1) % st.artworkButtons.length);
        } else if (action === 'left') {
          setArtBtnIdx((i) => (i - 1 + st.artworkButtons.length) % st.artworkButtons.length);
        } else if (action === 'confirm') {
          st.artworkButtons[st.artBtnIdx]?.onSelect();
        }
        return;
      }

      if (st.focusRow === 'footer') {
        if (action === 'right') {
          setConfirmDelete(false);
          setConfirmUninstall(false);
          setFooterBtnIdx((i) => (i + 1) % st.footerButtons.length);
        } else if (action === 'left') {
          setConfirmDelete(false);
          setConfirmUninstall(false);
          setFooterBtnIdx((i) => (i - 1 + st.footerButtons.length) % st.footerButtons.length);
        } else if (action === 'confirm') {
          st.footerButtons[st.footerBtnIdx]?.onSelect();
        }
        return;
      }

      if (action === 'confirm') {
        if (st.focusRow === 'name') {
          nameInputRef.current?.focus();
        } else if (st.focusRow === 'advanced') {
          setAdvancedOpen((v) => !v);
        } else if (st.focusRow === 'pick-exe') {
          st.handlePickExe();
        }
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [isOpen, navHandlerRef]);

  if (!isOpen) return null;

  const displayedCover = coverDataUrl || onlineCoverUrl;
  const displayedHero = heroDataUrl || onlineHeroUrl;
  const showingStoresTab = !editingGame && addMode === 'stores';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`modal game-modal-compact ${showingStoresTab ? 'is-stores-tab' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>{editingGame ? 'Editar jogo' : 'Adicionar jogo'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        {!editingGame && hasStoreConnections && (
          <div className="dm-tabs gm-mode-tabs" role="tablist" aria-label="Modo de adição">
            <button
              type="button"
              role="tab"
              aria-selected={addMode === 'manual'}
              className={addMode === 'manual' ? 'active' : ''}
              onClick={() => setAddMode('manual')}
            >
              Adicionar manualmente
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={addMode === 'stores'}
              className={addMode === 'stores' ? 'active' : ''}
              onClick={() => setAddMode('stores')}
            >
              Conectar lojas
            </button>
          </div>
        )}

        {showingStoresTab ? (
          <div className="modal-body gm-stores-body">
            <div className="gm-store-pills" role="tablist" aria-label="Escolher loja">
              {CONNECT_STORES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedStore === st.id}
                  className={`gm-store-pill ${selectedStore === st.id ? 'active' : ''}`}
                  onClick={() => setSelectedStore(st.id)}
                >
                  <StoreBrandIcon storeId={st.id} storeName={st.label} size={16} />
                  <span>{st.label}</span>
                </button>
              ))}
            </div>

            {selectedStore === 'steam' && steamSettings && onDetectLocalSteamAccounts && onStartSteamLogin && onCancelSteamLogin && onConnectSteamManual && onDisconnectSteam && onSyncSteam ? (
              <SteamModal
                isOpen={true}
                embedded={true}
                steamSettings={steamSettings}
                progress={steamSyncProgress || null}
                onClose={onClose}
                onDetectLocalAccounts={onDetectLocalSteamAccounts}
                onStartLogin={onStartSteamLogin}
                onCancelLogin={onCancelSteamLogin}
                onConnectManual={onConnectSteamManual}
                onDisconnect={onDisconnectSteam}
                onSync={onSyncSteam}
              />
            ) : selectedStore !== 'steam' && onScanStore && onImportStoreGames ? (
              <StoreSyncModal
                storeId={selectedStore}
                embedded={true}
                onClose={onClose}
                onScanStore={onScanStore}
                onImportGames={onImportStoreGames}
              />
            ) : (
              <div className="store-empty-box">
                <strong>Integração indisponível nesta sessão.</strong>
              </div>
            )}
          </div>
        ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
          className="modal-body gm-body"
        >
          {editingGame && (
            <div className="gm-summary">
              <div className="gm-summary-cover">
                {displayedCover ? (
                  <img src={displayedCover} alt={editingGame.title} />
                ) : (
                  <span>{(title || editingGame.title).slice(0, 2).toUpperCase()}</span>
                )}
              </div>
              <div className="gm-summary-info">
                <strong>{title || editingGame.title}</strong>
                <div className="gm-summary-pills">
                  <span className="gm-pill">
                    ⏱ {formatCompactPlayTime(editingGame.playTimeSeconds)}
                  </span>
                  {isSteamGame && <span className="gm-pill is-steam">Steam</span>}
                  {editingGame.achievementsTotal && editingGame.achievementsTotal > 0 ? (
                    <span className="gm-pill">
                      🏆 {editingGame.achievementsUnlocked || 0}/{editingGame.achievementsTotal}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {/* Row 1 (new game): Executable Path (.exe) */}
          {!editingGame && (
            <div className={`field gm-row ${isGamepadMode && focusRow === 'pick-exe' ? 'focused' : ''}`}>
              <span>Caminho do jogo (executável .exe)</span>
              <div className="input-row">
                <input
                  type="text"
                  value={executablePath}
                  onChange={(e) => setExecutablePath(e.target.value)}
                  placeholder="C:\Jogos\MeuJogo\game.exe"
                />
                <button
                  type="button"
                  className={`btn ${executablePath.trim() ? 'btn-secondary' : 'btn-primary'} ${
                    isGamepadMode && focusRow === 'pick-exe' ? 'gm-btn-focused' : ''
                  }`}
                  onClick={handlePickExe}
                >
                  Procurar
                </button>
              </div>
              <small style={{ color: 'var(--text-muted, #94a3b8)', fontSize: 12 }}>
                Ao escolher o .exe, buscamos o nome, a capa e o banner automaticamente.
              </small>
            </div>
          )}

          {/* Row 2: Buscar capa e banner */}
          <div className={`gm-art-card gm-row ${isGamepadMode && focusRow === 'artwork' ? 'focused' : ''}`}>
            <span className="gm-field-label">Buscar capa e banner</span>
            <div className="gm-art-previews">
              <div className="cover-preview gm-mini-cover">
                {displayedCover && !coverImgBroken ? (
                  <img
                    src={displayedCover}
                    alt="Prévia da capa"
                    onError={() => {
                      if (!coverDataUrl && onlineCoverFallback && onlineCoverUrl !== onlineCoverFallback) {
                        setOnlineCoverUrl(onlineCoverFallback);
                      } else {
                        setCoverImgBroken(true);
                      }
                    }}
                  />
                ) : (
                  <span>Capa</span>
                )}
              </div>
              <div className="hero-preview gm-mini-hero">
                {displayedHero && !heroImgBroken ? (
                  <img
                    src={displayedHero}
                    alt="Prévia do banner"
                    onError={() => {
                      if (!heroDataUrl && onlineCoverFallback && onlineHeroUrl !== onlineCoverFallback) {
                        setOnlineHeroUrl(onlineCoverFallback);
                      } else {
                        setHeroImgBroken(true);
                      }
                    }}
                  />
                ) : (
                  <span>Banner</span>
                )}
              </div>
            </div>

            <div className="gm-art-buttons">
              {artworkButtons.map((btn, idx) => {
                const isBtnFocused = isGamepadMode && focusRow === 'artwork' && artBtnIdx === idx;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    className={`btn btn-sm ${btn.primary ? 'btn-primary' : 'btn-secondary'} ${
                      isBtnFocused ? 'gm-btn-focused' : ''
                    }`}
                    onClick={btn.onSelect}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inline Online Steam Picker */}
          {canSearchOnline && onlineOpen && (
            <div className="online-picker">
              <div className="online-picker-header">
                <span>Buscar capa e banner na Steam (PT-BR)</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setOnlineOpen(false)}
                  aria-label="Fechar busca online"
                >
                  ✕
                </button>
              </div>
              <div className="input-row">
                <input
                  type="text"
                  value={onlineQuery}
                  onChange={(e) => setOnlineQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      runOnlineSearch(onlineQuery);
                    }
                  }}
                  placeholder="Nome do jogo na Steam..."
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={onlineLoading}
                  onClick={() => runOnlineSearch(onlineQuery)}
                >
                  {onlineLoading ? 'Buscando...' : 'Buscar'}
                </button>
              </div>

              <div className="online-results">
                {onlineLoading ? (
                  <div className="online-empty">Buscando jogos na Steam...</div>
                ) : onlineResults.length === 0 ? (
                  <div className="online-empty">Nenhum resultado encontrado.</div>
                ) : (
                  onlineResults.map((item, idx) => (
                    <button
                      key={item.appId}
                      ref={(el) => {
                        onlineItemRefs.current[idx] = el;
                      }}
                      type="button"
                      className={`online-result-item ${isGamepadMode && idx === onlineIndex ? 'focused' : ''}`}
                      disabled={applyingAppId !== null}
                      onClick={() => handleApplyOnlineResult(item)}
                    >
                      {item.tinyImage ? (
                        <img src={item.tinyImage} alt={item.name} />
                      ) : (
                        <div className="online-thumb-placeholder" />
                      )}
                      <span className="online-result-name">{item.name}</span>
                      <span className="online-apply-badge">
                        {applyingAppId === item.appId ? 'Aplicando...' : pendingAppId === item.appId ? 'Selecionado' : 'Aplicar'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Row 3: Name */}
          <label className={`field gm-row ${isGamepadMode && focusRow === 'name' ? 'focused' : ''}`}>
            <span>Nome do jogo</span>
            <input
              ref={nameInputRef}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Hollow Knight"
            />
          </label>

          {/* Row 4: XInput Toggle */}
          <label
            className={`toggle-card gm-row gm-toggle-row ${
              isGamepadMode && focusRow === 'xinput' ? 'focused' : ''
            }`}
          >
            <input
              type="checkbox"
              checked={emulateXInput}
              onChange={(e) => setEmulateXInput(e.target.checked)}
            />
            <div>
              <strong>Emular controle Xbox 360 (XInput)</strong>
              <small>
                Ativa o input-bridge automaticamente ao abrir o jogo e desliga ao fechar.
              </small>
            </div>
            <span className={`gm-switch-pill ${emulateXInput ? 'on' : ''}`}>
              {emulateXInput ? 'Ligado' : 'Desligado'}
            </span>
          </label>

          {/* Desktop-only Curation: Status, Platform, Tags, Multi Launch Options & Scripts */}
          {isDesktopMode && (
            <div className="gm-desktop-panel">
              <div className="dm-tabs gm-desktop-tabs">
                <button
                  type="button"
                  className={desktopSection === 'general' ? 'active' : ''}
                  onClick={() => setDesktopSection('general')}
                >
                  Organização &amp; Tags
                </button>
                <button
                  type="button"
                  className={desktopSection === 'launch' ? 'active' : ''}
                  onClick={() => setDesktopSection('launch')}
                >
                  Opções de Execução ({launchOptions.length})
                </button>
                <button
                  type="button"
                  className={desktopSection === 'scripts' ? 'active' : ''}
                  onClick={() => setDesktopSection('scripts')}
                >
                  Scripts PowerShell
                </button>
              </div>

              {desktopSection === 'general' && (
                <div className="gm-desktop-body">
                  <label className="field">
                    <span>Status de conclusão</span>
                    <select
                      value={completionStatus}
                      onChange={(e) => setCompletionStatus(e.target.value as CompletionStatus)}
                    >
                      {STATUS_CHOICES.map((ch) => (
                        <option key={ch.value || 'none'} value={ch.value}>
                          {ch.label}
                        </option>
                      ))}
                    </select>
                    <small style={{ color: 'var(--text-muted, #94a3b8)', fontSize: 11.5 }}>
                      Atualiza automaticamente ao jogar, conquistar troféus ou ficar inativo.
                    </small>
                  </label>

                  <div className="field">
                    <span>Tags personalizadas</span>
                    <div className="dm-input-row">
                      <input
                        type="text"
                        value={tagDraft}
                        placeholder="Ex.: Co-op, Favorito, Mods (Enter para adicionar)"
                        onChange={(e) => setTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const t = tagDraft.trim();
                            if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) {
                              setTags((prev) => [...prev, t]);
                            }
                            setTagDraft('');
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          const t = tagDraft.trim();
                          if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) {
                            setTags((prev) => [...prev, t]);
                          }
                          setTagDraft('');
                        }}
                      >
                        + Tag
                      </button>
                    </div>
                    {tags.length > 0 && (
                      <div className="gm-tag-chips">
                        {tags.map((t) => (
                          <button
                            key={t}
                            type="button"
                            className="gm-tag-chip"
                            onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                            title="Clique para remover"
                          >
                            {t} ✕
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {desktopSection === 'launch' && (
                <div className="gm-desktop-body">
                  <small className="dm-sub">
                    Adicione opções extras (ex.: DirectX 12, DirectX 11, Launcher de Mods). Ao iniciar o jogo, você poderá escolher qual opção executar.
                  </small>
                  {launchOptions.map((opt, idx) => (
                    <div key={opt.id || idx} className="gm-launch-opt-row">
                      <input
                        type="text"
                        placeholder="Nome (ex.: DirectX 12)"
                        value={opt.name}
                        onChange={(e) =>
                          setLaunchOptions((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                          )
                        }
                      />
                      <input
                        type="text"
                        placeholder="Argumentos (ex.: -dx12)"
                        value={opt.args || ''}
                        onChange={(e) =>
                          setLaunchOptions((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, args: e.target.value } : x))
                          )
                        }
                      />
                      <input
                        type="text"
                        placeholder="Executável opcional (.exe)"
                        value={opt.executablePath || ''}
                        onChange={(e) =>
                          setLaunchOptions((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, executablePath: e.target.value } : x))
                          )
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => setLaunchOptions((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      setLaunchOptions((prev) => [
                        ...prev,
                        { id: `opt-${Date.now()}`, name: '', args: '', executablePath: '' },
                      ])
                    }
                  >
                    + Adicionar opção de execução
                  </button>
                </div>
              )}

              {desktopSection === 'scripts' && (
                <div className="gm-desktop-body">
                  <label className="field">
                    <span>Script antes de abrir este jogo (PowerShell)</span>
                    <textarea
                      rows={3}
                      value={preLaunchScript}
                      placeholder="# Ex.: iniciar launcher de mods, trocar resolução/HDR..."
                      onChange={(e) => setPreLaunchScript(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>Script depois de fechar este jogo (PowerShell)</span>
                    <textarea
                      rows={3}
                      value={postExitScript}
                      placeholder="# Ex.: backup de saves, restaurar resolução..."
                      onChange={(e) => setPostExitScript(e.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Row 5: Collapsible Advanced Section */}
          <button
            type="button"
            className={`gm-advanced-toggle gm-row ${isGamepadMode && focusRow === 'advanced' ? 'focused' : ''}`}
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((v) => !v)}
          >
            <span>
              {editingGame
                ? 'Opções avançadas (executável, pasta e argumentos)'
                : 'Opções avançadas (pasta de trabalho e argumentos)'}
            </span>
            <span>{advancedOpen ? '▲' : '▼'}</span>
          </button>

          {advancedOpen && (
            <div className="gm-advanced-body">
              {editingGame && (
                <div className={`field gm-row ${isGamepadMode && focusRow === 'pick-exe' ? 'focused' : ''}`}>
                  <span>Executável (.exe ou link Steam)</span>
                  <div className="input-row">
                    <input
                      type="text"
                      value={executablePath}
                      onChange={(e) => setExecutablePath(e.target.value)}
                      placeholder="C:\Jogos\MeuJogo\game.exe"
                    />
                    <button
                      type="button"
                      className={`btn btn-secondary ${
                        isGamepadMode && focusRow === 'pick-exe' ? 'gm-btn-focused' : ''
                      }`}
                      onClick={handlePickExe}
                    >
                      Procurar
                    </button>
                  </div>
                </div>
              )}

              <div className="field-grid">
                <label className="field">
                  <span>Pasta de trabalho (opcional)</span>
                  <input
                    type="text"
                    value={workingDir}
                    onChange={(e) => setWorkingDir(e.target.value)}
                    placeholder="Automático (pasta do .exe)"
                  />
                </label>
                <label className="field">
                  <span>Argumentos (opcional)</span>
                  <input
                    type="text"
                    value={args}
                    onChange={(e) => setArgs(e.target.value)}
                    placeholder="-fullscreen -skipintro"
                  />
                </label>
              </div>
            </div>
          )}

          {error && <div className="error-banner">{error}</div>}

          {/* Row 6: Footer */}
          {(() => {
            const dangerCount = footerButtons.filter((b) => b.kind === 'danger').length;
            return (
              <div className={`modal-footer gm-footer ${isGamepadMode && focusRow === 'footer' ? 'focused' : ''}`}>
                <div className="gm-footer-left">
                  {footerButtons.slice(0, dangerCount).map((btn, idx) => {
                    const isBtnFocused = isGamepadMode && focusRow === 'footer' && footerBtnIdx === idx;
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        className={`btn btn-danger ${isBtnFocused ? 'gm-btn-focused' : ''}`}
                        onClick={btn.onSelect}
                        disabled={saving}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>

                <div className="footer-right">
                  {footerButtons.slice(dangerCount).map((btn, offset) => {
                    const idx = offset + dangerCount;
                    const isBtnFocused = isGamepadMode && focusRow === 'footer' && footerBtnIdx === idx;
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        className={`btn ${
                          btn.kind === 'primary' ? 'btn-primary' : 'btn-ghost'
                        } ${isBtnFocused ? 'gm-btn-focused' : ''}`}
                        onClick={btn.onSelect}
                        disabled={saving}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {isGamepadMode && (
            <div className="gm-prompts">
              <PromptItem mode={inputMode} action="dpad" label="Navegar" />
              <PromptItem mode={inputMode} action="confirm" label="Confirmar" />
              <PromptItem mode={inputMode} action="back" label="Fechar" />
            </div>
          )}
        </form>
        )}
      </div>
    </div>
  );
};
