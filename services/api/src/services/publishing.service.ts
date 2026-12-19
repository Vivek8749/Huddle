/**
 * Review and publish. The diff is computed in code; the AI only drafts the wording
 * of the notice, which the organizer can edit before anything is sent.
 */
import {
  type Brief,
  BriefSchema,
  type Change,
  computeChanges,
  type EventDetails,
  EventDetailsSchema,
  type EventRecord,
  type Need,
  type OrganizerEventView,
  type PublishInput,
  type PublishPreview,
  type Registration,
  type StaffMember,
  touchedIds,
} from '@huddle/contracts';
import { badRequest } from '../http/errors.js';
import type { Deps } from './deps.js';
import type { EventsService } from './events.service.js';

export class PublishingService {
  constructor(
    private readonly d: Deps,
    private readonly events: EventsService,
  ) {}

  async preview(record: EventRecord): Promise<PublishPreview> {
    const draft = record.draft;
    if (!draft) throw badRequest('There is no draft to publish yet');
    const valid = EventDetailsSchema.safeParse(draft);
    const validationErrors = valid.success ? [] : valid.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    const firstPublish = record.version === 0;
    const changes = firstPublish || !record.published ? [] : computeChanges(record.published, draft);

    const [registrations, staff] = await Promise.all([
      this.d.repo.listRegistrations(record.id),
      this.d.repo.listStaff(record.id),
    ]);
    const audience = audienceOf(registrations, staff);

    let brief: Brief | null = null;
    if (!firstPublish && changes.length && validationErrors.length === 0) {
      const previous = record.updatedAt;
      this.events.consumeAiCall(record);
      await this.events.save(record, previous);
      try {
        brief = BriefSchema.parse(
          await this.d.ai.call<Brief>('brief', {
            before: record.published,
            after: draft,
            changes: changes.map((c) => c.text),
            audience: {
              guestCount: audience.guests,
              accessibilityNeeds: audience.accessibilityNeeds,
              staff: groupStaff(staff),
            },
          }),
        );
      } catch (err) {
        console.warn('Brief generation failed; using a plain summary instead', err);
        brief = fallbackBrief(changes, draft, groupStaff(staff).map((g) => g.role));
      }
      // The model can leave this out. Guests who asked for support still need it.
      if (!brief.accessibilityNote.trim()) brief.accessibilityNote = accessibilityNote(changes, draft);
    }
    return { firstPublish, changes, brief, audience, validationErrors };
  }

  async publish(record: EventRecord, input: PublishInput): Promise<OrganizerEventView> {
    const draft = record.draft;
    if (!draft) throw badRequest('There is no draft to publish yet');
    const parsed = EventDetailsSchema.safeParse(draft);
    if (!parsed.success) throw badRequest('Fix the draft before publishing', parsed.error.issues);

    const firstPublish = record.version === 0 || !record.published;
    const changes = firstPublish ? [] : computeChanges(record.published, draft);
    if (!firstPublish && changes.length === 0) throw badRequest('There are no changes to publish');

    const staff = firstPublish ? [] : await this.d.repo.listStaff(record.id);
    const brief = firstPublish ? null : (input.brief ?? fallbackBrief(changes, draft, groupStaff(staff).map((g) => g.role)));
    const now = this.d.now().toISOString();
    const previous = record.updatedAt;
    const version = record.version + 1;

    await this.d.repo.putVersion({
      eventId: record.id,
      version,
      publishedAt: now,
      changes,
      brief,
      notify: !firstPublish && input.notify,
      details: draft,
    });

    record.version = version;
    record.status = 'published';
    record.published = structuredClone(draft);
    record.publishedAt = record.publishedAt ?? now;
    if (brief) {
      const touched = touchedIds(changes);
      record.lastUpdate = {
        version,
        at: now,
        headline: brief.headline,
        guestMessage: brief.guestMessage,
        accessibilityNote: brief.accessibilityNote,
        sessionIds: touched.sessionIds,
        locationIds: touched.locationIds,
      };
    }
    await this.events.save(record, previous);

    if (brief && input.notify) {
      await this.d.bus.publish({ type: 'event.updated', eventId: record.id, version });
    }
    return this.events.view(record);
  }
}

function audienceOf(registrations: Registration[], staff: StaffMember[]): PublishPreview['audience'] {
  const accessibilityNeeds: Partial<Record<Need, number>> = {};
  for (const r of registrations) for (const need of r.needs) accessibilityNeeds[need] = (accessibilityNeeds[need] ?? 0) + 1;
  return {
    guests: registrations.length,
    staff: staff.length,
    roles: [...new Set(staff.map((s) => s.role))],
    accessibilityNeeds,
  };
}

function groupStaff(staff: StaffMember[]): Array<{ role: string; count: number; locationIds: string[] }> {
  const groups = new Map<string, { role: string; count: number; locationIds: Set<string> }>();
  for (const member of staff) {
    const key = member.role.trim().toLowerCase();
    const group = groups.get(key) ?? { role: member.role.trim(), count: 0, locationIds: new Set<string>() };
    group.count += 1;
    member.locationIds.forEach((id) => group.locationIds.add(id));
    groups.set(key, group);
  }
  return [...groups.values()].map((g) => ({ role: g.role, count: g.count, locationIds: [...g.locationIds] }));
}

/**
 * Access details of every place this update affects: places that changed, and places a session moved to
 * or was added at. Copied from the event as written, so it can't promise a ramp that isn't there.
 */
export function accessibilityNote(changes: Change[], after: EventDetails): string {
  const places = new Set<string>();
  for (const c of changes) {
    if (c.scope === 'location' && ['added', 'name', 'address', 'entrance', 'accessibility'].includes(c.field)) places.add(c.targetId!);
    if (c.scope === 'session' && ['added', 'locationId'].includes(c.field)) {
      const session = after.sessions.find((s) => s.id === c.targetId);
      if (session) places.add(session.locationId);
    }
  }
  return after.locations
    .filter((l) => places.has(l.id) && l.accessibility.length > 0)
    .map((l) => {
      const entrance = l.entrance.trim() ? ` Entrance: ${l.entrance.trim().replace(/[.\s]+$/, '')}.` : '';
      return `${l.name}: ${l.accessibility.map((a) => a.trim().replace(/[.\s]+$/, '')).join('; ')}.${entrance}`;
    })
    .join('\n')
    .slice(0, 1500);
}

/** Used when the AI is unavailable: plain, correct, and still editable by the organizer. */
export function fallbackBrief(changes: Change[], after: EventDetails, roles: string[]): Brief {
  const main = changes.find((c) => c.critical) ?? changes[0];
  const headline = main ? main.text.slice(0, 120) : 'Event details updated';
  const summary = changes.slice(0, 4).map((c) => c.text).join('. ');
  return {
    headline,
    guestMessage: `${summary}. Check the event page for the latest details.`,
    accessibilityNote: accessibilityNote(changes, after),
    staffInstructions: roles.map((role) => ({ role, instruction: `Please note: ${summary}. Help guests find the right place.` })),
    critical: changes.some((c) => c.critical),
  };
}
