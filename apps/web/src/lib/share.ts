/** Links an organizer hands out, and copying them. */
import type { EventSummary, OrganizerOrgView } from '@huddle/contracts';
import { useToast } from '../components/ui';
import { eventPath } from './links';

/** The API's portal link carries the site's public address, so build the others from it. */
export const guestLink = (org: OrganizerOrgView, event: Pick<EventSummary, 'slug' | 'orgSlug'>) =>
  new URL(eventPath(event.slug, event.orgSlug), org.portalUrl!).href;

export const inviteLink = (org: OrganizerOrgView) => new URL(`/app/welcome?join=${org.organization!.joinCode}`, org.portalUrl!).href;

export const withoutScheme = (url: string) => url.replace(/^https?:\/\//, '');

export function useCopy() {
  const toast = useToast();
  return async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`, 'success');
    } catch {
      window.prompt(`Copy this ${what.toLowerCase()}`, text);
    }
  };
}
