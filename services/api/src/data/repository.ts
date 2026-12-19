/**
 * Single-table data access for Huddle.
 *
 *   PK               SK                                   GSI1PK            GSI1SK
 *   ORG#<id>         META                                 organization (portal branding, join code)
 *   ORG#<id>         MEMBER#<userId>                      organizers in the organization
 *   ORGSLUG#<slug>   ORGSLUG                              (portal slug → org id; unique)
 *   ORGCODE#<code>   ORGCODE                              (join code → org id)
 *   USER#<userId>    MEMBERSHIP                           (user → their organization)
 *   USAGE#<scope>    <yyyy-mm-dd>                         daily counters (TTL-expired)
 *   EVENT#<id>       META                                 ORG#<orgId>       <createdAt>
 *   SLUG#<slug>      SLUG                                 (slug → event id; enforces unique links)
 *   EVENT#<id>       MSG#<createdAt>#<id>                 chat with the assistant
 *   EVENT#<id>       VER#<000003>                         published versions
 *   EVENT#<id>       REG#<email>                          PERSON#<email>    <createdAt>   registrations (one per email)
 *   EVENT#<id>       STAFF#<id>                           PERSON#<email>    <createdAt>   crew and volunteers
 *   EVENT#<id>       MEDIA#<id>                           photos and videos for the page
 *   EVENT#<id>       DLV#<kind>#<000003>#<type>#<id>      TOKEN#<token>     TOKEN   deliveries + acks
 */
import {
  type ChatMessage,
  type DraftChange,
  type GuestQuestion,
  currentTimezone,
  type Delivery,
  type DeliveryKind,
  type EventDetails,
  type EventRecord,
  type MediaItem,
  type OrgMember,
  type Organization,
  type Registration,
  type StaffMember,
  type VersionRecord,
} from '@huddle/contracts';
import { ConditionFailedError, type Item, type Table } from './table.js';

export class StaleWriteError extends Error {}
export class DuplicateError extends Error {}

const pad = (n: number) => String(n).padStart(6, '0');
const eventPK = (id: string) => `EVENT#${id}`;
/** Finds everything one person signed up for, across events. */
const personIndex = (r: { email: string; createdAt: string }) => ({ GSI1PK: `PERSON#${r.email.toLowerCase()}`, GSI1SK: r.createdAt });

/** Local databases from before the person index lack it on guests and crew. */
export function withPersonIndex(item: Item): Item {
  if (item.GSI1PK || !/^(REG|STAFF)#/.test(item.SK)) return item;
  return { ...item, ...personIndex(item as unknown as Registration) };
}

function strip<T>(item: Item | undefined): T | undefined {
  if (!item) return undefined;
  const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g2, ...rest } = item;
  return rest as T;
}

/** Events saved before timezone names were normalised still hold old ones, such as Asia/Calcutta. */
function readEvent(item: Item | undefined): EventRecord | undefined {
  const record = strip<EventRecord>(item);
  const fix = (details: EventDetails | null) => details && { ...details, timezone: currentTimezone(details.timezone) };
  return record && { ...record, draft: fix(record.draft), published: fix(record.published) };
}

export class Repository {
  constructor(private readonly table: Table) {}

  // ── organizations ─────────────────────────────────────────────────────────

  /** Create an organization with its first member (the owner). Throws DuplicateError if the slug is taken. */
  async createOrganization(org: Organization, owner: OrgMember): Promise<void> {
    try {
      await this.table.put({ PK: `ORGSLUG#${org.slug}`, SK: 'ORGSLUG', orgId: org.id }, { ifNotExists: true });
    } catch (err) {
      if (err instanceof ConditionFailedError) throw new DuplicateError(`portal address ${org.slug} is taken`);
      throw err;
    }
    await this.table.put({ PK: `ORGCODE#${org.joinCode}`, SK: 'ORGCODE', orgId: org.id }, { ifNotExists: true });
    await this.table.put({ PK: `ORG#${org.id}`, SK: 'META', ...org }, { ifNotExists: true });
    await this.addMember(owner);
  }

  async getOrganization(id: string): Promise<Organization | undefined> {
    return strip<Organization>(await this.table.get(`ORG#${id}`, 'META'));
  }

