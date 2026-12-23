import React from 'react';

export type TrophyTier = 'platinum' | 'gold' | 'silver' | 'bronze' | 'locked';

export interface TrophyTierCounts {
  platinum: number;
  gold: number;
  silver: number;
  bronze: number;
}

/**
 * Estimates PlayStation-style tier breakdown (Platinum / Gold / Silver / Bronze)
 * from a game's total and unlocked achievement counts while keeping
 * gold + silver + bronze === clampedUnlocked.
 */
export function computeTrophyTiers(unlocked: number, total: number): TrophyTierCounts {
  const safeTotal = Math.max(0, Math.floor(total || 0));
  const safeUnlocked = Math.max(0, Math.floor(unlocked || 0));
  const u = safeTotal > 0 ? Math.min(safeUnlocked, safeTotal) : safeUnlocked;
  const platinum = safeTotal > 0 && u >= safeTotal ? 1 : 0;

  if (u === 0) {
    return { platinum: 0, gold: 0, silver: 0, bronze: 0 };
  }

  let gold = Math.floor(u * 0.12);
  if (platinum === 1 && safeTotal >= 5 && gold < 1) {
    gold = 1;
  }

  let silver = Math.floor(u * 0.28);
  if (u >= 3 && silver < 1) {
    silver = 1;
  }

  if (gold + silver > u) {
    silver = Math.max(0, u - gold);
  }
  const bronze = Math.max(0, u - gold - silver);

  return { platinum, gold, silver, bronze };
}

export function getAchievementTier(index: number, total: number): Exclude<TrophyTier, 'locked'> {
  if (total > 0 && index === 0) return 'gold';
  if (index % 5 === 0) return 'gold';
  if (index % 3 === 0) return 'silver';
  return 'bronze';
}

export function getTierLabel(tier: TrophyTier): string {
  switch (tier) {
    case 'platinum':
      return 'Troféu de Platina';
    case 'gold':
      return 'Troféu de Ouro';
    case 'silver':
      return 'Troféu de Prata';
    case 'bronze':
      return 'Troféu de Bronze';
    case 'locked':
      return 'Bloqueado';
  }
}

interface TrophyTierIconProps {
  tier: TrophyTier;
  size?: number;
  className?: string;
  title?: string;
}

export const TrophyTierIcon: React.FC<TrophyTierIconProps> = ({
  tier,
  size = 20,
  className = '',
  title,
}) => {
  const gradId = `trophy-${tier}-grad`;
  const cupStops =
    tier === 'platinum'
      ? ['#e0f2fe', '#7dd3fc', '#38bdf8', '#0284c7']
      : tier === 'gold'
      ? ['#fef08a', '#facc15', '#d97706', '#92400e']
      : tier === 'silver'
      ? ['#f8fafc', '#cbd5e1', '#94a3b8', '#475569']
      : tier === 'bronze'
      ? ['#fed7aa', '#ea580c', '#b45309', '#78350f']
      : ['#cbd5e1', '#94a3b8', '#64748b', '#475569'];

  if (tier === 'locked') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={`trophy-tier-svg trophy-tier-locked ${className}`}
        aria-label={title || 'Bloqueado'}
        role="img"
      >
        <path
          d="M6.5 4h11v4.2a5.5 5.5 0 0 1-11 0V4Z"
          fill="#e2e8f0"
          fillOpacity="0.92"
        />
        <path
          d="M6.5 6H4.2a1.8 1.8 0 0 0-1.7 2.4C3 10 4.5 11 6.8 11"
          stroke="#e2e8f0"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M17.5 6h2.3a1.8 1.8 0 0 1 1.7 2.4C21 10 19.5 11 17.2 11"
          stroke="#e2e8f0"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M12 13.5v4.3M8.5 19.8h7"
          stroke="#e2e8f0"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <rect x="13.5" y="13.2" width="7.2" height="6.2" rx="1.2" fill="#0f172a" />
        <rect x="14.2" y="14" width="5.8" height="4.8" rx="0.9" fill="#e2e8f0" />
        <path
          d="M15.6 14v-1.2a1.5 1.5 0 0 1 3 0V14"
          stroke="#e2e8f0"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <circle cx="17.1" cy="16.4" r="0.85" fill="#0f172a" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`trophy-tier-svg trophy-tier-${tier} ${className}`}
      aria-label={title || getTierLabel(tier)}
      role="img"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={cupStops[0]} />
          <stop offset="38%" stopColor={cupStops[1]} />
          <stop offset="72%" stopColor={cupStops[2]} />
          <stop offset="100%" stopColor={cupStops[3]} />
        </linearGradient>
        {tier === 'platinum' && (
          <radialGradient id="trophy-plat-glow" cx="50%" cy="38%" r="55%">
            <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#38bdf8" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
          </radialGradient>
        )}
      </defs>

      {tier === 'platinum' && (
        <circle cx="12" cy="10.5" r="9.5" fill="url(#trophy-plat-glow)" />
      )}

      {/* Handles */}
      <path
        d="M6.8 5.6H4.3a1.6 1.6 0 0 0-1.5 2.1c.55 1.8 2 3 4.3 3.2"
        stroke={`url(#${gradId})`}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.2 5.6h2.5a1.6 1.6 0 0 1 1.5 2.1c-.55 1.8-2 3-4.3 3.2"
        stroke={`url(#${gradId})`}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Cup */}
      <path
        d="M6.5 3.6h11v4.7a5.5 5.5 0 0 1-11 0V3.6Z"
        fill={`url(#${gradId})`}
        stroke={cupStops[0]}
        strokeOpacity="0.55"
        strokeWidth="0.6"
      />

      {/* Highlight sheen */}
      <path
        d="M8.7 5.2h1.6v3.2c0 1.2.4 2.2 1 2.9-.9-.2-2.6-1.2-2.6-3.2V5.2Z"
        fill="#ffffff"
        fillOpacity={tier === 'platinum' ? '0.65' : '0.42'}
      />

      {/* Stem & base */}
      <path d="M10.8 13.5h2.4v3.8h-2.4z" fill={`url(#${gradId})`} />
      <path
        d="M8.2 17.3h7.6l1 2.5H7.2l1-2.5Z"
        fill={`url(#${gradId})`}
        stroke={cupStops[0]}
        strokeOpacity="0.4"
        strokeWidth="0.5"
      />
      <rect x="6.4" y="19.6" width="11.2" height="1.6" rx="0.8" fill={`url(#${gradId})`} />
    </svg>
  );
};
