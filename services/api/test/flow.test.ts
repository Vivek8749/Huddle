/**
 * The Winter Hacks demo script, end to end through the real router, with the AI,
 * email and storage replaced by in-memory fakes (no AWS calls, no cost).
 */
import { readFileSync } from 'node:fs';
import type {
  DesignResponse,
  MediaUploadTicket,
  AckView,
  AskResponse,
  AssistResponse,
  EventDetails,
  EventSummary,
  OrganizerEventView,
  OrgInviteView,
  ParticipationView,
  OrganizerOrgView,
  PublicEventView,
  PublicOrgView,
  PublishPreview,
  UpdateStats,
} from '@huddle/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildRouter } from '../src/app.js';
import { ApiError } from '../src/http/errors.js';
import { loadConfig } from '../src/config.js';
import { buildServices } from '../src/container.js';
import { FileTable } from '../src/data/file-table.js';
import { Repository } from '../src/data/repository.js';
import type { Router } from '../src/http/router.js';
import type { ApiResponse, AuthUser } from '../src/http/types.js';
import type { AiAction, AiClient } from '../src/integrations/ai-client.js';
import { InProcessBus } from '../src/integrations/bus.js';
import { dailySpend } from '../src/integrations/daily-cap.js';
import type { Mail, Mailer } from '../src/integrations/mailer.js';
import type { Moderator } from '../src/integrations/moderation.js';
import { NoSpeech } from '../src/integrations/speech.js';
import type { MediaStorage } from '../src/integrations/storage.js';

const festival = JSON.parse(
  readFileSync(new URL('../../../fixtures/winter-festival.event.json', import.meta.url), 'utf8'),
) as EventDetails;

/** Mimics the Python service's contract with canned answers. */
class FakeAi implements AiClient {
  calls: Array<{ action: AiAction; payload: any }> = [];
  failDesign = false;
  blankAccessNote = false;
  async call<T>(action: AiAction, payload: any): Promise<T> {
    this.calls.push({ action, payload });
    if (action === 'assist') {
      if (!payload.event) return { reply: 'Drafted!', event: festival, changeSummary: ['Created'], followUps: [] } as T;
      const event = structuredClone(payload.event) as EventDetails;
      event.sessions.find((s) => s.id === 'acapella-night')!.locationId = 'student-center-hall-b';
      return { reply: 'Moved it.', event, changeSummary: ['Acapella → Hall B'], followUps: [] } as T;
    }
    if (action === 'brief') {
      return {
        headline: 'Acapella Night moves indoors to Hall B',
        guestMessage: 'Acapella Night is now in Student Center Hall B at 7 PM. Use the East entrance.',
        accessibilityNote: this.blankAccessNote ? '' : 'Ramp and automatic doors at the East entrance.',
        staffInstructions: payload.audience.staff.map((g: { role: string }) => ({ role: g.role, instruction: `${g.role}: go to Hall B` })),
        critical: true,
      } as T;
    }
    if (action === 'design') {
      if (this.failDesign) throw new ApiError(502, 'ai_failed', 'The AI service failed. Please try again.');
      const ids = payload.media.map((m: { id: string }) => m.id);
      return {
        reply: 'Went bold.', theme: 'poster', accent: '#ff3366', heroMediaId: ids[0] ?? null,
        blocks: [...ids.slice(1).map((mediaId: string) => ({ type: 'media', mediaId, caption: '' })), { type: 'prompt', label: "Don't miss", text: 'Harmonix at 7.' }],
        altTexts: ids.map((mediaId: string) => ({ mediaId, altText: `Alt for ${mediaId}` })),
      } as T;
    }
    if (action === 'ask') {
      const slug = payload.events[0]?.slug;
      return { answer: `Asked: ${payload.question}`, answered: true, eventSlugs: slug ? [slug, 'invented'] : [], suggestions: [] } as T;
    }
    return { headline: 'Come to Frostlight', message: 'Lights and cocoa on 23 Dec.', palette: 'ember' } as T;
  }
}

/** In-memory S3: "uploads" are written with put(). */
class FakeStorage implements MediaStorage {
  objects = new Map<string, { body: Buffer; contentType: string }>();
  async uploadTarget(key: string, contentType: string) {
    return { url: `https://s3.test/${key}`, method: 'PUT' as const, headers: { 'content-type': contentType } };
  }
  put(url: string, body: Buffer, contentType: string) {
    this.objects.set(url.replace('https://s3.test/', ''), { body, contentType });
  }
  async head(key: string) {
    const o = this.objects.get(key);
    return o ? { size: o.body.length, contentType: o.contentType } : null;
  }
  async read(key: string) {
    return this.objects.get(key)!.body;
  }
  async remove(keys: string[]) {
    for (const k of keys) this.objects.delete(k);
  }
}

class FakeModerator implements Moderator {
  async check(image: Buffer) {
    return image.toString() === 'bad' ? 'not allowed' : null;
  }
}

class CaptureMailer implements Mailer {
  readonly kind = 'outbox' as const;
  sent: Mail[] = [];
  async send(mail: Mail) {
    this.sent.push(mail);
    return { status: 'logged' as const };
  }
}

const organizer: AuthUser = { id: 'org-1', email: 'org@example.com' };
const stranger: AuthUser = { id: 'org-2', email: null };
const teammate: AuthUser = { id: 'org-3', email: 'mate@example.com' };