  async getOrganizationBySlug(slug: string): Promise<Organization | undefined> {
    const pointer = await this.table.get(`ORGSLUG#${slug}`, 'ORGSLUG');
    return pointer ? this.getOrganization(String(pointer.orgId)) : undefined;
  }

  async getOrganizationByJoinCode(code: string): Promise<Organization | undefined> {
    const pointer = await this.table.get(`ORGCODE#${code}`, 'ORGCODE');
    return pointer ? this.getOrganization(String(pointer.orgId)) : undefined;
  }

  async saveOrganization(org: Organization): Promise<void> {
    await this.table.put({ PK: `ORG#${org.id}`, SK: 'META', ...org });
  }

  /** Each organizer belongs to one organization. Throws DuplicateError if they already do. */
  async addMember(member: OrgMember): Promise<void> {
    try {
      await this.table.put(
        { PK: `USER#${member.userId}`, SK: 'MEMBERSHIP', orgId: member.orgId, role: member.role },
        { ifNotExists: true },
      );
    } catch (err) {
      if (err instanceof ConditionFailedError) throw new DuplicateError('already in an organization');
      throw err;
    }
    await this.table.put({ PK: `ORG#${member.orgId}`, SK: `MEMBER#${member.userId}`, ...member });
  }

  async getMembership(userId: string): Promise<{ orgId: string; role: OrgMember['role'] } | undefined> {
    const item = await this.table.get(`USER#${userId}`, 'MEMBERSHIP');
    return item ? { orgId: String(item.orgId), role: item.role as OrgMember['role'] } : undefined;
  }

  async setMemberRole(member: OrgMember): Promise<void> {
    await this.table.put({ PK: `USER#${member.userId}`, SK: 'MEMBERSHIP', orgId: member.orgId, role: member.role });
    await this.table.put({ PK: `ORG#${member.orgId}`, SK: `MEMBER#${member.userId}`, ...member });
  }

  /** The membership goes first: it is what grants access. */
  async removeMember(orgId: string, userId: string): Promise<void> {
    await this.table.delete(`USER#${userId}`, 'MEMBERSHIP');
    await this.table.delete(`ORG#${orgId}`, `MEMBER#${userId}`);
  }

  /** Give the organization a new join code. The old one stops working. */
  async replaceJoinCode(org: Organization, joinCode: string): Promise<void> {
    await this.table.put({ PK: `ORGCODE#${joinCode}`, SK: 'ORGCODE', orgId: org.id }, { ifNotExists: true });
    await this.saveOrganization({ ...org, joinCode });
    await this.table.delete(`ORGCODE#${org.joinCode}`, 'ORGCODE');
  }

  async listMembers(orgId: string): Promise<OrgMember[]> {
    return (await this.table.query(`ORG#${orgId}`, 'MEMBER#'))
      .map((i) => strip<OrgMember>(i)!)
      .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
  }

  // ── usage counters ────────────────────────────────────────────────────────

  /** Count one use of `scope` today (UTC) and return today's total. Counters expire after two days. */
  async countUse(scope: string, now: Date): Promise<number> {
    const day = now.toISOString().slice(0, 10);
    return this.table.increment(`USAGE#${scope}`, day, Math.floor(now.getTime() / 1000) + 2 * 86_400);
  }

  // ── events ────────────────────────────────────────────────────────────────

  async createEvent(record: EventRecord, source: DraftChange['source'] = 'manual'): Promise<void> {
    try {
      await this.table.put({ PK: `SLUG#${record.slug}`, SK: 'SLUG', eventId: record.id }, { ifNotExists: true });
    } catch (err) {
      if (err instanceof ConditionFailedError) throw new DuplicateError(`slug ${record.slug} is taken`);
      throw err;
    }
    await this.table.put(this.eventItem(record), { ifNotExists: true, history: this.historyItem(record.id, {
      at: record.createdAt, source, actor: record.ownerId, title: record.draft?.title ?? '', created: true, changes: [],
    }) });
  }

  async getEvent(id: string): Promise<EventRecord | undefined> {
    return readEvent(await this.table.get(eventPK(id), 'META'));
  }

