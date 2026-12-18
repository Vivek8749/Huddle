/**
 * Delivers change notices and invitations (runs in the notifier Lambda, triggered by
 * EventBridge) and tracks who acknowledged them.
 */
import { createHash } from 'node:crypto';
import type { AckView, Delivery, EventRecord, RecipientType, UpdateStats } from '@huddle/contracts';
import { guestUpdateEmail, invitationEmail, staffUpdateEmail } from '../domain/emails.js';
import { newToken } from '../domain/ids.js';
import { eventPath } from '../domain/links.js';
import { notFound } from '../http/errors.js';
import type { DomainEvent } from '../integrations/bus.js';
import type { Mail } from '../integrations/mailer.js';
import { type Deps, mapLimit } from './deps.js';

const SEND_CONCURRENCY = 5;

export class NotificationsService {
  constructor(private readonly d: Deps) {}

  async handle(event: DomainEvent): Promise<void> {
    if (event.type === 'event.updated') await this.sendUpdate(event.eventId, event.version);
    else if (event.type === 'invitations.requested') await this.sendInvitations(event.eventId, event.emails);
  }

  // ── sending ───────────────────────────────────────────────────────────────

  private async sendUpdate(eventId: string, version: number): Promise<void> {
    const [record, versionRecord] = await Promise.all([this.d.repo.getEvent(eventId), this.d.repo.getVersion(eventId, version)]);
    const brief = versionRecord?.brief;
    if (!record?.published || !versionRecord?.notify || !brief) return;

    const [registrations, staff, already] = await Promise.all([
      this.d.repo.listRegistrations(eventId),
      this.d.repo.listStaff(eventId),
      this.d.repo.listDeliveries(eventId, 'update', version),
    ]);
    // EventBridge delivers at least once: never email the same person twice for a version.
    const done = new Set(already.map((d) => `${d.recipientType}:${d.recipientId}`));
    const details = versionRecord.details;
    const eventUrl = this.eventUrl(record);
    const instructions = new Map(brief.staffInstructions.map((s) => [s.role.trim().toLowerCase(), s.instruction]));

    const jobs: Array<{ type: RecipientType; id: string; name: string; email: string; role?: string; build: (ackUrl: string) => Mail }> = [
      ...registrations.map((r) => ({
        type: 'guest' as const,
        id: r.id,
        name: r.name,
        email: r.email,
        build: (ackUrl: string) =>
          guestUpdateEmail(details, brief, { name: r.name, eventUrl, ackUrl, includeAccessibility: r.needs.length > 0 }),
      })),
      ...staff.map((s) => ({
        type: 'staff' as const,
        id: s.id,
        name: s.name,
        email: s.email,
        role: s.role,
        build: (ackUrl: string) =>
          staffUpdateEmail(details, brief, {
            name: s.name,
            role: s.role,
            instruction: instructions.get(s.role.trim().toLowerCase()) ?? brief.guestMessage,
            eventUrl,
            ackUrl,
          }),
      })),
    ].filter((job) => !done.has(`${job.type}:${job.id}`));

    const deliveries = await mapLimit(jobs, SEND_CONCURRENCY, async (job) => {
      const token = newToken();
      const mail = job.build(this.ackUrl(token));
      const result = await this.d.mailer.send({ ...mail, to: job.email });
      return this.delivery(record, 'update', version, job.type, job.id, job.name, job.email, token, result, job.role);
    });
    await this.d.repo.putDeliveries(deliveries);
    console.log(`[notify] ${record.slug} v${version}: ${deliveries.length} notices`);
  }

  private async sendInvitations(eventId: string, emails: string[]): Promise<void> {
    const record = await this.d.repo.getEvent(eventId);
    if (!record?.published) return;
    const details = record.published;
    const already = new Set((await this.d.repo.listDeliveries(eventId, 'invitation')).map((d) => d.email));
    const todo = emails.filter((e) => !already.has(e));
    const deliveries = await mapLimit(todo, SEND_CONCURRENCY, async (email) => {
      const mail = invitationEmail(details, this.eventUrl(record));
      const result = await this.d.mailer.send({ ...mail, to: email });
      const id = createHash('sha256').update(email).digest('hex').slice(0, 16);
      return this.delivery(record, 'invitation', 0, 'invitee', id, email, email, newToken(), result);
    });
    await this.d.repo.putDeliveries(deliveries);
    console.log(`[notify] ${record.slug}: ${deliveries.length} invitations`);
  }

