/**
 * Deterministic diff between two versions of an event.
 *
 * The AI proposes edits, but what guests are told changed is computed here, in
 * code, so the review screen and the notices can never miss or invent a change.
 * The invitation card is not part of the guest-visible details and is ignored.
 */
import type { EventDetails, Location, Session } from './event.js';
import { formatDateTime, formatTime } from './format.js';

export type ChangeScope = 'event' | 'session' | 'location' | 'registration' | 'notes';

export interface Change {
  scope: ChangeScope;
  /** Session or location id, or null for event-level changes. */
  targetId: string | null;
  field: string;
  /** Human-readable one-liner, e.g. "Acapella Night moved: Open-Air Stage → Hall B". */
  text: string;
  before: string | null;
  after: string | null;
  /** Could send someone to the wrong place or time if they miss it. */
  critical: boolean;
}

const EVENT_FIELDS: Array<[keyof EventDetails, string, boolean]> = [
  ['title', 'Event name', false],
  ['tagline', 'Tagline', false],
  ['description', 'Description', false],
  ['startsAt', 'Start', true],
  ['endsAt', 'End', true],
  ['timezone', 'Timezone', true],
  ['hostName', 'Host', false],
  ['contactEmail', 'Contact email', false],
];

export function computeChanges(before: EventDetails | null, after: EventDetails): Change[] {
  if (!before) return [];
  const changes: Change[] = [];

  for (const [field, label, critical] of EVENT_FIELDS) {
    const a = before[field] as string | null;
    const b = after[field] as string | null;
    if (a !== b) {
      const show = (v: string | null) => (v && (field === 'startsAt' || field === 'endsAt') ? formatDateTime(v) : v);
      changes.push({
        scope: 'event', targetId: null, field, critical,
        before: show(a), after: show(b),
        text: isLong(a, b) ? `${label} updated` : `${label}: ${show(a) ?? '—'} → ${show(b) ?? '—'}`,
      });
    }
  }

  changes.push(...diffLocations(before.locations, after.locations));
  changes.push(...diffSessions(before, after));

  const r1 = before.registration;
  const r2 = after.registration;
  if (r1.enabled !== r2.enabled) {
    changes.push(change('registration', null, 'enabled', `Registration ${r2.enabled ? 'opened' : 'closed'}`, String(r1.enabled), String(r2.enabled), false));
  }
  if (r1.capacity !== r2.capacity) {
    changes.push(change('registration', null, 'capacity', `Capacity: ${r1.capacity ?? 'no limit'} → ${r2.capacity ?? 'no limit'}`, String(r1.capacity), String(r2.capacity), false));
  }
  if (r1.deadline !== r2.deadline) {
    const fmt = (v: string | null) => (v ? formatDateTime(v) : 'none');
    changes.push(change('registration', null, 'deadline', `Registration deadline: ${fmt(r1.deadline)} → ${fmt(r2.deadline)}`, r1.deadline, r2.deadline, false));
  }

  if (JSON.stringify(before.guestNotes) !== JSON.stringify(after.guestNotes)) {
    changes.push(change('notes', null, 'guestNotes', 'Guest notes updated', null, null, false));
  }
  return changes;
}

