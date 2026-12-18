/**
 * The helper assistant on public pages. Guests ask in their own words ("is there a ramp?",
 * "what's on this Friday?") and get answers grounded only in the published details.
 * A daily cap per event and per portal keeps anonymous traffic from draining AI credits.
 */
import { type AskResponse, AskInput, type EventRecord, type Organization } from '@huddle/contracts';
import { nowLocal } from '../domain/time.js';
import { parseBody, tooMany } from '../http/errors.js';
import type { Deps } from './deps.js';
import type { GuestsService } from './guests.service.js';
import type { OrganizationsService } from './organizations.service.js';
import type { PublicService } from './public.service.js';

/** Events sent to the model for a portal question: enough to answer, small enough to stay cheap. */
const PORTAL_EVENT_LIMIT = 10;

export class AskService {
  constructor(
    private readonly d: Deps,
    private readonly publicView: PublicService,
    private readonly orgs: OrganizationsService,
    private readonly guests: GuestsService,
  ) {}

  async askEvent(slug: string, body: unknown): Promise<AskResponse> {
    const input = parseBody(AskInput, body);
    const record = await this.publicView.requirePublished(slug);
    await this.countQuestion(`ask#event#${record.id}`);
    const org = record.orgId ? await this.d.repo.getOrganization(record.orgId) : undefined;
    return this.ask(input, 'event', org, [record], record.published.timezone);
  }

  async askOrganization(orgSlug: string, body: unknown): Promise<AskResponse> {
    const input = parseBody(AskInput, body);
    const org = await this.orgs.requirePublic(orgSlug);
    await this.countQuestion(`ask#org#${org.id}`);
    const cards = await this.orgs.eventCards(org.id);
    const slugs = cards.slice(0, PORTAL_EVENT_LIMIT).map((c) => c.slug);
    const records = (await Promise.all(slugs.map((s) => this.d.repo.getEventBySlug(s)))).filter(
      (r): r is EventRecord => Boolean(r?.published),
    );
    return this.ask(input, 'organization', org, records, records[0]?.published?.timezone ?? 'Asia/Kolkata');
  }

  private async ask(
    input: AskInput,
    scope: 'event' | 'organization',
    org: Organization | undefined,
    records: EventRecord[],
    timezone: string,
  ): Promise<AskResponse> {
    const events = await Promise.all(
      records.map(async (r) => {
        const status = this.guests.registrationStatus(r, await this.d.repo.listRegistrations(r.id));
        return {
          slug: r.slug,
          details: r.published,
          lastUpdate: r.lastUpdate
            ? { headline: r.lastUpdate.headline, guestMessage: r.lastUpdate.guestMessage, accessibilityNote: r.lastUpdate.accessibilityNote, at: r.lastUpdate.at }
            : null,
          registrationOpen: status.open,
          placesLeft: status.remaining,
        };
      }),
    );
    return this.d.ai.call<AskResponse>('ask', {
      question: input.question,
      history: input.history,
      scope,
      organization: org
        ? { name: org.name, tagline: org.tagline, about: org.about, contactEmail: org.contactEmail || null, website: org.website || null }
        : null,
      events,
      now: nowLocal(timezone, this.d.now()),
    });
  }

  private async countQuestion(scope: string): Promise<void> {
    const limit = this.d.config.limits.guestQuestionsPerDay;
    if ((await this.d.repo.countUse(scope, this.d.now())) > limit) {
      throw tooMany('The assistant has answered a lot of questions today. Please check the details on this page or contact the organizer.');
    }
  }
}
