/** Every event of the organization as a card, with filters. */
import { type EventSummary, formatTime, type OrganizerOrgView } from '@huddle/contracts';
import { Copy, MapPin, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { THEME_ART } from '../../../../components/site/art';
import { cx } from '../../../../components/ui';
import { guestLink, useCopy } from '../../../../lib/share';
import { dayOf, monthOf } from './when';

type Filter = 'all' | 'live' | 'draft' | 'past';

const FILTERS: Array<{ key: Filter; label: string; empty: string; test: (e: EventSummary) => boolean }> = [
  { key: 'all', label: 'All', empty: 'No events yet.', test: () => true },
  { key: 'live', label: 'Live', empty: 'Nothing is live. Publish a draft and it shows up here.', test: (e) => e.status === 'published' && !e.past },
  { key: 'draft', label: 'Drafts', empty: 'No drafts. Everything is published.', test: (e) => e.status === 'draft' },
  { key: 'past', label: 'Past', empty: 'No past events yet.', test: (e) => e.status === 'published' && e.past },
];
/** A handful of cards needs no search box. */
const SEARCH_FROM = 6;

/** Coming up first, soonest at the top, then finished ones, latest first. */
function order(a: EventSummary, b: EventSummary): number {
  if (a.past !== b.past) return a.past ? 1 : -1;
  const byDate = (a.startsAt ?? '9').localeCompare(b.startsAt ?? '9');
  return a.past ? -byDate : byDate;
}

export function EventsBoard({ events, orgView }: { events: EventSummary[]; orgView: OrganizerOrgView }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const copy = useCopy();
  const current = FILTERS.find((f) => f.key === filter)!;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((e) => current.test(e) && (!q || `${e.title} ${e.venue ?? ''}`.toLowerCase().includes(q))).sort(order);
  }, [events, current, query]);
  const emailOf = new Map(orgView.members.map((m) => [m.userId, m.email]));

  return (
    <section className="oh-block" aria-labelledby="events-title">
      <div className="oh-bar">
        <h2 id="events-title">Events</h2>
        <div className="oh-filters" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label} <span>{events.filter(f.test).length}</span>
            </button>
          ))}
        </div>
        {events.length >= SEARCH_FROM && (
          <label className="oh-search">
            <Search aria-hidden />
            <input aria-label="Search events" placeholder="Search events" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        )}
      </div>
      {shown.length ? (
        <ul className="oh-cards">
          {shown.map((e) => (
            <li key={e.id}>
              <EventCard
                event={e}
                by={e.ownerId === orgView.userId ? null : emailOf.get(e.ownerId) ?? null}
                onCopy={() => void copy(guestLink(orgView, e), 'Guest link')}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="oh-none">{query.trim() ? 'No events match your search.' : current.empty}</p>
      )}
    </section>
  );
}

function EventCard({ event: e, by, onCopy }: { event: EventSummary; by: string | null; onCopy: () => void }) {
  const live = e.status === 'published';
  const status = !live ? 'Draft' : e.past ? 'Finished' : e.hasUnpublishedChanges ? 'Changes to publish' : 'Live';
  return (
    <article className={cx('oh-card', e.past && 'is-past')}>
      <div className="oh-art">
        <img src={e.coverUrl ?? THEME_ART[e.theme]} alt="" loading="lazy" />
        {e.startsAt && (
          <p className="oh-date" aria-hidden>
            {monthOf(e.startsAt)}
            <b>{dayOf(e.startsAt)}</b>
          </p>
        )}
        <span className={cx('oh-status', status === 'Live' && 'is-live', status === 'Changes to publish' && 'is-pending')}>{status}</span>
      </div>
      <div className="oh-card-body">
        <h3>
          <Link to={`/app/events/${e.id}`}>{e.title}</Link>
        </h3>
        <p>
          {e.startsAt ? `${new Date(`${e.startsAt.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${formatTime(e.startsAt)}` : 'Date to be confirmed'}
        </p>
        {e.venue && (
          <p>
            <MapPin aria-hidden /> {e.venue}
          </p>
        )}
        {live && <GuestCount event={e} />}
        {by && <p className="oh-by">Created by {by}</p>}
        {!e.orgSlug && <p className="oh-by">Only you can see this. Not on the portal.</p>}
        {live && (
          <div className="oh-card-actions">
            <Link to={`/app/events/${e.id}?tab=guests`} aria-label={`Guests of ${e.title}`}>
              <Users aria-hidden /> Guests
            </Link>
            <button type="button" onClick={onCopy} aria-label={`Copy the guest link for ${e.title}`}>
              <Copy aria-hidden /> Copy link
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export function GuestCount({ event: e }: { event: EventSummary }) {
  return (
    <div className="oh-guests">
      <p>
        <b>{e.guests}</b> {e.capacity ? `of ${e.capacity} places taken` : e.guests === 1 ? 'guest' : 'guests'}
      </p>
      {e.capacity ? (
        <span aria-hidden>
          <i style={{ width: `${Math.min(100, (e.guests / e.capacity) * 100)}%` }} />
        </span>
      ) : null}
    </div>
  );
}
