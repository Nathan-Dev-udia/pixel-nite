import React from 'react';

interface MediaPixelLogoProps {
  size?: number;
  className?: string;
}

/**
 * Minimalist geometric brand mark for Media Pixel:
 * sleek dark rounded frame, crisp play triangle, and a single glowing pixel accent.
 */
export const MediaPixelLogo: React.FC<MediaPixelLogoProps> = ({ size = 64, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="mpFrameGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0f2540" />
        <stop offset="100%" stopColor="#081220" />
      </linearGradient>
      <linearGradient id="mpPlayGrad" x1="23" y1="19" x2="45" y2="45" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38bdf8" />
        <stop offset="100%" stopColor="#0284c7" />
      </linearGradient>
    </defs>

    {/* Minimalist rounded frame */}
    <rect
      x="6"
      y="6"
      width="52"
      height="52"
      rx="15"
      fill="url(#mpFrameGrad)"
      stroke="rgba(56, 189, 248, 0.35)"
      strokeWidth="2"
    />

    {/* Crisp geometric play mark */}
    <path
      d="M25 21.6c0-1.9 2.1-3.1 3.7-2.1l15.8 10.4c1.5 1 1.5 3.2 0 4.2L28.7 44.5c-1.6 1-3.7-.2-3.7-2.1V21.6z"
      fill="url(#mpPlayGrad)"
    />

    {/* Signature minimalist pixel accent */}
    <rect x="43" y="13" width="8" height="8" rx="2" fill="#7dd3fc" />
    <rect x="36" y="17" width="4.5" height="4.5" rx="1.2" fill="#38bdf8" opacity="0.6" />
  </svg>
);
