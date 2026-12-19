/** Where organizers land: their organization, what's next, what needs doing, and every event. */
import { type EventSummary, formatRange } from '@huddle/contracts';
import { ArrowRight, ArrowUpRight, Check, Copy, Users } from 'lucide-react';
import { Link } from 'react-router';
import { brandVars, OrgLogo } from '../../../../components/Brand';
import { THEME_ART } from '../../../../components/site/art';
import { cx, ErrorNote, Spinner } from '../../../../components/ui';
import { api } from '../../../../lib/api';
import { useInterval, useLoad } from '../../../../lib/hooks';
import { guestLink, useCopy, withoutScheme } from '../../../../lib/share';
import { useOrg } from '../context';
import { PortalQuestions } from '../../../../components/QuestionInbox';
import { EventsBoard, GuestCount } from './EventsBoard';
import { todosFor } from './todos';
import { countdown } from './when';
import '../../dashboard.css';
import './home.css';

const soonest = (a: EventSummary, b: EventSummary) => (a.startsAt ?? '').localeCompare(b.startsAt ?? '');

export function OrgHome() {
  const { orgView } = useOrg();
  const copy = useCopy();
  const { data: events, error, loading, reload } = useLoad(() => api.listEvents(), []);
  useInterval(() => void reload(true), 30000);
  const org = orgView.organization!;
  const ahead = (events ?? []).filter((e) => !e.past).sort(soonest);
  const live = ahead.filter((e) => e.status === 'published');
  const next = live[0] ?? ahead[0];

  const stats = [
    { value: live.length, label: live.length === 1 ? 'live event' : 'live events' },
    { value: live.reduce((sum, e) => sum + e.guests, 0), label: 'guests coming' },
    { value: events?.filter((e) => e.status === 'draft').length ?? 0, label: 'in draft' },
    { value: orgView.members.length, label: orgView.members.length === 1 ? 'organizer' : 'organizers' },
  ];

  return (
    <div className="huddle-dashboard huddle-column org-home">
      <header className="oh-hero" style={brandVars(org.palette)}>
        <div className="oh-brand">
          <OrgLogo name={org.name} palette={org.palette} size="lg" />
          <div>
            <p className="hd-eyebrow">{orgView.role === 'owner' ? 'YOUR ORGANIZATION' : 'YOUR TEAM'}</p>
            <h1>{org.name}</h1>
            {org.tagline && <p className="oh-tagline">{org.tagline}</p>}
          </div>
        </div>
        <div className="oh-links">
          <a href={orgView.portalUrl!} target="_blank" rel="noreferrer">
            {withoutScheme(orgView.portalUrl!)} <ArrowUpRight aria-hidden />
          </a>
          <button type="button" onClick={() => void copy(orgView.portalUrl!, 'Portal link')} aria-label="Copy portal link" title="Copy portal link">
            <Copy aria-hidden />
          </button>
        </div>
        {events && (
          <dl className="oh-stats">
            {stats.map((s) => (
              <div key={s.label}>
                <dd>{s.value}</dd>
                <dt>{s.label}</dt>
              </div>
            ))}
          </dl>
        )}
      </header>

      <PortalQuestions events={events ?? []} />
      {loading ? (
        <Spinner label="Loading your events…" />
      ) : error || !events ? (
        <div className="oh-block">
          <ErrorNote error={error ?? 'Your events didn’t load.'} onRetry={() => void reload()} />
        </div>
      ) : (
        <>
          <div className="oh-block oh-now">
            {next ? <NextUp event={next} link={guestLink(orgView, next)} onCopy={copy} /> : <FirstEvent returning={events.length > 0} />}
            <TodoList todos={todosFor(orgView, events)} />
          </div>
          {events.length > 0 && <EventsBoard events={events} orgView={orgView} />}
        </>
      )}
    </div>
  );
}

function NextUp({ event: e, link, onCopy }: { event: EventSummary; link: string; onCopy: (text: string, what: string) => Promise<void> }) {
  const live = e.status === 'published';
  return (
    <section className="oh-next" aria-labelledby="next-title">
      <img src={e.coverUrl ?? THEME_ART[e.theme]} alt="" />
      <div>
        <p className="oh-count">{e.startsAt ? countdown(e.startsAt) : 'Next up'}</p>
        <h2 id="next-title">{e.title}</h2>
        <p className="oh-when">
          {e.startsAt && e.endsAt ? formatRange(e.startsAt, e.endsAt) : 'Date to be confirmed'}
          {e.venue && ` · ${e.venue}`}
        </p>
        {live ? <GuestCount event={e} /> : <p className="oh-draft">Still a draft. Guests can’t see it yet.</p>}
        <div className="oh-actions">
          <Link to={`/app/events/${e.id}`} className="is-main">
            {live ? 'Manage' : 'Finish and publish'} <ArrowRight aria-hidden />
          </Link>
          {live && (
            <>
              <Link to={`/app/events/${e.id}?tab=guests`}>
                <Users aria-hidden /> Guests
              </Link>
              <button type="button" onClick={() => void onCopy(link, 'Guest link')}>
                <Copy aria-hidden /> Copy link
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function FirstEvent({ returning }: { returning: boolean }) {
  return (
    <section className="oh-next is-first" aria-labelledby="first-title">
      <img src="/landing/sunset.webp" alt="" />
      <div>
        <p className="oh-count">{returning ? 'Nothing coming up' : 'Start here'}</p>
        <h2 id="first-title">{returning ? 'What’s next?' : 'Plan your first event.'}</h2>
        <p className="oh-when">Pick a few cards and you’ll have a page, an invitation and a link to share.</p>
        <div className="oh-actions">
          <Link to="/app/new" className="is-main">
            Create an event <ArrowRight aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

function TodoList({ todos }: { todos: ReturnType<typeof todosFor> }) {
  return (
    <section className="oh-todo" aria-labelledby="todo-title">
      <h2 id="todo-title">To do</h2>
      {todos.length ? (
        <ul>
          {todos.map((t) => (
            <li key={t.key}>
              <Link to={t.to} className={cx(t.urgent && 'is-urgent')}>
                <span>
                  <b>{t.title}</b>
                  <small>{t.note}</small>
                </span>
                <ArrowRight aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="oh-done">
          <Check aria-hidden /> All caught up.
        </p>
      )}
    </section>
  );
}
