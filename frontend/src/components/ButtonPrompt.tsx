import React from 'react';
import { InputMode } from '../types';

export type PromptAction =
  | 'dpad'
  | 'dpad-ud'
  | 'confirm'
  | 'back'
  | 'edit'
  | 'metadata'
  | 'prev-tab'
  | 'next-tab'
  | 'shoulders'
  | 'home'
  | 'options'
  | 'fullscreen';

interface ButtonPromptProps {
  mode: InputMode;
  action: PromptAction;
  size?: 'sm' | 'md';
}

interface PromptItemProps {
  mode: InputMode;
  action: PromptAction;
  label: string;
}

const KEYBOARD_LABELS: Record<PromptAction, string> = {
  dpad: 'Setas',
  'dpad-ud': '↑ / ↓',
  confirm: 'Enter',
  back: 'Esc',
  edit: 'E',
  metadata: 'Y',
  'prev-tab': 'Shift+Tab',
  'next-tab': 'Tab',
  shoulders: 'Tab',
  home: 'Home',
  options: 'O',
  fullscreen: 'F11',
};

function renderDpad(verticalOnly: boolean, cls: string) {
  const inactive = 'rgba(255,255,255,0.22)';
  const active = '#f3f6ff';
  return (
    <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="9" y="2" width="6" height="7.5" rx="1.6" fill={active} />
      <rect x="9" y="14.5" width="6" height="7.5" rx="1.6" fill={active} />
      <rect x="2" y="9" width="7.5" height="6" rx="1.6" fill={verticalOnly ? inactive : active} />
      <rect
        x="14.5"
        y="9"
        width="7.5"
        height="6"
        rx="1.6"
        fill={verticalOnly ? inactive : active}
      />
      <rect x="9" y="9" width="6" height="6" fill="#2c3345" />
      <circle cx="12" cy="12" r="1.4" fill={verticalOnly ? '#6b758c' : '#8b95ab'} />
    </svg>
  );
}

function renderBumper(label: string, side: 'left' | 'right', cls: string) {
  const path =
    side === 'left'
      ? 'M3 10.5C3 6.8 6.4 4.5 11.5 4.5H27C28.7 4.5 30 5.8 30 7.5V16.5C30 18.2 28.7 19.5 27 19.5H6C4.3 19.5 3 18.2 3 16.5V10.5Z'
      : 'M30 10.5C30 6.8 26.6 4.5 21.5 4.5H6C4.3 4.5 3 5.8 3 7.5V16.5C3 18.2 4.3 19.5 6 19.5H27C28.7 19.5 30 18.2 30 16.5V10.5Z';

  return (
    <svg className={`${cls} btn-prompt-bumper`} viewBox="0 0 33 24" aria-hidden="true">
      <path d={path} fill="#252c3d" stroke="rgba(255,255,255,0.42)" strokeWidth="1.5" />
      <text
        x="16.5"
        y="12.4"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#f4f6fb"
        fontSize="10"
        fontWeight="700"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        {label}
      </text>
    </svg>
  );
}

