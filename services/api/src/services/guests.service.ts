/** Guest registrations and staff (crew, volunteers) for an event. */
import {
  type EventRecord,
  type PublicEventView,
  type Registration,
  RegistrationInput,
  type StaffMember,
  StaffInput,
} from '@huddle/contracts';
import { DuplicateError } from '../data/repository.js';
import { newId } from '../domain/ids.js';
import { nowLocal } from '../domain/time.js';
import { ApiError, notFound, parseBody } from '../http/errors.js';
import type { Deps } from './deps.js';

export class GuestsService {
  constructor(private readonly d: Deps) {}

  registrationStatus(record: EventRecord, registrations: Registration[]): PublicEventView['registration'] {
    const details = record.published;
    if (!details) return { open: false, remaining: null, reason: 'This event is not published yet.' };
    const settings = details.registration;
    const now = nowLocal(details.timezone, this.d.now());
    const taken = registrations.reduce((sum, r) => sum + r.partySize, 0);
    const remaining = settings.capacity === null ? null : Math.max(0, settings.capacity - taken);
    if (!settings.enabled) return { open: false, remaining, reason: 'Registration is closed.' };
    if (details.endsAt <= now) return { open: false, remaining, reason: 'This event has ended.' };
    if (settings.deadline && settings.deadline <= now) return { open: false, remaining, reason: 'Registration has closed.' };
    if (remaining === 0) return { open: false, remaining, reason: 'This event is full.' };
    return { open: true, remaining, reason: null };
  }

  async register(slug: string, body: unknown): Promise<Registration> {
    const input = parseBody(RegistrationInput, body);
    const record = await this.d.repo.getEventBySlug(slug);
    if (!record?.published) throw notFound('Event');
    const status = this.registrationStatus(record, await this.d.repo.listRegistrations(record.id));
    if (!status.open) throw new ApiError(409, 'registration_closed', status.reason ?? 'Registration is closed.');
    if (status.remaining !== null && input.partySize > status.remaining) {
      throw new ApiError(409, 'not_enough_places', `Only ${status.remaining} place(s) left.`);
    }
    const registration: Registration = {
      id: newId(),
      eventId: record.id,
      name: input.name,
      email: input.email.toLowerCase(),
      partySize: input.partySize,
      needs: [...new Set(input.needs)],
      note: input.note,
      createdAt: this.d.now().toISOString(),
    };
    try {
      await this.d.repo.addRegistration(registration);
    } catch (err) {
      if (err instanceof DuplicateError) throw new ApiError(409, 'already_registered', 'This email is already registered.');
      throw err;
    }
    return registration;
  }

  listRegistrations(record: EventRecord): Promise<Registration[]> {
    return this.d.repo.listRegistrations(record.id);
  }

  async addStaff(record: EventRecord, body: unknown): Promise<StaffMember> {
    const input = parseBody(StaffInput, body);
    const known = new Set((record.draft ?? record.published)?.locations.map((l) => l.id) ?? []);
    const member: StaffMember = {
      id: newId(),
      eventId: record.id,
      name: input.name,
      role: input.role,
      email: input.email.toLowerCase(),
      locationIds: input.locationIds.filter((id) => known.has(id)),
      createdAt: this.d.now().toISOString(),
    };
    await this.d.repo.putStaff(member);
    return member;
  }

  listStaff(record: EventRecord): Promise<StaffMember[]> {
    return this.d.repo.listStaff(record.id);
  }

  removeStaff(record: EventRecord, staffId: string): Promise<void> {
    return this.d.repo.deleteStaff(record.id, staffId);
  }
}