function diffLocations(before: Location[], after: Location[]): Change[] {
  const out: Change[] = [];
  const old = new Map(before.map((l) => [l.id, l]));
  for (const loc of after) {
    const prev = old.get(loc.id);
    if (!prev) {
      out.push(change('location', loc.id, 'added', `New location: ${loc.name}`, null, loc.name, false));
      continue;
    }
    if (prev.name !== loc.name) out.push(change('location', loc.id, 'name', `Location renamed: ${prev.name} → ${loc.name}`, prev.name, loc.name, true));
    if (prev.address !== loc.address) out.push(change('location', loc.id, 'address', `${loc.name} address: ${loc.address || '—'}`, prev.address, loc.address, true));
    if (prev.entrance !== loc.entrance) out.push(change('location', loc.id, 'entrance', `${loc.name} entrance: ${loc.entrance || '—'}`, prev.entrance, loc.entrance, true));
    if (JSON.stringify(prev.accessibility) !== JSON.stringify(loc.accessibility)) {
      out.push(change('location', loc.id, 'accessibility', `${loc.name} accessibility info updated`, prev.accessibility.join('; '), loc.accessibility.join('; '), true));
    }
    if (prev.indoor !== loc.indoor) out.push(change('location', loc.id, 'indoor', `${loc.name} is now ${loc.indoor ? 'indoors' : 'outdoors'}`, String(prev.indoor), String(loc.indoor), false));
  }
  const now = new Set(after.map((l) => l.id));
  for (const loc of before) {
    if (!now.has(loc.id)) out.push(change('location', loc.id, 'removed', `Location removed: ${loc.name}`, loc.name, null, false));
  }
  return out;
}

function diffSessions(before: EventDetails, after: EventDetails): Change[] {
  const out: Change[] = [];
  const placeBefore = new Map(before.locations.map((l) => [l.id, l.name]));
  const placeAfter = new Map(after.locations.map((l) => [l.id, l.name]));
  const old = new Map(before.sessions.map((s) => [s.id, s]));

  for (const s of after.sessions) {
    const prev = old.get(s.id);
    if (!prev) {
      out.push(change('session', s.id, 'added', `Added: ${s.title} at ${formatDateTime(s.startsAt)}, ${placeAfter.get(s.locationId)}`, null, s.title, true));
      continue;
    }
    if (prev.locationId !== s.locationId) {
      const from = placeBefore.get(prev.locationId) ?? prev.locationId;
      const to = placeAfter.get(s.locationId) ?? s.locationId;
      out.push(change('session', s.id, 'locationId', `${s.title} moved: ${from} → ${to}`, from, to, true));
    }
    if (prev.startsAt !== s.startsAt || prev.endsAt !== s.endsAt) {
      const was = timeRange(prev);
      const now = timeRange(s);
      out.push(change('session', s.id, 'time', `${s.title} time: ${was} → ${now}`, was, now, true));
    }
    if (prev.title !== s.title) out.push(change('session', s.id, 'title', `Renamed: ${prev.title} → ${s.title}`, prev.title, s.title, false));
    if (prev.host !== s.host) out.push(change('session', s.id, 'host', `${s.title} host: ${s.host ?? '—'}`, prev.host, s.host, false));
    if (prev.description !== s.description) out.push(change('session', s.id, 'description', `${s.title} description updated`, null, null, false));
  }
  const now = new Set(after.sessions.map((s) => s.id));
  for (const s of before.sessions) {
    if (!now.has(s.id)) out.push(change('session', s.id, 'removed', `Cancelled: ${s.title}`, s.title, null, true));
  }
  return out;
}

function timeRange(s: Session): string {
  const sameDay = s.startsAt.slice(0, 10) === s.endsAt.slice(0, 10);
  return sameDay ? `${formatDateTime(s.startsAt)}–${formatTime(s.endsAt)}` : `${formatDateTime(s.startsAt)} – ${formatDateTime(s.endsAt)}`;
}

function change(scope: ChangeScope, targetId: string | null, field: string, text: string, before: string | null, after: string | null, critical: boolean): Change {
  return { scope, targetId, field, text, before, after, critical };
}

function isLong(a: string | null, b: string | null): boolean {
  return (a?.length ?? 0) > 80 || (b?.length ?? 0) > 80;
}

/** Ids of sessions and locations touched by a set of changes (for highlighting on the guest page). */
export function touchedIds(changes: Change[]): { sessionIds: string[]; locationIds: string[] } {
  const sessionIds = new Set<string>();
  const locationIds = new Set<string>();
  for (const c of changes) {
    if (c.scope === 'session' && c.targetId) sessionIds.add(c.targetId);
    if (c.scope === 'location' && c.targetId) locationIds.add(c.targetId);
  }
  return { sessionIds: [...sessionIds], locationIds: [...locationIds] };
}
