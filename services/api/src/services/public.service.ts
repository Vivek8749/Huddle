/** What guests can see through the shareable link: always the latest published version. */
import type { EventRecord, PublicEventView } from '@huddle/contracts';
import { buildIcs } from '../domain/ics.js';
import { eventPath } from '../domain/links.js';
import { siteFor, toPublicMedia } from '../domain/media.js';
import { ApiError, notFound } from '../http/errors.js';
import type { Deps } from './deps.js';
import type { GuestsService } from './guests.service.js';
import { toPublicOrganization } from './organizations.service.js';

export class PublicService {
  constructor(
    private readonly d: Deps,
    private readonly guests: GuestsService,
  ) {}

  async requirePublished(slug: string): Promise<EventRecord & { published: NonNullable<EventRecord['published']> }> {
    const record = await this.d.repo.getEventBySlug(slug);
    if (!record?.published) throw notFound('Event');
    return record as EventRecord & { published: NonNullable<EventRecord['published']> };
  }

  private url(record: EventRecord): string {
    return `${this.d.config.publicBaseUrl}${eventPath(record)}`;
  }

  async view(slug: string): Promise<PublicEventView> {
    const record = await this.requirePublished(slug);
    const [registrations, media, org] = await Promise.all([
      this.d.repo.listRegistrations(record.id),
      this.d.repo.listMedia(record.id),
      record.orgId ? this.d.repo.getOrganization(record.orgId) : Promise.resolve(undefined),
    ]);
    return {
      slug: record.slug,
      url: this.url(record),
      organization: org ? toPublicOrganization(org) : null,
      version: record.version,
      publishedAt: record.publishedAt,
      updatedAt: record.lastUpdate?.at ?? record.publishedAt ?? record.updatedAt,
      details: record.published,
      lastUpdate: record.lastUpdate,
      site: siteFor(record, media),
      media: media.map((m) => toPublicMedia(m, this.d.config.mediaBaseUrl)),
      registration: this.guests.registrationStatus(record, registrations),
      features: { audio: this.d.speech.enabled && record.lastUpdate !== null },
    };
  }

  async calendar(slug: string): Promise<string> {
    const record = await this.requirePublished(slug);
    return buildIcs(record.published, record.slug, this.url(record), record.version);
  }

  /** Spoken version of the latest update (Amazon Polly). */
  async announcement(slug: string): Promise<Buffer> {
    const view = await this.view(slug);
    if (!this.d.speech.enabled || !view.lastUpdate) throw new ApiError(404, 'no_announcement', 'No spoken update available');
    const u = view.lastUpdate;
    const text = `Update for ${view.details.title}. ${u.headline}. ${u.guestMessage} ${u.accessibilityNote}`.trim();
    return this.d.speech.synthesize(text);
  }
}
