import type { OrganizerOrgView } from '@huddle/contracts';
import { useOutletContext } from 'react-router';

export interface OrgContext {
  /** Always has an organization: the layout shows setup until there is one. */
  orgView: OrganizerOrgView & { organization: NonNullable<OrganizerOrgView['organization']> };
  setOrgView: (view: OrganizerOrgView) => void;
}

export const useOrg = () => useOutletContext<OrgContext>();
