/** Photos and videos for an event's page: direct-to-storage uploads, checks, alt text, removal. */
import {
  type EventRecord,
  MEDIA_LIMITS,
  type MediaItem,
  MediaRegisterInput,
  type MediaUploadTicket,
  MediaUpdateInput,
  MediaUploadInput,
  type OrganizerEventView,
} from '@huddle/contracts';
import { newId } from '../domain/ids.js';
import { mediaKeys } from '../domain/media.js';
import { ApiError, conflict, notFound, parseBody } from '../http/errors.js';
import type { Deps } from './deps.js';
import type { EventsService } from './events.service.js';

export class MediaService {
  constructor(
    private readonly d: Deps,
    private readonly events: EventsService,
  ) {}

  /** Step 1: where the browser should upload the file and its thumbnail. */
  async createUpload(record: EventRecord, body: unknown): Promise<MediaUploadTicket> {
    const input = parseBody(MediaUploadInput, body);
    if ((await this.d.repo.listMedia(record.id)).length >= MEDIA_LIMITS.perEvent) {
      throw conflict(`An event can have up to ${MEDIA_LIMITS.perEvent} photos and videos. Remove one to add another.`);
    }
    const mediaId = newId();
    const { key, thumbKey } = mediaKeys(record.id, mediaId, input.contentType);
    return {
      mediaId,
      original: await this.d.storage.uploadTarget(key, input.contentType, input.size),
      thumb: await this.d.storage.uploadTarget(thumbKey, 'image/jpeg', input.thumbSize),
    };
  }

  /** Step 2: check what arrived, screen it, and add it to the event's library. */
  async register(record: EventRecord, body: unknown): Promise<OrganizerEventView> {
    const input = parseBody(MediaRegisterInput, body);
    if (await this.d.repo.getMedia(record.id, input.mediaId)) return this.events.view(record);
    const { key, thumbKey } = mediaKeys(record.id, input.mediaId, input.contentType);
    const [original, thumb] = await Promise.all([this.d.storage.head(key), this.d.storage.head(thumbKey)]);
    const maxBytes = input.kind === 'image' ? MEDIA_LIMITS.imageBytes : MEDIA_LIMITS.videoBytes;
    if (!original || !thumb) throw new ApiError(400, 'upload_missing', 'The upload did not finish. Please try again.');
    if (original.size > maxBytes || thumb.size > MEDIA_LIMITS.thumbBytes) {
      await this.d.storage.remove([key, thumbKey]);
      throw new ApiError(413, 'too_large', 'That file is too large.');
    }

    const reason = await this.d.moderator.check(await this.d.storage.read(thumbKey));
    if (reason) {
      await this.d.storage.remove([key, thumbKey]);
      throw new ApiError(422, 'media_rejected', reason);
    }

    const item: MediaItem = {
      id: input.mediaId,
      eventId: record.id,
      kind: input.kind,
      contentType: input.contentType,
      key,
      thumbKey,
      size: original.size,
      width: input.width,
      height: input.height,
      durationSec: input.durationSec,
      altText: '',
      createdAt: this.d.now().toISOString(),
    };
    await this.d.repo.putMedia(item);
    return this.events.view(record);
  }

  async updateAltText(record: EventRecord, mediaId: string, body: unknown): Promise<OrganizerEventView> {
    const { altText } = parseBody(MediaUpdateInput, body);
    const item = await this.d.repo.getMedia(record.id, mediaId);
    if (!item) throw notFound('Photo or video');
    await this.d.repo.putMedia({ ...item, altText });
    return this.events.view(record);
  }

  async remove(record: EventRecord, mediaId: string): Promise<OrganizerEventView> {
    const item = await this.d.repo.getMedia(record.id, mediaId);
    if (!item) throw notFound('Photo or video');
    await this.d.repo.deleteMedia(record.id, mediaId);
    await this.d.storage.remove([item.key, item.thumbKey]);
    if (record.site) {
      const previous = record.updatedAt;
      const { custom, ...site } = record.site;
      record.site = {
        ...site,
        ...(custom && custom.artMediaId !== mediaId ? { custom } : {}),
        heroMediaId: record.site.heroMediaId === mediaId ? null : record.site.heroMediaId,
        blocks: record.site.blocks.filter((b) => b.type !== 'media' || b.mediaId !== mediaId),
      };
      await this.events.save(record, previous);
    }
    return this.events.view(record);
  }

  async removeAll(record: EventRecord): Promise<void> {
    const items = await this.d.repo.listMedia(record.id);
    await this.d.storage.remove(items.flatMap((m) => [m.key, m.thumbKey]));
  }
}
