import type {
  AckView,
  AskResponse,
  Receipt,
  GuestQuestion,
  DraftChange,
  AskTurn,
  AssistResponse,
  CreateOrganizationBody,
  CreateEventBody,
  DesignResponse,
  MediaRegisterInput,
  MediaUploadInput,
  MediaUploadTicket,
  SiteDesignBody,
  ChatMessage,
  EventDetails,
  EventSummary,
  Invitation,
  OrganizationBody,
  OrgInviteView,
  OrgRole,
  ParticipationView,
  OrganizerEventView,
  OrganizerOrgView,
  Palette,
  PublicEventView,
  PublicOrgView,
  PublishInput,
  PublishPreview,
  Registration,
  RegistrationInput,
  StaffInput,
  StaffMember,
  UpdateStats,
} from '@huddle/contracts';
import { getIdToken } from './auth';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** How often to repeat a read when the service is momentarily busy, with the wait before each. */
const BUSY_RETRY_MS = [250, 700, 1500];

async function request<T>(method: string, path: string, body?: unknown, attempt = 0): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (!path.startsWith('/public') && !path.startsWith('/ack')) {
    const token = await getIdToken();
    if (token) headers.authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'network', 'Network error. Check your connection and try again.');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as { error?: { code: string; message: string } } | null)?.error;
    if (res.status === 503 && !err && method === 'GET' && attempt < BUSY_RETRY_MS.length) {
      await new Promise((resolve) => setTimeout(resolve, BUSY_RETRY_MS[attempt]));
      return request(method, path, body, attempt + 1);
    }
    if (res.status === 503 && !err) throw new ApiError(503, 'unavailable', 'The service is busy. Try again in a moment.');
    if (res.status === 401 && window.location.pathname.startsWith('/app') && window.location.pathname !== '/auth/login') {
      window.location.assign(`/auth/login?returnTo=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`);
    }
    throw new ApiError(res.status, err?.code ?? 'error', err?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

const enc = encodeURIComponent;

export type CrewAccess = { staffId: string; token: string };
export type QuestionPage = { kind: 'events' | 'orgs'; slug: string };
const publicQuestions = (page: QuestionPage) => `/public/${page.kind}/${enc(page.slug)}/questions`;
const inboxPath = (eventId?: string) => eventId ? `/events/${enc(eventId)}/questions` : '/org/questions';

export const api = {
  history: (id: string) => request<DraftChange[]>('GET', `/events/${enc(id)}/history`),
  forward: (page: QuestionPage, question: string) =>
    request<Receipt>('POST', publicQuestions(page), { question, consent: true }),
  status: (page: QuestionPage, receipt: Receipt) =>
    request<GuestQuestion>('POST', publicQuestions(page) + '/status', receipt),
  questions: (id?: string, crew?: CrewAccess) => crew && id
    ? request<GuestQuestion[]>('POST', `/public/crew/${enc(id)}/questions`, crew)
    : request<GuestQuestion[]>('GET', inboxPath(id)),
  answer: (qid: string, answer: string, id?: string, crew?: CrewAccess) =>
    request('POST', (crew && id ? `/public/crew/${enc(id)}/questions` : inboxPath(id)) + '/' + enc(qid), { ...crew, answer }),
  crewAccess: (id: string, staffId: string) =>
    request<{ token: string }>('POST', `/events/${enc(id)}/staff/${enc(staffId)}/inbox`, {}),

  // organization
  getOrg: () => request<OrganizerOrgView>('GET', '/org'),
  createOrg: (body: CreateOrganizationBody) => request<OrganizerOrgView>('POST', '/org', body),
  updateOrg: (body: OrganizationBody) => request<OrganizerOrgView>('PUT', '/org', body),
  /** Lists personal events on the organization's portal and shares them with teammates. */
  addOrgEvents: (eventIds: string[]) => request<{ events: EventSummary[] }>('POST', '/org/events', { eventIds }),
  orgInvite: (code: string) => request<OrgInviteView>('GET', `/org/invites/${enc(code)}`),
  newJoinCode: () => request<OrganizerOrgView>('POST', '/org/code'),
  setMemberRole: (userId: string, role: OrgRole) => request<OrganizerOrgView>('PUT', `/org/members/${enc(userId)}`, { role }),
  /** Removes a teammate, or yourself to leave. */
  removeMember: (userId: string) => request<OrganizerOrgView>('DELETE', `/org/members/${enc(userId)}`),
  joinOrg: (code: string) => request<OrganizerOrgView>('POST', '/org/join', { code }),

  /** Events the signed-in person registered for or helped run. */
  myEvents: () => request<{ events: ParticipationView[] }>('GET', '/me/events').then((r) => r.events),

  // organizer
  listEvents: () => request<{ events: EventSummary[] }>('GET', '/events').then((r) => r.events),
  createEvent: (text: string) => request<AssistResponse>('POST', '/events', { text }),
  createManualEvent: (body: CreateEventBody) => request<{ view: OrganizerEventView }>('POST', '/events', body),
  getEvent: (id: string) => request<OrganizerEventView>('GET', `/events/${enc(id)}`),
  deleteEvent: (id: string) => request<{ deleted: boolean }>('DELETE', `/events/${enc(id)}`),
  messages: (id: string) => request<{ messages: ChatMessage[] }>('GET', `/events/${enc(id)}/messages`).then((r) => r.messages),
  sendMessage: (id: string, text: string) => request<AssistResponse>('POST', `/events/${enc(id)}/messages`, { text }),
  saveDraft: (id: string, details: EventDetails) => request<OrganizerEventView>('PUT', `/events/${enc(id)}/draft`, details),
  discardDraft: (id: string) => request<OrganizerEventView>('POST', `/events/${enc(id)}/draft/discard`),
  previewPublish: (id: string) => request<PublishPreview>('POST', `/events/${enc(id)}/publish/preview`),
  publish: (id: string, input: PublishInput) => request<OrganizerEventView>('POST', `/events/${enc(id)}/publish`, input),
  updates: (id: string) => request<{ updates: UpdateStats[] }>('GET', `/events/${enc(id)}/updates`).then((r) => r.updates),
  generateInvitation: (id: string, tone?: string, palette?: Palette) =>
    request<OrganizerEventView>('POST', `/events/${enc(id)}/invitation/generate`, { tone, palette }),
  saveInvitation: (id: string, invitation: Invitation) => request<OrganizerEventView>('PUT', `/events/${enc(id)}/invitation`, invitation),
  sendInvitations: (id: string, emails: string[]) =>
    request<{ queued: number }>('POST', `/events/${enc(id)}/invitations/send`, { emails }),
  registrations: (id: string) =>
    request<{ registrations: Registration[] }>('GET', `/events/${enc(id)}/registrations`).then((r) => r.registrations),
  staff: (id: string) => request<{ staff: StaffMember[] }>('GET', `/events/${enc(id)}/staff`).then((r) => r.staff),
  addStaff: (id: string, input: StaffInput) => request<{ member: StaffMember }>('POST', `/events/${enc(id)}/staff`, input),
  saveSite: (id: string, site: SiteDesignBody) => request<OrganizerEventView>('PUT', `/events/${enc(id)}/site`, site),
  designSite: (id: string, style: string) => request<DesignResponse>('POST', `/events/${enc(id)}/site/design`, { style }),
  mediaUpload: (id: string, input: MediaUploadInput) => request<MediaUploadTicket>('POST', `/events/${enc(id)}/media/uploads`, input),
  registerMedia: (id: string, input: MediaRegisterInput) => request<OrganizerEventView>('POST', `/events/${enc(id)}/media`, input),
  updateMedia: (id: string, mediaId: string, altText: string) =>
    request<OrganizerEventView>('PUT', `/events/${enc(id)}/media/${enc(mediaId)}`, { altText }),
  deleteMedia: (id: string, mediaId: string) => request<OrganizerEventView>('DELETE', `/events/${enc(id)}/media/${enc(mediaId)}`),
  removeStaff: (id: string, staffId: string) => request<{ deleted: boolean }>('DELETE', `/events/${enc(id)}/staff/${enc(staffId)}`),

  // public
  publicOrg: (slug: string) => request<PublicOrgView>('GET', `/public/orgs/${enc(slug)}`),
  askOrg: (slug: string, question: string, history: AskTurn[]) =>
    request<AskResponse>('POST', `/public/orgs/${enc(slug)}/ask`, { question, history }),
  askEvent: (slug: string, question: string, history: AskTurn[]) =>
    request<AskResponse>('POST', `/public/events/${enc(slug)}/ask`, { question, history }),
  publicEvent: (slug: string) => request<PublicEventView>('GET', `/public/events/${enc(slug)}`),
  register: (slug: string, input: RegistrationInput) =>
    request<{ registration: Pick<Registration, 'id' | 'name' | 'partySize'> }>('POST', `/public/events/${enc(slug)}/registrations`, input),
  ack: (token: string) => request<AckView>('GET', `/ack/${enc(token)}`),
  acknowledge: (token: string) => request<AckView>('POST', `/ack/${enc(token)}`),
};

export const calendarUrl = (slug: string) => `/api/public/events/${enc(slug)}/calendar.ics`;
export const announcementUrl = (slug: string, version: number) => `/api/public/events/${enc(slug)}/announcement.mp3?v=${version}`;
