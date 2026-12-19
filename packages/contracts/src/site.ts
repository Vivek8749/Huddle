/**
 * The look of an event's public page: a theme, an accent colour, the organizer's photos and
 * videos, and a Hinge-style gallery mixing media with short prompt cards.
 * Design changes go live straight away (like the invitation card): they never change facts
 * guests rely on, so they don't need a reviewed update.
 */
import { z } from 'zod';
import { CustomDesignSchema } from './custom-design.js';

export const THEMES = ['classic', 'poster', 'summit', 'night', 'editorial'] as const;
export type Theme = (typeof THEMES)[number];
export const ThemeSchema = z.enum(THEMES);

export const THEME_INFO: Record<Theme, { name: string; description: string; bestFor: string }> = {
  classic: { name: 'Classic', description: 'Calm gradient header and clear cards.', bestFor: 'Any event' },
  poster: { name: 'Poster', description: 'Bold type, bright colour and tilted photo stickers.', bestFor: 'Festivals, fairs, parties' },
  summit: { name: 'Summit', description: 'Clean and professional, sticky register bar, colour-coded venues.', bestFor: 'Conferences, meetups, workshops' },
  night: { name: 'Night', description: 'Dark, full-bleed visuals with a neon glow.', bestFor: 'Concerts, DJ nights, shows' },
  editorial: { name: 'Editorial', description: 'Elegant serif, white space, magazine gallery.', bestFor: 'Weddings, galas, exhibitions' },
};

export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #f59e0b');

export const SITE_SECTIONS = ['gallery', 'schedule', 'venues', 'notes'] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number];

export const SiteBlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('media'), mediaId: z.string().min(1).max(64), caption: z.string().max(160).default('') }),
  z.object({ type: z.literal('prompt'), label: z.string().trim().min(1).max(60), text: z.string().trim().min(1).max(400) }),
]);
export type SiteBlock = z.infer<typeof SiteBlockSchema>;

export const SiteDesignSchema = z.object({
  theme: ThemeSchema,
  accent: HexColorSchema,
  heroMediaId: z.string().max(64).nullable(),
  blocks: z.array(SiteBlockSchema).max(40),
  hidden: z.array(z.enum(SITE_SECTIONS)).max(SITE_SECTIONS.length).default([]),
  /** A header imported from Canva or Figma. It replaces the theme's header while it is on. */
  custom: CustomDesignSchema.optional(),
});
export type SiteDesign = z.infer<typeof SiteDesignSchema>;
export type SiteDesignBody = z.input<typeof SiteDesignSchema>;

export const DEFAULT_SITE: SiteDesign = { theme: 'classic', accent: '#f59e0b', heroMediaId: null, blocks: [], hidden: [] };

// ── Media ───────────────────────────────────────────────────────────────────

export const MEDIA_LIMITS = {
  perEvent: 12,
  imageBytes: 8 * 1024 * 1024,
  videoBytes: 60 * 1024 * 1024,
  videoSeconds: 90,
  thumbBytes: 600 * 1024,
} as const;

export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const MediaKindSchema = z.enum(['image', 'video']);
export type MediaKind = z.infer<typeof MediaKindSchema>;

/** Step 1: ask where to upload. Images are converted to JPEG in the browser first. */
export const MediaUploadInput = z
  .object({
    kind: MediaKindSchema,
    contentType: z.enum(['image/jpeg', ...VIDEO_TYPES]),
    size: z.number().int().positive(),
    thumbSize: z.number().int().positive().max(MEDIA_LIMITS.thumbBytes),
  })
  .superRefine((v, ctx) => {
    const isImage = v.kind === 'image';
    if (isImage !== (v.contentType === 'image/jpeg')) ctx.addIssue({ code: 'custom', message: 'contentType does not match kind' });
    const max = isImage ? MEDIA_LIMITS.imageBytes : MEDIA_LIMITS.videoBytes;
    if (v.size > max) ctx.addIssue({ code: 'custom', message: `Files can be up to ${Math.round(max / 1024 / 1024)} MB` });
  });
export type MediaUploadInput = z.infer<typeof MediaUploadInput>;

export interface UploadTarget {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export interface MediaUploadTicket {
  mediaId: string;
  original: UploadTarget;
  /** Small JPEG (a frame for videos): used for galleries, the AI designer and moderation. */
  thumb: UploadTarget;
}

/** Step 2: after uploading, register the media so it can be used on the page. */
export const MediaRegisterInput = z.object({
  mediaId: z.string().uuid(),
  kind: MediaKindSchema,
  contentType: z.enum(['image/jpeg', ...VIDEO_TYPES]),
  width: z.number().int().min(1).max(20000),
  height: z.number().int().min(1).max(20000),
  durationSec: z.number().min(0).max(MEDIA_LIMITS.videoSeconds).nullable(),
});
export type MediaRegisterInput = z.infer<typeof MediaRegisterInput>;

export const MediaUpdateInput = z.object({ altText: z.string().trim().max(200) });

export interface MediaItem {
  id: string;
  eventId: string;
  kind: MediaKind;
  contentType: string;
  key: string;
  thumbKey: string;
  size: number;
  width: number;
  height: number;
  durationSec: number | null;
  altText: string;
  createdAt: string;
}

/** What pages need to show a media item. URLs are same-origin paths (/media/...). */
export interface PublicMedia {
  id: string;
  kind: MediaKind;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  altText: string;
}

export const DesignInput = z.object({ style: z.string().trim().max(300).default('') });
