import type { OrganizerOrgView } from '@huddle/contracts';
import { useOutletContext } from 'react-router';

export interface OrgContext {
  orgView: OrganizerOrgView;
  setOrgView: (view: OrganizerOrgView) => void;
  designDirty: boolean;
  setDesignDirty: (dirty: boolean) => void;
}

export const useOrg = () => useOutletContext<OrgContext>();
