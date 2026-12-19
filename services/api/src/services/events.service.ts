import {
  AddOrgEventsInput,
  computeChanges,
  type EventDetails,
  EventDetailsSchema,
  type EventRecord,
  type EventSummary,
  type OrganizerEventView,
  CreateEventInput,
  DEFAULT_SITE,
} from '@huddle/contracts';
import { DuplicateError, StaleWriteError } from '../data/repository.js';
import { makeNamedSlug, makeSlug, newId } from '../domain/ids.js';
import { eventPath } from '../domain/links.js';
import { siteFor, toPublicMedia } from '../domain/media.js';
import { ApiError, conflict, notFound, parseBody, tooMany } from '../http/errors.js';
import type { AuthUser } from '../http/types.js';
import type { Deps } from './deps.js';

export class EventsService {
  constructor(private readonly d: Deps) {}

  guestUrl(record: Pick<EventRecord, 'slug' | 'orgSlug'>): string {
    return `${this.d.config.publicBaseUrl}${eventPath(record)}`;
  }

  /** Load an event of the user's organization. Anyone else's events look like they don't exist. */
  async requireOwned(id: string, user: AuthUser): Promise<EventRecord> {
    const [record, membership] = await Promise.all([this.d.repo.getEvent(id), this.d.repo.getMembership(user.id)]);
    if (!record || (record.orgId ? record.orgId !== membership?.orgId : record.ownerId !== user.id)) throw notFound('Event');
    return record;
  }

  async list(user: AuthUser): Promise<EventSummary[]> {
    const membership = await this.d.repo.getMembership(user.id);
    const records = [...(membership ? await this.d.repo.listEventsByOrg(membership.orgId) : []), ...await this.d.repo.listEventsByOwner(user.id)]
      .sort((a,b) => b.createdAt.localeCompare(a.createdAt));
    return records.map((r) => {
      const details = r.draft ?? r.published;
      return {
        id: r.id,
        slug: r.slug,
        orgSlug: r.orgSlug,
        title: details?.title ?? 'Untitled event',
        status: r.status,
        version: r.version,
        startsAt: details?.startsAt ?? null,
        hasUnpublishedChanges: hasUnpublishedChanges(r),
        updatedAt: r.updatedAt,
      };
    });
  }

  async createNamed(user: AuthUser, body: unknown): Promise<OrganizerEventView> {
    const input = parseBody(CreateEventInput, body);
    const membership = await this.d.repo.getMembership(user.id);
    if (input.scope === 'organization' && !membership) throw new ApiError(403, 'forbidden', 'Join an organization to create an organization event');
    const owned = await this.d.repo.listEventsByOwner(user.id);
    const team = membership ? await this.d.repo.listEventsByOrg(membership.orgId) : [];
    if (new Set([...owned, ...team].map((e) => e.id)).size >= this.d.config.limits.eventsPerOwner) throw tooMany(`You can have up to ${this.d.config.limits.eventsPerOwner} events. Delete one to create another.`);
    const venueId = input.venue ? 'venue' : undefined;
    const details = EventDetailsSchema.parse({
      title: input.title, tagline: '', description: input.description ?? '', startsAt: input.startsAt, endsAt: input.endsAt, timezone: input.timezone,
      hostName: '', contactEmail: null, locations: venueId ? [{ id: venueId, name: input.venue, address: '', entrance: '', accessibility: [], indoor: input.indoor ?? false }] : [],
      sessions: [], registration: { enabled: true, capacity: null, deadline: null }, guestNotes: [],
      invitation: { palette: 'ember', headline: input.title.slice(0, 120), message: 'You’re invited! Join us and RSVP below.' },
    });
    const now = this.d.now().toISOString();
    const record: EventRecord = { id: newId(), orgId: input.scope === 'organization' ? membership!.orgId : null,
      orgSlug: input.scope === 'organization' ? (await this.d.repo.getOrganization(membership!.orgId))!.slug : null,
      ownerId: user.id, slug: '', status: 'draft', version: 0, draft: details, published: null, lastUpdate: null,
      createdAt: now, updatedAt: now, publishedAt: null, usage: { day: now.slice(0,10), aiCalls: 0 },
      site: { ...DEFAULT_SITE, theme: 'poster', accent: '#ffa7c6' } };
    for (let n = 0; n < 20; n++) {
      record.slug = n === 0 ? makeNamedSlug(input.title) : makeSlug(input.title);
      try { await this.d.repo.createEvent(record); break; }
      catch (e) { if (!(e instanceof DuplicateError) || n === 19) throw e; }
    }
    return this.view(record);
  }

