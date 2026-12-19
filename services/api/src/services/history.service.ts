/** The events a signed-in person registered for or helped run, found by their email address. */
import { nowLocal, type ParticipationView, type Registration, type StaffMember } from '@huddle/contracts';
import type { AuthUser } from '../http/types.js';
import type { Deps } from './deps.js';

/** Most recent sign-ups shown. Keeps one page load to a bounded number of reads. */
const MAX_EVENTS = 100;

export class HistoryService {
  constructor(private readonly d: Deps) {}

  /** Coming up first, soonest at the top, then past ones, latest first. */
  async list(user: AuthUser): Promise<ParticipationView[]> {
    // Anyone can type an address, so it must be confirmed before it opens that person's history.
    if (!user.email || user.emailVerified === false) return [];
    const { registrations, staff } = await this.d.repo.listParticipation(user.email);
    const newestFirst = [...registrations, ...staff].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const eventIds = [...new Set(newestFirst.map((r) => r.eventId))].slice(0, MAX_EVENTS);
    const views = await Promise.all(
      eventIds.map((id) => this.view(id, registrations.find((r) => r.eventId === id), staff.filter((s) => s.eventId === id))),
    );
    const found = views.filter((v): v is ParticipationView => v !== null);
    return [
      ...found.filter((v) => !v.past).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      ...found.filter((v) => v.past).sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    ];
  }

  private async view(eventId: string, guest: Registration | undefined, crew: StaffMember[]): Promise<ParticipationView | null> {
    const record = await this.d.repo.getEvent(eventId);
    // Crew can be added to a draft, which is still the organizers' business.
    if (!record?.published) return null;
    const details = record.published;
    const org = record.orgId ? await this.d.repo.getOrganization(record.orgId) : undefined;
    return {
      slug: record.slug,
      organization: org ? { slug: org.slug, name: org.name, palette: org.palette } : null,
      title: details.title,
      startsAt: details.startsAt,
      endsAt: details.endsAt,
      venue: details.locations[0]?.name ?? null,
      palette: details.invitation.palette,
      past: details.endsAt < nowLocal(details.timezone, this.d.now()),
      guest: guest ? { name: guest.name, partySize: guest.partySize, needs: guest.needs } : null,
      crew: [...new Set(crew.map((s) => s.role))],
      lastUpdate: record.lastUpdate ? { headline: record.lastUpdate.headline, at: record.lastUpdate.at } : null,
    };
  }
}