  async getEventBySlug(slug: string): Promise<EventRecord | undefined> {
    const pointer = await this.table.get(`SLUG#${slug}`, 'SLUG');
    return pointer ? this.getEvent(String(pointer.eventId)) : undefined;
  }

  async listEventsByOwner(ownerId: string): Promise<EventRecord[]> {
    return (await this.table.queryIndex(`OWNER#${ownerId}`)).map((i) => readEvent(i)!).reverse();
  }

  /** Newest first. */
  async listEventsByOrg(orgId: string): Promise<EventRecord[]> {
    const items = await this.table.queryIndex(`ORG#${orgId}`);
    return items.map((i) => readEvent(i)!).reverse();
  }

  /** Save with optimistic locking on `updatedAt`, so two tabs can't overwrite each other. */
  async saveEvent(record: EventRecord, expectedUpdatedAt: string, change?: DraftChange): Promise<void> {
    try {
      await this.table.put(this.eventItem(record), {
        ifMatch: { attr: 'updatedAt', value: expectedUpdatedAt },
        history: change && this.historyItem(record.id, change),
      });
    } catch (err) {
      if (err instanceof ConditionFailedError) throw new StaleWriteError('event changed since it was read');
      throw err;
    }
  }

  private historyItem(id: string, change: DraftChange): Item {
    return { PK: eventPK(id), SK: `HISTORY#${change.at}`, ...change };
  }

  async draftHistory(id: string): Promise<DraftChange[]> {
    return (await this.table.query(eventPK(id), 'HISTORY#')).reverse().map(i => strip<DraftChange>(i)!);
  }

  async addQuestion(scope: string, question: GuestQuestion, token: string) {
    await this.table.put({ PK: scope, SK: `QUESTION#${question.id}`, ...question, token, state: 'open' }, { ifNotExists: true });
  }

  async question(scope: string, id: string) {
    return strip<GuestQuestion & { token: string; state: string }>(await this.table.get(scope, `QUESTION#${id}`));
  }

