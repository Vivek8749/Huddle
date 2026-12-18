import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeChanges, EventDetailsSchema, formatRange, touchedIds, type EventDetails } from '../src/index.js';

const fixture = JSON.parse(
  readFileSync(new URL('../../../fixtures/winter-festival.event.json', import.meta.url), 'utf8'),
) as EventDetails;

describe('EventDetailsSchema', () => {
  it('accepts the shared fixture (same file the Python tests use)', () => {
    expect(EventDetailsSchema.safeParse(fixture).success).toBe(true);
  });

  it('rejects a session pointing at an unknown location', () => {
    const bad = structuredClone(fixture);
    bad.sessions[0]!.locationId = 'nowhere';
    const result = EventDetailsSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });
});

describe('computeChanges', () => {
  it('reports nothing for identical versions and for a first publish', () => {
    expect(computeChanges(fixture, structuredClone(fixture))).toEqual([]);
    expect(computeChanges(null, fixture)).toEqual([]);
  });

  it('reports a performance moving indoors as one critical change', () => {
    const after = structuredClone(fixture);
    after.sessions.find((s) => s.id === 'acapella-night')!.locationId = 'student-center-hall-b';
    const changes = computeChanges(fixture, after);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      scope: 'session',
      targetId: 'acapella-night',
      critical: true,
      text: 'Acapella Night: Harmonix moved: Open-Air Stage, Central Lawn → Student Center, Hall B',
    });
    expect(touchedIds(changes)).toEqual({ sessionIds: ['acapella-night'], locationIds: [] });
  });

  it('reports time changes, new locations and cancellations', () => {
    const after = structuredClone(fixture);
    after.sessions[0]!.startsAt = '2026-12-23T16:30';
    after.sessions = after.sessions.filter((s) => s.id !== 'lantern-walk');
    after.locations.push({ id: 'gym', name: 'Gym', address: '', entrance: '', accessibility: [], indoor: true });
    const texts = computeChanges(fixture, after).map((c) => c.text);
    expect(texts).toContain('Opening & Lighting Ceremony time: 23 Dec, 4:00 PM–4:30 PM → 23 Dec, 4:30 PM–4:30 PM');
    expect(texts).toContain('Cancelled: Closing Lantern Walk');
    expect(texts).toContain('New location: Gym');
  });

  it('ignores invitation copy', () => {
    const after = structuredClone(fixture);
    after.invitation.headline = 'Something else';
    expect(computeChanges(fixture, after)).toEqual([]);
  });
});

describe('format', () => {
  it('formats a same-day range', () => {
    expect(formatRange('2026-12-23T16:00', '2026-12-23T22:00')).toBe('Wed, 23 Dec 2026 · 4:00 PM – 10:00 PM');
  });
});
