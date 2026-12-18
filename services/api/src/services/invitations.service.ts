/** E-invitation copy (AI-written or edited by hand) and sending invitations by email. */
import { type EventRecord, type Invitation, InvitationSchema, type OrganizerEventView, type Palette } from '@huddle/contracts';
import { badRequest, parseBody } from '../http/errors.js';
import type { Deps } from './deps.js';
import type { EventsService } from './events.service.js';

export class InvitationsService {
  constructor(
    private readonly d: Deps,
    private readonly events: EventsService,
  ) {}

  async generate(record: EventRecord, options: { tone?: string; palette?: Palette }): Promise<OrganizerEventView> {
    const details = record.draft ?? record.published;
    if (!details) throw badRequest('Create the event first');
    const previous = record.updatedAt;
    this.events.consumeAiCall(record);
    await this.events.save(record, previous);
    const copy = InvitationSchema.parse(
      await this.d.ai.call<Invitation>('invitation', { event: details, tone: options.tone ?? 'warm' }),
    );
    return this.apply(record, { ...copy, palette: options.palette ?? copy.palette });
  }

  async update(record: EventRecord, body: unknown): Promise<OrganizerEventView> {
    return this.apply(record, parseBody(InvitationSchema, body));
  }

  /**
   * The card isn't part of the versioned guest details: changing it updates draft and
   * live copy together and never triggers an update notice.
   */
  private async apply(record: EventRecord, invitation: Invitation): Promise<OrganizerEventView> {
    const latest = (await this.d.repo.getEvent(record.id)) ?? record;
    const previous = latest.updatedAt;
    if (latest.draft) latest.draft.invitation = invitation;
    if (latest.published) latest.published.invitation = invitation;
    await this.events.save(latest, previous);
    return this.events.view(latest);
  }

  async send(record: EventRecord, emails: string[]): Promise<{ queued: number }> {
    if (record.status !== 'published') throw badRequest('Publish the event before sending invitations');
    const unique = [...new Set(emails.map((e) => e.trim().toLowerCase()))];
    await this.d.bus.publish({ type: 'invitations.requested', eventId: record.id, emails: unique });
    return { queued: unique.length };
  }
}
