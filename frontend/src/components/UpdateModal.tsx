import React, { useEffect, useMemo, useRef, useState } from 'react';
import appIcon from '../assets/images/app-icon.png';
import { PromptItem } from './ButtonPrompt';
import { InputMode, PromoNotification, UITheme, UpdateInfo, UpdateProgress } from '../types';

interface UpdateAction {
  id: string;
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface UpdateModalProps {
  isOpen: boolean;
  theme: UITheme;
  inputMode: InputMode;
  isFullscreen?: boolean;
  appVersion: string;
  updateInfo: UpdateInfo | null;
  promoNotifications?: PromoNotification[];
  checking: boolean;
  downloading: boolean;
  progress?: UpdateProgress | null;
  downloadedPath: string | null;
  errorMessage: string | null;
  navHandlerRef?: React.MutableRefObject<((action: string) => void) | null>;
  onClose: () => void;
  onDownload: () => void;
  onOpenReleaseUrl: () => void;
  onOpenLink?: (url: string) => void;
  onCheckUpdates: () => void;
  onOpenPromoOffer?: (notif: PromoNotification) => void;
  onClearNotifications?: () => void;
}

function isDevVersion(v: string | undefined): boolean {
  const clean = (v || '').trim().toLowerCase();
  return clean === 'dev' || clean === 'local';
}

function formatVersion(v: string | undefined): string {
  if (isDevVersion(v)) return 'Dev (local)';
  const clean = (v || '').trim().replace(/^v/i, '');
  return clean ? `v${clean}` : 'v1.0.0';
}

function formatPublishedDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatMB(bytes: number): string {
  if (bytes <= 0) return '0,0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function getThemeLabel(theme: UITheme): string {
  switch (theme) {
    case 'ps5':
      return 'Centro de Controle · Notificações';
    case 'ps4':
      return 'Notificações';
    case 'xbox':
      return 'Guia · Notificações';
    case 'steamdeck':
      return 'Steam Deck · Notificações';
    case 'switch':
      return 'Nintendo Switch · Notificações';
    default:
      return 'Central de Notificações';
  }
}

interface FriendlyReleaseNotes {
  features: string[];
  fixes: string[];
  other: string[];
}

function capitalizeFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function cleanBulletText(raw: string): string {
  let clean = raw
    .replace(/\s*\[(skip ci|ci skip)\]\s*/gi, ' ')
    .replace(/\s*\(#\d+\)\s*$/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(https:\/\/[^)\s]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return clean;
}

function parseFriendlyReleaseNotes(notes: string): FriendlyReleaseNotes {
  const features: string[] = [];
  const fixes: string[] = [];
  const other: string[] = [];
  const skippedTechnical: string[] = [];

  const rawLines = notes.replace(/\r\n/g, '\n').split('\n');
  let section: 'features' | 'fixes' | 'other' | 'ignore' = 'other';
  let inCodeBlock = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    // Ignore tables, quotes, horizontal rules, and changelog compare links
    if (
      trimmed.startsWith('|') ||
      trimmed.startsWith('>') ||
      /^([-*_])\1{2,}$/.test(trimmed) ||
      /full changelog\*?\*?:\s*https:\/\//i.test(trimmed)
    ) {
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,6}\s*(.+)$/);
    if (headingMatch) {
      const heading = headingMatch[1].trim();
      if (/verifica[çc][ãa]o|integridade|seguran[çc]a|security|checksum|sha-?256/i.test(heading)) {
        section = 'ignore';
      } else if (/novas?\s+funcionalidades?|novidades|features?/i.test(heading)) {
        section = 'features';
      } else if (/corre[çc][õo]es|bug\s*fix/i.test(heading)) {
        section = 'fixes';
      } else {
        section = 'other';
      }
      continue;
    }

    if (section === 'ignore') continue;

    const isBullet = /^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed);
    if (!isBullet) continue;

    const rawText = trimmed
      .replace(/^[-*•]\s+/, '')
      .replace(/^\d+\.\s+/, '')
      .trim();
    const cleaned = cleanBulletText(rawText);
    if (!cleaned) continue;

    const featMatch = cleaned.match(/^feat(?:\([^)]*\))?:\s*(.+)$/i);
    if (featMatch) {
      features.push(capitalizeFirst(featMatch[1]));
      continue;
    }
    const fixMatch = cleaned.match(/^fix(?:\([^)]*\))?:\s*(.+)$/i);
    if (fixMatch) {
      fixes.push(capitalizeFirst(fixMatch[1]));
      continue;
    }
    const techMatch = cleaned.match(/^(?:chore|ci|docs|test|build|style|refactor)(?:\([^)]*\))?:\s*(.+)$/i);
    if (techMatch) {
      skippedTechnical.push(capitalizeFirst(techMatch[1]));
      continue;
    }
    const miscPrefixMatch = cleaned.match(/^(?:perf|security)(?:\([^)]*\))?:\s*(.+)$/i);
    const normalized = capitalizeFirst(miscPrefixMatch ? miscPrefixMatch[1] : cleaned);
    if (!normalized) continue;

    if (section === 'features') {
      features.push(normalized);
    } else if (section === 'fixes') {
      fixes.push(normalized);
    } else {
      other.push(normalized);
    }
  }

  if (features.length === 0 && fixes.length === 0 && other.length === 0 && skippedTechnical.length > 0) {
    other.push(...skippedTechnical);
  }

  return { features, fixes, other };
}