let router: Router;
let ai: FakeAi;
let mailer: CaptureMailer;
let bus: InProcessBus;
let storage: FakeStorage;
let limits = { guestQuestionsPerDay: 300 };

async function call<T = any>(method: string, path: string, body?: unknown, user: AuthUser | null = organizer): Promise<{ status: number; body: T }> {
  const res: ApiResponse = await router.handle({ method, path, params: {}, query: {}, headers: {}, body, user });
  return { status: res.status, body: ('json' in res ? res.json : undefined) as T };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(async () => {
  let testNow = Date.parse('2026-12-20T10:00:00Z');
  ai = new FakeAi();
  mailer = new CaptureMailer();
  bus = new InProcessBus();
  storage = new FakeStorage();
  const base = loadConfig({});
  const config = { ...base, publicBaseUrl: 'https://huddle.test', limits: { ...base.limits, ...limits } };
  const services = buildServices(config, {
    repo: new Repository(new FileTable()),
    ai,
    mailer,
    bus,
    speech: new NoSpeech(),
    storage,
    moderator: new FakeModerator(),
    // Monotonic timestamps preserve upload order in the media gallery's timestamp sort.
    now: () => new Date(testNow++),
  });
  bus.subscribe((e) => services.notifications.handle(e));
  router = buildRouter(services);
  const org = await call('POST', '/api/org', { name: 'Campus Club', slug: 'campus-club', contactEmail: 'club@example.edu' });
  expect(org.status).toBe(201);
});

describe('organizer → guest → live change flow', () => {
  it('runs the whole demo', async () => {
    // 1. Create the event by chatting.
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    expect(created.status).toBe(201);
    const { id, slug } = created.body.view.event;
    expect(slug).toMatch(/^frostlight-festival-2026-[0-9a-f]{4}$/);
    expect(created.body.view.guestUrl).toBe(`https://huddle.test/campus-club/${slug}`);
    expect((await call('GET', `/api/public/events/${slug}`, undefined, null)).status).toBe(404); // not published yet

    // 2. First publish: no notices.
    const first = await call<OrganizerEventView>('POST', `/api/events/${id}/publish`, { brief: null, notify: true });
    expect(first.status).toBe(200);
    expect(first.body.event.version).toBe(1);

    // 3. Invitation copy and sending.
    const invite = await call<OrganizerEventView>('POST', `/api/events/${id}/invitation/generate`, { tone: 'festive' });
    expect(invite.body.event.published!.invitation.palette).toBe('ember');
    expect(invite.body.hasUnpublishedChanges).toBe(false); // card changes never need a republish
    expect((await call('POST', `/api/events/${id}/invitations/send`, { emails: ['a@x.com', 'A@x.com '.trim()] })).body).toEqual({ queued: 1 });
    await flush();
    expect(mailer.sent.map((m) => m.to)).toEqual(['a@x.com']);

    // 4. A guest registers (needs step-free access); a duplicate is refused.
    const reg = await call('POST', `/api/public/events/${slug}/registrations`, {
      name: 'Asha', email: 'asha@example.com', partySize: 2, needs: ['stepFree'], note: '',
    }, null);
    expect(reg.status).toBe(201);
    const dup = await call('POST', `/api/public/events/${slug}/registrations`, {
      name: 'Asha', email: 'ASHA@example.com', partySize: 1, needs: [], note: '',
    }, null);
    expect(dup.status).toBe(409);

    // 5. Staff.
    for (const [name, role] of [['Ravi', 'Stage crew'], ['Meera', 'Entrance volunteer']] as const) {
      const added = await call('POST', `/api/events/${id}/staff`, { name, role, email: `${name.toLowerCase()}@crew.test`, locationIds: ['open-air-stage', 'bogus'] });
      expect(added.status).toBe(201);
      expect(added.body.member.locationIds).toEqual(['open-air-stage']);
    }

    // 6. It's cold: move the performance indoors in the same chat.
    const moved = await call<AssistResponse>('POST', `/api/events/${id}/messages`, { text: 'Too cold, move acapella indoors' });
    expect(moved.status).toBe(200);
    expect(moved.body.view.hasUnpublishedChanges).toBe(true);
    expect(moved.body.view.pendingChanges.map((c) => c.text)).toEqual([
      'Acapella Night: Harmonix moved: Open-Air Stage, Central Lawn → Student Center, Hall B',
    ]);
    // Guests still see the old venue until the organizer publishes.
    const before = await call<PublicEventView>('GET', `/api/public/events/${slug}`, undefined, null);
    expect(before.body.details.sessions.find((s) => s.id === 'acapella-night')!.locationId).toBe('open-air-stage');

    // 7. Review: code-computed diff + AI-drafted notice.
    const preview = await call<PublishPreview>('POST', `/api/events/${id}/publish/preview`);
    expect(preview.body.changes).toHaveLength(1);
    expect(preview.body.audience).toMatchObject({ guests: 1, staff: 2, accessibilityNeeds: { stepFree: 1 } });
    expect(preview.body.brief!.staffInstructions.map((s) => s.role).sort()).toEqual(['Entrance volunteer', 'Stage crew']);

    // 8. Publish the update and notify.
    mailer.sent = [];
    const published = await call<OrganizerEventView>('POST', `/api/events/${id}/publish`, { brief: preview.body.brief, notify: true });
    expect(published.body.event.version).toBe(2);
    await flush();
    expect(mailer.sent.map((m) => m.to).sort()).toEqual(['asha@example.com', 'meera@crew.test', 'ravi@crew.test']);
    const guestMail = mailer.sent.find((m) => m.to === 'asha@example.com')!;
    expect(guestMail.text).toContain('Accessibility: Ramp'); // she flagged step-free access
    expect(mailer.sent.find((m) => m.to === 'ravi@crew.test')!.text).toContain('Stage crew: go to Hall B');

    // 9. The same guest link now shows the new venue and what changed.
    const after = await call<PublicEventView>('GET', `/api/public/events/${slug}`, undefined, null);
    expect(after.body.version).toBe(2);
    expect(after.body.organization).toMatchObject({ slug: 'campus-club', name: 'Campus Club' });
    expect(after.body.details.sessions.find((s) => s.id === 'acapella-night')!.locationId).toBe('student-center-hall-b');
    expect(after.body.lastUpdate).toMatchObject({ headline: 'Acapella Night moves indoors to Hall B', sessionIds: ['acapella-night'] });

    // 10. Acknowledgements show up on the organizer's dashboard.
    expect(guestMail.text).toContain(`https://huddle.test/campus-club/${slug}`);
    const token = /\/ack\/([\w-]+)/.exec(guestMail.text)![1]!;
    const ack = await call<AckView>('POST', `/api/ack/${token}`, undefined, null);
    expect(ack.body).toMatchObject({ acknowledged: true, recipientType: 'guest', name: 'Asha' });
    const updates = await call<{ updates: UpdateStats[] }>('GET', `/api/events/${id}/updates`);
    expect(updates.body.updates[0]).toMatchObject({ version: 2, guests: { sent: 1, acknowledged: 1, failed: 0 } });
    expect(updates.body.updates[0]!.staff.every((s) => s.status === 'logged' && s.ackAt === null)).toBe(true);

    // Re-delivering the same EventBridge event must not email anyone twice.
    mailer.sent = [];
    await bus.publish({ type: 'event.updated', eventId: id, version: 2 });
    await flush();
    expect(mailer.sent).toHaveLength(0);
  });

  it('hides events from other organizers and requires sign-in', async () => {
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    const id = created.body.view.event.id;
    expect((await call('GET', `/api/events/${id}`, undefined, stranger)).status).toBe(404);
    expect((await call('GET', `/api/events/${id}`, undefined, null)).status).toBe(401);
  });

  it('fills in the accessibility note when the AI leaves it blank', async () => {
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    const { id } = created.body.view.event;
    await call('POST', `/api/events/${id}/publish`, { brief: null, notify: false });
    const draft = structuredClone(created.body.view.event.draft!);
    const hall = draft.locations.find((l) => l.id === 'student-center-hall-b')!;
    hall.accessibility = ['Step-free entrance on the north side.'];
    hall.entrance = 'East entrance';
    await call('PUT', `/api/events/${id}/draft`, draft);

    ai.blankAccessNote = true;
    const preview = await call<PublishPreview>('POST', `/api/events/${id}/publish/preview`);
    expect(preview.body.brief!.accessibilityNote).toBe(`${hall.name}: Step-free entrance on the north side. Entrance: East entrance.`);

    // Nothing to say when the change has nothing to do with places.
    await call('POST', `/api/events/${id}/draft/discard`);
    await call('PUT', `/api/events/${id}/draft`, { ...created.body.view.event.draft!, tagline: 'Now with cocoa' });
    expect((await call<PublishPreview>('POST', `/api/events/${id}/publish/preview`)).body.brief!.accessibilityNote).toBe('');
  });

  it('refuses to publish an update with no changes', async () => {
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan it' });
    const id = created.body.view.event.id;
    await call('POST', `/api/events/${id}/publish`, { brief: null, notify: false });
    const again = await call('POST', `/api/events/${id}/publish`, { brief: null, notify: false });
    expect(again.status).toBe(400);
  });

  it('validates request bodies', async () => {
    const bad = await call('POST', '/api/events', { text: '' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('bad_request');
  });
});

describe('organizations and their public portals', () => {
  it('creates personal events without an organization', async () => {
    const res = await call('POST', '/api/events', { text: 'Plan it' }, stranger);
    expect(res.status).toBe(201);
    expect(res.body.view.event.orgId).toBeNull();
    expect(res.body.view.guestUrl).toMatch(/^https:\/\/huddle.test\/e\//);
  });

  it('keeps personal links private to their organizer and reserved after deletion', async () => {
    const body = { title: 'Students Activity Council', startsAt: '2027-01-02T10:00', endsAt: '2027-01-02T11:00', timezone: 'Asia/Kolkata' };
    const first = await call('POST', '/api/events', body, stranger);
    const second = await call('POST', '/api/events', body, teammate);
    expect(first.body.view.event.slug).toBe('students-activity-council');
    expect(second.body.view.event.slug).not.toBe(first.body.view.event.slug);
    expect(first.body.view.event.status).toBe('draft');
    expect((await call('GET', '/api/events', undefined, teammate)).body.events.some((e: any) => e.id === first.body.view.event.id)).toBe(false);
    expect((await call('GET', `/api/events/${first.body.view.event.id}`, undefined, teammate)).status).toBe(404);
    const slug = first.body.view.event.slug;
    await call('DELETE', `/api/events/${first.body.view.event.id}`, undefined, stranger);
    const third = await call('POST', '/api/events', body, teammate);
    expect(third.body.view.event.slug).not.toBe(slug);
  });

  it('keeps portal addresses unique and away from app routes', async () => {
    expect((await call('POST', '/api/org', { name: 'Copycat', slug: 'campus-club' }, stranger)).status).toBe(409);
    expect((await call('POST', '/api/org', { name: 'Sneaky', slug: 'app' }, stranger)).status).toBe(400);
    expect((await call('POST', '/api/org', { name: 'Another', slug: 'Bad Slug!' }, stranger)).status).toBe(400);
    expect((await call('POST', '/api/org', { name: 'Second', slug: 'second-org' })).status).toBe(409); // one org per organizer
  });

  it('lets teammates join with the code and manage the same events', async () => {
    const { body: mine } = await call<OrganizerOrgView>('GET', '/api/org');
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    const id = created.body.view.event.id;

    expect((await call('POST', '/api/org/join', { code: 'WRONG123' }, teammate)).status).toBe(404);
    const joined = await call<OrganizerOrgView>('POST', '/api/org/join', { code: mine.organization!.joinCode.toLowerCase() }, teammate);
    expect(joined.status).toBe(200);
    expect(joined.body).toMatchObject({ role: 'member', organization: { slug: 'campus-club' } });
    expect(joined.body.members.map((m) => m.role)).toEqual(['owner', 'member']);

    expect((await call('GET', `/api/events/${id}`, undefined, teammate)).status).toBe(200);
    // Only the owner edits the portal profile.
    expect((await call('PUT', '/api/org', { name: 'Hijacked' }, teammate)).status).toBe(403);
    const renamed = await call<OrganizerOrgView>('PUT', '/api/org', { name: 'Campus Club 2026', tagline: 'Winter at its warmest', palette: 'ember' });
    expect(renamed.body.organization).toMatchObject({ name: 'Campus Club 2026', slug: 'campus-club', palette: 'ember' });
  });

  it('lets owners run the team and members leave', async () => {
    const mine = (await call<OrganizerOrgView>('GET', '/api/org')).body;
    const code = mine.organization!.joinCode;
    const members = (id: string) => `/api/org/members/${id}`;

    // Check the code, then join.
    const invite = await call<OrgInviteView>('GET', `/api/org/invites/${code.toLowerCase()}`, undefined, teammate);
    expect(invite.body).toMatchObject({ organization: { name: 'Campus Club' }, members: 1 });
    expect(JSON.stringify(invite.body)).not.toContain(code);
    expect((await call('GET', '/api/org/invites/WRONG123', undefined, teammate)).status).toBe(404);
    await call('POST', '/api/org/join', { code }, teammate);

    // Members can't change roles, remove others or replace the code.
    expect((await call('PUT', members(teammate.id), { role: 'owner' }, teammate)).status).toBe(403);
    expect((await call('DELETE', members(organizer.id), undefined, teammate)).status).toBe(403);
    expect((await call('POST', '/api/org/code', undefined, teammate)).status).toBe(403);
    // The only owner can't leave or step down.
    expect((await call('DELETE', members(organizer.id))).status).toBe(409);
    expect((await call('PUT', members(organizer.id), { role: 'member' })).status).toBe(409);

    // A second owner can do everything the first can, so the first may leave.
    await call('PUT', members(teammate.id), { role: 'owner' });
    expect((await call('PUT', '/api/org', { name: 'Campus Club' }, teammate)).status).toBe(200);
    const event = (await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' })).body.view.event;
    const left = await call<OrganizerOrgView>('DELETE', members(organizer.id));
    expect(left.body.organization).toBeNull();
    // Their events stay with the organization.
    expect((await call('GET', `/api/events/${event.id}`)).status).toBe(404);
    expect((await call('GET', `/api/events/${event.id}`, undefined, teammate)).status).toBe(200);

    // A new code replaces the old one.
    const renewed = (await call<OrganizerOrgView>('POST', '/api/org/code', undefined, teammate)).body.organization!.joinCode;
    expect((await call('POST', '/api/org/join', { code })).status).toBe(404);
    expect((await call('POST', '/api/org/join', { code: renewed })).status).toBe(200);
  });

  it('shows people the events they signed up for, and nobody else’s', async () => {
    const body = { title: 'Open Mic', startsAt: '2027-01-02T18:00', endsAt: '2027-01-02T21:00', timezone: 'Asia/Kolkata', venue: 'Main Hall' };
    const { event } = (await call('POST', '/api/events', body)).body.view;
    // On the crew of a draft: not public yet, so not listed.
    await call('POST', `/api/events/${event.id}/staff`, { name: 'Mate', role: 'Stage', email: 'Mate@Example.com', locationIds: [] });
    const history = async (user: AuthUser) => (await call<{ events: ParticipationView[] }>('GET', '/api/me/events', undefined, user)).body.events;
    expect(await history(teammate)).toEqual([]);

    await call('POST', `/api/events/${event.id}/publish`, { brief: null, notify: false });
    const guest: AuthUser = { id: 'guest-1', email: 'Asha@example.edu', emailVerified: true };
    await call('POST', `/api/public/events/${event.slug}/registrations`, { name: 'Asha', email: 'asha@example.edu', partySize: 2, needs: ['stepFree'], note: 'private note' }, null);

    expect(await history(guest)).toEqual([
      {
        slug: event.slug, organization: { slug: 'campus-club', name: 'Campus Club', palette: 'frost' }, title: 'Open Mic',
        startsAt: body.startsAt, endsAt: body.endsAt, venue: 'Main Hall', palette: 'ember', past: false,
        guest: { name: 'Asha', partySize: 2, needs: ['stepFree'] }, crew: [], lastUpdate: null,
      },
    ]);
    expect(await history(teammate)).toMatchObject([{ title: 'Open Mic', guest: null, crew: ['Stage'] }]);
    // Someone who signed up with Asha's address but never confirmed it sees nothing.
    expect(await history({ ...guest, id: 'guest-2', emailVerified: false })).toEqual([]);
    expect(await history(stranger)).toEqual([]); // no email on the account
    expect((await call('GET', '/api/me/events', undefined, null)).status).toBe(401);

    // Deleted events disappear.
    await call('DELETE', `/api/events/${event.id}`);
    expect(await history(guest)).toEqual([]);
  });

  it('stops paid services at the daily cap', async () => {
    let day = new Date('2026-12-20T10:00:00Z');
    const spend = dailySpend('speech', { ai: null, speech: 2, moderation: null }, new Repository(new FileTable()), () => day);
    await spend();
    await spend();
    await expect(spend()).rejects.toMatchObject({ status: 429 });
    day = new Date('2026-12-21T10:00:00Z');
    await spend();
  });

  it('sums up each event for the organization home', async () => {
    const body = { title: 'Open Mic', startsAt: '2027-01-02T18:00', endsAt: '2027-01-02T21:00', timezone: 'Asia/Kolkata', venue: 'Main Hall' };
    const { event } = (await call('POST', '/api/events', body)).body.view;
    expect(event.orgSlug).toBe('campus-club'); // the organization's, without asking
    await call('POST', `/api/events/${event.id}/publish`, { brief: null, notify: false });
    await call('POST', `/api/public/events/${event.slug}/registrations`, { name: 'Asha', email: 'asha@example.edu', partySize: 3, needs: [] }, null);
    const old = { ...body, title: 'Last Term', startsAt: '2026-11-02T18:00', endsAt: '2026-11-02T21:00' };
    await call('POST', '/api/events', old);

    const { events } = (await call('GET', '/api/events')).body;
    expect(events.find((e: EventSummary) => e.title === 'Open Mic')).toMatchObject({
      venue: 'Main Hall', endsAt: '2027-01-02T21:00', past: false, guests: 3, capacity: null, coverUrl: null, ownerId: organizer.id, status: 'published',
    });
    expect(events.find((e: EventSummary) => e.title === 'Last Term')).toMatchObject({ past: true, guests: 0, status: 'draft' });
  });

  it('lets an organizer put events made before the organization on its portal', async () => {
    const body = { title: 'Early Bird Meetup', startsAt: '2027-01-02T10:00', endsAt: '2027-01-02T11:00', timezone: 'Asia/Calcutta' };
    const { view } = (await call('POST', '/api/events', body, stranger)).body;
    expect(view.event.draft.timezone).toBe('Asia/Kolkata');
    await call('POST', `/api/events/${view.event.id}/publish`, { brief: null, notify: false }, stranger);
    expect((await call('POST', '/api/org/events', { eventIds: [view.event.id] }, stranger)).status).toBe(409); // no organization yet

    const org = await call<OrganizerOrgView>('POST', '/api/org', { name: 'Test Tech Club', slug: 'test-tech-club' }, stranger);
    expect((await call('POST', '/api/org/events', { eventIds: [view.event.id] })).status).toBe(404); // someone else's event
    const moved = await call('POST', '/api/org/events', { eventIds: [view.event.id] }, stranger);
    expect(moved.body.events).toHaveLength(1);
    expect(moved.body.events[0].orgSlug).toBe('test-tech-club');

    const portal = await call<PublicOrgView>('GET', '/api/public/orgs/test-tech-club', undefined, null);
    expect(portal.body.events.map((e) => e.title)).toEqual(['Early Bird Meetup']);
    // Every link uses the one public address.
    const guest = await call<PublicEventView>('GET', `/api/public/events/${view.event.slug}`, undefined, null);
    expect(guest.body.url).toBe('https://huddle.test/test-tech-club/early-bird-meetup');
    expect((await call<OrganizerEventView>('GET', `/api/events/${view.event.id}`, undefined, stranger)).body.guestUrl).toBe(guest.body.url);
    expect(org.body.portalUrl).toBe('https://huddle.test/test-tech-club');
  });

  it('lists only published events on the portal', async () => {
    const a = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    await call<AssistResponse>('POST', '/api/events', { text: 'Another draft' });
    let portal = await call<PublicOrgView>('GET', '/api/public/orgs/campus-club', undefined, null);
    expect(portal.status).toBe(200);
    expect(portal.body.organization).toEqual({
      slug: 'campus-club', name: 'Campus Club', tagline: '', about: '', contactEmail: 'club@example.edu', website: '', palette: 'frost',
    });
    expect(portal.body.events).toEqual([]);

    await call('POST', `/api/events/${a.body.view.event.id}/publish`, { brief: null, notify: false });
    portal = await call<PublicOrgView>('GET', '/api/public/orgs/CAMPUS-CLUB', undefined, null);
    expect(portal.body.events).toHaveLength(1);
    expect(portal.body.events[0]).toMatchObject({
      slug: a.body.view.event.slug, title: 'Frostlight Festival 2026', past: false,
      venues: ['Open-Air Stage, Central Lawn', 'Cocoa Lane Food Stalls'],
    });
    expect((await call('GET', '/api/public/orgs/nobody', undefined, null)).status).toBe(404);
  });
});

describe('guest helper assistant', () => {
  async function publishedSlug(): Promise<string> {
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    await call('POST', `/api/events/${created.body.view.event.id}/publish`, { brief: null, notify: false });
    return created.body.view.event.slug;
  }

  it('answers from the published event, for the event page and the portal', async () => {
    const slug = await publishedSlug();
    const res = await call<AskResponse>('POST', `/api/public/events/${slug}/ask`, { question: 'Is there a ramp?' }, null);
    expect(res.status).toBe(200);
    expect(res.body.answer).toBe('Asked: Is there a ramp?');
    const sent = ai.calls.at(-1)!;
    expect(sent.action).toBe('ask');
    expect(sent.payload).toMatchObject({
      scope: 'event',
      organization: { name: 'Campus Club', contactEmail: 'club@example.edu' },
      events: [{ slug, registrationOpen: true, placesLeft: 400 }],
      now: '2026-12-20T15:30',
    });

    const portal = await call<AskResponse>('POST', '/api/public/orgs/campus-club/ask', {
      question: "What's on this week?", history: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'Hello!' }],
    }, null);
    expect(portal.status).toBe(200);
    expect(ai.calls.at(-1)!.payload).toMatchObject({ scope: 'organization', history: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'Hello!' }] });
  });

  it('is not available for unpublished events and validates questions', async () => {
    const draft = await call<AssistResponse>('POST', '/api/events', { text: 'Plan it' });
    expect((await call('POST', `/api/public/events/${draft.body.view.event.slug}/ask`, { question: 'hi' }, null)).status).toBe(404);
    const slug = await publishedSlug();
    expect((await call('POST', `/api/public/events/${slug}/ask`, { question: 'x'.repeat(501) }, null)).status).toBe(400);
  });

  it('caps questions per event per day to protect AI credits', async () => {
    limits = { guestQuestionsPerDay: 2 };
    try {
      // Rebuild with the low limit (beforeEach already ran with the default).
      const base = loadConfig({});
      const services = buildServices({ ...base, limits: { ...base.limits, ...limits } }, {
        repo: new Repository(new FileTable()), ai, mailer, bus, speech: new NoSpeech(), now: () => new Date('2026-12-20T10:00:00Z'),
      });
      router = buildRouter(services);
      await call('POST', '/api/org', { name: 'Campus Club', slug: 'campus-club' });
      const slug = await publishedSlug();
      const ask = () => call('POST', `/api/public/events/${slug}/ask`, { question: 'When?' }, null);
      expect((await ask()).status).toBe(200);
      expect((await ask()).status).toBe(200);
      expect((await ask()).status).toBe(429);
    } finally {
      limits = { guestQuestionsPerDay: 300 };
    }
  });
});

describe('page design: photos, videos and themes', () => {
  async function upload(id: string, kind: 'image' | 'video', body = 'photo-bytes') {
    const contentType = kind === 'image' ? 'image/jpeg' : 'video/mp4';
    const ticket = await call<MediaUploadTicket>('POST', `/api/events/${id}/media/uploads`, {
      kind, contentType, size: Buffer.byteLength(body), thumbSize: Buffer.byteLength(body),
    });
    expect(ticket.status).toBe(201);
    storage.put(ticket.body.original.url, Buffer.from(body), contentType);
    storage.put(ticket.body.thumb.url, Buffer.from(body), 'image/jpeg');
    return call<OrganizerEventView>('POST', `/api/events/${id}/media`, {
      mediaId: ticket.body.mediaId, kind, contentType, width: 1600, height: 900, durationSec: kind === 'video' ? 12 : null,
    });
  }

  it('rejects oversized design payloads without charging quota or losing media', async () => {
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    const { id } = created.body.view.event;
    const thumb = 'x'.repeat(600 * 1024);
    for (let i = 0; i < 8; i++) expect((await upload(id, 'image', thumb)).status).toBe(201);

    const before = (await call<OrganizerEventView>('GET', `/api/events/${id}`)).body.event.usage.aiCalls;
    const oversized = await call('POST', `/api/events/${id}/site/design`, {});
    expect(oversized.status).toBe(413);
    const after = await call<OrganizerEventView>('GET', `/api/events/${id}`);
    expect(after.body.event.usage.aiCalls).toBe(before);
    expect(after.body.media).toHaveLength(8);
    expect(ai.calls.filter((c) => c.action === 'design')).toHaveLength(0);

  });

  it('charges AI quota when a design model call fails', async () => {
    const fresh = await call<AssistResponse>('POST', '/api/events', { text: 'Plan a second event' });
    const freshId = fresh.body.view.event.id;
    const before = fresh.body.view.event.usage.aiCalls;
    ai.failDesign = true;
    const failed = await call('POST', `/api/events/${freshId}/site/design`, {});
    expect(failed.status).toBe(502);
    expect((await call<OrganizerEventView>('GET', `/api/events/${freshId}`)).body.event.usage.aiCalls).toBe(before + 1);
  });

  it('uploads media, designs the page with AI, and shows it to guests', async () => {
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    const { id, slug } = created.body.view.event;
    expect(created.body.view.site).toEqual({ theme: 'classic', accent: '#f59e0b', heroMediaId: null, blocks: [], hidden: [] });

    expect((await upload(id, 'image')).status).toBe(201);
    const second = await upload(id, 'video');
    expect(second.body.media.map((m) => m.kind)).toEqual(['image', 'video']);
    expect(second.body.media[0]!.url).toMatch(/^\/media\/events\/.+\/original\.jpg$/);

    // Inappropriate images are refused and their files removed.
    const before = storage.objects.size;
    const bad = await upload(id, 'image', 'bad');
    expect(bad.status).toBe(422);
    expect(storage.objects.size).toBe(before);

    // Registering without uploading fails clearly.
    const ghost = await call('POST', `/api/events/${id}/media`, {
      mediaId: '00000000-0000-4000-8000-000000000000', kind: 'image', contentType: 'image/jpeg', width: 1, height: 1, durationSec: null,
    });
    expect(ghost.status).toBe(400);

    // The AI designer sees every thumbnail and composes the page.
    const designed = await call<DesignResponse>('POST', `/api/events/${id}/site/design`, { style: 'loud and fun' });
    expect(designed.status).toBe(200);
    const sent = ai.calls.at(-1)!.payload;
    expect(sent.style).toBe('loud and fun');
    expect(sent.media).toHaveLength(2);
    expect(Buffer.from(sent.media[0].image, 'base64').toString()).toBe('photo-bytes');
    const [imageId, videoId] = designed.body.view.media.map((m) => m.id);
    expect(designed.body.view.site).toMatchObject({ theme: 'poster', accent: '#ff3366', heroMediaId: imageId });
    expect(designed.body.view.site.blocks[0]).toEqual({ type: 'media', mediaId: videoId, caption: '' });
    expect(designed.body.view.media[0]!.altText).toBe(`Alt for ${imageId}`);

    // Organizer tweaks: their own alt text, then a hand-picked theme. Unknown media ids are dropped.
    await call('PUT', `/api/events/${id}/media/${imageId}`, { altText: 'Lanterns over the lawn' });
    const saved = await call<OrganizerEventView>('PUT', `/api/events/${id}/site`, {
      theme: 'night', accent: '#22d3ee', heroMediaId: videoId,
      blocks: [{ type: 'media', mediaId: 'nope' }, { type: 'prompt', label: 'The vibe', text: 'Cocoa and lights.' }],
      hidden: ['notes'],
    });
    expect(saved.body.site.blocks).toEqual([{ type: 'prompt', label: 'The vibe', text: 'Cocoa and lights.' }]);
    expect((await call('PUT', `/api/events/${id}/site`, { theme: 'disco', accent: 'red', heroMediaId: null, blocks: [] })).status).toBe(400);
    expect(saved.body.hasUnpublishedChanges).toBe(true); // only the never-published draft; design itself isn't a change

    await call('POST', `/api/events/${id}/publish`, { brief: null, notify: false });
    const guest = await call<PublicEventView>('GET', `/api/public/events/${slug}`, undefined, null);
    expect(guest.body.site).toMatchObject({ theme: 'night', heroMediaId: videoId, hidden: ['notes'] });
    expect(guest.body.media.find((m) => m.id === imageId)!.altText).toBe('Lanterns over the lawn');

    // Removing the hero video also takes it off the page and out of storage.
    const removed = await call<OrganizerEventView>('DELETE', `/api/events/${id}/media/${videoId}`);
    expect(removed.body.site.heroMediaId).toBeNull();
    expect([...storage.objects.keys()].some((k) => k.includes(videoId!))).toBe(false);

    // Deleting the event deletes its files.
    await call('DELETE', `/api/events/${id}`);
    expect(storage.objects.size).toBe(0);
  });

  it('shows a design imported from Canva or Figma, and keeps it when the AI tries another look', async () => {
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan our campus winter festival' });
    const { id, slug } = created.body.view.event;
    const artMediaId = (await upload(id, 'image')).body.media[0]!.id;
    const photoId = (await upload(id, 'image')).body.media.find((m) => m.id !== artMediaId)!.id;
    const slot = { x: 0.1, y: 0.1, w: 0.5, h: 0.2, size: 0.05, color: '#ffffff', align: 'left', font: 'sans', weight: 700, caps: false };
    const custom = {
      on: true, source: 'canva', artMediaId,
      slots: { title: slot, date: slot, venue: slot, register: slot },
      colors: { page: '#f3efe2', card: '#fffdf6', text: '#123b2d', accent: '#e8b04b' },
    };
    const look = { theme: 'classic', accent: '#f59e0b', heroMediaId: null, blocks: [] };

    const saved = await call<OrganizerEventView>('PUT', `/api/events/${id}/site`, { ...look, custom });
    expect(saved.body.site.custom).toEqual(custom);
    await call('POST', `/api/events/${id}/publish`, { brief: null, notify: false });
    const guest = await call<PublicEventView>('GET', `/api/public/events/${slug}`, undefined, null);
    expect(guest.body.site.custom).toEqual(custom);

    const { date: _, ...incomplete } = custom.slots;
    expect((await call('PUT', `/api/events/${id}/site`, { ...look, custom: { ...custom, slots: incomplete } })).status).toBe(400);

    // The AI designer gets the photos, not the imported artwork.
    const designed = await call<DesignResponse>('POST', `/api/events/${id}/site/design`, {});
    expect(ai.calls.at(-1)!.payload.media.map((m: { id: string }) => m.id)).toEqual([photoId]);
    expect(designed.body.view.site.custom).toEqual({ ...custom, on: false });

    const removed = await call<OrganizerEventView>('DELETE', `/api/events/${id}/media/${artMediaId}`);
    expect(removed.body.site.custom).toBeUndefined();
    const stale = await call<OrganizerEventView>('PUT', `/api/events/${id}/site`, { ...look, custom });
    expect(stale.body.site.custom).toBeUndefined();
  });

  it('enforces size and count limits', async () => {
    const created = await call<AssistResponse>('POST', '/api/events', { text: 'Plan it' });
    const id = created.body.view.event.id;
    const huge = await call('POST', `/api/events/${id}/media/uploads`, { kind: 'video', contentType: 'video/mp4', size: 500 * 1024 * 1024, thumbSize: 10 });
    expect(huge.status).toBe(400);
    const mismatched = await call('POST', `/api/events/${id}/media/uploads`, { kind: 'image', contentType: 'video/mp4', size: 10, thumbSize: 10 });
    expect(mismatched.status).toBe(400);
    for (let i = 0; i < 12; i++) expect((await upload(id, 'image')).status).toBe(201);
    expect((await call('POST', `/api/events/${id}/media/uploads`, { kind: 'image', contentType: 'image/jpeg', size: 10, thumbSize: 10 })).status).toBe(409);
  });
});

describe('draft history and private guest questions', () => {
  async function setup() {
    const { id, slug } = (await call('POST', '/api/events', { text: 'Create a festival' })).body.view.event;
    const event = `/api/events/${id}`;
    const guest = `/api/public/events/${slug}`;
    await call('POST', event + '/publish', { brief: null, notify: false });
    return { id, event, guest };
  }

  it('stores actual AI and manual changes separately from publishing and skips no-ops', async () => {
    const { event, guest } = await setup();
    const edited = await call('POST', event + '/messages', { text: 'Move acapella indoors' });
    const draft = edited.body.view.event.draft;
    expect(edited.body.assistantMessage.changeSummary[0]).toContain('Open-Air Stage');
    await call('PUT', event + '/draft', draft);
    await call('PUT', event + '/draft', { ...draft, title: 'New title' });
    expect((await call('GET', guest, undefined, null)).body.details.title).toBe(festival.title);
    await call('POST', event + '/draft/discard');
    const { body } = await call('GET', event + '/history');
    expect(body.map((x: { source: string }) => x.source)).toEqual(['discard', 'manual', 'assistant', 'assistant']);
    expect(body[1].changes[0]).toMatchObject({ before: festival.title, after: 'New title' });
    expect(body[3].created).toBe(true);
    expect((await call('GET', event + '/history', undefined, stranger)).status).toBe(404);
  });

  it('forwards only with consent, keeps receipts private and accepts one volunteer reply', async () => {
    const { id, event, guest } = await setup();
    const question = 'Can I bring a dog?';
    const path = guest + '/questions';
    await call('POST', guest + '/ask', { question }, null);
    expect((await call('POST', path, { question, consent: false }, null)).status).toBe(400);
    expect((await call('GET', event + '/questions')).body).toEqual([]);
    const receipt = (await call('POST', path, { consent: true, question }, null)).body;
    expect((await call('GET', '/api/events')).body.events[0].openQuestions).toBe(1);
    const status = path + '/status';
    expect((await call('POST', status, { ...receipt, token: 'x'.repeat(24) }, null)).status).toBe(404);
    expect((await call('GET', event + '/questions', undefined, stranger)).status).toBe(404);
    const member = (await call('POST', event + '/staff', {
      name: 'Meera', role: 'Volunteer', email: 'crew@example.com', locationIds: [],
    })).body.member;
    const issue = event + '/staff/' + member.id + '/inbox';
    const crew = { staffId: member.id, ...(await call('POST', issue, {})).body };
    const crewPath = `/api/public/crew/${id}/questions`;
    const inbox = (await call('POST', crewPath, crew, null)).body;
    expect(inbox[0].question).toBe(question);
    expect(inbox[0]).not.toHaveProperty('token');
    const answer = 'Yes, on a leash.';
    expect((await call('POST', crewPath + '/' + receipt.id, { ...crew, answer }, null)).status).toBe(200);
    expect((await call('POST', event + '/questions/' + receipt.id, { answer: 'No' })).status).toBe(409);
    expect((await call('POST', status, receipt, null)).body).toMatchObject({ answer, answeredBy: 'Meera' });
    expect((await call('GET', '/api/events')).body.events[0].openQuestions).toBe(0);
    await call('DELETE', event + '/staff/' + member.id);
    expect((await call('POST', crewPath, crew, null)).status).toBe(404);
  });

  it('delivers portal questions to the organization and returns the organizer reply', async () => {
    const path = '/api/public/orgs/campus-club/questions';
    const receipt = (await call('POST', path, { consent: true, question: 'Dogs?' }, null)).body;
    const questions = (await call('GET', '/api/org/questions')).body;
    expect(questions[0].id).toBe(receipt.id);
    await call('POST', '/api/org/questions/' + receipt.id, { answer: 'Yes' });
    expect((await call('POST', path + '/status', receipt, null)).body.answer).toBe('Yes');
  });
});
