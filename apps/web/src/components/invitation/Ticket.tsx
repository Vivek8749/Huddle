/** The tear-off strip at the foot of the e-invitation: when, where, and a QR code for the live page. */
import { type EventDetails, formatTime, PALETTE_COLORS } from '@huddle/contracts';
import { useId } from 'react';
import { textWidth, wrapText } from '../../lib/text-fit';
import { CARD, HEADLINE_FONT, TEXT_FONT } from './layout';

const BOX = { x: 56, y: 956, width: CARD.width - 112, height: 338 };
const TEAR = 716;
const DETAILS = { x: 296, width: TEAR - 296 - 24 };

/** Event times are wall-clock times at the venue, so read them without a time zone. */
const part = (value: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));

function venueLines(name: string): string[] {
  const lines = wrapText(name, DETAILS.width / 30, (s) => textWidth(s, TEXT_FONT, 500));
  return lines.length > 2 ? [lines[0]!, `${lines[1]!.slice(0, -1).trimEnd()}…`] : lines;
}

export function Ticket({ details, qr }: { details: EventDetails; qr: string | null }) {
  const id = useId();
  const c = PALETTE_COLORS[details.invitation.palette];
  const { startsAt, endsAt } = details;
  const sameDay = startsAt.slice(0, 10) === endsAt.slice(0, 10);
  const until = sameDay ? formatTime(endsAt) : part(endsAt, { weekday: 'short', day: 'numeric', month: 'short' });
  const rows = [
    { text: part(startsAt, { weekday: 'long' }), size: 44, weight: 800 },
    { text: `${formatTime(startsAt)} – ${until}`, size: 32, weight: 600 },
    ...venueLines(details.locations[0]?.name ?? '').map((text) => ({ text, size: 30, weight: 500 })),
  ];
  const rowHeight = 46;
  const firstRow = BOX.y + BOX.height / 2 - ((rows.length - 1) * rowHeight) / 2 + 12;
  const middle = BOX.y + BOX.height / 2;

  return (
    <g fontFamily={TEXT_FONT} fill={c.bg}>
      <defs>
        <mask id={id}>
          <rect {...BOX} rx="40" fill="#fff" />
          <circle cx={TEAR} cy={BOX.y} r="22" fill="#000" />
          <circle cx={TEAR} cy={BOX.y + BOX.height} r="22" fill="#000" />
        </mask>
      </defs>
      <rect {...BOX} fill={c.ink} mask={`url(#${id})`} />
      <line x1={TEAR} x2={TEAR} y1={BOX.y + 40} y2={BOX.y + BOX.height - 34} stroke={c.bg} strokeOpacity="0.35" strokeWidth="4" strokeDasharray="2 14" strokeLinecap="round" />

      <g textAnchor="middle">
        <text x="176" y={middle - 70} fontSize="38" fontWeight="800" letterSpacing="5" fill={c.bg2}>
          {part(startsAt, { month: 'short' }).toUpperCase()}
        </text>
        <text x="176" y={middle + 88} fontSize="158" fontFamily={HEADLINE_FONT}>
          {part(startsAt, { day: 'numeric' })}
        </text>
      </g>
      {rows.map((row, i) => (
        <text key={i} x={DETAILS.x} y={firstRow + i * rowHeight} fontSize={row.size} fontWeight={row.weight}>
          {row.text}
        </text>
      ))}

      {qr && <image href={qr} x="758" y={BOX.y + 30} width="224" height="224" />}
      <text x="870" y={BOX.y + 296} fontSize="25" fontWeight="700" textAnchor="middle">
        Scan to RSVP
      </text>
    </g>
  );
}
