/** iCalendar file so guests can add the event to their calendar. */
import type { EventDetails } from '@huddle/contracts';

const stamp = (local: string) => local.replace(/[-:]/g, '') + '00';

const escape = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

export function buildIcs(details: EventDetails, slug: string, url: string, version: number): string {
  const tz = details.timezone;
  const where = details.locations[0];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Huddle//Event//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${slug}@huddle`,
    `SEQUENCE:${version}`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART;TZID=${tz}:${stamp(details.startsAt)}`,
    `DTEND;TZID=${tz}:${stamp(details.endsAt)}`,
    `SUMMARY:${escape(details.title)}`,
    `DESCRIPTION:${escape(`${details.tagline}\n\nLatest details: ${url}`)}`,
    where ? `LOCATION:${escape(`${where.name}, ${where.address}`)}` : '',
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return lines.join('\r\n') + '\r\n';
}
