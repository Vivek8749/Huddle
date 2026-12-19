/**
 * The look of the public page. Organizers pick a theme and arrange the gallery themselves,
 * or let the AI designer compose it from their photos (Amazon Nova sees each image).
 */
import { DEFAULT_SITE, DesignInput, type DesignResponse, type EventRecord, type OrganizerEventView, SiteDesignSchema } from '@huddle/contracts';
import { siteFor } from '../domain/media.js';
import { ApiError, parseBody } from '../http/errors.js';
import type { Deps } from './deps.js';
import type { EventsService } from './events.service.js';

interface AiDesign {
  reply: string;
  theme: (typeof DEFAULT_SITE)['theme'];
  accent: string;
  heroMediaId: string | null;
  blocks: Array<{ type: 'media'; mediaId: string; caption: string } | { type: 'prompt'; label: string; text: string }>;
  altTexts: Array<{ mediaId: string; altText: string }>;
}

export class SiteService {
  constructor(
    private readonly d: Deps,
    private readonly events: EventsService,
  ) {}

  /** Save the organizer's own choices. Goes live at once; nothing guests rely on changes. */
  async save(record: EventRecord, body: unknown): Promise<OrganizerEventView> {
    const design = parseBody(SiteDesignSchema, body);
    const previous = record.updatedAt;
    record.site = siteFor({ ...record, site: design }, await this.d.repo.listMedia(record.id));
    await this.events.save(record, previous);
    return this.events.view(record);
  }

  /** Let the AI compose theme, colour, hero and gallery from the uploaded media. */
  async autoDesign(record: EventRecord, body: unknown): Promise<DesignResponse> {
    const { style } = parseBody(DesignInput, body ?? {});
    const details = record.draft ?? record.published;
    if (!details) throw new ApiError(400, 'bad_request', 'Describe the event first.');
    const previous = record.updatedAt;
    // An imported header is artwork for the custom design, not a photo for the gallery.
    const uploads = await this.d.repo.listMedia(record.id);
    const media = uploads.filter((m) => m.id !== record.site?.custom?.artMediaId);
    const thumbs = await Promise.all(media.map((m) => this.d.storage.read(m.thumbKey)));
    const payload = {
      event: details,
      style,
      media: media.map((m, i) => ({ id: m.id, kind: m.kind, width: m.width, height: m.height, image: thumbs[i]!.toString('base64') })),
    };
    // Lambda's synchronous Invoke limit applies to the UTF-8 JSON envelope, including its wrapper.
    if (Buffer.byteLength(JSON.stringify({ action: 'design', payload }), 'utf8') > 6 * 1024 * 1024) {
      throw new ApiError(413, 'payload_too_large', 'These thumbnails are too large to send to the AI designer. Remove or replace some large images, then try again. Your media is unchanged and no AI quota was used.');
    }

    this.events.consumeAiCall(record);
    await this.events.save(record, previous);
    const quotaUpdatedAt = record.updatedAt;

    const result = await this.d.ai.call<AiDesign>('design', payload);

    record.site = siteFor(
      {
        ...record,
        site: SiteDesignSchema.parse({
          theme: result.theme,
          accent: result.accent,
          heroMediaId: result.heroMediaId,
          blocks: result.blocks,
          hidden: record.site?.hidden ?? [],
          // Keep an imported design, but show what the AI just made.
          custom: record.site?.custom && { ...record.site.custom, on: false },
        }),
      },
      uploads,
    );
    await this.events.save(record, quotaUpdatedAt);

    // Describe images for screen readers, without overwriting what the organizer wrote.
    const alt = new Map(result.altTexts.map((a) => [a.mediaId, a.altText]));
    await Promise.all(media.filter((m) => !m.altText && alt.get(m.id)).map((m) => this.d.repo.putMedia({ ...m, altText: alt.get(m.id)! })));

    return { reply: result.reply, view: await this.events.view(record) };
  }
}
