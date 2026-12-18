/** Organization branding: logo tile and palette picker. */
import { PALETTE_COLORS, PALETTES, type Palette } from '@huddle/contracts';
import { cx } from './ui';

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
      className={cx('inline-flex shrink-0 items-center justify-center font-display font-bold ring-1 ring-white/20', sizes[size], className)}
      style={{ backgroundImage: `linear-gradient(135deg, ${c.bg2}, ${c.bg})`, color: c.accent }}
    >
      {initials(name)}
    </span>
  );
}

export function PalettePicker({ value, onChange, disabled }: { value: Palette; onChange: (p: Palette) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Colour palette">
      {PALETTES.map((p) => (
        <button
          key={p}
          type="button"
          disabled={disabled}
          onClick={() => onChange(p)}
          className={cx(
            'flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold capitalize disabled:opacity-60',
            value === p ? 'border-slate-900 ring-2 ring-slate-900/10' : 'border-slate-200',
          )}
          aria-pressed={value === p}
        >
          <span className="size-4 rounded-full" style={{ background: `linear-gradient(135deg, ${PALETTE_COLORS[p].bg}, ${PALETTE_COLORS[p].bg2})` }} />
          {p}
        </button>
      ))}
    </div>
  );
}
