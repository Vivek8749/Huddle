/**
 * The first thing someone without an organization sees: start one, join a team, or look back at events they went to.
 * A teammate's invite link (?join=CODE) opens straight on joining.
 */
import type { OrganizerOrgView, ParticipationView } from '@huddle/contracts';
import { ArrowRight, Building2, KeyRound, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { api } from '../../../../lib/api';
import { loadConfig } from '../../../../lib/config';
import { useLoad } from '../../../../lib/hooks';
import { useOrg } from '../context';
import { CreateOrganization } from './CreateOrganization';
import { JoinTeam } from './JoinTeam';
import { Ready } from './Ready';
import '../../dashboard.css';
import '../../event-deck.css';
import '../org.css';
import './welcome.css';

type Path = 'choose' | 'create' | 'join';

export function WelcomeRoute() {
  const { orgView, setOrgView } = useOrg();
  const [params] = useSearchParams();
  const code = params.get('join')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) ?? '';
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [path, setPath] = useState<Path>(code ? 'join' : 'choose');
  const [created, setCreated] = useState(false);
  const { data: config } = useLoad(loadConfig, []);
  const { data: tickets } = useLoad(api.myEvents, []);
  const org = orgView.organization;

  if (org && created) return <Ready />;
  if (org && code && code !== org.joinCode) return <AlreadyIn name={org.name} />;
  if (org) return <Navigate to={from && !from.startsWith('/app/welcome') ? from : '/app'} replace />;

  const finish = (view: OrganizerOrgView) => {
    setCreated(path === 'create');
    setOrgView(view);
  };

  return (
    <div className="huddle-dashboard huddle-column wl-page">
      <header className="org-top">
        <p className="hd-eyebrow">WELCOME TO HUDDLE</p>
        <h1>{path === 'join' ? 'Join your team' : path === 'create' ? 'Set up your organization' : 'What brings you here?'}</h1>
        {path === 'choose' && <p>To run events, start an organization or join one. It can be a club, a company, or just you.{config?.features.history && ' Here as a guest? Your tickets are one tap away.'}</p>}
      </header>
      {path === 'choose' ? (
        <div className="wl-doors">
          <button type="button" onClick={() => setPath('create')}>
            <img src="/landing/sunset.webp" alt="" />
            <span>
              <Building2 aria-hidden />
              <b>Start an organization</b>
              <small>Name it, pick its colours, invite your team</small>
            </span>
            <ArrowRight aria-hidden />
          </button>
          <button type="button" onClick={() => setPath('join')}>
            <img src="/landing/night.webp" alt="" />
            <span>
              <KeyRound aria-hidden />
              <b>Join my team</b>
              <small>A teammate gave you a code</small>
            </span>
            <ArrowRight aria-hidden />
          </button>
          {config?.features.history && <Link to="/app/history">
            <img src="/landing/disco.webp" alt="" />
            <span>
              <Ticket aria-hidden />
              <b>My event history</b>
              <small>{ticketsNote(tickets)}</small>
            </span>
            <ArrowRight aria-hidden />
          </Link>}
        </div>
      ) : path === 'create' ? (
        <CreateOrganization onReady={finish} onBack={() => setPath('choose')} />
      ) : (
        <JoinTeam initialCode={code} onReady={finish} onBack={() => setPath('choose')} />
      )}
    </div>
  );
}

function ticketsNote(tickets: ParticipationView[] | null): string {
  const ahead = tickets?.filter((t) => !t.past).length ?? 0;
  if (ahead) return ahead === 1 ? '1 event coming up' : `${ahead} events coming up`;
  if (tickets?.length) return tickets.length === 1 ? '1 past event' : `${tickets.length} past events`;
  return 'Events you’ve registered for';
}

function AlreadyIn({ name }: { name: string }) {
  return (
    <div className="huddle-dashboard huddle-column wl-page">
      <header className="org-top">
        <h1>You’re already in {name}</h1>
        <p>Each account belongs to one organization. To join this one, leave {name} from its Team page first, or sign up with another email address.</p>
        <div className="wl-actions">
          <Link to="/app" className="org-main">
            Go to {name}
          </Link>
          <Link to="/app/team">Open the Team page</Link>
        </div>
      </header>
    </div>
  );
}
