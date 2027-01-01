import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Game } from '../types';
import { getSquareCover } from '../utils/gameArtwork';
import {
  computeTrophyTiers,
  getAchievementTier,
  getTierLabel,
  TrophyTierIcon,
} from './TrophyTierIcon';

export type TrophyFilter = 'all' | 'with-trophies' | 'completed';

interface TrophiesViewProps {
  games: Game[];
  runningIds: Set<string>;
  selectedIndex: number;
  fetchingMetaId: string;
  fetchingAll: boolean;
  variant?: 'default' | 'ps5' | 'ps4';
  detailGameId?: string | null;
  detailCardIndex?: number;
  onSelectIndex: (index: number) => void;
  onBack?: () => void;
  onOpenDetail?: (gameId: string) => void;
  onCloseDetail?: () => void;
  onSelectDetailCard?: (index: number) => void;
  onLaunchOrStop: (game: Game) => void;
  onFetchGameMetadata: (game: Game) => void;
  onFetchAllMetadata: () => void;
}

export function sortGamesForTrophies(games: Game[]): Game[] {
  return [...games].sort((a, b) => {
    const aTotal = a.achievementsTotal || 0;
    const bTotal = b.achievementsTotal || 0;
    const aHas = aTotal > 0 ? 1 : 0;
    const bHas = bTotal > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas;

    if (aHas && bHas) {
      const aUnlocked = a.achievementsUnlocked || 0;
      const bUnlocked = b.achievementsUnlocked || 0;
      const aPct = aUnlocked / aTotal;
      const bPct = bUnlocked / bTotal;
      if (aPct !== bPct) return bPct - aPct;
      if (aUnlocked !== bUnlocked) return bUnlocked - aUnlocked;
    }

    return a.title.localeCompare(b.title, 'pt-BR');
  });
}

function getGameCover(game: Game): string {
  return getSquareCover(game);
}

