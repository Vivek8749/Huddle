/** Email templates: invitation, update for guests, instructions for staff. Plain table layout for email clients. */
import { type Brief, type EventDetails, formatRange, PALETTE_COLORS } from '@huddle/contracts';
import type { Mail } from '../integrations/mailer.js';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function layout(details: EventDetails, inner: string): string {
  const c = PALETTE_COLORS[details.invitation.palette];
  return `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:${c.bg};background-image:linear-gradient(135deg,${c.bg},${c.bg2});padding:28px 32px;color:${c.ink}">
<div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${c.accent}">Huddle</div>
<div style="font-size:24px;font-weight:700;margin-top:6px">${esc(details.title)}</div>
<div style="font-size:14px;margin-top:6px;color:${c.muted}">${esc(formatRange(details.startsAt, details.endsAt))}</div>
</td></tr>
<tr><td style="padding:28px 32px;font-size:15px;line-height:1.6">${inner}</td></tr>
<tr><td style="padding:16px 32px 28px;font-size:12px;color:#6b7280">Sent by ${esc(details.hostName || 'the organizer')} with Huddle. The event page always shows the latest details.</td></tr>
</table></td></tr></table></body></html>`;
}

function button(href: string, label: string, color: string): string {
  return `<a href="${esc(href)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;margin:6px 8px 6px 0">${esc(label)}</a>`;
}

export function invitationEmail(details: EventDetails, eventUrl: string): Mail {
  const c = PALETTE_COLORS[details.invitation.palette];
  const html = layout(
    details,
    `<p style="font-size:20px;font-weight:700;margin:0 0 8px">${esc(details.invitation.headline)}</p>
<p style="margin:0 0 20px">${esc(details.invitation.message)}</p>
${button(eventUrl, 'See details & register', c.bg2)}
<p style="font-size:13px;color:#6b7280;margin-top:20px">Plans can change. This link always shows the current time and venue.</p>`,
  );
  return {
    to: '',
    subject: details.invitation.headline,
    html,
    text: `${details.invitation.headline}\n\n${details.invitation.message}\n\nDetails and registration: ${eventUrl}`,
  };
}

export function guestUpdateEmail(
  details: EventDetails,
  brief: Brief,
  opts: { name: string; eventUrl: string; ackUrl: string; includeAccessibility: boolean },
): Mail {
  const c = PALETTE_COLORS[details.invitation.palette];
  const access =
    opts.includeAccessibility && brief.accessibilityNote
      ? `<div style="background:#eff6ff;border-left:4px solid #2563eb;padding:12px 16px;border-radius:8px;margin:16px 0"><strong>Accessibility:</strong> ${esc(brief.accessibilityNote)}</div>`
      : '';
  const html = layout(
    details,
    `<p style="margin:0 0 6px;color:#b91c1c;font-weight:700;text-transform:uppercase;font-size:12px;letter-spacing:1px">${brief.critical ? 'Important change' : 'Update'}</p>
<p style="font-size:20px;font-weight:700;margin:0 0 12px">${esc(brief.headline)}</p>
<p style="margin:0 0 12px">Hi ${esc(opts.name)},</p>
<p style="margin:0 0 12px">${esc(brief.guestMessage)}</p>
${access}
${button(opts.ackUrl, 'Got it', '#16a34a')}${button(opts.eventUrl, 'Open event page', c.bg2)}`,
  );
  const text = [
    brief.headline,
    '',
    `Hi ${opts.name},`,
    brief.guestMessage,
    opts.includeAccessibility && brief.accessibilityNote ? `\nAccessibility: ${brief.accessibilityNote}` : '',
    `\nConfirm you've seen this: ${opts.ackUrl}`,
    `Event page: ${opts.eventUrl}`,
  ].join('\n');
  return { to: '', subject: `${brief.critical ? 'Change: ' : 'Update: '}${brief.headline}`, html, text };
}

export function staffUpdateEmail(
  details: EventDetails,
  brief: Brief,
  opts: { name: string; role: string; instruction: string; eventUrl: string; ackUrl: string },
): Mail {
  const html = layout(
    details,
    `<p style="margin:0 0 6px;color:#b45309;font-weight:700;text-transform:uppercase;font-size:12px;letter-spacing:1px">Crew instruction · ${esc(opts.role)}</p>
<p style="font-size:20px;font-weight:700;margin:0 0 12px">${esc(brief.headline)}</p>
<p style="margin:0 0 12px">Hi ${esc(opts.name)},</p>
<div style="background:#fffbeb;border-left:4px solid #d97706;padding:12px 16px;border-radius:8px;margin:0 0 16px;white-space:pre-line">${esc(opts.instruction)}</div>
<p style="margin:0 0 12px;color:#4b5563"><strong>What guests were told:</strong> ${esc(brief.guestMessage)}</p>
${button(opts.ackUrl, 'Confirm I’ve got this', '#16a34a')}${button(opts.eventUrl, 'Live event page', '#374151')}`,
  );
  const text = `${brief.headline}\n\nHi ${opts.name} (${opts.role}),\n\n${opts.instruction}\n\nWhat guests were told: ${brief.guestMessage}\n\nConfirm: ${opts.ackUrl}\nEvent page: ${opts.eventUrl}`;
  return { to: '', subject: `[Crew] ${brief.headline}`, html, text };
}