const ReleaseNotesView: React.FC<{ notes: string }> = ({ notes }) => {
  const { features, fixes, other } = useMemo(() => parseFriendlyReleaseNotes(notes), [notes]);
  const hasFeatures = features.length > 0;
  const hasFixes = fixes.length > 0;
  const hasBoth = hasFeatures && hasFixes;

  if (!hasFeatures && !hasFixes) {
    const items =
      other.length > 0
        ? other
        : ['Melhorias gerais, correções e ajustes de desempenho nesta versão.'];
    return (
      <div className="un-sections-grid">
        <section className="un-section-card">
          <div className="un-section-head">
            <span className="un-section-badge is-features" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
              </svg>
            </span>
            <h4 className="un-section-title">Novidades desta versão</h4>
          </div>
          <ul className="un-section-list">
            {items.map((item, idx) => (
              <li key={idx} className="un-section-item">
                {item}
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  return (
    <div className={`un-sections-grid ${hasBoth ? 'is-two-col' : ''}`}>
      {hasFeatures && (
        <section className="un-section-card is-features">
          <div className="un-section-head">
            <span className="un-section-badge is-features" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
              </svg>
            </span>
            <h4 className="un-section-title">Novas funcionalidades</h4>
          </div>
          <ul className="un-section-list">
            {features.map((item, idx) => (
              <li key={idx} className="un-section-item">
                {item}
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasFixes && (
        <section className="un-section-card is-fixes">
          <div className="un-section-head">
            <span className="un-section-badge is-fixes" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
            <h4 className="un-section-title">Correções de bugs</h4>
          </div>
          <ul className="un-section-list">
            {fixes.map((item, idx) => (
              <li key={idx} className="un-section-item">
                {item}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  theme,
  inputMode,
  isFullscreen = false,
  appVersion,
  updateInfo,
  promoNotifications = [],
  checking,
  downloading,
  progress,
  downloadedPath,
  errorMessage,
  navHandlerRef,
  onClose,
  onDownload,
  onOpenReleaseUrl,
  onCheckUpdates,
  onOpenPromoOffer,
  onClearNotifications,
}) => {
  const [focusSection, setFocusSection] = useState<'promos' | 'actions'>('actions');
  const [focusedPromoIdx, setFocusedPromoIdx] = useState(0);
  const [focusedIdx, setFocusedIdx] = useState(0);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const promoRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const notesScrollRef = useRef<HTMLDivElement | null>(null);
  const modalInnerRef = useRef<HTMLDivElement | null>(null);

  const devMode = isDevVersion(updateInfo?.currentVersion || appVersion);
  const hasUpdate = !devMode && Boolean(updateInfo?.hasUpdate);
  const hasPromos = promoNotifications.length > 0;
  const totalNotifs = (hasUpdate ? 1 : 0) + promoNotifications.length;
  const currentVer = formatVersion(updateInfo?.currentVersion || appVersion);
  const latestVer = formatVersion(updateInfo?.latestVersion || appVersion);
  const publishedText = formatPublishedDate(updateInfo?.publishedAt);
  const releaseNotes = (updateInfo?.releaseNotes || '').trim();
  const canUpdateDirectly = Boolean(updateInfo?.packageUrl || updateInfo?.downloadUrl);
  const pct = Math.max(0, Math.min(100, progress?.percent ?? (downloading ? 8 : 0)));

  const actions: UpdateAction[] = useMemo(() => {
    const list: UpdateAction[] = [];

    if (hasUpdate) {
      if (canUpdateDirectly) {
        list.push({
          id: 'download',
          label: downloading ? 'Atualizando...' : 'Atualizar agora',
          primary: true,
          disabled: downloading,
          onSelect: onDownload,
        });
      } else if (!isFullscreen && updateInfo?.releaseUrl) {
        list.push({
          id: 'open-release',
          label: 'Abrir no GitHub',
          primary: true,
          onSelect: onOpenReleaseUrl,
        });
      }

      if (!isFullscreen && canUpdateDirectly && updateInfo?.releaseUrl) {
        list.push({
          id: 'open-release',
          label: 'GitHub',
          onSelect: onOpenReleaseUrl,
        });
      }
    } else {
      list.push({
        id: 'recheck',
        label: checking ? 'Verificando...' : 'Verificar atualizações',
        primary: !hasPromos,
        disabled: checking,
        onSelect: onCheckUpdates,
      });
    }

    if (onClearNotifications && (hasPromos || hasUpdate)) {
      list.push({
        id: 'clear-notifs',
        label: 'Limpar notificações',
        onSelect: onClearNotifications,
      });
    }

    if (!hasUpdate && !isFullscreen) {
      list.push({
        id: 'open-release',
        label: 'Releases',
        onSelect: onOpenReleaseUrl,
      });
    }

    list.push({
      id: 'close',
      label: hasUpdate ? 'Mais tarde' : 'Fechar',
      onSelect: onClose,
    });

    return list;
  }, [
    canUpdateDirectly,
    checking,
    downloading,
    hasPromos,
    hasUpdate,
    isFullscreen,
    onCheckUpdates,
    onClearNotifications,
    onClose,
    onDownload,
    onOpenReleaseUrl,
    updateInfo?.releaseUrl,
  ]);

  useEffect(() => {
    if (isOpen) {
      if (hasPromos && !hasUpdate) {
        setFocusSection('promos');
        setFocusedPromoIdx(0);
      } else {
        setFocusSection('actions');
      }
      setFocusedIdx(0);
    }
  }, [isOpen, hasUpdate, hasPromos]);

  useEffect(() => {
    if (!isOpen) return;
    if (focusedIdx >= actions.length) {
      setFocusedIdx(Math.max(0, actions.length - 1));
    }
    if (focusedPromoIdx >= promoNotifications.length) {
      setFocusedPromoIdx(Math.max(0, promoNotifications.length - 1));
      if (promoNotifications.length === 0) setFocusSection('actions');
    }
  }, [actions.length, focusedIdx, focusedPromoIdx, isOpen, promoNotifications.length]);

  useEffect(() => {
    if (!isOpen) return;
    if (focusSection === 'actions') {
      btnRefs.current[focusedIdx]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else {
      promoRefs.current[focusedPromoIdx]?.scrollIntoView({ block: 'nearest' });
    }
  }, [focusSection, focusedIdx, focusedPromoIdx, isOpen]);

  useEffect(() => {
    if (!navHandlerRef) return;
    if (!isOpen) {
      navHandlerRef.current = null;
      return;
    }

    navHandlerRef.current = (action: string) => {
      if (downloading) return;
      if (action === 'scroll_up' || action === 'scroll_down') {
        const delta = action === 'scroll_down' ? 76 : -76;
        const notesEl = notesScrollRef.current;
        if (notesEl && notesEl.scrollHeight > notesEl.clientHeight + 2) {
          const prevTop = notesEl.scrollTop;
          notesEl.scrollBy({ top: delta, behavior: 'auto' });
          if (Math.abs(notesEl.scrollTop - prevTop) > 1) {
            return;
          }
        }
        const innerEl = modalInnerRef.current;
        if (innerEl && innerEl.scrollHeight > innerEl.clientHeight + 2) {
          innerEl.scrollBy({ top: delta, behavior: 'auto' });
        }
        return;
      }
      if (action === 'back') {
        onClose();
        return;
      }

      if (focusSection === 'promos' && hasPromos) {
        if (action === 'up') {
          setFocusedPromoIdx((prev) => Math.max(0, prev - 1));
        } else if (action === 'down') {
          if (focusedPromoIdx >= promoNotifications.length - 1) {
            setFocusSection('actions');
          } else {
            setFocusedPromoIdx((prev) => Math.min(promoNotifications.length - 1, prev + 1));
          }
        } else if (action === 'confirm') {
          const notif = promoNotifications[focusedPromoIdx];
          if (notif && onOpenPromoOffer) onOpenPromoOffer(notif);
        }
        return;
      }

      if (action === 'left') {
        setFocusedIdx((prev) => (prev > 0 ? prev - 1 : actions.length - 1));
      } else if (action === 'right') {
        setFocusedIdx((prev) => (prev + 1) % actions.length);
      } else if (action === 'up' && hasPromos) {
        setFocusSection('promos');
        setFocusedPromoIdx(promoNotifications.length - 1);
      } else if (action === 'down') {
        setFocusedIdx((prev) => (prev + 1) % actions.length);
      } else if (action === 'confirm') {
        const current = actions[focusedIdx];
        if (current && !current.disabled) {
          current.onSelect();
        }
      }
    };

    return () => {
      navHandlerRef.current = null;
    };
  }, [
    actions,
    downloading,
    focusSection,
    focusedIdx,
    focusedPromoIdx,
    hasPromos,
    isOpen,
    navHandlerRef,
    onClose,
    onOpenPromoOffer,
    promoNotifications,
  ]);

  if (!isOpen) return null;

  const isPs4 = theme === 'ps4';
  const isPs5 = theme === 'ps5';
  const isXbox = theme === 'xbox';

  const stageTitle =
    isPs5 || isPs4
      ? 'Atualizando o software do sistema...'
      : `Atualizando o Pixelnite para ${latestVer}...`;

  const stageMessage = progress?.message || 'Preparando atualização do sistema...';

  const xboxActiveStep =
    progress?.stage === 'restarting'
      ? 3
      : progress?.stage === 'applying'
      ? 2
      : progress?.stage === 'extracting'
      ? 1
      : 0;

  return (
    <div
      className={`update-modal-overlay update-overlay--${theme} ${downloading ? 'is-installing' : ''} ${
        hasUpdate && !downloading ? 'has-update' : ''
      }`}
      onClick={() => {
        if (!downloading) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={downloading ? 'Atualizando o sistema' : 'Notificações e atualizações'}
    >
      <div
        className={`update-modal update-modal--${theme} ${
          downloading ? 'is-installing' : hasUpdate ? 'is-update' : 'is-up-to-date'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {isPs4 && (
          <div className="update-ps4-waves" aria-hidden="true">
            <span className="update-ps4-wave w1" />
            <span className="update-ps4-wave w2" />
          </div>
        )}

        {isXbox && <div className="update-xbox-topbar" aria-hidden="true" />}

        {downloading ? (
          <div className="update-installing-stage">
            <div className={`update-installing-emblem emblem--${theme}`} aria-hidden="true">
              {isPs5 ? (
                <div className="update-ps5-ring" />
              ) : isPs4 ? (
                <div className="update-ps4-ring" />
              ) : isXbox ? (
                <div className="update-xbox-ring">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 4v12" />
                    <path d="m7.5 11.5 4.5 4.5 4.5-4.5" />
                    <path d="M5 20h14" />
                  </svg>
                </div>
              ) : (
                <div className="update-pn-installing-wrap">
                  <img src={appIcon} alt="" className="update-pn-installing-logo" />
                </div>
              )}
            </div>

            <div className="update-installing-kicker">
              {currentVer} → {latestVer}
            </div>
            <h2 className="update-installing-title">{stageTitle}</h2>
            <p className="update-installing-msg">{stageMessage}</p>

            <div className="update-progress-wrap">
              <div className="update-progress-meta">
                <span className="update-progress-bytes">
                  {progress && progress.totalBytes > 0
                    ? `${formatMB(progress.bytesDownloaded)} / ${formatMB(progress.totalBytes)}`
                    : progress?.stage === 'restarting'
                    ? 'Concluído'
                    : progress?.stage === 'applying'
                    ? 'Substituindo arquivos...'
                    : progress?.stage === 'extracting'
                    ? 'Extraindo pacote...'
                    : 'Preparando...'}
                </span>
                <strong className="update-progress-pct">{pct}%</strong>
              </div>
              <div className="update-progress-track">
                <div className="update-progress-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>

            {isXbox && (
              <div className="update-xbox-steps" aria-hidden="true">
                {['Baixar', 'Extrair', 'Aplicar', 'Reiniciar'].map((label, idx) => (
                  <span
                    key={label}
                    className={`update-xbox-step ${idx <= xboxActiveStep ? 'done' : ''} ${
                      idx === xboxActiveStep ? 'active' : ''
                    }`}
                  >
                    {idx + 1}. {label}
                  </span>
                ))}
              </div>
            )}

            <div className="update-installing-note">
              Não desligue o computador. O Pixelnite será reiniciado automaticamente.
            </div>
          </div>
        ) : (
          <div className="update-modal-inner" ref={modalInnerRef}>
            <header className="update-modal-header">
              <div className="update-modal-brand">
                {isPs5 ? (
                  <div className="update-ps5-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </div>
                ) : isPs4 ? (
                  <div className="update-ps4-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </div>
                ) : isXbox ? (
                  <div className="update-xbox-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </div>
                ) : (
                  <img src={appIcon} alt="Pixelnite" className="update-pn-logo" />
                )}

                <div>
                  <div className="update-modal-kicker">
                    {totalNotifs > 0 ? `${getThemeLabel(theme)} · ${totalNotifs} aviso(s)` : getThemeLabel(theme)}
                  </div>
                  <h2 className="update-modal-title">Notificações</h2>
                </div>
              </div>

              {hasUpdate && (
                <div className="update-version-pill">
                  <span className="uvp-old">{currentVer}</span>
                  <span className="uvp-arrow" aria-hidden="true">→</span>
                  <span className="uvp-new">{latestVer}</span>
                </div>
              )}
              {!hasUpdate && (
                <button type="button" className="update-close-x" onClick={onClose} aria-label="Fechar">
                  ×
                </button>
              )}
            </header>

            <div className="update-modal-body">
              {hasPromos && (
                <div className="notif-promos-section">
                  <div className="notif-section-label">
                    Promoções da Lista de Desejos ({promoNotifications.length})
                  </div>
                  <div className="notif-promos-list">
                    {promoNotifications.map((notif, idx) => {
                      const isFocused = focusSection === 'promos' && focusedPromoIdx === idx;
                      return (
                        <button
                          key={notif.id}
                          ref={(el) => {
                            promoRefs.current[idx] = el;
                          }}
                          type="button"
                          className={`notif-promo-item ${isFocused ? 'is-focused' : ''}`}
                          onMouseEnter={() => {
                            setFocusSection('promos');
                            setFocusedPromoIdx(idx);
                          }}
                          onClick={() => onOpenPromoOffer?.(notif)}
                        >
                          <div className="notif-promo-thumb">
                            {notif.coverUrl ? (
                              <img src={notif.coverUrl} alt="" />
                            ) : (
                              <span>{notif.title.slice(0, 2).toUpperCase()}</span>
                            )}
                          </div>
                          <div className="notif-promo-info">
                            <strong>{notif.title}</strong>
                            <span>
                              Em promoção na <b>{notif.storeName}</b>
                            </span>
                          </div>
                          <div className="notif-promo-price">
                            <span className="sdv-discount-badge">-{notif.discountPercent}%</span>
                            <div className="notif-promo-nums">
                              {notif.originalLabel && <del>{notif.originalLabel}</del>}
                              <strong>{(notif.priceLabel || '').split(' (')[0]}</strong>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {hasUpdate ? (
                <div className="update-card-stack">
                  <div className="notif-section-label">Atualização do sistema</div>
                  <p className="update-modal-lead">
                    {publishedText
                      ? `Nova versão ${latestVer} publicada em ${publishedText}.`
                      : `Nova versão ${latestVer} disponível para instalação.`}
                  </p>

                  <div className="update-notes-card">
                    <div className="update-notes-label">O que mudou na {latestVer}</div>
                    <div className="update-notes-content" ref={notesScrollRef}>
                      <ReleaseNotesView notes={releaseNotes} />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="update-uptodate-card">
                  <div className="update-uptodate-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                      <path d="m22 4-10 10.01-3-3" />
                    </svg>
                  </div>
                  <div>
                    <strong>
                      {devMode ? 'Modo de desenvolvimento (local)' : `Sistema atualizado (${currentVer})`}
                    </strong>
                    <p>
                      {devMode
                        ? 'Você está executando o Pixelnite pelo wails dev. O aviso automático de atualização fica desativado no modo local.'
                        : hasPromos
                        ? 'Nenhuma atualização do Pixelnite pendente no momento.'
                        : 'Nenhuma notificação ou atualização pendente. Alertas de promoção da sua Lista de Desejos e novas atualizações aparecerão aqui.'}
                    </p>
                  </div>
                </div>
              )}

              {downloadedPath && (
                <div className="update-status-banner is-success">
                  <span>
                    {downloadedPath.toLowerCase().endsWith('.exe')
                      ? 'Instalador baixado e iniciado: '
                      : 'Download concluído e aberto no Explorer: '}
                    <strong>{downloadedPath}</strong>
                  </span>
                </div>
              )}

              {errorMessage && (
                <div className="update-status-banner is-error">
                  <span>{errorMessage}</span>
                </div>
              )}
            </div>

            <footer className="update-modal-footer">
              <div className="update-modal-actions">
                {actions.map((act, idx) => (
                  <button
                    key={act.id}
                    ref={(el) => {
                      btnRefs.current[idx] = el;
                    }}
                    type="button"
                    disabled={act.disabled}
                    className={`update-action-btn ${act.primary ? 'is-primary' : ''} ${
                      focusSection === 'actions' && idx === focusedIdx ? 'is-focused' : ''
                    }`}
                    onMouseEnter={() => {
                      setFocusSection('actions');
                      setFocusedIdx(idx);
                    }}
                    onClick={act.onSelect}
                  >
                    {act.label}
                  </button>
                ))}
              </div>

              {(isFullscreen || inputMode !== 'keyboard') && (
                <div className="update-modal-hints">
                  {hasUpdate && inputMode !== 'keyboard' && (
                    <span className="un-scroll-hint">R / Analógico Dir. · Rolar notas</span>
                  )}
                  <PromptItem mode={inputMode} action="confirm" label="Selecionar" />
                  <PromptItem mode={inputMode} action="back" label="Fechar" />
                </div>
              )}
            </footer>
          </div>
        )}
      </div>
    </div>
  );
};
