/**
 * Records and request/response shapes shared by the API and the web app.
 */
import { z } from 'zod';
import type { Change } from './diff.js';
import { type EventDetails, type Palette, PaletteSchema } from './event.js';
import { localDateTime } from './event.js';
import type { PublicMedia, SiteDesign, Theme } from './site.js';
import { currentTimezone } from './timezone.js';

// ── Accessibility needs guests can flag at registration ────────────────────

export const NEEDS = {
  stepFree: 'Step-free access',
  reservedSeating: 'Reserved / accessible seating',
  quietSpace: 'Quiet space',
  signLanguage: 'Sign language interpretation',
  other: 'Other',
} as const;
export type Need = keyof typeof NEEDS;
export const NeedSchema = z.enum(Object.keys(NEEDS) as [Need, ...Need[]]);

// ── AI-drafted change notice ────────────────────────────────────────────────

export const StaffInstructionSchema = z.object({
  role: z.string().min(1).max(100),
  instruction: z.string().min(1).max(1500),
});
export const BriefSchema = z.object({
  headline: z.string().min(1).max(200),
  guestMessage: z.string().min(1).max(2000),
  accessibilityNote: z.string().max(1500),
  staffInstructions: z.array(StaffInstructionSchema).max(30),
  critical: z.boolean(),
});
export type Brief = z.infer<typeof BriefSchema>;
export type StaffInstruction = z.infer<typeof StaffInstructionSchema>;

// ── Stored records ──────────────────────────────────────────────────────────

export type EventStatus = 'draft' | 'published';

export interface LastUpdate {
  version: number;
  at: string;
  headline: string;
  guestMessage: string;
  accessibilityNote: string;
  sessionIds: string[];
  locationIds: string[];
}

export interface EventRecord {
  id: string;
  /** Organization the event belongs to; its portal lists the event. */
  orgId: string | null;
  /** Copied from the organization (portal slugs never change), so links need no extra lookup. */
  orgSlug: string | null;
  /** Organizer who created it. */
  ownerId: string;
  slug: string;
  status: EventStatus;
  /** Number of the live version; 0 before the first publish. */
  version: number;
  /** Working copy the organizer edits (with the assistant or by hand). */
  draft: EventDetails | null;
  /** What guests see. */
  published: EventDetails | null;
  lastUpdate: LastUpdate | null;
  /** Theme, colours and gallery of the public page. Missing on events created before themes. */
  site?: SiteDesign;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  usage: { day: string; aiCalls: number };
}

export interface VersionRecord {
  eventId: string;
  version: number;
  publishedAt: string;
  changes: Change[];
  brief: Brief | null;
  notify: boolean;
  details: EventDetails;
}

export interface ChatMessage {
  id: string;
  eventId: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  changeSummary?: string[];
  followUps?: string[];
  error?: boolean;
}

export interface Registration {
  id: string;
  eventId: string;
  name: string;
  email: string;
  partySize: number;
  needs: Need[];
  note: string;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  eventId: string;
  name: string;
  role: string;
  email: string;
  locationIds: string[];
  createdAt: string;
}

export type DeliveryKind = 'update' | 'invitation';
export type RecipientType = 'guest' | 'staff' | 'invitee';

export interface Delivery {
  eventId: string;
  kind: DeliveryKind;
  version: number;
  recipientType: RecipientType;
  recipientId: string;
  name: string;
  email: string;
  token: string;
  /** "sent" via SES, "logged" to the local outbox in development, or "failed". */
  status: 'sent' | 'logged' | 'failed';
  error?: string;
  role?: string;
  sentAt: string;
  ackAt: string | null;
}

// ── Organizations: each gets its own public portal, like a company's careers site ──

/** Portal slugs that would clash with the app's own routes. */
export const RESERVED_ORG_SLUGS = [
  'app', 'auth', 'api', 'e', 'ack', 'o', 'assets', 'admin', 'login', 'logout', 'signup', 'sign-in',
  'about', 'help', 'support', 'pricing', 'docs', 'static', 'public', 'www', 'huddle', 'settings',
] as const;

export const OrgSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/, 'Use 3-40 lowercase letters, numbers or dashes')
  .refine((s) => !s.includes('--'), 'No double dashes')
  .refine((s) => !(RESERVED_ORG_SLUGS as readonly string[]).includes(s), 'That address is reserved');

const optionalEmail = z.union([z.email().max(320), z.literal('')]);
const optionalUrl = z.union([z.url({ protocol: /^https?$/ }).max(300), z.literal('')]);

