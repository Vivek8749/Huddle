/**
 * Event details: the structured content of an event page.
 * Mirrors services/ai/huddle_ai/schemas.py (EventDetails). Both sides validate
 * /fixtures/winter-festival.event.json in their tests to keep them in sync.
 */
import { z } from 'zod';
import { currentTimezone } from './timezone.js';

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const localDateTime = z.string().regex(LOCAL_DATETIME, 'Use format YYYY-MM-DDTHH:MM');
const id = z.string().regex(ID, 'Use a kebab-case id');

export const PALETTES = ['frost', 'ember', 'pine', 'aurora'] as const;
export const PaletteSchema = z.enum(PALETTES);
export type Palette = z.infer<typeof PaletteSchema>;

export const LocationSchema = z.object({
  id,
  name: z.string().min(1).max(200),
  address: z.string().max(500),
  entrance: z.string().max(500),
  accessibility: z.array(z.string().max(300)).max(20),
  indoor: z.boolean(),
});
export type Location = z.infer<typeof LocationSchema>;

export const SessionSchema = z.object({
  id,
  title: z.string().min(1).max(200),
  startsAt: localDateTime,
  endsAt: localDateTime,
  locationId: id,
  description: z.string().max(2000),
  host: z.string().max(200).nullable(),
});
export type Session = z.infer<typeof SessionSchema>;

export const RegistrationSettingsSchema = z.object({
  enabled: z.boolean(),
  capacity: z.number().int().positive().nullable(),
  deadline: localDateTime.nullable(),
});

export const InvitationSchema = z.object({
  headline: z.string().min(1).max(120),
  message: z.string().min(1).max(600),
  palette: PaletteSchema,
});
export type Invitation = z.infer<typeof InvitationSchema>;

export const EventDetailsSchema = z
  .object({
    title: z.string().min(1).max(200),
    tagline: z.string().max(300),
    description: z.string().max(5000),
    startsAt: localDateTime,
    endsAt: localDateTime,
    timezone: z.string().min(1).max(64).overwrite(currentTimezone),
    hostName: z.string().max(200),
    contactEmail: z.string().max(320).nullable(),
    locations: z.array(LocationSchema).max(50),
    sessions: z.array(SessionSchema).max(100),
    registration: RegistrationSettingsSchema,
    guestNotes: z.array(z.string().max(500)).max(20),
    invitation: InvitationSchema,
  })
  .superRefine((event, ctx) => {
    const locationIds = new Set(event.locations.map((l) => l.id));
    if (locationIds.size !== event.locations.length) {
      ctx.addIssue({ code: 'custom', message: 'Location ids must be unique', path: ['locations'] });
    }
    const sessionIds = new Set(event.sessions.map((s) => s.id));
    if (sessionIds.size !== event.sessions.length) {
      ctx.addIssue({ code: 'custom', message: 'Session ids must be unique', path: ['sessions'] });
    }
    event.sessions.forEach((session, index) => {
      if (!locationIds.has(session.locationId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Unknown location '${session.locationId}'`,
          path: ['sessions', index, 'locationId'],
        });
      }
      if (session.endsAt < session.startsAt) {
        ctx.addIssue({ code: 'custom', message: 'Session ends before it starts', path: ['sessions', index] });
      }
    });
  });
export type EventDetails = z.infer<typeof EventDetailsSchema>;
