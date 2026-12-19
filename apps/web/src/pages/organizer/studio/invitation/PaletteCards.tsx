/** Pick the look of the e-invitation from miniature cards. */
import { type Palette, PALETTE_COLORS, PALETTES } from '@huddle/contracts';
import { CardArt } from '../../../../components/invitation/CardArt';
import { CARD } from '../../../../components/invitation/layout';

export function PaletteCards({ value, onChange }: { value: Palette; onChange: (palette: Palette) => void }) {
  return (
    <div className="invite-looks" role="group" aria-label="Look">
      {PALETTES.map((palette) => (
        <button key={palette} type="button" aria-pressed={value === palette} onClick={() => onChange(palette)}>
          <svg viewBox={`0 0 ${CARD.width} ${CARD.height}`} aria-hidden>
            <CardArt palette={palette} />
            <rect x="90" y="950" width={CARD.width - 180} height="290" rx="60" fill={PALETTE_COLORS[palette].ink} />
          </svg>
          <span>{palette}</span>
        </button>
      ))}
    </div>
  );
}