export const OrganizationInput = z.object({
  name: z.string().trim().min(2).max(80),
  tagline: z.string().trim().max(140).default(''),
  about: z.string().trim().max(2000).default(''),
  contactEmail: optionalEmail.default(''),
  website: optionalUrl.default(''),
  palette: PaletteSchema.default('frost'),
});
export type OrganizationInput = z.infer<typeof OrganizationInput>;

export const CreateOrganizationInput = OrganizationInput.extend({ slug: OrgSlugSchema });
export type CreateOrganizationInput = z.infer<typeof CreateOrganizationInput>;
/** Request bodies as clients send them (defaults not yet applied). */
export type OrganizationBody = z.input<typeof OrganizationInput>;
export type CreateOrganizationBody = z.input<typeof CreateOrganizationInput>;

export const JoinOrganizationInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8}$/, 'Join codes are 8 letters and numbers'),
});

export const OrgRoleSchema = z.enum(['owner', 'member']);
export type OrgRole = z.infer<typeof OrgRoleSchema>;
export const MemberRoleInput = z.object({ role: OrgRoleSchema });

export interface Organization {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  about: string;
  contactEmail: string;
  website: string;
  palette: Palette;
  ownerId: string;
  /** Teammates enter this to join the organization. Not a secret for guests, but not shown publicly. */
  joinCode: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrgMember {
  orgId: string;
  userId: string;
  email: string;
  role: OrgRole;
  joinedAt: string;
}

export type PublicOrganization = Pick<Organization, 'slug' | 'name' | 'tagline' | 'about' | 'contactEmail' | 'website' | 'palette'>;

// ── Guest helper assistant ──────────────────────────────────────────────────

export const AskInput = z.object({
  question: z.string().trim().min(1).max(500),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(2000) }))
    .max(8)
    .default([]),
});
export type AskInput = z.infer<typeof AskInput>;
export type AskTurn = AskInput['history'][number];

export interface AskResponse {
  answer: string;
  /** false when the published details don't contain the answer. */
  answered: boolean;
  /** Events the answer refers to (links on the portal). */
  eventSlugs: string[];
  suggestions: string[];
}

// ── Request bodies ──────────────────────────────────────────────────────────

export const SendMessageInput = z.object({ text: z.string().trim().min(1).max(4000) });

export const CreateEventScopeSchema = z.enum(['personal', 'organization']);
export type CreateEventScope = z.infer<typeof CreateEventScopeSchema>;

const createEventDateTime = localDateTime.refine(isValidLocalDateTime, 'Enter a real local date and time');

export const CreateEventInput = z.object({
  title: z.string().trim().min(1).max(200),
  startsAt: createEventDateTime,
  endsAt: createEventDateTime,
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v });
        return true;
      } catch {
        return false;
      }
    })
    .overwrite(currentTimezone),
  venue: z.string().trim().max(200).optional(),
  /** Whether the venue is indoors; guests see it as a label on the place. */
  indoor: z.boolean().optional(),
  description: z.string().trim().max(4000).optional(),
  /** Events belong to the organizer's organization unless this says otherwise. */
  scope: CreateEventScopeSchema.optional(),
}).refine((v) => Date.parse(`${v.endsAt}:00Z`) > Date.parse(`${v.startsAt}:00Z`), {
  message: 'End time must be after start time',
  path: ['endsAt'],
});
export type CreateEventBody = z.input<typeof CreateEventInput>;

/** Personal events to list on the organization's portal. */
export const AddOrgEventsInput = z.object({ eventIds: z.array(z.string().min(1).max(64)).min(1).max(100) });

export const CreateFromMessageInput = SendMessageInput.extend({ scope: CreateEventScopeSchema.optional() });

function isValidLocalDateTime(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (year < 1 || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59) return false;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, 0, 0);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const PublishInput = z.object({
  brief: BriefSchema.nullable(),
  notify: z.boolean(),
});
export type PublishInput = z.infer<typeof PublishInput>;

export const InvitationInput = z.object({
  tone: z.string().max(200).optional(),
  palette: PaletteSchema.optional(),
});

export const SendInvitationsInput = z.object({
  emails: z.array(z.email()).min(1).max(50),
});

export const RegistrationInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(320),
  partySize: z.number().int().min(1).max(10),
  needs: z.array(NeedSchema).max(5),
  note: z.string().max(500).default(''),
});
export type RegistrationInput = z.infer<typeof RegistrationInput>;

