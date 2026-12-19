/**
 * Organizations: a club, department or company that runs events. Each has a public portal
 * at /<slug> listing its events (like a company's careers site), and organizers join one
 * with a code to manage its events together.
 */
import {
  CreateOrganizationInput,
  type EventCard,
  JoinOrganizationInput,
  MemberRoleInput,
  type OrgInviteView,
  type OrgMember,
  type OrgRole,
  type Organization,
  OrganizationInput,
  type OrganizerOrgView,
  type PublicOrganization,
  type PublicOrgView,
  nowLocal,
} from '@huddle/contracts';
import { DuplicateError } from '../data/repository.js';
import { newId, newJoinCode } from '../domain/ids.js';
import { orgPath } from '../domain/links.js';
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
    if (!membership) return { userId: user.id, organization: null, role: null, members: [], portalUrl: null };
    return {
      userId: user.id,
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

  /** Shown before joining, so people can check they have the right code. */
  async invite(code: string): Promise<OrgInviteView> {
    const org = await this.byJoinCode({ code });
    return { organization: toPublicOrganization(org), members: (await this.d.repo.listMembers(org.id)).length };
  }

  async join(user: AuthUser, body: unknown): Promise<OrganizerOrgView> {
    const org = await this.byJoinCode(body);
    try {
      await this.d.repo.addMember(this.member(org.id, user, 'member'));
    } catch (err) {
      if (err instanceof DuplicateError) throw conflict('You already belong to an organization.');
      throw err;
    }
    return this.view(user);
  }

  /** Owners run the organization: they edit the portal and manage the team. */
  async setRole(user: AuthUser, memberId: string, body: unknown): Promise<OrganizerOrgView> {
    const { role } = parseBody(MemberRoleInput, body);
    if ((await this.requireMembership(user)).role !== 'owner') throw forbidden();
    const { member, owners } = await this.forMember(user, memberId);
    if (member.role === 'owner' && role === 'member' && owners === 1) throw conflict('An organization needs an owner. Make someone else an owner first.');
    await this.d.repo.setMemberRole({ ...member, role });
    return this.view(user);
  }

  /** Owners can remove anyone and members can leave. Their events stay with the organization. */
  async removeMember(user: AuthUser, memberId: string): Promise<OrganizerOrgView> {
    const { org, member, owners } = await this.forMember(user, memberId);
    if (member.role === 'owner' && owners === 1) throw conflict('You’re the only owner. Make someone else an owner before you leave.');
    await this.d.repo.removeMember(org.id, member.userId);
    return this.view(user);
  }

  /** A new code, for when the old one has been shared too widely. */
  async newCode(user: AuthUser): Promise<OrganizerOrgView> {
    const { org, role } = await this.requireMembership(user);
    if (role !== 'owner') throw forbidden();
    await this.d.repo.replaceJoinCode(org, newJoinCode());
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

  private async byJoinCode(body: unknown): Promise<Organization> {
    const { code } = parseBody(JoinOrganizationInput, body);
    const org = await this.d.repo.getOrganizationByJoinCode(code);
    if (!org) throw notFound('Organization for that code');
    return org;
  }

  /** Someone in the user's organization whom the user may manage: anyone for owners, only themselves for members. */
  private async forMember(user: AuthUser, memberId: string): Promise<{ org: Organization; member: OrgMember; owners: number }> {
    const { org, role } = await this.requireMembership(user);
    const members = await this.d.repo.listMembers(org.id);
    const member = members.find((m) => m.userId === memberId);
    if (role !== 'owner' && memberId !== user.id) throw forbidden();
    if (!member) throw notFound('Member');
    return { org, member, owners: members.filter((m) => m.role === 'owner').length };
  }

  private member(orgId: string, user: AuthUser, role: OrgRole): OrgMember {
    return { orgId, userId: user.id, email: user.email ?? '', role, joinedAt: this.d.now().toISOString() };
  }
}

export function toPublicOrganization(org: Organization): PublicOrganization {
  const { slug, name, tagline, about, contactEmail, website, palette } = org;
  return { slug, name, tagline, about, contactEmail, website, palette };
}
