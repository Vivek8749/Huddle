/** Right after an organization is created: its address, an invite for the team, and a first event. */
import { ArrowRight, ArrowUpRight, Copy } from 'lucide-react';
import { Link } from 'react-router';
import { brandVars, OrgLogo } from '../../../../components/Brand';
import { useCopy, withoutScheme } from '../../../../lib/share';
import { useOrg } from '../context';
import { InviteTicket } from '../team/TeamPage';

export function Ready() {
  const { orgView } = useOrg();
  const copy = useCopy();
  const org = orgView.organization!;
  const url = orgView.portalUrl!;
  return (
    <div className="huddle-dashboard huddle-column wl-page">
      <section className="wl-ready" style={brandVars(org.palette)} aria-labelledby="ready-title">
        <OrgLogo name={org.name} palette={org.palette} size="lg" />
        <h1 id="ready-title">{org.name} is ready.</h1>
        <p>
          Its page is live at{' '}
          <a href={url} target="_blank" rel="noreferrer">
            {withoutScheme(url)} <ArrowUpRight aria-hidden />
          </a>
        </p>
        <div className="wl-actions">
          <Link to="/app/new" className="org-main">
            Create your first event <ArrowRight aria-hidden />
          </Link>
          <button type="button" onClick={() => void copy(url, 'Portal link')}>
            <Copy aria-hidden /> Copy page link
          </button>
          <Link to="/app">Go to your home</Link>
        </div>
      </section>
      <InviteTicket />
    </div>
  );
}
