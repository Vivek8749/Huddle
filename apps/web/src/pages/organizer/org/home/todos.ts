/** What the organizer should look at next, most pressing first. */
import type { EventSummary, OrganizerOrgView } from '@huddle/contracts';
import { countdown, daysUntil } from './when';

export interface Todo {
  key: string;
  title: string;
  note: string;
  to: string;
  urgent?: boolean;
}

const SOON_DAYS = 14;

export function todosFor(org: OrganizerOrgView, events: EventSummary[]): Todo[] {
  const ahead = events.filter((e) => !e.past && e.startsAt).sort((a, b) => a.startsAt!.localeCompare(b.startsAt!));
  const todos: Todo[] = [];

  for (const e of ahead.filter((e) => e.status === 'published' && e.hasUnpublishedChanges)) {
    todos.push({ key: `changes-${e.id}`, title: `Publish your changes to ${e.title}`, note: 'Guests still see the old details.', to: `/app/events/${e.id}`, urgent: true });
  }
  for (const e of ahead.filter((e) => e.status === 'draft' && daysUntil(e.startsAt!) <= SOON_DAYS)) {
    todos.push({ key: `draft-${e.id}`, title: `Publish ${e.title}`, note: `${countdown(e.startsAt!)}, and guests can’t see it yet.`, to: `/app/events/${e.id}`, urgent: daysUntil(e.startsAt!) <= 3 });
  }
  const unlisted = events.filter((e) => !e.orgSlug).length;
  if (unlisted) {
    todos.push({ key: 'unlisted', title: unlisted === 1 ? 'Add an event to your portal' : `Add ${unlisted} events to your portal`, note: 'Only you can see and manage them for now.', to: '/app/portal#add-events' });
  }
  const quiet = ahead.find((e) => e.status === 'published' && e.guests === 0);
  if (quiet) todos.push({ key: 'invite', title: `Invite people to ${quiet.title}`, note: 'No one has registered yet.', to: `/app/events/${quiet.id}?tab=invitation` });
  if (org.role === 'owner' && !org.organization!.about) {
    todos.push({ key: 'about', title: 'Tell guests who you are', note: 'Your portal has no “About” yet.', to: '/app/portal' });
  }
  if (org.members.length === 1) todos.push({ key: 'team', title: 'Invite a teammate', note: 'Share the work before the big day.', to: '/app/team' });
  return todos.slice(0, 4);
}
