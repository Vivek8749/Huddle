import type { OrganizerOrgView } from '@huddle/contracts';
import { useOutletContext } from 'react-router';

export interface OrgContext {
  orgView: OrganizerOrgView;
  setOrgView: (view: OrganizerOrgView) => void;
}

export const useOrg = () => useOutletContext<OrgContext>();
