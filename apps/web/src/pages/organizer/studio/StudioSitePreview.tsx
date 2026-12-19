import type { EventDetails, OrganizerEventView } from '@huddle/contracts';
import { SitePage } from '../../../components/site/SitePage';
import type { Highlight } from '../../../components/EventView';
import { RegisterCard } from '../../guest/RegisterCard';

export function StudioSitePreview({
  view,
  details = view.event.draft ?? view.event.published!,
  site = view.site,
  media = view.media,
  highlight,
}: {
  view: OrganizerEventView;
  details?: EventDetails;
  site?: OrganizerEventView['site'];
  media?: OrganizerEventView['media'];
  highlight?: Highlight;
}) {
  const registrationEnabled = details.registration.enabled;
  return (
    <SitePage
      details={details}
      site={site}
      media={media}
      registerHref={registrationEnabled ? '#register' : null}
      highlight={highlight}
      aside={
        registrationEnabled ? (
          <RegisterCard
            view={{
              slug: view.event.slug,
              registration: { open: true, remaining: null, reason: null },
            }}
            preview
          />
        ) : undefined
      }
    />
  );
}
