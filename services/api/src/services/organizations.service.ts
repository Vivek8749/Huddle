/**
 * Organizations: a club, department or company that runs events. Each has a public portal
 * at /<slug> listing its events (like a company's careers site), and organizers join one
 * with a code to manage its events together.
 */
import {
  CreateOrganizationInput,
  type EventCard,
  JoinOrganizationInput,
  type OrgMember,
  type OrgRole,
  type Organization,
  OrganizationInput,
  type OrganizerOrgView,
  type PublicOrganization,
  type PublicOrgView,
} from '@huddle/contracts';
import { DuplicateError } from '../data/repository.js';
import { newId, newJoinCode } from '../domain/ids.js';
import { orgPath } from '../domain/links.js';
import { nowLocal } from '../domain/time.js';
import { ApiError, conflict, forbidden, notFound, parseBody } from '../http/errors.js';
import type { AuthUser } from '../http/types.js';
import type { Deps } from './deps.js';

export interface Membership {
  org: Organization;
  role: OrgRole;
}

export class OrganizationsService {
  constructor(private readonly d: Deps) {}

  portalUrl(slug: string): string {
    return `${this.d.config.publicBaseUrl}${orgPath(slug)}`;
  }

  async membership(user: AuthUser): Promise<Membership | null> {
    const membership = await this.d.repo.getMembership(user.id);
    if (!membership) return null;
    const org = await this.d.repo.getOrganization(membership.orgId);
    return org ? { org, role: membership.role } : null;
  }

  async requireMembership(user: AuthUser): Promise<Membership> {
    const membership = await this.membership(user);
    if (!membership) throw new ApiError(409, 'org_required', 'Set up or join an organization first.');
    return membership;
  }

  async view(user: AuthUser): Promise<OrganizerOrgView> {
    const membership = await this.membership(user);
    if (!membership) return { organization: null, role: null, members: [], portalUrl: null };
    return {
      organization: membership.org,
      role: membership.role,
      members: await this.d.repo.listMembers(membership.org.id),
      portalUrl: this.portalUrl(membership.org.slug),
    };
  }

  async create(user: AuthUser, body: unknown): Promise<OrganizerOrgView> {
    const input = parseBody(CreateOrganizationInput, body);
    if (await this.d.repo.getMembership(user.id)) throw conflict('You already belong to an organization.');
    const now = this.d.now().toISOString();
    const { slug, ...profile } = input;
    const org: Organization = { id: newId(), slug, ...profile, ownerId: user.id, joinCode: newJoinCode(), createdAt: now, updatedAt: now };
    try {
      await this.d.repo.createOrganization(org, this.member(org.id, user, 'owner'));
    } catch (err) {
      if (err instanceof DuplicateError) throw conflict(`The address /${slug} is already taken. Try another.`);
      throw err;
    }
    return this.view(user);
  }

  /** Owners edit the portal profile. The slug never changes, so shared links keep working. */
  async update(user: AuthUser, body: unknown): Promise<OrganizerOrgView> {
    const { org, role } = await this.requireMembership(user);
    if (role !== 'owner') throw forbidden();
    const input = parseBody(OrganizationInput, body);
    await this.d.repo.saveOrganization({ ...org, ...input, updatedAt: this.d.now().toISOString() });
    return this.view(user);
  }

  async join(user: AuthUser, body: unknown): Promise<OrganizerOrgView> {
    const { code } = parseBody(JoinOrganizationInput, body);
    const org = await this.d.repo.getOrganizationByJoinCode(code);
    if (!org) throw notFound('Organization for that code');
    try {
      await this.d.repo.addMember(this.member(org.id, user, 'member'));
    } catch (err) {
      if (err instanceof DuplicateError) throw conflict('You already belong to an organization.');
      throw err;
    }
    return this.view(user);
  }

  // ── public portal ───────────────────────────────────────────────────────────

  async requirePublic(slug: string): Promise<Organization> {
    const org = await this.d.repo.getOrganizationBySlug(slug.toLowerCase());
    if (!org) throw notFound('Organization');
    return org;
  }

  async publicView(slug: string): Promise<PublicOrgView> {
    const org = await this.requirePublic(slug);
    return { organization: toPublicOrganization(org), events: await this.eventCards(org.id) };
  }

  /** Published events: upcoming soonest first, then past ones, most recent first. */
  async eventCards(orgId: string): Promise<EventCard[]> {
    const records = (await this.d.repo.listEventsByOrg(orgId)).filter((r) => r.published);
    const cards = records.map((r): EventCard => {
      const details = r.published!;
      const usedLocations = new Set(details.sessions.map((s) => s.locationId));
      const venues = details.locations.filter((l) => usedLocations.has(l.id) || usedLocations.size === 0).map((l) => l.name);
      return {
        slug: r.slug,
        title: details.title,
        tagline: details.tagline,
        hostName: details.hostName,
        startsAt: details.startsAt,
        endsAt: details.endsAt,
        timezone: details.timezone,
        venues,
        palette: details.invitation.palette,
        past: details.endsAt < nowLocal(details.timezone, this.d.now()),
        registrationOpen: details.registration.enabled,
        lastUpdate: r.lastUpdate ? { headline: r.lastUpdate.headline, at: r.lastUpdate.at } : null,
      };
    });
    const upcoming = cards.filter((c) => !c.past).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const past = cards.filter((c) => c.past).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    return [...upcoming, ...past];
  }

  private member(orgId: string, user: AuthUser, role: OrgRole): OrgMember {
    return { orgId, userId: user.id, email: user.email ?? '', role, joinedAt: this.d.now().toISOString() };
  }
}

export function toPublicOrganization(org: Organization): PublicOrganization {
  const { slug, name, tagline, about, contactEmail, website, palette } = org;
  return { slug, name, tagline, about, contactEmail, website, palette };
}
