/**
 * Formatting for local wall-clock times ("2026-12-23T19:00").
 * Times are stored without an offset and shown as written, in the event's timezone,
 * so guests in any timezone see the time printed on the poster.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function parseLocal(value: string): Parts {
  const [date = '', time = '00:00'] = value.split('T');
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return { year: year ?? 0, month: month ?? 1, day: day ?? 1, hour: hour ?? 0, minute: minute ?? 0 };
}

export function formatTime(value: string): string {
  const { hour, minute } = parseLocal(value);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function formatDate(value: string): string {
  const { year, month, day } = parseLocal(value);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday}, ${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatDateTime(value: string): string {
  const { day, month } = parseLocal(value);
  return `${day} ${MONTHS[month - 1]}, ${formatTime(value)}`;
}

export function formatRange(start: string, end: string): string {
  return start.slice(0, 10) === end.slice(0, 10)
    ? `${formatDate(start)} · ${formatTime(start)} – ${formatTime(end)}`
    : `${formatDateTime(start)} – ${formatDateTime(end)}`;
}
