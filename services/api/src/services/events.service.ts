import {
  computeChanges,
  type EventDetails,
  EventDetailsSchema,
  type EventRecord,
  type EventSummary,
  type OrganizerEventView,
} from '@huddle/contracts';
import { StaleWriteError } from '../data/repository.js';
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
    if (!record || !membership || record.orgId !== membership.orgId) throw notFound('Event');
    return record;
  }

  async list(user: AuthUser): Promise<EventSummary[]> {
    const membership = await this.d.repo.getMembership(user.id);
    if (!membership) return [];
    const records = await this.d.repo.listEventsByOrg(membership.orgId);
    return records.map((r) => {
      const details = r.draft ?? r.published;
      return {
        id: r.id,
        slug: r.slug,
        title: details?.title ?? 'Untitled event',
        status: r.status,
        version: r.version,
        startsAt: details?.startsAt ?? null,
        hasUnpublishedChanges: hasUnpublishedChanges(r),
        updatedAt: r.updatedAt,
      };
    });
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
