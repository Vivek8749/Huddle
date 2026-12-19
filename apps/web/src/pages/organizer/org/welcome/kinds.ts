import type { Palette } from '@huddle/contracts';

export interface OrgKind {
  key: string;
  name: string;
  tag: string;
  image: string;
  palette: Palette;
  placeholder: string;
  taglines: string[];
}

/** Picking one only suggests a look and some words. Everything can be changed. */
export const ORG_KINDS: OrgKind[] = [
  { key: 'club', name: 'Club or society', tag: 'Members, hobbies, causes', image: '/landing/disco.webp', palette: 'aurora', placeholder: 'Photography Club', taglines: ['Something on every week', 'Made by members, open to all', 'Come as you are'] },
  { key: 'campus', name: 'School or campus', tag: 'Departments, student councils', image: '/landing/summit.webp', palette: 'frost', placeholder: 'Student Council', taglines: ['Campus life, all year round', 'Talks, workshops and open days', 'Run by students, for everyone'] },
  { key: 'company', name: 'Company or startup', tag: 'Launches, meetups, offsites', image: '/landing/editorial.webp', palette: 'pine', placeholder: 'Acme Studio', taglines: ['Meet the people behind the work', 'Launches, talks and meetups', 'Good company, good events'] },
  { key: 'community', name: 'Community or charity', tag: 'Neighbours, volunteers', image: '/landing/sunset.webp', palette: 'ember', placeholder: 'Riverside Neighbours', taglines: ['Better when we’re together', 'Everyone’s welcome', 'Neighbours, food and good causes'] },
  { key: 'venue', name: 'Venue or festival', tag: 'Stages, seasons, line-ups', image: '/landing/night.webp', palette: 'ember', placeholder: 'The Lantern Hall', taglines: ['Live, loud and local', 'See what’s on', 'A new night every week'] },
  { key: 'solo', name: 'Just me', tag: 'Weddings, birthdays, one-offs', image: '/landing/ticket.webp', palette: 'frost', placeholder: 'Maya’s Events', taglines: ['You’re invited', 'Good times, well planned', 'Friends, family and cake'] },
];