  private delivery(
    record: EventRecord,
    kind: Delivery['kind'],
    version: number,
    recipientType: RecipientType,
    recipientId: string,
    name: string,
    email: string,
    token: string,
    result: { status: Delivery['status']; error?: string },
    role?: string,
  ): Delivery {
    return {
      eventId: record.id,
      kind,
      version,
      recipientType,
      recipientId,
      name,
      email,
      token,
      status: result.status,
      error: result.error,
      role,
      sentAt: this.d.now().toISOString(),
      ackAt: null,
    };
  }

  private eventUrl(record: EventRecord): string {
    return `${this.d.config.publicBaseUrl}${eventPath(record)}`;
  }

  private ackUrl(token: string): string {
    return `${this.d.config.publicBaseUrl}/ack/${token}`;
  }

  // ── acknowledgements ──────────────────────────────────────────────────────

  async ackView(token: string): Promise<AckView> {
    const delivery = await this.d.repo.getDeliveryByToken(token);
    if (!delivery || delivery.kind !== 'update') throw notFound('Link');
    const [record, version] = await Promise.all([
      this.d.repo.getEvent(delivery.eventId),
      this.d.repo.getVersion(delivery.eventId, delivery.version),
    ]);
    if (!record || !version?.brief) throw notFound('Link');
    const brief = version.brief;
    const instruction = brief.staffInstructions.find((s) => s.role.toLowerCase() === delivery.role?.toLowerCase())?.instruction;
    return {
      eventTitle: version.details.title,
      slug: record.slug,
      eventPath: eventPath(record),
      name: delivery.name,
      recipientType: delivery.recipientType,
      headline: brief.headline,
      message: delivery.recipientType === 'staff' && instruction ? instruction : brief.guestMessage,
      acknowledged: delivery.ackAt !== null,
      ackAt: delivery.ackAt,
    };
  }

  async acknowledge(token: string): Promise<AckView> {
    const delivery = await this.d.repo.getDeliveryByToken(token);
    if (!delivery || delivery.kind !== 'update') throw notFound('Link');
    if (!delivery.ackAt) {
      delivery.ackAt = this.d.now().toISOString();
      await this.d.repo.saveDelivery(delivery);
    }
    return this.ackView(token);
  }

  // ── organizer dashboard ───────────────────────────────────────────────────

  async updates(record: EventRecord): Promise<UpdateStats[]> {
    const [versions, deliveries, staff] = await Promise.all([
      this.d.repo.listVersions(record.id),
      this.d.repo.listDeliveries(record.id, 'update'),
      this.d.repo.listStaff(record.id),
    ]);
    return versions
      .filter((v) => v.version > 1)
      .reverse()
      .map((v) => {
        const forVersion = deliveries.filter((d) => d.version === v.version);
        const guests = forVersion.filter((d) => d.recipientType === 'guest');
        const staffDeliveries = new Map(forVersion.filter((d) => d.recipientType === 'staff').map((d) => [d.recipientId, d]));
        return {
          version: v.version,
          publishedAt: v.publishedAt,
          changes: v.changes,
          brief: v.brief,
          notify: v.notify,
          guests: {
            sent: guests.filter((d) => d.status !== 'failed').length,
            acknowledged: guests.filter((d) => d.ackAt).length,
            failed: guests.filter((d) => d.status === 'failed').length,
          },
          staff: staff.map((s) => {
            const d = staffDeliveries.get(s.id);
            return { id: s.id, name: s.name, role: s.role, status: d ? d.status : 'pending', ackAt: d?.ackAt ?? null };
          }),
        };
      });
  }
}