  async view(record: EventRecord): Promise<OrganizerEventView> {
    const [registrations, staff, media] = await Promise.all([
      this.d.repo.listRegistrations(record.id),
      this.d.repo.listStaff(record.id),
      this.d.repo.listMedia(record.id),
    ]);
    return {
      event: record,
      pendingChanges: record.published && record.draft ? computeChanges(record.published, record.draft) : [],
      hasUnpublishedChanges: hasUnpublishedChanges(record),
      counts: {
        registrations: registrations.length,
        guests: registrations.reduce((sum, r) => sum + r.partySize, 0),
        staff: staff.length,
      },
      guestUrl: this.guestUrl(record),
      site: siteFor(record, media),
      media: media.map(toPublicMedia),
    };
  }

  async replaceDraft(record: EventRecord, body: unknown): Promise<OrganizerEventView> {
    const details = parseBody(EventDetailsSchema, body);
    const previous = record.updatedAt;
    record.draft = details;
    await this.save(record, previous);
    return this.view(record);
  }

  async discardDraft(record: EventRecord): Promise<OrganizerEventView> {
    if (!record.published) throw new ApiError(400, 'bad_request', 'Nothing has been published yet');
    const previous = record.updatedAt;
    record.draft = structuredClone(record.published);
    await this.save(record, previous);
    return this.view(record);
  }

  /**
   * Hand the user's own events over to their organization, so the portal lists them and teammates can
   * manage them. Links change to /<organization>/<event>; the old /e/ links keep redirecting there.
   */
  async addToOrganization(user: AuthUser, body: unknown): Promise<EventSummary[]> {
    const { eventIds } = parseBody(AddOrgEventsInput, body);
    const membership = await this.d.repo.getMembership(user.id);
    const org = membership && (await this.d.repo.getOrganization(membership.orgId));
    if (!org) throw new ApiError(409, 'org_required', 'Set up or join an organization first.');
    const records = await Promise.all([...new Set(eventIds)].map((id) => this.requireOwned(id, user)));
    for (const record of records.filter((r) => !r.orgId)) {
      const previous = record.updatedAt;
      record.orgId = org.id;
      record.orgSlug = org.slug;
      await this.save(record, previous);
    }
    return this.list(user);
  }

  async remove(record: EventRecord): Promise<void> {
    await this.d.repo.deleteEvent(record);
  }

  /** Count one AI call against the event's daily budget (protects the AWS credits). */
  consumeAiCall(record: EventRecord): void {
    const day = this.d.now().toISOString().slice(0, 10);
    if (record.usage.day !== day) record.usage = { day, aiCalls: 0 };
    if (record.usage.aiCalls >= this.d.config.limits.aiCallsPerEventPerDay) {
      throw tooMany(`This event has used today's ${this.d.config.limits.aiCallsPerEventPerDay} assistant requests. Edits by hand still work.`);
    }
    record.usage.aiCalls += 1;
  }

  async save(record: EventRecord, expectedUpdatedAt: string): Promise<void> {
    record.updatedAt = this.d.now().toISOString();
    if (record.updatedAt === expectedUpdatedAt) record.updatedAt = new Date(Date.parse(expectedUpdatedAt) + 1).toISOString();
    try {
      await this.d.repo.saveEvent(record, expectedUpdatedAt);
    } catch (err) {
      if (err instanceof StaleWriteError) throw conflict('This event was changed in another tab. Reload and try again.');
      throw err;
    }
  }
}

export function hasUnpublishedChanges(record: EventRecord): boolean {
  if (!record.draft) return false;
  if (!record.published) return true;
  return !sameDetails(record.draft, record.published);
}

function sameDetails(a: EventDetails, b: EventDetails): boolean {
  return JSON.stringify({ ...a, invitation: null }) === JSON.stringify({ ...b, invitation: null });
}
