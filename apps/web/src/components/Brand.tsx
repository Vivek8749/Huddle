/** Organization branding: logo tile, colours and palette picker. */
import { PALETTE_COLORS, PALETTES, type Palette } from '@huddle/contracts';
import { Check } from 'lucide-react';
import type { CSSProperties } from 'react';
import { cx } from './ui';
import './brand.css';

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

export function OrgLogo({ name, palette, size = 'md', className }: { name: string; palette: Palette; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const c = PALETTE_COLORS[palette];
  const sizes = { sm: 'size-7 text-[11px] rounded-lg', md: 'size-10 text-sm rounded-xl', lg: 'size-16 text-xl rounded-2xl' };
  return (
    <span
      aria-hidden
      className={cx('inline-flex shrink-0 items-center justify-center font-extrabold ring-1 ring-white/20', sizes[size], className)}
      style={{ backgroundImage: `linear-gradient(135deg, ${c.bg2}, ${c.bg})`, color: c.accent }}
    >
      {initials(name)}
    </span>
  );
}

/** The organization's colours as CSS variables, for anything drawn in its brand. */
export function brandVars(palette: Palette): CSSProperties {
  const c = PALETTE_COLORS[palette];
  return { '--org-bg': c.bg, '--org-bg2': c.bg2, '--org-ink': c.ink, '--org-accent': c.accent, '--org-muted': c.muted } as CSSProperties;
}

/** Each palette as a small card in its own colours. */
export function PalettePicker({ value, onChange, disabled }: { value: Palette; onChange: (p: Palette) => void; disabled?: boolean }) {
  return (
    <div className="palette-picker" role="group" aria-label="Brand colours">
      {PALETTES.map((p) => (
        <button key={p} type="button" disabled={disabled} onClick={() => onChange(p)} aria-pressed={value === p} style={brandVars(p)}>
          {value === p && <Check aria-hidden />}
          <span>{p}</span>
        </button>
      ))}
    </div>
  );
}
