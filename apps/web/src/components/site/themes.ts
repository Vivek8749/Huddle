/** The five page themes. Each is a skin for the shared event body plus its own hero (SitePage.tsx). */
import type { Theme } from '@huddle/contracts';
import { CLASSIC_SKIN, type Skin } from '../EventView';

export interface ThemeStyle {
  /** Page background and base text colour. */
  page: string;
  /** True when the hero is dark (light text on top). */
  darkHero: boolean;
  skin: Skin;
}

export const THEME_STYLES: Record<Theme, ThemeStyle> = {
  classic: { page: 'bg-slate-50 text-slate-900', darkHero: true, skin: CLASSIC_SKIN },
  poster: {
    page: 'bg-[#fff8e7] text-slate-950',
    darkHero: false,
    skin: {
      card: 'rounded-xl border-2 border-slate-950 bg-white shadow-[4px_4px_0_0_#0f172a]',
      title: 'text-slate-950',
      text: 'text-slate-800',
      muted: 'text-slate-600',
      heading: 'text-3xl font-black tracking-tight uppercase',
      note: 'rounded-xl border-2 border-slate-950 bg-white',
      access: 'bg-[var(--accent)]/15 text-slate-950',
      pill: 'bg-slate-950 text-white',
    },
  },
  summit: {
    page: 'bg-white text-slate-900',
    darkHero: false,
    skin: {
      card: 'rounded-lg border border-slate-200 bg-white shadow-sm',
      title: 'text-slate-900',
      text: 'text-slate-600',
      muted: 'text-slate-500',
      heading: 'text-xl font-semibold tracking-tight',
      note: 'rounded-lg bg-slate-50 ring-1 ring-slate-200',
      access: 'bg-sky-50 text-sky-900',
      pill: 'bg-slate-100 text-slate-600',
      venueColors: true,
    },
  },
  night: {
    page: 'bg-slate-950 text-slate-100',
    darkHero: true,
    skin: {
      card: 'rounded-2xl border border-white/10 bg-white/[0.04]',
      title: 'text-white',
      text: 'text-slate-300',
      muted: 'text-slate-400',
      heading: 'text-2xl font-black tracking-tight text-white [text-shadow:0_0_18px_var(--accent)]',
      note: 'rounded-xl bg-white/[0.04] ring-1 ring-white/10',
      access: 'bg-sky-400/10 text-sky-100',
      pill: 'bg-white/10 text-slate-200',
    },
  },
  editorial: {
    page: 'bg-[#faf7f2] text-stone-900',
    darkHero: false,
    skin: {
      card: 'rounded-none border border-stone-200 bg-white',
      title: 'text-stone-900',
      text: 'text-stone-700',
      muted: 'text-stone-500',
      heading: 'font-display text-3xl font-normal italic',
      note: 'border-l-2 border-[var(--accent)] bg-white',
      access: 'bg-stone-100 text-stone-800',
      pill: 'bg-stone-100 text-stone-600',
    },
  },
};

/** Black or white, whichever reads better on the given colour. */
export function inkOn(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? '#0f172a' : '#ffffff';
}

export const ACCENT_PRESETS = ['#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#2563eb', '#06b6d4', '#10b981', '#84cc16'];