function renderDs4Button(action: PromptAction, cls: string) {
  switch (action) {
    case 'confirm':
      return (
        <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#1b2232" stroke="#5ea7ff" strokeWidth="1.8" />
          <path
            d="M8.2 8.2L15.8 15.8M15.8 8.2L8.2 15.8"
            stroke="#5ea7ff"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'back':
      return (
        <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#1b2232" stroke="#ff6b6b" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="4.8" fill="none" stroke="#ff6b6b" strokeWidth="2.2" />
        </svg>
      );
    case 'edit':
      return (
        <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#1b2232" stroke="#f08cc8" strokeWidth="1.8" />
          <rect
            x="7.7"
            y="7.7"
            width="8.6"
            height="8.6"
            rx="0.8"
            fill="none"
            stroke="#f08cc8"
            strokeWidth="2.1"
          />
        </svg>
      );
    case 'metadata':
      return (
        <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#1b2232" stroke="#4fd19b" strokeWidth="1.8" />
          <polygon
            points="12,6.9 17,15.6 7,15.6"
            fill="none"
            stroke="#4fd19b"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'prev-tab':
      return renderBumper('L1', 'left', cls);
    case 'next-tab':
      return renderBumper('R1', 'right', cls);
    case 'shoulders':
      return (
        <span className="btn-prompt-pair">
          {renderBumper('L1', 'left', cls)}
          {renderBumper('R1', 'right', cls)}
        </span>
      );
    case 'home':
      return (
        <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#161c28" stroke="rgba(255,255,255,0.52)" strokeWidth="1.6" />
          <text
            x="12"
            y="12.5"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#f4f6fb"
            fontSize="8.8"
            fontWeight="800"
            letterSpacing="0.02em"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            PS
          </text>
        </svg>
      );
    case 'dpad':
      return renderDpad(false, cls);
    case 'dpad-ud':
      return renderDpad(true, cls);
    case 'options':
      return (
        <svg className={`${cls} btn-prompt-bumper`} viewBox="0 0 33 24" aria-hidden="true">
          <rect x="3" y="5" width="27" height="14" rx="7" fill="#1e2536" stroke="rgba(255,255,255,0.48)" strokeWidth="1.5" />
          <path d="M11 9.2h11M11 12h11M11 14.8h11" stroke="#f4f6fb" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'fullscreen':
      return <kbd className="keycap">F11</kbd>;
  }
}

function renderXboxCircle(letter: string, color: string, bg: string, cls: string) {
  return (
    <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" fill={bg} stroke={color} strokeWidth="1.8" />
      <text
        x="12"
        y="12.6"
        textAnchor="middle"
        dominantBaseline="central"
        fill={color}
        fontSize="12"
        fontWeight="800"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        {letter}
      </text>
    </svg>
  );
}

function renderXboxButton(action: PromptAction, cls: string) {
  switch (action) {
    case 'confirm':
      return renderXboxCircle('A', '#35c759', 'rgba(53, 199, 89, 0.16)', cls);
    case 'back':
      return renderXboxCircle('B', '#ef5350', 'rgba(239, 83, 80, 0.16)', cls);
    case 'edit':
      return renderXboxCircle('X', '#42a5f5', 'rgba(66, 165, 245, 0.16)', cls);
    case 'metadata':
      return renderXboxCircle('Y', '#f7c948', 'rgba(247, 201, 72, 0.16)', cls);
    case 'prev-tab':
      return renderBumper('LB', 'left', cls);
    case 'next-tab':
      return renderBumper('RB', 'right', cls);
    case 'shoulders':
      return (
        <span className="btn-prompt-pair">
          {renderBumper('LB', 'left', cls)}
          {renderBumper('RB', 'right', cls)}
        </span>
      );
    case 'home':
      return (
        <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#18221e" stroke="#4ade80" strokeWidth="1.6" />
          <path
            d="M7.2 6.8C9.2 8.2 10.8 9.9 12 11.4C13.2 9.9 14.8 8.2 16.8 6.8"
            fill="none"
            stroke="#e8f5ee"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M7.1 17C8.2 14.4 9.9 12.6 12 11.4C14.1 12.6 15.8 14.4 16.9 17"
            fill="none"
            stroke="#e8f5ee"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'dpad':
      return renderDpad(false, cls);
    case 'dpad-ud':
      return renderDpad(true, cls);
    case 'options':
      return (
        <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#1b2232" stroke="rgba(255,255,255,0.5)" strokeWidth="1.6" />
          <path d="M7.5 8.8h9M7.5 12h9M7.5 15.2h9" stroke="#f4f6fb" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'fullscreen':
      return <kbd className="keycap">F11</kbd>;
  }
}

export const ButtonPrompt: React.FC<ButtonPromptProps> = ({ mode, action, size = 'md' }) => {
  if (mode === 'keyboard') {
    return <kbd className={`keycap ${size === 'sm' ? 'keycap-sm' : ''}`}>{KEYBOARD_LABELS[action]}</kbd>;
  }
  const cls = `btn-prompt ${size === 'sm' ? 'btn-prompt-sm' : ''}`;
  return mode === 'ds4' ? renderDs4Button(action, cls) : renderXboxButton(action, cls);
};

export const PromptItem: React.FC<PromptItemProps> = ({ mode, action, label }) => (
  <span className="prompt-item">
    <ButtonPrompt mode={mode} action={action} />
    <span>{label}</span>
  </span>
);
