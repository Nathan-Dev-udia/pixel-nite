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

function renderInlineMarkdown(
  text: string,
  onOpenLink: (url: string) => void
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRe = /(\[[^\]]+\]\(https:\/\/[^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const linkMatch = token.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const url = linkMatch[2];
      parts.push(
        <button
          key={key++}
          type="button"
          className="un-inline-link"
          onClick={() => onOpenLink(url)}
        >
          {label}
        </button>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key++} className="un-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else {
      parts.push(token);
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

function splitTableRow(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparatorRow(row: string): boolean {
  const cells = splitTableRow(row);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

const ReleaseNotesView: React.FC<{
  notes: string;
  onOpenUrl: () => void;
  onOpenLink?: (url: string) => void;
}> = ({ notes, onOpenUrl, onOpenLink }) => {
  const handleLink = (url: string) => {
    if (onOpenLink) onOpenLink(url);
    else onOpenUrl();
  };

  const rawLines = notes.replace(/\r\n/g, '\n').split('\n');
  if (!rawLines.some((l) => l.trim().length > 0)) {
    return <p className="un-para">Melhorias gerais, correções e ajustes de desempenho.</p>;
  }

  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  let ordered: string[] = [];
  let quotes: string[] = [];
  let changelogUrl = '';

  const flushBullets = (keyPrefix: number) => {
    if (bullets.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="un-list">
        {bullets.map((b, bi) => (
          <li key={bi} className="un-item">
            {renderInlineMarkdown(b, handleLink)}
          </li>
        ))}
      </ul>
    );
    bullets = [];
  };

  const flushOrdered = (keyPrefix: number) => {
    if (ordered.length === 0) return;
    blocks.push(
      <ol key={`ol-${keyPrefix}`} className="un-list un-olist">
        {ordered.map((b, bi) => (
          <li key={bi} className="un-item">
            {renderInlineMarkdown(b, handleLink)}
          </li>
        ))}
      </ol>
    );
    ordered = [];
  };

  const flushQuotes = (keyPrefix: number) => {
    if (quotes.length === 0) return;
    blocks.push(
      <blockquote key={`bq-${keyPrefix}`} className="un-quote">
        {quotes.map((q, qi) => (
          <p key={qi} className="un-para">
            {renderInlineMarkdown(q, handleLink)}
          </p>
        ))}
      </blockquote>
    );
    quotes = [];
  };

  const flushAll = (keyPrefix: number) => {
    flushBullets(keyPrefix);
    flushOrdered(keyPrefix);
    flushQuotes(keyPrefix);
  };

  let i = 0;
  while (i < rawLines.length) {
    const trimmed = rawLines[i].trim();

    if (!trimmed) {
      flushAll(i);
      i++;
      continue;
    }

    // Fenced code blocks
    if (trimmed.startsWith('```')) {
      flushAll(i);
      const codeLines: string[] = [];
      i++;
      while (i < rawLines.length && !rawLines[i].trim().startsWith('```')) {
        codeLines.push(rawLines[i]);
        i++;
      }
      if (i < rawLines.length) i++;
      blocks.push(
        <pre key={`pre-${i}`} className="un-pre">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Markdown table
    if (
      trimmed.startsWith('|') &&
      i + 1 < rawLines.length &&
      rawLines[i + 1].trim().startsWith('|') &&
      isTableSeparatorRow(rawLines[i + 1])
    ) {
      flushAll(i);
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < rawLines.length && rawLines[i].trim().startsWith('|')) {
        rows.push(splitTableRow(rawLines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="un-table-wrap">
          <table className="un-table">
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi}>{renderInlineMarkdown(h, handleLink)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci}>{renderInlineMarkdown(r[ci] || '', handleLink)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    const changelogMatch = trimmed.match(/full changelog\*?\*?:\s*(https:\/\/\S+)/i);
    if (changelogMatch) {
      flushAll(i);
      changelogUrl = changelogMatch[1];
      i++;
      continue;
    }

    // Horizontal rule
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      flushAll(i);
      blocks.push(<hr key={`hr-${i}`} className="un-hr" />);
      i++;
      continue;
    }

    // Headings # through ######
    const headingMatch = trimmed.match(/^#{1,6}\s*(.+)$/);
    if (headingMatch) {
      flushAll(i);
      blocks.push(
        <h4 key={`h-${i}`} className="un-heading">
          {renderInlineMarkdown(headingMatch[1].trim(), handleLink)}
        </h4>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      flushBullets(i);
      flushOrdered(i);
      quotes.push(trimmed.replace(/^>\s?/, ''));
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      flushOrdered(i);
      flushQuotes(i);
      bullets.push(trimmed.replace(/^[-*•]\s+/, '').trim());
      i++;
      continue;
    }

    // Ordered list
    const orderedMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (orderedMatch) {
      flushBullets(i);
      flushQuotes(i);
      ordered.push(orderedMatch[1].trim());
      i++;
      continue;
    }

    flushAll(i);
    blocks.push(
      <p key={`p-${i}`} className="un-para">
        {renderInlineMarkdown(trimmed, handleLink)}
      </p>
    );
    i++;
  }
  flushAll(rawLines.length);

  if (blocks.length === 0 && changelogUrl) {
    blocks.push(
      <p key="fallback" className="un-para">
        Melhorias gerais, correções e ajustes de desempenho nesta versão.
      </p>
    );
  }

  return (
    <div className="un-root">
      {blocks}
      {changelogUrl && (
        <button
          type="button"
          className="un-changelog-link"
          onClick={() => handleLink(changelogUrl)}
        >
          Ver comparativo completo no GitHub ↗
        </button>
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
  onOpenLink,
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
      } else if (updateInfo?.releaseUrl) {
        list.push({
          id: 'open-release',
          label: 'Abrir no GitHub',
          primary: true,
          onSelect: onOpenReleaseUrl,
        });
      }

      if (canUpdateDirectly && updateInfo?.releaseUrl) {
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

    if (!hasUpdate) {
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
      className={`update-modal-overlay update-overlay--${theme} ${downloading ? 'is-installing' : ''}`}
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
                      : `Nova versão ${latestVer} publicada no GitHub Releases.`}
                  </p>

                  <div className="update-notes-card">
                    <div className="update-notes-label">Notas da versão ({latestVer})</div>
                    <div className="update-notes-content" ref={notesScrollRef}>
                      <ReleaseNotesView
                        notes={releaseNotes}
                        onOpenUrl={onOpenReleaseUrl}
                        onOpenLink={onOpenLink}
                      />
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
                        : 'Nenhuma notificação ou atualização pendente. Alertas de promoção da sua Lista de Desejos e novas Releases aparecerão aqui.'}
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