export const StaffInput = z.object({
  name: z.string().trim().min(1).max(120),
  role: z.string().trim().min(1).max(100),
  email: z.email().max(320),
  locationIds: z.array(z.string()).max(20),
});
export type StaffInput = z.infer<typeof StaffInput>;

// ── Responses ───────────────────────────────────────────────────────────────

export interface EventSummary {
  openQuestions: number;
  id: string;
  slug: string;
  orgSlug: string | null;
  title: string;
  status: EventStatus;
  version: number;
  startsAt: string | null;
  endsAt: string | null;
  /** The event is over, going by the clock where it takes place. */
  past: boolean;
  venue: string | null;
  theme: Theme;
  accent: string;
  /** The page's main photo, if it has one. */
  coverUrl: string | null;
  /** People registered, counting everyone in each party. */
  guests: number;
  capacity: number | null;
  /** Organizer who created it. */
  ownerId: string;
  hasUnpublishedChanges: boolean;
  updatedAt: string;
}

export interface OrganizerEventView {
  event: EventRecord;
  pendingChanges: Change[];
  hasUnpublishedChanges: boolean;
  counts: { registrations: number; guests: number; staff: number };
  guestUrl: string;
  site: SiteDesign;
  media: PublicMedia[];
}

export interface DesignResponse {
  reply: string;
  view: OrganizerEventView;
}

export interface AssistResponse {
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  view: OrganizerEventView;
}

export interface PublishPreview {
  firstPublish: boolean;
  changes: Change[];
  brief: Brief | null;
  audience: { guests: number; staff: number; roles: string[]; accessibilityNeeds: Partial<Record<Need, number>> };
  validationErrors: string[];
}

export interface UpdateStats {
  version: number;
  publishedAt: string;
  changes: Change[];
  brief: Brief | null;
  notify: boolean;
  guests: { sent: number; acknowledged: number; failed: number };
  staff: Array<{ id: string; name: string; role: string; status: Delivery['status'] | 'pending'; ackAt: string | null }>;
}

export interface OrganizerOrgView {
  /** The signed-in organizer, to find themselves among the members. */
  userId: string;
  organization: Organization | null;
  role: OrgRole | null;
  members: OrgMember[];
  portalUrl: string | null;
}

/** An event the signed-in person registered for or helped run. Only what its public page shows, plus their own part. */
export interface ParticipationView {
  slug: string;
  organization: Pick<Organization, 'slug' | 'name' | 'palette'> | null;
  title: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  palette: Palette;
  past: boolean;
  /** Their registration, if they came as a guest. */
  guest: Pick<Registration, 'name' | 'partySize' | 'needs'> | null;
  /** Their roles, if they were on the crew. */
  crew: string[];
  lastUpdate: { headline: string; at: string } | null;
}

/** What someone with a join code sees before they join. */
export interface OrgInviteView {
  organization: PublicOrganization;
  members: number;
}

/** One card on an organization's public portal. */
export interface EventCard {
  slug: string;
  title: string;
  tagline: string;
  hostName: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  venues: string[];
  palette: Palette;
  past: boolean;
  registrationOpen: boolean;
  lastUpdate: { headline: string; at: string } | null;
}

export interface PublicOrgView {
  organization: PublicOrganization;
  events: EventCard[];
}

export interface PublicEventView {
  slug: string;
  /** The full link to this page, for QR codes and sharing. */
  url: string;
  organization: PublicOrganization | null;
  version: number;
  publishedAt: string | null;
  updatedAt: string;
  details: EventDetails;
  lastUpdate: LastUpdate | null;
  site: SiteDesign;
  media: PublicMedia[];
  registration: { open: boolean; remaining: number | null; reason: string | null };
  features: { audio: boolean };
}

export interface AckView {
  eventTitle: string;
  slug: string;
  /** Path of the live event page, e.g. /campus-club/frostlight-festival-2026-ab12. */
  eventPath: string;
  name: string;
  recipientType: RecipientType;
  headline: string;
  message: string;
  acknowledged: boolean;
  ackAt: string | null;
}

export interface ClientConfig {
  /** Where guests reach the site. Every link people share starts with it. */
  publicBaseUrl: string;
  authMode: 'dev' | 'cognito';
  cognito: { domain: string; clientId: string; region: string } | null;
  features: {
    audio: boolean;
    email: 'ses' | 'outbox';
    /** "My event history" needs confirmed email addresses. */
    history: boolean;
  };
  ai: { provider: string };
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export type { Palette };
