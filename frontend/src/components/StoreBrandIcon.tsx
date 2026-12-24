import React from 'react';

export interface StoreBrandMeta {
  id: string;
  label: string;
  color: string;
  bg: string;
}

export function normalizeStoreBrandId(storeId?: string, storeName?: string): string {
  const s = `${storeId || ''} ${storeName || ''}`.trim().toLowerCase();
  if (s.includes('steam')) return 'steam';
  if (s.includes('epic')) return 'epic';
  if (s.includes('nuuvem')) return 'nuuvem';
  if (s.includes('gog')) return 'gog';
  if (s.includes('ubisoft') || s.includes('uplay')) return 'ubisoft';
  if (s.includes('fanatical')) return 'fanatical';
  if (s.includes('greenmangaming') || s.includes('gmg')) return 'greenmangaming';
  if (s.includes('ea ') || s === 'ea' || s.includes('origin')) return 'ea';
  if (s.includes('xbox')) return 'xbox';
  return 'other';
}

export function getStoreBrandMeta(storeId?: string, storeName?: string): StoreBrandMeta {
  const key = normalizeStoreBrandId(storeId, storeName);
  switch (key) {
    case 'steam':
      return { id: 'steam', label: 'Steam', color: '#66c0f4', bg: 'rgba(27, 40, 56, 0.92)' };
    case 'epic':
      return { id: 'epic', label: 'Epic Games', color: '#f8fafc', bg: 'rgba(24, 24, 28, 0.94)' };
    case 'nuuvem':
      return { id: 'nuuvem', label: 'Nuuvem', color: '#38bdf8', bg: 'rgba(6, 52, 92, 0.92)' };
    case 'gog':
      return { id: 'gog', label: 'GOG', color: '#c084fc', bg: 'rgba(62, 24, 88, 0.92)' };
    case 'ubisoft':
      return { id: 'ubisoft', label: 'Ubisoft Connect', color: '#60a5fa', bg: 'rgba(18, 42, 92, 0.92)' };
    case 'fanatical':
      return { id: 'fanatical', label: 'Fanatical', color: '#fb923c', bg: 'rgba(84, 34, 14, 0.92)' };
    case 'greenmangaming':
      return { id: 'greenmangaming', label: 'GreenManGaming', color: '#4ade80', bg: 'rgba(14, 62, 28, 0.92)' };
    case 'ea':
      return { id: 'ea', label: 'EA', color: '#f87171', bg: 'rgba(82, 20, 24, 0.92)' };
    case 'xbox':
      return { id: 'xbox', label: 'Xbox', color: '#4ade80', bg: 'rgba(16, 78, 16, 0.92)' };
    default:
      return { id: 'other', label: storeName || 'Loja', color: '#e2e8f0', bg: 'rgba(30, 41, 59, 0.9)' };
  }
}

interface StoreBrandIconProps {
  storeId?: string;
  storeName?: string;
  size?: number;
  className?: string;
}

export const StoreBrandIcon: React.FC<StoreBrandIconProps> = ({
  storeId,
  storeName,
  size = 18,
  className,
}) => {
  const key = normalizeStoreBrandId(storeId, storeName);
  const style = { width: size, height: size, flexShrink: 0 as const };

  switch (key) {
    case 'steam':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" style={style} className={className} aria-hidden="true">
          <path d="M12 2C6.75 2 2.45 6.06 2.04 11.21l5.35 2.21a2.72 2.72 0 0 1 1.54-.48c.09 0 .18.01.26.02l2.38-3.45v-.05a3.63 3.63 0 1 1 3.63 3.63h-.08l-3.4 2.42c0 .07.01.14.01.21a2.73 2.73 0 0 1-5.4.58l-3.82-1.58A10 10 0 1 0 12 2zm3.2 9.27a1.81 1.81 0 1 0 0-3.62 1.81 1.81 0 0 0 0 3.62zm0-4.4a2.59 2.59 0 1 1 0 5.18 2.59 2.59 0 0 1 0-5.18zm-6.27 6.97a1.9 1.9 0 0 0-.77.16l1.39.58a1.4 1.4 0 1 1-1.08 2.58l-1.35-.56a1.9 1.9 0 1 0 1.81-2.76z" />
        </svg>
      );
    case 'epic':
      return (
        <svg viewBox="0 0 24 24" fill="none" style={style} className={className} aria-hidden="true">
          <path d="M5 3.5h14v12.8L12 21l-7-4.7V3.5z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M9 7.5h6M9 11.2h4.8M9 15h6M9 7.5V15" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    case 'nuuvem':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" style={style} className={className} aria-hidden="true">
          <path d="M7.2 18.5h10.1a4.2 4.2 0 0 0 .8-8.33A5.8 5.8 0 0 0 7.1 8.8a4.9 4.9 0 0 0 .1 9.7z" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M9.6 15.2v-4.4l4.8 4.4v-4.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'gog':
      return (
        <svg viewBox="0 0 24 24" fill="none" style={style} className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="4" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.7" />
          <text x="12" y="15.2" textAnchor="middle" fill="currentColor" fontSize="7.4" fontWeight="900" fontFamily="system-ui, sans-serif">
            GOG
          </text>
        </svg>
      );
    case 'ubisoft':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" style={style} className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 6.8a5.2 5.2 0 1 1-4.8 7.2 3.1 3.1 0 1 1 5.6-2.4" />
        </svg>
      );
    case 'fanatical':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" style={style} className={className} aria-hidden="true">
          <path d="M12 2.5c2.2 3.2 5.5 5.4 5.5 9.6a5.5 5.5 0 1 1-11 0c0-2.4 1.1-4.1 2.2-5.4-.1 1.6.7 2.8 1.9 3.1-.3-2.5.4-5 1.4-7.3z" />
        </svg>
      );
    case 'greenmangaming':
      return (
        <svg viewBox="0 0 24 24" fill="none" style={style} className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 7a5 5 0 1 0 4.6 7H12v-2.4h2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'ea':
      return (
        <svg viewBox="0 0 24 24" fill="none" style={style} className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.7" />
          <text x="12" y="15.3" textAnchor="middle" fill="currentColor" fontSize="8.8" fontWeight="900" fontFamily="system-ui, sans-serif">
            EA
          </text>
        </svg>
      );
    case 'xbox':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" style={style} className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M6.8 6.8c2.6 1.2 4.6 3.5 5.2 5.2.6-1.7 2.6-4 5.2-5.2" />
          <path d="M6.2 17.5c1.6-2.8 3.6-4.7 5.8-5.5 2.2.8 4.2 2.7 5.8 5.5" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={style} className={className} aria-hidden="true">
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
          <path d="M3 6h18" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      );
  }
};
