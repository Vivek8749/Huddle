/** The chat assistant: each organizer message becomes an edit to the event draft. */
import {
  type AssistResponse,
  type ChatMessage,
  type EventDetails,
  EventDetailsSchema,
  type EventRecord,
  nowLocal,
} from '@huddle/contracts';
import { DuplicateError } from '../data/repository.js';
import { makeSlug, newId } from '../domain/ids.js';
import { ApiError, tooMany } from '../http/errors.js';
import type { AuthUser } from '../http/types.js';
import type { Deps } from './deps.js';
import type { EventsService } from './events.service.js';
import type { OrganizationsService } from './organizations.service.js';

interface AssistResult {
  reply: string;
  event: EventDetails | null;
  changeSummary: string[];
  followUps: string[];
}

const DEFAULT_TZ = 'Asia/Kolkata';
const HISTORY_TURNS = 8;

export class AssistantService {
  constructor(
    private readonly d: Deps,
    private readonly events: EventsService,
    private readonly orgs: OrganizationsService,
  ) {}

  /** First message of a new event: the assistant drafts it, then we create the record. */
  async createFromMessage(user: AuthUser, text: string): Promise<AssistResponse> {
    const membership = await this.d.repo.getMembership(user.id);
    const existing = membership ? await this.d.repo.listEventsByOrg(membership.orgId) : await this.d.repo.listEventsByOwner(user.id);
    if (existing.length >= this.d.config.limits.eventsPerOwner) {
      throw tooMany(`An organization can have up to ${this.d.config.limits.eventsPerOwner} events. Delete one to create another.`);
    }
    const result = await this.d.ai.call<AssistResult>('assist', {
      message: text,
      event: null,
      isPublished: false,
      history: [],
      today: nowLocal(DEFAULT_TZ, this.d.now()).slice(0, 10),
    });
    const draft = result.event ? this.validated(result.event) : null;
    if (!draft) {
      const questions = result.followUps.length ? ` ${result.followUps.join(' ')}` : '';
      throw new ApiError(422, 'need_details', `${result.reply}${questions}`);
    }

    const now = this.d.now().toISOString();
    const record: EventRecord = {
      id: newId(),
      orgId: membership?.orgId ?? null,
      orgSlug: membership ? (await this.d.repo.getOrganization(membership.orgId))?.slug ?? null : null,
      ownerId: user.id,
      slug: makeSlug(draft.title),
      status: 'draft',
      version: 0,
      draft,
      published: null,
      lastUpdate: null,
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
      usage: { day: now.slice(0, 10), aiCalls: 1 },
    };
    for (let attempt = 0; ; attempt++) {
      try {
        await this.d.repo.createEvent(record, 'assistant');
        break;
      } catch (err) {
        if (!(err instanceof DuplicateError) || attempt >= 3) throw err;
        record.slug = makeSlug(draft.title); // astronomically rare: pick another suffix
      }
    }
    const [userMessage, assistantMessage] = this.messages(record.id, text, result);
    await this.d.repo.addMessages([userMessage, assistantMessage]);
    return { userMessage, assistantMessage, view: await this.events.view(record) };
  }

  /** Later messages edit the existing draft. AI failures become a chat reply, not a crash. */
  async sendMessage(record: EventRecord, text: string, actor: string): Promise<AssistResponse> {
    const previous = record.updatedAt;
    this.events.consumeAiCall(record);
    const history = (await this.d.repo.listMessages(record.id))
      .filter((m) => !m.error)
      .slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role, text: m.text }));

    let result: AssistResult;
    try {
      result = await this.d.ai.call<AssistResult>('assist', {
        message: text,
        event: record.draft,
        isPublished: record.status === 'published',
        history,
        today: nowLocal(record.draft?.timezone ?? DEFAULT_TZ, this.d.now()).slice(0, 10),
      });
    } catch (err) {
      if (!(err instanceof ApiError) || err.status === 429) throw err;
      await this.events.save(record, previous); // keep the usage count
      const [userMessage, assistantMessage] = this.messages(record.id, text, {
        reply: `I couldn't make that change: ${err.message}`,
        event: null,
        changeSummary: [],
        followUps: [],
      });
      assistantMessage.error = true;
      await this.d.repo.addMessages([userMessage, assistantMessage]);
      return { userMessage, assistantMessage, view: await this.events.view(record) };
    }

    const draft = result.event ? this.validated(result.event) : null;
    if (draft) {
      if (record.draft) draft.invitation = record.draft.invitation;
      result.changeSummary = await this.events.editDraft(record, draft, 'assistant', actor);
    } else {
      await this.events.save(record, previous);
    }
    const [userMessage, assistantMessage] = this.messages(record.id, text, draft ? result : { ...result, changeSummary: [] });
    await this.d.repo.addMessages([userMessage, assistantMessage]);
    return { userMessage, assistantMessage, view: await this.events.view(record) };
  }

  async history(record: EventRecord): Promise<ChatMessage[]> {
    return this.d.repo.listMessages(record.id);
  }

  private validated(details: EventDetails): EventDetails {
    const parsed = EventDetailsSchema.safeParse(details);
    if (!parsed.success) {
      console.error('AI returned an invalid event', parsed.error.issues);
      throw new ApiError(502, 'ai_invalid', 'The assistant produced an invalid event. Try rephrasing.');
    }
    return parsed.data;
  }

  private messages(eventId: string, text: string, result: AssistResult): [ChatMessage, ChatMessage] {
    const at = this.d.now();
    const userMessage: ChatMessage = { id: newId(), eventId, role: 'user', text, createdAt: at.toISOString() };
    const assistantMessage: ChatMessage = {
      id: newId(),
      eventId,
      role: 'assistant',
      text: result.reply,
      createdAt: new Date(at.getTime() + 1).toISOString(),
      changeSummary: result.changeSummary,
      followUps: result.followUps,
    };
    return [userMessage, assistantMessage];
  }
}