export const TrophiesView: React.FC<TrophiesViewProps> = ({
  games,
  runningIds,
  selectedIndex,
  fetchingMetaId,
  fetchingAll,
  variant = 'default',
  detailGameId: controlledDetailGameId,
  detailCardIndex: controlledDetailCardIndex,
  onSelectIndex,
  onBack,
  onOpenDetail,
  onCloseDetail,
  onSelectDetailCard,
  onLaunchOrStop,
  onFetchGameMetadata,
  onFetchAllMetadata,
}) => {
  const [filter, setFilter] = useState<TrophyFilter>('all');
  const [detailSort, setDetailSort] = useState<'unlocked' | 'default' | 'locked'>('unlocked');
  const [carouselProgress, setCarouselProgress] = useState({ thumbWidth: 100, thumbLeft: 0 });
  const [internalDetailGameId, setInternalDetailGameId] = useState<string | null>(null);
  const [internalDetailCardIndex, setInternalDetailCardIndex] = useState(0);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const detailCardRefs = useRef<(HTMLElement | null)[]>([]);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const isDetailControlled = controlledDetailGameId !== undefined;
  const activeDetailGameId = isDetailControlled ? controlledDetailGameId : internalDetailGameId;
  const activeDetailCardIndex =
    controlledDetailCardIndex !== undefined
      ? controlledDetailCardIndex
      : internalDetailCardIndex;

  const openDetail = (gameId: string) => {
    if (onOpenDetail) onOpenDetail(gameId);
    else {
      setInternalDetailGameId(gameId);
      setInternalDetailCardIndex(0);
    }
  };

  const closeDetail = () => {
    if (onCloseDetail) onCloseDetail();
    else {
      setInternalDetailGameId(null);
      setInternalDetailCardIndex(0);
    }
  };

  const selectDetailCard = (idx: number) => {
    if (onSelectDetailCard) onSelectDetailCard(idx);
    else setInternalDetailCardIndex(idx);
  };

  const sortedGames = useMemo(() => sortGamesForTrophies(games), [games]);

  const stats = useMemo(() => {
    let unlocked = 0;
    let total = 0;
    let withTrophies = 0;
    let completed = 0;
    let platinum = 0;
    let gold = 0;
    let silver = 0;
    let bronze = 0;

    for (const g of sortedGames) {
      const gTotal = g.achievementsTotal || 0;
      const gUnlocked = g.achievementsUnlocked || 0;
      if (gTotal > 0) {
        withTrophies++;
        total += gTotal;
        unlocked += Math.min(gUnlocked, gTotal);
        if (gUnlocked >= gTotal) completed++;
        const tiers = computeTrophyTiers(gUnlocked, gTotal);
        platinum += tiers.platinum;
        gold += tiers.gold;
        silver += tiers.silver;
        bronze += tiers.bronze;
      }
    }

    const percent = total > 0 ? Math.round((unlocked / total) * 100) : 0;
    return { unlocked, total, withTrophies, completed, percent, platinum, gold, silver, bronze };
  }, [sortedGames]);

  const visibleGames = useMemo(() => {
    if (filter === 'with-trophies') {
      return sortedGames.filter((g) => (g.achievementsTotal || 0) > 0);
    }
    if (filter === 'completed') {
      return sortedGames.filter((g) => {
        const total = g.achievementsTotal || 0;
        const unlocked = g.achievementsUnlocked || 0;
        return total > 0 && unlocked >= total;
      });
    }
    return sortedGames;
  }, [sortedGames, filter]);

  useEffect(() => {
    if (activeDetailGameId) return;
    const el = cardRefs.current[selectedIndex];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedIndex, filter, activeDetailGameId]);

  useEffect(() => {
    if (!activeDetailGameId) return;
    const el = detailCardRefs.current[activeDetailCardIndex];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [activeDetailCardIndex, activeDetailGameId]);

  useEffect(() => {
    if (!activeDetailGameId || isDetailControlled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeDetail();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [activeDetailGameId, isDetailControlled]);

  const handleFilterChange = (next: TrophyFilter) => {
    setFilter(next);
    onSelectIndex(0);
  };

  const detailGame = useMemo(
    () => (activeDetailGameId ? sortedGames.find((g) => g.id === activeDetailGameId) || null : null),
    [activeDetailGameId, sortedGames]
  );

  const updateCarouselIndicator = () => {
    const el = carouselRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    if (scrollWidth <= clientWidth + 2) {
      setCarouselProgress({ thumbWidth: 100, thumbLeft: 0 });
      return;
    }
    const widthPct = Math.max(12, Math.round((clientWidth / scrollWidth) * 100));
    const maxScroll = Math.max(1, scrollWidth - clientWidth);
    const leftPct = Math.round((scrollLeft / maxScroll) * (100 - widthPct));
    setCarouselProgress({ thumbWidth: widthPct, thumbLeft: leftPct });
  };

  useEffect(() => {
    if (!detailGame) return;
    const id = window.setTimeout(updateCarouselIndicator, 60);
    return () => window.clearTimeout(id);
  }, [detailGame, detailSort]);

  if (detailGame) {
    const total = detailGame.achievementsTotal || 0;
    const unlocked = detailGame.achievementsUnlocked || 0;
    const pct = total > 0 ? Math.min(100, Math.round((unlocked / total) * 100)) : 0;
    const cover = getGameCover(detailGame);
    const isFetching = fetchingMetaId === detailGame.id;
    const isRunning = runningIds.has(detailGame.id);
    const tiers = computeTrophyTiers(unlocked, total);
    const rawAchievements = detailGame.achievements || [];
    const achievements = [...rawAchievements].map((ach, origIdx) => ({ ach, origIdx }));
    if (detailSort === 'unlocked') {
      achievements.sort((a, b) => Number(b.ach.unlocked) - Number(a.ach.unlocked));
    } else if (detailSort === 'locked') {
      achievements.sort((a, b) => Number(a.ach.unlocked) - Number(b.ach.unlocked));
    }

    return (
      <section
        className={`ps5-trophy-detail ${variant === 'ps4' ? 'ps4-variant' : ''}`}
        aria-label={`Troféus de ${detailGame.title}`}
      >
        <div className="ps5-td-topbar">
          <button type="button" className="ps5-td-back" onClick={closeDetail}>
            ← Voltar
          </button>
          <div className="ps5-td-game">
            <div className="ps5-td-icon">
              {cover ? (
                <img src={cover} alt={detailGame.title} />
              ) : (
                <span>{detailGame.title.slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <h2>{detailGame.title}</h2>
            {detailGame.removed && (
              <span className="trophy-badge is-archived">Removido da lista</span>
            )}
          </div>
          <div className="ps5-td-actions">
            {!detailGame.removed && (
              <button
                type="button"
                className={`btn btn-sm ${isRunning ? 'btn-danger' : 'btn-primary console-play-btn'}`}
                onClick={() => onLaunchOrStop(detailGame)}
              >
                {isRunning ? '■ Encerrar' : '▶ Jogar'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isFetching}
              onClick={() => onFetchGameMetadata(detailGame)}
            >
              {isFetching ? 'Atualizando...' : '↻ Atualizar'}
            </button>
          </div>
        </div>

        <div className="ps5-td-summary">
          <div className="ps5-td-metric">
            <span>Progresso</span>
            <strong>{pct}%</strong>
            <div className="ps5-td-bar">
              <div style={{ width: `${pct}%` }} />
            </div>
          </div>
          <div className="ps5-td-metric">
            <span>Conquistados</span>
            <strong>
              {unlocked}/{total}
            </strong>
          </div>
          <div className="ps5-tier-group ps5-td-tiers">
            {tiers.platinum > 0 && (
              <span className="ps5-tier-item is-plat" title="Platina">
                <TrophyTierIcon tier="platinum" size={24} />
                <strong>{tiers.platinum}</strong>
              </span>
            )}
            <span className="ps5-tier-item" title="Ouro">
              <TrophyTierIcon tier="gold" size={22} />
              <strong>{tiers.gold}</strong>
            </span>
            <span className="ps5-tier-item" title="Prata">
              <TrophyTierIcon tier="silver" size={22} />
              <strong>{tiers.silver}</strong>
            </span>
            <span className="ps5-tier-item" title="Bronze">
              <TrophyTierIcon tier="bronze" size={22} />
              <strong>{tiers.bronze}</strong>
            </span>
          </div>
        </div>

        {achievements.length > 0 ? (
          <>
            <div className="ps5-td-sort-row">
              <label className="ps5-td-sort">
                <span>Ordenar por</span>
                <select
                  value={detailSort}
                  onChange={(e) => {
                    setDetailSort(e.target.value as 'unlocked' | 'default' | 'locked');
                    selectDetailCard(0);
                    if (carouselRef.current) carouselRef.current.scrollLeft = 0;
                  }}
                >
                  <option value="unlocked">Desbloqueados primeiro</option>
                  <option value="default">Padrão do jogo</option>
                  <option value="locked">Bloqueados primeiro</option>
                </select>
              </label>
              <span className="ps5-td-count">
                {achievements.length} troféu(s) carregado(s)
              </span>
            </div>

            <div
              ref={carouselRef}
              className="ps5-trophy-carousel"
              onScroll={updateCarouselIndicator}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && carouselRef.current) {
                  carouselRef.current.scrollLeft += e.deltaY;
                }
              }}
            >
              {achievements.map(({ ach, origIdx }, idx) => {
                const tier = getAchievementTier(origIdx, rawAchievements.length);
                const isCardSelected = idx === activeDetailCardIndex;
                const isHiddenLocked = !ach.unlocked && Boolean(ach.hidden);

                return (
                  <article
                    key={`${detailGame.id}-${ach.apiName || ach.name}-${origIdx}`}
                    ref={(el) => {
                      detailCardRefs.current[idx] = el;
                    }}
                    className={`ps5-trophy-card ${ach.unlocked ? 'unlocked' : 'locked'} ${
                      isHiddenLocked ? 'hidden-locked' : ''
                    } ${isCardSelected ? 'selected' : ''}`}
                    onClick={() => selectDetailCard(idx)}
                  >
                    <div className="ps5-trophy-card-art">
                      {ach.unlocked && ach.iconUrl ? (
                        <img src={ach.iconUrl} alt={ach.name} />
                      ) : (
                        <TrophyTierIcon tier="locked" size={44} />
                      )}
                    </div>
                    {isHiddenLocked ? (
                      <>
                        <div className="ps5-trophy-card-tier">
                          <TrophyTierIcon tier={tier} size={14} />
                          <small>{getTierLabel(tier)}</small>
                        </div>
                        <h3>Troféu oculto</h3>
                        <span className="ps5-trophy-card-status">Oculto</span>
                      </>
                    ) : (
                      <>
                        <div className="ps5-trophy-card-tier">
                          <TrophyTierIcon tier={tier} size={15} />
                          <small>{getTierLabel(tier)}</small>
                        </div>
                        <h3>{ach.name}</h3>
                        {ach.description && (
                          <p className="ps5-trophy-card-desc">{ach.description}</p>
                        )}
                        <span className="ps5-trophy-card-status">
                          {ach.unlocked ? 'Conquistado' : 'Bloqueado'}
                        </span>
                      </>
                    )}
                  </article>
                );
              })}
            </div>

            {carouselProgress.thumbWidth < 100 && (
              <div className="ps5-carousel-indicator" aria-hidden="true">
                <div
                  className="ps5-carousel-thumb"
                  style={{
                    width: `${carouselProgress.thumbWidth}%`,
                    left: `${carouselProgress.thumbLeft}%`,
                  }}
                />
              </div>
            )}
          </>
        ) : (
          <div className="trophies-empty">
            <TrophyTierIcon tier="gold" size={40} />
            <h3>Sem lista detalhada de troféus</h3>
            <p>
              Clique em &ldquo;↻ Atualizar&rdquo; para buscar todos os troféus deste jogo na
              Steam.
            </p>
          </div>
        )}
      </section>
    );
  }

  if (variant === 'ps5') {
    return (
      <section className="ps5-trophies-view" aria-label="Troféus PS5">
        <div className="ps5-trophies-header">
          <h2>Troféus</h2>
          <div className="ps5-trophies-totals">
            <span className="ps5-t-stat">
              <small>Total</small>
              <strong>
                {stats.unlocked}/{stats.total}
              </strong>
            </span>
            <span className="ps5-t-sep" />
            <div className="ps5-tier-group">
              <span className="ps5-tier-item is-plat" title="Troféus de Platina">
                <TrophyTierIcon tier="platinum" size={24} />
                <strong>{stats.platinum}</strong>
              </span>
              <span className="ps5-tier-item" title="Troféus de Ouro">
                <TrophyTierIcon tier="gold" size={22} />
                <strong>{stats.gold}</strong>
              </span>
              <span className="ps5-tier-item" title="Troféus de Prata">
                <TrophyTierIcon tier="silver" size={22} />
                <strong>{stats.silver}</strong>
              </span>
              <span className="ps5-tier-item" title="Troféus de Bronze">
                <TrophyTierIcon tier="bronze" size={22} />
                <strong>{stats.bronze}</strong>
              </span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={fetchingAll}
              onClick={onFetchAllMetadata}
            >
              {fetchingAll ? 'Atualizando...' : '↻ Atualizar'}
            </button>
          </div>
        </div>

        {sortedGames.length === 0 ? (
          <div className="trophies-empty">
            <TrophyTierIcon tier="platinum" size={44} />
            <h3>Nenhum jogo na biblioteca</h3>
            <p>Adicione jogos para acompanhar seus troféus aqui.</p>
          </div>
        ) : (
          <div className="ps5-trophies-rows">
            {sortedGames.map((game, idx) => {
              const cover = getGameCover(game);
              const total = game.achievementsTotal || 0;
              const unlocked = game.achievementsUnlocked || 0;
              const pct = total > 0 ? Math.min(100, Math.round((unlocked / total) * 100)) : 0;
              const isCompleted = total > 0 && unlocked >= total;
              const isSelected = idx === selectedIndex;
              const tiers = computeTrophyTiers(unlocked, total);

              return (
                <button
                  key={game.id}
                  type="button"
                  ref={(el) => {
                    cardRefs.current[idx] = el;
                  }}
                  className={`ps5-trophy-row ${isSelected ? 'selected' : ''}`}
                  onMouseEnter={() => onSelectIndex(idx)}
                  onClick={() => {
                    onSelectIndex(idx);
                    openDetail(game.id);
                  }}
                >
                  <div className="ps5-tr-icon">
                    {cover ? (
                      <img src={cover} alt={game.title} />
                    ) : (
                      <span>{game.title.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="ps5-tr-title">
                    <strong>{game.title}</strong>
                    <span className="ps5-tr-platform">
                      PC{game.removed ? ' · Removido da lista' : ''}
                    </span>
                  </div>
                  <div className="ps5-tr-progress">
                    {isCompleted && (
                      <span className="ps5-tr-plat" title="100% Platinado">
                        <TrophyTierIcon tier="platinum" size={26} />
                      </span>
                    )}
                    <div className="ps5-tr-bar-col">
                      <span className="ps5-tr-pct">{total > 0 ? `${pct}%` : '—'}</span>
                      <div className="ps5-tr-bar">
                        <div style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="ps5-tier-group ps5-tr-tiers">
                      <span className="ps5-tier-item sm" title="Ouro">
                        <TrophyTierIcon tier="gold" size={18} />
                        <strong>{tiers.gold}</strong>
                      </span>
                      <span className="ps5-tier-item sm" title="Prata">
                        <TrophyTierIcon tier="silver" size={18} />
                        <strong>{tiers.silver}</strong>
                      </span>
                      <span className="ps5-tier-item sm" title="Bronze">
                        <TrophyTierIcon tier="bronze" size={18} />
                        <strong>{tiers.bronze}</strong>
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  if (variant === 'ps4') {
    const thumbHeightPct = Math.max(18, 100 / Math.max(1, sortedGames.length));
    const thumbTopPct =
      sortedGames.length > 1
        ? (Math.min(selectedIndex, sortedGames.length - 1) / (sortedGames.length - 1)) *
          (100 - thumbHeightPct)
        : 0;

    return (
      <section className="ps4-trophies-view" aria-label="Troféus PlayStation 4">
        <header className="ps4-page-header">
          <div className="ps4-page-breadcrumb">
            {onBack && (
              <>
                <button
                  type="button"
                  className="ps4-cfg-back-btn"
                  onClick={onBack}
                >
                  <svg
                    className="settings-svg-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M19 12H5M11 6l-6 6 6 6" />
                  </svg>
                  <span>Início</span>
                </button>
                <span className="ps4-cfg-sep" aria-hidden="true">›</span>
              </>
            )}
            <h1>Troféus</h1>
          </div>
          <div className="ps4-page-header-actions">
            <button
              type="button"
              className="ps4-outline-btn"
              disabled={fetchingAll}
              onClick={onFetchAllMetadata}
            >
              {fetchingAll ? 'Atualizando...' : '↻ Atualizar Troféus'}
            </button>
          </div>
        </header>

        <div className="ps4-trophies-body">
          {sortedGames.length === 0 ? (
            <div className="trophies-empty ps4-empty">
              <TrophyTierIcon tier="platinum" size={44} />
              <h3>Nenhum jogo na biblioteca</h3>
              <p>Adicione jogos para acompanhar seus troféus aqui.</p>
            </div>
          ) : (
            <div className="ps4-trophies-wrap">
              <div className="ps4-trophies-list">
                {sortedGames.map((game, idx) => {
                  const cover = getGameCover(game);
                  const total = game.achievementsTotal || 0;
                  const unlocked = game.achievementsUnlocked || 0;
                  const pct = total > 0 ? Math.min(100, Math.round((unlocked / total) * 100)) : 0;
                  const isCompleted = total > 0 && unlocked >= total;
                  const isSelected = idx === selectedIndex;
                  const tiers = computeTrophyTiers(unlocked, total);

                  return (
                    <button
                      key={game.id}
                      type="button"
                      ref={(el) => {
                        cardRefs.current[idx] = el;
                      }}
                      className={`ps4-trophy-row ${isSelected ? 'selected' : ''}`}
                      onMouseEnter={() => onSelectIndex(idx)}
                      onClick={() => {
                        onSelectIndex(idx);
                        openDetail(game.id);
                      }}
                    >
                      <div className="ps4-tr-thumb">
                        {cover ? (
                          <img src={cover} alt={game.title} />
                        ) : (
                          <span>{game.title.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>

                      <div className="ps4-tr-info">
                        <strong>{game.title}</strong>
                        <span className="ps4-pc-badge">
                          {game.removed ? 'Removido da lista' : 'PC'}
                        </span>
                      </div>

                      <div className="ps4-tr-progress">
                        <div className="ps4-tr-pct-row">
                          {isCompleted && (
                            <TrophyTierIcon tier="platinum" size={18} />
                          )}
                          <span>{total > 0 ? `${pct}%` : '0%'}</span>
                        </div>
                        <div className="ps4-tr-bar">
                          <div style={{ width: `${pct}%` }} />
                        </div>
                      </div>

                      <div className="ps4-tr-tiers">
                        <span className="ps4-tr-tier" title="Platina">
                          <TrophyTierIcon tier="platinum" size={18} />
                          <strong>{tiers.platinum}</strong>
                        </span>
                        <span className="ps4-tr-tier" title="Ouro">
                          <TrophyTierIcon tier="gold" size={18} />
                          <strong>{tiers.gold}</strong>
                        </span>
                        <span className="ps4-tr-tier" title="Prata">
                          <TrophyTierIcon tier="silver" size={18} />
                          <strong>{tiers.silver}</strong>
                        </span>
                        <span className="ps4-tr-tier" title="Bronze">
                          <TrophyTierIcon tier="bronze" size={18} />
                          <strong>{tiers.bronze}</strong>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="ps4-list-rail" aria-hidden="true">
                <div
                  className="ps4-list-rail-thumb"
                  style={{ height: `${thumbHeightPct}%`, top: `${thumbTopPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="trophies-view" aria-label="Troféus e conquistas">
      <div className="trophies-summary">
        <div className="trophies-summary-main">
          <div className="trophies-summary-head">
            <div className="trophies-title-group">
              <span className="trophies-icon-badge" aria-hidden="true">
                <TrophyTierIcon tier="gold" size={26} />
              </span>
              <div>
                <h2>Troféus &amp; Conquistas</h2>
                <span className="trophies-subtitle">
                  Progresso geral da sua biblioteca local
                </span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary trophies-sync-btn"
              disabled={fetchingAll}
              onClick={onFetchAllMetadata}
            >
              {fetchingAll ? 'Atualizando...' : '↻ Atualizar troféus (PT-BR)'}
            </button>
          </div>

          <div className="trophies-global-progress">
            <div className="trophies-global-progress-label">
              <span>
                <strong>{stats.unlocked}</strong> / {stats.total} troféus desbloqueados
              </span>
              <span className="trophies-percent">{stats.percent}%</span>
            </div>
            <div className="trophies-progress-track">
              <div
                className="trophies-progress-fill"
                style={{ width: `${stats.percent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="trophies-summary-stats">
          <div className="trophies-metric is-plat">
            <TrophyTierIcon tier="platinum" size={22} />
            <strong>{stats.platinum}</strong>
            <span>Platina</span>
          </div>
          <div className="trophies-metric is-gold">
            <TrophyTierIcon tier="gold" size={20} />
            <strong>{stats.gold}</strong>
            <span>Ouro</span>
          </div>
          <div className="trophies-metric">
            <TrophyTierIcon tier="silver" size={20} />
            <strong>{stats.silver}</strong>
            <span>Prata</span>
          </div>
          <div className="trophies-metric">
            <TrophyTierIcon tier="bronze" size={20} />
            <strong>{stats.bronze}</strong>
            <span>Bronze</span>
          </div>
        </div>
      </div>

      <div className="trophies-filter-bar" role="tablist" aria-label="Filtrar jogos por troféus">
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          className={`trophies-filter-pill ${filter === 'all' ? 'active' : ''}`}
          onClick={() => handleFilterChange('all')}
        >
          Todos <span>{sortedGames.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'with-trophies'}
          className={`trophies-filter-pill ${filter === 'with-trophies' ? 'active' : ''}`}
          onClick={() => handleFilterChange('with-trophies')}
        >
          Com troféus <span>{stats.withTrophies}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'completed'}
          className={`trophies-filter-pill ${filter === 'completed' ? 'active' : ''}`}
          onClick={() => handleFilterChange('completed')}
        >
          100% <span>{stats.completed}</span>
        </button>
      </div>

      {visibleGames.length === 0 ? (
        <div className="trophies-empty">
          <TrophyTierIcon tier="gold" size={40} />
          <h3>
            {games.length === 0
              ? 'Nenhum jogo na biblioteca'
              : filter === 'completed'
              ? 'Nenhum jogo platinado ainda'
              : 'Nenhum jogo com troféus encontrados'}
          </h3>
          <p>
            {games.length === 0
              ? 'Adicione ou escaneie jogos para acompanhar seus troféus aqui.'
              : filter === 'completed'
              ? 'Complete 100% dos troféus de um jogo para vê-lo nesta lista.'
              : 'Clique em "Atualizar troféus (PT-BR)" para buscar as conquistas dos seus jogos na Steam.'}
          </p>
          <div className="trophies-empty-actions">
            {filter !== 'all' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleFilterChange('all')}
              >
                Mostrar todos
              </button>
            )}
            {games.length > 0 && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={fetchingAll}
                onClick={onFetchAllMetadata}
              >
                {fetchingAll ? 'Atualizando...' : '↻ Baixar info e troféus'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="trophies-list">
          {visibleGames.map((game, idx) => {
            const cover = getGameCover(game);
            const total = game.achievementsTotal || 0;
            const unlocked = game.achievementsUnlocked || 0;
            const pct = total > 0 ? Math.min(100, Math.round((unlocked / total) * 100)) : 0;
            const isCompleted = total > 0 && unlocked >= total;
            const isRunning = runningIds.has(game.id);
            const isSelected = idx === selectedIndex;
            const isFetching = fetchingMetaId === game.id;
            const tiers = computeTrophyTiers(unlocked, total);

            return (
              <article
                key={game.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                className={`trophy-game-card ${isSelected ? 'selected' : ''} ${
                  isCompleted ? 'completed' : ''
                }`}
                onClick={() => {
                  onSelectIndex(idx);
                  openDetail(game.id);
                }}
              >
                <div className="trophy-game-cover">
                  {cover ? (
                    <img src={cover} alt={game.title} />
                  ) : (
                    <div className="cover-placeholder">
                      <span>{game.title.slice(0, 2).toUpperCase()}</span>
                    </div>
                  )}
                </div>

                <div className="trophy-game-body">
                  <div className="trophy-game-head">
                    <div className="trophy-game-title-wrap">
                      <h3 title={game.title}>{game.title}</h3>
                      <div className="trophy-game-badges">
                        {isCompleted && (
                          <span className="trophy-badge is-gold">
                            <TrophyTierIcon tier="platinum" size={12} /> 100%
                          </span>
                        )}
                        {game.removed && (
                          <span className="trophy-badge is-archived">Removido da lista</span>
                        )}
                        {isRunning && (
                          <span className="trophy-badge is-running">● Rodando</span>
                        )}
                      </div>
                    </div>

                    <div className="trophy-game-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectIndex(idx);
                          openDetail(game.id);
                        }}
                      >
                        Ver troféus
                      </button>
                      {!game.removed && (
                        <button
                          type="button"
                          className={`btn btn-sm ${isRunning ? 'btn-danger' : 'btn-secondary'}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onLaunchOrStop(game);
                          }}
                        >
                          {isRunning ? '■ Encerrar' : '▶ Jogar'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isFetching}
                        onClick={(e) => {
                          e.stopPropagation();
                          onFetchGameMetadata(game);
                        }}
                        title="Atualizar capa, sinopse e troféus em PT-BR"
                      >
                        {isFetching ? 'Buscando...' : '↻'}
                      </button>
                    </div>
                  </div>

                  {total > 0 ? (
                    <div className="trophy-game-progress">
                      <div className="trophy-game-progress-meta">
                        <span className="trophy-game-tiers-inline">
                          <strong>{unlocked}</strong> / {total} troféus
                          <span className="ps5-tier-item xs">
                            <TrophyTierIcon tier="gold" size={14} /> {tiers.gold}
                          </span>
                          <span className="ps5-tier-item xs">
                            <TrophyTierIcon tier="silver" size={14} /> {tiers.silver}
                          </span>
                          <span className="ps5-tier-item xs">
                            <TrophyTierIcon tier="bronze" size={14} /> {tiers.bronze}
                          </span>
                        </span>
                        <span className="trophy-game-pct">{pct}%</span>
                      </div>
                      <div className="trophies-progress-track">
                        <div
                          className={`trophies-progress-fill ${isCompleted ? 'is-gold' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="trophy-game-none">
                      Sem troféus carregados ainda. Clique em &ldquo;↻&rdquo; para buscar na
                      Steam.
                    </p>
                  )}

                  {game.achievements && game.achievements.length > 0 && (
                    <div className="trophy-game-chips">
                      {game.achievements.slice(0, 6).map((ach) => (
                        <div
                          key={`${game.id}-${ach.name}-${ach.iconUrl}`}
                          className={`trophy-chip ${ach.unlocked ? 'unlocked' : ''}`}
                          title={ach.unlocked ? `${ach.name} (Desbloqueado)` : ach.name}
                        >
                          {ach.iconUrl && <img src={ach.iconUrl} alt={ach.name} />}
                          <span>{ach.name}</span>
                          {ach.unlocked && (
                            <span className="trophy-chip-check" aria-hidden="true">
                              ✓
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
