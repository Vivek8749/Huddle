import type { Palette } from './event.js';

/** Colours for each invitation palette, shared by the web app and the emails. */
export const PALETTE_COLORS: Record<Palette, { bg: string; bg2: string; ink: string; accent: string; muted: string }> = {
  frost: { bg: '#0f2a4a', bg2: '#1f5c8f', ink: '#f4f8ff', accent: '#9fd3ff', muted: '#c9dcf2' },
  ember: { bg: '#4a1414', bg2: '#9a3412', ink: '#fff7ed', accent: '#fbbf24', muted: '#fed7aa' },
  pine: { bg: '#0f2e22', bg2: '#1e6b4f', ink: '#f0fdf4', accent: '#bef264', muted: '#bbf7d0' },
  aurora: { bg: '#1e1442', bg2: '#0f766e', ink: '#f5f3ff', accent: '#5eead4', muted: '#ddd6fe' },
};
