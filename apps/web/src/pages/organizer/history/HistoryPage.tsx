/** Every event the signed-in person registered for or helped run, kept like a box of ticket stubs. */
import { formatRange, type ParticipationView } from '@huddle/contracts';
import { ArrowLeft, ArrowRight, CalendarPlus, Megaphone } from 'lucide-react';
import { Link } from 'react-router';
import { brandVars } from '../../../components/Brand';
import { cx, ErrorNote, Spinner } from '../../../components/ui';
import { api, calendarUrl } from '../../../lib/api';
import { currentEmail } from '../../../lib/auth';
import { useLoad } from '../../../lib/hooks';
import { eventPath } from '../../../lib/links';
import { useOrg } from '../org/context';
import { countdown, dayOf, monthOf } from '../org/home/when';
import '../dashboard.css';
import '../org/org.css';
import './history.css';

export function HistoryPage() {
  const org = useOrg().orgView.organization;
  const { data: events, error, loading, reload } = useLoad(api.myEvents, []);
  const ahead = events?.filter((e) => !e.past) ?? [];
  const past = events?.filter((e) => e.past) ?? [];

  return (
    <div className="huddle-dashboard huddle-column ht-page">
      <header className="org-top">
        <p className="hd-eyebrow">YOUR TICKETS</p>
        <h1>My event history</h1>
        <p>
          Everything you’ve signed up for with <b>{currentEmail() ?? 'your email address'}</b>.
        </p>
        {!org && (
          <Link to="/app/welcome" className="ht-back">
            <ArrowLeft aria-hidden /> Start or join an organization
          </Link>
        )}
      </header>
      {loading ? (
        <Spinner label="Finding your tickets…" />
      ) : error || !events ? (
        <ErrorNote error={error ?? 'Your events didn’t load.'} onRetry={() => void reload()} />
      ) : events.length === 0 ? (
        <section className="ht-empty">
          <img src="/landing/ticket.webp" alt="" />
          <div>
            <h2>No tickets yet.</h2>
            <p>Open an event’s link and register with this email address. Your ticket shows up here, and stays after the event is over.</p>
          </div>
        </section>
      ) : (
        <>
          <Tickets title="Coming up" events={ahead} />
          <Tickets title="Past events" events={past} />
        </>
      )}
    </div>
  );
}

function Tickets({ title, events }: { title: string; events: ParticipationView[] }) {
  if (!events.length) return null;
  return (
    <section className="ht-group">
      <h2>
        {title} <span>{events.length}</span>
      </h2>
      <ul>
        {events.map((e) => (
          <li key={e.slug}>
            <TicketStub event={e} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TicketStub({ event: e }: { event: ParticipationView }) {
  const people = e.guest?.partySize;
  return (
    <article className={cx('ht-ticket', e.past && 'is-past')} style={brandVars(e.palette)}>
      <div className="ht-main">
        <p className="ht-date" aria-hidden>
          {monthOf(e.startsAt)}
          <b>{dayOf(e.startsAt)}</b>
          {e.startsAt.slice(0, 4)}
        </p>
        <div>
          <p className="ht-from">{e.organization?.name ?? 'Huddle event'}</p>
          <h3>
            <Link to={eventPath(e.slug, e.organization?.slug)}>{e.title}</Link>
          </h3>
          <p>
            {formatRange(e.startsAt, e.endsAt)}
            {e.venue && ` · ${e.venue}`}
          </p>
          {!e.past && e.lastUpdate && (
            <p className="ht-update">
              <Megaphone aria-hidden /> {e.lastUpdate.headline}
            </p>
          )}
        </div>
      </div>
      <div className="ht-stub">
        <p>{e.past ? 'Past event' : countdown(e.startsAt)}</p>
        <b>{people ? `Admit ${people}` : 'Crew'}</b>
        {e.crew.length > 0 && <p>{e.crew.join(', ')}</p>}
        {e.past ? (
          <span className="ht-open">
            See page <ArrowRight aria-hidden />
          </span>
        ) : (
          <a href={calendarUrl(e.slug)} aria-label={`Add ${e.title} to your calendar`}>
            <CalendarPlus aria-hidden /> Add to calendar
          </a>
        )}
      </div>
    </article>
  );
}
