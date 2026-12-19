/** The drawing behind the e-invitation. Each palette has its own. */
import { type Palette, PALETTE_COLORS } from '@huddle/contracts';
import { useId } from 'react';
import { CARD } from './layout';

const spread = (count: number) => Array.from({ length: count }, (_, i) => i);

/** Sun rays from the top corner. */
function Ember({ color }: { color: string }) {
  return (
    <g transform="translate(1010 60)" fill={color}>
      <circle r="120" opacity="0.5" />
      {spread(24).map((i) => (
        <path key={i} d="M-9 -170 L9 -170 L52 -1800 L-52 -1800 Z" transform={`rotate(${i * 15})`} opacity={i % 2 ? 0.07 : 0.14} />
      ))}
    </g>
  );
}

/** Two large snow crystals. */
function Frost({ color }: { color: string }) {
  const crystal = (x: number, y: number, scale: number, opacity: number) => (
    <g transform={`translate(${x} ${y}) scale(${scale}) rotate(12)`} stroke={color} strokeWidth="13" strokeLinecap="round" fill="none" opacity={opacity}>
      {spread(6).map((i) => (
        <path key={i} d="M0 0 V-300 M0 -110 L-55 -165 M0 -110 L55 -165 M0 -195 L-62 -257 M0 -195 L62 -257" transform={`rotate(${i * 60})`} />
      ))}
    </g>
  );
  return (
    <>
      {crystal(940, 190, 1.15, 0.22)}
      {crystal(130, 830, 0.6, 0.14)}
    </>
  );
}

/** Rows of fir trees. */
function Pine({ color }: { color: string }) {
  const row = (y: number, size: number, count: number, opacity: number, shift: number) => (
    <g fill={color} opacity={opacity}>
      {spread(count).map((i) => (
        <path
          key={i}
          transform={`translate(${shift + (i * CARD.width) / (count - 1)} ${y}) scale(${size * (1 + (i % 3) * 0.16)})`}
          d="M0 -260 L70 -130 H36 L96 -20 H48 L118 110 V400 H-118 V110 L-48 -20 H-96 L-36 -130 H-70 Z"
        />
      ))}
    </g>
  );
  return (
    <>
      <circle cx="900" cy="170" r="110" fill={color} opacity="0.3" />
      {row(760, 1, 8, 0.07, 30)}
      {row(960, 1.25, 6, 0.1, -50)}
    </>
  );
}

/** Ribbons of light. */
function Aurora({ color }: { color: string }) {
  return (
    <g fill="none" stroke={color} strokeLinecap="round">
      {spread(7).map((i) => (
        <path
          key={i}
          d={`M-80 ${520 - i * 74} C 260 ${250 - i * 74}, 520 ${820 - i * 84}, 1180 ${190 - i * 60}`}
          strokeWidth={66 - i * 6}
          opacity={0.2 - i * 0.022}
        />
      ))}
    </g>
  );
}

const ART: Record<Palette, typeof Ember> = { ember: Ember, frost: Frost, pine: Pine, aurora: Aurora };

export function CardArt({ palette }: { palette: Palette }) {
  const id = useId();
  const c = PALETTE_COLORS[palette];
  const Art = ART[palette];
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c.bg} />
          <stop offset="1" stopColor={c.bg2} />
        </linearGradient>
      </defs>
      <rect width={CARD.width} height={CARD.height} fill={`url(#${id})`} />
      <Art color={c.accent} />
    </>
  );
}