  async questions(scope: string): Promise<GuestQuestion[]> {
    return (await this.table.query(scope, 'QUESTION#')).map(item => {
      const { token, state, ...question } = strip<GuestQuestion & { token: string; state: string }>(item)!;
      return question;
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async answerQuestion(scope: string, question: GuestQuestion & { token: string }) {
    try {
      await this.table.put({ PK: scope, SK: `QUESTION#${question.id}`, ...question, state: 'answered' },
        { ifMatch: { attr: 'state', value: 'open' } });
    } catch (err) {
      if (err instanceof ConditionFailedError) throw new StaleWriteError();
      throw err;
    }
  }

  async setCrewAccess(id: string, staffId: string, token: string) {
    await this.table.put({ PK: eventPK(id), SK: `INBOX#${staffId}`, token });
  }

  async crewAccess(id: string, staffId: string) {
    return (await this.table.get(eventPK(id), `INBOX#${staffId}`))?.token;
  }

  async deleteEvent(record: EventRecord): Promise<void> {
    const items = await this.table.query(eventPK(record.id));
    for (const item of items) await this.table.delete(item.PK, item.SK);
  }

  private eventItem(record: EventRecord): Item {
    return { PK: eventPK(record.id), SK: 'META', GSI1PK: record.orgId ? `ORG#${record.orgId}` : `OWNER#${record.ownerId}`, GSI1SK: record.createdAt, ...record };
  }

  // ── chat ──────────────────────────────────────────────────────────────────

  async addMessages(messages: ChatMessage[]): Promise<void> {
    await this.table.putMany(messages.map((m) => ({ PK: eventPK(m.eventId), SK: `MSG#${m.createdAt}#${m.id}`, ...m })));
  }

  async listMessages(eventId: string, limit = 100): Promise<ChatMessage[]> {
    const items = await this.table.query(eventPK(eventId), 'MSG#');
    return items.slice(-limit).map((i) => strip<ChatMessage>(i)!);
  }

  // ── versions ──────────────────────────────────────────────────────────────

  async putVersion(version: VersionRecord): Promise<void> {
    await this.table.put({ PK: eventPK(version.eventId), SK: `VER#${pad(version.version)}`, ...version }, { ifNotExists: true });
  }

  async getVersion(eventId: string, version: number): Promise<VersionRecord | undefined> {
    return strip<VersionRecord>(await this.table.get(eventPK(eventId), `VER#${pad(version)}`));
  }

  async listVersions(eventId: string): Promise<VersionRecord[]> {
    return (await this.table.query(eventPK(eventId), 'VER#')).map((i) => strip<VersionRecord>(i)!);
  }

  // ── registrations ─────────────────────────────────────────────────────────

  async addRegistration(registration: Registration): Promise<void> {
    try {
      await this.table.put(
        { PK: eventPK(registration.eventId), SK: `REG#${registration.email.toLowerCase()}`, ...personIndex(registration), ...registration },
        { ifNotExists: true },
      );
    } catch (err) {
      if (err instanceof ConditionFailedError) throw new DuplicateError('already registered');
      throw err;
    }
  }

  async listRegistrations(eventId: string): Promise<Registration[]> {
    return (await this.table.query(eventPK(eventId), 'REG#')).map((i) => strip<Registration>(i)!);
  }

  // ── staff ─────────────────────────────────────────────────────────────────

  async putStaff(member: StaffMember): Promise<void> {
    await this.table.put({ PK: eventPK(member.eventId), SK: `STAFF#${member.id}`, ...personIndex(member), ...member });
  }

  async listStaff(eventId: string): Promise<StaffMember[]> {
    return (await this.table.query(eventPK(eventId), 'STAFF#'))
      .map((i) => strip<StaffMember>(i)!)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
  }

  async deleteStaff(eventId: string, staffId: string): Promise<void> {
    await this.table.delete(eventPK(eventId), `STAFF#${staffId}`);
  }

  /** Where an email address registered or is on the crew, oldest first. */
  async listParticipation(email: string): Promise<{ registrations: Registration[]; staff: StaffMember[] }> {
    const items = await this.table.queryIndex(`PERSON#${email.toLowerCase()}`);
    const pick = <T>(prefix: string) => items.filter((i) => i.SK.startsWith(prefix)).map((i) => strip<T>(i)!);
    return { registrations: pick<Registration>('REG#'), staff: pick<StaffMember>('STAFF#') };
  }

  // ── media ─────────────────────────────────────────────────────────────────

  async putMedia(item: MediaItem): Promise<void> {
    await this.table.put({ PK: eventPK(item.eventId), SK: `MEDIA#${item.id}`, ...item });
  }

  async getMedia(eventId: string, mediaId: string): Promise<MediaItem | undefined> {
    return strip<MediaItem>(await this.table.get(eventPK(eventId), `MEDIA#${mediaId}`));
  }

  async listMedia(eventId: string): Promise<MediaItem[]> {
    return (await this.table.query(eventPK(eventId), 'MEDIA#'))
      .map((i) => strip<MediaItem>(i)!)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async deleteMedia(eventId: string, mediaId: string): Promise<void> {
    await this.table.delete(eventPK(eventId), `MEDIA#${mediaId}`);
  }

  // ── deliveries and acknowledgements ───────────────────────────────────────

  async putDeliveries(deliveries: Delivery[]): Promise<void> {
    await this.table.putMany(deliveries.map((d) => this.deliveryItem(d)));
  }

  async listDeliveries(eventId: string, kind?: DeliveryKind, version?: number): Promise<Delivery[]> {
    const prefix = kind ? `DLV#${kind}#${version !== undefined ? `${pad(version)}#` : ''}` : 'DLV#';
    return (await this.table.query(eventPK(eventId), prefix)).map((i) => strip<Delivery>(i)!);
  }

  async getDeliveryByToken(token: string): Promise<Delivery | undefined> {
    const [item] = await this.table.queryIndex(`TOKEN#${token}`);
    return strip<Delivery>(item);
  }

  async saveDelivery(delivery: Delivery): Promise<void> {
    await this.table.put(this.deliveryItem(delivery));
  }

  private deliveryItem(d: Delivery): Item {
    return {
      PK: eventPK(d.eventId),
      SK: `DLV#${d.kind}#${pad(d.version)}#${d.recipientType}#${d.recipientId}`,
      GSI1PK: `TOKEN#${d.token}`,
      GSI1SK: 'TOKEN',
      ...d,
    };
  }
}
