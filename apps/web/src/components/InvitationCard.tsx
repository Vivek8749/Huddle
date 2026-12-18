/**
 * The e-invitation: a 4:5 card (fits Instagram/WhatsApp) with a QR code that opens the
 * live event page, so a printed or forwarded invite never goes stale.
 */
import { type EventDetails, formatDate, formatTime, PALETTE_COLORS } from '@huddle/contracts';
import QRCode from 'qrcode';
import { forwardRef, useEffect, useState } from 'react';

const W = 1080;
const H = 1350;

function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = (line + ' ' + word).trim();
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1]!.replace(/\s*\S*$/, '') + '…';
    return kept;
  }
  return lines;
}

function Snowflake({ x, y, size, color, opacity }: { x: number; y: number; size: number; color: string; opacity: number }) {
  const arms = [0, 60, 120];
  return (
    <g transform={`translate(${x} ${y})`} stroke={color} strokeWidth={size / 9} strokeLinecap="round" opacity={opacity}>
      {arms.map((a) => (
        <line key={a} x1={-size} y1={0} x2={size} y2={0} transform={`rotate(${a})`} />
      ))}
    </g>
  );
}

export const InvitationCard = forwardRef<SVGSVGElement, { details: EventDetails; url: string; className?: string }>(
  function InvitationCard({ details, url, className }, ref) {
    const c = PALETTE_COLORS[details.invitation.palette];
    const [qr, setQr] = useState<string | null>(null);

    useEffect(() => {
      let alive = true;
      QRCode.toDataURL(url, { margin: 1, width: 440, color: { dark: '#0f172a', light: '#ffffff' } })
        .then((data) => alive && setQr(data))
        .catch(() => alive && setQr(null));
      return () => {
        alive = false;
      };
    }, [url]);

    const headline = wrap(details.invitation.headline, 20, 3);
    const message = wrap(details.invitation.message, 44, 4);
    const venue = details.locations[0]?.name ?? '';
    const flakes = Array.from({ length: 16 }, (_, i) => ({
      x: (i * 173) % W,
      y: (i * 311) % (H - 420),
      size: 10 + ((i * 7) % 4) * 6,
      opacity: 0.12 + ((i * 3) % 4) * 0.06,
    }));
    const headlineY = 300;
    const afterHeadline = headlineY + headline.length * 92;

    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${W} ${H}`}
        className={className}
        role="img"
        aria-label={`Invitation: ${details.invitation.headline}`}
      >
        <defs>
          <linearGradient id="inv-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={c.bg} />
            <stop offset="1" stopColor={c.bg2} />
          </linearGradient>
        </defs>
        <rect width={W} height={H} fill="url(#inv-bg)" />
        {flakes.map((f, i) => (
          <Snowflake key={i} {...f} color={c.accent} />
        ))}
        <rect x="48" y="48" width={W - 96} height={H - 96} rx="36" fill="none" stroke={c.accent} strokeOpacity="0.45" strokeWidth="3" />

        <text x="110" y="190" fill={c.accent} fontFamily="Inter, Helvetica, Arial, sans-serif" fontSize="30" fontWeight="700" letterSpacing="8">
          YOU’RE INVITED
        </text>
        {headline.map((line, i) => (
          <text key={i} x="106" y={headlineY + i * 92} fill={c.ink} fontFamily="Fraunces, Georgia, serif" fontSize="82" fontWeight="700">
            {line}
          </text>
        ))}

        <g fontFamily="Inter, Helvetica, Arial, sans-serif" fill={c.ink}>
          <text x="110" y={afterHeadline + 40} fontSize="38" fontWeight="700">
            {formatDate(details.startsAt)}
          </text>
          <text x="110" y={afterHeadline + 92} fontSize="34" fill={c.muted}>
            {formatTime(details.startsAt)} – {formatTime(details.endsAt)}
            {venue ? ` · ${venue.length > 30 ? venue.slice(0, 29) + '…' : venue}` : ''}
          </text>
          {message.map((line, i) => (
            <text key={i} x="110" y={afterHeadline + 180 + i * 48} fontSize="34" fill={c.ink} opacity="0.92">
              {line}
            </text>
          ))}
        </g>

        <g transform={`translate(110 ${H - 380})`}>
          <rect width="260" height="260" rx="24" fill="#ffffff" />
          {qr && <image href={qr} x="18" y="18" width="224" height="224" />}
          <g fontFamily="Inter, Helvetica, Arial, sans-serif">
            <text x="300" y="80" fill={c.ink} fontSize="36" fontWeight="700">
              Scan for live details
            </text>
            <text x="300" y="130" fill={c.muted} fontSize="28">
              This link always shows the
            </text>
            <text x="300" y="168" fill={c.muted} fontSize="28">
              latest time and venue.
            </text>
            <text x="300" y="232" fill={c.accent} fontSize="26" fontWeight="600">
              Huddle · {details.hostName.slice(0, 32)}
            </text>
          </g>
        </g>
      </svg>
    );
  },
);

/** Render the card SVG to a PNG and download it. */
export async function downloadPng(svg: SVGSVGElement, filename: string): Promise<void> {
  const source = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not render the invitation'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.getContext('2d')!.drawImage(img, 0, 0, W, H);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not render the invitation');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  } finally {
    URL.revokeObjectURL(url);
  }
}
