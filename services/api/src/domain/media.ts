import { DEFAULT_SITE, type EventRecord, type MediaItem, type PublicMedia, type SiteDesign } from '@huddle/contracts';

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };

/** Object keys start with "media/" so CloudFront can serve /media/* straight from the bucket. */
export function mediaKeys(eventId: string, mediaId: string, contentType: string): { key: string; thumbKey: string } {
  const base = `media/events/${eventId}/${mediaId}`;
  return { key: `${base}/original.${EXTENSIONS[contentType] ?? 'bin'}`, thumbKey: `${base}/thumb.jpg` };
}

export function toPublicMedia(item: MediaItem, baseUrl: string): PublicMedia {
  return {
    id: item.id,
    kind: item.kind,
    url: `${baseUrl}/${item.key}`,
    thumbUrl: `${baseUrl}/${item.thumbKey}`,
    width: item.width,
    height: item.height,
    altText: item.altText,
  };
}

/** The event's page design, minus references to media that no longer exists. */
export function siteFor(record: EventRecord, media: Array<{ id: string }>): SiteDesign {
  const site = record.site ?? DEFAULT_SITE;
  const ids = new Set(media.map((m) => m.id));
  const { custom, ...rest } = site;
  return {
    ...rest,
    ...(custom && ids.has(custom.artMediaId) ? { custom } : {}),
    heroMediaId: site.heroMediaId && ids.has(site.heroMediaId) ? site.heroMediaId : null,
    blocks: site.blocks.filter((b) => b.type !== 'media' || ids.has(b.mediaId)),
  };
}
