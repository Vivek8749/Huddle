/**
 * The e-invitation: a 4:5 card (fits Instagram/WhatsApp) with a QR code that opens the
 * live event page, so a printed or forwarded invite never goes stale.
 */
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/dm-sans/index.css';
import { type EventDetails, PALETTE_COLORS } from '@huddle/contracts';
import QRCode from 'qrcode';
import { type Ref, useEffect, useMemo, useState } from 'react';
import { CardArt } from './invitation/CardArt';
import { CARD, HEADLINE_FONT, layoutCard, TEXT_FONT, type TextBlock, useCardFonts } from './invitation/layout';
import { Ticket } from './invitation/Ticket';

function useQr(url: string, dark: string): string | null {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { margin: 0, width: 448, color: { dark, light: '#ffffff00' } })
      .then((data) => alive && setQr(data))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [url, dark]);
  return qr;
}

function Lines({ block, ...style }: { block: TextBlock; fontFamily: string; fontWeight: number; fill: string }) {
  return (
    <g fontSize={block.size} {...style}>
      {block.lines.map((line, i) => (
        <text key={i} x={block.x} y={block.y + block.baseline + i * block.lineHeight}>
          {line}
        </text>
      ))}
    </g>
  );
}

export function InvitationCard({
  details,
  url,
  className,
  editing,
  ref,
}: {
  details: EventDetails;
  url: string;
  className?: string;
  /** The text being edited on top of the card, which the card leaves out. */
  editing?: 'headline' | 'message' | null;
  ref?: Ref<SVGSVGElement>;
}) {
  const fontsReady = useCardFonts();
  const { headline, message, palette } = details.invitation;
  const c = PALETTE_COLORS[palette];
  const qr = useQr(url, c.bg);
  // Measured again once the fonts arrive.
  const layout = useMemo(() => layoutCard(headline, message), [headline, message, fontsReady]);

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${CARD.width} ${CARD.height}`}
      className={className}
      role="img"
      aria-label={`Invitation: ${headline}. ${message}`}
    >
      <CardArt palette={palette} />
      <g fontFamily={TEXT_FONT} fontSize="30" fontWeight="800" fill={c.accent}>
        <text x="80" y="128" letterSpacing="6">
          YOU’RE INVITED
        </text>
        {details.hostName && (
          <text x={CARD.width - 80} y="128" textAnchor="end" fontWeight="600" fill={c.ink}>
            {details.hostName.length > 30 ? `${details.hostName.slice(0, 29)}…` : details.hostName}
          </text>
        )}
      </g>
      {editing !== 'headline' && <Lines block={layout.headline} fontFamily={HEADLINE_FONT} fontWeight={400} fill={c.ink} />}
      {editing !== 'message' && <Lines block={layout.message} fontFamily={TEXT_FONT} fontWeight={500} fill={c.ink} />}
      <Ticket details={details} qr={qr} />
    </svg>
  );
}
